// Local, isolated benchmark. Never uses live SmartVoice credentials or the demo database.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { createStore } from '../src/store.js'
import { once } from 'node:events'
const dir = mkdtempSync(join(tmpdir(), 'careloop-load-'))
const path = join(dir, 'bench.sqlite')
const { db } = createStore(path, false)
db.exec(`BEGIN;
 WITH RECURSIVE nums(n) AS (SELECT 13 UNION ALL SELECT n+1 FROM nums WHERE n<10000)
 INSERT OR IGNORE INTO people(id,name,year,sex,med,daily,days,relative,lookup) SELECT n,'Khách mẫu '||n,1954,'Nữ','Amlodipin',1,7,0,'khach mau '||n||' nb-'||printf('%04d',n) FROM nums;
 WITH RECURSIVE nums(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM nums WHERE n<100000)
 INSERT INTO calls(person,created,phase,turns) SELECT (n%10000)+1,unixepoch()*1000-(100001-n)*60000,CASE WHEN n%5=0 THEN 'case' ELSE 'done' END,'[]' FROM nums;
 INSERT INTO cases(person,callId,issue,priority,detail,quote,created,deadline,status,taken,closed)
 SELECT person,id,'Hỗ trợ tái khám',2,'','Đổi lịch hẹn',created,created+86400000,CASE WHEN id>90000 THEN 'new' ELSE 'closed' END,CASE WHEN id<=90000 THEN created+10000 END,CASE WHEN id<=90000 THEN created+30000 END FROM calls WHERE phase='case';
 INSERT INTO events(caseId,at,action,note) SELECT id,created,'open','Mở ca mẫu' FROM cases;
 COMMIT;ANALYZE;`)
db.close()
const server = spawn(process.execPath, ['server.js'], {
  env: { ...process.env, CARELOOP_DB: path, PORT: '0', CARELOOP_TEST: '1' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let failed = 0
try {
  const [line] = await once(createInterface({ input: server.stdout }), 'line')
  const base = line.split(' ')[1] + '/api/'
  const workers = 50,
    iterations = 20
  const times = {},
    responses = {}
  let peakBytes = 0
  async function hit(kind, url, data) {
    const start = performance.now()
    const r = await fetch(base + url, {
      ...(data
        ? {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'Content-Type': 'application/json' },
          }
        : {}),
      signal: AbortSignal.timeout(10000),
    })
    const raw = await r.text()
    if (kind === 'page') peakBytes = Math.max(peakBytes, Buffer.byteLength(raw))
    responses[r.status] = (responses[r.status] || 0) + 1
    ;(times[kind] ??= []).push(performance.now() - start)
    if (!r.ok) throw Error('HTTP ' + r.status)
    return JSON.parse(raw)
  }
  const start = performance.now()
  await Promise.all(
    Array.from({ length: workers }, async (_, i) => {
      for (let j = 0; j < iterations; j++)
        try {
          switch ((j + i) % 5) {
            case 0: {
              const c = await hit('start', 'calls', { person: 1 })
              await hit('verify', 'calls/' + c.id + '/turn', { text: '1954', version: 1 })
              const answer = await hit('intent', 'calls/' + c.id + '/turn', {
                text: 'Dạo này ăn uống kém.',
                version: 3,
              })
              if (answer.phase !== 'follow') throw Error('wrong intent')
              await hit('follow', 'calls/' + c.id + '/turn', { text: 'Từ hôm qua', version: 5 })
              break
            }
            case 1: {
              const c = await hit('start', 'calls', { person: 1 })
              const a = await hit('urgent', 'calls/' + c.id + '/turn', { text: '5', version: 1 })
              if (!a.caseId) throw Error('no emergency case')
              await hit('take', 'cases/' + a.caseId + '/take', {})
              break
            }
            case 2:
              await hit('revision', 'revision')
              break
            case 3:
              await hit('page', 'state?page=history&index=' + (1 + i + j))
              break
            default:
              await hit('page', 'state?page=home')
          }
        } catch (e) {
          if (++failed <= 3) console.error(e.message)
        }
    }),
  )
  const duration = (performance.now() - start) / 1000
  console.log(
    JSON.stringify(
      {
        workers,
        iterations,
        duration,
        requestsPerSecond: Math.round(
          Object.values(responses).reduce((a, b) => a + b, 0) / duration,
        ),
        responses,
        failed,
        peakBytes,
        latencyMs: Object.fromEntries(
          Object.entries(times).map(([k, arr]) => {
            arr.sort((a, b) => a - b)
            const pct = (p) => Math.round(arr[Math.ceil(arr.length * p) - 1])
            return [k, { count: arr.length, p50: pct(0.5), p95: pct(0.95), p99: pct(0.99) }]
          }),
        ),
      },
      null,
      2,
    ),
  )
  if (failed) process.exitCode = 1
} finally {
  server.kill()
  if (server.exitCode === null) await once(server, 'exit')
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
}

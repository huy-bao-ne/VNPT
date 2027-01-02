// Thử tải cả hệ thống với VNPT mô phỏng: nhiều người bệnh gọi cùng lúc, nói bằng giọng, có người
// báo khẩn, có người bấm gửi hai lần, có người rớt mạng rồi vào lại.
// node benchmark/load.js 10,25,50,100 --seconds 20 · node benchmark/load.js 50 --seconds 1800 --name soak
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir, totalmem } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { wav } from '../web/voice-client.js'
import { createStore } from '../src/store.js'
import { PHRASES } from './load-phrases.js'

const arg = (name, fallback) => {
  const at = process.argv.indexOf('--' + name)
  return at < 0 ? fallback : process.argv[at + 1]
}
const levels = (process.argv[2] || '10,25,50,100').split(',').map(Number)
const seconds = Number(arg('seconds', 20))
const name = arg('name', 'load')
const WARM = 3000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const between = (a, b) => a + Math.random() * (b - a)
const pct = (list, p) =>
  list.length ? Math.round(list.toSorted((a, b) => a - b)[Math.ceil(list.length * p) - 1]) : null
const clips = PHRASES.map((_, i) =>
  Buffer.from(wav(new Float32Array(40000).fill((1000 + 200 * i) / 32767))),
)
const calm = PHRASES.flatMap((p, i) => (p.urgent ? [] : [i]))
const alarm = PHRASES.flatMap((p, i) => (p.urgent ? [i] : []))

async function level(users) {
  const dir = mkdtempSync(join(tmpdir(), 'careloop-load-'))
  const path = join(dir, 'load.sqlite')
  const { db } = createStore(path, false)
  db.exec(`WITH RECURSIVE nums(n) AS (SELECT 1000 UNION ALL SELECT n+1 FROM nums WHERE n<20999)
    INSERT INTO people(id,name,year,sex,med,daily,days,relative,lookup,pseudoId)
    SELECT n,'Khách mẫu '||n,1954,'Nữ','Amlodipin',1,7,0,'khach mau '||n,'PS-L'||n FROM nums;
    WITH RECURSIVE nums(n) AS (SELECT 1000 UNION ALL SELECT n+1 FROM nums WHERE n<20999)
    INSERT INTO d1_identity(id,pseudoId,name,relative,consentAudio) SELECT n,'PS-L'||n,'Khách mẫu '||n,0,0 FROM nums;`)
  db.close()
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/^(VNPT_|CARELOOP_|FAKE_)/.test(k)),
  )
  for (const kind of ['STT', 'TTS', 'SMARTBOT'])
    for (const field of ['TOKEN_ID', 'TOKEN_KEY', 'ACCESS_TOKEN'])
      env[`VNPT_${kind}_${field}`] = 'thu'
  const server = spawn(
    process.execPath,
    ['--import', new URL('./load-vnpt.js', import.meta.url).href, 'server.js'],
    {
      env: {
        ...env,
        VNPT_SMARTBOT_BOT_ID: 'bot-gia',
        CARELOOP_SKIP_ENV: '1',
        CARELOOP_LOCAL_DEMO: '1',
        CARELOOP_DB: path,
        PORT: '0',
        DATABASE_URL: '',
        REDIS_URL: '',
        VOICE_URL: '',
      },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    },
  )
  const complaints = []
  createInterface({ input: server.stderr }).on('line', (x) => complaints.push(x))
  const usage = []
  let measuring = false
  server.on('message', (m) => measuring && usage.push(m))
  const times = { stt: [], turn: [], tts: [], total: [], urgent: [] }
  const count = { requests: 0, errors: 0, busy: 0, calls: 0, turns: 0, repeats: 0, resumed: 0 }
  const kinds = {}
  const said = new Map(),
    urgent = new Map()
  let person = 1000
  try {
    const [line] = await once(createInterface({ input: server.stdout }), 'line')
    const base = line.split(' ')[1] + '/api/'
    const { token } = await (
      await fetch(base + 'auth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"role":"patient"}',
      })
    ).json()
    const auth = { Authorization: 'Bearer ' + token, 'X-CareLoop-Client': 'patient' }
    async function hit(url, data, { kind, expect = [] } = {}) {
      const from = performance.now()
      const raw = Buffer.isBuffer(data)
      if (measuring) count.requests++
      let status = 0
      try {
        const r = await fetch(base + url, {
          method: data ? 'POST' : 'GET',
          headers: { ...auth, 'Content-Type': raw ? 'audio/wav' : 'application/json' },
          body: raw ? data : data && JSON.stringify(data),
          signal: AbortSignal.timeout(20000),
        })
        status = r.status
        const audio = r.headers.get('content-type')?.startsWith('audio/')
        const value = audio ? await r.arrayBuffer() : await r.json()
        if (!r.ok) throw Error(value.error)
        const ms = performance.now() - from
        if (measuring && kind) times[kind].push(ms)
        return { ms, value }
      } catch (e) {
        if (!measuring || expect.includes(status)) return { status }
        if ([429, 503].includes(status)) count.busy++
        else count.errors++
        const key = `${url.replace(/\d+/g, ':id').split('?')[0]} ${status} ${status ? e.message : e.name}`
        kinds[key] = (kinds[key] || 0) + 1
        return { status, failed: true }
      }
    }
    // Trang gọi thật thử lại khi máy chủ báo bận, người bệnh chỉ thấy chậm hơn.
    async function patiently(...args) {
      for (let i = 0; i < 4; i++) {
        const out = await hit(...args)
        if (out.value !== undefined || ![0, 429, 502, 503, 504].includes(out.status)) return out
        await sleep(500 * (i + 1))
      }
      return {}
    }
    let running = true
    async function caller(i) {
      await sleep((i / users) * 2500)
      while (running) {
        let c = (await patiently('calls', { person: person++ })).value
        if (!c) continue
        if (measuring) count.calls++
        const lines = []
        said.set(c.id, lines)
        const say = async (text) => {
          const body = { text, version: c.turns.length }
          const sent = patiently(`calls/${c.id}/turn`, body, { kind: 'turn' })
          // Mạng chập chờn khiến trang gửi lại đúng lượt đó: không được thành hai lượt nói hay hai ca.
          if (Math.random() < 0.05) {
            if (measuring) count.repeats++
            await hit(`calls/${c.id}/turn`, body, { expect: [409] })
          }
          const out = await sent
          if (!out.value) {
            // Lượt lặp tới trước thì bản gốc bị từ chối, đọc lại cuộc gọi để nói tiếp.
            const now = await hit(`calls/${c.id}`)
            if (now.value && now.value.call.turns.length > body.version) {
              c = now.value.call
              lines.push(text)
              return 1
            }
            return 0
          }
          c = out.value
          lines.push(text)
          return out.ms
        }
        await say('1954')
        const dangerous = Math.random() < 0.15 ? 1 + Math.floor(Math.random() * 2) : 0
        for (let n = 1; n <= 7 && running; n++) {
          if (['done', 'case', 'ended', 'missed'].includes(c.phase)) break
          // Nghe câu hỏi rồi nói, nhanh hơn người thật để tải nặng hơn thực tế.
          await sleep(between(2000, 5000))
          hit(`calls/${c.id}/signal`, { kind: 'beat', mic: 'on' })
          if (Math.random() < 0.03) {
            // Rớt mạng rồi vào lại: cuộc gọi phải còn nguyên.
            await sleep(1000)
            const again = await hit(`calls/${c.id}`)
            if (measuring) count.resumed++
            if (again.value) c = again.value.call
          }
          const pick =
            n === dangerous
              ? alarm[Math.floor(Math.random() * alarm.length)]
              : calm[Math.floor(Math.random() * calm.length)]
          const from = performance.now()
          const heard = await patiently(
            `voice/stt?id=${c.id}&version=${c.turns.length}`,
            clips[pick],
            { kind: 'stt' },
          )
          if (!heard.value) break
          const ms = await say(heard.value.transcript)
          if (!ms) break
          if (measuring) count.turns++
          if (PHRASES[pick].urgent) {
            urgent.set(c.id, c.caseId)
            if (measuring) times.urgent.push(performance.now() - from)
          }
          const spoken = await patiently(
            'voice/tts',
            { callId: c.id, version: c.turns.length },
            { kind: 'tts' },
          )
          if (measuring && spoken.value) times.total.push(performance.now() - from)
        }
        if (!['done', 'case', 'ended', 'missed'].includes(c.phase))
          await hit(`calls/${c.id}/end`, {}, { expect: [409] })
      }
    }
    const all = Array.from({ length: users }, (_, i) => caller(i))
    await sleep(WARM)
    measuring = true
    const from = performance.now()
    while (performance.now() - from < seconds * 1000) {
      await sleep(Math.min(60000, seconds * 1000 - (performance.now() - from)))
      if (seconds > 120)
        console.log(
          `${Math.round((performance.now() - from) / 60000)} phút · ${count.calls} cuộc · ${count.turns} lượt · lỗi ${count.errors} · bận ${count.busy} · RAM ${Math.round(usage.at(-1)?.rss || 0)} MB · P95 ${pct(times.total, 0.95)} ms`,
        )
    }
    measuring = false
    running = false
    await Promise.all(all)
    // Vết Agent và thời gian lượt nói được ghi sau, chờ lần ghi cuối.
    await sleep(3000)
  } finally {
    server.kill()
    if (server.exitCode === null) await once(server, 'exit')
  }
  // Đối chiếu từng lượt máy chủ đã nhận với kho dữ liệu, sau khi máy chủ đã tắt hẳn.
  const check = new DatabaseSync(path, { readOnly: true })
  let lost = 0,
    extra = 0,
    missed = 0,
    doubled = 0
  for (const [id, lines] of said) {
    const turns = JSON.parse(check.prepare('SELECT turns FROM calls WHERE id=?').get(id).turns)
    const kept = turns.filter((t) => t.by === 'user')
    lost += Math.max(0, lines.length - kept.length)
    extra += Math.max(0, kept.length - lines.length)
  }
  for (const id of urgent.keys()) {
    const n = check.prepare('SELECT count(*) n FROM cases WHERE callId=? AND priority=0').get(id).n
    if (!n) missed++
    if (n > 1) doubled++
  }
  const repeated = check
    .prepare(
      'SELECT count(*) n FROM (SELECT caseId,channel,recipient,message FROM notifications GROUP BY 1,2,3,4 HAVING count(*)>1)',
    )
    .get().n
  check.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  const col = (k) => usage.map((u) => u[k])
  return {
    users,
    seconds,
    ...count,
    errorRate: count.requests ? count.errors / count.requests : 0,
    timeouts: Object.entries(kinds).reduce((n, [k, v]) => n + (/TimeoutError/.test(k) ? v : 0), 0),
    requestsPerSecond: Math.round((count.requests / seconds) * 10) / 10,
    ms: Object.fromEntries(
      Object.entries(times).map(([k, v]) => [
        k,
        { n: v.length, p50: pct(v, 0.5), p95: pct(v, 0.95), p99: pct(v, 0.99), max: pct(v, 1) },
      ]),
    ),
    // 100% là một nhân bận hoàn toàn.
    cpu: { p50: pct(col('cpu'), 0.5), max: pct(col('cpu'), 1) },
    ramMb: {
      first: pct(col('rss').slice(0, 10), 0.5),
      last: pct(col('rss').slice(-10), 0.5),
      max: pct(col('rss'), 1),
    },
    lagMs: { p95: pct(col('lag'), 0.95) },
    checked: { calls: said.size, lost, extra, urgent: urgent.size, missed, doubled, repeated },
    kinds,
    complaints: complaints.length,
    firstComplaints: [...new Set(complaints)].slice(0, 5),
  }
}

const rows = []
for (const users of levels) {
  const row = await level(users)
  rows.push(row)
  console.log(
    `${users} cuộc: nghe ${row.ms.stt.p50}/${row.ms.stt.p95} · hiểu ${row.ms.turn.p50}/${row.ms.turn.p95} · đọc ${row.ms.tts.p50}/${row.ms.tts.p95} · tổng ${row.ms.total.p50}/${row.ms.total.p95}/${row.ms.total.p99} ms · ${row.requestsPerSecond} yêu cầu/giây · quá giờ ${row.timeouts} · CPU ${row.cpu.p50}/${row.cpu.max}% · RAM ${row.ramMb.max} MB · lỗi ${row.errors}/${row.requests} · bận ${row.busy} · ${JSON.stringify(row.checked)}`,
  )
  if (Object.keys(row.kinds).length) console.log(row.kinds)
  if (row.complaints) console.log(row.complaints, row.firstComplaints)
}
writeFileSync(
  new URL(`./results/${name}.json`, import.meta.url),
  JSON.stringify(
    {
      at: new Date().toISOString(),
      simulated: true,
      machine: {
        cpu: cpus()[0].model,
        cores: cpus().length,
        ramGb: Math.round(totalmem() / 2 ** 30),
      },
      rows,
    },
    null,
    2,
  ) + '\n',
)

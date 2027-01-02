import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { checkBackup, saveBackup } from '../deploy/backup.js'

const clean = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^(VNPT_|CARELOOP_)/.test(k)),
)
async function boot(file) {
  const env = { ...clean, PORT: '0', CARELOOP_DB: file, CARELOOP_SKIP_ENV: '1', CARELOOP_TEST: '1', DATABASE_URL: '', REDIS_URL: '', VOICE_URL: '' } // prettier-ignore
  const child = spawn(process.execPath, ['server.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] }) // prettier-ignore
  let log = ''
  const base = await new Promise((done) =>
    child.stdout.on('data', (x) => {
      log += x
      const m = log.match(/CareLoop (http:\S+)/)
      if (m) done(m[1])
    }),
  )
  const as = async (role) => {
    const headers = { 'Content-Type': 'application/json', 'X-CareLoop-Client': role }
    const r = await fetch(base + '/api/auth/token', { method: 'POST', headers, body: JSON.stringify({ role }) }) // prettier-ignore
    headers.Authorization = 'Bearer ' + (await r.json()).token
    return async (path, body) => {
      const res = await fetch(base + path, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) }) // prettier-ignore
      return { status: res.status, headers: res.headers, data: await res.json() }
    }
  }
  const kill = async () => {
    const gone = new Promise((done) => child.once('exit', done))
    child.kill('SIGKILL')
    await gone
    await new Promise((r) => setTimeout(r, 300))
  }
  return { base, as, kill }
}

test('Máy chủ tắt đột ngột giữa cuộc gọi: bật lại thì nói tiếp được, không mất lượt, không trùng ca', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'careloop-recovery-'))
  const file = join(folder, 'thu.sqlite')
  let server = await boot(file)
  t.after(async () => {
    await server.kill()
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
  })
  let ask = await server.as('patient')
  const call = (await ask('/api/calls', { person: 12 })).data
  const db = new DatabaseSync(file, { readOnly: true })
  const { year } = db.prepare('SELECT year FROM people WHERE id=12').get()
  db.close()
  const before = (await ask(`/api/calls/${call.id}/turn`, { text: String(year), version: 1 })).data
  await server.kill()

  server = await boot(file)
  ask = await server.as('patient')
  const back = (await ask('/api/calls/' + call.id)).data.call
  assert.deepEqual([back.phase, back.turns.length], [before.phase, before.turns.length])
  const body = { text: 'Bác đau tức ngực, khó thở', version: back.turns.length }
  const said = await ask(`/api/calls/${call.id}/turn`, body)
  assert.equal(said.data.priority, 0)

  // Hai người trực bấm nhận cùng lúc: đúng một người được.
  const [a, b] = [await server.as('doctor'), await server.as('doctor')]
  const take = await Promise.all([a, b].map((x) => x(`/api/cases/${said.data.caseId}/take`, {})))
  assert.deepEqual(take.map((x) => x.status).sort(), [200, 409])

  // Giám sát: sống, sẵn sàng, mã yêu cầu riêng, lỗi không lộ đường dẫn mã nguồn.
  const plain = async (path) => {
    const r = await fetch(server.base + path)
    return [r.status, await r.json(), r.headers.get('x-request-id')]
  }
  const [live, ready, other] = [await plain('/health'), await plain('/ready'), await plain('/api/people/12')] // prettier-ignore
  assert.deepEqual([live[0], live[1]], [200, { ok: true }])
  assert.deepEqual([ready[0], ready[1]], [200, { ok: true, database: 'ok' }])
  assert.ok(live[2] && live[2] !== ready[2])
  assert.equal(other[0], 401)
  const bad = await a('/api/cases/999999/close', { note: 'Ca này không tồn tại để thử lỗi.' })
  assert.ok(bad.status >= 400 && bad.status < 500)
  assert.doesNotMatch(JSON.stringify(bad.data), /\.js|node:|SELECT| at /)

  // Sao lưu khi máy chủ đang chạy, bản sao mở lên chạy được và còn đủ cuộc gọi.
  const copy = join(folder, 'sao-luu.sqlite')
  const kept = await saveBackup(file, copy)
  assert.ok(kept.calls >= 1 && kept.cases >= 1)
  await assert.rejects(saveBackup(file, copy), /không ghi đè/)
  await server.kill()
  server = await boot(copy)
  const again = (await (await server.as('doctor'))('/api/calls/' + call.id)).data.call
  assert.equal(again.turns.length, said.data.turns.length)
  assert.deepEqual(checkBackup(copy), { ...kept, ...checkBackup(copy) })
})

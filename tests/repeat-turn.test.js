import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'

test('Gửi lại đúng lượt nói: một lượt, một ca khẩn, người gửi lại vẫn nhận kết quả', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'careloop-repeat-'))
  const file = join(folder, 'thu.sqlite')
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/^(VNPT_|CARELOOP_)/.test(k)),
  )
  const server = spawn(process.execPath, ['server.js'], {
    env: {
      ...env,
      PORT: '0',
      CARELOOP_DB: file,
      CARELOOP_SKIP_ENV: '1',
      CARELOOP_TEST: '1',
      DATABASE_URL: '',
      REDIS_URL: '',
      VOICE_URL: '',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(async () => {
    db?.close()
    const gone = new Promise((done) => server.once('exit', done))
    server.kill()
    await gone
    await new Promise((r) => setTimeout(r, 300))
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
  })
  let db
  let log = ''
  const base = await new Promise((done) =>
    server.stdout.on('data', (x) => {
      log += x
      const m = log.match(/CareLoop (http:\S+)/)
      if (m) done(m[1])
    }),
  )
  let auth = {}
  const post = async (path, body) => {
    const r = await fetch(base + '/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CareLoop-Client': 'patient', ...auth },
      body: JSON.stringify(body),
    })
    return [r.status, await r.json()]
  }
  const [, { token }] = await post('auth/token', { role: 'patient' })
  auth = { Authorization: 'Bearer ' + token }
  db = new DatabaseSync(file, { readOnly: true })
  const person = 12
  const { year } = db.prepare('SELECT year FROM people WHERE id=?').get(person)
  const [, call] = await post('calls', { person })
  await post(`calls/${call.id}/turn`, { text: String(year), version: 1 })
  const body = { text: 'Bác đau tức ngực, khó thở', version: 3 }
  // Ba lượt giống nhau cùng lúc, rồi một lượt gửi lại sau khi đã xong.
  const same = await Promise.all([1, 2, 3].map(() => post(`calls/${call.id}/turn`, body)))
  same.push(await post(`calls/${call.id}/turn`, body))
  for (const [status, out] of same) {
    assert.equal(status, 200)
    assert.equal(out.caseId, same[0][1].caseId)
    assert.equal(out.turns.length, 5)
    assert.equal(out.priority, 0)
  }
  // Cùng số lượt mà khác lời thì vẫn bị từ chối, không đè lên lời đã ghi.
  const [status] = await post(`calls/${call.id}/turn`, { text: 'Bác khỏe', version: 3 })
  assert.equal(status, 409)
  assert.equal(db.prepare('SELECT count(*) n FROM cases WHERE callId=?').get(call.id).n, 1)
})

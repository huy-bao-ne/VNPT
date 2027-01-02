import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { wav } from '../web/voice-client.js'

// Khóa giả. Máy chủ chạy thật, chỉ mạng ra ngoài là giả, nên không lượt nào tới VNPT.
const clean = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^(VNPT_|CARELOOP_)/.test(k)),
)
const keys = Object.fromEntries(['STT', 'TTS', 'SMARTBOT'].flatMap((n) => ['TOKEN_ID', 'TOKEN_KEY', 'ACCESS_TOKEN'].map((k) => [`VNPT_${n}_${k}`, 'gia']))) // prettier-ignore
async function boot(folder) {
  const mode = join(folder, 'mode')
  const env = { ...clean, ...keys, VNPT_SMARTBOT_BOT_ID: '00000000-0000-4000-8000-000000000000', VNPT_STT_MODE: 'track1', FAKE_MODE: mode, PORT: '0', CARELOOP_DB: join(folder, 'thu.sqlite'), CARELOOP_SKIP_ENV: '1', CARELOOP_LOCAL_DEMO: '1', CARELOOP_PREWARM_TTS: '0', DATABASE_URL: '', REDIS_URL: '', VOICE_URL: '' } // prettier-ignore
  const child = spawn(process.execPath, ['--import', new URL('./fake-outage.js', import.meta.url).href, 'server.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] }) // prettier-ignore
  let log = ''
  const base = await new Promise((done) =>
    child.stdout.on('data', (x) => {
      log += x
      const m = log.match(/CareLoop (http:\S+)/)
      if (m) done(m[1])
    }),
  )
  const headers = { 'Content-Type': 'application/json', 'X-CareLoop-Client': 'patient' }
  const login = await fetch(base + '/api/auth/token', { method: 'POST', headers, body: '{"role":"patient"}' }) // prettier-ignore
  headers.Authorization = 'Bearer ' + (await login.json()).token
  const ask = async (path, body, type) => {
    const from = performance.now()
    const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { ...headers, ...(type ? { 'Content-Type': type } : {}) }, body: type ? body : body && JSON.stringify(body) }) // prettier-ignore
    const json = r.headers.get('content-type')?.includes('json')
    return { status: r.status, data: json ? await r.json() : await r.arrayBuffer(), ms: performance.now() - from } // prettier-ignore
  }
  const kill = async () => {
    const gone = new Promise((done) => child.once('exit', done))
    child.kill('SIGKILL')
    await gone
    await new Promise((r) => setTimeout(r, 300))
  }
  return { ask, kill, set: (m) => writeFileSync(mode, m), sent: () => readFileSync(mode + '.log', 'utf8').trim().split('\n') } // prettier-ignore
}
const ODD = 'Dạo này cứ lâng lâng kiểu gì ấy cháu'
const URGENT = 'Bác đau tức ngực, khó thở quá'

for (const mode of ['offline', 'quota', 'auth', 'garbage', 'slow'])
  test(`VNPT hỏng kiểu “${mode}”: cuộc gọi vẫn chạy, câu khẩn vẫn mở ca ngay`, async (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'careloop-outage-'))
    writeFileSync(join(folder, 'mode'), 'ok')
    const server = await boot(folder)
    t.after(async () => {
      db.close()
      await server.kill()
      rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
    })
    const { ask } = server
    const db = new DatabaseSync(join(folder, 'thu.sqlite'), { readOnly: true })
    const year = (id) => String(db.prepare('SELECT year FROM people WHERE id=?').get(id).year)
    const cases = (id) => db.prepare('SELECT priority FROM cases WHERE callId=?').all(id)
    const open = async (person) => {
      const c = (await ask('/api/calls', { person })).data
      return (await ask(`/api/calls/${c.id}/turn`, { text: year(person), version: 1 })).data
    }
    const say = (c, text) => ask(`/api/calls/${c.id}/turn`, { text, version: c.turns.length })
    let call = await open(12)
    // Dịch vụ hỏng giữa cuộc gọi.
    server.set(mode)
    const odd = await say(call, ODD)
    assert.equal(odd.status, 200)
    assert(odd.data.turns.at(-1).text.length > 5, 'người bệnh vẫn được trả lời')
    assert(odd.ms < 4500, `trả lời sau ${Math.round(odd.ms)} ms`)
    assert.equal(odd.data.turns.at(-2).text, ODD)
    // Nhận dạng và giọng đọc báo lỗi rõ, không treo và không lộ khóa.
    const sound = Buffer.from(wav(Float32Array.from({ length: 16000 }, (_, i) => Math.sin(i / 9) / 3))) // prettier-ignore
    if (mode !== 'slow') {
      const heard = await ask(`/api/voice/stt?id=${call.id}&version=${odd.data.turns.length}`, sound, 'audio/wav') // prettier-ignore
      assert(heard.status >= 400, 'không được bịa lời khi chưa nghe được')
      assert.doesNotMatch(JSON.stringify(heard.data), /gia"|\.js| at /i)
    }
    const urgent = await say(odd.data, URGENT)
    assert.equal(urgent.data.priority, 0)
    assert(urgent.ms < 1500, `câu khẩn mất ${Math.round(urgent.ms)} ms`)
    assert.equal(cases(call.id).filter((c) => c.priority === 0).length, 1)
    // Gửi lại đúng lượt đó (mạng chớp) không mở thêm ca.
    const again = await say(odd.data, URGENT)
    assert(again.status === 409 || again.data.caseId === urgent.data.caseId)
    assert.equal(cases(call.id).length, 1)
    // Hết hạn mức hoặc sai khóa: nghỉ gọi, không đốt thêm lượt của VNPT.
    if (['quota', 'auth'].includes(mode)) {
      call = await open(11)
      const count = () => server.sent().filter((x) => x === mode + ' bot').length
      const before = count()
      assert.equal(before, 1)
      await say(call, ODD)
      assert.equal(count(), before)
    }
  })

test('VNPT mất rồi có lại, máy chủ khởi động lại giữa lúc đó: nói tiếp được, không trùng ca', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'careloop-outage-'))
  writeFileSync(join(folder, 'mode'), 'offline')
  let server = await boot(folder)
  t.after(async () => {
    await server.kill()
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
  })
  const db = new DatabaseSync(join(folder, 'thu.sqlite'), { readOnly: true })
  const { year } = db.prepare('SELECT year FROM people WHERE id=12').get()
  db.close()
  let c = (await server.ask('/api/calls', { person: 12 })).data
  c = (await server.ask(`/api/calls/${c.id}/turn`, { text: String(year), version: 1 })).data
  c = (await server.ask(`/api/calls/${c.id}/turn`, { text: ODD, version: c.turns.length })).data
  await server.kill()
  server = await boot(folder)
  server.set('ok')
  const back = (await server.ask('/api/calls/' + c.id)).data.call
  assert.deepEqual([back.phase, back.turns.length], [c.phase, c.turns.length])
  // Lượt cuối trước khi sập gửi lại: nhận lại đúng kết quả cũ, không ghi hai lần.
  const old = await server.ask(`/api/calls/${c.id}/turn`, { text: ODD, version: c.turns.length - 2 }) // prettier-ignore
  assert.deepEqual([old.status, old.data.turns.length], [200, c.turns.length])
  const sound = Buffer.from(wav(Float32Array.from({ length: 16000 }, (_, i) => Math.sin(i / 9) / 3))) // prettier-ignore
  const heard = await server.ask(`/api/voice/stt?id=${c.id}&version=${c.turns.length}`, sound, 'audio/wav') // prettier-ignore
  assert.deepEqual([heard.status, heard.data.transcript], [200, 'bác thấy bình thường'])
  const said = await server.ask(`/api/calls/${c.id}/turn`, { text: URGENT, version: c.turns.length }) // prettier-ignore
  assert.equal(said.data.priority, 0)
})

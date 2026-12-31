// Chạy máy chủ thật với khóa VNPT giả, để các đường dẫn chỉ hoạt động khi có khóa cũng được thử.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/store.js'
import { VISITS, playVisit } from '../deploy/demo-memory.js'

test('Có khóa VNPT: AI đọc được từng câu trong cuộc gọi và không gửi tên người bệnh', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'careloop-voice-'))
  // Hôm qua người bệnh đã báo chóng mặt, nên hôm nay AI gọi tên và hỏi tiếp.
  const clock = { now: Date.now() - 86400000 }
  const store = createStore(join(folder, 'thu.sqlite'), true, () => clock.now)
  playVisit(store, clock, 9, VISITS[0])
  store.db.close()
  const key = (kind) => ({
    [`VNPT_${kind}_TOKEN_ID`]: 'thu',
    [`VNPT_${kind}_TOKEN_KEY`]: 'thu',
    [`VNPT_${kind}_ACCESS_TOKEN`]: 'thu',
  })
  const server = spawn(
    process.execPath,
    ['--import', new URL('./fake-vnpt.js', import.meta.url).href, 'server.js'],
    {
      env: {
        ...process.env,
        PORT: '0',
        CARELOOP_DB: join(folder, 'thu.sqlite'),
        CARELOOP_SKIP_ENV: '1',
        CARELOOP_LOCAL_DEMO: '1',
        CARELOOP_TEST: '',
        CARELOOP_PREWARM_TTS: '0',
        DATABASE_URL: '',
        REDIS_URL: '',
        ...key('TTS'),
        ...key('STT'),
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  )
  t.after(async () => {
    const gone = new Promise((done) => server.once('exit', done))
    server.kill()
    await gone
    await new Promise((r) => setTimeout(r, 300))
    rmSync(folder, { recursive: true, force: true })
  })
  let log = ''
  const base = await new Promise((done) =>
    server.stdout.on('data', (x) => {
      log += x
      const m = log.match(/CareLoop (http:\S+)/)
      if (m) done(m[1])
    }),
  )
  let cookie = ''
  const post = (path, body) =>
    fetch(base + '/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CareLoop-Client': 'patient', cookie },
      body: JSON.stringify(body),
    })
  cookie = (await post('auth/token', { role: 'patient' })).headers.get('set-cookie').split(';')[0]
  let call = await (await post('calls', { person: 9 })).json()
  const speak = () => post('voice/tts', { callId: call.id, version: call.turns.length })
  assert.equal((await speak()).status, 200)
  call = await (await post(`calls/${call.id}/turn`, { text: '1957', version: 1 })).json()
  // Màn hình có gọi tên, câu gửi đi đọc thì không.
  assert.match(call.turns.at(-1).text, /bác Thu/)
  const spoken = await speak()
  assert.equal(spoken.status, 200)
  assert.equal(spoken.headers.get('content-type'), 'audio/wav')
  const texts = [...log.matchAll(/^FAKE (.+)$/gm)]
    .map((m) => JSON.parse(m[1]))
    .filter((r) => r.url.includes('tts-service'))
    .map((r) => JSON.parse(r.body).text)
  assert.equal(texts.length, 2)
  assert.match(texts[1], /^Cảm ơn bác\./)
  assert.doesNotMatch(texts.join(' '), /Thu/)
})

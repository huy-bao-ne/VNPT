import test from 'node:test'
import assert from 'node:assert/strict'
import { createGuard, deadline, keepConnections } from '../src/vnpt/guard.js'
import { limiter, smartVoice } from '../src/voice.js'
import { createVnptSmartBot } from '../src/vnpt/smartbot.js'
import { wav } from '../web/voice-client.js'

const down = () => Promise.reject(new TypeError('fetch failed'))
const fail =
  (code, status = 502) =>
  () =>
    Promise.reject(Object.assign(Error(code), { code, status }))
test('Đứt đường truyền thì thử lại đúng một lần, sai khóa và hết hạn mức thì không', async () => {
  for (const [work, tries] of [
    [down, 2],
    [fail('auth'), 1],
    [fail('quota', 429), 1],
    [fail('timeout', 504), 1],
    [fail('unclear', 422), 1],
  ]) {
    let n = 0
    await assert.rejects(createGuard('stt').call(() => (n++, work())))
    assert.equal(n, tries)
  }
  let n = 0
  assert.equal(await createGuard('stt').call(() => (n++ ? 'được' : down())), 'được')
})
test('Năm lỗi liên tiếp thì ngắt mạch, hết giờ nghỉ chỉ một lượt đi thử rồi mở lại', async () => {
  let t = 1000
  const g = createGuard('smartbot', { now: () => t, retries: 0 })
  let calls = 0
  for (let i = 0; i < 5; i++) await assert.rejects(g.call(() => (calls++, down())))
  assert.equal(g.state, 'open')
  const from = performance.now()
  await assert.rejects(
    g.call(() => calls++),
    /Tạm ngừng gọi/,
  )
  assert.ok(performance.now() - from < 20)
  assert.equal(calls, 5)
  t += 15001
  let release
  const probe = g.call(() => new Promise((r) => (release = r)))
  await assert.rejects(
    g.call(() => calls++),
    /Tạm ngừng gọi/,
  )
  release('ổn')
  assert.equal(await probe, 'ổn')
  assert.equal(g.state, 'closed')
})
test('Hết hạn mức thì nghỉ ngay, mỗi lần hỏng tiếp nghỉ lâu gấp đôi, quản trị viên vẫn thử được', async () => {
  let t = 0
  const g = createGuard('stt', { now: () => t })
  await assert.rejects(g.call(fail('quota', 429)))
  assert.equal(g.info().retryInSec, 5)
  t += 5000
  await assert.rejects(g.call(fail('quota', 429)))
  assert.equal(g.info().retryInSec, 10)
  assert.equal(await g.call(async () => 1, { force: true }), 1)
  assert.equal(g.state, 'closed')
})
test('Câu nghe không ra chữ không làm ngắt mạch', async () => {
  const g = createGuard('stt')
  for (let i = 0; i < 8; i++) await assert.rejects(g.call(fail('unclear', 422)))
  assert.equal(g.state, 'closed')
})
test('Người gọi bỏ đi thì không gọi VNPT nữa và không tính là lỗi dịch vụ', async () => {
  const env = { VNPT_STT_TOKEN_ID: 'a', VNPT_STT_TOKEN_KEY: 'b', VNPT_STT_ACCESS_TOKEN: 'c' }
  let sent = 0
  const voice = smartVoice(env, (url, { signal }) => {
    sent++
    return new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)))
  })
  const stop = new AbortController()
  const long = Buffer.from(wav(new Float32Array(16000 * 6)))
  const asked = voice.transcribe(long, { signal: stop.signal })
  setTimeout(() => stop.abort(), 20)
  await assert.rejects(asked, { code: 'cancelled' })
  await assert.rejects(voice.transcribe(long, { signal: stop.signal }), { code: 'cancelled' })
  assert.equal(sent, 1)
  assert.equal(voice.info().guards.stt.state, 'closed')
  const line = limiter(1, 2)
  let done
  const first = line.run(() => new Promise((r) => (done = r)))
  let ran = false
  const second = line.run(() => (ran = true), stop.signal)
  done()
  await first
  await assert.rejects(second, { code: 'cancelled' })
  assert.equal(ran, false)
})
test('SmartBot thử lại nằm trong cùng hạn chờ, không làm lượt nói dài gấp đôi', async () => {
  const env = {
    VNPT_SMARTBOT_TOKEN_ID: 'a',
    VNPT_SMARTBOT_TOKEN_KEY: 'b',
    VNPT_SMARTBOT_ACCESS_TOKEN: 'c',
    VNPT_SMARTBOT_BOT_ID: 'd',
  }
  let n = 0
  const bot = createVnptSmartBot(env, (url, { signal }) =>
    n++
      ? new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)))
      : down(),
  )
  const from = performance.now()
  await assert.rejects(bot.converse({ text: 'Bác mệt', timeoutMs: 200 }))
  assert.equal(n, 2)
  assert.ok(performance.now() - from < 400)
})
test('Giữ được kết nối lâu hơn mặc định và hạn chờ vẫn chạy', async () => {
  await fetch('data:,').then((r) => r.text())
  const key = Symbol.for('undici.globalDispatcher.1')
  const initial = globalThis[key]
  try {
    if (initial?.constructor.name === 'EnvHttpProxyAgent') {
      // Giữ nguyên kết nối qua proxy của môi trường.
      assert.equal(await keepConnections(), false)
      assert.equal(globalThis[key], initial)
    } else {
      assert.equal(await keepConnections(), true)
      assert.notEqual(globalThis[key], initial)
    }
  } finally {
    globalThis[key] = initial
  }
  await assert.rejects(
    new Promise((_, no) => {
      const s = deadline(20)
      s.addEventListener('abort', () => no(s.reason))
    }),
    { name: 'TimeoutError' },
  )
})

test('Hàng chờ: quá lâu thì báo bận, người sau vẫn được tới lượt', async () => {
  const line = limiter(1, 5, 60)
  let free
  const first = line.run(() => new Promise((r) => (free = r)))
  await assert.rejects(
    line.run(() => 'quá lâu'),
    { status: 429 },
  )
  const later = line.run(() => 'tới lượt')
  free('xong')
  assert.equal(await first, 'xong')
  assert.equal(await later, 'tới lượt')
  assert.equal(line.stats.active, 0)
  assert.equal(line.stats.rejected, 1)
  assert.equal(await line.run(() => 'còn dùng được'), 'còn dùng được')
})

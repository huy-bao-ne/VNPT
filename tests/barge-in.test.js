import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bargeDetector, isEcho, noiseFloor } from '../web/barge-in.js'
import { waitAfter } from '../web/voice-client.js'
import { sentences } from '../src/speech.js'
import { createStore } from '../src/store.js'

// Mỗi bước 50 ms như trên trang. Lời nói có chữ to chữ nhỏ và chỗ nghỉ: nhịp đều từng che mất lỗi
// bỏ sót một phần năm số lần nói chen.
// Độ to lấy theo giọng đọc VNPT: trợ lý khoảng 0,17, người bệnh khoảng 0,15.
function speech(seed, loud, soft = 0.35) {
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const level = []
  while (level.length < 8000) {
    const length = 120 + 160 * rand()
    const peak = loud * (soft + (1 - soft) * rand())
    for (let i = 0; i < length; i++) level.push(peak * Math.sin((Math.PI * i) / length))
    const rest = rand() < 0.15 ? 150 + 250 * rand() : 10 + 40 * rand()
    for (let i = 0; i < rest; i++) level.push(0)
  }
  return level
}
function run({ seed = 7, speaker = true, echo = 0.35, delay = 60, noise = 0.004, talk = null }) {
  const detector = bargeDetector({ speaker })
  const floor = noiseFloor()
  const bot = speech(seed, 0.17)
  const person = speech(seed + 1, 0.15, 0.55)
  const played = []
  let at = 0,
    silent = false,
    probed = 0
  for (let t = 50; at < 7000; t += 50) {
    for (let i = 0; i < 50; i++) played.push(silent ? 0 : bot[at++])
    const heard = (played[t - 1 - delay] || 0) * echo
    const voice = talk && t >= talk ? person[t - talk] || 0 : 0
    const mic = Math.hypot(heard, voice, noise)
    const event = detector.push({
      t,
      mic,
      out: Math.max(...played.slice(-60)),
      floor: floor.push(t, mic),
    })
    if (event === 'probe') {
      silent = true
      probed = t
    }
    if (event === 'reject') silent = false
    if (event === 'confirm') return { at: t, silentAt: probed }
  }
  return { at: null }
}

test('Tiếng loa của trợ lý không bao giờ bị nhận là người bệnh', () => {
  for (let seed = 1; seed <= 20; seed++)
    for (const speaker of [true, false])
      for (const echo of speaker ? [0.05, 0.35, 0.8] : [0, 0.05, 0.12])
        // Loa trễ hơn nữa thì lời vọng bị chặn ở bước nhận dạng, tests/barge-in.js thử với 250 ms.
        for (const delay of [0, 60, 120])
          for (const noise of [0.002, 0.012]) {
            const { at } = run({ seed, speaker, echo, delay, noise })
            assert.equal(at, null, JSON.stringify({ seed, speaker, echo, delay, noise, at }))
          }
})

test('Người bệnh nói chen: không bỏ sót, hầu hết im trong 300 ms', () => {
  const waits = []
  for (let seed = 1; seed <= 30; seed++)
    for (const [speaker, echo, delay, noise] of [
      [true, 0.1, 60, 0.002],
      [true, 0.35, 120, 0.002],
      [true, 0.3, 80, 0.012],
      [false, 0.05, 20, 0.002],
    ]) {
      const talk = 800 + 40 * seed
      const { at, silentAt } = run({ seed, speaker, echo, delay, noise, talk })
      assert(at, 'Bỏ sót người bệnh: ' + JSON.stringify({ seed, speaker, echo, delay, noise }))
      waits.push(silentAt - talk)
    }
  waits.sort((a, b) => a - b)
  const p95 = waits[Math.floor(waits.length * 0.95)]
  assert(p95 <= 300, 'P95 ' + p95 + ' ms')
})

test('Lớp chặn lời vọng giữ lại mọi câu có dấu hiệu nguy hiểm', () => {
  const spoken = 'Sáng nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ? Bác có đau ngực không ạ?'
  assert(isEcho('bác đã uống thuốc theo đơn', spoken))
  assert(!isEcho('Bác có đau ngực không', spoken))
  assert(!isEcho('uống thuốc rồi', spoken), 'Câu ngắn không bị bỏ')
  assert(!isEcho('Khoan bác chưa nghe rõ câu đó', spoken))
  // Đáp gần trùng lời câu hỏi vẫn là câu trả lời, không được bỏ.
  const asked = 'Bác đã uống thuốc sáng nay chưa ạ?'
  assert(isEcho('Bác đã uống thuốc sáng nay', asked))
  for (const text of ['Bác đã uống thuốc sáng nay rồi', 'Bác không uống thuốc sáng nay'])
    assert(!isEcho(text, asked), text)
  for (const text of ['Bác tím tái cả môi rồi', 'Bác sắp xỉu trong nhà', 'Bác bị ngộp từ sáng'])
    assert(!isEcho(text, text), text)
})

test('Khoảng chờ sau lời nói: khẩn gửi ngay, đủ ý chờ ngắn, bỏ lửng chờ thêm', () => {
  assert.equal(waitAfter('Bác đau ngực', 'urgent', 950), 0)
  assert.equal(waitAfter('Ừ rồi con', 'done', 950), 500)
  assert.equal(waitAfter('Ừ rồi con', 'done', 1500, true), 900)
  assert.equal(waitAfter('Từ hôm qua', 'open', 950), 950)
  assert.equal(waitAfter('Bác có uống thuốc nhưng mà', 'done', 950), 1650)
})

test('Chuẩn bị trước câu hỏi tiếp theo, hết cuộc gọi thì thôi', (t) => {
  let now = Date.parse('2026-12-28T08:00:00+07:00')
  const s = createStore(':memory:', true, () => now)
  t.after(() => s.db.close())
  const say = (c, text) => s.respond(c.id, text, c.turns.length)
  const begin = () => {
    const c = s.start(26)
    return say(c, String(s.profile(26).year))
  }
  say(begin(), 'Bác hơi chóng mặt.')
  now += 86400000
  // Hôm sau trợ lý hỏi lại chóng mặt trước, nên câu hỏi thuốc đã được đọc sẵn.
  const c = begin()
  const { lines } = s.nextLines(c.id)
  const after = say(c, 'Hổng có')
  const question = sentences(after.turns.at(-1).text).at(-1)
  assert.match(question, /uống thuốc/)
  assert(lines.flatMap(sentences).includes(question), question + ' <> ' + lines.join(' | '))
  say(after, 'Bác đau ngực quá')
  assert.deepEqual(s.nextLines(c.id).lines, [])
})

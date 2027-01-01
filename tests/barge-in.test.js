import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bargeDetector, isEcho, noiseFloor } from '../web/barge-in.js'
import { waitAfter } from '../web/voice-client.js'
import { sentences } from '../src/speech.js'
import { createStore } from '../src/store.js'

// Mô phỏng 20 ms một bước: loa phát out(t), micro nghe tiếng vọng trễ cộng với tiếng người bệnh.
// Loa im trong lúc máy đang dò, đúng như trang người bệnh làm.
function run({ speaker = true, echo = 0.5, delay = 60, noise = 0.004, talk = null, ms = 12000 }) {
  const detector = bargeDetector({ speaker })
  const floor = noiseFloor()
  const played = []
  let silent = false,
    probes = 0,
    seed = 7
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  for (let t = 0; t < ms; t += 20) {
    const out = silent ? 0 : 0.12 * Math.abs(Math.sin(t / 130) * Math.sin(t / 700)) + 0.01 * rand()
    played.push(out)
    const heard = (played[played.length - 1 - delay / 20] || 0) * echo * (0.85 + 0.3 * rand())
    const voice = talk && t >= talk.at ? talk.level * (0.6 + 0.4 * Math.abs(Math.sin(t / 60))) : 0
    const mic = Math.hypot(heard, voice, noise * (0.7 + 0.6 * rand()))
    const event = detector.push({ t, mic, out, floor: floor.push(t, mic) })
    if (event === 'probe') (probes++, (silent = true))
    if (event === 'reject') silent = false
    if (event === 'confirm') return { at: t, probes }
  }
  return { at: null, probes }
}

test('Tiếng loa của trợ lý không bao giờ bị nhận là người bệnh', () => {
  for (const speaker of [true, false])
    for (const echo of speaker ? [0.1, 0.5, 0.9, 1.3] : [0, 0.05, 0.15])
      // Loa trễ hơn 160 ms thì bước này có thể nghi nhầm. Lúc đó lời vọng bị chặn ở bước nhận dạng,
      // phần này do tests/barge-in.js thử với loa không dây trễ 250 ms.
      for (const delay of [0, 60, 120])
        for (const noise of [0.002, 0.01]) {
          const { at } = run({ speaker, echo, delay, noise })
          assert.equal(at, null, JSON.stringify({ speaker, echo, delay, noise, at }))
        }
})

test('Người bệnh nói chen thì trợ lý im trong 300 ms', () => {
  for (const [speaker, echo] of [
    [true, 0.1],
    [true, 0.5],
    [false, 0.05],
  ])
    for (const at of [1500, 4000, 7300]) {
      const heard = run({ speaker, echo, talk: { at, level: 0.16 } })
      assert(heard.at !== null, 'Không nhận ra người bệnh')
      // Trợ lý đã im từ lúc bắt đầu dò, sớm hơn lúc xác nhận ít nhất một khoảng chờ tiếng vang.
      assert(heard.at - at - (speaker ? 160 : 50) <= 300, String(heard.at - at))
    }
})

test('Lớp chặn lời vọng giữ lại mọi câu có dấu hiệu nguy hiểm', () => {
  const spoken = 'Sáng nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ? Bác có đau ngực không ạ?'
  assert(isEcho('bác đã uống thuốc theo đơn', spoken))
  assert(!isEcho('Bác có đau ngực không', spoken))
  assert(!isEcho('uống thuốc rồi', spoken), 'Câu ngắn không bị bỏ')
  assert(!isEcho('Khoan bác chưa nghe rõ câu đó', spoken))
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

import test from 'node:test'
import assert from 'node:assert/strict'
import { isThinking, micFeatures, paceOf, speechGate, voicedness } from '../web/vad.js'
import { waitAfter } from '../web/voice-client.js'
import { createCallMonitor } from '../web/call-monitor.js'

const RATE = 48000
const fill = (fn) => Float32Array.from({ length: 2048 }, (_, i) => fn(i / RATE))
// Giọng giả: nhịp rung cơ bản cùng các họa âm.
const voice = (hz, level) =>
  fill((t) => level * [1, 0.6, 0.4, 0.3].reduce((s, a, k) => s + a * Math.sin(2 * Math.PI * hz * (k + 1) * t), 0)) // prettier-ignore
let r = 7
const rand = () => (r = (r * 1103515245 + 12345) % 2147483648) / 1073741824 - 1

test('Giọng nam trầm tới giọng nữ cao đều nhận ra là tiếng rung, tiếng ồn và tiếng ly thì không', () => {
  for (const hz of [85, 120, 200, 320]) assert.ok(voicedness(voice(hz, 0.02), RATE) > 0.8, hz)
  assert.ok(
    voicedness(
      fill(() => rand() * 0.1),
      RATE,
    ) < 0.7,
  )
  assert.ok(
    voicedness(
      fill((t) => 0.1 * Math.sin(t * 15000)),
      RATE,
    ) < 0.7,
  )
  assert.equal(
    voicedness(
      fill(() => 0),
      RATE,
    ),
    null,
  )
})
test('Nói nhỏ vẫn được nhận, tiếng động ngắn thì bỏ, nói khàn kéo dài thì nhận', () => {
  const run = (rows) => {
    const g = speechGate()
    return rows.map(([rms, tone], i) => g.push({ t: i * 50, rms, floor: 0.003, tone }))
  }
  assert.deepEqual(run([[0.01, 0.9], [0.01, 0.9]]), [true, true]) // prettier-ignore
  assert.deepEqual(run(Array(4).fill([0.2, 0.2])), [false, false, false, false])
  assert.equal(run(Array(12).fill([0.05, 0.2])).at(-1), true)
  // Phụ âm gió giữa câu không bị coi là ngừng nói.
  assert.deepEqual(run([[0.05, 0.9], [0.04, 0.1], [0.04, 0.1], [0.05, 0.9]]), Array(4).fill(true)) // prettier-ignore
})
test('Người hay ngừng lâu giữa câu được chờ lâu hơn, không ai bị chờ ngắn đi', () => {
  const p = paceOf()
  assert.equal(p.wait(950), 950)
  p.resumed(900)
  assert.equal(p.wait(950), 950, 'Một lần chưa đủ để kết luận')
  p.resumed(880)
  assert.equal(p.wait(950), 1180)
  for (let i = 0; i < 6; i++) p.resumed(5000)
  assert.equal(p.wait(950), 1850, 'Có mức trần')
  for (let i = 0; i < 6; i++) p.resumed(300)
  assert.equal(p.wait(950), 950)
})
test('Câu đang nghĩ được chờ thêm, câu khẩn vẫn đi ngay', () => {
  for (const s of ['Ờ để bác nhớ xem', 'Ừm', 'Thuốc đó tên là… ờ', 'Chờ bác chút', 'Đợi tui một xíu', 'Hình như là'])
    assert.ok(isThinking(s), s) // prettier-ignore
  for (const s of ['Bác uống thuốc rồi', 'Bác đau ngực', 'Không nhớ', 'Ừ', 'Hình như hết rồi'])
    assert.ok(!isThinking(s), s)
  assert.equal(waitAfter('Để bác nhớ xem', 'done', 950), 2450)
  assert.equal(waitAfter('Ờ', 'urgent', 950), 0)
})
test('Biết trình duyệt có bật lọc vọng thật hay không', () => {
  const of = (s) => micFeatures({ getSettings: () => s })
  assert.deepEqual(of({ echoCancellation: false, noiseSuppression: true }), { echo: 'off', noise: 'on', gain: 'unknown' }) // prettier-ignore
  assert.equal(of({ echoCancellation: 'all' }).echo, 'on')
  assert.equal(micFeatures({}).echo, 'unknown')
})
test('Người bệnh xin chờ thì không bị hỏi dồn, đang theo dõi dấu hiệu khẩn thì vẫn hỏi đúng giờ', () => {
  const limits = () => ({
    silenceAskSec: 10,
    silenceUrgentSec: 5,
    silenceConfirmSec: 8,
    tapAskSec: 30,
  })
  for (const [waiting, urgent, at] of [
    [false, false, 10],
    [true, false, 30],
    [true, true, 5],
  ]) {
    // prettier-ignore
    let t = 0,
      asked = 0
    const m = createCallMonitor({
      limits,
      send: async () => ({}),
      onAsk: () => asked++,
      now: () => t,
    })
    m.watch(1, urgent)
    m.set({ handsFree: true, mic: 'on', waiting })
    for (; t < (at - 1) * 1000; t += 500) m.tick()
    assert.equal(asked, 0)
    t = (at + 1) * 1000
    m.tick()
    assert.equal(asked, 1, `${waiting} ${urgent}`)
    m.stop()
  }
})

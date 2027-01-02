import assert from 'node:assert/strict'
import test from 'node:test'
import { LINES, blame, tally } from '../datasets/noise-check.js'
import { roomify } from '../datasets/score-voice.js'
import { wav } from '../web/voice-client.js'

const tone = (hz, n = 16000) => Buffer.from(wav(Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * hz * i) / 16000) / 4))) // prettier-ignore
const power = (b) => { let s = 0; for (let i = 44; i < b.length; i += 2) s += b.readInt16LE(i) ** 2; return s / ((b.length - 44) / 2) } // prettier-ignore
test('Năm kiểu ồn: tiếng xe to hơn phòng yên tĩnh, người nói xen chỉ có khi có giọng thứ hai', () => {
  const quiet = (noise, other) => power(roomify(tone(200), { noise, distance: 'far' }, 1, other))
  const base = quiet('quiet')
  for (const noise of ['fan', 'tv', 'road']) assert(quiet(noise) > base * 1.01, noise)
  assert(Math.abs(quiet('talker') / base - 1) < 0.01)
  assert(quiet('talker', tone(700)) > base * 1.3)
})
test('Chỉ đúng bước làm sai: tiếng ồn, giọng đọc hoặc nghe, hiểu ý, A12', () => {
  const pain = LINES.find((r) => r.expect === 'urgent')
  const drug = LINES.find((r) => r.drug === 'Losartan')
  assert.equal(blame(pain, pain.text, pain.text), null)
  assert.equal(blame(pain, 'cơm chín chưa con', pain.text), 'stt_noise')
  assert.equal(blame(pain, 'cơm chín chưa con', 'cơm chín chưa con'), 'stt_or_tts')
  assert.equal(blame({ ...drug, drug: 'Warfarin' }, drug.text, drug.text), 'a12')
})
test('Bảng tổng đếm đủ câu và tách được lần A12 tự xác minh sai', () => {
  const rows = LINES.map((r) => ({ ...r, noise: 'quiet', heard: r.text }))
  const { all } = tally(rows)
  assert.deepEqual([all.n, all.wer, all.intent.right, all.drug.right, all.a12.wrong, all.missedUrgent.missed], [24, 0, 12, 12, 0, 0]) // prettier-ignore
  const swapped = tally([{ ...LINES.find((r) => r.drug === 'Losartan'), noise: 'quiet', heard: 'Bác uống metformin mỗi sáng' }]) // prettier-ignore
  assert.equal(swapped.all.a12.wrong, 1)
})

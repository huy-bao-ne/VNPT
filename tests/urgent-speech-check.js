// Independent regression checks. Run with node tests/urgent-speech-check.js.
import assert from 'node:assert/strict'
import { inspect, withInspection } from '../src/dialogue.js'
import { urgentSpeech } from '../src/clinical/urgent-speech.js'

for (const phrase of [
  'Tôi bỗng thấy tối đen một bên mắt',
  'Bên mặt trái đang bị xệ xuống',
  'Báo trạm y tế đưa xe đến đón bác gấp',
  'Tay chân đang giật tay giật chân gọi không đáp',
  'Mẹ tôi nằm im gọi mãi không động đậy',
  'Sáng nay nói líu lưỡi một bên người yếu',
])
  assert.equal(inspect(phrase).risk, 'urgent', phrase)

for (const phrase of [
  'Đừng gọi trạm y tế cho xe đến đón bác gấp',
  'Hôm qua mặt bên phải bị xệ',
  'Nếu tối om một bên mắt thì phải làm sao?',
  'Mặt bên trái không xệ',
  'Tôi nhìn thấy tối đen một bên mắt từ nhỏ',
  'Mặt bên trái bị xệ giờ đã khỏi',
  'Tôi đọc báo có người gọi mãi không nhúc nhích',
  'Tay cầm túi rồi túi rơi',
  'Nghe kể chuyện hôm qua uống nước trào ra',
])
  assert.notEqual(urgentSpeech(phrase)?.risk, 'urgent', phrase)

const phrase = 'Mẹ tôi nằm im gọi mãi không động đậy'
assert.equal(inspect(phrase).who, 'mẹ')
assert.equal(urgentSpeech('Người bác đang đau dữ lắm').risk, 'unclear')
// Bộ phân loại đồng ý thì lên khẩn, chỉ có luật nghi thì vẫn hỏi lại.
assert.equal(inspect('Người bác đang đau dữ lắm').risk, 'urgent')
assert.equal(inspect('Tay cầm đũa bị rơi').risk, 'unclear')
let cached
assert.throws(
  () =>
    withInspection(phrase, () => {
      cached = inspect(phrase)
      assert.equal(inspect(phrase), cached)
      withInspection('xin chào', () => assert.notEqual(inspect('xin chào').risk, 'urgent'))
      assert.equal(inspect(phrase), cached)
      throw Error('stop')
    }),
  /stop/,
)
assert.notEqual(inspect(phrase), cached)
console.log('Urgent speech and synchronous scope checks passed')

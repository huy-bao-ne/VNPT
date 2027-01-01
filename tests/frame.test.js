import test from 'node:test'
import assert from 'node:assert/strict'
import { readFrame } from '../src/clinical/frame.js'
import { readAnswer } from '../src/clinical/answers.js'
import { speechIssues } from '../src/clinical/speech-trust.js'
import { screen } from '../src/dialogue.js'
import { createStore } from '../src/store.js'
import { frameLine } from '../web/frame.js'

const KEYS = ['subject', 'time', 'polarity', 'hypothetical', 'act', 'symptoms', 'denied', 'severity', 'duration', 'progression', 'needsConfirmation', 'issues', 'evidence'] // prettier-ignore
const check = (text, want) => {
  const got = readFrame(text)
  for (const [k, v] of Object.entries(want)) assert.deepEqual(got[k], v, `${text}: ${k}`)
}

test('Tám câu mẫu của giai đoạn 16.5.3', () => {
  assert.deepEqual(Object.keys(readFrame('Bác đang đau ngực')), KEYS)
  check('Bác đang đau ngực', { subject: 'self', time: 'current', polarity: 'positive', symptoms: ['chest_pain'] }) // prettier-ignore
  check('Bác không đau ngực', { polarity: 'negative', symptoms: [], denied: ['chest_pain'] })
  check('Hôm qua bác đau ngực nhưng giờ đỡ rồi', { time: 'past', progression: 'improving', needsConfirmation: true }) // prettier-ignore
  check('Nếu đau ngực thì phải làm sao?', { hypothetical: true, act: 'ask_advice', symptoms: [], needsConfirmation: true }) // prettier-ignore
  check('Chồng bác đang đau ngực', { subject: 'family', act: 'report_other', symptoms: ['chest_pain'] }) // prettier-ignore
  check('Bác không đau ngực nhưng đang khó thở', { symptoms: ['dyspnea'], denied: ['chest_pain'] })
  check('Bác uống rồi, à không, bác chưa uống', { polarity: 'corrected', act: 'answer' })
  check('Bác không nhớ mình uống thuốc chưa', { polarity: 'uncertain', needsConfirmation: true })
})
test('Ai, lúc nào và đang muốn gì', () => {
  check('Bà hàng xóm đang co giật', { subject: 'other', act: 'report_other' })
  check('Ông cụ tôi đang chăm khó thở lắm', { subject: 'cared_for', severity: 'severe' })
  check('Bác lại bị chóng mặt hai hôm nay', { time: 'recurrent', duration: 'hai hôm nay' })
  check('Bác vừa ngã', { time: 'just_now' })
  check('Bác hết chóng mặt hẳn rồi', { time: 'resolved', symptoms: [] })
  check('Cháu gọi lại sau nhé', { act: 'request_callback' })
  check('Đợi bác một phút', { act: 'pause' })
  check('Cho bác gặp bác sĩ', { act: 'request_help' })
  check('Mấy giờ phòng khám mở cửa', { act: 'ask_info', subject: 'unknown' })
})
test('Phủ định, chuyện cũ hay người khác không tự gỡ cảnh báo', () => {
  for (const text of [
    'Bác không đau ngực nhưng đang khó thở',
    'Chồng bác đang đau ngực',
    'Năm ngoái bác bị rồi, giờ lại đau ngực dữ dội',
    'Đau đầu thì không, mà tay trái bác liệt rồi',
  ])
    assert.equal(screen(text), 'urgent', text)
  for (const text of ['Hôm qua bác đau ngực nhưng giờ đỡ rồi', 'Nếu đau ngực thì phải làm sao?'])
    assert.equal(screen(text), 'unclear', text)
})
test('Tự sửa lời: sửa thành chưa thì ghi, sửa thành rồi thì hỏi lại', () => {
  assert.equal(readAnswer('Bác uống rồi, à không, bác chưa uống').intent, 'not_done')
  assert.equal(readAnswer('Bác uống rồi, à không, bác chưa uống').check, undefined)
  assert.deepEqual(
    [readAnswer('Bác chưa uống, à nhầm, uống rồi')].map((a) => [a.intent, a.check]),
    [['confirm', true]],
  )
})
test('Câu bị cắt và chữ “không” bị rơi', () => {
  assert.deepEqual(speechIssues('Bác uống thuốc nhưng mà'), ['cut'])
  assert.deepEqual(speechIssues('Bác thấy gì cả'), ['lost_negation'])
  for (const ok of [
    'Bác không bị',
    'Giúp bác với',
    'Bác uống rồi mà',
    'Bác không thấy gì cả',
    'Bác đau lắm',
    'Bác có thấy gì đâu',
    'Chưa uống viên nào cả',
  ])
    // prettier-ignore
    assert.deepEqual(speechIssues(ok), [], ok)
  assert.equal(readAnswer('Bác thấy gì cả').check, true)
  // Câu bị cắt vẫn báo khẩn ngay khi đã có dấu hiệu.
  assert.equal(screen('Bác đau ngực dữ dội mà đang'), 'urgent')
})
test('Cuộc gọi lưu lời gốc, lời chuẩn hóa và khung riêng, câu bị cắt thì mời nói tiếp', (t) => {
  const store = createStore(':memory:', true, () => Date.UTC(2027, 0, 1, 2))
  t.after(() => store.db.close())
  const person = store.profile(1)
  let call = store.start(1)
  call = store.respond(call.id, String(person.year), call.turns.length)
  assert(!call.turns.some((x) => x.frame))
  call = store.respond(call.id, 'Hôm nay thì bác', call.turns.length)
  call = store.respond(call.id, 'Tui nỏ đau ngực mô, chỉ hơi chóng mặt', call.turns.length)
  const said = call.turns.findLast((x) => x.by === 'user')
  assert.equal(said.text, 'Tui nỏ đau ngực mô, chỉ hơi chóng mặt')
  assert(said.clean && said.clean !== said.text)
  assert.deepEqual([said.frame.symptoms, said.frame.denied], [['dizziness'], ['chest_pain']])
  assert.match(frameLine(said.frame), /Người bệnh · Chóng mặt: Triệu chứng đang xảy ra/)
  assert.equal(frameLine(null), '')
})

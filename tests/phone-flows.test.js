import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { screen } from '../src/dialogue.js'
import { chat } from '../src/assistant.js'
function session(t) {
  const store = createStore(':memory:', false)
  t.after(() => store.db.close())
  function send(c, text) {
    return store.respond(c.id, text, c.turns.length)
  }
  const ready = () => send(store.start(1, null, null, true), String(store.profile(1).year))
  return { store, send, ready }
}
test('Gọi lại phải đúng người, đúng lần nhỡ gần nhất và xác minh lại', (t) => {
  const { store, send } = session(t)
  const missed = store.noAnswer(store.start(1).id)
  assert.equal(createViews(store.db).state({ page: 'phone', person: 1 }).missedId, missed.id)
  assert.throws(() => store.start(2, null, missed.id))
  const ret = store.start(1, null, missed.id)
  assert.equal(ret.phase, 'verify')
  assert.throws(() => store.start(1, null, missed.id))
  assert.equal(send(ret, String(store.profile(1).year)).phase, 'ask')
})
test('Nhỡ cuộc xác nhận thì gọi lại đúng ca, giữ mở khi chưa được hỗ trợ', (t) => {
  const { store, send, ready } = session(t)
  const ca = send(ready(), 'Bác thấy nặng hơn hôm qua')
  store.take(ca.caseId)
  const missed = store.noAnswer(store.start(1, ca.caseId).id)
  const ret = store.start(1, null, missed.id)
  const verified = send(ret, String(store.profile(1).year))
  assert.equal(verified.phase, 'callback')
  assert.equal(send(verified, 'Chưa').phase, 'pending')
  assert.equal(store.getCase(ca.caseId).status, 'taken')
})
test('Tư vấn đau đầu hỏi dấu hiệu khẩn trước, không quy nguyên nhân cho thời tiết', (t) => {
  const { ready, send } = session(t)
  const advice = () => send(ready(), 'Mấy hôm nay đau đầu là do trời lạnh hay phải làm sao?')
  const a = advice()
  assert.equal(a.turns.at(-1).topic, 'headache')
  assert.equal(send(a, 'Có').priority, 0)
  assert.equal(send(advice(), 'Không, nhưng vẫn còn đau').priority, 1)
  assert.equal(send(advice(), 'Bây giờ tôi đang khó thở').priority, 0)
})
test('Báo chuyển nặng và mất phản hồi trong mô phỏng', (t) => {
  const { ready, send, store } = session(t)
  const a = send(ready(), 'Tôi hơi mệt')
  assert.equal(a.phase, 'follow')
  const worse = send(a, 'Hôm nay mệt hơn nhiều')
  assert.match(store.getCase(worse.caseId).detail, /nặng hơn/)
  assert.equal(store.checkResponse(a.id, a.turns.length), null)
  const b = send(ready(), 'Tôi hơi mệt')
  assert.equal(store.checkResponse(b.id, b.turns.length).priority, 1)
  assert.equal(store.checkResponse(b.id, b.turns.length), null)
  const c = send(ready(), 'Tôi đang đau ngực và khó thở')
  assert.equal(store.checkResponse(c.id, c.turns.length).caseId, c.caseId)
  assert.equal(store.checkResponse(c.id, c.turns.length), null)
  const d = send(ready(), 'Gọi 115 cho tôi')
  assert.equal(store.getCase(d.caseId).issue, 'Yêu cầu hỗ trợ khẩn')
  store.handleEmergencyContext(d.id, 'alone')
  assert.equal(store.checkResponse(d.id, d.turns.length), null)
})
test('Khẩn trước xác minh, phân biệt phủ định và ngữ cảnh cũ', () => {
  for (const x of [
    'Nhờ gọi 115 gấp giúp tôi',
    'Mẹ tôi đang nói thì lịm đi',
    'Đau đầu đột ngột dữ dội',
    'Tôi lên cơn đau tim',
  ])
    assert.equal(screen(x), 'urgent', x)
  for (const x of [
    'Bác chưa hề bị ngất xỉu',
    'Không cần gọi 115',
    'Hôm qua bác đã tỉnh lại sau khi ngất xỉu',
  ])
    assert.notEqual(screen(x), 'urgent')
})
test('SmartBot trả nhãn mở rộng, lời tự sinh không được phát lại', async () => {
  const r = await chat(
    { phase: 'ask', turns: [] },
    { name: '', med: '' },
    'alo xyz',
    null,
    fetch,
    null,
    {
      configured: true,
      hasBotId: true,
      converse: async () => ({ intent: 'missed_call', reply: 'ignored' }),
    },
  )
  const { fusion, ...out } = r
  assert.deepEqual(out, { intent: 'missed_call', source: 'vnpt_smartbot' })
  assert.equal(fusion.how, 'only_bot')
})

test('Gác máy trả lại lời thoại và hủy kiểm tra mất phản hồi', (t) => {
  const { ready, send, store } = session(t)
  const call = send(ready(), 'Tôi hơi mệt')
  const ended = store.end(call.id)
  assert.equal(ended.phase, 'ended')
  assert.deepEqual(ended.turns, call.turns)
  assert.equal(store.checkResponse(call.id, call.turns.length), null)
})
test('Nhớ đau đầu, hỏi an toàn trước và không hỏi lại thời điểm', (t) => {
  const { ready, send, store } = session(t)
  const a = send(ready(), 'Mấy hôm nay bác đau đầu quá')
  assert.equal(a.turns.at(-1).memory.field, 'danger')
  const b = send(a, 'Không')
  assert.equal(b.turns.at(-1).memory.field, 'trend')
  const d = send(b, 'Hôm nay đau hơn nhiều')
  assert.equal(d.priority, 1)
  assert.match(store.getCase(d.caseId).detail, /Mấy hôm nay bác đau đầu/)
})
test('Nhớ câu trả lời lệch thứ tự, nhắc lại và sửa thời gian', (t) => {
  const { ready, send, store } = session(t)
  const a = send(ready(), 'Bác đau đầu')
  const b = send(a, 'Khoảng ba hôm')
  assert.equal(b.turns.at(-1).memory.field, 'danger')
  const c = send(b, 'Không')
  assert.match(c.turns.at(-1).text, /ba hôm/)
  const d = send(c, 'À bác nhớ nhầm, hai hôm thôi')
  assert.match(d.turns.at(-1).text, /hai hôm/)
  const e = send(d, 'Cháu nhắc lại nhé')
  assert.equal(e.turns.at(-1).text, d.turns.at(-1).text)
  const f = send(e, 'Vẫn vậy')
  assert.match(store.getCase(f.caseId).detail, /hai hôm/)
  assert.doesNotMatch(store.getCase(f.caseId).detail, /ba hôm/)
})
test('Ca mới không kế thừa dữ kiện và không hạ mức khẩn', (t) => {
  const { ready, send, store } = session(t)
  const a = send(ready(), 'Bác mất ngủ ba hôm')
  assert.equal(a.turns.at(-1).memory.field, 'trend')
  const b = send(a, 'Đau ngực và khó thở')
  assert.equal(b.priority, 0)
  assert.match(store.getCase(b.caseId).detail, /mất ngủ/)
  const c = send(ready(), 'Bác hơi mệt')
  assert.equal(c.turns.at(-1).memory.field, 'duration')
  assert.equal(c.turns.at(-1).memory.duration, '')
  assert.equal(send(c, '5').priority, 0)
})
test('Chuyển người trực khi không nhớ, hỏi thuốc hoặc yêu cầu gặp người thật', (t) => {
  const { ready, send, store } = session(t)
  for (const x of ['Bác không nhớ', 'Bác muốn gặp điều dưỡng', 'Tôi nên uống thuốc gì?']) {
    const c = send(send(ready(), 'Bác hơi mệt'), x)
    assert.equal(c.priority, 1)
    assert.match(store.getCase(c.caseId).detail, /hơi mệt/)
  }
})
test('Mất phản hồi sau nhiều lượt vẫn giữ câu mở đầu', (t) => {
  const { ready, send, store } = session(t)
  const a = send(send(ready(), 'Bác hơi mệt'), 'Ba hôm')
  const c = store.checkResponse(a.id, a.turns.length)
  assert.match(store.getCase(c.caseId).detail, /hơi mệt/)
  assert.equal(store.checkResponse(a.id, a.turns.length), null)
})
test('Câu hỏi tư vấn chung dẫn tới triệu chứng cụ thể và đề nghị nhắc lại có giới hạn', (t) => {
  const { ready, send, store } = session(t)
  const a = send(ready(), 'Tôi muốn tư vấn sức khỏe')
  assert.equal(a.turns.at(-1).memory.field, 'symptom')
  const b = send(a, 'Bác khó ngủ từ hôm qua')
  assert.match(b.turns.at(-1).text, /khó ngủ từ hôm qua/)
  const c = send(b, 'Cháu nói lại đi')
  assert.equal(c.turns.at(-1).text, b.turns.at(-1).text)
  const d = send(c, 'Cháu nói lại đi')
  assert.equal(d.priority, 1)
  assert.match(store.getCase(d.caseId).detail, /khó ngủ/)
})
test('Câu khẳng định gắn với đúng câu hỏi, phủ định không tự bật báo khẩn', (t) => {
  const { ready, send } = session(t)
  const a = send(ready(), 'Tôi đau đầu')
  const b = send(a, 'Không')
  assert.equal(b.turns.at(-1).memory.field, 'duration')
  const c = send(b, 'Có khoảng ba hôm')
  assert.equal(c.phase, 'follow')
  assert.equal(send(c, 'Không nặng hơn').priority, 1)
  assert.equal(send(send(ready(), 'Đau đầu'), 'Có dấu hiệu vừa kể').priority, 0)
})

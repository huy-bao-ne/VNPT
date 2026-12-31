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
  assert.deepEqual(r, { intent: 'missed_call', source: 'vnpt_smartbot' })
})

test('Gác máy trả lại lời thoại và hủy kiểm tra mất phản hồi', (t) => {
  const { ready, send, store } = session(t)
  const call = send(ready(), 'Tôi hơi mệt')
  const ended = store.end(call.id)
  assert.equal(ended.phase, 'ended')
  assert.deepEqual(ended.turns, call.turns)
  assert.equal(store.checkResponse(call.id, call.turns.length), null)
})

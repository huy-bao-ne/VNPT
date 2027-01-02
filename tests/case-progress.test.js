// Trạng thái ca sau mỗi lần gọi lại. Đã gọi chưa chắc đã được giúp.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { caseProgress, resultCard, supplyOf } from '../web/case-work.js'
import { caseSteps } from '../web/portal-views.js'

const nurse = { role: 'nurse', sub: 'Điều dưỡng trực' }
const LOW = ['Còn hai viên, tuần sau con bác mới về chở đi.', 'Amlodipin còn hai viên.']
const esc = (x) => String(x)
const when = (ms) => new Date(ms).toISOString()

// Ca sắp hết thuốc của bác Hà (hồ sơ 11, sinh 1952), chạy trên kho thật trong bộ nhớ.
function setup(t) {
  let now = Date.now()
  const s = createStore(':memory:', true, () => now)
  const v = createViews(s.db)
  t.after(() => s.db.close())
  const talk = (call, ...lines) => {
    for (const text of lines) {
      now += 1000
      call = s.respond(call.id, text, call.turns.length)
    }
    return call
  }
  const id = talk(s.start(11), '1952', ...LOW).caseId
  const look = () => {
    const { item, events } = v.timeline(id)
    const last = events.find((e) => e.action === 'call')
    const call = last && s.getCall(Number(last.note.match(/#(\d+)/)[1]))
    const p = caseProgress(item, events, call, now)
    // Thẻ kết quả: phần đầu là lần gọi lại, phần sau là lý do mở ca.
    const [text, why] = words(resultCard(item, p, { esc, when })).split('Lý do mở ca · ')
    return { ...p, item, events, text, why, steps: steps(item, p) }
  }
  return {
    s,
    id,
    look,
    talk,
    later: (ms) => (now += ms),
    now: () => now,
    callBack: (...lines) => talk(s.start(null, id), '1952', ...lines),
  }
}
// Chữ trên màn hình, bỏ hết thẻ và màu.
const words = (html) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
// Mỗi bước: tên, chữ trạng thái, và bước nào đang làm. Không đọc màu hay tên lớp.
const steps = (c, p) =>
  [...caseSteps(c, p).matchAll(/<li([^>]*)>(.*?)<\/li>/gs)].map(([, attrs, html]) => [
    words(html).replace(/^(\d|✓) /, ''),
    attrs.includes('aria-current="step"') ? 'đang làm' : html.includes('✓') ? 'xong' : '',
  ])

test('Lần 1 chưa nhận thuốc: ca ở lại bước gọi xác nhận và nhắc hẹn lần sau', (t) => {
  const { s, id, look, callBack } = setup(t)
  assert.equal(look().next, 'take')
  s.take(id, nurse)
  assert.equal(look().next, 'note')
  s.addCaseNote(id, 'Đã chuyển yêu cầu cho phòng khám.', nurse)
  assert.equal(look().next, 'callback')
  assert.equal(look().text, '', 'chưa gọi lại thì không có kết quả')

  assert.equal(callBack('Bác chưa nhận được thuốc.').phase, 'pending')
  const one = look()
  assert.equal(one.item.status, 'taken')
  assert.match(one.text, /^Gọi lại lần 1 · Vẫn cần hỗ trợ .* “Bác chưa nhận được thuốc\.” $/)
  assert.equal(one.why, '“Amlodipin còn hai viên.”')
  assert.deepEqual(
    one.steps.map(([, state]) => state),
    ['xong', 'xong', 'đang làm', ''],
  )
  assert.match(one.steps[2][0], /Gọi lại xác nhận.*Vẫn cần hỗ trợ/)
  assert.match(one.steps[3][0], /Đóng ca.*Chưa đóng/)
  assert.equal(one.next, 'plan')
  assert.equal(one.review, null)
})

test('Lần 2 đã nhận đủ: ca tự đóng kèm lời xác nhận, không lấy lại câu lúc mở ca', (t) => {
  const { s, id, look, callBack } = setup(t)
  s.take(id, nurse)
  s.addCaseNote(id, 'Đã chuyển yêu cầu cho phòng khám.', nurse)
  callBack('Bác chưa nhận được thuốc.')
  const call = callBack('Bác đã nhận đủ thuốc rồi.')
  const two = look()
  assert.equal(two.item.status, 'closed')
  assert.match(two.text, /^Gọi lại lần 2 · Đã nhận đủ .* “Bác đã nhận đủ thuốc rồi\.”/)
  assert.match(two.text, /Ca tự đóng sau khi bác xác nhận/)
  assert(two.text.includes(when(two.item.closed)), 'phải có thời điểm xác nhận')
  assert.doesNotMatch(two.text, /Amlodipin|chưa nhận/)
  assert.equal(two.why, '“Amlodipin còn hai viên.”')
  assert.deepEqual(
    two.steps.map(([, state]) => state),
    ['xong', 'xong', 'xong', 'xong'],
  )
  // Nút xem lời xác nhận mở đúng lượt nói của người bệnh.
  assert.equal(two.next, 'cite')
  assert.deepEqual(
    [two.callId, call.turns[two.turn - 1].text],
    [call.id, 'Bác đã nhận đủ thuốc rồi.'],
  )
})

test('Hẹn theo dõi: hiện giờ đã lưu, quá giờ thì báo, gọi xong thì phải hẹn lại', (t) => {
  const { s, id, look, callBack, later, now } = setup(t)
  s.take(id, nurse)
  callBack('Bác chưa nhận được thuốc.')
  const at = now() + 3600000
  s.addCaseNote(id, 'Gọi lại hỏi kết quả.', nurse, { kind: 'review_due', value: at })
  assert.deepEqual(look().review, { at, late: false })
  assert.equal(look().next, 'callback')
  later(2 * 3600000)
  assert.deepEqual(look().review, { at, late: true })
  assert.equal(look().next, 'callback')
  callBack('Tôi chưa có thuốc.')
  assert.equal(look().review, null, 'lần hẹn đã gọi rồi thì không còn là lần hẹn tiếp theo')
  assert.equal(look().next, 'plan')
  assert.match(look().text, /Gọi lại lần 2 · Vẫn cần hỗ trợ/)
})

test('Chưa bắt máy, chưa rõ, sai người, dừng giữa chừng: đều chưa xong bước xác nhận', (t) => {
  const { s, id, look, callBack, talk } = setup(t)
  s.take(id, nurse)
  const stay = (text, outcome) => {
    const p = look()
    assert.match(p.text, outcome, text)
    assert.equal(p.item.status, 'taken', text)
    assert.equal(p.steps[2][1], 'đang làm', text)
    assert.equal(p.steps[3][1], '', text)
    assert.equal(p.next, 'plan', text)
  }
  s.noAnswer(s.start(null, id).id)
  stay('không bắt máy', /Gọi lại lần 1 · Chưa bắt máy/)
  callBack('Bác không nhớ.')
  stay('không nhớ', /Gọi lại lần 2 · Trả lời chưa rõ .*“Bác không nhớ\.”/)
  talk(s.start(null, id), '1940', '1941')
  stay('sai năm sinh', /Gọi lại lần 3 · Chưa xác minh được người nghe/)
  assert.doesNotMatch(look().text, /1940|1941|Đã ẩn/)
  s.end(callBack().id)
  stay('gác máy', /Gọi lại lần 4 · Dừng khi chưa xác nhận/)
  const urgent = callBack('Bác đau tức ngực, khó thở.')
  assert.notEqual(urgent.caseId, id)
  stay('báo khẩn', /Gọi lại lần 5 · Bác báo vấn đề khác/)
})

test('Đang gọi lại thì nói đang gọi, chưa kết luận', (t) => {
  const { s, id, look, callBack } = setup(t)
  s.take(id, nurse)
  const call = s.start(null, id)
  assert.match(look().text, /Gọi lại lần 1 · Đang chờ bác nghe máy/)
  s.end(call.id)
  callBack('Hình như rồi.')
  const p = look()
  assert.match(p.text, /Gọi lại lần 2 · Trả lời chưa rõ, đang hỏi lại .*“Hình như rồi\.”/)
  assert.equal(p.steps[2][1], 'đang làm')
  assert.equal(p.next, 'callback')
})

test('Đóng thủ công: ghi lý do và người đóng, không nói người bệnh đã xác nhận', (t) => {
  const { s, id, look, callBack } = setup(t)
  s.take(id, nurse)
  callBack('Bác chưa nhận được thuốc.')
  s.close(id, 'Con bác đã mua thuốc • có ảnh vỉ thuốc.', nurse)
  const p = look()
  assert.match(
    p.text,
    /^Đóng ca có lý do · Điều dưỡng trực .* Con bác đã mua thuốc • có ảnh vỉ thuốc\./,
  )
  assert.doesNotMatch(p.text, /“/, 'lời nhân viên không để trong ngoặc kép như lời người bệnh')
  assert.match(p.text, /Gọi lại lần 1 · Vẫn cần hỗ trợ/)
  assert.doesNotMatch(p.text, /bác xác nhận/)
  assert.deepEqual(
    p.steps.map(([, state]) => state),
    ['xong', '', '', 'xong'],
  )
  assert.match(p.steps[2][0], /Không có lời xác nhận/)
  assert.equal(p.next, 'timeline')
})

test('Nhật ký chưa tải xong thì chưa kết luận gì về ca đã đóng', (t) => {
  const { s, id, look, callBack } = setup(t)
  s.take(id, nurse)
  callBack('Bác chưa nhận được thuốc.')
  const old = look().events
  callBack('Bác đã nhận đủ thuốc rồi.')
  const { item } = look()
  const p = caseProgress(item, old, null)
  assert.equal(resultCard(item, p, { esc, when }), '')
})

test('Nhật ký tải trước lúc bác xác nhận, cuộc gọi tải sau: chưa kết luận và không làm hỏng trang', (t) => {
  const { s, id, look, callBack, talk } = setup(t)
  s.take(id, nurse)
  const call = callBack()
  const before = look()
  const done = talk(call, 'Bác đã nhận đủ thuốc rồi.')
  assert.equal(done.phase, 'confirmed')
  for (const item of [before.item, look().item]) {
    const p = caseProgress(item, before.events, s.getCall(done.id))
    assert.equal(p.helped, false, item.status)
    assert.doesNotMatch(resultCard(item, p, { esc, when }), /Đã nhận/, item.status)
  }
  assert.match(look().text, /Gọi lại lần 1 · Đã nhận đủ/)
})

test('Ca đã đóng mà nhật ký chưa tải: các bước không nói sai là thiếu lời xác nhận', (t) => {
  const { s, id, look, callBack } = setup(t)
  s.take(id, nurse)
  callBack('Bác đã nhận đủ thuốc rồi.')
  const { item } = look()
  assert.deepEqual(steps(item, caseProgress(item)), [
    ['Nhận ca Đã nhận', 'xong'],
    ['Ghi hỗ trợ …', ''],
    ['Gọi lại xác nhận Bác đã xác nhận', 'xong'],
    ['Đóng ca Tự đóng', 'xong'],
  ])
  const open = { ...item, status: 'taken', resolution: null }
  assert.deepEqual(steps(open, caseProgress(open)), [
    ['Nhận ca Đã nhận', 'xong'],
    ['Ghi hỗ trợ …', ''],
    ['Gọi lại xác nhận …', ''],
    ['Đóng ca Chưa đóng', ''],
  ])
})

test('Ngày thuốc và ngày hẹn: ca hết thuốc theo số bác đếm, ca khác theo ước tính', (t) => {
  const { s, look } = setup(t)
  const person = s.profile(11)
  assert.deepEqual(supplyOf(look().item, person), { days: 2, visit: person.days })
  const other = { issue: 'Chóng mặt', priority: 1, detail: '' }
  assert.deepEqual(supplyOf(other, { dispensed: 30, elapsedDays: 12, daily: 2, days: 9 }), {
    days: 3,
    visit: 9,
  })
  assert.equal(supplyOf({ ...other, priority: 0 }, person), null, 'ca khẩn không lẫn chuyện thuốc')
  assert.equal(supplyOf(other, { name: 'Hồ sơ chưa có đơn' }), null)
})

test('Trả lời lạc ý trong cuộc gọi lại cũng là chưa rõ, xin chờ thì không', (t) => {
  const { s, id, look, callBack, talk } = setup(t)
  s.take(id, nurse)
  let call = callBack('Chờ bác chút.')
  assert.match(look().text, /Gọi lại lần 1 · Đang hỏi bác/)
  call = talk(call, 'Con bác đang đi lấy.')
  assert.equal(call.phase, 'callback')
  assert.match(look().text, /Trả lời chưa rõ, đang hỏi lại .*“Con bác đang đi lấy\.”/)
})

test('Xác nhận chưa rõ thì hỏi lại đúng chuyện thuốc và hiểu câu đáp ngắn sau đó', async (t) => {
  for (const [said, phase] of [
    ['Rồi.', 'confirmed'],
    ['Có.', 'confirmed'],
    ['Đã nhận đủ thuốc rồi.', 'confirmed'],
    ['Chưa.', 'pending'],
    ['Tôi chưa nhận được thuốc.', 'pending'],
  ])
    await t.test(said, (t) => {
      const { s, id, callBack, talk } = setup(t)
      s.take(id, nurse)
      const call = callBack('Hình như rồi.')
      assert.match(call.turns.at(-1).text, /nhận được thuốc rồi hay là chưa/)
      assert.equal(talk(call, said).phase, phase)
      assert.equal(s.getCase(id).status, phase === 'confirmed' ? 'closed' : 'taken')
    })
})

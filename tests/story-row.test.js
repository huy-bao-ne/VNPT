// Hàng diễn biến đầu hồ sơ: sự kiện mới đứng trước, lời kể hôm trước cạnh lời kể hôm nay.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { INSTRUCTION, PATIENT, VISITS, playVisit } from '../deploy/demo-memory.js'
import { lastPair, storyRow } from '../web/memory.js'

const DAY = 86400000
// 8 giờ sáng giờ Việt Nam.
const MORNING = Date.UTC(2026, 8, 20, 1)
const h = {
  esc: (x) => String(x),
  btn: (action, label, icon, cls, id) => `[${label}|${action}|${id}]`,
  time: (ms) => new Date(ms + 7 * 3600000).toISOString().slice(11, 16),
  short: (ms) => new Date(ms).toISOString().slice(5, 10),
  code: (id) => 'CA-' + id,
}

// Ba ngày của bác Thu chạy trên kho thật, ngày thứ ba do từng bài kiểm thử đưa vào.
function setup(t, lines) {
  const clock = { now: MORNING }
  const s = createStore(':memory:', true, () => clock.now)
  const v = createViews(s.db, () => clock.now)
  t.after(() => s.db.close())
  const visits = [...VISITS.slice(0, 2), lines]
  const calls = visits.map((said, day) => {
    clock.now = MORNING + day * DAY
    const call = playVisit(s, clock, PATIENT, said)
    if (!day) s.editMemory(PATIENT, { action: 'add', kind: 'instruction', text: INSTRUCTION })
    return call
  })
  const rows = (owner = '', at = clock.now) =>
    storyRow(v.profile(PATIENT), () => owner, h, at)
      .split('<li')
      .slice(1)
      .map((x) => x.replace(/^[^>]*>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()) // prettier-ignore
  return { s, clock, rows, last: calls[2] }
}
// Nút của từng dòng phải dẫn tới đúng lượt người bệnh nói câu đang hiện.
function checkSource(s, row) {
  const [, callId, turn] = row.match(/Xem bằng chứng\|memory-source\|(\d+)-(\d+)/)
  const said = s.getCall(Number(callId)).turns[turn - 1]
  assert.equal(said.by, 'user')
  assert.ok(row.includes(said.text), `${row} không có lời ${said.text}`)
}

test('ca khẩn mới đứng trước lời kể hôm qua và hôm nay', (t) => {
  const { s, rows, last } = setup(t, ['Hết hẳn rồi cháu.', 'Bác uống rồi.', 'Bác đau tức ngực, khó thở.']) // prettier-ignore
  const [event, before, today, ...rest] = rows()
  assert.equal(rest.length, 0)
  assert.match(event, /^Hôm nay 08:01 · Đau ngực, khó thở Bác đau tức ngực, khó thở\./)
  assert.match(event, new RegExp(`Chưa có người nhận · CA-${last.caseId} đang mở$`))
  assert.match(before, /^Hôm qua · Đỡ chóng mặt Đỡ nhiều rồi cháu\./)
  assert.match(today, /^Hôm nay · Hết chóng mặt Hết hẳn rồi cháu\./)
  for (const row of [event, before, today]) checkSource(s, row)

  s.take(last.caseId, { role: 'doctor', sub: 'BS. Lan' })
  assert.match(rows('BS. Lan')[0], new RegExp(`BS. Lan đã tiếp nhận · CA-${last.caseId} vẫn đang mở$`)) // prettier-ignore
  assert.match(rows()[0], /Đã có người nhận · CA-\d+ vẫn đang mở$/)
})

test('không có ca khẩn thì chỉ còn hai lời kể, quá một tuần thì thôi nhắc', (t) => {
  const { clock, rows } = setup(t, VISITS[2])
  assert.deepEqual(
    rows().map((x) => x.split(' [')[0]),
    ['Hôm qua · Đỡ chóng mặt Đỡ nhiều rồi cháu.', 'Hôm nay · Hết chóng mặt Hết hẳn rồi cháu.'],
  )
  assert.match(rows('', clock.now + DAY)[0], /^Hôm kia · Đỡ chóng mặt/)
  assert.match(rows('', clock.now + 3 * DAY)[1], /^Ngày 09-22 · Hết chóng mặt/)
  assert.deepEqual(rows('', clock.now + 8 * DAY), [])
})

test('bấm phím khẩn vẫn có chỗ xem lại', (t) => {
  const { s, rows, last } = setup(t, ['5'])
  const [event] = rows()
  assert.ok(event.includes(`CA-${last.caseId} đang mở`), event)
  if (/memory-source/.test(event)) checkSource(s, event)
  else assert.match(event, new RegExp(`Xem nhật ký ca\\|timeline\\|${last.caseId}]`))
})

test('hai lời trong cùng một cuộc gọi và dòng bác sĩ sửa không thành một cặp', () => {
  const told = (callId, at, x = {}) => ({ callId, at, turn: 2, quote: 'Đỡ rồi.', ...x })
  const item = (...history) => [{ kind: 'symptom', history }]
  assert.equal(lastPair(item(told(7, 9), told(7, 8)), 10), undefined)
  assert.equal(lastPair(item(told(7, 9), told(null, 8, { quote: null })), 10), undefined)
  assert.deepEqual(lastPair(item(told(7, 9), told(7, 8), told(6, 5)), 10), [told(6, 5), told(7, 9)])
  assert.equal(lastPair([{ kind: 'medicine', history: [told(7, 9), told(6, 5)] }], 10), undefined)
  assert.equal(lastPair([], 10), undefined)
})

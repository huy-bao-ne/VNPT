import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createStore, people, escalate } from '../src/store.js'
import { screen } from '../src/dialogue.js'
import { assess, parseSignal, redact } from '../src/safety.js'

const now = 1700000000000
function setup(t) {
  const s = createStore(':memory:', false, () => now)
  t.after(() => s.db.close())
  return s
}
function say(s, c, text, signal) {
  return s.respond(c.id, text, c.turns.length, signal)
}
function begin(s, parent) {
  return say(s, s.start(1, parent), '1954')
}
function urgent(s) {
  return say(s, s.start(1), '5').caseId
}
test('Hai lần sai năm sinh dừng cuộc gọi, ẩn câu xác minh', (t) => {
  const s = setup(t)
  const a = say(s, s.start(1), '1960')
  assert.equal(a.phase, 'verify')
  const b = say(s, a, '1970')
  assert.equal(b.phase, 'failed')
  assert.doesNotMatch(JSON.stringify(b.turns), /1960|1970|thuốc|triệu chứng/)
  assert.throws(() => say(s, b, '1954'))
})
test('Phím 5 trước xác minh, báo dự phòng đúng một lần sau 45 giây', (t) => {
  const s = setup(t)
  urgent(s)
  assert.deepEqual(
    s.state().events.map((e) => e.action),
    ['relative', 'alert', 'open'],
  )
  escalate(s.db, now + 44999)
  assert.equal(s.state().events.length, 3)
  escalate(s.db, now + 45000)
  escalate(s.db, now + 91000)
  assert.equal(s.state().events.length, 4)
  assert.equal(s.state().events[0].action, 'backup')
})
test('Không báo cho người thân khi chưa có đồng ý, không chuyển tiếp khi đã nhận', (t) => {
  const s = setup(t)
  const c = say(s, s.start(3), 'Khó thở quá')
  s.take(c.caseId)
  escalate(s.db, now + 50000)
  assert.deepEqual(
    s.state().events.map((e) => e.action),
    ['take', 'alert', 'open'],
  )
})
test('Tách dấu hiệu khẳng định và phủ định trong từng vế', (t) => {
  const s = setup(t)
  assert.equal(screen('Bác không đau ngực, cũng không khó thở.'), 'negative')
  assert.equal(say(s, begin(s), 'Bác không đau ngực, cũng không khó thở.').phase, 'done')
  assert.equal(screen('Hôm qua ông nhà tôi bị đau ngực.'), 'unclear')
  assert.equal(screen('Tôi không thở được'), 'urgent')
  assert.equal(screen('Bác đang đau ngực dữ dội, khó thở quá.'), 'urgent')
  say(s, begin(s), 'Bác không đau ngực nhưng khó thở quá', 'other')
  assert.equal(s.state().cases[0].issue, 'Khó thở')
  assert.equal(s.state().cases[0].priority, 0)
})
test('Nhận nhiều cách kể đau ngực, giữ đúng câu phủ định, quá khứ và nói về người khác', (t) => {
  for (const text of [
    'Bác đau nhói bên ngực trái.',
    'Bác đau ở ngực.',
    'Bác đau quặn trong lồng ngực.',
    'Đau rát sau xương ức cháu ạ.',
    'Bác thấy nặng ngực.',
    'Ngực trái bác hơi đau.',
    'Ngực bác nó cứ đau.',
    'Bác đau vai lan sang ngực.',
    'Bác không đau bụng nhưng đau bên ngực.',
    'Không cần gọi 115, bác đau nhói bên ngực.',
  ])
    assert.equal(screen(text), 'urgent', text)
  for (const [text, risk] of [
    ['Bác không đau ở ngực.', 'negative'],
    ['Bác đau tay nhưng không lan sang ngực.', 'negative'],
    ['Ngực bác không đau.', 'other'],
    ['Bác đau bụng, ngực bình thường.', 'other'],
    ['Bác nặng 58 kg.', 'other'],
    ['Bác không còn đau bên ngực nữa.', 'unclear'],
    ['Hôm qua bác đau nhói bên ngực.', 'unclear'],
    ['Vợ tôi đau bên ngực.', 'unclear'],
  ])
    assert.equal(screen(text), risk, text)

  // Trong cuộc gọi, câu này phải thành ca khẩn 90 giây, không phải ca ưu tiên 2 giờ.
  const s = createStore(':memory:', true)
  t.after(() => s.db.close())
  const c = s.start(9)
  s.respond(c.id, String(s.profile(9).year), 1)
  const out = s.respond(c.id, 'Bác đau nhói bên ngực trái.', 3)
  const opened = s.db.prepare('SELECT * FROM cases WHERE id=?').get(out.caseId)
  assert.equal(opened.priority, 0)
  assert.equal(opened.issue, 'Đau tức ngực')
  assert.equal(opened.deadline - opened.created, 90000)

  // Kể chuyện hôm qua thì hỏi lại, xác nhận đang xảy ra mới mở ca khẩn.
  const later = s.start(2)
  s.respond(later.id, '1958', 1)
  assert.equal(s.respond(later.id, 'Hôm qua bác đau sau xương ức.', 3).phase, 'clarify')
  const confirmed = s.respond(later.id, 'Đúng rồi.', 5)
  assert.equal(
    s.db.prepare('SELECT priority FROM cases WHERE id=?').get(confirmed.caseId).priority,
    0,
  )
})

test('Lời kể mơ hồ cần lượt làm rõ trước khi mở ca', (t) => {
  const s = setup(t)
  const a = say(s, begin(s), 'Chiều mang dép thấy hơi chật.')
  assert.equal(a.phase, 'clarify')
  assert.equal(s.state().cases.length, 0)
  const b = say(s, a, 'Chân bác sưng lên.')
  assert.equal(b.phase, 'case')
  assert.equal(s.state().cases[0].quote, 'Chân bác sưng lên.')
  assert.equal(say(s, say(s, begin(s), 'Hôm qua ông nhà tôi bị té.'), 'Không phải ạ.').phase, 'ask')
})
test('Đếm lại, đối chiếu tên và số ngày theo đơn giả', (t) => {
  const s = setup(t)
  const ask = () => say(s, begin(s), 'Còn hai viên, tuần sau con bác mới về chở đi.')
  const first = ask()
  assert.equal(first.phase, 'count')
  say(s, first, 'Còn hai viên Amlodipin.')
  assert.match(s.state().cases[0].detail, /2 ngày.*7 ngày/)
  const second = ask()
  assert.equal(say(s, second, 'Còn 8 viên Amlodipin').phase, 'ask')
  s.end(second.id)
  say(s, ask(), 'Bác còn hai viên')
  assert(s.state().cases.some((c) => c.issue === 'Cần đối chiếu đơn thuốc'))
})
test('Chỉ đóng sau xác nhận rõ hoặc lý do hợp lệ', (t) => {
  const s = setup(t)
  const id = urgent(s)
  assert.throws(() => s.close(id, 'Lý do hợp lệ'))
  assert.throws(() => s.start(1, id))
  s.take(id)
  assert.throws(() => s.take(id))
  assert.throws(() => s.close(id, '    '))
  assert.equal(say(s, begin(s, id), 'Chưa được hỗ trợ.').phase, 'pending')
  const a = say(s, begin(s, id), 'Đã nhận cuộc gọi')
  assert.equal(a.phase, 'callback')
  assert.equal(s.state().cases[0].status, 'taken')
  assert.equal(say(s, a, 'Đã được hỗ trợ rồi.').phase, 'confirmed')
  assert.equal(s.state().cases[0].status, 'closed')
  assert.equal(s.state().events[0].action, 'confirm')
})
test('Ca khẩn mới khi gọi lại vẫn giữ ca cũ', (t) => {
  const s = setup(t)
  const id = urgent(s)
  s.take(id)
  const c = say(s, begin(s, id), 'Đau ngực dữ dội')
  assert.notEqual(c.caseId, id)
  assert.equal(s.state().cases.length, 2)
  assert.equal(s.state().cases.find((x) => x.id === id).status, 'taken')
})
test('Chặn gửi trùng, chặn lượt sau khi đóng bằng tay, ghi nhật ký', (t) => {
  const s = setup(t)
  const c = s.start(1)
  const id = say(s, c, '5').caseId
  assert.throws(() => say(s, c, '5'))
  assert.equal(s.state().cases.length, 1)
  s.take(id)
  const a = begin(s, id)
  s.close(id, 'Bác sĩ xác nhận tại quầy.')
  assert.match(s.state().events[0].note, /tại quầy/)
  assert.throws(() => say(s, a, 'Đã được hỗ trợ.'))
})
test('Dữ liệu SQLite còn nguyên sau khi mở lại', () => {
  const dir = mkdtempSync(join(tmpdir(), 'careloop-db-'))
  const path = join(dir, 'demo.db')
  try {
    const s = createStore(path, false)
    const id = urgent(s)
    s.take(id)
    s.db.close()
    const next = createStore(path)
    assert.equal(next.state().cases.length, 1)
    assert.equal(next.state().cases[0].status, 'taken')
    next.db.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
const signal = { subject: 'patient', time: 'now', negated: false, risk: 'urgent' }
test('Kiểm tra schema A3, bỏ kết quả sai hoặc mâu thuẫn', () => {
  assert.equal(parseSignal(signal), 'urgent')
  assert.equal(parseSignal({ ...signal, negated: true }), 'unclear')
  assert.equal(parseSignal({ ...signal, text: 'untrusted' }), null)
  assert.equal(parseSignal({ risk: 'urgent' }), null)
  assert.equal(parseSignal({ ...signal, risk: 'high' }), null)
})
test('Không gọi A3 khi tắt, xác minh hay luật đã báo khẩn', async (t) => {
  const s = setup(t)
  let count = 0
  const fail = async () => {
    count++
    throw Error('timeout')
  }
  const a = begin(s)
  await assess(a, people[0], 'tôi khỏe', '', fail)
  await assess(s.start(2), people[1], '1958', 'test', fail)
  await assess(a, people[0], 'khó thở', 'test', fail)
  assert.equal(count, 0)
  assert.equal(await assess(a, people[0], 'tôi khỏe', 'test', fail), null)
  assert.equal(count, 1)
})
test('Mô phỏng A3 cục bộ, lọc danh tính mẫu, báo khẩn cả khi luật chưa nhận ra', async (t) => {
  const s = setup(t)
  const a = begin(s)
  const text = 'Bác Lan ở 12 Lê Lợi, uống Amlodipin. Số 0901234567'
  assert.equal(redact(text, people[0]), '[BAC] ở [DIA_CHI], uống Amlodipin. Số [SDT]')
  const fake = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: JSON.stringify(signal) } }] }),
  })
  const risk = await assess(a, people[0], text, 'test', fake)
  assert.equal(risk, 'urgent')
  say(s, a, text, risk)
  assert.equal(s.state().cases[0].priority, 0)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { chat } from '../src/assistant.js'
import { requiredScopes } from '../src/security/policy.js'
import { addressOf, factsIn, interpret, spokenText } from '../src/clinical/memory.js'
import { INSTRUCTION, PATIENT, VISITS, playVisit } from '../deploy/demo-memory.js'

const day = 86400000
const doctor = { sub: 'BS. Kiểm thử', role: 'doctor' }
function setup(t) {
  const clock = { now: Date.parse('2026-12-28T08:00:00+07:00') }
  const s = createStore(':memory:', true, () => clock.now)
  t.after(() => s.db.close())
  const v = createViews(s.db)
  const verify = (person) => {
    const c = s.start(person)
    return s.respond(c.id, String(s.profile(person).year), 1)
  }
  return {
    s,
    v,
    clock,
    verify,
    say: (c, text) => s.respond(c.id, text, c.turns.length),
    visit: (person, ...lines) => playVisit(s, clock, person, lines),
    memory: (person) => v.profile(person).memory,
    item: (person, topic) => v.profile(person).memory.items.find((r) => r.topic === topic),
  }
}
const bots = (c) => c.turns.filter((t) => t.by === 'bot').map((t) => t.text)
const last = (c) => c.turns.at(-1).text

test('Ba cuộc gọi vào ba ngày: nhớ, hỏi tiếp, cập nhật, truy được nguồn', (t) => {
  const { s, clock, visit, memory, item } = setup(t)
  const dates = []

  // Ngày 1: một câu có hai vấn đề, ghi đủ cả hai.
  const first = visit(PATIENT, ...VISITS[0])
  dates.push(clock.now)
  assert.equal(last(first), 'Dạ, cháu đã ghi nhận tình trạng của bác để bác sĩ theo dõi ạ.')
  assert.equal(s.getCase(first.caseId).issue, 'Chóng mặt, quên uống thuốc')
  assert.equal(item(PATIENT, 'dizzy').status, 'open')
  assert.equal(item(PATIENT, 'adherence').status, 'open')
  s.editMemory(PATIENT, { action: 'add', kind: 'instruction', text: INSTRUCTION }, doctor)

  // Ngày 2: đúng câu mẫu trong yêu cầu, rồi tới thuốc, chỉ dẫn bác sĩ, câu theo bệnh nền.
  clock.now += day
  const second = visit(PATIENT, ...VISITS[1])
  dates.push(clock.now)
  const asked = bots(second)
  assert.equal(
    asked[1],
    'Cảm ơn bác Thu. Dạ, hôm qua bác có chia sẻ với cháu là bác bị chóng mặt. Hôm nay bác còn thấy chóng mặt không ạ?',
  )
  assert.match(asked[2], /Sáng nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ\?$/)
  assert(asked[3].endsWith(INSTRUCTION))
  assert.match(asked.at(-1), /Sắp tới lịch tái khám/)
  assert.equal(second.phase, 'done')
  assert.equal(item(PATIENT, 'dizzy').status, 'improving')
  assert.equal(item(PATIENT, 'adherence').status, 'resolved')
  // Người bệnh báo đỡ không tự đóng ca, chỉ ghi thêm để bác sĩ biết.
  assert.notEqual(s.getCase(first.caseId).status, 'closed')
  assert(
    s.db
      .prepare("SELECT note FROM events WHERE caseId=? AND action='recall'")
      .get(first.caseId)
      .note.includes('đã đỡ chóng mặt'),
  )

  // Ngày 3: nhớ diễn biến mới nhất, không nhắc lại lịch khám vừa nhắc hôm qua.
  clock.now += day
  const third = visit(PATIENT, ...VISITS[2])
  dates.push(clock.now)
  assert.match(bots(third)[1], /hôm qua bác nói là đã đỡ chóng mặt/)
  assert.doesNotMatch(last(third), /tái khám/)
  assert.notEqual(bots(third)[4], bots(second)[4])
  assert.equal(third.phase, 'done')
  assert.equal(item(PATIENT, 'dizzy').status, 'resolved')

  // Mỗi thay đổi dẫn về đúng cuộc gọi, đúng lượt, đúng nguyên văn và đúng ngày.
  const trail = item(PATIENT, 'dizzy').history.toReversed()
  assert.deepEqual(
    trail.map((r) => [r.callId, r.status]),
    [
      [first.id, 'open'],
      [second.id, 'improving'],
      [third.id, 'resolved'],
    ],
  )
  for (const row of memory(PATIENT)
    .items.flatMap((r) => r.history)
    .filter((r) => r.callId)) {
    assert.equal(s.getCall(row.callId).turns[row.turn - 1].text, row.quote)
    assert(row.at > 0)
  }
  trail.forEach((r, i) => assert(Math.abs(r.at - dates[i]) < 3 * 60000))
  const sums = memory(PATIENT).calls
  assert.deepEqual(
    sums.map((c) => c.callId),
    [third.id, second.id, first.id],
  )
  assert.match(sums[2].text, /Chóng mặt: chưa giải quyết. Quên uống thuốc/)
  assert.match(sums[1].text, /Chóng mặt: đã đỡ. Đã uống thuốc theo đơn/)
  assert.match(sums[0].text, /Chóng mặt: đã hết/)

  // Ngày 4: việc đã xong thì không hỏi lại. Uống đều hai lần liền thì giãn câu hỏi thuốc.
  clock.now += day
  const fourth = bots(visit(PATIENT, 'Có cháu ạ.', 'Bác vẫn khỏe.', 'Không ạ.')).join(' ')
  assert.doesNotMatch(fourth, /còn thấy chóng mặt|uống thuốc theo đơn/)
})

test('Chưa xác minh hoặc sai người thì không lộ gì từ trí nhớ', (t) => {
  const { s, clock, visit, say, memory } = setup(t)
  visit(26, 'Bác hơi chóng mặt, sáng nay bác quên uống thuốc.')
  const before = JSON.stringify(memory(26))
  clock.now += day
  for (const answers of [['1900', '1901'], ['Tôi là con của bác ấy, 1952']]) {
    let c = s.start(26)
    for (const x of answers) c = say(c, x)
    assert.equal(c.phase, 'failed')
    const spoken = JSON.stringify(c.turns)
    assert.doesNotMatch(spoken, /chóng mặt|thuốc|Đạt|plan/)
  }
  // Lời kể trước khi xác minh có thể là của người khác nên không vào trí nhớ.
  const c = say(s.start(26), 'Có người đau ngực quá')
  assert.equal(c.phase, 'case')
  assert.equal(JSON.stringify(memory(26)), before)
})

test('Trí nhớ của người này không lẫn sang người khác', (t) => {
  const { s, clock, visit, verify, memory, item } = setup(t)
  visit(26, 'Bác hơi chóng mặt.')
  visit(27, 'Bác vẫn khỏe.')
  clock.now += day
  assert.doesNotMatch(last(verify(27)), /chóng mặt|Đạt/)
  assert.equal(memory(27).items.length, 0)
  const row = item(26, 'dizzy')
  assert.throws(
    () => s.editMemory(27, { action: 'edit', id: row.id, updated: row.updated, text: 'Đau đầu' }),
    { status: 409 },
  )
  assert.equal(item(26, 'dizzy').text, 'Chóng mặt')
})

test('Tránh hỏi lặp: gọi lại trong ngày, và điều người bệnh vừa tự nói', (t) => {
  const { clock, visit, verify, say } = setup(t)
  visit(26, 'Bác hơi chóng mặt, sáng nay bác quên uống thuốc.')
  clock.now += 3600000
  assert.doesNotMatch(last(verify(26)), /chóng mặt|uống thuốc theo đơn/)
  clock.now += day
  const c = say(verify(27), 'Bác bị sưng chân, sưng to')
  if (c.phase === 'clarify') say(c, 'Chân bác sưng lên.')
  clock.now += day
  // Trả lời luôn chuyện thuốc thì bỏ qua câu hỏi thuốc.
  const d = say(verify(27), 'Đỡ nhiều rồi, sáng nay bác uống thuốc rồi.')
  assert.doesNotMatch(last(d), /uống thuốc theo đơn/)
  assert.equal(d.phase, 'ask')
})

test('Vấn đề còn tiếp thì báo bác sĩ ngay, cuộc gọi vẫn hỏi hết', (t) => {
  const { s, clock, visit, verify, say } = setup(t)
  const first = visit(26, 'Bác hơi chóng mặt.')
  clock.now += day
  let c = say(verify(26), 'Vẫn còn cháu ạ.')
  assert.equal(c.phase, 'ask')
  assert.equal(c.caseId, first.caseId)
  assert.match(s.getCase(first.caseId).detail, /hôm qua, nay vẫn còn/)
  c = say(c, 'Bác quên rồi')
  // Kể xen triệu chứng mới vẫn được ghi, rồi quay lại câu đang hỏi.
  c = say(c, 'Bác bị sưng chân')
  assert.match(last(c), /ghi nhận bác bị sưng chân/)
  while (c.phase === 'ask') c = say(c, 'Không ạ.')
  assert.equal(c.phase, 'case')
  assert.equal(c.priority, 1)

  // Dấu hiệu khẩn hôm trước vẫn còn thì là ca khẩn, dù chỉ trả lời “vẫn còn”.
  visit(28, 'Bác đau tức ngực')
  clock.now += 3600000
  const again = verify(28)
  assert.match(last(again), /lúc nãy bác có chia sẻ .* Bây giờ bác còn thấy đau tức ngực/)
  assert.equal(say(again, 'Vẫn còn cháu ạ').priority, 0)

  // Nặng hơn thì dừng hỏi và khuyên liên hệ ngay.
  visit(29, 'Bác hơi chóng mặt.')
  clock.now += day
  const worse = say(verify(29), 'Chóng mặt nặng hơn hôm qua')
  assert.equal(worse.phase, 'case')
  assert.match(last(worse), /115/)
})

test('Dấu hiệu khẩn luôn đứng trước kế hoạch hỏi', (t) => {
  const { clock, visit, verify, say } = setup(t)
  visit(26, 'Bác hơi chóng mặt.')
  clock.now += day
  assert.equal(say(verify(26), 'Đỡ rồi, nhưng giờ bác khó thở quá').priority, 0)
})

test('Cuộc gọi đứt giữa chừng vẫn giữ trí nhớ và tóm tắt', (t) => {
  const { s, clock, visit, verify, say, memory } = setup(t)
  visit(26, 'Bác hơi chóng mặt.')
  clock.now += day
  const c = say(verify(26), 'Đỡ nhiều rồi cháu.')
  s.signal(c.id, { kind: 'beat', mic: 'on' })
  clock.now += 60000
  s.end(c.id)
  assert.match(memory(26).calls[0].text, /Chóng mặt: đã đỡ/)
  // Gọi lại trong ngày chỉ hỏi phần còn dở.
  assert.match(last(verify(26)), /uống thuốc theo đơn/)
})

test('Bác sĩ sửa, thêm, bỏ trí nhớ, AI dùng bản đã sửa và lịch sử còn đủ', (t) => {
  const { s, clock, visit, verify, item, memory } = setup(t)
  visit(26, 'Bác hơi chóng mặt, sáng nay bác quên uống thuốc.')
  const row = item(26, 'dizzy')
  const fix = { action: 'edit', id: row.id, updated: row.updated, text: 'Chóng mặt khi đứng dậy' }
  s.editMemory(26, fix, doctor)
  assert.throws(() => s.editMemory(26, fix, doctor), { status: 409 })
  clock.now += day
  let c = verify(26)
  assert.match(last(c), /hôm qua .* chóng mặt khi đứng dậy/)
  s.end(c.id)
  const now = item(26, 'dizzy')
  assert.deepEqual(
    now.history.map((h) => [h.action, h.text, h.actor]),
    [
      ['edit', 'Chóng mặt khi đứng dậy', doctor.sub],
      ['new', 'Chóng mặt', null],
    ],
  )
  s.editMemory(26, { action: 'edit', id: now.id, updated: now.updated, status: 'resolved' }, doctor)
  const med = item(26, 'adherence')
  s.editMemory(26, { action: 'remove', id: med.id, updated: med.updated }, doctor)
  s.editMemory(26, { action: 'address', text: 'chú' }, doctor)
  s.editMemory(26, { action: 'add', kind: 'note', text: 'Con gái đi cùng khi khám' }, doctor)
  c = verify(26)
  assert.match(last(c), /^Cảm ơn chú Đạt\. .*chú đã uống thuốc theo đơn của bác sĩ chưa/)
  assert.doesNotMatch(last(c), /chóng mặt|Con gái/)
  assert.equal(
    memory(26).items.find((r) => r.topic === 'adherence'),
    undefined,
  )
  assert.equal(
    s.db.prepare("SELECT count(*) n FROM memory_log WHERE memory=? AND action='remove'").get(med.id)
      .n,
    1,
  )
  // Nhật ký kiểm toán có việc sửa nhưng không có nội dung sức khỏe.
  const audits = JSON.stringify(
    s.db.prepare("SELECT * FROM audit_log WHERE action LIKE 'memory_%'").all(),
  )
  assert.match(audits, /memory_edit/)
  assert.doesNotMatch(audits, /mặt|Con gái/)
  for (const bad of [
    { action: 'add', kind: 'vital', text: 'abc' },
    { action: 'add', kind: 'note', text: '' },
    { action: 'address', text: 'cụ tổ' },
    { action: 'edit', id: now.id, status: 'x' },
    { action: 'drop' },
  ])
    assert.throws(() => s.editMemory(26, bad, doctor), { status: 400 })
})

test('Trí nhớ không đi ra ngoài: người bệnh, quản trị viên, mô hình và giọng đọc', async (t) => {
  assert.deepEqual(requiredScopes('POST', '/api/people/9/memory'), ['records:clinical'])
  const { s, clock, visit, verify } = setup(t)
  visit(26, 'Bác hơi chóng mặt.')
  clock.now += day
  const c = verify(26)
  let sent = ''
  await chat(c, s.profile(26), 'Chuyện đó dài lắm cháu', null, undefined, async (x) => {
    sent = JSON.stringify(x.messages.slice(1))
    return { intent: 'unknown' }
  })
  assert.match(sent, /Hôm nay bác còn thấy chóng mặt/)
  assert.doesNotMatch(sent, /hôm qua|Đạt/)
  assert.doesNotMatch(spokenText(c.turns.at(-1)), /Đạt/)
})

test('Xưng hô theo tuổi và giới tính', () => {
  const now = Date.parse('2026-12-28T08:00:00+07:00')
  const who = (year, sex, chosen) => addressOf({ year, sex }, now, chosen)
  assert.deepEqual(
    [who(1940, 'Nam'), who(1940, 'Nữ'), who(1960, 'Nam'), who(1980, 'Nữ'), who(1980, 'Nam')],
    ['ông', 'bà', 'bác', 'cô', 'chú'],
  )
  assert.equal(who(1995, 'Nữ'), 'chị')
  assert.equal(who(1960, 'Nữ', 'cô'), 'cô')
})

test('Hiểu câu trả lời ngắn theo đúng câu vừa hỏi', () => {
  const symptom = { kind: 'symptom', topic: 'dizzy', text: 'Chóng mặt' }
  for (const [text, status] of [
    ['Không', 'resolved'],
    ['Dạ không cháu ơi', 'resolved'],
    ['Hết chóng mặt rồi', 'resolved'],
    ['Không còn chóng mặt nữa', 'resolved'],
    ['Đỡ nhiều rồi cháu', 'improving'],
    ['Cũng bớt rồi', 'improving'],
    ['Có', 'open'],
    ['Không đỡ', 'open'],
    ['Chưa hết', 'open'],
    ['Chưa hết chóng mặt', 'open'],
    ['Không khỏe lắm', 'open'],
    ['Thỉnh thoảng', 'open'],
    ['Vẫn hơi chóng mặt', 'open'],
    ['Đỡ rồi, cảm ơn bác sĩ', 'improving'],
    ['Vẫn hơi chóng mặt, bác uống thuốc rồi', 'open'],
  ])
    assert.equal(interpret(symptom, text)?.status, status, text)
  for (const x of [
    'Bác không biết',
    'Đo rồi',
    'Cháu hỏi gì cơ',
    'Thuốc sắp hết, chỉ còn 2 viên',
    'Bác muốn đổi lịch khám',
    'Thuốc chưa hết cháu ạ',
  ])
    assert.equal(interpret(symptom, x), null, x)
  const medicine = { kind: 'medicine', topic: 'adherence' }
  for (const [text, status] of [
    ['Rồi cháu', 'resolved'],
    ['Bác không quên bữa nào', 'resolved'],
    ['Uống rồi, nhưng tối qua quên', 'open'],
    ['Chưa', 'open'],
  ])
    assert.equal(interpret(medicine, text)?.status, status, text)
  assert.equal(interpret(medicine, 'Bác uống thuốc gì?'), null)

  const facts = (x) => factsIn(x).map((f) => f.topic + ':' + f.status)
  assert.deepEqual(facts('Hôm nay bác hơi chóng mặt, sáng nay bác quên uống thuốc.').sort(), [
    'adherence:open',
    'dizzy:open',
  ])
  assert.deepEqual(facts('Hôm qua chóng mặt nhưng nay hết rồi'), ['dizzy:resolved'])
  assert.deepEqual(facts('Hết rồi, nhưng bác hơi mệt'), ['fatigue:open'])
  assert.deepEqual(facts('Vợ tôi bị chóng mặt'), [])
  // Không gán tên thuốc trong đơn cho số viên mà người bệnh chưa đọc tên.
  const drug = { med: 'Losartan', daily: 1, days: 7 }
  const pills = (x) => factsIn(x, drug).map((f) => [f.text, f.status])
  assert.deepEqual(pills('Còn hai viên amlodipin'), [['Còn 2 viên thuốc, chưa rõ tên', 'open']])
  assert.deepEqual(pills('Còn tám viên Losartan'), [['Còn 8 viên Losartan', 'resolved']])
})

test('Câu hỏi xen ngang rồi đáp “Vẫn vậy” hai lần: lượt nói không bị lỗi', () => {
  const clock = { now: +new Date('2027-01-02T00:01:40+07:00') }
  const s = createStore(':memory:', true, () => clock.now)
  const call = (...lines) => {
    clock.now += 60000
    let c = s.start(12)
    for (const text of [String(s.profile(12).year), ...lines])
      if (!['done', 'case'].includes(c.phase)) c = s.respond(c.id, text, c.turns.length)
    return c
  }
  call('Bác hơi mệt', 'Từ hôm qua', 'Vẫn vậy')
  clock.now += 86400000
  call('Hết rồi.', 'Bác uống rồi.', 'Còn đủ.', 'Không ạ.')
  clock.now += 86400000
  const c = call('Bác ho nhiều', 'Từ sáng nay', 'Vẫn vậy', 'Vẫn vậy', 'Vẫn vậy')
  assert.notEqual(c.phase, 'verify')
  assert.ok(c.turns.length >= 10)
})

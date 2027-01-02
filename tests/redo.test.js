// Máy nghe nhầm: bác báo một câu là được hỏi lại đúng câu vừa rồi, câu sửa không bị ghi vào câu mới.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { readAnswer } from '../src/clinical/answers.js'
import { INSTRUCTION, PATIENT, VISITS, playVisit } from '../deploy/demo-memory.js'
import { askingAgain, fixWay } from '../web/case-work.js'

const SAY = 'Cháu nghe nhầm rồi.'
const DAY = 86400000
function setup(t, before = () => {}) {
  const clock = { now: Date.UTC(2026, 8, 20, 1) }
  const s = createStore(':memory:', true, () => clock.now)
  t.after(() => s.db.close())
  before(s, clock)
  let call
  return {
    s,
    call: () => call,
    now: () => call.turns.at(-1).text,
    start: (...args) => (call = s.start(...args)),
    say: (text) => (call = s.respond(call.id, text, call.turns.length)),
    known: (topic) =>
      createViews(s.db, () => clock.now)
        .profile(call.person)
        .memory.items.find((i) => i.topic === topic),
  }
}
// Bác Thu ở ngày thứ ba: trợ lý hỏi lại chuyện chóng mặt, rồi thuốc, rồi lời dặn của bác sĩ.
function thu(t) {
  const x = setup(t, (s, clock) => {
    for (const visit of VISITS.slice(0, 2)) {
      playVisit(s, clock, PATIENT, visit)
      clock.now += DAY
    }
    s.editMemory(PATIENT, { action: 'add', kind: 'instruction', text: INSTRUCTION })
  })
  x.start(PATIENT)
  x.say('1957')
  return x
}

test('Đã sang câu khác thì hỏi lại câu bị nghe nhầm và ghi theo câu trả lời mới', (t) => {
  const { say, known, now, call } = thu(t)
  say('Hết hẳn rồi cháu.')
  assert.match(now(), /uống thuốc theo đơn/)
  assert.equal(known('dizzy').status, 'resolved')
  assert.equal(fixWay(call()), 'redo')
  say(SAY)
  assert.equal(now(), 'Dạ, cháu hỏi lại ạ. Hôm nay bác còn thấy chóng mặt không ạ?')
  assert.equal(fixWay(call()), 'edit')
  const taken = known('adherence').history[0]
  assert.notEqual(taken.callId, call().id, '“rồi” không được ghi là đã uống thuốc')
  say('Vẫn còn cháu ạ.')
  assert.equal(known('dizzy').status, 'open')
  assert.equal(known('dizzy').history[0].quote, 'Vẫn còn cháu ạ.')
  assert.match(now(), /uống thuốc theo đơn/, 'sửa xong thì hỏi tiếp như cũ')
})

test('Kèm luôn câu sửa cho chuyện thuốc thì vẫn hỏi lại, chưa ghi vội', (t) => {
  const { say, known, now } = thu(t)
  say('Hết hẳn rồi cháu.')
  say('Uống rồi cháu.')
  assert.equal(known('adherence').status, 'resolved')
  say('Cháu nghe nhầm rồi, bác chưa uống thuốc.')
  assert.match(now(), /^Dạ, cháu hỏi lại ạ\. .*uống thuốc theo đơn/)
  say('Bác chưa uống.')
  assert.equal(known('adherence').status, 'open')
})

test('Cuộc gọi đầu tiên: “không đủ thuốc” nghe thành “còn đủ” thì sửa lại được', (t) => {
  const { start, say, now, call } = setup(t)
  start(11)
  say('1952')
  say('Còn đủ cháu ạ.')
  assert.match(now(), /thuốc còn đủ\. Hôm nay bác thấy trong người thế nào/)
  assert.equal(fixWay(call()), 'redo')
  say(SAY)
  assert.match(now(), /^Dạ, cháu hỏi lại ạ\. Vỉ thuốc .* còn đủ tới ngày tái khám/)
  say('Không cháu ạ.')
  assert.equal(call().phase, 'count', 'không đủ thuốc thì đếm lại số viên')
})

test('Quay lại được cả câu làm rõ và câu đếm thuốc, đúng giai đoạn lúc ấy', (t) => {
  for (const [person, told, misheard, answer, issue, priority] of [
    [
      7,
      'Chiều mang dép thấy hơi chật.',
      'Do đôi dép chật thôi, chân bác không sưng.',
      'Chân bác sưng lên.',
      'Chân sưng bất thường',
      1,
    ],
    [9, 'Hôm trước bác đau ngực.', 'Giờ hết rồi.', 'Giờ vẫn còn đau.', 'Xác nhận dấu hiệu khẩn', 0],
    [
      11,
      'Không cháu ạ.',
      'Amlodipin còn ba mươi viên.',
      'Amlodipin còn hai viên.',
      'Sắp hết thuốc',
      1,
    ],
  ]) {
    const { s, start, say, now, call } = setup(t)
    start(person)
    say(String(s.profile(person).year))
    say(told)
    const { phase } = call()
    const question = now()
      .match(/[^.?]+[?.]$/)[0]
      .trim()
    say(misheard)
    assert.equal(call().phase, 'ask', misheard)
    assert.equal(fixWay(call()), 'redo', misheard)
    say(SAY)
    assert.equal(call().phase, phase, told)
    assert(now().startsWith('Dạ, cháu hỏi lại ạ.') && now().endsWith(question), now())
    const found = s.getCase(say(answer).caseId)
    assert.deepEqual([found.issue, found.priority], [issue, priority])
  }
})

test('Xác minh sai một lần rồi mới đúng thì hỏi lại câu đầu, không lùi về bước xác minh', (t) => {
  const { s, start, say, now, call } = setup(t)
  start(9)
  say('1901')
  assert.equal(call().phase, 'verify')
  say(String(s.profile(9).year))
  assert.equal(fixWay(call()), '')
  const question = now().replace('Cảm ơn bác. ', '')
  say(SAY)
  assert.deepEqual([call().phase, now()], ['ask', 'Dạ, cháu hỏi lại ạ. ' + question])
})

test('Đang hỏi đúng câu đó thì chỉ hỏi lại, không kết luận và không mở ca', (t) => {
  const { s, start, say, now, call } = setup(t)
  start(7)
  say('1950')
  say('Chiều mang dép thấy hơi chật.')
  assert.equal(call().phase, 'clarify')
  assert.equal(fixWay(call()), '', 'câu làm rõ đã là cách hỏi lại điều vừa nghe')
  say(SAY)
  assert.equal(call().phase, 'clarify')
  assert.match(now(), /sưng lên hay do đôi dép chật/)
  assert.equal(call().caseId ?? null, null)
  s.end(call().id)

  // Gọi lại xác nhận thuốc: chữ “rồi” không được hiểu là đã nhận thuốc.
  start(11)
  say('1952')
  say('Còn hai viên, tuần sau con bác mới về chở đi.')
  const { caseId } = say('Amlodipin còn hai viên.')
  s.take(caseId, { role: 'nurse', sub: 'Điều dưỡng trực' })
  start(null, caseId)
  say('1952')
  say('Hình như rồi.')
  assert.equal(askingAgain(call()), true)
  say(SAY)
  assert.equal(call().phase, 'callback')
  assert.equal(fixWay(call()), 'edit')
  assert.equal(askingAgain(call()), false)
  assert.equal(s.getCase(caseId).status, 'taken')
})

test('Báo nghe nhầm nhiều lần liền thì chuyển cho người thật', (t) => {
  const { say, call } = thu(t)
  for (let i = 0; i < 4 && call().phase === 'ask'; i++) {
    say('Hết hẳn rồi cháu.')
    say(SAY)
  }
  assert.equal(call().phase, 'case')
})

test('Nhận ra lời báo nghe nhầm, không nuốt mất chuyện khác', () => {
  for (const text of [
    'cháu nghe nhầm rồi',
    'Con nghe lộn rồi.',
    'Không phải, cháu nghe sai rồi.',
    'Máy nghe lầm rồi cháu ơi.',
    'Bác nói nhầm rồi.',
    'Bác bấm nhầm.',
    'Cháu nghe nhầm rồi, hỏi lại đi.',
  ])
    assert.equal(readAnswer(text)?.intent, 'redo', text)
  for (const text of [
    'Bác nghe sai lời bác sĩ dặn nên uống nhầm thuốc.',
    'Bác uống nhầm thuốc rồi.',
    'Cháu nghe nhầm rồi, bác đau ngực.',
    'Cháu nghe nhầm rồi, bác đau đầu lắm.',
    'Bác nghe rồi.',
    'Bác nghe không rõ.',
  ])
    assert.notEqual(readAnswer(text)?.intent, 'redo', text)
})

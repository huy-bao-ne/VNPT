import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore, escalate, flushOutbox, sweepRisk } from '../src/store.js'
import { createViews } from '../src/views.js'
import { nextMorning } from '../src/clinical/risk-actions.js'

const minute = 60000
const day = 24 * 60 * minute
function setup(t) {
  const clock = { now: Date.now() }
  const s = createStore(':memory:', true, () => clock.now)
  t.after(() => s.db.close())
  const all = (sql, ...args) => s.db.prepare(sql).all(...args)
  // Mỗi cuộc gọi cách nhau một phút, dừng khi trợ lý đã kết luận.
  const call = (person, ...lines) => {
    clock.now += minute
    let c = s.start(person)
    for (const text of [String(s.profile(person).year), ...lines])
      if (!['done', 'case'].includes(c.phase)) c = s.respond(c.id, text, c.turns.length)
    return c
  }
  return {
    s,
    clock,
    call,
    all,
    log: (person) => all('SELECT * FROM risk_log WHERE person=? ORDER BY id', person),
    task: (person, kind) =>
      all('SELECT * FROM risk_tasks WHERE person=? AND kind=? ORDER BY id DESC', person, kind)[0],
    open: (person) => all("SELECT * FROM cases WHERE person=? AND status!='closed'", person),
    sent: (id) => all('SELECT channel,recipient FROM notifications WHERE caseId=?', id),
  }
}

test('Kịch bản demo: ổn định, báo nặng, ca khẩn, tiếp nhận, xử lý, lưu lịch sử', (t) => {
  const { s, clock, call, log, open, sent } = setup(t)
  const v = createViews(s.db)
  assert.equal(log(9).at(-1).after_level, 'stable')
  assert.equal(log(9).at(-1).action, 'keep')

  const c = call(9, 'Bác đau tức ngực, khó thở')
  assert.equal(open(9).length, 1)
  assert.equal(s.getCase(c.caseId).priority, 0)
  const raised = log(9).at(-1)
  assert.deepEqual(
    [raised.before_level, raised.after_level, raised.action, raised.caseId],
    ['stable', 'urgent', 'open_case', c.caseId],
  )
  assert(sent(c.caseId).some((n) => n.channel === 'On-Call SIP/Web'))
  const alarm = v.alerts().items.find((x) => x.id === c.caseId)
  assert.equal(alarm.backupAt - alarm.since, 45000)

  // Đã xem không thay cho tiếp nhận, nên quá hạn vẫn chuyển dự phòng.
  s.acknowledge(c.caseId)
  escalate(s.db, clock.now + 44999)
  assert(!sent(c.caseId).some((n) => n.channel.startsWith('Dự phòng')))
  clock.now += 45000
  escalate(s.db, clock.now)
  escalate(s.db, clock.now + minute)
  assert.equal(sent(c.caseId).filter((n) => n.channel.startsWith('Dự phòng')).length, 1)

  s.take(c.caseId)
  assert.throws(() => s.acknowledge(c.caseId), { status: 409 })
  assert(!v.alerts().items.some((x) => x.id === c.caseId))
  clock.now += minute
  s.close(c.caseId, 'Đã hỗ trợ và chuyển khám trong buổi thử.')
  assert.equal(log(9).at(-1).after_level, 'watch')
  const steps = v.profile(9).risk.history.map((h) => h.action)
  for (const step of ['keep', 'open_case', 'ack', 'backup', 'take', 'manual', 'propose'])
    assert(steps.includes(step), step)
})

test('Mức giảm không tự đóng ca khẩn, dù nhiều ngày sau vẫn chờ bác sĩ', (t) => {
  const { s, clock, call, open } = setup(t)
  const { caseId } = call(9, 'Bác đau tức ngực, khó thở')
  s.take(caseId)
  // Lần này AI hỏi lại dấu hiệu khẩn vừa kể, rồi tới thuốc và câu theo bệnh nền.
  assert.equal(call(9, 'Bác vẫn khỏe.', 'Bác uống rồi.', 'Không ạ.', 'Không ạ.').phase, 'done')
  for (const days of [1, 8, 30]) {
    clock.now += days * day
    for (let i = 0; i < 4; i++) sweepRisk(s.db, clock.now)
  }
  assert.equal(open(9)[0].id, caseId)
  assert.equal(open(9)[0].status, 'taken')
})

test('Cùng một vấn đề chỉ có một ca, vấn đề khác thì mở ca mới', (t) => {
  const { s, clock, call, open, all, sent } = setup(t)
  const first = call(9, 'Bác đau tức ngực')
  const again = call(9, 'Bác đau ngực dữ dội')
  assert.equal(again.caseId, first.caseId)
  assert.equal(open(9).length, 1)
  assert.equal(s.getCase(first.caseId).quote, 'Bác đau ngực dữ dội')
  // Cả hai cuộc gọi đều tra được về đúng ca.
  assert.equal(s.caseOfCall(first.id).id, first.caseId)
  assert.equal(s.caseOfCall(again.id).id, first.caseId)

  // Bác sĩ đã nhận mà người bệnh kêu cứu lại thì phải có người nhận lại, đồng hồ tính từ đầu.
  s.take(first.caseId)
  call(9, 'Bác vẫn đau ngực')
  assert.equal(s.getCase(first.caseId).status, 'new')
  escalate(s.db, clock.now + 44000)
  assert(!sent(first.caseId).some((n) => n.channel.startsWith('Dự phòng')))
  escalate(s.db, clock.now + 45000)
  assert(sent(first.caseId).some((n) => n.channel.startsWith('Dự phòng')))

  const other = call(9, 'Bác méo miệng, nói khó')
  assert.notEqual(other.caseId, first.caseId)
  assert.equal(open(9).length, 2)

  // Máy đo gửi liên tục: một ca duy nhất, tự lên mức khẩn khi số đo nguy kịch.
  const ids = [
    [165, 95],
    [168, 96],
    [188, 112],
    [189, 113],
  ].map(([sys, dia]) => {
    clock.now += minute
    return s.ingestDeviceReading({ person: 11, sys, dia }).caseId
  })
  assert.equal(new Set(ids).size, 1)
  assert.equal(open(11).length, 1)
  assert.equal(s.getCase(ids[0]).priority, 0)
  assert.equal(
    all("SELECT * FROM events WHERE caseId=? AND action='alert'", ids[0]).length,
    1,
    'số đo lặp lại không báo khẩn thêm',
  )
  // Rà lại nhiều lần không sinh thêm ca hay lịch sử.
  const before = all('SELECT count(*) n FROM risk_log')[0].n
  for (let i = 0; i < 5; i++) sweepRisk(s.db, clock.now + 11 * minute)
  assert.equal(all('SELECT count(*) n FROM risk_log')[0].n, before)
  assert.equal(open(11).length, 1)
})

test('Mức can thiệp mở ca và báo bác sĩ, kể cả khi dấu hiệu không đến từ cuộc gọi', (t) => {
  const { s, clock, log, open, sent } = setup(t)
  s.db
    .prepare('INSERT INTO readings(person,at,sys,dia) VALUES(?,?,?,?)')
    .run(10, clock.now, 166, 96)
  clock.now += 11 * minute
  sweepRisk(s.db, clock.now)
  const [item] = open(10)
  assert.equal(item.priority, 1)
  assert.match(item.issue, /Huyết áp vượt ngưỡng/)
  assert.equal(log(10).at(-1).action, 'open_case')
  assert(sent(item.id).some((n) => n.channel === 'Phân loại nguy cơ'))
  // Bác sĩ đóng ca thì cùng số đo đó không mở lại ca, số đo mới thì có.
  s.take(item.id)
  clock.now += minute
  s.close(item.id, 'Đã dặn đo lại và theo dõi.')
  clock.now += 11 * minute
  sweepRisk(s.db, clock.now)
  assert.equal(open(10).length, 0)
  s.db
    .prepare('INSERT INTO readings(person,at,sys,dia) VALUES(?,?,?,?)')
    .run(10, clock.now, 168, 97)
  clock.now += 11 * minute
  sweepRisk(s.db, clock.now)
  assert.equal(open(10).length, 1)
})

test('Theo dõi thì đề xuất lịch, bác sĩ duyệt mới vào lịch gọi', (t) => {
  const { s, clock, call, task, open, log } = setup(t)
  const v = createViews(s.db)
  // Một dấu hiệu nhẹ không liên quan bệnh nền, bác sĩ đã đóng ca của cuộc gọi.
  const c = call(12, 'Bác hơi mệt', 'Từ hôm qua', 'Vẫn vậy', 'Vẫn vậy')
  if (c.caseId) {
    s.take(c.caseId)
    s.close(c.caseId, 'Đã tư vấn nghỉ ngơi và theo dõi.')
  }
  const proposed = task(12, 'checkin')
  assert.equal(proposed.status, 'proposed')
  assert.equal(proposed.due, nextMorning(clock.now))
  assert.equal(open(12).length, 0)
  const plan = () => v.scheduledPerson(12)
  assert.doesNotMatch(plan().nextAction, /bổ sung/)
  s.decideRiskTask(proposed.id, 'accept')
  assert.match(plan().nextAction, /Gọi hỏi thăm bổ sung/)
  assert.equal(plan().dueAt, proposed.due)
  assert.equal(log(12).at(-1).action, 'accept')
  assert.throws(() => s.decideRiskTask(proposed.id, 'dismiss'), { status: 409 })
  // Gọi xong thì lịch bổ sung hoàn tất.
  clock.now += day
  call(12, 'Hết rồi.', 'Bác uống rồi.', 'Còn đủ.', 'Không ạ.')
  assert.equal(task(12, 'checkin').status, 'done')
  assert.equal(log(12).at(-1).after_level, 'watch')
  // Vẫn ở mức theo dõi: rà lại không đề xuất thêm, có dấu hiệu mới thì đề xuất lại.
  clock.now += 11 * minute
  sweepRisk(s.db, clock.now)
  assert.equal(task(12, 'checkin').status, 'done')
  clock.now += day
  call(12, 'Bác ho nhiều', 'Từ sáng nay', 'Vẫn vậy', 'Vẫn vậy')
  assert.equal(task(12, 'checkin').status, 'proposed')
})

test('Chưa đủ dữ liệu vào danh sách cần gọi, có cuộc gọi thì ra khỏi danh sách', (t) => {
  const { s, call, task, log } = setup(t)
  const v = createViews(s.db)
  assert.equal(task(20, 'collect').status, 'open')
  assert.equal(v.scheduledPerson(20).nextAction, 'Gọi để thu thập thêm thông tin')
  assert.equal(v.state({ page: 'home' }).risk.work.collect, 46)
  call(20, 'Bác vẫn khỏe.', 'Không cần gì')
  assert.equal(task(20, 'collect').status, 'done')
  assert.equal(log(20).at(-1).after_level, 'stable')
  assert.equal(v.state({ page: 'home' }).risk.work.collect, 45)
  assert.equal(v.state({ page: 'ops' }).risk.work, undefined)
})

test('Thời hạn chuyển dự phòng lấy từ cấu hình ca trực', (t) => {
  const { s, clock, call, sent } = setup(t)
  for (const sec of [5, 999, 'x', 20.5])
    assert.throws(() => s.updateGovernance({ roster: { backupEscalateSec: sec } }), {
      status: 400,
    })
  s.updateGovernance({ roster: { backupEscalateSec: '20' } })
  const { caseId } = call(9, 'Bác đau tức ngực, khó thở')
  escalate(s.db, clock.now + 19999)
  assert(!sent(caseId).some((n) => /Dự phòng/.test(n.channel)))
  escalate(s.db, clock.now + 20000)
  assert(sent(caseId).some((n) => /Dự phòng 20s/.test(n.channel)))
})

test('Lỗi khi tính mức nguy cơ không làm mất ca khẩn', (t) => {
  const { s, clock, call, open } = setup(t)
  t.mock.method(console, 'error', () => {})
  s.db.exec('ALTER TABLE risk_log RENAME TO risk_log_hidden')
  const { caseId } = call(9, 'Bác đau tức ngực, khó thở')
  assert.equal(open(9)[0].id, caseId)
  assert.equal(s.getCase(caseId).priority, 0)
  s.db.exec('ALTER TABLE risk_log_hidden RENAME TO risk_log')
  // Lượt rà soát sau làm bù phần còn thiếu.
  s.db.exec('UPDATE risk_state SET checked=0')
  sweepRisk(s.db, clock.now)
  const last = s.db
    .prepare('SELECT after_level FROM risk_log WHERE person=9 ORDER BY id DESC')
    .get()
  assert.equal(last.after_level, 'urgent')
  assert.equal(flushOutbox(s.db), 0)
})

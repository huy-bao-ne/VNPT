import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyRisk, riskCriteria, riskTrend } from '../src/clinical/risk.js'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { SENTENCES_450 } from '../datasets/sentences-450.js'

const now = Date.UTC(2026, 11, 31, 3)
const hour = 3600000
const day = 24 * hour
let nextId = 1
const say = (text, ago = hour, extra = {}) => ({
  id: 1000 + nextId++,
  created: now - ago,
  phase: 'done',
  turns: [].concat(text).map((t) => ({ by: 'user', text: t })),
  ...extra,
})
// Cuộc gọi sau có mã lớn hơn nên liệt kê từ cũ đến mới.
const risk = (condition, calls, extra = {}) =>
  classifyRisk({ person: { condition, followTier: 'stable' }, calls, now, ...extra })
const level = (...args) => risk(...args).level
const opened = (call, issue, priority = 1, extra = {}) => ({
  id: call.id + 5000,
  callId: call.id,
  issue,
  priority,
  quote: call.turns[0].text,
  status: 'new',
  created: call.created,
  closed: null,
  ...extra,
})

test('Bốn mức nguy cơ theo triệu chứng đứng riêng và bệnh nền', () => {
  assert.equal(level('Tăng huyết áp', [say('Bác vẫn khỏe.')]), 'stable')
  for (const [text, alone, related, condition] of [
    ['Chân bác bị sưng', 'Tăng huyết áp', 'Suy tim mạn'],
    ['Bác hơi chóng mặt', 'Đái tháo đường típ 2', 'Tăng huyết áp độ 2'],
    ['Bác thấy hụt hơi', 'Đái tháo đường típ 2', 'Bệnh phổi tắc nghẽn mạn tính (COPD)'],
    ['Bác bị bủn rủn vã mồ hôi', 'Tăng huyết áp', 'Đái tháo đường típ 2'],
    ['Bác hay tê bàn chân', 'Tăng huyết áp', 'Đái tháo đường típ 2'],
  ]) {
    assert.equal(level(alone, [say(text)]), 'watch', text + ' / ' + alone)
    const r = risk(related, [say(text)])
    assert.equal(r.level, 'act', text + ' / ' + related)
    assert.equal(r.factors[0].group, 'condition')
    assert.equal(r.factors[0].quote, text)
  }
  assert.equal(level('Suy tim mạn', [say('Bác tăng 3 kg trong mấy hôm')]), 'act')
  // Bệnh nền nặng không tự nâng mức khi chưa có dấu hiệu nào.
  assert.equal(level('Suy tim sung huyết, phù cổ chân', [say('Bác vẫn khỏe.')]), 'stable')
})

test('Lịch sử hội thoại làm tăng mức: lặp lại, nhiều dấu hiệu, chưa được hỗ trợ', () => {
  const place = 'Đái tháo đường típ 2'
  assert.equal(level(place, [say('Bác hơi mệt')]), 'watch')
  const twice = risk(place, [say('Bác hơi mệt', 3 * day), say('Hôm nay bác vẫn mệt')])
  assert.equal(twice.level, 'act')
  assert.match(twice.factors[0].text, /lặp lại trong 2 cuộc gọi/)
  // Hai lần nhắc trong cùng một cuộc gọi không phải lặp lại.
  assert.equal(level(place, [say(['Bác hơi mệt', 'Ừ, bác mệt'])]), 'watch')
  assert.equal(level(place, [say('Bác mệt hơn hôm qua nhiều')]), 'act')
  assert.equal(level(place, [say('Bác mệt, chân lại sưng')]), 'act')
  assert.equal(level(place, [say('Bác quên uống thuốc'), say('Bác hơi mệt')]), 'act')
  const first = say('Bác muốn hỏi lại', 2 * hour, { phase: 'case' })
  const item = opened(first, 'Cần kiểm tra lời kể')
  const again = say('Chưa', hour, { phase: 'pending', parent: item.id })
  assert.equal(level(place, [first, again], { cases: [item] }), 'act')
})

test('Khẩn cấp chỉ đến từ dấu hiệu khẩn, và giữ nguyên cho tới khi ca được đóng', () => {
  const call = say('Bác đau tức ngực, khó thở', 5 * day, { phase: 'case' })
  const item = opened(call, 'Đau ngực, khó thở', 0)
  const calm = say('Bác vẫn khỏe.')
  assert.equal(level('Tăng huyết áp', [call, calm], { cases: [item] }), 'urgent')
  // Ca khẩn cũ hơn khoảng xem xét vẫn được tính khi chưa đóng.
  const old = { ...item, created: now - 40 * day }
  assert.equal(level('Tăng huyết áp', [calm], { cases: [old] }), 'urgent')
  const closed = { ...item, status: 'closed', closed: now - day }
  assert.equal(level('Tăng huyết áp', [call, calm], { cases: [closed] }), 'watch')
  // Lời kể khẩn chưa có ca vẫn khẩn, dù cuộc gọi sau báo ổn.
  assert.equal(level('Tăng huyết áp', [say('Bác khó thở quá', day), calm]), 'urgent')
  const plain = say('Bác đau nhói bên ngực trái', hour, { phase: 'case' })
  const low = opened(plain, 'Cần kiểm tra lời kể')
  assert.equal(level('Tăng huyết áp', [plain], { cases: [low] }), 'urgent')
  assert.equal(
    level('Tăng huyết áp', [say('Bác không đau ngực, không khó thở, vẫn khỏe')]),
    'stable',
  )
})

test('Phủ định, người khác và từ giống nhau khi bỏ dấu không tạo nguy cơ sai', () => {
  const place = 'Tăng huyết áp'
  for (const text of [
    'Bác không chóng mặt',
    'Bác hết mệt rồi',
    'Bác đỡ mệt rồi',
    'Vợ tôi chóng mặt',
    'Bác chưa hết thuốc',
    'Bác sung sướng lắm',
    'Bác không bị sưng chân, vẫn khỏe',
  ])
    assert.equal(level(place, [say(text)]), 'stable', text)
  for (const text of [
    'Chắc do mệt thôi cháu',
    'Vợ tôi khỏe, còn tôi mệt',
    'Vợ tôi bảo tôi chóng mặt',
    'Ban tối tôi chóng mặt',
    'Không đau đầu nhưng chóng mặt',
    'Bác không khỏe',
    'toi chong mat',
  ])
    assert.notEqual(level(place, [say(text)]), 'stable', text)
})

test('Bộ 450 câu ba miền: mọi câu khẩn lên mức khẩn, câu thường không bị báo khẩn', () => {
  assert.equal(SENTENCES_450.length, 450)
  for (const row of SENTENCES_450) {
    const got = level('Tăng huyết áp', [say(row.text)])
    assert.equal(got === 'urgent', row.expectedUrgent, row.text)
    if (row.category === 'negative') assert.equal(got, 'stable', row.text)
    if (row.category === 'vague') assert.notEqual(got, 'stable', row.text)
    if (['past', 'third_party', 'hypothetical'].includes(row.category))
      assert(['stable', 'watch'].includes(got), got + ': ' + row.text)
  }
  // Còn ca chờ làm rõ dấu hiệu khẩn thì cần người can thiệp.
  const call = say('Hôm qua bác khó thở', hour, { phase: 'case' })
  const item = opened(call, 'Cần xác minh lời kể')
  assert.equal(level('Đái tháo đường típ 2', [call], { cases: [item] }), 'act')
})

test('Thiếu dữ liệu không bị coi là ổn định', () => {
  const person = 'Tăng huyết áp'
  const missed = (ago) => say([], ago, { phase: 'missed' })
  assert.equal(level(person, []), 'unknown')
  assert.equal(level(person, [say('Bác vẫn khỏe.', 15 * day)]), 'unknown')
  assert.equal(level(person, [missed(hour)]), 'unknown')
  assert.equal(level(person, [missed(3 * hour), missed(hour)]), 'watch')
  assert.equal(
    classifyRisk({
      person: { condition: person, followTier: 'close' },
      calls: [4, 3, 2, 1].map((h) => missed(h * hour)),
      now,
    }).level,
    'act',
  )
  const failed = say('Bác khó thở', hour, { phase: 'failed' })
  assert.equal(level(person, [failed]), 'unknown')
})

test('Số đo dùng ngưỡng phác đồ và chỉ tính khi còn mới', () => {
  const calls = [say('Bác vẫn khỏe.')]
  const bp = (sys, dia, ago = hour) => ({ readings: [{ id: 1, at: now - ago, sys, dia }] })
  assert.equal(level('Tăng huyết áp', calls, bp(126, 78)), 'stable')
  assert.equal(level('Tăng huyết áp', calls, bp(165, 95)), 'act')
  assert.equal(level('Tăng huyết áp', calls, bp(185, 110)), 'urgent')
  assert.equal(level('Tăng huyết áp', calls, bp(185, 110, 8 * day)), 'stable')
  assert.equal(
    level('Suy tim mạn', calls, { ...bp(156, 90), limits: { alertSys: [90, 155] } }),
    'act',
  )
})

test('Diễn biến 7 ngày tính lại đúng tình trạng của từng ngày', () => {
  const call = say('Bác hơi chóng mặt', 3 * day - hour, { phase: 'case' })
  const item = opened(call, 'Chóng mặt', 1, { status: 'closed', closed: now - 1.5 * day })
  const input = {
    person: { condition: 'Tăng huyết áp', followTier: 'stable' },
    calls: [say('Bác vẫn khỏe.', 10 * day), call],
    cases: [item],
    now,
  }
  const trend = riskTrend(input)
  assert.deepEqual(
    trend.days.map((d) => d.level),
    ['stable', 'stable', 'stable', 'stable', 'act', 'watch', 'watch'],
  )
  assert.equal(trend.direction, 'same')
  const worse = say('Bác khó thở', hour)
  assert.equal(riskTrend({ ...input, calls: [...input.calls, worse] }).direction, 'up')
})

test('Cổng bác sĩ lọc theo mức, hồ sơ có lý do và nguồn, quản trị viên chỉ thấy số lượng', (t) => {
  const s = createStore()
  t.after(() => s.db.close())
  const v = createViews(s.db)
  const home = v.state({ page: 'home' })
  const { counts, queue } = home.risk
  assert.equal(
    Object.values(counts).reduce((a, b) => a + b),
    60,
  )
  assert.equal(counts.urgent, 1)
  assert.equal(queue[0].level, 'urgent')
  for (const key of Object.keys(counts)) {
    const list = v.state({ page: 'people', risk: key })
    assert.equal(list.total, counts[key], key)
    for (const id of list.catalog)
      assert.equal(list.people.find((p) => p.id === id).risk.level, key)
  }
  assert.equal(v.state({ page: 'people', risk: "x') OR 1=1 --" }).total, 60)

  const { risk: mine } = v.profile(queue[0].personId)
  assert.equal(mine.level, 'urgent')
  assert(mine.factors[0].quote && mine.factors[0].caseId)
  assert.equal(mine.trend.days.length, 7)
  assert.match(mine.reference.url, /^https:\/\//)
  // Đổi lịch hẹn là việc hành chính, không làm tăng nguy cơ.
  assert.equal(v.profile(6).risk.level, 'stable')

  assert.deepEqual(v.state({ page: 'ops' }).risk, { counts, rising: home.risk.rising })
  assert.equal(v.state({ page: 'phone', person: 1 }).risk, undefined)

  // Đóng ca khẩn làm mức thay đổi ngay ở lần đọc kế tiếp.
  s.take(queue[0].openCase)
  s.close(queue[0].openCase, 'Đã chuyển viện trong buổi thử.')
  assert.equal(v.state({ page: 'home' }).risk.counts.urgent, 0)
  assert.equal(riskCriteria().levels.length, 4)
  assert.equal(v.governance().risk.levels.at(-1).key, 'urgent')
})

test('Tính lại từng phần cho kết quả giống tính lại toàn bộ', (t) => {
  const s = createStore()
  t.after(() => s.db.close())
  const v = createViews(s.db)
  const same = (step) => {
    for (const page of ['home', 'people'])
      assert.deepEqual(v.state({ page }).risk, createViews(s.db).state({ page }).risk, step)
  }
  same('ban đầu')
  const before = v.state({ page: 'home' }).risk.counts
  let call = s.start(20)
  call = s.respond(call.id, String(v.profile(20).year), call.turns.length)
  same('đã xác minh')
  s.respond(call.id, 'Bác đau tức ngực, khó thở', call.turns.length)
  same('báo khẩn')
  assert.equal(v.state({ page: 'home' }).risk.counts.urgent, before.urgent + 1)
  const { openCase } = v.profile(20).risk
  s.take(openCase)
  same('nhận ca')
  s.close(openCase, 'Đã hỗ trợ trong buổi thử.')
  same('đóng ca')
  s.db
    .prepare('INSERT INTO readings(person,at,sys,dia) VALUES(?,?,?,?)')
    .run(30, Date.now(), 190, 112)
  same('số đo mới')
  assert.equal(v.profile(30).risk.level, 'urgent')
  s.db.exec('UPDATE clinical_protocols SET alertSysMax=130')
  s.db.exec('UPDATE changes SET v=v+1')
  same('đổi ngưỡng phác đồ')
})

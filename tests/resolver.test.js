import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve, PRIORITY } from '../src/agents/resolver.js'
import { alarmOf, inputOf } from '../src/observability/agents.js'
import { readBoard, sizeOf } from '../src/clinical/board.js'
import { createStore } from '../src/store.js'

const ask = { phase: 'ask', reply: 'Hỏi tiếp' }
const urgentCase = { phase: 'case', priority: 0, issue: 'Đau ngực', reply: '115' }
const why = (v) => v.conflicts.map((c) => c.why).join(' | ')

test('Mức an toàn cao hơn luôn thắng, dù các Agent khác cho là ổn', () => {
  const calm = { intent: 'stable', source: 'vnpt_smartbot' }
  const kept = resolve({ seen: { risk: 'urgent' }, decision: calm, next: urgentCase })
  assert.deepEqual([kept.rule, kept.agent, kept.action], ['danger', 'safety', 'emergency'])
  assert.match(why(kept), /giữ mức khẩn/)
  assert.equal(kept.force, undefined)
  // Nhánh hội thoại bỏ lỡ dấu hiệu khẩn thì A0 buộc báo khẩn.
  for (const missed of [
    { seen: { risk: 'urgent' }, decision: calm, next: ask },
    {
      seen: { risk: 'none' },
      signal: 'urgent',
      decision: calm,
      next: { phase: 'done', reply: '' },
    },
  ]) {
    const v = resolve(missed)
    assert.equal(v.action, 'emergency')
    assert.deepEqual([v.force.phase, v.force.priority], ['case', 0])
    assert.match(v.force.reply, /115/)
  }
})
test('A0 không tự hạ mức: kết quả khẩn của bộ luật giữ nguyên trong mọi tổ hợp', () => {
  for (const risk of ['urgent', 'unclear', 'none', undefined])
    for (const signal of ['urgent', 'unclear', null])
      for (const intent of ['stable', 'deny', 'emergency', 'check_emergency', 'human', undefined])
        for (const next of [ask, urgentCase, { phase: 'case', priority: 1 }, { phase: 'done' }]) {
          const v = resolve({ seen: { risk }, signal, decision: intent && { intent }, next })
          const level = next === urgentCase || risk === 'urgent' || signal === 'urgent'
          assert.equal(
            v.action === 'emergency',
            level,
            JSON.stringify({ risk, signal, intent, next }),
          )
          assert.equal(Boolean(v.force), level && next !== urgentCase)
          assert.ok(PRIORITY.some((p) => p.rule === v.rule))
        }
})
test('SmartBot nghi khẩn mà lời nói không có căn cứ thì mở ca rồi hỏi lại, không tự báo khẩn', () => {
  const v = resolve({
    seen: { risk: 'none' },
    decision: { intent: 'emergency' },
    next: { phase: 'clarify', report: { priority: 1 } },
  })
  assert.deepEqual([v.rule, v.action], ['suspect', 'review'])
  assert.match(why(v), /mở ca trước rồi hỏi lại/)
})
test('Lượt thật: vết nêu ai báo động, quy tắc, bằng chứng và không lộ lời nói', () => {
  const store = createStore()
  const open = (person, year) => {
    const c = store.start(person)
    return store.respond(c.id, String(year), c.turns.length)
  }
  const yearOf = (id) => store.db.prepare('SELECT year FROM people WHERE id=?').get(id).year
  let c = open(9, yearOf(9))
  store.trace.take()
  c = store.respond(c.id, 'Tự nhiên đau ngực quá', c.turns.length)
  const steps = store.trace.take()
  const v = steps.find((s) => s.key === 'orchestrator')
  assert.deepEqual([v.rule, v.by, v.status], ['danger', 'safety', 'alert'])
  assert.ok(v.basis.includes('Triệu chứng đang xảy ra'))
  assert.ok(steps.some((s) => s.key === 'emergency') && !steps.some((s) => s.key === 'followup'))
  assert.doesNotMatch(JSON.stringify(steps), /đau ngực/i)

  // Chuyện đã qua: mở ca ưu tiên, hỏi lại, rồi ghi vào mục chưa xác nhận.
  c = open(10, yearOf(10))
  store.trace.take()
  c = store.respond(c.id, 'Tháng trước bác bị đau ngực một lần', c.turns.length)
  const calm = store.trace.take().find((s) => s.key === 'orchestrator')
  assert.notEqual(calm.status, 'alert')
  const query = {
    one: (sql, ...args) => store.db.prepare(sql).get(...args),
    all: (sql, ...args) => store.db.prepare(sql).all(...args),
  }
  const board = readBoard(query, store.profile(10))
  assert.ok(
    board.unconfirmed.some((x) => x.text === 'Chuyện đã qua'),
    JSON.stringify(board.unconfirmed),
  )
  assert.equal(board.current.length, 0, 'Chuyện cũ không được tính là triệu chứng hiện tại')
  assert.deepEqual(Object.keys(board), ['patient', 'conditions', 'medicines', 'current', 'history', 'risk', 'asked', 'unconfirmed', 'pending']) // prettier-ignore
  const urgent = readBoard(query, store.profile(9))
  assert.equal(sizeOf(urgent).urgent, true)
  assert.ok(urgent.medicines[0].text && urgent.conditions.length)
})
test('Đầu vào trong vết chỉ có số đếm, cảnh báo ghi đúng Agent phát hiện đầu tiên', () => {
  const told = inputOf('Nhà tôi ở số 12 đường Lê Lợi, gọi 0912345678 nhé', { name: 'Lê Văn A' })
  assert.match(told[0], /^Lời đáp \d+ chữ$/)
  assert.match(told[1], /^đã che [12] thông tin cá nhân$/)
  assert.doesNotMatch(told.join(' '), /Lê|0912/)
  assert.equal(
    alarmOf([
      { key: 'orchestrator', status: 'alert', from: 1 },
      { key: 'risk', status: 'alert', from: 5 },
      { key: 'safety', status: 'alert', from: 0.2 },
    ]),
    'safety',
  )
  assert.equal(alarmOf([{ key: 'safety', status: 'done', from: 0 }]), null)
})

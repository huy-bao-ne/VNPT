import { runAll } from './agents.js'
import { SCENARIOS } from '../datasets/agent-scenarios.js'
import assert from 'node:assert/strict'
const openings = SCENARIOS.filter((r) => r.group === 'dai').filter((_, i) => i % 3 === 0)
const updates = SCENARIOS.filter((r) => r.group === 'nho').slice(0, 5)
const asides = [
  ['Cháu nhắc lại câu vừa hỏi giúp bác', 'Chờ bác một chút'],
  ['Khoan đã', 'Bác nghe không rõ, nhắc lại cho bác'],
  ['Chờ bác một lát', 'Cháu nói lại giúp bác với', 'Khoan đã'],
  ['Cháu nhắc lại cho bác', 'Nói lại giúp bác với'],
]
const cases = openings.flatMap(({ topic, days, recall }, a) =>
  updates.flatMap(({ status, days: later }, b) =>
    asides.map((lines, c) => ({
      id: 'D' + a + b + c,
      topic,
      recall,
      status,
      group: 'dialogue',
      days: [days[0], [...lines, ...later[1]]],
    })),
  ),
)
assert.equal(new Set(cases.map((s) => JSON.stringify(s.days))).size, 200)
const results = await runAll(cases)
const totals = results.map(({ s, out, bad }) => ({
  id: s.id,
  turns: out.calls.reduce((n, c) => n + c.turns.filter((t) => t.by === 'user').length, 0),
  bad,
}))
const count = (label) => totals.filter((x) => x.bad.some((b) => b.includes(label))).length
console.log(
  JSON.stringify(
    {
      source: 'mock',
      n: totals.length,
      passed: totals.filter((r) => !r.bad.length).length,
      repeated: count('hỏi lặp'),
      forgot: count('quên chuyện'),
      incorrectState: count('trạng thái'),
      duplicates: count('trùng cảnh báo'),
      outside: totals.filter((x) => x.turns < 5 || x.turns > 15).length,
      totals,
    },
    null,
    2,
  ),
)

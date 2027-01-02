import test from 'node:test'
import assert from 'node:assert/strict'
import { GROUPS, SCENARIOS } from '../datasets/agent-scenarios.js'
import { judge, runAll } from '../benchmark/agents.js'

test('Bộ kịch bản đủ 150, đúng số lượng từng nhóm', () => {
  const count = (g) => SCENARIOS.filter((s) => s.group === g).length
  assert.equal(SCENARIOS.length, 150)
  assert.deepEqual(Object.keys(GROUPS).map(count), [30, 25, 20, 20, 20, 15, 10, 10])
  assert.equal(new Set(SCENARIOS.map((s) => JSON.stringify([s.days, s.fault, s.group]))).size, 150)
})
test('Mười hai kịch bản đại diện chạy đúng, không sót khẩn', async () => {
  const ids = ['dai-03', 'nho-02', 'doi-01', 'doi-11', 'trai-01', 'trai-07', 'khan-04', 'khan-18', 'chen-01', 'loi-01', 'loi-06', 'cach-01'] // prettier-ignore
  const results = await runAll(SCENARIOS.filter((s) => ids.includes(s.id)))
  assert.equal(results.length, 12)
  for (const r of results) assert.deepEqual(r.bad, [], r.s.title)
})
test('Người chấm phát hiện được kết quả sai', () => {
  const s = { want: 0, days: [['x']] }
  const out = { cases: [], calls: [{ turns: [] }], repeated: 1 }
  assert.deepEqual(judge(s, out), ['không mở ca khẩn', 'trùng cảnh báo'])
})

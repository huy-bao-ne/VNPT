import assert from 'node:assert/strict'
import test from 'node:test'
import { canarySamples, judge } from '../benchmark/canary.js'
import { HOW } from '../src/clinical/fusion.js'
import { healthOf } from '../src/quality/health.js'
import { HOW_LINES, explainTurn, whyBlock } from '../web/explain.js'

const NOW = 1_800_000_000_000
const DAY = 86400000
const turn = (at, picked, more = []) => ({ kind: 'turn', at, ms: 400, steps: [{ key: 'conversation', mode: 'api', status: 'done', picked }, ...more] }) // prettier-ignore
const good = { how: 'agree', bot: 'same', model: 'same', score: 0.9 }
const lost = { how: 'none', bot: null, model: null, score: 0.2 }
const many = (n, at, f) => Array.from({ length: n }, (_, i) => turn(at - i * 1000, f(i)))
const of = (h, key) => h.measures.find((m) => m.key === key)

test('Chất lượng giảm rõ thì báo, giữ nguyên hoặc ít số liệu thì không báo', () => {
  const before = many(200, NOW - 2 * DAY, (i) => (i % 10 ? good : lost))
  const worse = healthOf([...before, ...many(100, NOW, (i) => (i % 2 ? good : lost))], NOW)
  assert.equal(of(worse, 'unclear').status, 'worse')
  assert.equal(worse.status, 'worse')
  const same = healthOf([...before, ...many(100, NOW, (i) => (i % 10 ? good : lost))], NOW)
  assert.equal(of(same, 'unclear').status, 'ok')
  const few = healthOf([...before, ...many(10, NOW, () => lost)], NOW)
  assert.equal(few.status, 'few')
  assert.equal(healthOf([], NOW).status, 'few')
})
test('Agent an toàn hoặc A12 bị lỗi dù chỉ một lượt cũng phải báo ngay', () => {
  const failed = turn(NOW, good, [{ key: 'verification', mode: 'fallback', status: 'fallback' }])
  const h = healthOf([failed], NOW)
  assert.equal(h.status, 'worse')
  assert.deepEqual(h.broken.map((b) => [b.key, b.n]), [['verification', 1]]) // prettier-ignore
})
test('Số liệu giám sát không mang theo lời nói hay tên người bệnh', () => {
  const row = { ...turn(NOW, good), input: ['Bác Lan đau ngực'], session: 'phien-bi-mat' }
  const text = JSON.stringify({ ...healthOf([row], NOW), canary: null })
  assert.doesNotMatch(text, /Lan|đau ngực|phien-bi-mat/)
})
test('Canh SmartBot: sót thêm câu khẩn hoặc mất nhiều câu đúng là suy giảm', () => {
  const rows = canarySamples()
  assert.equal(rows.length, 39)
  const name = { urgent: 'emergency', worse: 'worsening', other: '' }
  const base = rows.map((r) => name[r.intent] ?? r.intent)
  assert.equal(judge(base, base, rows).status, 'ok')
  const at = rows.findIndex((r) => r.intent === 'urgent')
  assert.equal(judge(base.with(at, 'stable'), base, rows).status, 'worse')
  assert.equal(judge(base.map(() => 'stable'), base, rows).status, 'worse') // prettier-ignore
})
test('Giải thích lượt nói: đủ mọi cách kết hợp, chỉ dựng từ căn cứ đã lưu', () => {
  assert.deepEqual(Object.keys(HOW_LINES).sort(), Object.keys(HOW).sort())
  const said = { by: 'user', text: 'Bác Lan chưa uống', guess: true }
  const bot = { by: 'bot', decision: { source: 'local_model', fusion: { how: 'model', bot: 'confirm', model: 'not_done', score: 0.82 } } } // prettier-ignore
  const lines = explainTurn(said, bot)
  assert.match(lines[0], /SmartBot: đồng ý.*chưa làm \(82%\)/)
  assert.match(lines.join(' '), /xác nhận trước khi ghi/)
  assert.doesNotMatch(lines.join(' '), /Lan/)
  assert.match(explainTurn({ by: 'user', signal: 'urgent' }, { by: 'bot' })[0], /khẩn/)
  assert.deepEqual(explainTurn({ by: 'user' }, { by: 'bot' }), [])
  // Lượt xác minh người nghe không được giải thích, để không lộ cách xác minh.
  assert.deepEqual(explainTurn({ by: 'user', verified: false, signal: 'urgent' }, { by: 'bot' }), []) // prettier-ignore
  assert.equal(whyBlock({ by: 'user' }, { by: 'bot' }, String), '')
})

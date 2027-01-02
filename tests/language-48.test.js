import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { firstTurn } from '../benchmark/compare.js'
import { holdout600 } from '../benchmark/holdout-600.js'
import { readResult } from '../benchmark/lib.js'
import { final1000 } from '../datasets/final-1000.js'
import { build, onBot } from '../datasets/g48/build.js'
import { rag200 } from '../datasets/rag-200.js'
import { clean } from '../ml/text.js'
import { screen } from '../src/dialogue.js'

const train = readFileSync(new URL('../datasets/g48/train.jsonl', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))

// Bốn câu khẩn SmartBot từng bỏ sót. Đã mở ra xem nên từ nay là kiểm thử hồi quy, không tính là độc lập.
const OPENED = ['H028', 'H030', 'H046', 'H047']
test('Bốn câu khẩn từng sót: luật báo khẩn ngay, bác sĩ luôn nhận được ca', async () => {
  const rows = holdout600().filter((r) => OPENED.includes(r.id))
  assert.equal(rows.length, 4)
  for (const r of rows) assert.equal(screen(r.answer), 'urgent', r.id)
  const { urgent } = await firstTurn(rows, readResult('smartbot-600'))
  assert.equal(urgent.now, 4)
})
test('Câu huấn luyện giai đoạn 48: không trùng bộ kiểm thử, không trái nhãn, không dạy báo khẩn nhầm', () => {
  const tests = new Set(
    [
      ...holdout600().map((r) => r.answer),
      ...final1000().flatMap((r) => [...(r.lines || [r.text]), r.then || '']),
      ...rag200().map((r) => r.text),
    ].map(clean),
  )
  assert.equal(train.filter((r) => tests.has(clean(r.text))).length, 0)
  const have = new Map(onBot().map((r) => [clean(r.text), r.intent]))
  assert.equal(train.filter((r) => have.has(clean(r.text))).length, 0)
  for (const r of train)
    if (!['emergency', 'unresponsive'].includes(r.intent))
      assert.notEqual(screen(r.text), 'urgent', r.text)
  assert.deepEqual(build().rows, train)
})

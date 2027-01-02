import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { QUOTA, buildMixed, cores, leak } from '../datasets/g30/remix.js'
import { screen } from '../src/dialogue.js'
import { clean } from '../ml/text.js'

const lines = (name) =>
  readFileSync(new URL('../datasets/g30/' + name, import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))
const { rows } = buildMixed()
const own = new Set(Object.values(cores()).flat().flatMap((t) => [t, ...t.split(/[,.…]+/)]).map(clean)) // prettier-ignore

test('3.000 câu trộn lại: đủ chỉ tiêu, tạo lại y hệt, không trùng nhau, không trùng SmartBot', () => {
  assert.equal(rows.length, 3000)
  const count = Object.groupBy(rows, (r) => r.intent)
  for (const [k, n] of Object.entries(QUOTA)) assert.equal(count[k].length, n, k)
  assert.deepEqual(rows, lines('train-mixed.jsonl'))
  const bot = JSON.parse(readFileSync(new URL('../datasets/smartbot-console-30.json', import.meta.url), 'utf8')) // prettier-ignore
  const keys = new Set(rows.map((r) => clean(r.text)))
  assert.equal(keys.size, 3000)
  assert(!Object.values(bot).flat().some((t) => keys.has(clean(t)))) // prettier-ignore
})
test('Câu đệm không còn lộ ý định, không thêm ý định mới hay ý định thuốc', () => {
  assert(leak(lines('train.jsonl'), own) > 0.9)
  assert(leak(rows, own) < 0.02)
  assert(!Object.keys(QUOTA).some((k) => k.startsWith('medic')))
})
test('Câu không khẩn trong bộ trộn lại không bị bộ luật báo khẩn', () => {
  const wrong = rows.filter((r) => r.intent !== 'emergency' && screen(r.text) === 'urgent')
  assert.equal(wrong.length, 0)
})

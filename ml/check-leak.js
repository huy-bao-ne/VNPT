// Điểm trên bộ kiểm tra có bị cao giả vì câu huấn luyện giống câu kiểm tra không: node ml/check-leak.js
// Loại dần các câu huấn luyện theo độ giống rồi huấn luyện lại mô hình cơ sở. Chỉ in điểm tổng.
import { readFileSync } from 'node:fs'
import { predict, train } from './baseline.js'
import { INTENTS, tests } from './build-dataset.js'
import { evalSets } from './eval-sets.js'
import { measure } from './metrics.js'
import { similarTo } from './text.js'

const data = JSON.parse(
  readFileSync(new URL('./corpus/intent-train.json', import.meta.url), 'utf8'),
)
const held = Object.values(tests()).flatMap((list) => list.map((r) => r.answer || r.text))
const near = similarTo(held)
const learn = data
  .filter((r) => r.split === 'train')
  .map((r) => ({ ...r, near: near(r.answer).score }))
const sets = Object.groupBy(
  evalSets().filter((r) => r.set !== 'dev' && r.answer),
  (r) => r.set,
)
const table = {}
const run = (name, rows) => {
  const model = train(rows, INTENTS, { epochs: 20, decay: 0 })
  const row = { 'Câu huấn luyện': rows.length }
  for (const [set, list] of Object.entries(sets)) {
    const got = list.map((r) => {
      const p = predict(r, model)
      return { ...r, got: INTENTS[p.indexOf(Math.max(...p))] }
    })
    row[set] = (measure(got, INTENTS).accuracy * 100).toFixed(1)
  }
  table[name] = row
}
for (const limit of [0.6, 0.5, 0.4])
  run(
    'giống dưới ' + limit,
    learn.filter((r) => r.near < limit),
  )
run(
  'không dùng mẫu câu',
  learn.filter((r) => !['template', 'by-question'].includes(r.source)),
)
console.table(table)

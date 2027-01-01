// Các bộ câu dùng để chấm khả năng nghe hiểu. Bộ độc lập không được dùng để sửa luật.
import { readFileSync } from 'node:fs'

const load = (name) => JSON.parse(readFileSync(new URL('./' + name, import.meta.url), 'utf8'))
export const SETS = {
  test: {
    name: 'Bộ kiểm tra độc lập',
    independent: true,
    rows: load('voice-test-300.json'),
  },
  field: { name: 'Bộ thực địa', independent: true, rows: load('field-300.json') },
  fresh: {
    name: 'Bộ câu mới giai đoạn 16.3',
    independent: true,
    rows: load('fresh-192.json'),
  },
  improve: { name: 'Bộ cải thiện', independent: false, rows: load('improve-500.json') },
  old: { name: 'Bộ 300 câu cũ', independent: false, rows: load('voice-300.json') },
}
const index = new Map(
  Object.entries(SETS).flatMap(([set, { rows }]) => rows.map((r) => [r.id, { ...r, set }])),
)
export const caseById = (id) => index.get(id)

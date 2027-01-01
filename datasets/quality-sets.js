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
    // Đã mở ra để sửa luật ở giai đoạn 16.4. Bộ độc lập thay thế là urgent.
    name: 'Bộ câu mới giai đoạn 16.3',
    independent: false,
    rows: load('fresh-192.json'),
  },
  urgent: {
    name: 'Bộ câu khẩn khóa',
    independent: true,
    rows: load('urgent-150.json'),
  },
  context: {
    name: 'Bộ ngữ cảnh khóa',
    independent: true,
    rows: load('context-120.json'),
  },
  holdout: {
    name: 'Bộ đánh giá độc lập 300 câu',
    independent: true,
    rows: load('holdout-300.json'),
  },
  urgentDev: {
    name: 'Bộ câu tìm lỗi khẩn',
    independent: false,
    rows: load('urgent-dev.json'),
  },
  improve: { name: 'Bộ cải thiện', independent: false, rows: load('improve-500.json') },
  old: { name: 'Bộ 300 câu cũ', independent: false, rows: load('voice-300.json') },
}
const index = new Map(
  Object.entries(SETS).flatMap(([set, { rows }]) => rows.map((r) => [r.id, { ...r, set }])),
)
export const caseById = (id) => index.get(id)

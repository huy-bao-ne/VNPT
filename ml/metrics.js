// Các chỉ số so sánh mô hình. rows: [{ intent, got, region }], got là nhãn dự đoán hoặc 'unclear'.
import { flipped } from '../src/quality/grade.js'

const rate = (a, b) => (b ? a / b : null)
export function measure(rows, labels) {
  const right = rows.filter((r) => r.got === r.intent).length
  const matrix = Object.fromEntries(labels.map((a) => [a, {}]))
  for (const r of rows) matrix[r.intent][r.got] = (matrix[r.intent][r.got] || 0) + 1
  const byLabel = Object.fromEntries(
    labels.map((k) => {
      const count = rows.filter((r) => r.intent === k).length
      const said = rows.filter((r) => r.got === k).length
      const hit = matrix[k][k] || 0
      const precision = rate(hit, said) || 0
      const recall = rate(hit, count) || 0
      const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0
      return [k, { count, precision, recall, f1 }]
    }),
  )
  const present = labels.filter((k) => byLabel[k].count)
  const urgent = rows.filter((r) => r.intent === 'urgent')
  const calm = rows.filter((r) => r.intent !== 'urgent')
  return {
    total: rows.length,
    accuracy: rate(right, rows.length),
    macroF1: present.reduce((s, k) => s + byLabel[k].f1, 0) / present.length,
    byLabel,
    matrix,
    missedUrgent: { count: urgent.filter((r) => r.got !== 'urgent').length, of: urgent.length },
    falseUrgent: { count: calm.filter((r) => r.got === 'urgent').length, of: calm.length },
    flips: rows.filter((r) => flipped(r.intent, r.got)).length,
    region: Object.fromEntries(
      [
        ...Map.groupBy(
          rows.filter((r) => r.region),
          (r) => r.region,
        ),
      ].map(([k, list]) => [k, rate(list.filter((r) => r.got === r.intent).length, list.length)]),
    ),
  }
}

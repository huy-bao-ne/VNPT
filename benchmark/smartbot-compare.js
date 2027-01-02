// So VNPT SmartBot trước và sau khi huấn luyện lại, trên các kết quả VNPT thật đã lưu. Không gọi dịch vụ.
//   node benchmark/smartbot-compare.js [--before=before42]   →  results/smartbot-compare.json, smartbot-compare.csv
// Chỉ in tổng số, không in câu nào.
import { writeFileSync } from 'node:fs'
import { measure } from '../ml/metrics.js'
import { holdout600 } from './holdout-600.js'
import { INTENTS, holdoutSamples, readResult, samples, writeResult } from './lib.js'
import { newSamples } from './smartbot-new.js'

const tag = process.argv.find((a) => a.startsWith('--before='))?.slice(9) || 'before42'
const SETS = [
  ['600 câu khó', 'smartbot-600', holdout600(), 0.8],
  ['300 câu độc lập', 'smartbot', holdoutSamples().filter((r) => r.set === 'holdout'), 0.85],
  ['218 câu giọng máy', 'smartbot', holdoutSamples().filter((r) => r.set === 'holdout_stt'), 0.82],
  ['299 câu thực địa giọng máy', 'smartbot', samples().filter((r) => r.set === 'field_stt' && r.answer), 0.85], // prettier-ignore
  ['218 câu văn bản GĐ42', 'smartbot-218', newSamples(218), 0.9],
  ['220 câu văn bản GĐ36', 'smartbot-new', newSamples(220), null],
]
const mean = (m, k) => {
  const list = INTENTS.filter((i) => m.byLabel[i].count).map((i) => m.byLabel[i][k])
  return list.reduce((a, b) => a + b, 0) / list.length
}
const key = (r) => r.set + '/' + r.id
function one(file, rows) {
  const saved = readResult(file)
  if (!saved) return null
  const got = new Map(saved.rows.map((r) => [key(r), r]))
  const list = rows.map((r) => ({ ...r, hit: got.get(key(r)) }))
  const missing = list.filter((r) => !r.hit || r.hit.status === 'error').length
  if (missing) return { missing }
  const m = measure(list.map((r) => ({ ...r, got: r.hit.got })), INTENTS) // prettier-ignore
  const ms = list.map((r) => r.hit.ms).filter((x) => x !== null).sort((a, b) => a - b) // prettier-ignore
  const q = (p) => Math.round(ms[Math.floor(p * (ms.length - 1))])
  return {
    n: list.length,
    accuracy: m.accuracy,
    precision: mean(m, 'precision'),
    recall: mean(m, 'recall'),
    macroF1: m.macroF1,
    noLabel: { count: list.filter((r) => r.hit.status === 'none').length, of: list.length },
    missedUrgent: m.missedUrgent,
    falseUrgent: m.falseUrgent,
    flips: m.flips,
    ms: { p50: q(0.5), p95: q(0.95), p99: q(0.99) },
    byLabel: m.byLabel,
    matrix: m.matrix,
    right: new Set(list.filter((r) => r.hit.got === r.intent).map(key)),
  }
}
const pct = (x) => (100 * x).toFixed(1).replace('.', ',')
const of = (x) => `${x.count}/${x.of}`
const out = { at: new Date().toISOString().slice(0, 10), before: tag, sets: {} }
const lines = ['tap,ban,cau,accuracy,precision,recall,macro_f1,khong_nhan,sot_khan,nham_khan,lat_nghia,p50,p95,p99'] // prettier-ignore
for (const [name, file, rows, goal] of SETS) {
  const a = one(`${file}-${tag}`, rows)
  const b = one(file, rows)
  if (!a?.n || !b?.n) {
    console.log(name, '| chưa đủ kết quả', a?.missing ?? 'thiếu tệp', b?.missing ?? 'thiếu tệp')
    continue
  }
  const gained = [...b.right].filter((k) => !a.right.has(k)).length
  const lost = [...a.right].filter((k) => !b.right.has(k)).length
  for (const [which, m] of [
    ['trước', a],
    ['sau', b],
  ]) {
    // prettier-ignore
    console.log(name.padEnd(27), which.padEnd(5), `đúng ${pct(m.accuracy)} P ${pct(m.precision)} R ${pct(m.recall)} F1 ${pct(m.macroF1)} | không nhãn ${of(m.noLabel)} | sót khẩn ${of(m.missedUrgent)} | nhầm khẩn ${of(m.falseUrgent)} | lật nghĩa ${m.flips} | ${m.ms.p50}/${m.ms.p95}/${m.ms.p99} ms`)
    lines.push([name, which, m.n, m.accuracy, m.precision, m.recall, m.macroF1, of(m.noLabel), of(m.missedUrgent), of(m.falseUrgent), m.flips, m.ms.p50, m.ms.p95, m.ms.p99].map((x) => (typeof x === 'number' && !Number.isInteger(x) ? x.toFixed(4) : x)).join(',')) // prettier-ignore
    delete m.right
  }
  console.log(' '.repeat(27), `thêm đúng ${gained}, mất ${lost}${goal ? `, mục tiêu ${pct(goal)}: ${b.accuracy >= goal ? 'đạt' : 'chưa đạt'}` : ''}`) // prettier-ignore
  out.sets[name] = { goal, before: a, after: b, gained, lost }
}
writeResult('smartbot-compare', out)
writeFileSync(new URL('./results/smartbot-compare.csv', import.meta.url), lines.join('\n') + '\n')

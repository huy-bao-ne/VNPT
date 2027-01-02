// Đo A12 trên 300 câu nhiều thuốc của giai đoạn 41. Chỉ in tổng số, không in câu sai.
//   node benchmark/medication-multi.js [--save=before|after]
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { checkMedicine } from '../src/clinical/medicine-check.js'

export const GROUPS = {
  all_known: 'Hai hoặc ba thuốc, đều có trong đơn',
  unknown_second: 'Một thuốc rõ, một thuốc chưa rõ tên: phải hỏi',
  noise_second: 'Một thuốc rõ, một thuốc nghe sai: phải hỏi',
  extra_known: 'Có một thuốc không nằm trong đơn',
  strength_same: 'Hai hàm lượng đều đúng đơn',
  strength_differs: 'Một hàm lượng khác đơn',
  quantity: 'Số viên, số lần không phải hàm lượng',
  bare_strength: 'Hàm lượng nói số trần, khác đơn',
  not_taken: 'Một thuốc đã uống, một thuốc không uống',
  other_person: 'Thuốc của người bệnh và của người nhà',
}
const same = (a, b) => a?.toLowerCase() === b.toLowerCase()
// Một thuốc mong đợi có được tách ra đúng không. Bản cũ chỉ có `names`, không có `drugs`.
function found(want, drugs) {
  if (want.name === null) return drugs.some((d) => want.want.includes(d.state))
  const d = drugs.find((x) => same(x.name, want.name))
  return Boolean(d && want.want.includes(d.state) && (want.mg === undefined || d.mg === want.mg) && (want.taken !== false || d.taken === false) && (!want.other || d.other)) // prettier-ignore
}
export function scoreMulti(rows) {
  const by = Object.fromEntries(Object.keys(GROUPS).map((g) => [g, { n: 0, ok: 0 }]))
  const out = { n: rows.length, ok: 0, falseMatch: 0, falseDrug: 0, drugs: { n: 0, ok: 0 }, by }
  const ms = []
  for (const r of rows) {
    const from = performance.now()
    const check = checkMedicine(r.text, r.prescribed)
    ms.push(performance.now() - from)
    const ok = r.want.includes(check?.state ?? null)
    by[r.group].n++
    by[r.group].ok += ok
    out.ok += ok
    if (check?.state === 'MATCHED' && !r.want.includes('MATCHED')) out.falseMatch++
    const drugs = check?.drugs || check?.names || (check?.suggested ? [{ ...check, name: check.suggested.name }] : []) // prettier-ignore
    for (const w of r.drugs) {
      out.drugs.n++
      out.drugs.ok += found(w, drugs)
    }
    // Thuốc riêng lẻ bị đánh dấu khớp mà người bệnh không hề nói tới, hoặc không được phép khớp.
    out.falseDrug += drugs.filter((d) => d.state === 'MATCHED' && !r.drugs.some((w) => w.name && same(d.name, w.name) && w.want.includes('MATCHED'))).length // prettier-ignore
  }
  ms.sort((a, b) => a - b)
  return { ...out, p50: ms[ms.length >> 1], p95: ms[Math.floor(ms.length * 0.95)] }
}
if (import.meta.main) {
  const rows = JSON.parse(readFileSync(new URL('../datasets/medication-multi-300.json', import.meta.url), 'utf8')) // prettier-ignore
  checkMedicine('uống amlodipin', 'Amlodipin')
  const out = scoreMulti(rows)
  for (const [g, label] of Object.entries(GROUPS)) console.log(label.padEnd(48), `${out.by[g].ok}/${out.by[g].n}`) // prettier-ignore
  console.log(`Tổng ${out.ok}/${out.n} câu, tách đúng ${out.drugs.ok}/${out.drugs.n} thuốc, câu tự xác minh sai ${out.falseMatch}, thuốc tự xác minh sai ${out.falseDrug}, ${out.p50.toFixed(1)}/${out.p95.toFixed(1)} ms`) // prettier-ignore
  const save = process.argv.find((x) => x.startsWith('--save='))?.slice(7)
  if (save) {
    const file = new URL('./results/medication-multi.json', import.meta.url)
    const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
    all[save] = { at: new Date().toISOString().slice(0, 10), ...out }
    writeFileSync(file, JSON.stringify(all, null, 1) + '\n')
  }
}

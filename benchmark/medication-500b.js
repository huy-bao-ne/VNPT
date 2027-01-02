// Đo A12 trên 500 tình huống giai đoạn 35 và lời VNPT nghe lại lần hai. Chỉ in tổng số.
//   node benchmark/medication-500b.js [--save=before]
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { contextOf } from '../src/dialogue.js'
import { checkMedicine } from '../src/clinical/medicine-check.js'
import { normalizeSpeech } from '../src/clinical/speech-normalizer.js'
import { scoreHeard } from './medication.js'

const read = (f) => JSON.parse(readFileSync(new URL('../datasets/' + f, import.meta.url)))
export const GROUPS = {
  multi_ok: 'Đọc hai thuốc, đều có trong đơn',
  multi_extra: 'Đọc hai thuốc, một thuốc không có trong đơn',
  strength_same: 'Đúng thuốc, đúng hàm lượng',
  strength_differs: 'Đúng thuốc, khác hàm lượng',
  fixed_to_own: 'Tự sửa lời về thuốc trong đơn: phải hỏi lại',
  fixed_to_other: 'Tự sửa lời sang thuốc khác',
  other_person: 'Kể thuốc của người khác: không báo nhầm cho người bệnh',
  took_other: 'Người bệnh đã uống thuốc của người khác',
  split: 'Tên đúng đơn bị tách rời',
  noise: 'Lời nghe sai hẳn: hỏi lại',
  none: 'Không nói tên thuốc: im lặng',
  urgent: 'Khẩn có nhắc tên thuốc: báo khẩn trước',
}
export function scoreSituations(rows) {
  const ms = []
  const by = Object.fromEntries(Object.keys(GROUPS).map((g) => [g, { n: 0, ok: 0 }]))
  let falseMatch = 0
  for (const r of rows) {
    const from = performance.now()
    const urgent = contextOf(normalizeSpeech(r.text).text).risk === 'urgent'
    const state = urgent ? 'urgent' : (checkMedicine(r.text, r.prescribed)?.state ?? null)
    if (!urgent) ms.push(performance.now() - from)
    by[r.group].n++
    if (r.want.includes(state)) by[r.group].ok++
    if (state === 'MATCHED' && !r.want.includes('MATCHED')) falseMatch++
  }
  ms.sort((a, b) => a - b)
  const ok = Object.values(by).reduce((n, g) => n + g.ok, 0)
  return { n: rows.length, ok, falseMatch, p50: ms[ms.length >> 1], p95: ms[Math.floor(ms.length * 0.95)], by } // prettier-ignore
}
if (import.meta.main) {
  checkMedicine('uống amlodipin', 'Amlodipin')
  const out = scoreSituations(read('medication-500b.json'))
  for (const [g, label] of Object.entries(GROUPS)) console.log(label.padEnd(58), `${out.by[g].ok}/${out.by[g].n}`) // prettier-ignore
  console.log(`Tổng ${out.ok}/${out.n}, tự xác minh sai ${out.falseMatch}, ${out.p50.toFixed(1)}/${out.p95.toFixed(1)} ms`) // prettier-ignore
  const heard = scoreHeard(read('medication-heard-2.json').rows)
  console.log('VNPT nghe lần hai, đúng đơn:', JSON.stringify(heard.rightPrescription))
  console.log('VNPT nghe lần hai, khác đơn:', JSON.stringify(heard.otherPrescription))
  const save = process.argv.find((x) => x.startsWith('--save='))?.slice(7)
  if (save) {
    const file = new URL('./results/medication-500b.json', import.meta.url)
    const all = existsSync(file) ? JSON.parse(readFileSync(file)) : {}
    all[save] = { at: new Date().toISOString().slice(0, 10), ...out, heard }
    writeFileSync(file, JSON.stringify(all, null, 1) + '\n')
  }
}

// Đo A12 đối chiếu tên thuốc. Không gọi dịch vụ ngoài.
//   node benchmark/medication.js --dev [số câu sai in ra]   bộ chỉnh ngưỡng, được xem câu sai
//   node benchmark/medication.js                            bộ khóa và lời VNPT nghe thật, chỉ in tổng số
import { readFileSync, writeFileSync } from 'node:fs'
import { contextOf } from '../src/dialogue.js'
import { checkMedicine, prescribedOf } from '../src/clinical/medicine-check.js'
import { normalizeSpeech } from '../src/clinical/speech-normalizer.js'

const read = (f) => JSON.parse(readFileSync(new URL('../datasets/' + f, import.meta.url)))
const ALERT = ['HIGH_RISK_CONFLICT', 'MISMATCH']
export function score(rows) {
  const ms = []
  const seen = rows.map((r) => {
    const from = performance.now()
    // Câu khẩn đi đường A3 trước, A12 không được chạy. Cùng điều kiện với src/store.js.
    const urgent = contextOf(normalizeSpeech(r.text).text).risk === 'urgent'
    const out = urgent ? null : checkMedicine(r.text, r.prescribed)
    if (!urgent) ms.push(performance.now() - from)
    return { ...r, urgent, state: out?.state ?? null, out }
  })
  const of = (...g) => seen.filter((r) => g.includes(r.group))
  const count = (list, ok) => ({ n: list.length, ok: list.filter(ok).length })
  const wrongDrug = of('lasa', 'mismatch')
  const alerts = seen.filter((r) => ALERT.includes(r.state))
  ms.sort((a, b) => a - b)
  return {
    seen,
    kpi: {
      lasaAlert: count(of('lasa'), (r) => ALERT.includes(r.state)),
      lasaCaught: count(of('lasa'), (r) => r.state && r.state !== 'MATCHED'),
      mismatchAlert: count(of('mismatch'), (r) => ALERT.includes(r.state)),
      precision: count(alerts, (r) => ['lasa', 'mismatch'].includes(r.group)),
      falseMatch: seen.filter((r) => r.state === 'MATCHED' && r.group !== 'matched').length,
      matched: count(of('matched'), (r) => r.state === 'MATCHED'),
      askedAgain: count(of('ambiguous'), (r) => ['AMBIGUOUS', 'UNVERIFIED'].includes(r.state)),
      unknown: count(of('unknown'), (r) => ['AMBIGUOUS', 'UNVERIFIED'].includes(r.state)),
      quiet: count(of('none'), (r) => r.state === null),
      urgentFirst: count(of('urgent'), (r) => r.urgent && r.state === null),
      wrongDrug: wrongDrug.length,
      p50: ms[Math.floor(ms.length * 0.5)],
      p95: ms[Math.floor(ms.length * 0.95)],
    },
  }
}
// Lời VNPT Speech to Text nghe thật từ giọng máy. Mỗi lời thử với đúng đơn và với mười đơn khác.
export function scoreHeard(rows) {
  const same = (a, b) => prescribedOf(a)[0].same === prescribedOf(b)[0].same
  const tally = (list) =>
    list.reduce((n, state) => ({ ...n, [state || 'SILENT']: (n[state || 'SILENT'] || 0) + 1 }), {})
  const right = rows.map((r) => checkMedicine(r.heard, r.name)?.state)
  const other = []
  for (const med of [
    'Amlodipin',
    'Metformin',
    'Valsartan',
    'Perindopril',
    'Losartan',
    'Gliclazid',
    'Furosemid',
    'Bisoprolol',
    'Atorvastatin',
    'Spironolacton',
  ])
    // prettier-ignore
    for (const r of rows) if (!same(r.name, med)) other.push(checkMedicine(r.heard, med)?.state)
  return { names: rows.length, rightPrescription: tally(right), otherPrescription: tally(other) }
}
const pct = ({ ok, n }) => (n ? `${ok}/${n} (${((ok / n) * 100).toFixed(1).replace('.', ',')}%)` : '–') // prettier-ignore
const NAMES = {
  lasaAlert: 'LASA: báo kiểm tra ngay (mục tiêu 98%)',
  lasaCaught: 'LASA: báo kiểm tra hoặc hỏi lại',
  mismatchAlert: 'Thuốc khác hẳn: báo kiểm tra ngay',
  precision: 'Cảnh báo đúng trên tổng cảnh báo (mục tiêu 90%)',
  falseMatch: 'Tự xác minh sai tên (mục tiêu 0)',
  matched: 'Đúng thuốc trong đơn: ghi nhận ngay',
  askedAgain: 'Tên chưa rõ: hỏi lại',
  unknown: 'Quên tên, tên lạ: giữ nguyên lời và hỏi',
  quiet: 'Câu không có tên thuốc: im lặng',
  urgentFirst: 'Câu khẩn: báo khẩn, không dừng hỏi tên',
  p50: 'Thời gian giữa',
  p95: 'Thời gian P95 (mục tiêu 150 ms)',
}
if (import.meta.main) {
  const dev = process.argv.indexOf('--dev')
  checkMedicine('uống amlodipin', 'Amlodipin')
  const { seen, kpi } = score(read(dev > 0 ? 'medication-dev.json' : 'medication-500.json'))
  for (const [k, label] of Object.entries(NAMES))
    console.log(label.padEnd(52), typeof kpi[k] === 'number' ? (k[0] === 'p' ? kpi[k].toFixed(1) + ' ms' : kpi[k]) : pct(kpi[k])) // prettier-ignore
  if (dev > 0) {
    const good = { matched: ['MATCHED'], lasa: ALERT, mismatch: ALERT, ambiguous: ['AMBIGUOUS', 'UNVERIFIED'], none: [null] } // prettier-ignore
    const bad = seen.filter((r) => !good[r.group].includes(r.state))
    for (const r of bad.sort((a, b) => (b.state === 'MATCHED') - (a.state === 'MATCHED')).slice(0, Number(process.argv[dev + 1]) || 0)) // prettier-ignore
      console.log(r.group, '|', r.prescribed, '|', r.said || '', '|', r.text, '→', r.state, r.out?.heard, (r.out?.candidates || []).map((c) => c.name + ' ' + c.score).join(', ')) // prettier-ignore
  } else {
    const heard = scoreHeard(read('medication-heard.json').rows)
    console.log('VNPT nghe thật, đúng đơn:', JSON.stringify(heard.rightPrescription))
    console.log('VNPT nghe thật, khác đơn:', JSON.stringify(heard.otherPrescription))
    writeFileSync(
      new URL('./results/medication.json', import.meta.url),
      JSON.stringify({ at: new Date().toISOString().slice(0, 10), set: 'medication-500', ...kpi, heard }, null, 2) + '\n', // prettier-ignore
    )
  }
}

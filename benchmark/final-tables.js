// Gom số đo đã lưu thành các bảng còn lại của báo cáo cuối. Không đo lại, không gọi dịch vụ.
//   node benchmark/final-tables.js   →  benchmark/final/baseline.json, latency.csv, voice.csv, load.csv
import { readFileSync, writeFileSync } from 'node:fs'
import { readResult } from './lib.js'

const out = new URL('./final/', import.meta.url)
const json = (f) => JSON.parse(readFileSync(new URL(f, out), 'utf8'))
const quote = (x) => (/[,"]/.test(String(x)) ? `"${String(x).replaceAll('"', '""')}"` : (x ?? ''))
const csv = (name, rows) => writeFileSync(new URL(name, out), rows.map((r) => r.map(quote).join(',')).join('\n') + '\n') // prettier-ignore
const pct = (x) => (100 * x).toFixed(1)
const all = (o) => (o ? `${o.count}/${o.of}` : '')

const before = readResult('system-before42')
const after = readResult('system')
const compare = readResult('smartbot-compare')
const brief = (r) => ({ accuracy: r.accuracy, macroF1: r.macroF1, missedUrgent: r.missedUrgent, falseUrgent: r.falseUrgent }) // prettier-ignore
writeFileSync(
  new URL('baseline.json', out),
  JSON.stringify(
    {
      note: 'Số đo trước khi huấn luyện lại SmartBot ở giai đoạn 48, cùng bộ kiểm thử. Dùng để so, không phải kết quả hiện tại.', // prettier-ignore
      at: before.at,
      system: Object.fromEntries(Object.entries(before.sets).map(([k, v]) => [k, brief(v.system)])),
      smartbot: Object.fromEntries(Object.entries(compare.sets).map(([k, v]) => [k, brief(v.before)])), // prettier-ignore
      final1000FirstRun: json('lan-dau/full-system.json').result,
    },
    null,
    2,
  ) + '\n',
)

const live = json('latency-live.json')
const cuts = [1, 2].flatMap((i) => json(`barge-live-${i}.json`).cuts).filter((c) => c.cut != null)
const sorted = cuts.map((c) => c.cut).sort((a, b) => a - b)
csv('latency.csv', [
  ['công đoạn', 'điều kiện', 'số lượt', 'trung vị ms', 'P95 ms', 'P99 ms', 'lớn nhất ms'],
  ...live.stages.filter((s) => s.count).map((s) => [s.name, 'VNPT thật, 4 máy, người bệnh giả lập', s.count, s.p50, s.p95, '', '']), // prettier-ignore
  ['Trợ lý im khi bị nói chen', 'VNPT thật, phòng giả lập', sorted.length, sorted[Math.floor((sorted.length - 1) / 2)], '', '', sorted.at(-1)], // prettier-ignore
  ...Object.entries(compare.sets).map(([k, v]) => ['VNPT SmartBot · ' + k, 'VNPT thật', v.after.n, v.after.ms.p50, v.after.ms.p95, v.after.ms.p99, '']), // prettier-ignore
])

const noise = readResult('noise')
const KINDS = { quiet: 'Yên tĩnh', fan: 'Tiếng quạt', tv: 'Tivi', road: 'Tiếng xe', talker: 'Người nói xen' } // prettier-ignore
csv('voice.csv', [
  ['loại giọng', 'điều kiện', 'số câu', 'WER %', 'CER %', 'hiểu đúng ý', 'đúng tên thuốc', 'câu khẩn sót', 'đúng % cả hệ thống', 'Macro F1 %'], // prettier-ignore
  ...Object.entries(noise.noise).map(([k, v]) => ['giọng máy VNPT, tiếng ồn giả lập', KINDS[k] || k, v.n, pct(v.wer), pct(v.cer), `${v.intent.right}/${v.intent.n}`, `${v.drug.right}/${v.drug.n}`, `${v.missedUrgent.missed}/${v.missedUrgent.n}`, '', '']), // prettier-ignore
  ...Object.entries(after.sets).filter(([k]) => /giọng máy/.test(k)).map(([k, { system: s }]) => ['giọng máy VNPT', k, s.total, '', '', '', '', all(s.missedUrgent), pct(s.accuracy), pct(s.macroF1)]), // prettier-ignore
  ['giọng người thật', 'chưa thu', 0, '', '', '', '', '', '', ''],
])

const load = readResult('final-load')
const soak = readResult('soak')
csv('load.csv', [
  ['cuộc gọi cùng lúc', 'giây', 'cuộc gọi', 'lượt nói', 'yêu cầu', 'yêu cầu mỗi giây', 'P50 ms', 'P95 ms', 'P99 ms', 'quá giờ', 'lỗi', 'CPU % trung vị', 'CPU % lớn nhất', 'RAM MB lớn nhất', 'mất lượt', 'thừa lượt', 'câu khẩn', 'sót ca khẩn', 'ca trùng', 'báo trùng', 'dịch vụ'], // prettier-ignore
  ...[...load.rows, ...soak.rows].map((r) => [r.users, r.seconds, r.calls, r.turns, r.requests, r.requestsPerSecond, r.ms.total.p50, r.ms.total.p95, r.ms.total.p99, r.timeouts, r.errors, r.cpu.p50, r.cpu.max, r.ramMb.max, r.checked.lost, r.checked.extra, r.checked.urgent, r.checked.missed, r.checked.doubled, r.checked.repeated, 'VNPT giả lập']), // prettier-ignore
])
console.log('Đã ghi baseline.json, latency.csv, voice.csv, load.csv')

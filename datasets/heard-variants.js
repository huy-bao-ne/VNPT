// Lấy cách VNPT Speech to Text nghe thật tên thuốc (medication-heard.json) đưa vào từ điển phát âm.
// Chỉ nhận cách nghe mà thuốc đúng là ứng viên gần nhất và cách xa mọi thuốc khác; còn lại vẫn phải hỏi.
// Giọng máy đọc, chưa có dược sĩ duyệt. Bộ chấm medication-heard-2.json không được dùng ở đây.
//   node datasets/heard-variants.js
import { readFileSync, writeFileSync } from 'node:fs'
const file = new URL('./medicine-heard-variants.json', import.meta.url)
const REVIEW = 'Lấy tự động từ lời VNPT nghe giọng máy, chưa có dược sĩ duyệt'
writeFileSync(file, JSON.stringify({ review: REVIEW, rows: {} }) + '\n')
const { checkMedicine } = await import('../src/clinical/medicine-check.js')
const { rows } = JSON.parse(readFileSync(new URL('./medication-heard.json', import.meta.url)))
const forms = {}
for (const r of rows) {
  const out = checkMedicine(r.heard, r.name)
  if (out?.state !== 'AMBIGUOUS' || !out.suggested) continue
  const [top, next] = out.candidates
  const other = out.candidates.find((c) => c.active !== top.active)
  if (top.name.toLowerCase() !== r.name.toLowerCase() || top.score < 0.72) continue
  if (next && other && top.score - other.score < 0.1) continue
  const said = out.heard.replace(/ con$/, '')
  if (said.split(' ').length < 2) continue
  forms[r.name] = [...new Set([...(forms[r.name] || []), said])]
}
writeFileSync(file, JSON.stringify({ review: REVIEW, rows: forms }, null, 1) + '\n')
console.log(`${Object.keys(forms).length} tên, ${Object.values(forms).flat().length} cách nghe`)

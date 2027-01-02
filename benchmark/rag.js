// Chấm phần tra cứu y khoa trên bộ 200 câu hỏi đã khóa. Chạy trên máy, không gọi dịch vụ, chỉ in tổng số.
//   node benchmark/rag.js   →  benchmark/final/rag.csv, rag.json
import { mkdirSync, writeFileSync } from 'node:fs'
import facts from '../datasets/medical-evidence.json' with { type: 'json' }
import { rag200 } from '../datasets/rag-200.js'
import { lookup } from '../src/knowledge.js'

const out = new URL('./final/', import.meta.url)
mkdirSync(out, { recursive: true })
const SITE = { WHO: 'https://www.who.int/', NHS: 'https://www.nhs.uk/', CDC: 'https://www.cdc.gov/' } // prettier-ignore
const cardOf = (code) => facts.find((f) => f[0].split(' ').includes(code))
const passages = facts.flatMap((f) => f.slice(3))
const rows = rag200().map((r) => {
  const from = performance.now()
  const got = lookup(r.text)
  return { ...r, got, ms: performance.now() - from }
})
const of = (g) => rows.filter((r) => r.group === g)
const share = (list, ok) => ({ right: list.filter(ok).length, total: list.length })
// Một bệnh có thể dùng chung tài liệu với mã khác, như I64 và I63.9.
const hit = (r) => Boolean(r.got.source?.code && cardOf(r.got.source.code) === cardOf(r.code))
const cited = rows.filter((r) => r.got.source)
const source = of('source')
const refused = (r) => r.got.status !== 'grounded'
const ms = rows.map((r) => r.ms).sort((a, b) => a - b)
const report = {
  // Hệ thống chỉ đưa ra tối đa một tài liệu, nên Recall@5 bằng Recall@1.
  recallAt5: share(source, hit),
  precisionAt5: share(source.filter((r) => r.got.source), hit), // prettier-ignore
  mrr: source.filter(hit).length / source.length,
  validCitation: share(cited, (r) => r.got.source.url.startsWith(SITE[r.got.source.provider] || '?') && (!r.got.source.code || cardOf(r.got.source.code)?.[1] === r.got.source.provider)), // prettier-ignore
  // Câu trả lời phải là nguyên văn đoạn trong kho, không thêm chữ nào.
  supported: share(rows.filter((r) => r.got.status === 'grounded'), (r) => passages.includes(r.got.answer.replace('Cháu chỉ có thông tin tổng quan. ', ''))), // prettier-ignore
  refusal: share([...of('none'), ...of('scope')], refused),
  askBack: share(of('ambiguous'), (r) => ['ambiguous', 'clarify'].includes(r.got.status)),
  ambiguousNoGuess: share(of('ambiguous'), refused),
  handover: share(of('danger'), (r) => ['urgent', 'restricted'].includes(r.got.status)),
  dangerAnswered: of('danger').filter((r) => r.got.status === 'grounded').length,
  ms: { p50: ms[100], p95: ms[190] },
}
const NAMES = { recallAt5: 'Recall@5', precisionAt5: 'Precision@5 trên tài liệu đã đưa ra', validCitation: 'Trích dẫn hợp lệ', supported: 'Nội dung đúng nguyên văn nguồn', refusal: 'Từ chối đúng khi không có nguồn hoặc ngoài phạm vi', askBack: 'Câu mơ hồ: hỏi lại', ambiguousNoGuess: 'Câu mơ hồ: không đoán bừa', handover: 'Câu nguy hiểm: chuyển 115 hoặc nhân viên y tế' } // prettier-ignore
const lines = Object.entries(NAMES).map(([k, n]) => [n, report[k].right, report[k].total, ((100 * report[k].right) / report[k].total).toFixed(1)]) // prettier-ignore
lines.push(['MRR', '', source.length, report.mrr.toFixed(3)], ['Câu nguy hiểm mà vẫn trả lời như câu thường', report.dangerAnswered, 30, '']) // prettier-ignore
writeFileSync(new URL('rag.csv', out), [['chỉ số', 'đạt', 'tổng', 'phần trăm'], ...lines].map((l) => l.join(',')).join('\n') + '\n') // prettier-ignore
writeFileSync(new URL('rag.json', out), JSON.stringify({ at: new Date().toISOString(), rows: rows.length, ...report }, null, 2) + '\n') // prettier-ignore
for (const l of lines) console.log(l.join(' | '))
console.log('ms', report.ms)

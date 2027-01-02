// Theo dõi chất lượng AI từ vết các lượt gọi đã lưu. Chỉ dùng nhãn và con số, không có lời nói hay
// người bệnh. So khoảng gần đây với khoảng trước đó, và chỉ báo suy giảm khi khác biệt đủ rõ.
import { existsSync, readFileSync } from 'node:fs'

export const MIN = 30 // Ít hơn 30 lượt mỗi bên thì nói là chưa đủ số liệu, không kết luận.
export const GAP = 0.05
export const Z = 2.58 // Khác biệt ngẫu nhiên lớn cỡ này chỉ gặp khoảng 1 trên 100 lần.
export const RECENT = 24 * 3600000

const conversation = (r) => r.steps.find((s) => s.key === 'conversation')
const drug = (r) => r.steps.find((s) => s.key === 'verification')
const both = (r) => { const p = conversation(r)?.picked; return p?.bot && p?.model ? p : null } // prettier-ignore
// of: lượt được tính. bad: lượt xấu.
export const MEASURES = [
  { key: 'unclear', name: 'Câu không nguồn nào hiểu', of: (r) => conversation(r)?.picked, bad: (r) => conversation(r).picked.how === 'none' }, // prettier-ignore
  { key: 'disagree', name: 'SmartBot và mô hình hiểu khác nhau', of: both, bad: (r) => both(r).bot !== both(r).model }, // prettier-ignore
  { key: 'silent', name: 'SmartBot không hiểu', of: (r) => conversation(r)?.picked, bad: (r) => !conversation(r).picked.bot }, // prettier-ignore
  { key: 'service', name: 'Dịch vụ hiểu ý lỗi, phải dùng dự phòng', of: conversation, bad: (r) => conversation(r).mode === 'fallback' }, // prettier-ignore
  { key: 'drug', name: 'Tên thuốc chưa chắc, phải hỏi hoặc chuyển người', of: drug, bad: (r) => ['AMBIGUOUS', 'UNVERIFIED'].includes(drug(r).state) }, // prettier-ignore
  { key: 'late', name: 'Trả lời chậm hơn 3 giây', of: () => true, bad: (r) => r.ms > 3000 },
]
const AGENTS = { safety: 'A3 nhận dấu hiệu nguy hiểm', verification: 'A12 đối chiếu tên thuốc', orchestrator: 'A0 điều phối' } // prettier-ignore

export function compareRates(now, before) {
  if (now.n < MIN || before.n < MIN) return 'few'
  const p = now.bad / now.n
  const q = before.bad / before.n
  const pool = (now.bad + before.bad) / (now.n + before.n)
  const spread = Math.sqrt(pool * (1 - pool) * (1 / now.n + 1 / before.n))
  return p - q >= GAP && spread && (p - q) / spread >= Z ? 'worse' : 'ok'
}
// rows: các lượt của agent_runs.
export function healthOf(rows, now = Date.now()) {
  const turns = rows.filter((r) => r.kind === 'turn')
  const since = now - RECENT
  const count = (list, m) => {
    const of = list.filter(m.of)
    return { n: of.length, bad: of.filter(m.bad).length }
  }
  const recent = turns.filter((r) => r.at >= since)
  const older = turns.filter((r) => r.at < since)
  const measures = MEASURES.map((m) => {
    const [a, b] = [count(recent, m), count(older, m)]
    return { key: m.key, name: m.name, now: a, before: b, status: compareRates(a, b) }
  })
  // Agent an toàn bị lỗi thì một lần cũng phải báo, không chờ đủ số liệu.
  const broken = Object.entries(AGENTS)
    .map(([key, name]) => ({
      key,
      name,
      n: recent.filter((r) =>
        r.steps.some((s) => s.key === key && (s.mode === 'fallback' || s.status === 'error')),
      ).length,
    })) // prettier-ignore
    .filter((x) => x.n)
  const status = broken.length || measures.some((m) => m.status === 'worse')
    ? 'worse'
    : measures.every((m) => m.status === 'few') ? 'few' : 'ok' // prettier-ignore
  return { status, turns: { now: recent.length, before: older.length }, measures, broken, canary: canary() } // prettier-ignore
}
// Lần kiểm tra SmartBot gần nhất bằng bộ câu canh, do lệnh npm run monitor:smartbot ghi.
const FILE = new URL('../../benchmark/results/canary.json', import.meta.url)
export function canary() {
  try {
    const { at, total, right, before, changed, status } = JSON.parse(readFileSync(FILE, 'utf8'))
    return { at, total, right, before, changed, status }
  } catch {
    return existsSync(FILE) ? { status: 'broken' } : null
  }
}

// Cách nói chuyện hợp với từng người bệnh, đếm từ các cuộc gọi trước của chính họ.
// Chỉ đổi cách gọi: đọc chậm hơn, chờ lâu hơn, nên gọi buổi nào. Không đụng tới câu hỏi, mức nguy cơ hay
// luật khẩn. Lựa chọn của người bệnh trên máy luôn đứng trước gợi ý này. Không lưu thêm dữ liệu nào.
const CALLS = 10
const MIN_REPLIES = 6
const OFTEN = 0.15
const PARTS = { morning: 'buổi sáng', noon: 'buổi trưa', evening: 'buổi chiều tối' }
const hourVN = (at) => new Date(at + 7 * 3600000).getUTCHours()
const partOf = (at) => (hourVN(at) < 11 ? 'morning' : hourVN(at) < 14 ? 'noon' : 'evening')

// calls: các cuộc gọi của một người, mới trước, turns đã đọc ra mảng.
export function talkStyle(calls) {
  const talked = calls.filter((c) => !c.parent).slice(0, CALLS)
  const out = { calls: 0, replies: 0, speed: null, wait: false, part: null, why: [] }
  let repeats = 0
  let pauses = 0
  const parts = {}
  for (const c of talked) {
    // Chỉ tính lời nói sau khi xác minh đúng người. Người khác nghe máy thì không được ảnh hưởng.
    const from = c.turns.findIndex((t) => t.verified === true)
    const mine = from < 0 ? [] : c.turns.slice(from + 1).filter((t) => t.by === 'user')
    const slot = (parts[partOf(c.created)] ??= { n: 0, answered: 0 })
    slot.n++
    if (!mine.length) continue
    slot.answered++
    out.calls++
    out.replies += mine.length
    repeats += mine.filter((t) => t.answer === 'repeat').length
    pauses += mine.filter((t) => t.answer === 'pause' || t.interrupted).length
  }
  const often = (n) => n >= 2 && n / out.replies >= OFTEN
  if (out.calls >= 2 && out.replies >= MIN_REPLIES) {
    if (often(repeats)) {
      out.speed = 0.9
      out.why.push(`Xin nghe lại ${repeats} trong ${out.replies} lượt nói, nên đọc chậm hơn`)
    }
    if (often(pauses)) {
      out.wait = true
      out.why.push(`Xin chờ hoặc nói ngắt quãng ${pauses} trong ${out.replies} lượt, nên chờ lâu hơn`) // prettier-ignore
    }
  }
  // Chỉ gợi ý buổi gọi khi có buổi khác để so và khác biệt rõ.
  const rate = (p) => p.answered / p.n
  const list = Object.entries(parts).filter(([, p]) => p.n >= 2)
  list.sort((a, b) => rate(b[1]) - rate(a[1]))
  if (list.length > 1 && rate(list[0][1]) - rate(list.at(-1)[1]) >= 0.3) {
    const [key, p] = list[0]
    out.part = PARTS[key]
    out.why.push(`Nghe máy ${p.answered}/${p.n} cuộc vào ${PARTS[key]}, nhiều hơn các buổi khác`)
  }
  return out
}
export const readStyle = (all, person, before = Infinity) =>
  talkStyle(
    all('SELECT id,parent,created,turns FROM calls WHERE person=? AND id<? ORDER BY id DESC LIMIT 30', person, Number.isFinite(before) ? before : Number.MAX_SAFE_INTEGER).map((c) => ({ ...c, turns: JSON.parse(c.turns || '[]') })), // prettier-ignore
  )

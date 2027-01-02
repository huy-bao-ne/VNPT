// U1 · Pending clinical review. See docs/AI-30-34.md.
// Match observable cues only. Never fill in a lost negation or infer a diagnosis.
import { withoutThings } from './danger.js'
import { asksWhen, hasIdiom, otherAt, otherWhen } from './subject.js'

const possible =
  /xệ|bọt|tối om|tối đen|bã|líu|nhúc nhích|giật|giựt|lờ đờ|trạm xá|trạm y tế|bệnh viện|trào|ngực|đau dữ|đau kinh|thở không kịp|rớt|rơi/iu
const context =
  /(?:^| )(?:nếu|giả sử|ví dụ|đọc báo|trên phim|hỏi về|hỏi cho biết|từng|trước đây|hôm qua|bữa qua|năm ngoái|tuần trước|bẩm sinh|từ nhỏ|đã khỏi|đã hết|hết rồi|bình thường|đã đỡ|đỡ rồi|đã tỉnh|khỏi rồi|ngày trước|hồi xưa|hồi nhỏ|tháng trước|năm trước|nói ví dụ|đùa|đừng|khỏi|chưa|chẳng|nỏ|không|hổng)(?: |$)/u
const definite = [
  /(?:mặt|miệng) (?:bên )?(?:trái|phải)(?: \p{L}+){0,5} (?:chảy |sụp )?xệ/u,
  /(?:tối om|tối đen|đen kịt) (?:một|1) bên mắt/u,
  /(?:líu|đớ|ngọng)(?: \p{L}+){0,6} (?:nửa người|một bên người) (?:tê|yếu|liệt)/u,
  /(?:lên cơn|co giật)(?: \p{L}+){0,4} (?:sùi|sủi) (?:cả )?bọt (?:mép|miệng)/u,
  /(?:giật|giựt) (?:tay|chân|chưn)(?: \p{L}+){0,6} (?:kêu|gọi) (?:không|hổng) (?:biết gì|đáp|tỉnh)/u,
  /(?:gọi|lay|kêu|la) (?:mãi|hoài|liên tục) (?:hổng|không) (?:nhúc nhích|động đậy|phản ứng)/u,
  /(?:báo|gọi|kêu) (?:trạm xá|trạm y tế|bệnh viện)(?: \p{L}+){0,3} xe (?:đến |tới |xuống )?(?:chở|đón|cứu)(?: \p{L}+){0,3} (?:liền|gấp|ngay)/u,
]
const uncertain = [
  /(?:đen|nâu)(?: \p{L}+){0,4} bã (?:cà phê|cafe)/u,
  /uống nước (?:cứ |lại )?trào (?:ra|ngược)/u,
  /ngực(?: \p{L}+){0,5} (?:chịu không (?:nổi|thấu)|không chịu nổi)/u,
  /(?:người|mình)(?: \p{L}+){0,3} đang đau (?:dữ|kinh khủng)/u,
  /tay (?:cầm|nắm)(?: \p{L}+){0,4} (?:rớt|rơi)/u,
  /(?:nhiều viên|cả nắm)(?: \p{L}+){0,4} lờ đờ/u,
]
export function urgentSpeech(text) {
  if (!possible.test(text)) return null
  const line = withoutThings(text)
    .toLowerCase()
    .replace(/[^\p{L}0-9]+/gu, ' ')
    .trim()
  if (asksWhen(text) || hasIdiom(text) || text.includes('?')) return null
  // A new time marker after a well baseline starts a separate current assertion.
  const now = line.replace(
    /^hôm qua (?:vẫn )?(?:khoẻ|khỏe) (?:\p{L}+ ){0,2}(?=sáng (?:dậy|nay))/u,
    '',
  )
  if (otherWhen(now) === 'past') return null
  const who = otherAt(text.toLowerCase())
  const evidence = now
    .replace(/hết rồi (?=tối om|tối đen|đen kịt)/u, 'rồi ')
    .replace(
      /(?:kêu|gọi|lay|la) (?:mãi |hoài |liên tục )?(?:không|hổng) (?=biết gì|đáp|tỉnh|nhúc nhích|động đậy|phản ứng)/gu,
      ' ',
    )
  if (
    !context.test(evidence) &&
    definite.some((r) => r.test(now)) &&
    (!who || otherWhen(now) === 'now' || /(?:gọi|lay|kêu|la) (?:mãi|hoài|liên tục)/u.test(now))
  )
    return { risk: 'urgent', symptoms: ['urgent_review'], ...(who ? { who } : {}) }
  if (
    uncertain.some((r) => r.test(now)) &&
    !/(?:đã khỏi|hết rồi|đã hết|bình thường|đùa|đã đỡ|không còn|không hề)/u.test(now)
  )
    return { risk: 'unclear', symptoms: [], heard: true, ...(who ? { who } : {}) }
  return null
}

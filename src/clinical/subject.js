// Ai đang bị: người bệnh hay người khác. Tách riêng khỏi câu hỏi “có phải đang xảy ra không”.
// “Con tôi bảo tôi bị méo miệng” là chuyện của người bệnh, “vợ tôi đang đau ngực” là của người khác.
const L = '(?<!\\p{L})'
const R = '(?!\\p{L})'
const KIN =
  'vợ|chồng|mẹ|má|mạ|ba|bố|cha|tía|con (?:trai|gái|dâu|rể)|con|cháu (?:nội|ngoại)|cháu|anh (?:trai|rể)|anh|chị (?:gái|dâu)|chị|em (?:trai|gái)|em|bạn|ông|bà|cô|chú|dì|cậu'
// “Con bác khó thở” thường là gọi “con” rồi kể về “bác”, nên chỉ nhận “bác” sau vai vế rõ ràng.
const OTHER = [
  `(?:${KIN})(?: (?:nhà|ruột|già|của))* (?:tôi|tui|mình)`,
  '(?:vợ|chồng|con (?:trai|gái|dâu|rể)|cháu (?:nội|ngoại)|anh trai|em trai|em gái|chị gái|bạn)(?: của)?(?: bác)?',
  '(?:mẹ|má|ba|bố|cha) (?:em|cháu|nó)',
  '(?:ông|bà) (?:xã|nhà|cụ)(?: (?:nhà )?(?:tôi|tui|bác|mình))?|nhà tôi(?= (?:bị|đang|khó|đau|ngất|méo|ho|ngã))',
  '(?:(?:ông|bà|anh|chị|cô|chú|bác|người|đứa) )?hàng xóm(?: (?:nhà )?(?:tôi|tui|bác|mình))?',
  '(?:ông|bà|anh|chị|cô|chú|cậu|thằng|đứa|người) (?:ấy|đó|nớ|kia)|ổng|bả|người (?:nhà|bên cạnh|ta)',
  '(?:con bé|thằng bé|thằng nhỏ|đứa nhỏ|đứa bé)',
].join('|')
const SELF = 'bản thân tôi|tôi|tui|mình|bác(?! sĩ| sỹ)|mệ|mẹ|má|ông|bà|cô|chú'
const WHO = new RegExp(`${L}(?:(?<other>${OTHER})|(?<self>${SELF}))${R}`, 'gu')
// Người được nhắc chỉ đứng ngoài câu chuyện: “con tôi đi làm rồi, đau ngực quá”.
const AWAY =
  /(?<!\p{L})(?:đi (?:làm|vắng|chợ|học|chơi|rồi)|vắng nhà|không có (?:nhà|đây|ở nhà)|không ở nhà|ở xa|gọi|kêu|bảo|nói|nhắc|về|chở|đưa|đỡ|giống)(?!\p{L})/u
const PAST =
  /(?<!\p{L})(?:hôm (?:qua|kia|trước|nọ|bữa)|bữa (?:trước|hổm|kia)|(?:tuần|tháng|năm) (?:trước|ngoái|rồi|kia)|trước (?:đây|kia)|ngày (?:trước|xưa)|hồi (?:trước|xưa|đó|nhỏ|trẻ|còn)|dạo (?:trước|đó)|từ (?:nhỏ|bé|lâu)|từng|đã mất|mất (?:vì|do|rồi)|qua đời|nghe (?:nói|kể)|kể|hay bị|thỉnh thoảng|đôi khi|nếu|giả sử|lỡ như)(?!\p{L})/u
const NOW =
  /(?<!\p{L})(?:đang|bây giờ|giờ|chừ|lúc này|ngay|vừa|mới|tự nhiên|tự dưng|đột nhiên|bỗng|quá|lắm|dữ|ghê|rồi|nằm (?:đây|im)|cứu|cấp cứu|115|tím|lên cơn|làm kinh|sùi bọt|trợn|bất tỉnh|ngất|xỉu|co giật|lịm|hôn mê|ngừng thở|gọi (?:giùm|giúp|xe)|không (?:\S+ )?(?:được|nổi|dậy|tỉnh|thở|thưa|đáp|trả lời|phản ứng)|(?:cả|hết|nguyên) (?:vỉ|nắm|lọ|hộp|hũ|chai|bịch))(?!\p{L})/u

const clean = (name) =>
  name === 'nhà tôi'
    ? 'người nhà'
    : name.replace(
        / (?:của )?(?:(?<!(?:ông|bà) )nhà )?(?:tôi|tui|bác|mình|em|cháu|nó|ấy|đó|nớ|kia)$/u,
        '',
      )
const last = (text) => [...text.matchAll(WHO)].at(-1)?.groups
// line: chữ thường có dấu. to: vị trí cuối của dấu hiệu trong câu. Trả tên người khác, hoặc ''.
export function otherAt(line, to = line.length) {
  const before = line.slice(0, to)
  const cut = Math.max(...[...'.;!?,'].map((c) => before.lastIndexOf(c)))
  const near = last(before.slice(cut + 1))
  if (near) return near.other ? clean(near.other) : ''
  // Vế này không nhắc ai: nối với người ở vế trước, trừ khi người đó đang vắng hoặc chỉ nói giúp.
  const earlier = before.slice(0, cut + 1)
  const far = last(earlier)
  return far?.other && !AWAY.test(earlier) ? clean(far.other) : ''
}
// Chuyện của người khác: 'now' là đang xảy ra, 'past' là đã qua hoặc nghe kể, 'ask' là chưa rõ.
export const otherWhen = (line) => (PAST.test(line) ? 'past' : NOW.test(line) ? 'now' : 'ask')

const PREFIX = 'Báo thay '
export const forOther = (who, issue) =>
  who ? PREFIX + who + ': ' + issue[0].toLowerCase() + issue.slice(1) : issue
export const isForOther = (issue) => String(issue || '').startsWith(PREFIX)

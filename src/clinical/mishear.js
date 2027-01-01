// Tìm dấu hiệu khẩn bị Speech to Text viết sai chữ. Gọi sau cùng, khi câu gốc và câu chuẩn hóa
// đều không có dấu hiệu nào. Chỉ thêm được cảnh báo, không gỡ cảnh báo và không sửa lời đã lưu.
import { dangers } from './danger.js'
import { dialect } from './speech-normalizer.js'

const word = (s, flags = 'gu') => new RegExp(`(?<!\\p{L})(?:${s})(?!\\p{L})`, flags)
// “Nỏ”, “hổng” (không) hay bị nghe thành các tiếng này: “chân nó đứng nổi” là “chân nỏ đứng nổi”.
const LIKE_NO = word(
  'nó|nở|nọ|nợ|nờ|nỡ|nhỏ|mở|hỏng|hồng|hỗng|hóng|họ|nào|nổi|chưa (?:nở|nó|nọ|nổi)',
)
// “Mệt quá … nở nổi”: than mệt mà có chữ “nổi” không đi với “không” là câu bị nghe hỏng.
const BROKEN = word(
  '(?:mệt|đau|khó|choáng|ngộp|chịu|thở)(?= ).{0,24} (?:nở|nó|nỏ|nọ|nợ|nhỏ|mở|hỏng|hồng|họ) nổi',
  'u',
)
const NO = word('không|chưa|chẳng|chả|hết|khỏi', 'u')
const FINE = word('rồi|bình thường|khỏe|khoẻ|đỡ|bớt|tốt|ngon', 'u')
// Việc thân thể không làm được. Các nhóm khác, như gọi người khác không dậy, thì phải hỏi lại:
// “gọi nó dậy đi học” là chuyện thường ngày.
const BODY = new Set(['kho tho', 'noi kho', 'yeu liet', 'mat thi luc', 'nga khong day', 'chay mau'])

// Cụm khẩn hay bị lệch dấu hoặc lệch phụ âm gần nhau: “thờ nọ được”, “đau đầu dử dội”.
const PHRASES =
  'khó thở|thở không được|thở không nổi|ngộp thở|nghẹt thở|ngạt thở|tức ngực|đau ngực|đau tim|méo miệng|méo mồm|nói không được|cấp cứu|cứu tôi|cứu bác|co giật|bất tỉnh|ngất xỉu|ho ra máu|nôn ra máu|ói ra máu|ọc ra máu|đi cầu ra máu|đột quỵ|tím tái|liệt nửa người|xụi rồi'.split(
    '|',
  )
const sound = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300\u0301\u0303\u0309\u0323]/g, '')
    .normalize('NFC')
    .split(' ')
    .map((w) =>
      w
        .replace(/^(?:tr)/, 'ch')
        .replace(/^x/, 's')
        .replace(/^(?:gi|r)/, 'd')
        .replace(/^l/, 'n')
        .replace(/ng$/, 'n')
        .replace(/c$/, 't')
        .replace(/y$/, 'i'),
    )
    .join(' ')
const SOUNDS = PHRASES.map((p) => [p, sound(p), p.split(' ').length])
// Nghe giống nhưng là câu thường ngày.
const ORDINARY = new Set(['đau tím', 'cứu tội', 'đạo đức'])
function soundsLike(line) {
  const list = line.match(/[\p{L}\d]+/gu) || []
  for (const [phrase, key, size] of SOUNDS)
    for (let i = 0; i + size <= list.length; i++) {
      const said = list.slice(i, i + size).join(' ')
      if (said === phrase || ORDINARY.has(said) || sound(said) !== key) continue
      if (!NO.test(list.slice(Math.max(0, i - 3), i).join(' '))) return phrase
    }
  return ''
}
// Lời kể nhắc đủ chuyện đáng lo nhưng thiếu chữ quyết định, có thể do máy nghe rơi mất.
const HALF = [
  word('thở (?:không )?ra hơi|ngột hơi|thở rút', 'u'),
  word('(?:lỡ|lộn|nhầm|trót)(?: \\p{L}+){0,4} (?:uống|nuốt)?(?: \\S+){0,4} hết(?: \\p{L}+)? rồi', 'u'), // prettier-ignore
  word('nằm (?:đơ|im)(?: ra| ru| re| thin thít)?(?= .*(?:gọi|kêu|lay|lấy|chiều|nhúc nhích|dậy))', 'u'), // prettier-ignore
  word('nằm im .*nói (?:chi|gì)|hoài mà .*(?:mở mắt|dậy|tỉnh)', 'u'),
  word('người lạnh (?:toát|ngắt)|không mở mắt|lạnh ngắt tím', 'u'),
  word('ra (?:cả |toàn )?máu', 'u'),
  word('(?:trúng|xuống) đầu(?= .*choáng)|ngã xuống đầu', 'u'),
]
const MEDICINE = word('thuốc', 'u')

// Trả { risk: 'urgent' | 'unclear', symptoms } hoặc null. heard cho biết kết quả là phỏng đoán.
export function misheard(text) {
  const line = dialect(text).toLowerCase()
  const spots = [...line.matchAll(LIKE_NO)]
  const tries = spots.map(
    (m) => line.slice(0, m.index) + 'không' + line.slice(m.index + m[0].length),
  )
  if (spots.length > 1) tries.push(line.replace(LIKE_NO, 'không'))
  for (const guess of tries) {
    const symptoms = dangers(guess)
    if (!symptoms.length) continue
    const sure = symptoms.some((x) => BODY.has(x)) && !FINE.test(line)
    return { risk: sure ? 'urgent' : 'unclear', symptoms: sure ? symptoms : [], heard: true }
  }
  const near = [line, ...tries].some(soundsLike)
  const half = HALF.findIndex((re) => re.test(line))
  // “Lỡ … hết rồi” chỉ đáng hỏi khi đang nói về thuốc.
  if (
    near ||
    BROKEN.test(line) ||
    (half >= 0 && !(half === 1 && !MEDICINE.test(line)) && !/kinh nguyệt/.test(line))
  )
    return { risk: 'unclear', symptoms: [], heard: true }
  return null
}

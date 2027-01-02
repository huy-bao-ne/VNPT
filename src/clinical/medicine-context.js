// Ngữ cảnh quanh tên thuốc: hàm lượng, tự sửa lời, thuốc của ai. Chỉ đọc, lời gốc giữ nguyên.
import { otherAt } from './subject.js'

const DIGIT = { không: 0, một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, nhăm: 5, sáu: 6, bảy: 7, bẩy: 7, tám: 8, chín: 9 } // prettier-ignore
export const NUMBER = `(?:${Object.keys(DIGIT).join('|')}|mười|mươi|trăm|lẻ|linh|rưỡi)`
const UNIT =
  '(mg|mcg|ug|g|gam|gram|mi ?li ?(?:gam|gram)?|mi ?ni ?(?:gam|gram)|mi ?cờ? ?rô ?(?:gam|gram)?)'
const STRENGTH = new RegExp(
  `(?<![\\p{L}\\d])(\\d+(?:[.,]\\d+)?|${NUMBER}(?: ${NUMBER})*(?: phẩy ${NUMBER})?)\\s*${UNIT}(?!\\p{L})`,
  'gu',
)
// “tám trăm năm mươi” → 850, “hai phẩy năm” → 2.5. Không đọc được thì trả null, không đoán.
export function spokenNumber(text) {
  if (/^\d/.test(text)) return Number(text.replace(',', '.'))
  const [whole, part] = text.split(' phẩy ')
  let total = 0
  let last = null
  for (const w of whole.split(' ')) {
    if (w === 'trăm') {
      total += (last ?? 1) * 100
      last = null
    } else if (w === 'mười') {
      total += 10
      last = null
    } else if (w === 'mươi') {
      total += (last ?? 1) * 10
      last = null
    } else if (w === 'rưỡi') return null
    else if (w === 'lẻ' || w === 'linh') last = null
    else if (Object.hasOwn(DIGIT, w)) last = DIGIT[w]
    else return null
  }
  // “hai mươi” đã cộng ở chữ “mươi”, chữ số đứng cuối là hàng đơn vị.
  const value = total + (last ?? 0)
  return part === undefined ? value : value + DIGIT[part] / 10
}
const inMg = (value, unit) => (/^(?:mcg|ug|mi ?cờ? ?rô)/.test(unit) ? value / 1000 : /^g/.test(unit) ? value * 1000 : value) // prettier-ignore
// Mọi hàm lượng nói trong câu, kèm vị trí chữ để biết đi với tên nào.
export const strengthsIn = (line) =>
  [...line.matchAll(STRENGTH)]
    .map((m) => ({ at: m.index, to: m.index + m[0].length, value: spokenNumber(m[1]), unit: m[2] }))
    .filter((s) => s.value > 0)
    .map(({ at, to, value, unit }) => ({ at, to, mg: inMg(value, unit) }))
// Bỏ cụm hàm lượng trước khi dò tên, để “mi li gam” không bị nghe thành tên thuốc.
export const withoutStrength = (line) => line.replace(STRENGTH, (m) => ' '.repeat(m.length))

// “Bác uống A, à nhầm, B mới đúng”. Trả vị trí chỗ bắt đầu sửa lời, hoặc -1.
const FIXES =
  /(?<!\p{L})(?:(?:à|ờ|ủa|ấy chết|ý|í|thôi chết|úi)[ ,]+(?:không(?: phải)?|hổng phải|hông phải|nhầm|lộn|quên)|(?:bác|tui|tôi|mệ|má|cô|chú|dì)? ?(?:nói|đọc) (?:nhầm|lộn|sai)|(?:nói|đọc) lại(?: nghen| nha| nhé)?|nhầm rồi|lộn rồi|(?:ờ|à) không)(?!\p{L})/u
export function correctionAt(line) {
  const m = line.match(FIXES)
  // “Không uống nhầm”, “uống nhầm rồi” là chuyện uống, không phải sửa lời.
  return !m || /(?:uống|cầm|lấy|bóc|xài|dùng)(?: \p{L}+)? $/u.test(line.slice(0, m.index))
    ? -1
    : m.index
}

// Thuốc đang nói là của người khác. Chỉ nhận khi câu không có dấu hiệu người bệnh cũng đã uống.
const ME = '(?:bác|tôi|tui|mình|mệ|má|cô|chú|dì)'
const SHARED = new RegExp(
  `(?<!\\p{L})(?:${ME} (?:cũng|uống|có uống|xài|dùng|lấy|mới|vừa)(?! thì không)|cho ${ME}(?!\\p{L})|uống (?:nhầm|lộn|ké|thử|chung|theo|trật)|(?:đưa|chia|mua|nhường)(?: \\p{L}+){0,6} ${ME} uống)(?!\\p{L})`,
  'u',
)
export function otherTaker(line, at) {
  const who = otherAt(line, at)
  if (!who) return ''
  // Bỏ chính cụm chỉ người (“vợ tôi uống”) rồi mới tìm xem người bệnh có uống không.
  const rest = line.replace(/(?<!\p{L})(?:vợ|chồng|mẹ|má|mạ|ba|bố|cha|con (?:trai|gái|dâu|rể)|ông|bà|ôn|mệ|anh|chị|em|cháu)(?: (?:nhà|xã|hàng xóm|nội|ngoại|trai|gái))*(?: (?:bác|tôi|tui|mình))?(?!\p{L})/gu, 'NGUOI') // prettier-ignore
  return SHARED.test(rest) ? '' : who
}

import { urgentSpeech } from './clinical/urgent-speech.js'
import { guess, soundsUrgent } from './clinical/intent-model.js'
import { equivalentSpeech } from './clinical/continuity.js'
import { parseBloodPressure } from './cusum.js'
import { dangers, withoutThings } from './clinical/danger.js'
import { misheard } from './clinical/mishear.js'
import { isPlainAscii, dialect, normalizeSpeech } from './clinical/speech-normalizer.js'
import {
  SINCE,
  asksWhen,
  forOther,
  hasIdiom,
  isActive,
  otherAt,
  otherWhen,
  readMentions,
  withoutIdioms,
} from './clinical/subject.js'

// Các mẫu câu cho buổi diễn thử, chưa được thẩm định lâm sàng.
export const greeting =
  'Cháu là trợ lý AI CareLoop của phòng khám. Để xác minh, bác cho cháu xin năm sinh được không ạ?'
export const question =
  'Cảm ơn bác. Hôm nay bác thấy trong người thế nào, có điều gì cần phòng khám hỗ trợ không ạ?'
export const lowMedQuestion = (med) =>
  `Cảm ơn bác. Hôm nay bác thấy trong người thế nào ạ? Theo lịch cấp đơn, thuốc ${med} có thể sắp vơi — lát nữa bác kiểm giúp cháu còn mấy viên nhé.`
export const callback = 'Bác đã nhận được sự hỗ trợ từ phòng khám chưa ạ?'
export { dialect }
export const normalize = (text) =>
  dialect(text).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim()

// Đau ngực theo nhiều cách kể: “đau nhói bên ngực trái”, “ngực trái hơi đau”, “đau vai lan sang ngực”.
// Chỉ cho phép các từ chỉ vị trí và mức độ xen giữa, để “đau bụng, ngực bình thường” không bị bắt nhầm.
const chestGap =
  '(?:(?:tuc|that|nhoi|du doi|quan|buot|ran|rat|am i|nhe|nhieu|hoi|qua|gi|o|ngay|ben|ca|mot|hai|phia|trong|giua|sau|vung|khu vuc|cho|long|trai|phai|len) ){0,5}'
const chestOwner =
  '(?:(?:ben|trai|phai|cua|bac|toi|tui|me|chau|chu|co|ong|ba|minh|giua|no|cu|dang|lai|bi|thay|hoi|rat|tu nhien|hom nay|sang nay) ){0,5}'
const chest = [
  `\\b(?:dau|nhoi|tuc|nang|bop nghet) ${chestGap}(?:nguc|xuong uc)\\b`,
  `\\bnguc ${chestOwner}(?:dau|nhoi|tuc|nang triu|that lai|bop nghet)\\b`,
  `\\bnguc ${chestOwner}(?:nang (?:trich|nhu|qua|lam|ne)|nhu bi|bi (?:de|ep|siet)|(?:de|siet|ep) (?:nang|lai|chat))`,
  '\\b(?:de|ep|chen|siet) (?:len |tren |vao |nang |chat |ca |lay )*nguc\\b',
  '\\blan (?:sang|len|ra|toi|den|qua) (?:ca |vung |ben |long |giua )*nguc\\b',
].join('|')
const chestPain = new RegExp(chest)

// Ghép bộ phận cơ thể với dấu hiệu nguy hiểm trong cùng một mệnh đề, vì mỗi người kể một kiểu.
// [^,.;] giữ cho hai vế của câu không bị ghép nhầm vào nhau.
const spoken = [
  '(?:tho|hit|hoi)[^,.;]{0,12} khong (?:noi|duoc|ra|kip|vo|vao)\\b',
  'khong (?:hit|tho) (?:vo|vao|kip|noi|duoc)|khong kip tho',
  '\\bhut hoi (?:qua|lam|du|hoai|khong)\\b|\\b(?:tho|hit) (?:rit|hut|khong)\\b|\\bngop\\b',
  '\\bdau [^,.;]{0,14}\\bnguc\\b(?! (?:khong|binh thuong|on|thi khong|van binh thuong))',
  '(?<!benh |tien su )\\bdau tim\\b',
  '\\bmieng [^,.;]{0,12}(?:meo|lech|xech)|(?:meo|lech) (?:mat|mieng|mom)\\b',
  '\\b(?:tay|chan)\\b[^,.;]{0,18} khong (?:nhac|gio|cu dong|nhuc nhich|cam) (?:noi|duoc|len)',
  '\\bmat\\b[^,.;]{0,14} khong (?:nhin )?thay (?:gi|duong|duoc)(?! (?:la|khac|bat thuong|sao))',
  '\\b(?:khac|ho|oi|non|di cau|di ngoai) (?:toan |ra |nhieu |ca |mieng )+mau\\b',
  '\\bmau [^,.;]{0,10}(?:chay|ra) (?:khong|hoai|mai|qua |rat )*(?:khong|hoai|mai|nhieu|xoi)|\\b(?:te|nga) [^,.;]{0,10}dap dau|\\bnua nguoi [^,.;]{0,12}(?:te|liet|yeu|khong)',
  '\\bgoi [^,.;]{0,10}khong (?:thua|tinh|dap|tra loi|day)\\b',
  '(?<!cap |nghien |tra |tu )\\bcuu\\b(?! (?:chua|tro|ho|canh|duoc))',
].join('|')
const WELL =
  /^(?:da )?(?:(?:bac|toi|tui|me|co|chu|ong|ba) )?(?:van )?khoe(?: re| lam| manh| binh thuong)?(?: (?:con|chau|oi|a|nha|nhe|nghen|roi))*[.! ]*$/
export const feelsWell = (text) => WELL.test(normalize(text))
const warning = new RegExp(
  chest +
    '|' +
    spoken +
    // Cách nói của miền Trung, miền Nam và những câu kể thường ngày.
    '|tho (?:khong|chang|cha) (?:noi|duoc|ra)|(?:ngop|nghet|ngat|nghen) tho|(?:nhoi|that|dau nhoi) (?:o )?tim' +
    '|\\btim (?:bac |toi |tui |me |ong |ba |co |chu |dang |bi |cu |no |tu nhien )*(?:nhoi|that lai|ngung|dau)' +
    '|\\b(?:tay|chan)(?: tay| chan)? (?:ben )?(?:trai|phai) (?:bac |toi |tui |me |cua |cu |no |tu nhien |dot nhien |bi |bong |tu dung )*(?:yeu|liet|khong (?:cu dong|nhac|nhuc nhich|gio))' +
    '|\\b(?:yeu|liet|khong nhac duoc|khong cu dong duoc) (?:ca |han |mot |ben |cai )*(?:tay|chan|nguoi)(?: chan| tay)? (?:ben )?(?:trai|phai)' +
    '|noi (?:diu|liu)|cung luoi|luoi cung|ngung tho|tho thoi thop|tho hon hen|chay (?:rat |qua )?nhieu mau|chay mau (?:rat |qua )?nhieu' +
    '|\\bcuu (?:tui|me|co|chu|ong|ba|con) (?:voi|di|gap)|\\b(?:bi|moi|vua) xiu\\b' +
    '|mieng (?:bac |toi |tui |me |ong |ba |co |chu )?(?:bi |cu |no )?meo|te (?:liet |cung )?nua nguoi' +
    '|mau chay (?:hoai |mai |nhieu )*khong (?:cam|dung|ngung)|chay mau (?:hoai |mai |nhieu )*khong (?:cam|dung|ngung)|oi ra mau' +
    '|' +
    /kho tho|khong tho (?:noi|duoc)|tho (?:gap|doc|khong ra hoi)|ngat xiu|bat tinh|co giat|tim tai|meo mieng|liet (?:nua nguoi|tay|chan)|yeu (?:nua nguoi|tay chan)|noi (?:ngong|lap|do khong ro)|nga dap dau|te nga khong day|khong day (?:duoc|noi)|chay mau khong cam|non ra mau|ho ra mau|cuu (?:toi|bac|voi)|cap cuu/
      .source,
  'g',
)

const uncertain =
  /\b(?:hom qua|hom kia|tuan truoc|thang truoc|nam ngoai|nam kia|truoc day|hoi (?:xua|truoc|tre|nho)|ngay xua|bua (?:truoc|te|hom)|da het|(?<!meo |tim )het roi|het (?:han )?(?:bi )?(?:dau|kho tho|tuc|ngat)|neu|gia su|lo nhu|chang may|so bi)\b/

// “Từ hôm qua tới giờ”, “giờ vẫn đau”: bắt đầu từ trước nhưng đang còn.
const STILL =
  /\b(?:toi|den) (?:gio|nay|chu|bay gio)\b|\b(?:van|dang) (?:con )?(?:dau|kho|tuc|nhoi)\b/

const VAGUE = {
  test: (line) =>
    (uncertain.test(line) || /\b(?:doi khi|thinh thoang|lau lau)\b/.test(line)) &&
    !STILL.test(line),
}

// “Đau quá con ơi” mà chưa nói đau ở đâu, hoặc Speech to Text làm rơi mất chữ “ngực”.
const PAIN =
  /^(?:(?:bac|toi|tui|me|co|chu|ong|ba|con|chau|minh|oi|troi|khoan|da|dang|bi|thay|nay|gio|tu nhien|u|a|ui|cu|van)[, ]+)*(?:dau|tuc) (?:qua|lam|du|ghe|khung khiep|khong chiu|chiu khong)(?:[, ]+(?:qua|lam|du|troi|noi|duoc|khong|chiu|bac|toi|tui|co|con|chau|oi|a|roi|di|luon|ne|day|mat))*[.! ]*$/
const WHERE = 'Bác đau ở đâu ạ? Có phải bác đang đau ngực hay khó thở không ạ?'

const HEARD_BADLY =
  'Cháu nghe chưa rõ. Có phải bác đang khó thở, đau ngực hay cần giúp ngay không ạ?'
// Chỉ SmartBot cho là khẩn, luật không thấy dấu hiệu nào: hỏi cả người bệnh lẫn người gọi giúp.
export const CHECK_NOW =
  'Cháu hỏi lại cho chắc. Bác hay người bên cạnh có đang cần giúp khẩn cấp ngay lúc này không ạ?'
export const CHECK_CONTEXT =
  'Cháu hỏi lại cho chắc. Ngay lúc này bác hay người bên cạnh có đang bị như vậy không ạ?'
const DECEASED =
  /(?<!\p{L})(?:mất (?:vì|do|hồi|năm|lâu|từ)|(?:đã|rồi) mất(?! (?:ý thức|máu|cảm giác|tiếng|trí))|qua đời|lúc còn sống)(?!\p{L})/iu
// Mô hình phải chắc tới mức này thì lời còn ngờ mới được báo bác sĩ ngay.
const NEAR_SURE = 0.9
const WHY_DOUBT = {
  past: 'Lời kể có dấu hiệu nguy hiểm nhưng giống chuyện đã qua. Đang hỏi lại người bệnh.',
  negative: 'Lời kể có dấu hiệu nguy hiểm nhưng giống lời phủ định. Đang hỏi lại người bệnh.',
  improving: 'Người bệnh kể dấu hiệu nguy hiểm đã đỡ. Đang hỏi lại xem còn bị không.',
  hypothetical: 'Người bệnh hỏi về một dấu hiệu nguy hiểm. Đang hỏi lại có đang bị không.',
  idiom: 'Lời kể giống một lối nói ví von. Đang hỏi lại người bệnh.',
}
const ASK_OTHER = 'Ngay lúc này'
// Câu đã nói với người bệnh có thể được đổi “bác” thành “ông”, “cô”, “anh”.
const plainly = (s) =>
  s.toLowerCase().replace(/(?<!\p{L})(?:bác|ông|bà|cô|chú|anh|chị)(?!\p{L})(?! sĩ)/gu, 'bác')
export const EMERGENCY =
  'Nếu cần cấp cứu tại Việt Nam, bác hãy gọi ngay 115 hoặc nhờ người bên cạnh gọi. CareLoop chỉ mô phỏng báo khẩn, chưa gọi thay bác.'
const EMERGENCY_OTHER =
  'Nếu người đó cần cấp cứu, bác hãy gọi ngay 115 hoặc nhờ người bên cạnh gọi. CareLoop chỉ mô phỏng báo khẩn, chưa gọi thay bác.'
const speak = (who) => (/^(?:ổng|bả|ông|bà|người|hàng xóm)/.test(who) ? 'người đó' : who + ' bác')

const CHEST = /\bnguc\b/
const CALM =
  /\b(?:khong|chua|chang|het|khoi|bot|binh thuong|hoi xua|nam ngoai|nam truoc|thang truoc|chup|phim|quang|phau thuat|mo nguc)\b/

// Giục giúp thay cho tiếng “có”: “Nhanh lên con”, “Gọi giùm bác với”.
const URGE =
  /^(?:(?:dạ|ừ|ờ|con ơi|cháu ơi|trời ơi)[, ]+)*(?:(?:đang |rất |bác |tôi |tui )*cần(?! gì)|giúp|cứu|nhanh|mau|gấp|lẹ|gọi (?:giúp|giùm|dùm|hộ|cấp cứu|bác sĩ|người))(?!\p{L})(?!.*(?<!\p{L})(?:không|chưa|thôi|đâu)(?!\p{L}))/u
// “Còn mấy viên” là sắp hết thuốc. “Con ơi bác uống mấy viên” bỏ dấu cũng thành “con … vien” nhưng là
// chuyện khác hẳn, nên câu có dấu phải đúng chữ “còn”.
// Uống lộn, uống lố hay người khác uống hết thuốc là chuyện phải kiểm tra, không phải chuyện đếm thuốc.
const swallowed = (text) =>
  /(?<!\p{L})(?:lỡ|lộn|nhầm|trót|lố|quá liều)(?!\p{L})/iu.test(text.normalize('NFC')) ||
  (/(?<!\p{L})(?:uống|nuốt|nốc)(?!\p{L})/iu.test(text.normalize('NFC')) &&
    Boolean(otherAt(accented(text))))
const lowSupply = (text, line) =>
  /het thuoc|thieu thuoc|het sach thuoc|sap het thuoc|thuoc (?:sap |gan |da )?het/.test(line) ||
  (/con .*vien/.test(line) &&
    (isPlainAscii(text) || /(?<!\p{L})còn(?!\p{L}).*viên/iu.test(text.normalize('NFC'))))
const SEVERITY = { urgent: 2, unclear: 1 }
// “Leo dốc thở dốc, nghỉ là hết”, “cười muốn xỉu”: có dấu hiệu nhưng lời kể nói đã qua hoặc nói đùa.
// Không bỏ qua mà hỏi lại cho chắc.
const PASSED =
  /(?<!\p{L})(?:rồi thôi|(?:nghỉ|ngồi nghỉ|xoa|uống nước)(?: \S+){0,2} là (?:hết|đỡ|khỏe|khỏi)|cười (?:đau|muốn|quá|xỉu|té)|nói giỡn|nói đùa|từ (?:nhỏ|bé|hồi nhỏ)|bẩm sinh)(?!\p{L})/iu
// Synchronous only. Discard the result even when a turn fails. Never cache across calls.
let currentInspection
export function withInspection(text, run) {
  if (currentInspection?.text === text) return run()
  const outer = currentInspection
  currentInspection = { text }
  try {
    return run()
  } finally {
    currentInspection = outer
  }
}
export function inspect(text) {
  if (currentInspection && currentInspection.text === text)
    return (currentInspection.value ??= evaluateSpeech(text))
  return evaluateSpeech(text)
}
function evaluateSpeech(text) {
  const initial = inspectOriginal(text)
  if (initial.risk === 'urgent') return initial
  const signal = urgentSpeech(text)
  const found = signal && (signal.risk === 'urgent' || initial.risk === 'other') ? signal : initial
  // Luật nghe giống dấu hiệu khẩn nhưng chưa chắc, bộ phân loại đọc cả câu cũng cho là khẩn: hai căn
  // cứ riêng thì báo khẩn ngay, không chờ hỏi lại. Chỉ nâng mức, không bao giờ hạ. Chờ chuyên môn duyệt.
  if (found.risk === 'unclear' && found.heard && soundsUrgent(text))
    return { ...found, risk: 'urgent', symptoms: ['urgent_review'] }
  return found
}
function inspectOriginal(text) {
  let found = judge(text)
  if (found.risk !== 'urgent') {
    const variant = equivalentSpeech(text)
    if (variant !== text) {
      const matched = inspectOriginal(variant)
      if (matched.risk === 'urgent' || (matched.risk === 'unclear' && found.risk === 'other'))
        return matched
    }
  }
  // “Đau ngực từ hôm qua tới giờ” là đang đau, mốc “hôm qua” không biến nó thành chuyện cũ.
  if (found.risk === 'unclear' && SINCE.test(text)) {
    const ongoing = judge(text.replace(new RegExp(SINCE.source, 'giu'), ' '))
    if (ongoing.risk === 'urgent' && mentionsOf(text).some((m) => m.danger && isActive(m)))
      found = ongoing
  }
  if (found.risk !== 'urgent' || found.bp) return found
  // Luật bắt theo từ. Mọi dấu hiệu trong câu đều là chuyện cũ, lời phủ định hay câu hỏi thì không báo
  // khẩn ngay mà mở ca ưu tiên rồi hỏi lại. Không bao giờ bỏ qua, và người khác đang bị vẫn là khẩn.
  const doubt = doubtOf(text, found)
  return doubt ? { risk: 'unclear', symptoms: [], bp: null, doubt } : found
}
const mentionsOf = (text) => readMentions(normalizeSpeech(withoutThings(text)).text)
// “Uống hết cả vỉ” khác “uống hết vỉ rồi, mai mua thêm”.
const USED_UP = /(?<!\p{L})(?:uống|nuốt|nốc)(?: \p{L}+){0,3} hết(?!\p{L})/u
const ALL_AT_ONCE = /(?<!\p{L})(?:uống|nuốt|nốc)(?: hết)? (?:cả|nguyên|trọn)(?!\p{L})/u
const EMPTIED =
  /(?<!\p{L})(?:uống|nuốt|nốc)(?: \p{L}+)? (?:hết|cả|nguyên|trọn)(?: (?:cả|nguyên|trọn))? (?:vỉ|vị|vĩ|lọ|hộp|chai|hũ|nắm)(?!\p{L})/u
const NEVER_CALLED =
  /(?<!\p{L})(?:không|chưa|chẳng|nỏ|hổng)(?: (?:bao giờ|từng|hề|cần|phải|khi nào))+(?: \p{L}+){0,2} cấp cứu/iu
function doubtOf(text, found) {
  if (asksWhen(text)) return 'hypothetical'
  // Lời gọi cứu, gọi 115 và phím 5 thì luôn được tin.
  if (
    found.symptoms.some((s) => /cuu|yeu cau|phim 5/.test(s)) &&
    !/(?<!\p{L})(?:sơ cứu|(?:phải|đã|từng) (?:\p{L}+ ){1,2}cấp cứu)(?!\p{L})/iu.test(text) &&
    !hasIdiom(text)
  )
    return ''
  // “Chưa bao giờ phải gọi cấp cứu” là lời phủ định. “Chưa ai gọi cấp cứu” thì vẫn là cần giúp.
  if (NEVER_CALLED.test(text) && found.symptoms.every((s) => /cuu|yeu cau/.test(s)))
    return 'negative'
  const signs = mentionsOf(text).filter((m) => m.danger || m.symptom === 'headache')
  if (signs.length)
    return signs.some((m) => isActive(m) && m.course !== 'improving')
      ? ''
      : signs[0].hypothetical
        ? 'hypothetical'
        : signs[0].time === 'past'
          ? 'past'
          : signs[0].course === 'improving'
            ? 'improving'
            : 'negative'
  // “Trời nóng ngạt thở”, “cười đứt hơi”: bỏ lối nói ví von đi thì không còn dấu hiệu nào.
  return hasIdiom(text) && judge(withoutIdioms(text)).risk !== 'urgent' ? 'idiom' : ''
}
// Cách hiểu dùng chung cho mọi Agent: ai bị, bị lúc nào, có hay không, thật hay chỉ hỏi, nặng nhẹ,
// còn hay hết. primary là điều đáng lo nhất. Luật khẩn luôn thắng ngữ cảnh.
export function contextOf(text) {
  const { risk, who } = inspect(text)
  const mentions = mentionsOf(text)
  if (risk === 'urgent' && !mentions.some((m) => m.danger && isActive(m)))
    mentions.unshift({
      symptom: 'danger_sign',
      danger: true,
      subject: who ? 'other' : 'self',
      ...(who ? { who } : {}),
      time: 'current',
      polarity: 'positive',
      hypothetical: false,
      severity: 'severe',
      course: 'ongoing',
    })
  return { risk, primary: mentions[0] ?? null, mentions }
}
// Lời đáp cho câu “có còn bị như vậy không”: nói rõ là không, đã hết hoặc chỉ hỏi cho biết.
export const settles = (text) =>
  nothingNow({ mentions: mentionsOf(text) }) ||
  /^(?:da |u |o )*(?:khong|chua)\b(?! (?:biet|ro|noi|duoc|chiu))|\b(?:het|khoi|khoe) (?:lau )?roi\b|(?<!\b(?:co|bi|dau|dang|van)\b.*)\blau roi\b|\bhoi (?:cho biet|choi|thoi|vay)\b|\bchuyen (?:cu|hoi|nam|ngay xua)\b/.test(
    normalize(text),
  )
// Có nhắc triệu chứng nhưng không điều nào đang xảy ra.
export const nothingNow = ({ mentions }) => mentions.length > 0 && !mentions.some(isActive)
function judge(text) {
  text = withoutThings(text)
  const line = normalize(text)
  if (PAIN.test(line)) return { risk: 'unclear', symptoms: [] }
  // Xét câu gốc trước rồi xét lại câu đã chuẩn hóa. Lấy kết quả nặng hơn, nên chuẩn hóa chỉ
  // thêm được cảnh báo, không gỡ được cảnh báo của câu gốc.
  let found = detect(text, line)
  if (found.risk !== 'urgent') {
    const clean = normalizeSpeech(text)
    const again = clean.changes.length ? detect(clean.text, normalize(clean.text)) : found
    if ((SEVERITY[again.risk] || 0) > (SEVERITY[found.risk] || 0)) found = again
  }
  if (found.risk === 'urgent' && !found.bp && PASSED.test(text.normalize('NFC')))
    found = { risk: 'unclear', symptoms: [] }
  // “Ba tôi uống hết vỉ thuốc rồi”: có thể là hết thuốc, cũng có thể là quá liều. Hỏi lại cho chắc.
  if (found.risk === 'other' && /(?<!\p{L})(?:uống|nuốt|nốc)(?!\p{L})/u.test(accented(text))) {
    const who = otherAt(accented(text))
    const emptied = EMPTIED.test(accented(text))
    if (
      (who && (emptied || USED_UP.test(accented(text)))) ||
      (emptied && ALL_AT_ONCE.test(accented(text)))
    )
      return { risk: 'unclear', symptoms: [], ...(who ? { who } : {}) }
  }
  // Không thấy gì thì thử lại theo những cách Speech to Text hay nghe nhầm.
  if (found.risk === 'other') {
    const guess = misheard(text)
    const who = guess && otherAt(accented(text))
    if (guess) return guess.risk === 'urgent' ? about(who, text, { ...guess, bp: null }) : { ...guess, ...(who ? { who } : {}) } // prettier-ignore
  }
  // Nhắc tới ngực mà chưa rõ chuyện gì, có thể do nghe nhầm: hỏi lại chứ không bỏ qua.
  return found.risk === 'other' && CHEST.test(line) && !CALM.test(line) && !/đỡ/i.test(text)
    ? { risk: 'unclear', symptoms: [] }
    : found
}
// Cùng độ dài với normalize(text) nhưng còn dấu, nên vị trí trong hai chuỗi khớp nhau.
const accented = (text) => dialect(text).toLowerCase().normalize('NFC').trim()
// Dấu hiệu của người khác chỉ tính là khẩn khi đang xảy ra. Chưa rõ thì hỏi lại về người đó.
function about(who, text, found) {
  if (!who || found.risk !== 'urgent') return found
  return otherWhen(accented(text)) === 'now'
    ? { ...found, who }
    : { risk: 'unclear', symptoms: [], bp: found.bp ?? null, who }
}
function detect(text, line) {
  const raw = accented(text)
  if (line === '5') return { risk: 'urgent', symptoms: ['phim 5'] }
  // Lệnh gọi khẩn và lời người bên cạnh báo mất phản hồi có thể đến trước xác minh.
  const request =
    /^(?:115|mot mot nam)[.! ]*$/.test(line) ||
    /\b(?:goi|keu) (?:ngay |gap |gium |giup |cho |ho |toi |bac |co |chu |xe )*(?:115|mot mot nam|xe cuu thuong)\b/.test(
      line,
    )
  const collapse =
    /\b(mat y thuc|lim di|goi (?:hoai |mai )?khong (?:tinh|dap|tra loi|day|nghe)|nga quy|khong (?:con )?phan ung|dang noi .*ngat|goi mai .*khong dap|vua (?:bi )?(?:ngat|bat tinh)|(?:me|ma|ba|bo|ong|cha|chong|vo|con|em|anh|chi|chau|nha|ong nha|ba nha) (?:toi|tui|bac|minh) (?:dang |moi |vua |bi |tu nhien )*(?:bat tinh|ngat xiu|ngat|hon me|co giat))\b/.test(
      line,
    )
  const danger =
    /\b(?:dau|nhuc) dau\b/.test(line) &&
    /du doi|dot ngot|bua bo|noi kho|kho noi|noi khong ro|yeu (?:mot ben|tay|chan)|lu lan|mat thi luc|khong nhin thay|cung co|dap dau|khung khiep/.test(
      line,
    )
  if (request || collapse || danger || /\b(?:len con dau tim|nhoi mau co tim cap)\b/.test(line)) {
    if (
      /\b(?:hom qua|truoc day|tuan truoc|da khoi|nam ngoai|gia su|neu|khong (?:can )?goi|dung goi|(?:khong|chua) (?:he )?(?:bi )?(?:ngat|bat tinh|dau dau|mat y thuc|lim di)|da tinh lai|khong du doi)\b/.test(
        line,
      ) &&
      !/\b(?:nhung|bay gio|hien gio|luc nay)\b/.test(line)
    ) {
      if (!chestPain.test(line) && !/\b(?:kho tho|khong tho noi)\b/.test(line))
        return { risk: 'unclear', symptoms: [] }
    } else {
      const found = {
        risk: 'urgent',
        symptoms: [
          collapse ? 'bat tinh' : danger ? 'dau dau co dau hieu khan' : 'yeu cau ho tro khan',
        ],
      }
      // Gọi 115 hoặc báo bất tỉnh thì luôn khẩn, chỉ ghi thêm là của ai.
      const who = otherAt(raw)
      return request || collapse ? { ...found, ...(who ? { who } : {}) } : about(who, text, found)
    }
  }
  const bp = parseBloodPressure(text)
  if (
    bp &&
    (bp.sys >= 180 || bp.sys <= 80 || (bp.dia !== null && (bp.dia >= 120 || bp.dia <= 50))) &&
    !uncertain.test(line) &&
    !/\b(?:khong phai|chua do)\b/.test(line)
  ) {
    return { risk: 'urgent', symptoms: ['huyet ap nguy kich'], bp }
  }
  const symptoms = []
  let result = 'other'
  let self = false
  let other = ''
  let from = 0
  // Xét từng cụm để “không đau ngực nhưng khó thở” vẫn bật cảnh báo.
  for (const part of line.split(
    /[,.!?;]|\b(?:nhung|ma|tuy nhien|con toi thi|con bac thi|gio thi)\b/,
  )) {
    const start = line.indexOf(part, from)
    from = start + part.length
    let last = 0,
      prevNegated = false
    for (const m of part.matchAll(warning)) {
      const before = part.slice(last, m.index)
      last = m.index + m[0].length
      if (uncertain.test(part) || (/khong (?:con )?$/.test(before) && /\bnua\b/.test(part))) {
        result = 'unclear'
        prevNegated = false
      } else if (
        // “Mồm không méo”: chữ phủ định nằm ngay trong cụm.
        /^(?:mieng|mom|mat|moi)\b.*\b(?:khong|chua)\b.*\b(?:meo|lech|xech|xe)$/.test(m[0]) ||
        // “Không cần gọi cấp cứu”, “khỏi kêu cấp cứu”. “Không gọi được cấp cứu” thì vẫn là khẩn.
        (/cap cuu/.test(m[0]) &&
          /(?:khong|chua|chang) (?:can|phai)(?: phai)?(?: goi| keu)?(?: xe)?\s*$|\bkhoi (?:can |phai )?(?:goi|keu)(?: xe)?\s*$/.test(
            before,
          )) ||
        // “Có ngất đâu”.
        (/\bco(?: bi)?\s*$/.test(before) &&
          /^ đâu(?! (?:đó|đấy))/.test(raw.slice(start + m.index + m[0].length))) ||
        /(?:khong|chua|chang|ko)(?: he| bi| thay| co| con| tung| bao gio| khi mo| khi nao| lan nao| thay bi| con thay)*\s*$/.test(
          before,
        ) ||
        (prevNegated && /^\s*(?:hay|hoac|va|cung|kiem)(?:\s+(?:bi|co|thay))?\s*$/.test(before))
      ) {
        if (result === 'other') result = 'negative'
        prevNegated = true
      } else {
        prevNegated = false
        symptoms.push(m[0])
        const who = otherAt(raw, start + m.index + m[0].length)
        if (who) other = who
        else self = true
      }
    }
  }
  // Câu kể khác mẫu có sẵn: ghép bộ phận với bất thường để không bỏ sót.
  if (!symptoms.length && result !== 'negative') {
    const more = dangers(dialect(text), (said, at) => {
      const who = otherAt(said, at)
      if (who) other = who
      else self = true
    })
    // Người nhà gọi không tỉnh thì khẩn dù chuyện xảy ra với ai.
    const who = self ? '' : other
    if (more.includes('bat tinh'))
      return { risk: 'urgent', symptoms: more, bp, ...(who ? { who } : {}) }
    if (more.length && result === 'other' && !VAGUE.test(line))
      return about(who, text, { risk: 'urgent', symptoms: more, bp })
    if (more.length) return { risk: 'unclear', symptoms: [], bp }
  }
  // Có dấu hiệu nào là của chính người bệnh thì tính theo người bệnh.
  return about(self ? '' : other, text, {
    risk: symptoms.length ? 'urgent' : result,
    symptoms,
    bp,
  })
}

export const screen = (text) => inspect(text).risk

const WORD_NUMBERS = {
  khong: 0,
  mot: 1,
  hai: 2,
  ba: 3,
  bon: 4,
  tu: 4,
  nam: 5,
  lam: 5,
  sau: 6,
  bay: 7,
  tam: 8,
  chin: 9,
  muoi: 10,
  chuc: 10,
}

export function parsePillCount(line) {
  const digit = line.match(/\b(\d+)\s*vien\b/)
  if (digit) return Number(digit[1])
  const tens = line.match(
    /\b(hai|ba|bon|nam|sau|bay|tam|chin)\s+muoi(?:\s+(mot|hai|ba|bon|tu|lam|nam|sau|bay|tam|chin))?\s*vien\b/,
  )
  if (tens) return WORD_NUMBERS[tens[1]] * 10 + (tens[2] ? WORD_NUMBERS[tens[2]] : 0)
  const teens = line.match(/\bmuoi\s+(mot|hai|ba|bon|tu|lam|nam|sau|bay|tam|chin)\s*vien\b/)
  if (teens) return 10 + WORD_NUMBERS[teens[1]]
  const single = line.match(/\b(khong|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|chuc)\s*vien\b/)
  if (single) return WORD_NUMBERS[single[1]]
  if (/\bhet sach|khong con vien nao\b/.test(line)) return 0
  return null
}

export function urgentIssue(text) {
  const { symptoms, bp, who } = inspect(text)
  return forOther(who, classifyUrgentIssue(symptoms, bp))
}
function classifyUrgentIssue(symptoms, bp) {
  if (symptoms.includes('urgent_review')) return 'Tín hiệu khẩn cần nhân viên xác minh ngay'
  if (symptoms.includes('huyet ap nguy kich') && bp)
    return bp.dia === null
      ? `Cảnh báo huyết áp (chỉ nghe được ${bp.sys} mmHg)`
      : `Cơn huyết áp nguy kịch (${bp.sys}/${bp.dia} mmHg)`
  if (symptoms.includes('yeu cau ho tro khan')) return 'Yêu cầu hỗ trợ khẩn'
  if (symptoms.includes('dau dau co dau hieu khan')) return 'Đau đầu kèm dấu hiệu khẩn'
  if (symptoms.includes('phan ve')) return 'Nghi phản vệ, nghẹt đường thở'
  if (symptoms.includes('y dinh tu hai')) return 'Có lời nói muốn tự hại'
  if (symptoms.includes('uong qua lieu')) return 'Nghi uống thuốc quá liều hoặc ngộ độc'
  if (symptoms.includes('ha duong huyet')) return 'Nghi hạ đường huyết'
  if (symptoms.includes('dau bung du doi')) return 'Đau bụng dữ dội'
  const chest = symptoms.some((x) => /nguc|xuong uc|\btim\b(?! tai)/.test(x))
  const breathing = symptoms.some((x) => /tho|\bhit\b|\bhoi\b|ngop/.test(x))
  const stroke = symptoms.some((x) => /meo|lech|liet|yeu|noi |\b(?:tay|chan|mat)\b/.test(x))
  const bleed = symptoms.some((x) => x.includes('mau'))
  const fall = symptoms.some((x) => /\b(?:nga|day)\b/.test(x))
  const syncope = symptoms.some((x) => /ngat|bat tinh|co giat|tim tai/.test(x))
  if (chest && breathing) return 'Đau ngực, khó thở'
  if (stroke) return 'Nghi ngờ dấu hiệu đột quỵ'
  if (bleed) return 'Xuất huyết cấp cần xử trí'
  if (syncope) return 'Ngất xỉu / rối loạn tri giác'
  if (fall) return 'Té ngã chấn thương nặng'
  if (breathing) return 'Khó thở'
  if (chest) return 'Đau tức ngực'
  return 'Yêu cầu hỗ trợ khẩn'
}

// Only an unambiguous self-report can become a draft. No value is saved automatically.
export function spokenMeasure(text) {
  const sentence = normalize(text)
    .replace(/[.!?]+$/, '')
    .trim()
  const weight = sentence.match(
    /^(?:(?:hom nay|sang nay) )?(?:bac|toi|chu|co) (?:nang|can duoc|can nang) (\d{1,3}(?:[.,]\d{1,2})?)\s*(?:kg|ky|kilo)(?: a)?$/,
  )
  const sleep = sentence.match(
    /^(?:(?:dem qua|toi qua) )?(?:bac|toi|chu|co) ngu (?:duoc )?(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:gio|tieng)(?: a)?$/,
  )
  if (!weight && !sleep) return null
  const value = Number((weight || sleep)[1].replace(',', '.'))
  if (weight && value > 0 && value <= 500) return { key: 'weightKg', value, unit: 'kg' }
  if (sleep && value >= 0 && value <= 24) return { key: 'sleepHours', value, unit: 'giờ' }
  return null
}

export function step(
  call,
  person,
  text,
  assessment = null,
  readingStatus = null,
  medicineCallback = false,
) {
  const callbackPrompt = medicineCallback
    ? 'Bác đã nhận được thuốc trước ngày tái khám chưa ạ?'
    : callback
  const line = normalize(text)
  const { risk, symptoms, bp, who, heard, doubt } = inspect(text)
  const open = (issue, priority = 2, detail = '') => ({
    phase: 'case',
    issue,
    priority,
    detail,
    reply:
      priority === 0
        ? who
          ? EMERGENCY_OTHER
          : EMERGENCY
        : 'Cháu đã ghi nhận để bác sĩ kiểm tra và liên hệ lại với bác ạ.',
  })
  if (risk === 'urgent') {
    const issue = classifyUrgentIssue(symptoms, bp)
    // Chưa xác minh thì người đang nói có thể là người nhà, và “mẹ tôi” có thể chính là người bệnh.
    if (call.phase === 'verify')
      return open(
        issue,
        0,
        'Chưa xác minh người nghe' + (who ? `. Người nói đang kể về ${who}, cần hỏi rõ là ai` : ''),
      )
    return open(
      forOther(who, issue),
      0,
      who ? `Người đang bị là ${who}, không phải người bệnh trong hồ sơ.` : '',
    )
  }
  if (call.phase === 'verify') {
    // A family member may know the year. Do not release the clinical prompt.
    if (
      /\b(nghe (may )?(ho|thay)|nham so|khong phai (toi|nguoi dang ky)|toi la (nguoi nha|hang xom|con|chau|vo|chong)|bac ay|me toi|bo toi|ba toi)\b/.test(
        line,
      )
    ) {
      return { phase: 'failed', reply: 'Cháu cảm ơn. Cháu xin phép liên hệ lại vào dịp khác ạ.' }
    }
    if (line.match(/\b\d{4}\b/)?.[0] !== String(person.year)) {
      return call.failures
        ? { phase: 'failed', reply: 'Cháu xin phép gặp đúng người đã đăng ký vào dịp khác ạ.' }
        : {
            phase: 'verify',
            failures: 1,
            reply: 'Cháu chưa xác minh được. Bác nhắc lại năm sinh giúp cháu nhé.',
          }
    }
    return call.parent
      ? { phase: 'callback', reply: callbackPrompt }
      : { phase: 'ask', reply: question }
  }
  if (assessment === 'urgent')
    return open('Cảnh báo từ mô hình', 0, 'Cần người trực kiểm tra lời kể gốc.')
  if (bp?.dia === null) {
    if (call.turns?.at(-1)?.text?.includes('cả hai số'))
      return open('Cần đối chiếu số đo chưa đầy đủ', 1)
    return {
      phase: call.phase,
      reply: 'Cháu chỉ nghe được một số. Bác đọc lại cả hai số trên máy đo giúp cháu được không ạ?',
    }
  }
  // Kể về người đã mất thì không hỏi người đó có đang bị không.
  if (call.phase === 'ask' && risk !== 'urgent' && DECEASED.test(text)) {
    const mentions = mentionsOf(text)
    if (nothingNow({ mentions }) && mentions.every((m) => m.subject === 'other'))
      return {
        phase: 'ask',
        reply: 'Dạ, cháu đã ghi nhận. Còn bác hôm nay thấy trong người thế nào ạ?',
      }
  }
  const lastLine = call.phase === 'clarify' ? call.turns.findLast((t) => t.by === 'bot')?.text : ''
  // probe: đang chờ người bệnh xác nhận có khẩn không, bác sĩ đã có ca ưu tiên.
  const askedAgain = call.phase === 'clarify' && Boolean(call.turns.at(-1)?.probe)
  // calm: lời kể là chuyện cũ, lời phủ định hay câu hỏi, đang hỏi lại mà chưa cần mở ca.
  const askedCalm = call.phase === 'clarify' && Boolean(call.turns.at(-1)?.calm)
  const askedWhere =
    askedAgain || askedCalm || (lastLine && plainly(lastLine).includes(plainly(WHERE)))
  if (
    (!askedWhere && (assessment === 'unclear' || risk === 'unclear')) ||
    (/dep.*chat|chat.*dep|bi te\b|hoi nang chan|chan nang/.test(line) && call.phase !== 'clarify')
  ) {
    if (call.phase === 'clarify')
      return open(PAIN.test(line) ? 'Đau nhiều, chưa rõ chỗ đau' : 'Cần xác minh lời kể', 1)
    // Nghi nghe nhầm một dấu hiệu khẩn: báo bác sĩ ngay, rồi mới hỏi lại một câu ngắn.
    if (heard)
      return {
        phase: 'clarify',
        probe: true,
        reply: who ? CHECK_NOW : HEARD_BADLY,
        report: open('Cần xác minh lời kể', 1, 'Lời nghe được giống một dấu hiệu khẩn nhưng chưa chắc.'), // prettier-ignore
      }
    if (doubt)
      return {
        phase: 'clarify',
        probe: doubt,
        reply: CHECK_CONTEXT,
        report: open('Cần xác minh lời kể', 1, WHY_DOUBT[doubt]),
      }
    const mentions = mentionsOf(text)
    // Luật còn ngờ mà mô hình trên máy chủ rất chắc là khẩn: báo bác sĩ ngay, câu hỏi giữ nguyên.
    // Chỉ nâng mức báo. Lời phủ định, chuyện đã qua và chuyện giả định không tính.
    const sure = call.phase === 'ask' && !nothingNow({ mentions }) && guess(normalizeSpeech(text).text).urgent >= NEAR_SURE // prettier-ignore
    const notice = sure ? { report: open('Cần xác minh lời kể · Máy chủ nghi khẩn', 1, 'Luật chưa chắc, mô hình trên máy chủ nghi là dấu hiệu khẩn. Đang hỏi lại.') } : {} // prettier-ignore
    if (PAIN.test(line) || (screen(text) === 'unclear' && detect(text, line).risk === 'other'))
      return { phase: 'clarify', reply: WHERE, ...notice }
    if (risk === 'unclear' && nothingNow({ mentions })) {
      const [first] = mentions
      if (first.hypothetical || first.subject === 'self')
        return {
          phase: 'clarify',
          calm: first.hypothetical ? 'hypothetical' : 'story',
          reply: first.hypothetical
            ? 'Dạ, bác hỏi cho biết thôi hay ngay lúc này bác đang bị như vậy ạ?'
            : 'Dạ, cháu ghi nhận. Ngay lúc này bác có còn bị như vậy không ạ?',
        }
      return {
        phase: 'clarify',
        reply: `${ASK_OTHER} ${speak(first.who)} có đang bị như vậy không ạ?`,
      }
    }
    if (who)
      return {
        phase: 'clarify',
        reply: `${ASK_OTHER} ${speak(who)} có đang bị như vậy không ạ?`,
        ...notice,
      }
    return {
      phase: 'clarify',
      reply:
        line.includes('dep') || line.includes('chan')
          ? 'Bác thấy chân mình sưng lên hay do đôi dép chật ạ?'
          : 'Điều đó đang xảy ra với chính bác ngay lúc này phải không ạ?',
      ...notice,
    }
  }
  if (call.phase === 'clarify') {
    const kind = call.turns.at(-1)?.calm || call.turns.at(-1)?.probe
    if ((askedAgain || askedCalm) && settles(text))
      return {
        phase: call.parent ? 'callback' : 'ask',
        reply: call.parent
          ? callbackPrompt
          : kind === 'hypothetical'
            ? 'Dạ, lúc nào bị như vậy thì bác gọi 115 ngay nhé. Còn hôm nay bác thấy trong người thế nào ạ?'
            : 'Dạ, cháu đã ghi nhận. Bác nói lại giúp cháu hôm nay bác thấy trong người thế nào ạ?',
      }
    if (askedAgain && URGE.test(accented(text))) return open('Xác nhận dấu hiệu khẩn', 0)
    if (askedWhere)
      return /^(?:da |u |o )*(?:dung|co|phai|vang|u|da)\b(?! khong)|\bnguc\b|kho tho|\b(?:dang|van|con|lai) (?:bi|dau)\b/.test(
        line,
      ) && !/\bkhong\b/.test(line)
        ? open('Xác nhận dấu hiệu khẩn', 0)
        : open(
            askedAgain || askedCalm ? 'Cần xác minh lời kể' : 'Đau nhiều, cần bác sĩ hỏi thêm',
            1,
          )
    // Hỏi lại lần nữa thì câu hỏi gốc nằm ở asked, lời kể ban đầu nằm ở about.
    const last = call.turns.at(-1)
    if ((last.asked || last.text).startsWith(ASK_OTHER)) {
      // Chỉ bỏ qua khi nghe rõ là không hoặc đã qua. Trả lời lửng lơ thì vẫn báo khẩn cho an toàn.
      const over =
        /^(?:da |u |o )*(?:khong|chua|het|do|khoi)\b(?! (?:biet|ro|chac|nho|do))/.test(line) ||
        /\b(?:het|do|khoi|khoe|on) (?:roi|han)\b|\bkhong sao\b|\bbinh thuong\b/.test(line) ||
        otherWhen(accented(text)) === 'past' ||
        /\b(?:mat|qua doi) (?:lau )?roi\b|(?<!\b(?:co|bi|dau|dang|van)\b.*)\blau roi\b/.test(line)
      if (!over) {
        const named = inspect(last.about ?? call.turns.at(-2)?.text ?? '').who
        return {
          ...open(forOther(named || 'người khác', 'Xác nhận dấu hiệu khẩn'), 0),
          reply: EMERGENCY_OTHER,
        }
      }
      return {
        phase: call.parent ? 'callback' : 'ask',
        reply: call.parent
          ? callbackPrompt
          : 'Dạ, cháu đã ghi nhận. Còn bác hôm nay thấy trong người thế nào ạ?',
      }
    }
    if (
      /^(dung|co|phai|vang|u|dang bi)\b/.test(line) &&
      /nguc|xuong uc|kho tho|cap cuu|meo mieng|ngat|115|bat tinh|mat y thuc|dau dau|lim di/.test(
        // Nếu vừa phải nhắc lại câu hỏi thì vẫn xét câu đã khiến trợ lý hỏi xác minh.
        normalize(call.turns.at(-1)?.about ?? call.turns.at(-2)?.text ?? ''),
      )
    )
      return open('Xác nhận dấu hiệu khẩn', 0)
    if (/dep moi|do dep|chi la dep|khong sung|khong phai|het lau roi/.test(line))
      return {
        phase: call.parent ? 'callback' : 'ask',
        reply: call.parent
          ? callbackPrompt
          : 'Dạ, cháu đã ghi nhận. Bác còn cần hỗ trợ gì nữa không ạ?',
      }
    return open(/sung|phu/.test(line) ? 'Chân sưng bất thường' : 'Cần xác minh lời kể', 1)
  }
  if (call.phase === 'callback') {
    const yes = medicineCallback
      ? /^(?:vang[, ]+)?(?:(?:toi|bac) )?(?:da )?(?:nhan duoc|nhan|co|lay duoc) thuoc(?: roi)?(?: a)?[.! ]*$/.test(
          line,
        )
      : /^(?:vang[, ]+)?(?:(?:toi|bac) )?(?:da duoc (?:ho tro|giup)|da nhan duoc (?:thuoc|su ho tro)|da co thuoc|co roi|co|roi|duoc ho tro roi)(?: roi)?(?: a)?[.! ]*$/.test(
          line,
        )
    const no = /chua|khong|chang|nhung|van con/.test(line)
    if (!yes && !no)
      return {
        phase: 'callback',
        reply: medicineCallback
          ? callbackPrompt
          : 'Bác xác nhận giúp cháu là đã được hỗ trợ hay chưa ạ?',
      }
    return no
      ? { phase: 'pending', reply: 'Cháu sẽ chuyển lại cho bác sĩ tiếp tục hỗ trợ bác.' }
      : { phase: 'confirmed', reply: 'Cảm ơn bác đã xác nhận. Cháu xin phép kết thúc cuộc gọi ạ.' }
  }
  if (call.phase === 'count' || (lowSupply(text, line) && !swallowed(text))) {
    if (call.phase !== 'count')
      return {
        phase: 'count',
        reply: 'Bác đếm lại và đọc giúp cháu tên trên vỉ cùng số viên còn lại nhé.',
      }
    const n = parsePillCount(line)
    if (
      n === null ||
      !line.includes(normalize(person.med)) ||
      n > 1000 ||
      /khong ro|khong nho/.test(line)
    )
      return open('Cần đối chiếu đơn thuốc', 1, 'Chưa xác nhận được tên thuốc hoặc số viên.')
    if (person.dispensed && n > person.dispensed) {
      return open(
        'Cần đối chiếu đơn thuốc',
        1,
        `Số viên bác đếm (${n} viên) nhiều hơn lượng cấp gần nhất (${person.dispensed} viên).`,
      )
    }
    const days = Math.floor(n / person.daily)
    const detail =
      n +
      ' viên ' +
      person.med +
      ' đủ khoảng ' +
      days +
      ' ngày theo đơn mẫu. Còn ' +
      person.days +
      ' ngày đến lịch hẹn.'
    if (days < person.days) return open('Sắp hết thuốc', 1, detail)
    return {
      phase: 'ask',
      reply: 'Cháu đã ghi lại số viên để phòng khám đối chiếu. Bác còn cần hỗ trợ gì không ạ?',
    }
  }
  if (bp && readingStatus) {
    if (readingStatus.status === 'threshold') {
      return open(
        'Huyết áp vượt ngưỡng theo dõi',
        1,
        `Số đo mới ${bp.sys}/${bp.dia} mmHg vượt ngưỡng bác sĩ duyệt${readingStatus.baseline ? ` (mốc riêng ${readingStatus.baseline.sys}/${readingStatus.baseline.dia} mmHg)` : ''}.`,
      )
    }
    if (readingStatus.status === 'drift') {
      return open(
        'Xu hướng huyết áp lệch mốc (CUSUM)',
        1,
        `Số đo ${bp.sys}/${bp.dia} mmHg tích lũy độ lệch CUSUM ${readingStatus.cusum}/${readingStatus.threshold} so với mốc riêng ${readingStatus.baseline.sys}/${readingStatus.baseline.dia} mmHg.`,
      )
    }
    return {
      phase: 'ask',
      reply: `Cháu đã ghi lại huyết áp ${bp.sys}/${bp.dia} mmHg trong mức theo dõi của bác. Bác có thấy triệu chứng gì khác không ạ?`,
    }
  }
  if (/tang \d+(?:[.,]\d+)?\s*(?:ky|kg)|tang can nhanh|ke cao goi|phai ngoi moi tho/.test(line)) {
    return open(
      'Cảnh báo ứ dịch / tăng cân nhanh',
      1,
      'Dấu hiệu tăng cân nhanh hoặc khó thở khi nằm đầu thấp — cần bác sĩ kiểm tra sớm.',
    )
  }
  if (call.phase === 'ask') {
    const observation = spokenMeasure(text)
    if (observation)
      return {
        phase: 'ask',
        observation,
        reply:
          'Cháu nghe được ' +
          String(observation.value).replace('.', ',') +
          ' ' +
          observation.unit +
          '. Cháu sẽ để nhân viên đối chiếu. Bác còn cần hỗ trợ gì khác không ạ?',
      }
  }
  if (/tai kham|lich hen/.test(line)) return open('Hỗ trợ tái khám')
  if (/quen.*thuoc/.test(line)) return open('Quên uống thuốc', 1)
  if (
    /^(khong( a)?|het roi|binh thuong|khong can gi|khong con gi)[.! ]*$/.test(line) ||
    WELL.test(line) ||
    (risk === 'negative' &&
      /^(?:bac|toi|chau|khong|chua|chang|co|he|thay|bi|cung|dau|nguc|kho|tho|va|a|[,.! ])+$/.test(
        line,
      ))
  )
    return { phase: 'done', reply: 'Cảm ơn bác đã chia sẻ. Cháu xin phép kết thúc cuộc gọi ạ.' }
  if (/chong mat/.test(line)) return open('Chóng mặt', 1)
  return open('Cần kiểm tra lời kể', 1)
}

// Kiểm tra nhãn SmartBot có khớp với lời vừa nói và câu vừa hỏi không, trước khi cuộc gọi dùng nhãn.
// SmartBot chỉ nhận lời đáp, không biết câu hỏi và không trả độ tin cậy, nên nhãn chỉ là gợi ý.
// Nhãn không có căn cứ trong lời nói thì hỏi lại người bệnh.
import { isPlainAscii, normalizeSpeech } from './speech-normalizer.js'

const has = (s) => new RegExp(`(?<!\\p{L})(?:${s})(?!\\p{L})`, 'u')
// Dấu vết của tình huống khẩn. Cố ý rộng: không tự báo khẩn, chỉ để tin nhãn khẩn và bỏ nhãn bình thường.
const DANGER = has(
  'thở|ngộp|nghẹn|ngất|xỉu|lịm|máu|liệt|xụi|giật|ngã|té|cứu|115|méo|lệch|tím|tê|ngực|tim|lưỡi|mắt|đau|nhức|nôn|ói|mửa|sốt|đột ngột|đột nhiên|bỗng|tự nhiên|tự dưng|dữ dội|khủng khiếp|không (?:\\p{L}+ ){0,2}(?:nổi|dậy|tỉnh|cử động|nhúc nhích)|(?:gọi|kêu|lay)(?: \\p{L}+){0,4} không|(?:cả|nguyên) (?:vỉ|lọ|hộp|nắm|hũ|chai)',
)
// Dấu vết nặng. Nhãn lời đáp ngắn, kể cả “đồng ý” hay “vẫn vậy”, không được dùng cho câu có các chữ này.
const ACUTE = has(
  'ngộp|ngột|ngạt|ngất|xỉu|lịm|liệt|xụi|co giật|lên cơn|cứu|115|méo|tím|máu|gục|mềm nhũn|đột ngột|đột nhiên|bỗng|dữ dội|khủng khiếp|nguy|sắp chết|không (?:\\p{L}+ ){0,2}(?:nổi|dậy|tỉnh|cử động|nhúc nhích)|(?:cả|nguyên) (?:vỉ|vị|lọ|hộp|nắm|hũ|chai|bình)',
)
// Việc thường ngày. Nhãn khẩn mặc định được tin, chỉ hỏi lại khi lời nói là chuyện trong nhà.
const EVERYDAY = has(
  'nấu|nồi|cơm|cháo|canh|bếp|ăn|rửa|giặt|quét|phơi|dọn|chợ|vườn|tưới|gà|chó|mèo|tivi|đài|quạt|trà|bánh|đón cháu|trông cháu|đi chơi|ngủ dậy',
)
const HEARING = has('nghe|nói lại|nhắc|to lên|lớn lên|rè')
const DOUBT = has(
  'nhớ|quên|chắc|hình như|không biết|không rõ|lẫn|lú|có khi|phân vân|khó nói|chịu(?! (?:uống|khó|đau|nổi))',
)
// “Quên uống thuốc”, “quên mất, chưa uống” là chưa uống. “Quên uống hay chưa” là không nhớ.
const MISSED = has(
  'quên(?: mất| béng| khuấy)?(?: không| chưa)? (?:uống|thuốc)|chưa (?:kịp |hề |có )?(?:uống|dùng)',
)
const WHETHER = has('hay|chưa nữa|rồi chưa|có uống')
const WAIT = has('khoan|chờ|đợi|từ từ|giữ máy|dừng|nghỉ|đã|chút|lát|tí|tý|tạm')
const LATER = has(
  'ăn|cơm|cháo|phở|bữa|nấu|uống|trưa|chiều|tối|để dành|lát nữa|tí nữa|chút nữa|tý nữa',
)
const GONE = has('hết|khỏi|dứt|không còn')
const STILL = has('chưa|vẫn|đỡ|bớt|hết (?:cách|chịu|thuốc)')
const EASED = has('đỡ|bớt|giảm|nhẹ')
const SAME = has('vẫn|như|vậy|hoài|không|chưa|chẳng|chả|y|cứ|cũng')
const COMPLAINT = has(
  'đau|nhức|mỏi|mệt|choáng|quay|tê|sưng|khó|yếu|lệch|ói|nôn|mờ|run|nóng|sốt|ngứa|ho|nặng|mắt|tay|chân|miệng|lưỡi|ngực|đầu|lưng|bụng',
)
const DENIED = /(?<!\p{L})(?:không|chưa|hết|khỏi|chẳng|chả)(?: \p{L}+){1,3}/gu
// Nhãn mở một việc cụ thể thì lời nói phải nhắc tới việc đó.
const TOPIC = {
  medicine: has('thuốc|viên|vỉ|toa|đơn'),
  dose: has('thuốc|viên|liều|uống'),
  appointment: has('khám|hẹn|lịch|viện|phòng khám|bác sĩ|ngày'),
  missed_call: has('gọi|nhỡ|lỡ|máy|chuông|số'),
  stable: has('khỏe|khoẻ|ổn|bình thường|không sao|tốt|vui|thoải mái|dễ chịu'),
  human: has('bác sĩ|bác sỹ|điều dưỡng|y tá|nhân viên|người|gặp|phòng khám'),
}
const HELLO = has('chào|alo|a lô|xin chào')
// “Nhắc mỏi hai vai” không phải xin nhắc lại.
const AGAIN = has('nghe|nói|hỏi|nhắc (?:lại|giùm|giúp|câu)|lại|to lên|lớn lên|chậm|rè|gì|hả|hử|sao')
const TAKEN = has('uống (?:rồi|xong)|đã uống')
// Nhãn coi như không có gì nghiêm trọng.
const CALM = new Set(['xin_chao', 'identity', ...Object.keys(TOPIC)])
// Trả nhãn được dùng, 'unclear' khi phải hỏi lại, 'check_emergency' khi nhãn khẩn không có căn cứ.
export function fitLabel(intent, raw, aboutMedicine = false) {
  const text = normalizeSpeech(raw).text.toLowerCase()
  // Chữ gõ không dấu thì không đủ căn cứ để bác nhãn khẩn.
  if (intent === 'emergency' || intent === 'unresponsive') {
    if (isPlainAscii(text) || DANGER.test(text)) return intent
    if (HEARING.test(text)) return 'repeat'
    return EVERYDAY.test(text) ? 'check_emergency' : intent
  }
  if (isPlainAscii(text)) return intent
  // Lời nói có dấu hiệu nguy hiểm thì không đi theo nhãn bình thường, để bộ luật hỏi lại và báo bác sĩ.
  if (CALM.has(intent) && DANGER.test(text)) return 'unknown'
  if (intent !== 'worsening' && ACUTE.test(text.replace(DENIED, ' '))) return 'unknown'
  if (intent === 'xin_chao' && !HELLO.test(text)) return 'unknown'
  if (intent === 'repeat' && !AGAIN.test(text)) return 'unknown'
  // “Uống rồi, vỏ thuốc còn đây” là đã uống, không phải báo sắp hết thuốc.
  if (intent === 'medicine' && TAKEN.test(text)) return 'unknown'
  if (TOPIC[intent]) return TOPIC[intent].test(text) ? intent : 'unknown'
  const doubt = DOUBT.test(text) && !(MISSED.test(text) && !WHETHER.test(text))
  switch (intent) {
    case 'unsure':
      return doubt ? intent : 'unclear'
    case 'pause':
      // “Ăn miếng cơm cái đã” sau câu hỏi thuốc là uống sau, không phải xin chờ máy.
      return !WAIT.test(text) || (aboutMedicine && LATER.test(text)) ? 'unclear' : intent
    case 'same':
      return doubt ||
        !SAME.test(text) ||
        /^(?:đã |có )?(?:hết|khỏi|đỡ|bớt) (?:rồi|hẳn|nhiều)/.test(text)
        ? 'unclear'
        : intent
    case 'confirm':
      return doubt ? 'unclear' : intent
    case 'not_done':
      return doubt || (EASED.test(text) && !aboutMedicine) ? 'unclear' : intent
    case 'better':
      // “Đã khỏi” khác “đã đỡ”: hỏi xác nhận là hết hẳn.
      if (doubt) return 'unclear'
      return GONE.test(text) && !STILL.test(text) ? 'deny' : intent
    case 'deny':
      if (doubt) return 'unclear'
      if (EASED.test(text)) return /(?:không|chưa)(?: \p{L}+)? (?:đỡ|bớt|giảm)/u.test(text) ? 'unclear' : 'better' // prettier-ignore
      // “Mắt không thấy gì” có chữ “không” nhưng là đang kể triệu chứng.
      return COMPLAINT.test(text.replace(DENIED, ' ')) ? 'unclear' : intent
    default:
      return intent
  }
}

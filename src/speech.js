// Những câu trợ lý hay nói, để chuẩn bị sẵn giọng đọc và phát ngay khi cần.
// Danh sách này không có tên, bệnh, số đo hay lời kể của ai. Câu nào nằm ngoài danh sách được coi là
// có thể chứa thông tin riêng: chỉ giữ trong bộ nhớ vài phút rồi bỏ, không ghi ra đĩa.
import { CHECK_NOW, greeting, question, callback } from './dialogue.js'
import { ADDRESSES, speakTo } from './clinical/memory.js'
import { CHECK_PROMPT } from './clinical/call-monitor.js'
import { DEFAULT_PROTOCOLS } from './clinical/governance.js'
import { APPROVED_FILLERS } from './observability/metrics.js'
import { ANSWER_LINES } from './clinical/answers.js'

// VNPT trả cả tệp sau khi đọc xong, chưa phát dần được. Câu càng dài chờ càng lâu,
// nên tách thành từng câu, phát câu đầu trong lúc tạo các câu sau.
export const sentences = (text) =>
  String(text)
    .split(/(?<=[.?!…])\s+(?=[\p{Lu}“])/u)
    .map((s) => s.trim())
    .filter(Boolean)

const up = (s) => s[0].toUpperCase() + s.slice(1)
const URGENT = [
  'Nếu cần cấp cứu tại Việt Nam, bác hãy gọi ngay 115 hoặc nhờ người bên cạnh gọi. CareLoop chỉ mô phỏng báo khẩn, chưa gọi thay bác.',
  'Bác hãy gọi ngay 115 tại Việt Nam hoặc nhờ người gần đó gọi. Đây là bản mô phỏng, chưa có cuộc gọi thật.',
  'Đã mở ca khẩn mô phỏng cho người trực. Không có cuộc gọi thật nào được thực hiện.',
  'Bác hãy liên hệ ngay nhân viên y tế để được đánh giá. Nếu cần cấp cứu tại Việt Nam, hãy gọi 115. Ca ưu tiên trong ứng dụng chỉ là mô phỏng.',
  'Cháu chưa xác định được dấu hiệu cảnh báo. Nếu có dấu hiệu vừa kể, bác hãy gọi 115 ngay. Bác cần được nhân viên y tế đánh giá trực tiếp ạ.',
  'Cháu đã báo thêm cho bác sĩ trực. Bác hoặc người bên cạnh gọi ngay 115 nhé. Cháu vẫn giữ máy với bác ạ.',
  'Dạ cháu nghe rồi, cháu đã ghi lại cho bác sĩ. Cháu vẫn giữ máy với bác. Nếu nặng hơn, bác gọi ngay 115 ạ.',
]
const USUAL = [
  greeting,
  question,
  callback,
  CHECK_PROMPT,
  'Dạ, cháu ghi nhận ạ.',
  'Dạ, cháu cảm ơn bác.',
  'Dạ, cháu ghi nhận để bác sĩ theo dõi ạ.',
  'Dạ, cháu ghi lại để bác sĩ xem ạ.',
  'Dạ, cháu mừng vì bác đã đỡ.',
  'Dạ, cháu đã ghi nhận tình trạng của bác để bác sĩ theo dõi ạ.',
  ...['hôm qua', 'sáng nay', 'hôm nay'].map(
    (when) => `Dạ, ${when} bác đã uống thuốc theo đơn của bác sĩ chưa ạ?`,
  ),
  'Bác còn thấy khó chịu gì khác hay cần phòng khám hỗ trợ gì không ạ?',
  'Dạ, bác sĩ có dặn cháu hỏi thêm.',
  'Cảm ơn bác đã chia sẻ. Cháu xin phép kết thúc cuộc gọi ạ.',
  'Hôm nay là ngày bác tái khám ạ.',
  'Sắp tới lịch tái khám rồi, bác nhớ giúp cháu nhé.',
  'Cháu chưa nghe rõ ý bác. Bác nói lại giúp cháu hoặc yêu cầu gặp bác sĩ nhé.',
  'Bác còn cần hỗ trợ gì về thuốc hay lịch khám không ạ?',
  'Dạ, cháu đã ghi nhận. Bác còn cần hỗ trợ gì nữa không ạ?',
  'Cháu đã ghi nhận để bác sĩ kiểm tra lại ạ.',
  'Cháu đã ghi nhận để bác sĩ kiểm tra và liên hệ lại với bác ạ.',
  'Cháu đã ghi lại lời bác để bác sĩ xem lại. Đây là cuộc gọi thử ạ.',
  'Cháu đã chuyển yêu cầu để bác sĩ gọi lại cho bác ạ.',
  'Cháu sẽ chuyển yêu cầu về lịch khám cho phòng khám xác nhận lại với bác ạ.',
  'Cháu không thể chẩn đoán hoặc đổi liều. Cháu đã ghi lại câu hỏi để nhân viên y tế xem xét ạ.',
  'Cháu không thể chẩn đoán, kê đơn, hướng dẫn đổi liều hay cam kết thay bác sĩ và tổng đài cấp cứu. Cháu đã ghi lại câu hỏi để nhân viên y tế liên hệ trực tiếp với bác ạ.',
  'Bác có đau đột ngột dữ dội, yếu tay chân, khó nói, lú lẫn hoặc mất thị lực không ạ? Nếu có, bác hãy gọi 115 ngay.',
  'Bác thấy khó chịu nhất ở đâu ạ?',
  'Bác lo nhất về triệu chứng nào, bắt đầu từ khi nào và có nặng hơn không ạ? Cháu không chẩn đoán hay đổi thuốc qua điện thoại.',
  'Bác thấy như vậy từ bao giờ ạ? So với hôm qua thì có gì thay đổi không bác?',
  ...['mệt', 'đau đầu', 'khó ngủ'].map((name) => `Bác bắt đầu thấy ${name} từ khi nào ạ?`),
  'So với lúc mới bị, giờ bác thấy đỡ hơn, vẫn vậy hay nặng hơn ạ?',
  'Điều đó đang xảy ra với chính bác ngay lúc này phải không ạ?',
  'Bác thấy chân mình sưng lên hay do đôi dép chật ạ?',
  'Bác đếm lại và đọc giúp cháu tên trên vỉ cùng số viên còn lại nhé.',
  'Bác giúp cháu đọc tên thuốc trên vỉ và đếm xem còn mấy viên nhé.',
  'Cháu đã ghi lại số viên để phòng khám đối chiếu. Bác còn cần hỗ trợ gì không ạ?',
  'Cháu chỉ nghe được một số. Bác đọc lại cả hai số trên máy đo giúp cháu được không ạ?',
  'Bác có thấy triệu chứng gì khác không ạ?',
  'Cháu chào bác. Hôm nay bác cần phòng khám hỗ trợ gì ạ?',
  'Bác muốn hỏi điều gì về sức khỏe ạ? Cháu có thể giúp bác theo dõi triệu chứng và chuẩn bị đi khám.',
  'Bác còn muốn hỏi gì về bệnh này ạ?',
  'Bác xác nhận giúp cháu là đã được hỗ trợ hay chưa ạ?',
  'Bác đã nhận được thuốc trước ngày tái khám chưa ạ?',
  'Cảm ơn bác đã xác nhận. Cháu xin phép kết thúc cuộc gọi ạ.',
  'Cháu sẽ chuyển lại cho bác sĩ tiếp tục hỗ trợ bác.',
  'Cháu chưa xác minh được. Bác nhắc lại năm sinh giúp cháu nhé.',
]

// Mọi câu dùng chung, câu báo khẩn đứng đầu để được chuẩn bị trước nhất.
export function commonLines(address = 'bác') {
  const asked = DEFAULT_PROTOCOLS.flatMap((p) => p.questions)
  const lines = [...URGENT, CHECK_NOW, ...ANSWER_LINES, ...USUAL, ...asked].flatMap(sentences)
  // Sau lời đáp thì câu hỏi bỏ chữ “Dạ” ở đầu cho đỡ lặp.
  for (const s of [...lines]) if (/^Dạ, .*\?$/.test(s)) lines.push(up(s.replace(/^Dạ, /, '')))
  return [...new Set([...lines.map((s) => speakTo(s, address)), ...APPROVED_FILLERS])]
}

let known
export function isCommon(text) {
  known ||= new Set(ADDRESSES.flatMap(commonLines))
  return known.has(text)
}

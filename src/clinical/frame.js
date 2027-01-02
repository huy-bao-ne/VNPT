// Khung hiểu một lượt nói, dùng chung cho mọi Agent và lưu cùng lượt nói để bác sĩ đối chiếu.
// Khung chỉ mô tả, không quyết định: cảnh báo khẩn vẫn do inspect trong src/dialogue.js giữ, nên một
// câu có chữ phủ định, chuyện cũ hay người khác không thể tự gỡ cảnh báo ở đây.
import { contextOf } from '../dialogue.js'
import { readAnswer, REPAIR } from './answers.js'
import { normalizeSpeech } from './speech-normalizer.js'
import { speechIssues } from './speech-trust.js'
import { SINCE, describeMention, isActive } from './subject.js'

const L = '(?<!\\p{L})'
const R = '(?!\\p{L})'
const word = (s) => new RegExp(L + '(?:' + s + ')' + R, 'u')
export const SYMPTOM_NAMES = {
  heart_attack: 'Bệnh tim cấp', chest_pain: 'Đau ngực', dyspnea: 'Khó thở', stroke: 'Đột quỵ',
  face_droop: 'Méo miệng', slurred_speech: 'Nói khó', weakness: 'Yếu liệt tay chân',
  unresponsive: 'Gọi không tỉnh', fainting: 'Ngất', seizure: 'Co giật', bleeding: 'Chảy máu',
  vision_loss: 'Mất thị lực', cyanosis: 'Tím tái', fall: 'Ngã', headache: 'Đau đầu',
  palpitations: 'Tim đập nhanh', dizziness: 'Chóng mặt', numbness: 'Tê', swelling: 'Sưng phù',
  fever: 'Sốt', cough: 'Ho', nausea: 'Buồn nôn', fatigue: 'Mệt', pain: 'Đau',
  danger_sign: 'Dấu hiệu nguy hiểm khác',
} // prettier-ignore
const FAMILY = word('vợ|chồng|mẹ|má|mạ|ba|bố|cha|tía|con|cháu|anh|chị|em|ông xã|bà xã|ông cụ|bà cụ|người nhà|ông nhà|bà nhà') // prettier-ignore
const CARED = word('(?:người|ông|bà|cụ|bé)(?: \\p{L}+){0,3} (?:tôi|tui|bác|mình|cháu) (?:đang )?(?:chăm(?: sóc)?|trông|nuôi bệnh|coi sóc)|(?:chăm(?: sóc)?|trông|nuôi bệnh) (?:cho )?(?:ông|bà|cụ|người)') // prettier-ignore
const JUST = word('vừa|mới|ban nãy|khi nãy|hồi nãy|nãy giờ|từ nãy|tự nhiên|tự dưng|bỗng|đột nhiên')
const AGAIN = word('lại (?:bị|đau|tức|khó|chóng|nhói|lên cơn|xỉu|ngất)|(?:bị|đau|nhói|lên) lại|tái phát|tái đi tái lại|quay (?:trở )?lại') // prettier-ignore
const UNSURE = word('hình như|có lẽ|(?:không|chưa|chẳng|nỏ|hổng) (?:dám )?(?:chắc|nhớ|rõ)|không biết (?:có|là|đã)|lúc (?:có|nhớ) lúc (?:không|quên)|nửa nhớ nửa quên') // prettier-ignore
const CALL_BACK = word('gọi lại|gọi sau|(?:lát|chút|tí|mai|chiều|tối)(?: nữa)? (?:hãy |rồi )?gọi')
const HELP = word('cứu|cấp cứu|115|(?:gọi|nhờ|kêu)(?: \\p{L}+){0,3} (?:bác sĩ|bác sỹ|người|xe)|gặp bác s[ĩỹ]|nói chuyện với bác s[ĩỹ]|giúp (?:bác|tôi|tui)') // prettier-ignore
const ADVICE = word('nên|có được|làm sao|làm gì|làm răng|kiêng|có hại|có sao|ăn (?:gì|chi)|phải (?:sao|răng)|tốt cho') // prettier-ignore
const ASKS = word('mấy giờ|thứ mấy|khi nào|khi mô|bao giờ|ở đâu|ở mô|bao nhiêu|có phải|thế nào|ra sao|cách nào|(?:được|phải|có) (?:không|hông|hôn)|(?:gì|chi) (?:vậy|rứa|thế)|không (?:con|cháu)') // prettier-ignore
const FOR_HOW_LONG =
  /(?<!\p{L})(?:mấy|vài|nửa|cả|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|\d+)(?: \p{L}+)? (?:phút|tiếng|giờ|ngày|hôm|bữa|tuần|tháng|năm)(?: \p{L}+)? (?:nay|rồi|ni)(?!\p{L})/iu
const EASED = word('(?:đã |giờ |nay |chừ )(?:đỡ|bớt|dịu|nhẹ)')
const COURSE = { ongoing: 'ongoing', absent: 'none' }

function subjectOf(mention, line, answer) {
  if (mention?.subject !== 'self' && CARED.test(line)) return 'cared_for'
  if (!mention) return answer ? 'self' : 'unknown'
  if (mention.subject === 'self') return 'self'
  return FAMILY.test(mention.who || '') ? 'family' : 'other'
}
function timeOf(mention, line) {
  if (!mention) return 'unknown'
  if (mention.course === 'resolved') return 'resolved'
  if (mention.time === 'past') return 'past'
  if (!isActive(mention)) return 'current'
  return AGAIN.test(line) ? 'recurrent' : JUST.test(line) ? 'just_now' : 'current'
}
function polarityOf(primary, mentions, answer, line) {
  if (REPAIR.test(line) || /(?:đính chính|nói trật|nhớ sai|ý (?:cháu|bác|tôi|tui) là)/u.test(line))
    return 'corrected'
  const identity = (m) => [m.symptom, m.who || m.subject, m.time].join('/')
  const live = new Set(mentions.filter(isActive).map(identity))
  const clash = mentions.some((m) => m.polarity === 'negative' && m.course === 'absent' && live.has(identity(m))) // prettier-ignore
  if (clash) return 'conflicting'
  if (answer?.intent === 'unsure' || UNSURE.test(line)) return 'uncertain'
  if (answer?.intent === 'unclear') return 'uncertain'
  if (primary) return primary.polarity
  return ['deny', 'not_done'].includes(answer?.intent) ? 'negative' : 'positive'
}
function actOf({ risk, mentions, answer, line }) {
  const live = mentions.filter(isActive)
  if (live.some((m) => m.danger && m.subject === 'other')) return 'report_other'
  if (live.some((m) => m.danger && m.symptom !== 'danger_sign')) return 'report_symptom'
  if (risk === 'urgent') return HELP.test(line) ? 'request_help' : 'report_symptom'
  if (CALL_BACK.test(line)) return 'request_callback'
  if (answer?.intent === 'pause') return 'pause'
  if (mentions.some((m) => m.hypothetical)) return 'ask_advice'
  if (HELP.test(line)) return 'request_help'
  if (live.length) return live.some((m) => m.subject === 'other') ? 'report_other' : 'report_symptom' // prettier-ignore
  if (answer && answer.intent !== 'unclear') return 'answer'
  if (ADVICE.test(line)) return 'ask_advice'
  if (/\?\s*$/.test(line) || ASKS.test(line)) return 'ask_info'
  return mentions.length ? 'report_symptom' : 'other'
}
// “Hôm qua đau ngực nhưng giờ đỡ rồi”: chữ “đỡ” nằm ở vế sau vẫn nói về triệu chứng vừa kể.
function progressOf(primary, line) {
  if (!primary) return 'unknown'
  if (primary.course === 'unknown' && EASED.test(line)) return 'improving'
  return COURSE[primary.course] || primary.course
}
// Trả khung của một câu. seen là kết quả contextOf đã có sẵn, để không đọc câu hai lần.
export function readFrame(text, { seen = contextOf(text), answer = readAnswer(text) } = {}) {
  const line = normalizeSpeech(text).text.normalize('NFC').toLowerCase()
  const { risk, primary, mentions } = seen
  const issues = speechIssues(text)
  const polarity = polarityOf(primary, mentions, answer, line)
  const names = (list) => [...new Set(list.map((m) => m.symptom))]
  const live = mentions.filter(isActive)
  const long = line.match(SINCE) || line.match(FOR_HOW_LONG)
  return {
    subject: subjectOf(primary, line, answer),
    time: timeOf(primary, line),
    polarity,
    hypothetical: Boolean(primary?.hypothetical),
    act: actOf({ risk, mentions, answer, line }),
    // Từng triệu chứng được xét trong vế của nó: “không đau ngực nhưng khó thở” chỉ còn khó thở.
    symptoms: names(live),
    denied: names(mentions.filter((m) => m.polarity === 'negative')),
    severity: !primary || primary.severity === 'unspecified' ? 'unknown' : primary.severity,
    duration: long ? long[0].trim() : null,
    progression: progressOf(primary, line),
    needsConfirmation:
      risk !== 'urgent' &&
      (risk === 'unclear' ||
        ['uncertain', 'conflicting'].includes(polarity) ||
        Boolean(answer?.check) ||
        issues.length > 0),
    issues,
    // Lời soạn sẵn, không chép lời người bệnh, nên đưa được vào vết Agent.
    evidence: [
      ...mentions.slice(0, 4).map((m) => `${SYMPTOM_NAMES[m.symptom]}: ${describeMention(m)}`),
      ...(answer ? [`Lời đáp: ${answer.label}`] : []),
    ],
  }
}

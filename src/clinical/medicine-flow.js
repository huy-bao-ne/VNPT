// Luồng hỏi lại tên thuốc trong cuộc gọi. Nhận kết quả đối chiếu, quyết định hỏi hay chuyển người.
// Tối đa hai lần hỏi. Câu hỏi luôn mở, không đọc tên thuốc gợi ý cho người bệnh.
// Không nói người bệnh uống đúng hay sai, không đổi liều, không đổi đơn.
import { checkMedicine } from './medicine-check.js'
import { speechIssues } from './speech-trust.js'

export const MAX_ASK = 2
export const ISSUE = 'Cần xác minh thuốc'
const ASK = {
  unclear: 'Dạ, cháu chưa nghe rõ tên thuốc. Bác có thể đọc lại tên trên vỏ hộp giúp cháu được không ạ?', // prettier-ignore
  differs: 'Dạ, bác có thể đọc giúp cháu tên thuốc và hàm lượng ghi trên hộp được không ạ?',
  slowly: 'Dạ, bác đọc chậm từng chữ trên vỏ hộp giúp cháu một lần nữa được không ạ?',
}
const PASS = {
  unknown: 'Dạ, cháu đã ghi nhận là bác có uống thuốc nhưng chưa xác định được tên. Cháu sẽ chuyển thông tin để nhân viên y tế kiểm tra thêm ạ.', // prettier-ignore
  conflict: 'Dạ, cháu đã ghi lại đúng lời bác về tên thuốc. Cháu sẽ chuyển thông tin để nhân viên y tế kiểm tra thêm ạ.', // prettier-ignore
}
const NOTED = 'Dạ, cháu đã ghi nhận tên thuốc bác đọc.'
const NEXT = 'Hôm nay bác thấy trong người thế nào ạ?'
export const REASONS = {
  name_in_prescription: 'Tên nghe được trùng thuốc trong đơn',
  lasa_pair: 'Tên nghe được và thuốc trong đơn nằm trong danh mục dễ nhầm',
  not_in_prescription: 'Tên nghe được không có trong đơn',
  several_names: 'Nghe gần giống nhiều thuốc',
  unclear_name: 'Nghe chưa rõ tên',
  partial_name: 'Mới nghe được một phần tên',
  patient_doubts: 'Người bệnh phân vân về hộp thuốc',
  forgot_name: 'Người bệnh không nhớ hoặc không đọc được tên',
  not_registered: 'Thuốc nam, thuốc bắc hoặc không rõ nhãn',
  not_in_catalogue: 'Tên không có trong danh mục',
  no_name: 'Câu trả lời không có tên thuốc',
  suspects_error: 'Người bệnh nghi đã uống nhầm hoặc uống trùng',
}
// SmartBot bảo đang nói về tên thuốc mà A12 không nghe ra tên nào: hỏi lại, không đoán.
const HINTED = { state: 'AMBIGUOUS', reason: 'unclear_name', heard: null, suggested: null, candidates: [] } // prettier-ignore
// Nghi uống nhầm thì chuyển người ngay, không chờ hỏi xong tên thuốc và không tự cho là ổn.
const SUSPECT = { ...HINTED, state: 'UNVERIFIED', reason: 'suspects_error' }
const DOUBT = /(?<!\p{L})(?:sợ|nghi|ngờ|hình như|chắc|lỡ|không khéo).{0,24}(?:cầm|lấy|uống|bóc) (?:nhầm|lộn|trật)|uống.{0,40}(?:không|hổng|chẳng) phải (?:vỉ |hộp |viên )?(?:thuốc )?của (?:bác|tui|tôi|cô|chú|ông|bà)(?!\p{L})/u // prettier-ignore
export const suspectsError = (text) => DOUBT.test(text.toLowerCase().normalize('NFC'))
const CONFLICT = ['MISMATCH', 'HIGH_RISK_CONFLICT']
// Câu hỏi đang dở, để quay lại sau khi hỏi xong tên thuốc.
const KEEP = ['phase', 'plan', 'protocol', 'topic', 'recall', 'about', 'asked', 'choice', 'followed', 'calm', 'suggestions', 'memory'] // prettier-ignore
const keep = (next) => Object.fromEntries(KEEP.filter((k) => next[k]).map((k) => [k, next[k]]))

// Chỉ chen câu hỏi vào lúc trò chuyện thường. Đang theo dõi triệu chứng, đếm thuốc, xác nhận nguy
// hiểm hay đã chuyển bác sĩ thì ghi nhận chứ không hỏi thêm.
const free = (next) =>
  ['ask', 'done'].includes(next.phase) &&
  !next.report &&
  !next.reported &&
  !next.probe &&
  !next.check
const vague = (next) => next.phase === 'case' && next.issue === 'Cần kiểm tra lời kể'
// “Bác uống thuốc này mà tên khác hôm trước” là chuyện tên thuốc, không phải xin tư vấn liều.
const ADVICE = /(?<!\p{L})(?:liều|ngừng|ngưng|bỏ thuốc|tăng|giảm|uống thêm|uống bù|có nên|được không|mấy viên|tác dụng phụ)(?!\p{L})/u // prettier-ignore
const aboutName = (next, check, text) =>
  next.phase === 'case' &&
  next.issue === 'Cần tư vấn chuyên môn' &&
  ['patient_doubts', 'partial_name', 'forgot_name'].includes(check.reason) &&
  !ADVICE.test(text.toLowerCase().normalize('NFC'))

// pending: dấu hỏi tên thuốc ở lượt bot trước. next: câu trả lời mà các Agent khác đã chọn.
// Trả { check, next } hoặc null khi câu nói không liên quan tới tên thuốc.
export function medicineTurn({ text, med, pending = null, next, hint = false }) {
  const found = checkMedicine(text, med, { asking: Boolean(pending) })
  const suspects =
    (hint === 'error' || (found && suspectsError(text))) && !CONFLICT.includes(found?.state)
  const check = suspects ? SUSPECT : found || (hint ? HINTED : null)
  if (!check) return null
  // Cả câu nghe rời rạc thì để nhánh “nghe chưa rõ” hỏi lại, chưa chắc là chuyện tên thuốc.
  if (!pending && check.reason === 'unclear_name' && !check.suggested && speechIssues(text).length)
    return null
  const asked = pending?.asked || 0
  const worst = pending?.conflict || CONFLICT.includes(check.state)
  const named = aboutName(next, check, text)
  const canAsk = free(next) || next.choice || named || vague(next)
  // Câu sẽ nói tiếp sau khi xong chuyện tên thuốc. Câu “cháu nghe chưa rõ” thì bỏ, không lặp lại.
  const back = pending ? pending.then : free(next) && !next.choice ? { ...keep(next), reply: next.reply } : null // prettier-ignore
  const report = (priority) => ({ issue: ISSUE, priority, detail: REASONS[check.reason] })
  const after = (line) => {
    return back?.reply && back.phase !== 'case' ? { ...back, reply: `${line} ${back.reply}` } : { phase: 'ask', reply: `${line} ${NEXT}` } // prettier-ignore
  }
  const heard = next.heard ? { heard: next.heard } : {}
  const handOver = (priority, line) => ({
    check: { ...check, handed: true },
    next: canAsk
      ? { ...heard, ...after(line), report: report(priority), drugReport: true }
      : next.phase === 'case' || next.report || next.reported
        ? null
        : { ...next, report: report(priority), drugReport: true },
  })

  if (suspects) return handOver(1, PASS.conflict)
  if (check.state === 'MATCHED') {
    // Trước đó đã đọc tên khác: đọc lại khớp vẫn để người kiểm tra, không tự xóa mâu thuẫn.
    if (pending?.conflict) return handOver(2, NOTED)
    return { check, next: pending && canAsk ? { ...heard, ...after(NOTED) } : next.choice ? { ...heard, phase: 'ask', reply: `${NOTED} ${NEXT}` } : null } // prettier-ignore
  }
  if (check.state === 'HIGH_RISK_CONFLICT') return handOver(1, PASS.conflict)
  const gaveUp =
    check.reason === 'not_registered' ||
    (asked > 0 && ['forgot_name', 'no_name'].includes(check.reason)) ||
    (pending?.conflict && check.state === 'MISMATCH')
  if (!canAsk && !CONFLICT.includes(check.state) && !pending) return { check, next: null }
  if (!canAsk || gaveUp || asked >= MAX_ASK)
    return handOver(2, worst ? PASS.conflict : PASS.unknown)
  const line =
    asked > 0
      ? ASK.slowly
      : check.state === 'MISMATCH' || check.reason === 'patient_doubts'
        ? ASK.differs
        : ASK.unclear
  return {
    check,
    next: {
      ...heard,
      phase: 'ask',
      reply: line,
      drug: { asked: asked + 1, ...(worst ? { conflict: true } : {}), then: back }, // prettier-ignore
    },
  }
}

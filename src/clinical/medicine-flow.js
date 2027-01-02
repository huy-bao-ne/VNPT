// Luồng hỏi lại tên thuốc trong cuộc gọi. Nhận kết quả đối chiếu, quyết định hỏi hay chuyển người.
// Tối đa hai lần hỏi. Câu hỏi luôn mở, không đọc tên thuốc gợi ý cho người bệnh.
// Không nói người bệnh uống đúng hay sai, không đổi liều, không đổi đơn.
import { checkMedicine } from './medicine-check.js'
import catalogue from '../../datasets/medicines.json' with { type: 'json' }
import { correctionAt, strengthsIn } from './medicine-context.js'
import { isSyllable } from './medicine-sound.js'
import { speechIssues } from './speech-trust.js'

export const MAX_ASK = 2
export const ISSUE = 'Cần xác minh thuốc'
const ASK = {
  unclear: 'Dạ, cháu chưa nghe rõ tên thuốc. Bác có thể đọc lại tên trên vỏ hộp giúp cháu được không ạ?', // prettier-ignore
  differs: 'Dạ, bác có thể đọc giúp cháu tên thuốc và hàm lượng ghi trên hộp được không ạ?',
  other: 'Dạ, cháu nghe rõ một tên rồi, còn một loại thuốc nữa cháu chưa rõ tên. Bác đọc giúp cháu tên trên vỏ hộp của loại đó được không ạ?', // prettier-ignore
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
  strength_differs: 'Đúng tên thuốc nhưng hàm lượng đọc được khác đơn',
  described_pill: 'Người bệnh tả hình dạng viên thuốc, chưa nói tên',
  strength_only: 'Người bệnh chỉ đọc lại hàm lượng, không nhắc tên thuốc',
  second_unclear: 'Nghe rõ một thuốc, còn thuốc khác trong câu chưa rõ tên',
  same_name_again: 'Hỏi thuốc còn lại nhưng người bệnh đọc lại tên đã rõ',
  self_corrected: 'Người bệnh vừa đổi lời về tên thuốc',
  other_person: 'Người bệnh nhắc thuốc của người khác',
  stopped: 'Người bệnh nói đã ngừng một thuốc trong đơn',
  check_failed: 'Bước đối chiếu bị lỗi, cần người nghe lại lời này',
}
// SmartBot bảo đang nói về tên thuốc mà A12 không nghe ra tên nào: hỏi lại, không đoán.
const HINTED = { state: 'AMBIGUOUS', reason: 'unclear_name', heard: null, suggested: null, candidates: [] } // prettier-ignore
// Nghi uống nhầm thì chuyển người ngay, không chờ hỏi xong tên thuốc và không tự cho là ổn.
const SUSPECT = { ...HINTED, state: 'UNVERIFIED', reason: 'suspects_error' }
const DOUBT = /(?<!\p{L})(?:sợ|nghi|ngờ|hình như|chắc|lỡ|không khéo).{0,24}(?:cầm|lấy|uống|bóc) (?:nhầm|lộn|trật)|uống.{0,40}(?:không|hổng|chẳng) phải (?:vỉ |hộp |viên )?(?:thuốc )?của (?:bác|tui|tôi|cô|chú|ông|bà)(?!\p{L})/u // prettier-ignore
export const suspectsError = (text) => DOUBT.test(text.toLowerCase().normalize('NFC'))
// Nói thẳng là đã uống nhầm, không cần nghe ra tên. “Không uống nhầm đâu” thì không tính.
const MISTOOK = /(?<!\p{L})(?:uống|xài|bóc) (?:nhầm|lộn|trật)(?!\p{L})(?! (?:giờ|cữ|bữa|nước))/u
const NO_MISTAKE = /(?<!\p{L})(?:không|chưa|chẳng|hổng|hông|nỏ|đừng|sợ)(?: \p{L}+){0,2} (?:uống|xài|bóc) (?:nhầm|lộn|trật)/u // prettier-ignore
export const tookWrong = (text) => {
  const line = text.toLowerCase().normalize('NFC')
  return MISTOOK.test(line) && !NO_MISTAKE.test(line)
}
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
// prior: lượt ngay trước người bệnh vừa nói tên thuốc, để hiểu “à nhầm, B mới đúng” và “với B nữa”.
const MORE = /^(?:dạ |à |ừ |ờ )*(?:(?:và|với|cả|còn|thêm)(?!\p{L}))|(?<!\p{L})nữa[ .!]*$/u
export function medicineTurn({ text, med, pending = null, next, hint = false, prior = null }) {
  const spoken = text.toLowerCase().normalize('NFC')
  const fixes = correctionAt(spoken) >= 0
  let found = checkMedicine(text, med, { asking: Boolean(pending) })
  if (!pending && prior && !found?.drugs) {
    const again = checkMedicine(text, med, { asking: true })
    // Nói thêm hoặc sửa lời thì nghe cả tên chưa rõ. Câu thường thì chỉ nhận khi nghe rõ tên.
    const sure = again?.drugs?.some((d) => d.state === 'MATCHED' || CONFLICT.includes(d.state))
    if (again?.drugs && (fixes || MORE.test(spoken) || sure)) found = again
  }
  // Chỉ đọc lại hàm lượng, không nhắc tên: gắn vào thuốc vừa nói, vẫn chưa coi là đã xác minh.
  const dose = (pending || prior) && !found?.drugs && strengthsIn(spoken)[0]?.mg
  if (dose && !suspectsError(text)) {
    const check = { ...HINTED, reason: 'strength_only', strength: dose }
    if (!pending) return { check: { ...check, handed: true }, next: null }
    found = check
  }
  // Đổi lời ở lượt sau: dù tên mới có trong đơn cũng phải đọc lại hộp.
  const changed = (prior || pending) && fixes && found?.state === 'MATCHED' && !pending?.known
  if (changed) found = { ...found, state: 'AMBIGUOUS', reason: 'self_corrected' }
  const suspects =
    (hint === 'error' || (found && suspectsError(text)) || (!found?.drugs && tookWrong(text))) &&
    !CONFLICT.includes(found?.state)
  // Đang hỏi thuốc còn lại mà chỉ nghe lại đúng tên đã rõ: thuốc kia vẫn chưa biết, không coi là xong.
  const again =
    pending?.known?.length &&
    found?.state === 'MATCHED' &&
    found.drugs.every((d) => pending.known.includes(d.name))
  // Còn hai loại chưa rõ mà mới đọc được một thì vẫn phải hỏi tiếp.
  const fresh = (found?.drugs || []).filter((d) => d.name && !pending?.known?.includes(d.name)).length // prettier-ignore
  const left = Math.max(0, (pending?.left || 0) - fresh)
  const check = suspects
    ? { ...SUSPECT, ...(found?.drugs ? { drugs: found.drugs } : {}) }
    : again
      ? { ...found, state: 'AMBIGUOUS', reason: 'same_name_again' }
      : found?.state === 'MATCHED' && left
        ? { ...found, state: 'AMBIGUOUS', reason: 'second_unclear' }
        : found || (hint ? HINTED : null)
  if (!check) return null
  // Cả câu nghe rời rạc thì để nhánh “nghe chưa rõ” hỏi lại, chưa chắc là chuyện tên thuốc.
  if (!pending && check.reason === 'unclear_name' && !check.suggested && speechIssues(text).length)
    return null
  // Kể thuốc của người khác: ghi lại để người xem, không hỏi chen vào và không so với đơn của người bệnh.
  if (check.reason === 'other_person' && !pending) return { check, next: null }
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
    (asked > 0 &&
      ['forgot_name', 'no_name', 'strength_differs', 'other_person'].includes(check.reason)) ||
    (pending?.conflict && check.state === 'MISMATCH')
  if (!canAsk && !CONFLICT.includes(check.state) && !pending) return { check, next: null }
  if (!canAsk || gaveUp || asked >= MAX_ASK)
    return handOver(2, worst ? PASS.conflict : PASS.unknown)
  const missing = ['second_unclear', 'same_name_again'].includes(check.reason)
  const known = [...(pending?.known || []), ...(check.drugs || []).filter((d) => d.state === 'MATCHED').map((d) => d.name)] // prettier-ignore
  const blank = (check.drugs || []).filter((d) => !d.name).reduce((n, d) => n + (d.many || 1), 0)
  const still = Math.max(left, blank)
  const line = missing
    ? ASK.other
    : asked > 0
      ? ASK.slowly
      : check.state === 'MISMATCH' || ['patient_doubts', 'strength_differs', 'strength_only', 'self_corrected'].includes(check.reason) // prettier-ignore
        ? ASK.differs
        : ASK.unclear
  return {
    check,
    next: {
      ...heard,
      phase: 'ask',
      reply: line,
      drug: { asked: asked + 1, ...(worst ? { conflict: true } : {}), ...(missing || pending?.known ? { known: [...new Set(known)], left: still || 1 } : {}), then: back }, // prettier-ignore
    },
  }
}

// Bước đối chiếu bị lỗi. Không gọi lại phần vừa hỏng, không đoán tên: giữ nguyên lời và để người kiểm tra.
// Chỉ dựa vào dấu hiệu đơn giản, không dùng lại phần dò âm vừa hỏng.
const NAMED_LINE = /(?<!\p{L})(?:thuốc|viên|vỉ|hộp|tên|uống|xài|dùng|liều|toa)(?!\p{L})/u
const ascii = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '') // prettier-ignore
const KNOWN = new Set(catalogue.rows.flatMap(({ name }) => name.split(/[\s,+/]+/)).map(ascii).filter((w) => w.length > 5)) // prettier-ignore
function soundsLikeMedicine(text, med, context) {
  const line = String(text).toLowerCase().normalize('NFC')
  if (NAMED_LINE.test(line)) return true
  const own = [med].flat().filter(Boolean).join(',').split(/[,;+]/).map((x) => ascii(x.replace(/\d.*$/, ''))).filter((x) => x.length > 3) // prettier-ignore
  // “met pho min” và “metformin” viết khác nhau ở f, ph, r và c, k.
  const plain = (s) => s.replace(/ph/g, 'f').replace(/r(?![aeiouy])/g, '').replace(/[cq]/g, 'k').replace(/y/g, 'i') // prettier-ignore
  if (own.some((name) => plain(ascii(line)).includes(plain(name)))) return true
  const words = line.match(/\p{L}+/gu) || []
  return words.some((w) => KNOWN.has(ascii(w)) || (context && w.length > 4 && !isSyllable(w)))
}
export function medicineFailed({
  text,
  med = '',
  pending = null,
  next,
  hint = false,
  prior = null,
}) {
  const wrong = hint === 'error' || tookWrong(text) || suspectsError(text)
  if (!pending && !hint && !wrong && !soundsLikeMedicine(text, med, prior)) return null
  const check = { ...HINTED, state: 'UNVERIFIED', reason: 'check_failed', handed: true }
  // Nghi uống nhầm thì mở việc kiểm tra ngay. Còn lại, không hỏi dở gì thì ghi nhận và nói chuyện tiếp.
  if (!free(next) || (!pending && !wrong)) return { check, next: null }
  const back = pending ? pending.then : { ...keep(next), reply: next.reply }
  const line = wrong ? PASS.conflict : PASS.unknown
  const say = back?.reply && back.phase !== 'case' ? { ...back, reply: `${line} ${back.reply}` } : { phase: 'ask', reply: `${line} ${NEXT}` } // prettier-ignore
  return { check, next: { ...say, report: { issue: ISSUE, priority: wrong ? 1 : 2, detail: REASONS.check_failed }, drugReport: true } } // prettier-ignore
}

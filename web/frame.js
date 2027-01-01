// Một dòng tóm tắt cách máy hiểu lượt nói, cho bác sĩ đối chiếu với lời gốc.
const WHO = { self: 'Người bệnh', family: 'Người thân', other: 'Người khác', cared_for: 'Người đang được chăm sóc' } // prettier-ignore
const WHEN = { current: 'đang xảy ra', just_now: 'vừa xảy ra', past: 'đã qua', resolved: 'đã hết', recurrent: 'tái phát' } // prettier-ignore
const HOW = { negative: 'phủ định', uncertain: 'chưa chắc', conflicting: 'mâu thuẫn', corrected: 'tự sửa lời' } // prettier-ignore
const ISSUE = { cut: 'câu bị ngắt giữa chừng', lost_negation: 'có thể mất chữ “không”', garbled: 'nghe chưa rõ' } // prettier-ignore
export function frameLine(frame) {
  if (!frame) return ''
  const parts = [
    frame.evidence.length ? WHO[frame.subject] : '',
    ...frame.evidence,
    frame.evidence.length && frame.time !== 'current' ? WHEN[frame.time] : '',
    HOW[frame.polarity],
    frame.hypothetical ? 'câu hỏi giả định' : '',
    frame.duration,
    ...frame.issues.map((k) => ISSUE[k]),
    frame.needsConfirmation ? 'cần hỏi lại' : '',
  ].filter(Boolean)
  return parts.join(' · ')
}

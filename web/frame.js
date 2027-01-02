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
// Thanh chuyển phần của một trang dài. Bấm thanh chỉ ẩn hoặc hiện phần đã vẽ sẵn, không gọi máy chủ.
// tabAt nhớ phần đang mở khi trang tự cập nhật. app.js đặt lại khi sang trang khác.
export const tabAt = {}
export const tabBar = (key, items, label, cls = 'tabbar') =>
  `<div class="${cls}" role="tablist" aria-label="${label}">${items
    .map(([name, sub], i) => {
      const on = (tabAt[key] || 0) === i
      return `<button type="button" role="tab" data-tt="${key}" data-i="${i}" aria-controls="tp-${key}-${i}" aria-selected="${on}" tabindex="${on ? 0 : -1}"><b>${name}</b>${sub ? `<small>${sub}</small>` : ''}</button>`
    })
    .join('')}</div>`
export const tabPane = (key, i, html, cls = '') =>
  `<div class="pane ${cls}" id="tp-${key}-${i}" role="tabpanel" data-tp="${key}" data-i="${i}" ${(tabAt[key] || 0) === i ? '' : 'hidden'}>${html}</div>`

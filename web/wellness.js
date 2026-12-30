const num = (n) =>
  n == null ? '—' : Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 2 })
const short = (d) => d?.split('-').reverse().slice(0, 2).join('/') || ''
const source = {
  call: 'Lời kể',
  manual: 'Nhập tay',
  scale: 'Cân',
  smartwatch: 'Đồng hồ',
  bp_monitor: 'Máy đo',
  demo: 'Mẫu',
  legacy: 'Thiết bị cũ',
}
export function dailySummary(view, id, { btn }) {
  if (!view) return ''
  return `<section class="well-summary">
 <div class="between"><b>Nhật ký 60 ngày</b><small>Cân nặng và giấc ngủ</small></div>
 <div class="well-values">${view.metrics.map((m) => `<div><span>${m.label}</span><strong>${m.latest === null ? 'Chưa ghi' : num(m.latest) + ' ' + m.unit}</strong><small>${m.latestDay ? 'Lần cuối ' + short(m.latestDay) : 'Có thể nhập riêng từng chỉ số'}</small></div>`).join('')}</div>
 ${btn('daily', 'Xem xu hướng và thêm số đo', 'Activity', 'btn wide', id)}</section>`
}
function plot(m) {
  const values = m.points.map((p) => p.value)
  if (!values.length)
    return '<div class="well-empty">Chưa có số đo. Chọn chuỗi mô phỏng để xem cách biểu đồ hoạt động.</div>'
  if (m.baseline !== null) values.push(m.baseline)
  const min = Math.min(...values),
    max = Math.max(...values)
  const x = (p) => 12 + p.index * 8
  const y = (v) => (max === min ? 55 : 94 - ((v - min) / (max - min)) * 78)
  const line = m.points
    .map(
      (p, i) =>
        (i && p.index - m.points[i - 1].index === 1 && p.current === m.points[i - 1].current
          ? 'L'
          : 'M') +
        x(p) +
        ' ' +
        y(p.value),
    )
    .join(' ')
  return `<svg viewBox="0 0 498 112" role="img" aria-label="${m.label} trong 60 ngày, lớn nhất ${num(max)}, nhỏ nhất ${num(min)} ${m.unit}">
 ${[16, 55, 94].map((y) => `<path d="M8 ${y}H490" stroke="#e1e8f3"/>`).join('')}
 ${m.baseline === null ? '' : `<path d="M8 ${y(m.baseline)}H490" stroke="#97a6bd" stroke-dasharray="5 5"/>`}
 <path d="${line}" stroke="currentColor" fill="none" stroke-width="2.1"/>
 ${m.points.map((p) => `<circle cx="${x(p)}" cy="${y(p.value)}" r="3.1" fill="${p.current ? 'currentColor' : '#bec8d9'}"><title>${short(p.day)} · ${num(p.value)} ${m.unit}</title></circle>`).join('')}</svg>`
}
function metric(m, v) {
  const dir =
    m.change === null
      ? 'Chưa đủ 2 tuần'
      : m.change === 0
        ? 'Không đổi'
        : (m.change > 0 ? 'Tăng ' : 'Giảm ') + num(Math.abs(m.change)) + ' ' + m.unit
  const shift = m.shift
  return `<article class="well-card ${m.key}">
 <div class="between"><b>${m.label}</b><small>${60 - m.missing}/60 ngày có dữ liệu</small></div>
 <div class="well-current">${num(m.latest)} <small>${m.unit} ${m.latestDay ? ' · ' + short(m.latestDay) : ''}</small></div>
 ${plot(m)}
 <div class="between"><small>${short(v.minimum)}</small><small>${short(v.today)}</small></div>
 <dl><dt>7 ngày gần nhất</dt><dd>${num(m.nowAvg)} ${m.unit} · ${m.recentCount}/7</dd><dt>7 ngày trước đó</dt><dd>${num(m.prevAvg)} ${m.unit} · ${m.previousCount}/7</dd>
 <dt>Chênh trung bình</dt><dd>${dir}</dd>
 <dt>Mốc riêng</dt><dd>${m.baseline === null ? m.baselineCount + '/21 ngày' : num(m.baseline) + ' ' + m.unit}</dd></dl>
 ${shift ? `<p class="well-indicator">CUSUM ${num(shift.score)} / ${num(shift.threshold)} · ${shift.flagged ? 'Cần xem lại xu hướng ' + (shift.direction === 'up' ? 'tăng' : 'giảm') : 'Chưa vượt mốc mô phỏng'}</p>` : ''}</article>`
}
export function diary(person, v, example, { modal, esc, btn }, draft = null) {
  const values = example ? v.demo : v.metrics
  const days = [...new Set(values.flatMap((m) => m.points.map((p) => p.day)))].sort().reverse()
  const switcher = btn(
    example ? 'daily' : 'daily-demo',
    example ? 'Về nhật ký hồ sơ' : 'Xem chuỗi mô phỏng',
    'RefreshCw',
    'btn',
    person.id,
  )
  modal(
    'Cân nặng và giấc ngủ',
    `
 <div class="between well-head"><div><b>${esc(person.name)}</b><small>${example ? 'Chuỗi giả lập ' + esc(v.exampleId) : 'Nhật ký hồ sơ · Giờ Việt Nam'}</small></div>${switcher}</div>
 ${
   example
     ? '<p class="hint">Dữ liệu mô phỏng đặt trên 60 ngày gần nhất, tách riêng khỏi hồ sơ. Không thể tạo ca từ các điểm mẫu.</p>'
     : `<form id="daily-entry" data-id="${person.id}">
 ${draft ? `<p class="hint">Cuộc gọi #${draft.callId} · Lượt ${draft.turn} · “${esc(draft.quote)}”<br>Kiểm tra ngày và giá trị trước khi lưu. Nếu lời kể sai, quay về nhật ký để nhập tay.</p><input type="hidden" name="callId" value="${draft.callId}"><input type="hidden" name="turn" value="${draft.turn}">` : ''}
 <div class="well-inputs">
 <label>Ngày ghi nhận<input type="date" required name="date" value="${draft?.when || v.today}" min="${v.minimum}" max="${v.today}"></label>
 <label>Cân nặng (kg)<input type="number" name="weightKg" ${draft ? (draft.key === 'weightKg' ? 'readonly value="' + draft.value + '"' : 'disabled') : ''} min="0.01" max="500" step="0.01" placeholder="Chưa đo"></label>
 <label>Giấc ngủ (giờ)<input type="number" name="sleepHours" ${draft ? (draft.key === 'sleepHours' ? 'readonly value="' + draft.value + '"' : 'disabled') : ''} min="0" max="24" step="0.01" placeholder="Chưa ghi"></label>
 <button type="submit" class="btn primary">Lưu số đo</button></div>
 <label class="well-check"><input name="replace" type="checkbox"> Xác nhận sửa số đã lưu trong ngày. Ô trống giữ nguyên.</label>
 </form>`
 }
 ${!example && v.resetAt ? '<p class="hint">Đã bắt đầu lại mốc khi đổi thuốc. Điểm màu xám thuộc giai đoạn trước.</p>' : ''}
 <div class="well-values">${values.map((m) => metric(m, v)).join('')}</div>
 <p class="hint">Đường đứt là trung bình 21 ngày có số đo đầu tiên. Mỗi tuần cần ít nhất 4 ngày để so sánh. CUSUM chỉ minh họa thay đổi của chuỗi số liệu, không tự phát cảnh báo cấp cứu.</p>
 <details><summary>Lịch sử theo ngày · ${days.length} ngày</summary>
 <div class="well-log">${days
   .map(
     (day) =>
       `<div><b>${day}</b>${values
         .map((m) => {
           const p = m.points.find((p) => p.day === day)
           return `<span>${p ? num(p.value) + ' ' + m.unit + ' · ' + (source[p.source] || 'Khác') : '—'}</span>`
         })
         .join('')}</div>`,
   )
   .join('')}</div></details>
 <div class="actions">${btn('person', 'Quay về hồ sơ', 'ChevronLeft', 'btn', person.id)}
 ${!example && days.length ? btn('daily-review', 'Tạo ca đối chiếu', 'ClipboardList', 'btn', person.id) : ''}</div>
 `,
    'well-dialog',
  )
}

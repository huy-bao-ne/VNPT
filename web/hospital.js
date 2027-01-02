const levels = ['stable', 'watch', 'act', 'urgent']
const titles = ['Ổn định', 'Cần theo dõi', 'Cần can thiệp', 'Khẩn cấp']
const colors = ['#12946a', '#e0a800', '#e06a00', '#d11a2a']
const units = { day: '7 ngày', week: '8 tuần', month: '6 tháng' }
const keys = ['owner', 'condition', 'level']
const vn = (t, monthly = false) =>
  new Date(t + 25200000)
    .toISOString()
    .slice(0, 10)
    .split('-')
    .reverse()
    .slice(monthly ? 1 : 0, monthly ? 3 : 2)
    .join('/')
const dot = (c) => '<i style="--dot:' + c + '"></i>'
const pct = (n, total) =>
  total ? ((100 * n) / total).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%' : '—'
function line(v, w, h, max, mini = false) {
  const pts = v.map((n, i) => [(i * w) / (v.length - 1), h - (h * n) / max])
  let path = 'M' + pts[0]
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i],
      [a, b] = pts[i - 1],
      mid = (x + a) / 2
    path += ' C' + mid + ',' + b + ' ' + mid + ',' + y + ' ' + x + ',' + y
  }
  return `<path d="${path} V${h} H0 Z" fill="currentColor" opacity="${mini ? 0.1 : 0.045}"/><path d="${path}" fill="none" stroke="currentColor" stroke-width="${mini ? 2 : 2.6}" vector-effect="non-scaling-stroke"/>`
}
// Mỗi cột là một kỳ, xếp chồng số người ở từng mức. Rê chuột hoặc Tab vào cột để xem số.
function trend(series, starts, unit) {
  const totals = starts.map((_, j) => series.reduce((n, v) => n + v[j], 0))
  const step = Math.max(1, Math.ceil(Math.max(...totals) / 3))
  return `<div class="hd-legend">${titles.map((t, i) => '<span>' + dot(colors[i]) + t + '</span>').join('')}</div>
 <div class="hd-plot">${[0, 1, 2, 3].map((n) => `<div style="bottom:${(100 * n) / 3}%"><span>${n * step}</span></div>`).join('')}
 ${starts
   .map((s, j) => {
     const date = vn(s, unit === 'month')
     const desc = titles.map((t, i) => t + ' ' + series[i][j]).join(', ')
     return `<button type="button" aria-label="${date}, ${desc}">
 <u style="height:${(100 * totals[j]) / (3 * step)}%">${series.map((v, i) => (v[j] ? `<em style="flex-grow:${v[j]};background:${colors[i]}"></em>` : '')).join('')}</u>
 <span>${date}</span><b style="${j < 2 ? 'left:0' : j > starts.length - 3 ? 'right:0' : 'left:50%;transform:translateX(-50%)'}">${date}${titles.map((t, i) => '<small>' + dot(colors[i]) + t + ' · ' + series[i][j] + '</small>').join('')}</b></button>`
   })
   .join('')}</div>`
}
function phone(rows, icon) {
  const [ok, fail, active, again, pending] = [0, 1, 2, 3, 4].map((i) =>
    rows.reduce((a, p) => a + p.calls[i], 0),
  )
  const n = ok + fail + active + pending
  return `<section class="hd-box"><h2>Thống kê cuộc gọi</h2>${
    !n
      ? '<p class="hd-none">Chưa có cuộc gọi trong kỳ.</p>'
      : `
 <div class="hd-summary"><div class="hd-ring" style="background:conic-gradient(var(--acc) ${(100 * ok) / n}%,#e06a00 0 ${(100 * (ok + fail)) / n}%,#a3b0c0 0 ${(100 * (ok + fail + active)) / n}%,#e0a800 0)"><div><strong>${n}</strong>Cuộc gọi</div></div>
 <div>${[ok, fail, active, pending].map((v, i) => `<div>${dot(['var(--acc)', '#e06a00', '#a3b0c0', '#e0a800'][i])}${['Thành công', 'Thất bại', 'Đang gọi', 'Chờ hỗ trợ'][i]}<b>${v}</b></div>`).join('')}</div></div>
 <div class="hd-back">${icon('PhoneForwarded', 17)} Trong đó có <b>${again}</b> lượt gọi lại</div>`
  }</section>`
}

export function createDashboard({ icon, esc, refresh, open }) {
  let limit = 24,
    unit = 'day',
    filters = {},
    expanded = false,
    list = '',
    snapshot
  const action = (a, html) => `<button data-hd="${a}">${html}</button>`
  function view(d) {
    snapshot = d
    if (!d)
      return (
        '<div class="hd-none" role="alert">Chưa có dữ liệu tổng quan. ' +
        action('reload', 'Thử lại') +
        '</div>'
      )
    const { rows, starts } = d
    const filtered = rows.filter((p) => keys.every((k) => !filters[k] || filters[k] === p[k]))
    const series = levels.map((k) =>
      starts.map((_, i) => filtered.filter((p) => p.history[i] === k).length),
    )
    const unknown = filtered.filter((p) => p.level === 'unknown').length
    const options = keys
      .map((k, i) => {
        const choices =
          k === 'level'
            ? [...levels, 'unknown']
            : [...new Set(rows.map((p) => p[k]))].sort((a, b) => a.localeCompare(b, 'vi'))
        if (filters[k] && !choices.includes(filters[k])) choices.push(filters[k])
        const name = ['Tất cả bác sĩ', 'Tất cả bệnh lý', 'Mọi mức nguy cơ'][i]
        return `<label>${icon(['Stethoscope', 'HeartPulse', 'ListFilter'][i], 17)}<select data-filter="${k}" aria-label="${name}"><option value="">${name}</option>${choices.map((v, j) => `<option value="${esc(v)}" ${filters[k] === v ? 'selected' : ''}>${k === 'level' ? titles[j] || 'Chưa đủ dữ liệu' : esc(v)}</option>`).join('')}</select>${icon('ChevronDown', 14)}</label>`
      })
      .join('')
    const queue = filtered
      .filter((p) => (list ? p.level === list : p.order !== null))
      .sort((a, b) => a.order - b.order)
    const active = Object.values(filters).some(Boolean)
    const cards = levels
      .map((k, i) => {
        const v = series[i],
          n = v.at(-1)
        return `<button aria-label="${titles[i]}, ${n} người, ${pct(n, filtered.length)}" class="risk-tile risk-${k}" style="--tone:${colors[i]}" ${active ? 'data-hd="list-' + k + '"' : 'data-do="risk" data-id="' + k + '"'}><span><u>${icon(['ShieldCheck', 'Activity', 'TriangleAlert', 'Siren'][i], 19)}</u>${titles[i]}</span><div><strong>${n}</strong><small>${pct(n, filtered.length)}</small></div><svg viewBox="0 -3 96 40" preserveAspectRatio="none" aria-hidden="true">${line(v, 96, 34, Math.max(1, ...v), true)}</svg></button>`
      })
      .join('')
    return `<section id="hospital" class="risk-board" aria-label="Tổng quan bệnh viện">
 <div class="hd-tools">${options}${action('reset', icon('RefreshCw', 15) + ' Đặt lại')}<span></span>${action('reload', icon('RefreshCw', 15) + ' Làm mới')}</div>
 <div class="hd-status" role="status"></div>
 ${
   !filtered.length
     ? `<div class="hd-box hd-none">${rows.length ? 'Không có hồ sơ phù hợp. ' + action('reset', 'Xóa bộ lọc') : 'Chưa có hồ sơ người bệnh.'}</div>`
     : `
 <div class="hd-count"><b>${filtered.length} người bệnh</b> · Nguy cơ hiện tại ${unknown ? action('list-unknown', unknown + ' chưa đủ dữ liệu ' + icon('ChevronRight', 14)) : ''}</div>
 <div class="hd-cards">${cards}</div>
 <div class="hd-period"><span>${icon('CalendarDays', 16)} ${vn(starts[0])} – nay</span><div>${Object.entries(
   units,
 )
   .map(([k, t]) => `<button data-hd="${k}" aria-pressed="${k === d.unit}">${t}</button>`)
   .join('')}</div></div>
 <div class="hd-charts"><section class="hd-box"><h2>Xu hướng sức khỏe</h2><small>Nhóm đang lọc · Số người từng mức cuối kỳ (giờ Việt Nam), loại hồ sơ chưa phân mức. Kỳ cuối tính đến hiện tại.</small>${series.flat().some(Boolean) ? trend(series, starts, d.unit) : '<p class="hd-none">Chưa đủ dữ liệu phân mức.</p>'}</section>${phone(filtered, icon)}</div>
 <section class="hd-box hd-table"><div class="hd-top"><h2>${list ? titles[levels.indexOf(list)] || 'Chưa đủ dữ liệu' : 'Người bệnh cần ưu tiên'} <sup>${queue.length}</sup></h2>${list ? action('priority', 'Về ưu tiên') : queue.length > 4 ? action('expand', expanded ? 'Thu gọn' : 'Xem tất cả ' + icon('ArrowRight', 15)) : ''}</div>
 ${
   queue.length
     ? `<div class="hd-row hd-label"><span>Người bệnh</span><span>Nguy cơ</span><span>${units[d.unit]} qua</span><span>Lý do</span><span>Bác sĩ</span></div>${queue
         .slice(0, expanded ? limit : 4)
         .map(
           (p) =>
             `<button class="hd-row" data-hd="person-${p.id}"><span><u class="risk-${p.level}">${esc(
               p.name
                 .trim()
                 .split(/ +/)
                 .slice(-2)
                 .map((x) => x[0])
                 .join(''),
             )}</u><span><b>${esc(p.name)}</b><small>${esc(p.condition)}</small></span></span><span class="risk-tag risk-${p.level}"><i></i>${titles[levels.indexOf(p.level)] || 'Chưa phân mức'}</span><span class="hd-days" role="img" aria-label="Diễn biến: ${p.history.map((k) => titles[levels.indexOf(k)] || 'chưa phân mức').join(', ')}">${p.history.map((k) => dot(colors[levels.indexOf(k)] || '#a3b0c0')).join('')}</span><span>${esc(p.reason)}</span><span>${esc(p.owner)}</span>${icon('ChevronRight', 17)}</button>`,
         )
         .join('')}`
     : '<div class="hd-none">Không có người bệnh trong nhóm này.</div>'
 }${expanded && queue.length > limit ? action('more', 'Xem thêm 24 hồ sơ') : ''}</section>
 <details><summary>Cách tính và phạm vi bộ lọc</summary>Nguy cơ hiện tại và ưu tiên lấy từ CareLoop. Tiêu chí bản nháp, chưa được chuyên gia y tế thẩm định. Bác sĩ là người nhận ca gần nhất còn đang xử lý. Biểu đồ tính lại mức cuối ngày, tuần (từ thứ Hai) hoặc tháng của nhóm đang chọn theo giờ Việt Nam, bỏ qua người chưa phân mức. Kỳ cuối tính đến hiện tại. Lịch sử ước tính từ dữ liệu còn lưu, tối đa 40 cuộc gọi gần nhất mỗi người ở chế độ ngày và 200 ở chế độ tuần hoặc tháng. Cuộc gọi thành công gồm hoàn tất, mở ca, xác nhận. Chờ hỗ trợ được tính riêng. Thất bại gồm nhỡ máy, xác minh sai, gián đoạn hoặc dừng. Gọi lại có thể thuộc bất kỳ kết quả nào. Bộ lọc chỉ áp dụng cho phần tổng quan phía trên, không ẩn cảnh báo và hàng đợi trực.</details>`
 }
 </section>`
  }
  function draw() {
    const el = document.querySelector('#hospital')
    if (el) el.outerHTML = view(snapshot)
  }
  function status(error = false) {
    const el = document.querySelector('.hd-status')
    if (el)
      el.innerHTML = error
        ? 'Không thể cập nhật. Dữ liệu có thể đã cũ. ' + action('reload', 'Thử lại')
        : 'Đang cập nhật…'
  }
  async function load() {
    status()
    try {
      await refresh()
    } catch {
      status(true)
    }
  }
  document.addEventListener('change', (e) => {
    if (!e.target.matches('#hospital select')) return
    const k = e.target.dataset.filter
    filters[k] = e.target.value
    list = ''
    expanded = false
    draw()
    document.querySelector('[data-filter="' + k + '"]')?.focus()
  })
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-hd]')?.dataset.hd
    if (!a) return
    if (Object.hasOwn(units, a) || a === 'reload') {
      if (a !== 'reload') unit = a
      return load()
    }
    if (a.startsWith('person-')) return open(Number(a.slice(7)))
    if (a === 'reset') {
      filters = {}
      list = ''
      expanded = false
      unit = 'day'
      draw()
      if (snapshot.unit !== unit) return load()
    }
    if (a === 'more') {
      limit += 24
      draw()
      return
    }
    if (a === 'expand') {
      limit = 24
      expanded = !expanded
    }
    if (a === 'priority') {
      list = ''
      expanded = false
    }
    if (a.startsWith('list-')) {
      list = a.slice(5)
      expanded = true
    }
    draw()
    if (list) document.querySelector('.hd-table')?.scrollIntoView({ block: 'nearest' })
  })
  return {
    view,
    status,
    get unit() {
      return unit
    },
  }
}

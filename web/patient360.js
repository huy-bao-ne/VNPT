let person,
  tab = 0,
  q = '',
  from = '',
  to = ''
// Sáu phần của hồ sơ gom thành bốn nhóm. Nhóm có hai phần thì hiện thêm thanh nhỏ bên dưới.
const names = ['Tổng hợp', 'Bệnh án 12 tháng', 'Thuốc', 'Chỉ số', 'Cuộc gọi & ca', 'Nhật ký']
const groups = [
  ['Tổng hợp', [0]],
  ['Bệnh án 12 tháng', [1]],
  ['Thuốc và số đo', [2, 3]],
  ['Trò chuyện và ca mở', [4, 5]],
]
const groupOf = (i) => groups.find(([, list]) => list.includes(i))[1][0]
const date = (t) => new Date(t + 25200000).toISOString().slice(0, 10)
export function profileTabs(payload, esc) {
  const p = payload.person
  if (person !== p.id) {
    person = p.id
    tab = 0
    q = from = to = ''
  }
  function chart(key, title) {
    const a = payload.readings.filter((r) => Number.isFinite(r[key]))
    if (!a.length) return '<p>' + title + ' · Chưa có số đo</p>'
    const values = a.map((r) => r[key]),
      min = Math.min(...values),
      max = Math.max(...values)
    const points = values.map((v, i) => [
      5 + (290 * i) / Math.max(1, a.length - 1),
      65 - (60 * (v - min)) / Math.max(1, max - min),
    ])
    return `<article><b>${title} · ${values.at(-1)}</b><svg role="img" aria-label="${title}, từ ${min} đến ${max}" viewBox="0 0 300 72"><polyline fill="none" stroke="#2563eb" stroke-width="2" points="${points.join(' ')}"/>${points.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="3" fill="#1564c8"><title>${date(a[i].at)} · ${values[i]}</title></circle>`).join('')}</svg><small>${date(a[0].at)} — ${date(a.at(-1).at)}</small></article>`
  }
  const entries = [
    ...payload.callHistory.map((c) => [c.created, 'Cuộc gọi', c.aiSummary, 'call', c.id]),
    ...payload.risk.history.map((h) => [
      h.at,
      'Nguy cơ',
      [h.from, h.to, h.note].filter(Boolean).join(' → '),
      'timeline',
      h.caseId,
    ]),
    ...(payload.journal || []).map((r) => [r.at, r.kind, r.note, 'timeline', r.caseId]),
  ]
  entries.sort((a, b) => b[0] - a[0])
  const journal = `<div class="suite"><h2>Nhật ký gần đây</h2><p>14 cuộc gọi gần nhất, 30 sự kiện nguy cơ và tối đa 100 ghi nhận mỗi nhóm.</p><div class="suite-tools"><label>Tìm lịch sử<input type="search" data-find="q" value="${esc(q)}"></label><label>Từ ngày<input type="date" data-find="from" value="${from}"></label><label>Đến ngày<input type="date" data-find="to" value="${to}"></label></div><p role="status" id="match"></p>${entries.map(([at, k, text, a, id]) => `<article data-day="${date(at)}"><small>${new Date(at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} · ${esc(k)}</small><p>${esc(text)}</p>${id ? `<button class="link" data-do="${a}" data-id="${id}">Xem chi tiết</button>` : ''}</article>`).join('')}</div>`
  const h12 = payload.history12m
  const notes = [
    'Báo cáo và mức nguy cơ',
    h12 ? `${h12.totalVisits} lượt khám, ${h12.hospitalizations} lần nhập viện` : 'Chưa có dữ liệu',
    `${esc(p.med || 'Theo đơn')}, ${payload.readings.length} lần đo`,
    `${payload.callHistory.length} cuộc gọi, ${payload.total} ca`,
  ]
  return {
    nav: `<div class="suite-tabs" role="group" aria-label="Hồ sơ 360">${groups.map(([n, [i]], k) => `<button data-pt="${i}" aria-pressed="${groupOf(tab) === i}"><b>${n}</b><small>${notes[k]}</small></button>`).join('')}</div>
    ${groups
      .filter(([, list]) => list.length > 1)
      .map(
        ([n, [a, b]]) =>
          `<div class="seg" role="group" aria-label="${n}" data-pg="${a}" ${groupOf(tab) === a ? '' : 'hidden'}><button data-ps="${a}" aria-pressed="${tab === a}">${names[a]}</button><button data-pt="${b}" aria-pressed="${tab === b}">${names[b]}</button></div>`,
      )
      .join('')}`,
    start: (i) => `<div data-pane="${i}" ${tab === i ? '' : 'hidden'}>`,
    charts:
      '<div class="suite suite-grid">' +
      [
        ['sys', 'Tâm thu (mmHg)'],
        ['dia', 'Tâm trương (mmHg)'],
        ['pulse', 'Mạch (lần/phút)'],
        ['spo2', 'SpO₂ (%)'],
      ]
        .map((x) => chart(...x))
        .join('') +
      '</div>',
    journal,
  }
}
function filter() {
  let n = 0
  for (const el of document.querySelectorAll('[data-day]')) {
    const d = el.dataset.day
    el.hidden = !!(
      (from && d < from) ||
      (to && d > to) ||
      !el.textContent.toLowerCase().includes(q.toLowerCase())
    )
    if (!el.hidden) n++
  }
  const m = document.querySelector('#match')
  if (m) m.textContent = n ? n + ' ghi nhận' : 'Không có ghi nhận phù hợp'
}
document.addEventListener('input', (e) => {
  const k = e.target.dataset.find
  if (!k) return
  if (k === 'q') q = e.target.value
  if (k === 'from') from = e.target.value
  if (k === 'to') to = e.target.value
  filter()
})
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pt], [data-ps]')
  if (!b) return
  tab = Number(b.dataset.pt ?? b.dataset.ps)
  for (const t of document.querySelectorAll('.suite-tabs [data-pt]'))
    t.setAttribute('aria-pressed', String(Number(t.dataset.pt) === groupOf(tab)))
  for (const t of document.querySelectorAll('[data-pg] button'))
    t.setAttribute('aria-pressed', String(Number(t.dataset.pt ?? t.dataset.ps) === tab))
  for (const bar of document.querySelectorAll('[data-pg]'))
    bar.hidden = Number(bar.dataset.pg) !== groupOf(tab)
  for (const pane of document.querySelectorAll('[data-pane]'))
    pane.hidden = Number(pane.dataset.pane) !== tab
  filter()
})
export function restoreTabs() {
  if (tab === 5) filter()
}

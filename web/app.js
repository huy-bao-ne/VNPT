import { diary, dailySummary } from './wellness.js'
import { mountPrescription, copyPrescription } from './prescription.js'
import { browse, capture, renderDataRoom } from './data-room.js'
let lastReport = null
let session,
  recording,
  schedulePage = 1
import { recordVoice, playVoice } from './voice-client.js'
import {
  renderSchedulePage,
  renderVaultPage,
  renderGovernancePage,
  renderBenchmarkPage,
  renderVnptPage,
} from './portal-views.js'
import icons from './icons.js'

const $ = (s) => document.querySelector(s)
const dialog = $('dialog')
const icon = (name, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85" aria-hidden="true">${icons[name]}</svg>`
const esc = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const normalize = (t) =>
  t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
const pad = (n) => String(n).padStart(2, '0')
const code = (id) => 'CA-' + String(id).padStart(4, '0')
const pid = (id) => 'NB-' + String(id).padStart(4, '0')
const date = (ms, opts) =>
  new Date(ms).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', ...opts })
const time = (ms) => date(ms, { hour: '2-digit', minute: '2-digit' })
const short = (ms) => date(ms, { day: '2-digit', month: '2-digit' })
const when = (ms) => time(ms) + ' · ' + short(ms)
let index = 1,
  seq = 0,
  searchTimer,
  extraPeople = new Map(),
  subViewData = null
const person = (id) => data.people.find((p) => p.id === id) || extraPeople.get(id)
const age = (p) => Number(date(Date.now(), { year: 'numeric' })) - p.year + ' tuổi'
const priority = ['Khẩn cấp', 'Ưu tiên', 'Thường']
const states = { new: 'Chờ tiếp nhận', taken: 'Đang xử lý', closed: 'Đã đóng' }
const phases = {
  failed: 'Xác minh thất bại',
  case: 'Đã mở ca',
  done: 'Hoàn tất',
  ended: 'Đã dừng',
  missed: 'Không bắt máy (S1)',
  pending: 'Chưa được hỗ trợ',
  confirmed: 'Đã xác nhận',
}
const clinicalNav = [
  ['home', 'LayoutDashboard', 'Tổng quan'],
  ['cases', 'Inbox', 'Quản lý ca'],
  ['people', 'Users', 'Người bệnh'],
  ['schedule', 'CalendarClock', 'Lịch gọi S1'],
  ['history', 'History', 'Lịch sử gọi'],
]
const systemNav = [
  ['governance', 'Stethoscope', 'Phác đồ C4'],
  ['vnpt', 'Radio', 'Hệ sinh thái VNPT'],
  ['vault', 'ShieldCheck', 'Kho D1–D3 & Khóa'],
  ['datasets', 'FileText', 'Kho dữ liệu'],
  ['benchmark', 'ListChecks', 'Đo kiểm & 27 khối'],
]
const nav = [...clinicalNav, ...systemNav]
let data,
  selected,
  page = 'home',
  filter = 'open',
  level = 'all',
  query = '',
  call,
  callPollTimer,
  busy = false,
  reader,
  recognition,
  toastTimer
let sound = localStorage.sound === 'true',
  ttsRegion = localStorage.ttsRegion || '',
  ttsSpeed = Number(localStorage.ttsSpeed) || 1,
  seen = Number(localStorage.seen || 0)
const btn = (a, t, i, cl = 'btn', id = '') =>
  ['shredclip', 'editproto'].includes(a) && session?.role !== 'doctor'
    ? '<small>Chỉ bác sĩ được thao tác</small>'
    : `<button class="${cl}" data-do="${a}" data-id="${id}">${i ? icon(i) : ''}${t}</button>`
const ib = (a, i, title, id = '') =>
  `<button class="ib" data-do="${a}" data-id="${id}" aria-label="${title}" title="${title}">${icon(i, 19)}</button>`
const badge = (c) => `<span class="pill p${c.priority}"><i></i>${priority[c.priority]}</span>`
const empty = (t) => `<div class="empty">${icon('Inbox', 32)}${t}</div>`
const avatar = (p) =>
  `<span class="avatar av${(p.id - 1) % 6}">${p.name
    .split(' ')
    .slice(-2)
    .map((x) => x[0])
    .join('')}</span>`
const identity = (p) =>
  `<span class="identity">${avatar(p)}<span><b>${p.name}</b><small>${p.sex} · ${age(p)}</small></span></span>`

const viewHelpers = { esc, icon, btn, when, pid, code }

function toast(message) {
  if (dialog.open) {
    const feedback = $('.feedback')
    feedback.textContent = message
    feedback.scrollIntoView({ block: 'nearest' })
    return
  }
  $('#toast').textContent = message
  $('#toast').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 4000)
}
async function api(url, body, attempt = 0) {
  const r = await fetch(
    '/api/' + url,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
  )
  if (r.status === 401 && session && url !== 'auth/token') {
    location.reload()
    throw Error('Phiên đã hết hạn.')
  }
  const out = await r.json()
  if (!body && r.status === 503 && attempt < 3 && /^(state|revision|calls|cases)/.test(url)) {
    await new Promise((resolve) => setTimeout(resolve, 1000 + Math.random() * 400))
    return api(url, body, attempt + 1)
  }
  if (!r.ok) throw Error(out.error)
  return out
}
async function go(next, tab = 'open', id) {
  schedulePage = 1
  page = next
  filter = tab
  level = 'all'
  query = ''
  selected = id
  subViewData = null
  document.body.classList.remove('show-menu')
  index = 1
  await refresh()
  window.scrollTo(0, 0)
}
function chrome() {
  const total = data.values.at(-1)[1] + data.values.at(-1)[2]
  const navBtn =
    (cls) =>
    ([id, i, label]) =>
      btn(
        'go',
        label + (id === 'cases' ? '<span class="count">' + total + '</span>' : ''),
        i,
        cls + (page === id ? ' current' : ''),
        id,
      )
  $('aside').innerHTML =
    `<div class="brand"><img src="/logo.svg" alt=""><span>CareLoop<small class="vnpt-sub">VNPT AI Healthcare</small></span></div>
    <nav>
      <div class="nav-group">Chăm sóc ngoại trú</div>
      ${clinicalNav.map(navBtn('nav')).join('')}
      <a class="nav nav-patient" href="/patient" target="_blank" rel="noopener">${icon('PhoneCall')}Điện thoại Người bệnh</a>
      <div class="nav-group">Quản trị & VNPT AI</div>
      ${systemNav.map(navBtn('nav nav-sub')).join('')}
      ${btn('monitor', 'Vận hành', 'Activity', 'nav nav-sub')}
    </nav>
    <div class="side-bottom">
    <div class="vnpt-live-pill ${data.voice?.tts ? 'ok' : ''}"><i></i><span>${data.voice?.tts ? 'VNPT SmartVoice · Hoạt động' : 'Chế độ thử cục bộ'}</span></div>
    <div class="side-footer-links">${btn('help', 'Hướng dẫn', 'CircleHelp', 'nav nav-sub')}${btn('settings', 'Cài đặt', 'Settings', 'nav nav-sub')}</div></div>`
  $('header').innerHTML =
    `<div class="toolbar">${ib('menu', 'PanelLeft', 'Thu gọn hoặc mở menu')}<span class="divider"></span>${icon('Hospital', 19)} Phòng khám Ngoại trú <span class="brandname-pill">VNPT Voice Brandname · ${esc(data.voiceBrandname || 'BV_NGOAITRU')}</span></div>
    <div class="toolbar right"><span class="online"><i></i>${session.secure ? 'Đang trực' : 'Đang trực · Nội bộ'}</span><span class="notify">${ib('bell', 'Bell', 'Thông báo')}${data.events[0]?.id > seen ? '<i></i>' : ''}</span>
    <span class="divider"></span><button class="profile" data-do="profile"><span class="avatar">${session.role === 'doctor' ? 'BS' : 'MA'}</span><span>${session.role === 'doctor' ? 'Bác sĩ trực' : 'Minh Anh'}<small>${session.role === 'doctor' ? 'Bác sĩ' : 'Điều dưỡng'}</small></span>${icon('ChevronDown', 16)}</button></div>`
}
function spark(values, k) {
  const low = Math.min(...values),
    range = Math.max(...values) - low || 1
  let last = 0
  const d = values
    .map((v, i) => {
      const y = 30 - ((v - low) / range) * 26,
        x = (i * 100) / Math.max(1, values.length - 1),
        dx = 50 / Math.max(1, values.length - 1)
      const shape = i ? `C${x - dx} ${last} ${x - dx} ${y} ${x} ${y}` : 'M0 ' + y
      last = y
      return shape
    })
    .join(' ')
  return `<svg class="spark" viewBox="0 0 102 40" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="fill${k}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path d="${d}V40H0Z" fill="url(#fill${k})"/><path d="${d}" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`
}
function metrics() {
  const latest = data.values.at(-1)
  const urgentCount = data.cases.filter((c) => c.priority === 0 && c.status !== 'closed').length
  const list = [
    [
      'Clock3',
      'Chờ tiếp nhận',
      urgentCount ? `${urgentCount} ca khẩn đang mở` : 'Cần tiếp nhận',
      'SLA 90s',
      'cases',
      'new',
      1,
      'amber',
      Math.min(100, latest[1] * 10),
    ],
    [
      'Activity',
      'Đang xử lý',
      'Đang hỗ trợ & gọi lại',
      'Đang trực',
      'cases',
      'taken',
      2,
      'blue',
      Math.min(100, latest[2] * 12),
    ],
    [
      'CircleCheckBig',
      'Đã đóng ca',
      'Xác nhận an toàn',
      '24 giờ',
      'cases',
      'closed',
      3,
      'green',
      Math.min(100, latest[3] * 8),
    ],
    [
      'PhoneCall',
      'Tổng cuộc gọi',
      '60 hồ sơ ngoại trú',
      'Hôm nay',
      'history',
      'open',
      0,
      'slate',
      Math.min(100, latest[0] * 3),
    ],
  ]
  return (
    '<section class="metrics">' +
    list
      .map(
        ([i, label, sub, tag, target, tab, idx, tone, pct]) =>
          `<button data-do="metric" data-id="${target}-${tab}" class="card kpi-card tone-${tone}">
            <div class="kpi-head">
              <span class="kpi-icon">${icon(i, 18)}</span>
              <span class="kpi-label">${label}</span>
              <span class="kpi-tag">${tag}</span>
            </div>
            <div class="kpi-body">
              <strong class="kpi-num">${pad(latest[idx])}</strong>
              <small class="kpi-sub">${sub}</small>
            </div>
            <div class="kpi-bar"><i style="width:${Math.max(12, pct)}%"></i></div>
          </button>`,
      )
      .join('') +
    '</section>'
  )
}
function shiftStatusBar() {
  const urgentNew = data.cases.filter((c) => c.priority === 0 && c.status === 'new')
  const urgentTaken = data.cases.filter((c) => c.priority === 0 && c.status === 'taken')
  const p0 = data.cases.filter((c) => c.priority === 0 && c.status !== 'closed').length
  const p1 = data.cases.filter((c) => c.priority === 1 && c.status !== 'closed').length
  const p2 = data.cases.filter((c) => c.priority === 2 && c.status !== 'closed').length
  const openTotal = Math.max(1, p0 + p1 + p2)
  const isDoc = session.role === 'doctor'
  const switchBtn = session.localDemo
    ? btn(
        'switchrole',
        isDoc ? 'Đổi vai Điều dưỡng' : 'Đổi vai Bác sĩ',
        'UserRoundCheck',
        'btn',
        isDoc ? 'nurse' : 'doctor',
      )
    : ''
  const alertType = urgentNew.length ? 'urgent' : urgentTaken.length ? 'warn' : 'ok'
  const focusCase = urgentNew[0] || urgentTaken[0]
  const focusPerson = focusCase ? person(focusCase.person) : null
  const headline = urgentNew.length
    ? `KHẨN CẤP CHỜ TIẾP NHẬN (${urgentNew.length} ca)`
    : urgentTaken.length
      ? `Đang xử lý ${urgentTaken.length} ca khẩn cấp`
      : 'Tình trạng ca trực ổn định · Không có ca khẩn cấp'
  const desc = focusCase
    ? `${esc(focusPerson?.name || '')} · ${esc(focusCase.issue)} · ${urgentNew.length ? 'Cần tiếp nhận ngay' : 'Chờ xác nhận gọi lại'}`
    : `60 bệnh nhân ngoại trú đang theo dõi · Vai trò: ${isDoc ? 'Bác sĩ trực' : 'Điều dưỡng trực'}`
  return `<section class="command-bar">
    <div class="status-strip ${alertType}" ${urgentNew.length ? 'role="alert"' : ''}>
      <div class="status-strip-main">
        <span class="status-dot"></span>
        <div><strong>${headline}</strong><span>${desc}</span></div>
      </div>
      <div class="actions status-actions">
        ${focusCase ? btn('select', urgentNew.length ? 'Xử lý ngay' : 'Xem ca khẩn', 'ArrowRight', urgentNew.length ? 'btn urgent' : 'btn', focusCase.id) : ''}
        <a class="btn" href="/patient" target="_blank" rel="noopener">${icon('PhoneCall', 15)} Điện thoại BN</a>
        ${switchBtn}
      </div>
    </div>
    <div class="card triage-dist">
      <div class="between"><b>Phân bổ ca đang mở</b><small>${p0 + p1 + p2} ca</small></div>
      <div class="dist-bar" aria-label="Phân bổ mức độ ca">
        <i style="width:${(p0 / openTotal) * 100}%;background:#dc2626"></i>
        <i style="width:${(p1 / openTotal) * 100}%;background:#d97706"></i>
        <i style="width:${(p2 / openTotal) * 100}%;background:#005eb8"></i>
      </div>
      <div class="dist-legend">
        <span><i style="background:#dc2626"></i>Khẩn: <b>${p0}</b></span>
        <span><i style="background:#d97706"></i>Ưu tiên: <b>${p1}</b></span>
        <span><i style="background:#005eb8"></i>Thường: <b>${p2}</b></span>
      </div>
    </div>
  </section>`
}
function render() {
  chrome()
  const title = page === 'home' ? 'Tổng quan ca trực' : nav.find((n) => n[0] === page)[2]
  const today = date(Date.now(), {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
  const headerHtml = `<div class="heading"><div><h1>${title}</h1><div class="date">${icon('CalendarDays', 16)}${today[0].toUpperCase() + today.slice(1)}</div></div>
    ${btn('simulate', 'Mô phỏng cuộc gọi', 'PhoneOutgoing', 'btn primary')}</div>`

  if (['schedule', 'vault', 'governance', 'vnpt', 'datasets', 'benchmark'].includes(page)) {
    const bodyHtml = !subViewData
      ? empty('Đang tải phân hệ…')
      : page === 'datasets'
        ? renderDataRoom(subViewData, viewHelpers)
        : page === 'schedule'
          ? renderSchedulePage(subViewData, viewHelpers)
          : page === 'vault'
            ? renderVaultPage(subViewData, viewHelpers)
            : page === 'governance'
              ? renderGovernancePage(subViewData, viewHelpers)
              : page === 'vnpt'
                ? renderVnptPage(subViewData, viewHelpers)
                : renderBenchmarkPage(subViewData, viewHelpers)
    $('main').innerHTML = headerHtml + bodyHtml
    if (page === 'vnpt' && subViewData) mountPrescription(subViewData.samples)
    return
  }

  $('main').innerHTML = `${headerHtml}
    ${page === 'home' ? shiftStatusBar() + metrics() : ''}
    ${
      ['home', 'cases'].includes(page)
        ? `<div class="panels"><section class="card queue"><div class="panel-title"><h2>${page === 'home' ? 'Hàng đợi xử lý' : 'Danh sách ca'} <span class="count" id="total"></span></h2>
    <div class="actions">${ib('search', 'Search', 'Tìm ca')}${ib('filter', 'ListFilter', 'Lọc mức ưu tiên')}</div></div>
    <div id="tools" hidden>${searchField()}<select id="level" aria-label="Mức ưu tiên"><option value="all">Mọi mức</option>${priority.map((s, i) => '<option value="' + i + '">' + s + '</option>').join('')}</select></div>
    <div class="tabs-bar">
      <div class="tabs">${[['open', 'Tất cả'], ['new', 'Chờ tiếp nhận'], ['taken', 'Đang xử lý'], ...(page === 'cases' ? [['closed', 'Đã đóng']] : [])].map(([id, t]) => btn('tab', t, '', 'tab', id)).join('')}</div>
      <div class="prio-filters" aria-label="Lọc nhanh mức độ">
        ${[
          ['all', 'Mọi mức'],
          ['0', 'Khẩn cấp'],
          ['1', 'Ưu tiên'],
          ['2', 'Thường'],
        ]
          .map(
            ([val, label]) =>
              `<button type="button" class="prio-chip pr-${val} ${level === val ? 'active' : ''}" data-do="setlevel" data-id="${val}">${label}</button>`,
          )
          .join('')}
      </div>
    </div>
    <div id="rows"></div><div id="pager"></div></section><section class="card detail" id="detail"></section></div>`
        : `<section class="card catalog"><div class="panel-title"><h2>${page === 'people' ? 'Hồ sơ người bệnh (60 mẫu)' : 'Nhật ký cuộc gọi'}</h2>${searchField()}</div><div id="rows"></div><div id="pager"></div></section>`
    }`
  $('#query').value = query
  if ($('#level')) {
    $('#level').value = level
    $('#tools').hidden = !query && level === 'all'
  }
  rows()
}
function searchField() {
  return `<label class="search">${icon('Search', 16)}<input id="query" maxlength="80" placeholder="Tìm người bệnh, mã NB / PS…" aria-label="Tìm kiếm"></label>`
}
function rows() {
  if (!['home', 'cases', 'people', 'history'].includes(page)) return
  const pages = Math.ceil(data.total / data.limit)
  $('#pager').innerHTML =
    pages > 1
      ? `<div class="paging"><span>${data.total.toLocaleString('vi-VN')} kết quả</span><div>${index > 1 ? ib('prev', 'ChevronLeft', 'Trang trước') : ''} ${index} / ${pages} ${index < pages ? ib('next', 'ChevronRight', 'Trang sau') : ''}</div></div>`
      : ''
  if (page === 'people' || page === 'history') {
    const items =
      page === 'people'
        ? data.catalog
            .map(person)
            .map(
              (p) =>
                `<button class="catalog-row" data-do="person" data-id="${p.id}">${identity(p)}<span><b>${esc(p.condition || 'Ngoại trú')}</b><small>${pid(p.id)} · Thuốc: ${esc(p.med || 'theo đơn')} · Tái khám ${p.days} ngày</small></span><span class="pill ${p.opened ? 'p1' : 'p2'}"><i></i>${p.opened ? p.opened + ' ca mở' : 'Ổn định'}</span>${icon('ChevronRight')}</button>`,
            )
        : data.calls.map(
            (c) =>
              `<button class="catalog-row" data-do="call" data-id="${c.id}">${identity(person(c.person))}<span><b>#${c.id} · ${c.parent ? 'Gọi lại xác nhận' : 'Gọi hỏi thăm định kỳ'}</b><small>${when(c.created)}</small></span><span class="pill ${c.phase === 'case' ? 'p0' : c.phase === 'missed' ? 'p1' : 'p2'}"><i></i>${phases[c.phase] || 'Đang diễn ra'}</span>${icon('ChevronRight')}</button>`,
          )
    $('#rows').innerHTML = items.join('') || empty('Không có kết quả')
    return
  }
  document
    .querySelectorAll('.tab')
    .forEach((t) => t.classList.toggle('active', t.dataset.id === filter))
  const items = data.cases
  if (!items.some((c) => c.id === selected)) selected = items[0]?.id
  $('#total').textContent = data.total
  $('#rows').innerHTML = items.length
    ? `<div class="row labels"><span>Người bệnh</span><span>Tình trạng / Vấn đề</span><span>Xử lý</span><span>Mức độ</span></div>` +
      items
        .map(
          (c) =>
            `<button class="row row-p${c.priority} ${selected === c.id ? 'chosen' : ''}" data-do="select" data-id="${c.id}">${identity(person(c.person))}
    <span class="issue">${esc(c.issue)}<small>${esc(person(c.person)?.condition || 'Ngoại trú')} · ${time(c.created)}</small></span>
    <span class="state-chip st-${c.status}">${states[c.status]}</span>${badge(c)}${icon('ChevronRight', 16)}</button>`,
        )
        .join('')
    : empty('Không có ca phù hợp')
  detail()
}
function waveform() {
  return `<span class="wave">${Array.from({ length: 64 }, (_, i) => '<i style="height:' + Math.round(3 + Math.abs(Math.sin(i * 3.75) * Math.cos(i * 0.26)) * 23) + 'px"></i>').join('')}</span>`
}
function summaryBox(callId, lines, verified) {
  if (!lines?.length) return ''
  return `<div class="summary-card">
    <div class="summary-head"><span>${icon('FileText', 15)} Phiếu tóm tắt A4</span>${verified ? `<small class="verified">${icon('ShieldCheck', 13)} Đã khớp câu gốc</small>` : ''}</div>
    ${lines
      .map(
        (r) =>
          `<button class="summary-line" data-do="cite" data-id="${callId}-${r.turn}" title="Mở hội thoại gốc tại lượt #${r.turn}">
            <div><b>${esc(r.category)}:</b> ${esc(r.summary)}</div>
            <small>Lượt #${r.turn} · “${esc(r.quote)}”</small>
          </button>`,
      )
      .join('')}
  </div>`
}
function actions(c) {
  if (c.status === 'closed')
    return btn('timeline', 'Xem kết quả xử lý', 'ClipboardCheck', 'btn wide', c.id)
  if (c.status === 'new')
    return btn('take', 'Tiếp nhận ca', 'UserRoundCheck', 'btn primary wide', c.id)
  return (
    btn('callback', 'Gọi lại xác nhận', 'PhoneCall', 'btn primary wide', c.id) +
    btn('manual', 'Đóng ca có lý do', '', 'link wide', c.id)
  )
}
function detail() {
  const c = data.cases.find((c) => c.id === selected)
  if (!c) {
    $('#detail').innerHTML = empty('Chọn ca để xem chi tiết')
    return
  }
  const p = person(c.person)
  const stepIndex = c.status === 'new' ? 1 : c.status === 'taken' ? 2 : 3
  const leftPills = p.dispensed
    ? Math.max(0, p.dispensed - (p.elapsedDays || 0) * (p.daily || 1))
    : null
  const leftDays = leftPills != null ? Math.floor(leftPills / Math.max(1, p.daily || 1)) : null
  const clipBadge = c.audioClip
    ? c.audioClip.destroyedAt
      ? `<div class="d3-pill shredded">${icon('ShieldCheck', 14)} Kho D3: Đã hủy khóa C3 (${esc(c.audioClip.clipId)})</div>`
      : `<button class="d3-pill" data-do="playclip" data-id="${esc(c.audioClip.clipId)}">${icon('ShieldCheck', 14)} ${c.audioClip.origin === 'microphone' ? 'Nghe bản ghi micro' : 'Âm mẫu mô phỏng'} (${esc(c.audioClip.algorithm)} · ${esc(c.audioClip.clipId)})</button>`
    : ''
  $('#detail').innerHTML =
    `<div class="panel-title"><h2>Hồ sơ xử lý ca</h2><button class="case-id" data-do="timeline" data-id="${c.id}">#${code(c.id)} ${icon('ArrowUpRight', 15)}</button></div>
    <div class="case-status-header p${c.priority}">
      <div class="between">
        <button data-do="person" data-id="${p.id}">${identity(p)}</button>
        ${badge(c)}
      </div>
      <div class="case-status-meta">
        <span><b>Vấn đề:</b> ${esc(c.issue)}</span>
        <span class="sla-box">${c.status === 'closed' ? 'Đã đóng · ' + short(c.closed) : c.taken ? 'Đã tiếp nhận · ' + time(c.taken) : 'Hạn tiếp nhận: <b id="due"></b>'}</span>
      </div>
    </div>
    <div class="detail-body">
    <div class="case-steps" aria-label="Tiến trình xử lý ca">
      <span class="${stepIndex > 1 ? 'done' : 'active'}"><i>${stepIndex > 1 ? '✓' : '1'}</i>Tiếp nhận</span>
      <span class="${stepIndex > 2 ? 'done' : stepIndex === 2 ? 'active' : ''}"><i>${stepIndex > 2 ? '✓' : '2'}</i>Gọi lại</span>
      <span class="${stepIndex === 3 ? 'done' : ''}"><i>${stepIndex === 3 ? '✓' : '3'}</i>Đóng ca</span>
    </div>
    <div class="detail-actions" style="margin-bottom:14px">${actions(c)}</div>
    <div class="clinical-snapshot">
      <div><span>Bệnh nền</span><b>${esc(p.condition || 'Ngoại trú')}</b></div>
      <div><span>Thuốc đang dùng</span><b class="${leftDays != null && leftDays < p.days ? 'warn-txt' : ''}">${esc(p.med || 'Chưa rõ')}${leftDays != null ? ' · còn ~' + leftDays + ' ngày' : ''}</b></div>
      <div><span>Người thân khẩn</span><b>${p.relative ? esc(p.relativeName || 'Đã đăng ký') : 'Chưa đồng ý báo'}</b></div>
      <div><span>Phụ trách ca</span><b>${c.taken ? 'ĐD. Minh Anh' : 'Chưa có người nhận'}</b></div>
    </div>
    <div id="live-clinical-telemetry" class="live-telemetry-slot"><small class="hint">Đang tải sinh hiệu, biểu đồ huyết áp & nhật ký xử lý…</small></div>
    <div class="quote quote-p${c.priority}"><div class="quote-title">${icon('AudioLines', 17)} ${c.callId ? 'Lời kể trực tiếp của người bệnh' : 'Cảnh báo từ thiết bị đo'}</div><p>“${esc(c.quote)}”</p>
      <button class="player" data-do="read" data-id="${c.id}" title="Đọc lại bằng ${data.voice.tts ? 'VNPT SmartVoice' : 'giọng tổng hợp'}"><span class="play">${icon('Play', 13)}</span>${waveform()}<span>Nghe lại lời kể</span></button>
      ${clipBadge}
    </div>
    ${c.detail ? '<p class="hint" style="margin-bottom:12px">' + esc(c.detail) + '</p>' : ''}
    ${summaryBox(c.callId, c.summary, c.summaryVerified)}
    <div id="live-case-timeline" class="inline-timeline-slot"></div>
    <div class="secondary-actions">
      ${c.callId ? btn('hispush', 'Đẩy VNPT HIS', 'Hospital', 'btn', c.id) : btn('daily', 'Nhật ký số đo', 'Activity', 'btn', c.person)}
      ${btn('person', 'Hồ sơ chi tiết', 'UserRound', 'btn', p.id)}
      ${btn('timeline', 'Xem nhật ký ca', 'History', 'btn', c.id)}
    </div>
    </div>`
  deadline()
  enrichDetail(c)
}
async function enrichDetail(c) {
  const caseId = c.id
  try {
    const [prof, tl] = await Promise.all([api('people/' + c.person), api('cases/' + caseId)])
    if (selected !== caseId) return
    const slot = $('#live-clinical-telemetry')
    if (slot && prof) {
      const v = prof.vitals
      const readings = prof.readings || []
      const med = prof.medication
      const bpStatus =
        v?.status === 'urgent'
          ? { cls: 'p0', text: 'Vượt ngưỡng khẩn' }
          : v?.status === 'threshold'
            ? { cls: 'p1', text: 'Cao hơn ngưỡng' }
            : v?.status === 'drift'
              ? { cls: 'p1', text: 'CUSUM tăng chậm' }
              : { cls: 'p2', text: 'Ổn định theo mốc' }
      const cusumPct = v
        ? Math.min(100, Math.round((Number(v.cusum || 0) / Math.max(1, v.threshold || 10)) * 100))
        : 0
      const medPct = med?.dispensed
        ? Math.min(100, Math.round((med.estimatedLeft / med.dispensed) * 100))
        : 0
      slot.innerHTML = `<div class="telemetry-panel">
        <div class="between" style="margin-bottom:8px">
          <b class="tele-title">${icon('HeartPulse', 15)} Sinh hiệu & Huyết áp</b>
          <span class="pill ${bpStatus.cls}"><i></i>${bpStatus.text}</span>
        </div>
        ${
          v?.latest
            ? `<div class="tele-grid">
                <div><span>Huyết áp mới nhất</span><strong class="${v.latest.sys >= 160 ? 'danger' : ''}">${v.latest.sys}/${v.latest.dia} <small>mmHg</small></strong></div>
                <div><span>Mốc cá nhân (21 lần)</span><strong>${v.baseline ? `${v.baseline.sys}/${v.baseline.dia}` : 'Đang lập'} <small>mmHg</small></strong></div>
                <div><span>Chỉ số CUSUM</span><strong>${v.cusum} <small>/ h=${v.threshold}</small></strong></div>
              </div>
              <div class="meter-row"><small>Xu hướng tăng chậm CUSUM</small><div class="meter"><i style="width:${cusumPct}%;background:${cusumPct >= 80 ? '#dc2626' : cusumPct >= 50 ? '#d97706' : '#005eb8'}"></i></div></div>
              ${
                readings.length >= 2
                  ? `<div class="mini-bp-chart">${spark(
                      readings.map((r) => r.sys),
                      'inlinebp' + caseId,
                    )}</div>`
                  : ''
              }`
            : '<small class="hint">Chưa có chuỗi đo huyết áp gần đây.</small>'
        }
        ${
          med
            ? `<div class="meter-row" style="margin-top:8px"><small>Thuốc ${esc(prof.person.med)}: còn ~<b>${med.estimatedLeft}/${med.dispensed} viên</b> (tái khám sau ${prof.person.days} ngày)</small><div class="meter"><i style="width:${medPct}%;background:${med.lowBeforeVisit ? '#d97706' : '#059669'}"></i></div></div>`
            : ''
        }
      </div>`
    }
    const tlSlot = $('#live-case-timeline')
    if (tlSlot && tl?.events?.length) {
      const evs = tl.events.filter((e) => e.caseId === caseId).slice(0, 4)
      if (evs.length) {
        tlSlot.innerHTML = `<div class="inline-timeline">
          <b>${icon('History', 14)} Tiến trình xử lý trực tiếp</b>
          ${evs.map((e) => `<div><span>${esc(e.note)}</span><small>${when(e.at)}</small></div>`).join('')}
        </div>`
      }
    }
  } catch {}
}
function deadline() {
  const c = data.cases.find((c) => c.id === selected)
  if (!$('#due') || !c) return
  const sec = Math.ceil((c.deadline - Date.now()) / 1000)
  $('#due').textContent =
    sec <= 0
      ? 'Quá hạn · ' + time(c.deadline)
      : sec < 600
        ? pad(Math.floor(sec / 60)) + ':' + pad(sec % 60)
        : when(c.deadline)
  if (sec <= 0) $('#due').className = 'danger'
}

function modal(title, body, cls = '') {
  stopAudio()
  dialog.className = cls
  dialog.innerHTML = `<div class="panel-title"><h2>${title}</h2>${ib('dismiss', 'X', 'Đóng')}</div><div class="modal-body">${body}<div class="feedback" role="status"></div></div>`
  dialog.scrollTop = 0
  if (!dialog.open) dialog.showModal()
}
async function timeline(id) {
  const { item: c, person: p, events } = await api('cases/' + id)
  extraPeople.set(p.id, p)
  modal(
    'Nhật ký ' + code(id),
    `<div class="between">${identity(person(c.person))}${badge(c)}</div>
    <h3>${esc(c.issue)} · ${states[c.status]}</h3>
    ${summaryBox(c.callId, c.summary, c.summaryVerified)}
    <div class="timeline">${events
      .filter((e) => e.caseId === id)
      .map((e) => `<div><b>${esc(e.note)}</b><small>${when(e.at)}</small></div>`)
      .join('')}</div>
    ${c.callId ? btn('call', 'Xem hội thoại gốc', 'MessageSquareText', 'btn wide', c.callId) : btn('daily', 'Mở nhật ký số đo', 'Activity', 'btn wide', c.person)}
    ${btn('focus', 'Mở ca trên bảng điều dưỡng', 'ArrowRight', 'link wide', id)}`,
  )
}
async function profile(id, offset = 0) {
  const {
    person: p,
    separatedStores,
    wellness,
    vitals,
    readings = [],
    medication,
    missedStreak = 0,
    cases: list,
    total,
  } = await api('people/' + id + '?offset=' + offset)
  extraPeople.set(id, p)
  const cusumLabel =
    vitals?.status === 'urgent'
      ? '<span class="pill p0"><i></i>Vượt ngưỡng khẩn</span>'
      : vitals?.status === 'threshold'
        ? '<span class="pill p1"><i></i>Vượt ngưỡng tuyệt đối</span>'
        : vitals?.status === 'drift'
          ? '<span class="pill p1"><i></i>CUSUM báo tăng chậm</span>'
          : vitals?.baselineLocked
            ? '<span class="pill p2"><i></i>Ổn định theo mốc riêng</span>'
            : '<span class="pill p2">Chưa đủ mốc riêng</span>'
  const vitalsBlock =
    vitals?.latest && readings.length >= 1
      ? `<div class="vitals-card">
          <div class="between"><b>${icon('HeartPulse', 16)} Theo dõi huyết áp & CUSUM (S3)</b>${cusumLabel}</div>
          <div class="vitals-grid">
            <div><small>Số đo gần nhất</small><b>${vitals.latest.sys}/${vitals.latest.dia} mmHg</b></div>
            <div><small>Mốc riêng (21 lần đầu)</small><b>${vitals.baseline ? `${vitals.baseline.sys}/${vitals.baseline.dia} mmHg` : 'Chưa khóa mốc'}</b></div>
            <div><small>Tích lũy CUSUM</small><b>${vitals.cusum} / h=${vitals.threshold}</b></div>
          </div>
          <div class="vitals-chart">${spark(
            readings.map((r) => r.sys),
            'bp',
          )}</div>
        </div>`
      : readings.length
        ? '<p class="hint">Đã đổi đơn. Đang lập mốc mới từ các lần đo tiếp theo. Số đo cũ vẫn được giữ.</p>'
        : ''
  const storeSplit = separatedStores?.d2
    ? `<div class="split-stores">
        <div><small>Kho D1 (Danh tính)</small><b>${esc(p.phone || '090xxxxxxx')}</b><small>${esc(p.address || 'Địa chỉ mẫu')}</small></div>
        <div><small>Kho D2 (Ẩn danh)</small><b class="mono">${esc(p.pseudoId)}</b><small>Phác đồ ${esc(p.protocol || 'THA-v2.1')} · ${p.mode === 'extended' ? 'Thiết bị G2' : 'Cơ bản'}</small></div>
      </div>`
    : ''
  const medBlock = medication
    ? `<div class="hint ${medication.lowBeforeVisit ? 'warn-box' : ''}">
        <b>A6 · Đơn mẫu ${esc(p.med)} (${p.daily} viên/ngày):</b> Cấp ${medication.dispensed} viên cách đây ${medication.elapsed} ngày — ước tính còn <b>~${medication.estimatedLeft} viên</b> cho <b>${p.days} ngày</b> tới lịch tái khám.${medication.lowBeforeVisit ? ' Cần nhắc người bệnh đếm lại thuốc trong cuộc gọi.' : ''}
      </div>`
    : ''
  modal(
    'Hồ sơ ' + pid(id),
    `${identity(p)}
    <p>Năm sinh mẫu <b>${p.year}</b> · Bệnh mạn tính: <b>${esc(p.condition || 'Tăng huyết áp')}</b> · Tái khám sau <b>${p.days} ngày</b></p>
    ${storeSplit}
    ${medBlock}
    ${vitalsBlock}
    ${dailySummary(wellness, id, viewHelpers)}
    <div class="device-box">
      <small><b>Chế độ mở rộng (G2):</b> Mô phỏng nhận số đo từ máy đo huyết áp hoặc đồng hồ thông minh tại nhà</small>
      <div class="actions" style="margin-top:7px;flex-wrap:wrap">
        ${btn('device', 'Máy đo: 126/78 (ổn)', 'Activity', 'chip', `${id}-126-78-bp_monitor`)}
        ${btn('device', 'Đồng hồ: 168/102 (cao)', 'HeartPulse', 'chip', `${id}-168-102-smartwatch`)}
      </div>
    </div>
    <p>${p.relative ? `Đã đồng ý báo người thân khi có ca khẩn (${esc(p.relativeName || 'đã đăng ký')}).` : 'Chưa cho phép báo người thân.'}${missedStreak ? ` · Đang có <b>${missedStreak} lượt</b> chưa bắt máy (S1).` : ''}</p>
    <div class="actions" style="gap:8px;flex-wrap:wrap;margin:12px 0">
      ${btn('start', 'Gọi mô phỏng', 'PhoneOutgoing', 'btn primary', id)}
      <a class="btn" href="/patient?person=${id}" target="_blank" rel="noopener">${icon('PhoneCall', 16)} Mở điện thoại bác này ↗</a>
    </div>
    <h3>Lịch sử ca</h3>${list.map((c) => `<button class="list" data-do="timeline" data-id="${c.id}"><span>${esc(c.issue)}<small>${code(c.id)} · ${when(c.created)} · ${states[c.status]}</small></span>${icon('ChevronRight')}</button>`).join('') || empty('Chưa có ca')}${offset ? btn('more', 'Trang trước', 'ChevronLeft', 'link', id + '-' + (offset - 20)) : ''}${offset + 20 < total ? btn('more', 'Xem thêm', 'ChevronRight', 'link', id + '-' + (offset + 20)) : ''}`,
  )
}
function voiceOptionsHtml() {
  const voices = data.voice?.voices || [
    { id: 'female_north', label: 'Nữ miền Bắc (VNPT)' },
    { id: 'male_north', label: 'Nam miền Bắc (VNPT)' },
    { id: 'female_central', label: 'Nữ miền Trung (VNPT)' },
    { id: 'male_central', label: 'Nam miền Trung (VNPT)' },
    { id: 'female_south', label: 'Nữ miền Nam (VNPT)' },
    { id: 'male_south', label: 'Nam miền Nam (VNPT)' },
  ]
  const currentRegion = ttsRegion || data.voice?.defaultRegion || 'female_north'
  return `<label>Giọng đọc VNPT SmartVoice (3 miền)<select id="tts-region">${voices.map((v) => `<option value="${esc(v.id)}" ${v.id === currentRegion ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
  <label>Tốc độ đọc<select id="tts-speed"><option value="0.9" ${ttsSpeed === 0.9 ? 'selected' : ''}>0,9x · Chậm rõ cho người cao tuổi</option><option value="1" ${ttsSpeed === 1 ? 'selected' : ''}>1,0x · Chuẩn</option><option value="1.1" ${ttsSpeed === 1.1 ? 'selected' : ''}>1,1x · Nhanh nhẹ</option></select></label>`
}
function simulate() {
  modal(
    'Mô phỏng cuộc gọi',
    `
    <p class="sub">Thử nhanh tại đây hoặc <a href="/patient" target="_blank" rel="noopener"><b>mở màn hình Điện thoại chữ lớn cho Người cao tuổi (/patient) ↗</b></a>.</p>
    <label>Người bệnh mẫu<select id="person">${data.people
      .slice(0, 20)
      .map((p) => `<option value="${p.id}">${p.name} · ${p.year}</option>`)
      .join('')}</select></label>
    <label class="toggle"><input type="checkbox" id="sound" ${sound ? 'checked' : ''}> Đọc lời trợ lý bằng ${data.voice.tts ? 'VNPT SmartVoice' : 'giọng trình duyệt'}</label>
    ${data.voice.tts ? voiceOptionsHtml() : ''}
    <p class="hint">${voiceInfo()} Bạn có thể gõ hoặc chọn câu mẫu.</p>
    ${btn('start', 'Bắt đầu cuộc gọi', 'PhoneOutgoing', 'btn primary wide')}`,
  )
}
function choices(p) {
  switch (call.phase) {
    case 'verify':
      return [String(p.year), '1900']
    case 'follow':
      return ['Từ hôm qua, hôm nay bác thấy mệt hơn.', 'Bác không nhớ rõ.']
    case 'ask':
      return [
        'Dạo này bác ăn uống kém.',
        'Chiều mang dép thấy hơi chật.',
        'Còn hai viên, tuần sau con bác mới về.',
        'Huyết áp sáng nay 165/98.',
        'Hôm nay bác nặng 58,2 kg.',
        'Đêm qua bác ngủ được 6 giờ.',
        'Bác đang đau ngực dữ dội, khó thở quá.',
        'Bác không đau ngực, cũng không khó thở.',
        'Bác muốn đổi lịch tái khám.',
        'Không ạ.',
      ]
    case 'count':
      return [
        'Bác đếm lại còn hai viên ' + p.med + '.',
        'Còn tám viên ' + p.med + '.',
        'Bác không nhớ tên thuốc.',
      ]
    case 'clarify':
      return [
        normalize(call.turns.at(-1).text).includes('dep') ? 'Chân bác sưng lên.' : 'Đúng rồi.',
        'Không phải ạ.',
      ]
    case 'callback':
      return ['Đã được hỗ trợ rồi.', 'Chưa được hỗ trợ.']
  }
  return []
}
function preCallBanner(p, c) {
  if (c.parent || !p?.dispensed) return ''
  const left = Math.max(0, p.dispensed - (p.elapsedDays || 0) * (p.daily || 1))
  const daysLeft = Math.floor(left / (p.daily || 1))
  if (daysLeft >= p.days) return ''
  return `<div class="precall-note">${icon('Pill', 15)} A1/A6 gợi ý: Đơn ${esc(p.med)} ước tính còn ~${left} viên cho ${p.days} ngày tới hẹn — nên nhắc bác đếm lại thuốc.</div>`
}
function conversation(c, speak = false, highlightTurn = 0) {
  clearInterval(callPollTimer)
  recording = null
  call = c
  const p = person(c.person),
    active = !phases[c.phase]
  const related = c.caseId || data.cases.find((x) => x.callId === c.id)?.id || c.parent
  const isCallback = Boolean(c.parent)
  const title = isCallback
    ? 'Đang gọi tới ' + p.name + ' (#' + c.id + ')'
    : 'Cuộc gọi hỏi thăm #' + c.id
  const who = active
    ? `<div class="between">${identity(p)}${ib('audio', sound ? 'Volume2' : 'VolumeX', sound ? 'Tắt đọc lời trợ lý' : 'Bật đọc lời trợ lý')}</div>`
    : identity(p)
  const canMiss = active && c.phase === 'verify' && c.turns.length === 1
  const isUrgentCase =
    !active &&
    c.phase === 'case' &&
    Boolean(
      related &&
      (data.cases.find((x) => x.id === related)?.priority === 0 ||
        c.turns.some((t) => t.by === 'bot' && t.text.includes('ca khẩn'))),
    )
  const s4Controls = isUrgentCase
    ? `<div class="device-box" style="margin-bottom:12px">
        <small><b>Điều phối tình huống khẩn S4 (Mục 5.1 · Hình 7):</b></small>
        <div class="choices" style="margin:7px 0 0">
          ${btn('s4action', 'Bác ở một mình (giữ dây & 115)', 'PhoneCall', 'chip', `${c.id}-alone`)}
          ${btn('s4action', 'Có người gọi 115 (nhường dây · gọi lại 2p)', 'PhoneOff', 'chip', `${c.id}-someone_calling_115`)}
          ${btn('s4action', 'Mô phỏng rớt máy (gọi lại 45s)', 'ClockAlert', 'chip', `${c.id}-dropped`)}
          ${btn('s4action', 'Quá 45s chưa nhận (đọc 115)', 'Siren', 'chip', `${c.id}-no_answer_45s`)}
        </div>
      </div>`
    : ''
  const outboundMonitor =
    isCallback && active
      ? `<div class="outbound-monitor">
          <div class="outbound-status"><i></i><b>Đã đổ chuông tới điện thoại Bác ${esc(p.name)}</b></div>
          <small>Chờ người bệnh nghe máy và xác nhận. Màn hình này tự cập nhật trực tiếp theo câu trả lời của bác.</small>
          <a class="btn primary wide" href="/patient?person=${c.person}" target="_blank" rel="noopener">${icon('PhoneCall', 17)} Mở điện thoại Bác ${esc(p.name)} để nghe máy ↗</a>
        </div>`
      : ''
  modal(
    title,
    `${who}
    <div class="brandname-banner">${icon('PhoneCall', 15)} <span><b>${esc(data.voiceBrandname || 'BV_NGOAITRU')}</b> · VNPT Voice Brandname · Hiện tên phòng khám trên máy người bệnh</span></div>
    ${outboundMonitor}
    ${preCallBanner(p, c)}
    <div class="chat" aria-live="polite">${c.turns
      .map(
        (t, idx) =>
          `<div class="${t.by} ${highlightTurn === idx + 1 ? 'turn-focus' : ''}" data-turn="${idx + 1}"><small>#${idx + 1} · ${t.by === 'bot' ? 'Trợ lý CareLoop' : esc(p.name)}${t.signal ? ' · A3 · ' + esc(t.signal) : ''}</small><span>${esc(t.text)}</span></div>`,
      )
      .join('')}</div>
    ${
      active
        ? `<div class="${isCallback ? 'sim-helper-box' : ''}">
    ${isCallback ? `<small class="sim-helper-title">Hoặc đóng vai Bác ${esc(p.name)} trả lời nhanh ngay tại đây (khi chỉ test trên 1 màn hình):</small>` : ''}
    <div class="choices">${choices(p)
      .map((s, i) => btn('choice', esc(s), '', 'chip', i))
      .join('')}</div>
    <form id="reply"><input autocomplete="off" maxlength="500" id="text" required placeholder="Nhập lời Bác ${esc(p.name)} trả lời…" aria-label="Lời người nghe">
    ${ib('mic', 'Mic', 'Dùng micro cho dữ liệu giả lập')}<button aria-label="Gửi" class="btn primary">${icon('Send')}</button></form>
    ${c.phase !== 'verify' && !isCallback ? '<label class="toggle"><input id="retain" type="checkbox"> Đồng ý lưu bản ghi lượt này nếu mở ca</label>' : ''}
    <div class="between bottom">
      ${isCallback ? '<span></span>' : btn('emergency', 'Phím 5 · Báo khẩn', 'Siren', 'btn urgent')}
      <div class="actions">${canMiss ? btn('noanswer', 'Không bắt máy', 'ClockAlert', 'btn') : ''}${btn('end', 'Kết thúc', 'PhoneOff', 'btn')}</div>
    </div></div>`
        : `<p class="hint">${phases[c.phase]} · Dữ liệu mô phỏng</p>
           ${s4Controls}
           ${c.turns.map((t, i) => (t.observation ? btn('draft-measure', 'Đối chiếu lượt ' + (i + 1) + ' · ' + t.observation.value + ' ' + t.observation.unit, 'Activity', 'btn wide', i + 1) : '')).join('')}
           ${c.summary?.length ? summaryBox(c.id, c.summary, c.summaryVerified) : ''}
           ${c.phase === 'missed' && !related ? btn('start', 'Mô phỏng lượt gọi nhắc tiếp theo (S1)', 'PhoneOutgoing', 'btn wide', c.person) : ''}
           ${related ? btn('focus', 'Xem ca ' + code(related), 'ArrowRight', 'btn primary wide', related) : btn('dismiss', 'Hoàn tất', 'Check', 'btn primary wide')}`
    }`,
    'conversation',
  )
  const focused = highlightTurn ? $(`[data-turn="${highlightTurn}"]`) : null
  if (focused) focused.scrollIntoView({ block: 'center' })
  else $('.chat').scrollTop = $('.chat').scrollHeight
  if (active && !isCallback) $('#text').focus({ preventScroll: true })
  if (speak && sound && !isCallback) read(c.turns.at(-1).text)
  if (active && isCallback) {
    callPollTimer = setInterval(async () => {
      if (!dialog.open || !call || call.id !== c.id || busy) return
      try {
        const latest = await api('calls/' + c.id)
        if (
          latest?.call &&
          (latest.call.turns.length !== call.turns.length || latest.call.phase !== call.phase)
        ) {
          if (phases[latest.call.phase]) await refresh()
          conversation(latest.call, false)
        }
      } catch {}
    }, 1500)
  }
}
function stopAudio() {
  if (recognition) {
    recognition.abort()
    recognition = null
  }
  if (reader) {
    reader.abort?.()
    reader.pause?.()
    reader = null
    window.speechSynthesis?.cancel()
  }
  $('.player')?.classList.remove('playing')
  if ($('.play')) $('.play').innerHTML = icon('Play', 13)
}
async function playEncryptedClip(clipId) {
  stopAudio()
  const r = await fetch('/api/audio/' + encodeURIComponent(clipId))
  if (!r.ok) throw Error((await r.json()).error)
  const url = URL.createObjectURL(await r.blob())
  const audio = new Audio(url)
  reader = audio
  audio.onended = () => {
    URL.revokeObjectURL(url)
    if (reader === audio) reader = null
  }
  await audio.play()
  toast('Đã giải mã AES-256-GCM và ghi nhật ký kiểm toán G2 (' + clipId + ')')
  if (page === 'vault') await refresh()
}
function read(text, playerCaseId = 0) {
  stopAudio()
  if (data.voice.tts) {
    if (playerCaseId && $('.play')) {
      $('.player').classList.add('playing')
      $('.play').innerHTML = icon('Pause', 13)
    }
    const target = playerCaseId ? { caseId: playerCaseId } : call
    const r = playVoice(
      target,
      () => {
        if (reader === r) stopAudio()
      },
      (message) => {
        if (reader === r) {
          stopAudio()
          toast(message + ' Có thể tiếp tục bằng chữ.')
        }
      },
      { region: ttsRegion || data.voice?.defaultRegion, speed: ttsSpeed },
    )
    reader = r
    r.start()
    return
  }
  const synth = window.speechSynthesis
  if (!synth) return toast('Trình duyệt không hỗ trợ đọc văn bản.')
  const voice = synth.getVoices().find((v) => v.lang.startsWith('vi'))
  if (!voice && synth.getVoices().length)
    return toast('Chưa có giọng Việt. Hãy dùng Edge có giọng Việt hoặc xem bản lời thoại.')
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'vi-VN'
  if (voice) u.voice = voice
  u.rate = 0.92
  reader = u
  if (playerCaseId && $('.play')) {
    $('.player').classList.add('playing')
    $('.play').innerHTML = icon('Pause', 13)
  }
  u.onend = () => {
    if (reader === u) stopAudio()
  }
  u.onerror = () => {
    if (reader === u) {
      stopAudio()
      toast('Không phát được giọng Việt trên trình duyệt này.')
    }
  }
  synth.speak(u)
}
function listen() {
  if (recognition) {
    recognition.stop()
    return
  }
  stopAudio()
  if (data.voice.stt || $('#retain')?.checked) {
    const status = (t) => {
      if ($('#mic-note')) $('#mic-note').textContent = t
    }
    const r = recordVoice(
      (text, clip) => {
        recording = clip
        if (recognition !== r) return
        recognition = null
        $('#text').value = text
        status(
          text
            ? 'Kiểm tra bản nhận dạng của VNPT trước khi gửi.'
            : 'Đã thu âm cục bộ. Gõ lại lời nói rồi gửi trong 90 giây.',
        )
      },
      (e) => {
        recognition = null
        status(e)
      },
      status,
      {
        local: data.voice.stt ? 'no' : 'yes',
        retain: $('#retain')?.checked ? 'yes' : 'no',
        id: call.id,
        version: call.turns.length,
      },
    )
    recognition = r
    r.start()
    return
  }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!Recognition) return toast('Micro không được hỗ trợ. Hãy gõ hoặc chọn câu mẫu.')
  const r = new Recognition()
  recognition = r
  r.lang = 'vi-VN'
  r.onresult = (e) => {
    if (recognition === r) $('#text').value = e.results[0][0].transcript.slice(0, 500)
  }
  r.onerror = () => {
    if (recognition === r) toast('Không nhận được giọng nói. Hãy gõ hoặc chọn câu mẫu.')
  }
  r.onend = () => {
    if (recognition === r) {
      recognition = null
      $('#mic-note').textContent = 'Kiểm tra lời nhận dạng trước khi gửi.'
    }
  }
  $('#mic-note').textContent = 'Đang nghe… Bấm micro để dừng.'
  r.start()
}
function voiceInfo() {
  return (
    (data.voice.stt ? 'Micro gửi audio đến VNPT. ' : 'Micro dùng dịch vụ trình duyệt. ') +
    (data.voice.tts
      ? 'Lời trợ lý được gửi đến VNPT để đọc.'
      : 'Giọng đọc dùng trình duyệt và có thể cần mạng.')
  )
}
async function refresh(partial = false) {
  if (
    partial &&
    page === 'vnpt' &&
    ($('#smartreader-form')?.matches('[data-edited="yes"],[data-pending="yes"]') ||
      $('.connection-panel details[open]'))
  )
    return
  const ticket = ++seq
  const statePage = ['home', 'cases', 'people', 'history'].includes(page) ? page : 'home'
  const jobs = [
    api('state?' + new URLSearchParams({ page: statePage, filter, level, q: query, index })),
  ]
  if (['schedule', 'vault', 'governance', 'vnpt', 'datasets', 'benchmark'].includes(page)) {
    jobs.push(api(page === 'schedule' ? page + '?index=' + schedulePage : page))
  }
  const [result, sub] = await Promise.all(jobs)
  if (ticket !== seq) return
  data = result
  if (sub) subViewData = page === 'benchmark' ? { ...sub, report: lastReport } : sub
  index = data.current
  if (
    !partial ||
    ['schedule', 'vault', 'governance', 'vnpt', 'datasets', 'benchmark'].includes(page)
  )
    return render()
  chrome()
  if (page === 'home') $('.metrics').outerHTML = metrics()
  rows()
}
function filterRows() {
  clearTimeout(searchTimer)
  seq++
  index = 1
  selected = null
  searchTimer = setTimeout(() => refresh(true).catch((e) => toast(e.message)), 240)
}
async function monitor() {
  const r = await api('status')
  const load = (name, v) =>
    `<div class="load"><span>${name}</span><b>${v.busy ?? v.active} / ${v.workers ?? v.limit}</b><small>Đang chờ ${v.waiting ?? 0} · Từ chối ${v.rejected}${v.errors !== undefined ? ' · Lỗi ' + v.errors : ''}</small></div>`
  modal(
    'Vận hành hệ thống',
    `<div class="engine">${icon('Activity')} Máy chủ cục bộ · ${time(Date.now())}</div>
 <h3>Kết nối & Lớp an toàn</h3><div class="facts">
 ${[
   ['Dữ liệu', r.storage.backend === 'postgres' ? 'PostgreSQL' : 'SQLite'],
   [
     'Hàng đợi',
     r.queue === 'redis'
       ? 'Redis · BullMQ'
       : r.queue === 'offline'
         ? 'Mất kết nối Redis'
         : 'Cục bộ',
   ],
   ['VNPT nhận dạng (G1)', r.voice.stt ? 'Đã cấu hình' : 'Chưa có token'],
   ['VNPT giọng đọc (G1)', r.voice.tts ? 'Đã cấu hình' : 'Chưa có token'],
   [
     'Hội thoại (A2 + A5)',
     r.chatModel ? 'Đã bật LLM + đối chiếu nền' : 'TF-IDF cục bộ + đối chiếu nền',
   ],
   ['Kiểm tra khẩn (S2 + A3)', r.modelEnabled ? 'Luật S2 + mô hình A3' : 'Luật S2 song song S4'],
   [
     'Phiên RAM (R1 / S4)',
     `${r.security.tokens.activeCallSessionsInRam} gói phiên · ${r.security.s4RamVault.urgentHeldInRam} ca khẩn giữ RAM`,
   ],
   [
     'Độ trễ lượt xử lý (O1)',
     `P50 ${r.telemetry.latencyMs.p50}ms · P95 ${r.telemetry.latencyMs.p95}ms`,
   ],
 ]
   .map(([s, v]) => `<div>${s}<b>${v}</b></div>`)
   .join('')}</div>
 <h3>Tải tại thời điểm đo</h3>
 ${load('Đọc dữ liệu', r.storage.read)}${load('Ghi dữ liệu', r.storage.write)}${load('AI', r.ai)}${load('SmartVoice STT', r.voice.recognition)}${load('SmartVoice TTS', r.voice.speech)}
 <p class="hint">Số liệu tính từ khi khởi động. Xuất chuẩn Prometheus tại <b>/metrics</b>.</p>${btn('monitor', 'Đo lại', 'RefreshCw', 'btn wide')}`,
  )
}
async function editProtocolModal(protoCode) {
  const gov = subViewData?.protocols ? subViewData : await api('governance')
  const p = gov.protocols.find((x) => x.code === protoCode)
  if (!p) return
  modal(
    'Duyệt ngưỡng phác đồ ' + p.code,
    `<form id="proto-form" data-id="${esc(p.code)}" class="gov-form">
      <p class="sub">${esc(p.disease)} · Phiên bản hiện hành <b>v${esc(p.version)}</b></p>
      <label>Ngưỡng tâm thu mở ca ưu tiên (mmHg)<input type="number" name="alertSysMax" min="135" max="175" value="${p.alertSysMax}" required></label>
      <label>Ngưỡng tâm thu báo khẩn cấp (mmHg)<input type="number" name="urgentSysMax" min="165" max="210" value="${p.urgentSysMax}" required></label>
      <label>Ngưỡng tích lũy CUSUM (h)<input type="number" name="cusumH" min="5" max="16" value="${p.cusumH}" required></label>
      <label>Bộ câu hỏi bác sĩ duyệt (mỗi dòng 1 câu)<textarea name="questions" required>${esc(p.questions.join('\n'))}</textarea></label>
      <button class="btn primary wide" type="submit">Duyệt phiên bản v${(Number(p.version) + 0.1).toFixed(1)}</button>
    </form>`,
  )
}
async function turn(text) {
  stopAudio()
  const c = await api('calls/' + call.id + '/turn', {
    text,
    version: call.turns.length,
    recording: $('#retain')?.checked && text === $('#text')?.value ? recording : null,
  })
  if (phases[c.phase]) {
    selected = c.caseId
    await refresh()
  }
  conversation(c, true)
}
async function run(action, id) {
  const n = Number(id)
  switch (action) {
    case 'schedulePage':
      schedulePage = n
      await refresh()
      break
    case 'logout':
      await api('logout', {})
      location.reload()
      break
    case 'menu':
      document.body.classList.toggle(innerWidth <= 980 ? 'show-menu' : 'collapsed')
      break
    case 'go':
      await go(id)
      break
    case 'metric':
      await go(...id.split('-'))
      break
    case 'monitor':
      await monitor()
      break
    case 'rerunbench': {
      const measured = await api('benchmark?run=1')
      lastReport = measured.report
      subViewData = measured
      render()
      toast('Đã hoàn tất các phép đo cục bộ.')
      break
    }
    case 'viewds':
      await browse(id, { api, modal, esc, btn })
      break
    case 'capture':
      await capture({ api, modal, esc }, id)
      break
    case 's4action': {
      const splitIdx = id.indexOf('-')
      const cid = Number(id.slice(0, splitIdx))
      const scenario = id.slice(splitIdx + 1)
      const out = await api('calls/' + cid + '/emergency-context', { scenario })
      await refresh()
      conversation(out, false)
      toast(out.logNote)
      break
    }
    case 'vnpthealth': {
      const box = $('#vnpt-health-out')
      if (box) {
        box.hidden = false
        box.innerHTML = '<small>Đang kiểm tra trực tiếp tới máy chủ VNPT AI…</small>'
      }
      const out = await api('vnpt/health', {})
      const items = [
        ['VNPT SmartVoice TTS', out.results.smartVoiceTts],
        ['VNPT eKYC (IDG)', out.results.ekyc],
        ['VNPT SmartReader (IDG)', out.results.smartReader],
        ['VNPT SmartBot', out.results.smartBot],
        ['VNPT vnFace', out.results.vnFace],
      ]
      if (box) {
        box.hidden = false
        box.innerHTML =
          `<b>Kết quả kiểm tra trực tiếp (${time(out.checkedAt)})</b>` +
          items
            .map(
              ([name, r]) =>
                `<div class="health-line"><span class="pill ${r.ok ? 'p2' : 'p1'}"><i></i>${r.ok ? 'Sẵn sàng' : esc(r.state)}</span><b>${esc(name)}</b><small>${esc(r.detail)}${r.ms ? ' · ' + r.ms + ' ms' : ''}</small></div>`,
            )
            .join('')
      }
      toast('Đã hoàn tất kiểm tra kết nối thật VNPT AI.')
      break
    }
    case 'testtts': {
      stopAudio()
      const form = $('#tts-test-form')
      const region = form?.region?.value || ttsRegion || data.voice?.defaultRegion || 'female_north'
      const speed = Number(form?.speed?.value || ttsSpeed || 1)
      const text = form?.text?.value?.trim() || ''
      toast('Đang gọi VNPT SmartVoice TTS…')
      const r = await fetch('/api/vnpt/smartvoice/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ region, speed, text }),
      })
      if (!r.ok) {
        const err = await r.json().catch(() => ({}))
        throw Error(err.error || 'Không gọi được VNPT SmartVoice TTS.')
      }
      const ms = r.headers.get('X-CareLoop-Latency-Ms')
      const usedRegion = r.headers.get('X-CareLoop-Region') || region
      const usedSpeed = r.headers.get('X-CareLoop-Speed') || speed
      const url = URL.createObjectURL(await r.blob())
      const audio = new Audio(url)
      reader = audio
      audio.onended = () => {
        URL.revokeObjectURL(url)
        if (reader === audio) reader = null
      }
      await audio.play()
      toast(
        `Đã phát giọng thật VNPT SmartVoice (${usedRegion} · ${usedSpeed}x${ms ? ' · ' + ms + ' ms' : ''})`,
      )
      break
    }
    case 'ekycsample':
    case 'ekycverify': {
      const box = $('#ekyc-result')
      const toDataUrl = (file) =>
        new Promise((resolve, reject) => {
          const fr = new FileReader()
          fr.onload = () => resolve(String(fr.result))
          fr.onerror = () => reject(Error('Không đọc được tệp ảnh.'))
          fr.readAsDataURL(file)
        })
      let payload = { sample: true }
      if (action === 'ekycverify') {
        const form = $('#ekyc-form')
        const frontFile = form?.front?.files?.[0]
        if (!frontFile) throw Error('Chọn ảnh mặt trước CCCD/giấy tờ hoặc bấm chạy thử ảnh mẫu.')
        payload = {
          frontImage: await toDataUrl(frontFile),
          ...(form.back?.files?.[0] ? { backImage: await toDataUrl(form.back.files[0]) } : {}),
          ...(form.face?.files?.[0] ? { faceImage: await toDataUrl(form.face.files[0]) } : {}),
        }
      }
      if (box) {
        box.hidden = false
        box.innerHTML = '<small>Đang tải ảnh lên VNPT IDG và kiểm tra eKYC…</small>'
      }
      const out = await api('vnpt/ekyc/verify', payload)
      if (box) {
        box.hidden = false
        box.innerHTML = `<b>Kết quả VNPT eKYC thật (${out.ms} ms · ${esc(out.upload.storageType)})</b>
          <div>Liveness giấy tờ: <b>${esc(out.cardLiveness.livenessMsg)}</b> ${out.cardLiveness.signed ? '(Có chữ ký số IDG)' : ''}</div>
          ${out.ocr ? `<div>OCR giấy tờ: <b>${out.ocr.ok ? esc(out.ocr.name || '') + ' · ' + esc(out.ocr.birthDay || '') + ' · ' + esc(out.ocr.idMasked || '') : esc(out.ocr.message)}</b></div>` : ''}
          ${out.faceCompare ? `<div>So khớp khuôn mặt: <b>${esc(out.faceCompare.msg)}${out.faceCompare.prob != null ? ' (' + out.faceCompare.prob + '%)' : ''}</b></div>` : ''}
          <small class="mono">Phiên: ${esc(out.sessionId)}${out.cardLiveness.logID ? ' · logID: ' + esc(out.cardLiveness.logID) : ''}</small>`
      }
      toast(`VNPT eKYC đã phản hồi thật (${out.ms} ms)`)
      break
    }
    case 'smartbottest': {
      const form = $('#smartbot-form')
      const box = $('#smartbot-result')
      if (box) {
        box.hidden = false
        box.innerHTML = '<small>Đang che danh tính G3 và gửi tới VNPT SmartBot…</small>'
      }
      const out = await api('vnpt/smartbot/test', {
        botId: form?.botId?.value?.trim() || '',
        text: form?.text?.value?.trim() || '',
      })
      if (box) {
        box.hidden = false
        box.innerHTML = `<b>VNPT SmartBot (${out.ms} ms)</b>
          <div>Câu sau khi che G3: <code>${esc(out.redactedText)}</code></div>
          <div>Phản hồi: <b>${esc(out.reply)}</b></div>`
      }
      toast(`VNPT SmartBot đã phản hồi (${out.ms} ms)`)
      break
    }
    case 'hispush': {
      const out = await api('vnpt/his/push-summary', { caseId: n })
      await refresh()
      toast(
        out.mode.endsWith('sandbox')
          ? 'Mô phỏng đẩy phiếu. Chưa kết nối HIS.'
          : `Đã đẩy phiếu tóm tắt A4 về VNPT HIS (${out.receiptId})`,
      )
      break
    }
    case 'hispull': {
      const out = await api('vnpt/his/pull', {})
      await refresh()
      toast(
        out.mode.endsWith('sandbox')
          ? 'Chưa cấu hình HIS. Không thay đổi hồ sơ.'
          : `Đã đồng bộ ${out.syncedProfiles} hồ sơ lịch hẹn từ VNPT HIS (${out.receiptId})`,
      )
      break
    }
    case 'vncallbot': {
      const out = await api('vnpt/vncallbot/dispatch', {})
      await refresh()
      toast(
        out.mode === 'scheduled'
          ? (out.live ? 'Đã gửi lịch cho hàng đợi · ' : 'Mô phỏng trong hàng đợi · ') +
              out.submitted +
              ' hồ sơ'
          : 'Mô phỏng ' + out.queuedCalls + ' lượt. Không gọi điện thật.',
      )
      break
    }
    case 'smartreader': {
      const form = $('#smartreader-form')
      const out = await api('vnpt/smartreader/scan', {
        local: true,
        sampleId: form.sampleId.value,
        rawText: form.rawText.value,
      })
      const p = out.previous,
        n = out.extracted
      const fields = [
        ['Thuốc', 'med'],
        ['Số lượng cấp', 'dispensed'],
        ['Số viên mỗi ngày', 'daily'],
        ['Tái khám sau (ngày)', 'days'],
        ['Thông tin trên đơn', 'condition'],
      ]
      modal(
        'Đối chiếu trước khi cập nhật',
        `<p><b>${esc(p.name)} · ${p.year}</b> · ${pid(p.id)}</p>
        <p class="hint">${out.mode === 'offline_review' ? 'Đối chiếu cục bộ' : out.mode.endsWith('sandbox') ? 'Mẫu mô phỏng' : 'Kết quả SmartReader'} · Chưa lưu. Xác nhận sẽ tính lại số ngày dùng thuốc từ hôm nay.</p>
        <canvas id="rx-review" hidden aria-label="Đơn dùng để đối chiếu"></canvas><div class="rx-grid"><b>Thông tin</b><b>Hiện tại</b><b>Đơn mới</b>
        ${fields.map(([title, key]) => `<span>${title}</span><span>${esc(p[key])}</span><b>${esc(n[key] ?? p[key])}</b>`).join('')}</div>
        <details><summary>Xem văn bản gốc</summary><pre>${esc(form.rawText.value)}</pre></details>
        <div class="actions">${btn('dismiss', 'Quay lại', '', 'btn')}${btn('confirmrx', 'Xác nhận đúng hồ sơ', 'Check', 'btn primary', p.id + '@' + out.reviewId)}</div>`,
      )
      copyPrescription(form)
      break
    }
    case 'confirmrx': {
      const [person, reviewId] = id.split('@')
      await api('vnpt/smartreader/confirm', { reviewId, personId: Number(person), confirmed: true })
      dialog.close()
      await refresh()
      toast('Đã cập nhật đơn cho ' + pid(person))
      break
    }
    case 'playclip':
      await playEncryptedClip(id)
      break
    case 'shredclip':
      if (!confirm('Hủy khóa ghi âm ' + id + '? Bạn sẽ không thể phát lại đoạn này.')) break
      await api('audio/' + encodeURIComponent(id) + '/shred', {})
      await refresh()
      toast('Đã hủy khóa C3 cho ' + id)
      break
    case 'editproto':
      await editProtocolModal(id)
      break
    case 'saveproto': {
      const form = $('#proto-form')
      const questions = form.questions.value
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
      await api('governance', {
        protocol: {
          code: id,
          alertSysMax: Number(form.alertSysMax.value),
          urgentSysMax: Number(form.urgentSysMax.value),
          cusumH: Number(form.cusumH.value),
          questions,
        },
      })
      dialog.close()
      await refresh()
      toast('Đã duyệt phiên bản phác đồ mới cho ' + id)
      break
    }
    case 'saveroster': {
      const form = $('#roster-form')
      const roster = Object.fromEntries(new FormData(form).entries())
      await api('governance', { roster })
      await refresh()
      toast('Đã cập nhật lịch trực và Voice Brandname')
      break
    }
    case 'draft-measure': {
      const draft = call.turns[n - 1]
      if (!draft?.observation) break
      const { person, wellness } = await api('people/' + call.person)
      const when = new Date(draft.observation.at + 7 * 3600000).toISOString().slice(0, 10)
      if (when < wellness.minimum) throw Error('Chỉ lưu số đo trong 60 ngày gần đây.')
      diary(
        person,
        wellness,
        false,
        { modal, esc, btn },
        { ...draft.observation, quote: draft.text, callId: call.id, turn: n, when },
      )
      break
    }
    case 'daily':
    case 'daily-demo': {
      const { person, wellness } = await api('people/' + n)
      diary(person, wellness, action === 'daily-demo', { modal, esc, btn })
      break
    }
    case 'daily-save': {
      const form = new FormData($('#daily-entry'))
      const values = { person: n, date: form.get('date'), replace: form.has('replace') }
      for (const k of ['weightKg', 'sleepHours'])
        if (form.has(k) && form.get(k) !== '') values[k] = Number(form.get(k))
      if (form.has('callId')) {
        values.callId = Number(form.get('callId'))
        values.turn = Number(form.get('turn'))
      }
      const out = await api('wellness', values)
      await run('daily', n)
      toast(out.written.length ? 'Đã lưu số đo.' : 'Không có thay đổi.')
      break
    }
    case 'daily-review': {
      const result = await api('wellness/review', { person: n })
      await timeline(result.caseId)
      toast(result.created ? 'Đã tạo ca đối chiếu.' : 'Hồ sơ đã có ca đối chiếu chưa đóng.')
      break
    }
    case 'device': {
      const [pidNum, sys, dia, source] = id.split('-')
      const out = await api('devices/readings', {
        person: Number(pidNum),
        sys: Number(sys),
        dia: Number(dia),
        pulse: Number(sys) > 155 ? 92 : 73,
        source,
      })
      await refresh()
      await profile(Number(pidNum))
      toast(
        out.caseId
          ? `Thiết bị G2 đã mở ca cảnh báo ${code(out.caseId)}`
          : `Đã ghi nhận số đo ${sys}/${dia} mmHg từ thiết bị G2`,
      )
      break
    }
    case 'more':
      await profile(...id.split('-').map(Number))
      break
    case 'next':
    case 'prev':
      index += action === 'next' ? 1 : -1
      selected = null
      await refresh(true)
      $('#rows').scrollIntoView()
      break
    case 'setlevel':
      level = id
      if ($('#level')) $('#level').value = level
      document
        .querySelectorAll('.prio-chip')
        .forEach((c) => c.classList.toggle('active', c.dataset.id === level))
      selected = null
      index = 1
      await refresh(true)
      break
    case 'tab':
      if (query === code(selected)) {
        query = ''
        $('#query').value = ''
      }
      filter = id
      selected = null
      stopAudio()
      index = 1
      await refresh(true)
      break
    case 'search':
    case 'filter': {
      const tools = $('#tools')
      if (!tools.hidden && !query && level === 'all' && tools.dataset.last === action) {
        tools.hidden = true
        break
      }
      tools.hidden = false
      tools.dataset.last = action
      $(action === 'search' ? '#query' : '#level').focus()
      break
    }
    case 'select':
      stopAudio()
      selected = n
      rows()
      if (innerWidth <= 1130) $('#detail').scrollIntoView({ behavior: 'smooth', block: 'start' })
      break
    case 'read':
      if (reader) stopAudio()
      else read(data.cases.find((c) => c.id === n).quote, n)
      break
    case 'take':
      await api('cases/' + n + '/take', {})
      selected = n
      if (filter === 'new') filter = 'taken'
      await refresh()
      toast('Minh Anh đã tiếp nhận ' + code(n))
      break
    case 'timeline':
      await timeline(n)
      break
    case 'person':
      await profile(n)
      break
    case 'cite': {
      const [cid, turnIdx] = id.split('-').map(Number)
      const ctx = await api('calls/' + cid)
      extraPeople.set(ctx.person.id, ctx.person)
      conversation(ctx.call, false, turnIdx)
      break
    }
    case 'focus': {
      dialog.close()
      const { item } = await api('cases/' + n)
      page = 'cases'
      filter = item.status === 'closed' ? 'closed' : 'open'
      selected = n
      index = 1
      level = 'all'
      query = code(n)
      await refresh()
      if (innerWidth <= 1130) $('#detail').scrollIntoView()
      break
    }
    case 'manual':
      modal(
        'Đóng ' + code(n) + ' có lý do',
        `<form id="manual" data-id="${n}"><p>Chỉ đóng khi đã có kết quả xử lý. Lý do sẽ được lưu trong nhật ký thay cho xác nhận qua cuộc gọi.</p>
      <textarea placeholder="Ghi rõ lý do và kết quả xử lý…" required minlength="8" maxlength="500"></textarea>
      <button class="btn primary wide">Lưu và đóng ca</button></form>`,
      )
      break
    case 'save':
      await api('cases/' + n + '/close', { note: $('textarea').value })
      dialog.close()
      await refresh()
      toast('Đã đóng ' + code(n))
      break
    case 'simulate':
      simulate()
      break
    case 'start':
    case 'callback': {
      const c = await api(
        'calls',
        action === 'start' ? { person: n || Number($('#person').value) } : { parent: n },
      )
      if (!person(c.person)) {
        const prof = await api('people/' + c.person)
        extraPeople.set(c.person, prof.person)
      } else extraPeople.set(c.person, person(c.person))
      await refresh()
      conversation(c, true)
      break
    }
    case 'call': {
      const ctx = await api('calls/' + n)
      extraPeople.set(ctx.person.id, ctx.person)
      conversation(ctx.call)
      break
    }
    case 'choice':
      await turn(choices(person(call.person))[n])
      break
    case 'reply':
      await turn($('#text').value)
      break
    case 'emergency':
      await turn('5')
      break
    case 'noanswer': {
      stopAudio()
      const c = await api('calls/' + call.id + '/no-answer', {})
      if (c.caseId) selected = c.caseId
      await refresh()
      conversation(c, false)
      break
    }
    case 'end':
      await api('calls/' + call.id + '/end', {})
      dialog.close()
      await refresh()
      toast('Đã kết thúc cuộc gọi mô phỏng')
      break
    case 'audio':
      sound = !sound
      localStorage.sound = sound
      conversation(call, sound)
      break
    case 'mic':
      listen()
      break
    case 'dismiss':
      dialog.close()
      break
    case 'bell':
      await refresh(true)
      seen = data.events[0]?.id || 0
      localStorage.seen = seen
      chrome()
      modal(
        'Thông báo gần đây',
        data.events
          .slice(0, 15)
          .map(
            (e) =>
              `<button class="list" data-do="timeline" data-id="${e.caseId}"><span>${esc(e.note)}<small>${code(e.caseId)} · ${when(e.at)}</small></span>${icon('ChevronRight')}</button>`,
          )
          .join(''),
      )
      break
    case 'switchrole':
      await api('auth/token', { role: id })
      location.reload()
      break
    case 'profile':
      modal(
        'Chuyển vai trò & luồng sử dụng',
        `<h3>${session.role === 'doctor' ? 'Bác sĩ trực (Quản trị)' : 'Điều dưỡng Minh Anh'}</h3><p>Phòng khám Ngoại trú · Đang trực</p>` +
          btn('mine', 'Xem các ca đang xử lý', 'Inbox', 'btn wide') +
          (session.localDemo
            ? btn(
                'switchrole',
                session.role === 'doctor'
                  ? 'Chuyển sang Điều dưỡng trực'
                  : 'Chuyển sang Bác sĩ trực (Quản trị)',
                'UserRoundCheck',
                'btn primary wide',
                session.role === 'doctor' ? 'nurse' : 'doctor',
              )
            : '') +
          `<a class="btn wide" href="/patient" target="_blank" rel="noopener" style="margin-top:8px">${icon('PhoneCall')} Mở Luồng 2 · Điện thoại Người bệnh</a>` +
          (session.secure
            ? btn('logout', 'Đăng xuất', '', 'link wide')
            : session.localDemo
              ? btn('logout', 'Quay lại chọn luồng', '', 'link wide')
              : ''),
      )
      break
    case 'mine':
      dialog.close()
      await go('cases', 'taken')
      break
    case 'settings':
      modal(
        'Cài đặt',
        `<label class="toggle"><input id="sound" type="checkbox" ${sound ? 'checked' : ''}>Đọc lời trợ lý trong cuộc gọi</label>
      ${data.voice.tts ? voiceOptionsHtml() : ''}
      <p>${voiceInfo()}</p><p class="hint">CareLoop 0.4 · 4 khối dịch vụ MVP (27 thành phần kiến trúc, 60 hồ sơ mẫu, 450 câu thử). Chỉ dùng dữ liệu giả.</p>`,
      )
      break
    case 'help':
      modal(
        'Dùng thử CareLoop',
        `<ol><li><b>Tổng quan & Quản lý ca:</b> Mô phỏng cuộc gọi, xem <b>Phiếu tóm tắt A4</b> dẫn từng câu gốc, tiếp nhận và gọi lại xác nhận trước khi đóng ca.</li>
      <li><b>Người bệnh (60 hồ sơ):</b> Xem tách kho <b>D1 / D2 (pseudoId)</b>, biểu đồ huyết áp + <b>CUSUM (h=10)</b>, ước tính thuốc <b>A6</b> và gửi thử số đo từ đồng hồ thông minh qua cổng <b>G2</b>.</li>
      <li><b>Nhật ký 60 ngày</b> nằm trong từng hồ sơ. Lưu số đo cân nặng hoặc giờ ngủ, đối chiếu theo tuần và tạo ca khi cần.</li>
      <li><b>Đọc đơn cục bộ</b> trong Hệ sinh thái VNPT. Chọn ảnh mẫu, đọc chữ và xác nhận sau khi đã đối chiếu.</li>
      <li><b>Lịch gọi S1:</b> Xem hàng đợi gọi định kỳ (2 cuộc/tuần vs 1 cuộc/tuần), 4 bậc gọi nhỡ S1 và hộp thư thông báo <b>Outbox / S6</b>.</li>
      <li><b>Kho D1–D3 & Khóa:</b> Giải mã nghe tệp ghi âm <b>AES-256-GCM</b>, thử <b>Hủy khóa C3</b> và kiểm tra nhật ký kiểm toán <b>G2/R1</b>.</li>
      <li><b>Phác đồ C4 & Đo kiểm:</b> Duyệt phiên bản ngưỡng lâm sàng, cập nhật lịch trực/Voice Brandname và chạy bộ kiểm định <b>450 câu thử 3 miền</b>.</li></ol>
      <p class="hint">Chỉ dùng dữ liệu giả. Hệ thống không cung cấp dịch vụ cấp cứu thật.</p>`,
      )
      break
  }
}
async function dispatch(action, id) {
  if (busy) return
  busy = true
  try {
    await run(action, id)
  } catch (error) {
    toast(error.message)
    if (!dialog.open && action !== 'smartreader') await refresh().catch(() => {})
  } finally {
    busy = false
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]')
  if (b) {
    e.preventDefault()
    dispatch(b.dataset.do, b.dataset.id)
  }
})
document.addEventListener('submit', (e) => {
  e.preventDefault()
  if (['login', 'dataset-search'].includes(e.target.id)) return
  if (e.target.id === 'daily-entry') return dispatch('daily-save', e.target.dataset.id)
  if (e.target.id === 'proto-form') return dispatch('saveproto', e.target.dataset.id)
  if (e.target.id === 'roster-form') return dispatch('saveroster', '')
  if (e.target.id === 'smartreader-form') return dispatch('smartreader', '')
  if (e.target.id === 'tts-test-form') return dispatch('testtts', '')
  if (e.target.id === 'ekyc-form') return dispatch('ekycverify', '')
  if (e.target.id === 'smartbot-form') return dispatch('smartbottest', '')
  dispatch(e.target.id === 'manual' ? 'save' : 'reply', e.target.dataset.id)
})
document.addEventListener('input', (e) => {
  if (e.target.id === 'query') {
    query = e.target.value
    filterRows()
  }
})
document.addEventListener('keydown', (e) => {
  if (
    dialog.open ||
    !['home', 'cases'].includes(page) ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
  )
    return
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const list = data?.cases || []
  if (list.length < 2) return
  e.preventDefault()
  const idx = list.findIndex((c) => c.id === selected)
  const next = list[(idx + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]
  if (next) {
    stopAudio()
    selected = next.id
    rows()
  }
})
document.addEventListener('change', (e) => {
  if (e.target.id === 'level') {
    level = e.target.value
    document
      .querySelectorAll('.prio-chip')
      .forEach((c) => c.classList.toggle('active', c.dataset.id === level))
    filterRows()
  }
  if (e.target.id === 'sound') {
    sound = e.target.checked
    localStorage.sound = sound
  }
  if (e.target.id === 'tts-region') {
    ttsRegion = e.target.value
    localStorage.ttsRegion = ttsRegion
  }
  if (e.target.id === 'tts-speed') {
    ttsSpeed = Number(e.target.value) || 1
    localStorage.ttsSpeed = String(ttsSpeed)
  }
})
dialog.addEventListener('close', () => {
  clearInterval(callPollTimer)
  stopAudio()
})
window.speechSynthesis?.getVoices()
async function signIn() {
  const current = await api('session')
  if (current.role) return current
  if (!current.secure && !current.localDemo) {
    await api('auth/token', { role: 'nurse' })
    return { ...current, role: 'nurse' }
  }
  if (current.localDemo) {
    return new Promise((resolve) => {
      modal(
        'Chọn luồng sử dụng CareLoop × VNPT',
        `<p class="sub">Chế độ demo nội bộ trên máy cá nhân — bấm 1 lần để vào thẳng từng vai trò mà không cần nhập mật khẩu.</p>
        <div class="flow-picker">
          <button type="button" class="flow-card" data-pick-role="doctor">
            <span>${icon('Stethoscope', 22)}</span>
            <div><b>Luồng 1A · Bác sĩ trực (Quản trị)</b><small>Toàn quyền: duyệt phác đồ C4, hủy khóa ghi âm C3, kiểm thử API VNPT thật.</small></div>
          </button>
          <button type="button" class="flow-card" data-pick-role="nurse">
            <span>${icon('UserRoundCheck', 22)}</span>
            <div><b>Luồng 1B · Điều dưỡng trực</b><small>Tiếp nhận ca, gọi lại xác nhận, đối chiếu đơn thuốc OCR, nhật ký 60 ngày.</small></div>
          </button>
          <a class="flow-card" href="/patient">
            <span>${icon('PhoneCall', 22)}</span>
            <div><b>Luồng 2 · Khách hàng / Điện thoại Người bệnh</b><small>Màn hình điện thoại chữ lớn: VNPT SmartVoice 3 miền, Phím 5 báo khẩn, tự đổ chuông khi điều dưỡng gọi lại.</small></div>
          </a>
        </div>`,
      )
      dialog.querySelector('[data-do=dismiss]')?.remove()
      dialog.oncancel = (e) => e.preventDefault()
      dialog.querySelectorAll('[data-pick-role]').forEach((b) => {
        b.onclick = async () => {
          try {
            const result = await api('auth/token', { role: b.dataset.pickRole })
            dialog.oncancel = null
            dialog.close()
            resolve({ ...current, role: result.role })
          } catch (err) {
            toast(err.message)
          }
        }
      })
    })
  }
  return new Promise((resolve) => {
    modal(
      'Đăng nhập CareLoop · Luồng 1 (Bệnh viện)',
      `<form id="login"><label>Vai trò<select name="role"><option value="nurse">Điều dưỡng</option><option value="doctor">Bác sĩ</option></select></label>
  <label>Mật khẩu<input name="password" type="password" required autocomplete="current-password" class="wide"></label><button class="btn primary wide">Đăng nhập</button></form>
  <p class="hint" style="margin-top:14px">Muốn thử vai trò khách hàng / người cao tuổi? <a href="/patient" target="_blank" rel="noopener">Mở Luồng 2 · Điện thoại Người bệnh (/patient) ↗</a></p>`,
    )
    dialog.querySelector('[data-do=dismiss]').remove()
    dialog.oncancel = (e) => e.preventDefault()
    $('#login').onsubmit = async (e) => {
      e.preventDefault()
      try {
        const result = await api('auth/token', Object.fromEntries(new FormData(e.currentTarget)))
        dialog.oncancel = null
        dialog.close()
        resolve({ ...current, role: result.role })
      } catch (err) {
        toast(err.message)
      }
    }
  })
}
try {
  session = await signIn()
  await refresh()
  setInterval(deadline, 1000)
  setInterval(async () => {
    if (busy || dialog.open || document.hidden) return
    try {
      const next = await api('revision')
      if (
        !busy &&
        !dialog.open &&
        !reader &&
        (next.revision !== data.revision || Date.now() - data.now > 60000)
      )
        await refresh(true)
    } catch {
      toast('Mất kết nối máy chủ mô phỏng.')
    }
  }, 4000)
} catch {
  $('main').textContent = 'Chưa kết nối được CareLoop. Vui lòng tải lại trang.'
}

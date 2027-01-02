import { profileTabs, restoreTabs } from './patient360.js'
import {
  bindWork,
  caseProgress,
  openPlan,
  resultCard,
  supplyOf,
  whyOpen,
  workflow,
} from './case-work.js'
import { analyticsPage } from './analytics.js'
import { createDashboard } from './hospital.js'
import { diary, dailySummary } from './wellness.js'
import { medicineDetail, renderMedicinePage } from './medicine.js'
import { frameLine, tabAt, tabBar, tabPane } from './frame.js'
import { whyBlock } from './explain.js'
import { mountPrescription, copyPrescription } from './prescription.js'
import { browse, capture, renderDataRoom } from './data-room.js'
let lastReport = null
let session,
  recording,
  schedulePage = 1,
  scheduleMode = 'by-patient',
  scheduleBucket = '',
  scheduleQuery = '',
  schedulePersonId = null
import { clientHeaders, recordVoice, playVoice } from './voice-client.js'
import {
  renderSchedulePage,
  renderVaultPage,
  renderGovernancePage,
  renderRosterPage,
  renderPrescriptionPage,
  renderBenchmarkPage,
  renderVnptPage,
  rxView,
  openRx,
  filterRx,
  medLeft,
  riskBar,
  peopleHead,
  personRow,
  medHead,
  medRow,
  caseSteps,
  dangerGuide,
  handover,
  renderHandoverPage,
} from './portal-views.js'
import { qualityView, renderQualityPage } from './quality.js'
import { modelsView, renderModelsPage } from './models.js'
import {
  REPLAY_BEAT,
  agentsView,
  chooseRun,
  liveAgents,
  moveRun,
  paintAgents,
  renderAgentsPage,
  stepReplay,
} from './agents.js'
import { fieldView, renderFieldPage } from './field.js'
import { renderServicesPage } from './services.js'
import { boardCard, memoryCard, memoryForm, openSources, storyRow } from './memory.js'
import {
  briefingCard,
  briefingHistory,
  briefingList,
  evidenceView,
  historyView,
  keepChart,
  needsReport,
  reportCard,
  reportForm,
  shownReport,
  versionView,
} from './report.js'
import icons from './icons.js'
icons.ArrowLeftRight =
  '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>'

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
  subViewData = null,
  profileView = { id: null, offset: 0, returnTo: 'people' }
const person = (id) => data.people.find((p) => p.id === id) || extraPeople.get(id)
const age = (p) => Number(date(Date.now(), { year: 'numeric' })) - p.year + ' tuổi'
const priority = ['Khẩn cấp', 'Ưu tiên', 'Thường']
const states = { new: 'Chờ tiếp nhận', taken: 'Đang xử lý', closed: 'Đã đóng' }
const phases = {
  failed: 'Xác minh thất bại',
  case: 'Đã mở ca',
  done: 'Hoàn tất',
  ended: 'Đã dừng',
  dropped: 'Bị gián đoạn',
  missed: 'Không bắt máy (S1)',
  pending: 'Chưa được hỗ trợ',
  confirmed: 'Đã xác nhận',
}
// Mỗi vai có trang chủ và thực đơn riêng. Máy chủ kiểm lại quyền theo src/security/policy.js.
const ROLES = {
  doctor: {
    name: 'Bác sĩ trực',
    portal: 'Cổng bác sĩ',
    label: 'Bác sĩ',
    initials: 'BS',
    symbol: 'Stethoscope',
    work: 'Kiểm định tổng hợp của AI, tiếp nhận ca, gọi lại và hỗ trợ người bệnh.',
    homeTitle: 'Tổng quan ca trực',
    group: 'Chăm sóc người bệnh',
    nav: [
      ['home', 'LayoutDashboard', 'Tổng quan'],
      ['analytics', 'Activity', 'Phân tích'],
      ['people', 'Users', 'Người bệnh'],
      ['schedule', 'CalendarClock', 'Cuộc gọi AI'],
      ['rx', 'Pill', 'Đối chiếu đơn thuốc'],
      ['medsafe', 'ShieldCheck', 'An toàn dùng thuốc'],
      ['governance', 'Stethoscope', 'Phác đồ & Câu hỏi AI'],
      ['models', 'ScanSearch', 'So sánh mô hình AI'],
    ],
  },
  nurse: {
    name: 'Điều dưỡng trực',
    portal: 'Cổng điều dưỡng',
    label: 'Điều dưỡng',
    initials: 'ĐD',
    symbol: 'HeartPulse',
    work: 'Tiếp nhận ca, gọi lại, ghi hỗ trợ và bàn giao cho bác sĩ. Việc kiểm định AI, duyệt phác đồ và xóa hồ sơ do bác sĩ thực hiện.',
    homeTitle: 'Ca cần gọi',
    group: 'Gọi và chăm sóc',
    nav: [
      ['home', 'PhoneCall', 'Ca cần gọi'],
      ['schedule', 'CalendarClock', 'Cuộc gọi AI'],
      ['people', 'Users', 'Người bệnh'],
      ['medsafe', 'ShieldCheck', 'An toàn dùng thuốc'],
      ['handover', 'ArrowLeftRight', 'Bàn giao ca'],
    ],
  },
  admin: {
    name: 'Quản trị viên',
    portal: 'Cổng quản trị viên',
    label: 'Vận hành hệ thống',
    initials: 'QT',
    symbol: 'SlidersHorizontal',
    work: 'Theo dõi quá tải, gọi thêm bác sĩ, quản lý kết nối VNPT, ghi âm và cấu hình.',
    homeTitle: 'Giám sát hệ thống',
    group: 'Vận hành hệ thống',
    groups: [
      ['Vận hành', ['home', 'roster', 'services']],
      ['AI và chất lượng', ['agents', 'quality', 'field']],
      ['Hệ thống và dữ liệu', ['vnpt', 'vault', 'benchmark']],
    ],
    nav: [
      ['home', 'Activity', 'Giám sát'],
      ['agents', 'Workflow', 'Giám sát Multi-Agent'],
      ['roster', 'Users', 'Ca trực & Đầu số'],
      ['quality', 'ScanSearch', 'Đánh giá chất lượng AI'],
      ['field', 'ClipboardCheck', 'Thử nghiệm thực địa'],
      ['services', 'HeartPulse', 'Trạng thái dịch vụ'],
      ['vnpt', 'Radio', 'Dịch vụ VNPT AI'],
      ['vault', 'ShieldCheck', 'Bảo mật & Ghi âm'],
      ['benchmark', 'ListChecks', 'Dữ liệu & Đo kiểm'],
    ],
  },
}
// Địa chỉ /doctor, /nurse hoặc /admin quyết định cổng, mỗi cổng có phiên đăng nhập riêng.
// Bác sĩ và điều dưỡng dùng chung khung làm việc: session.role là khung, session.level là vai.
const PORTAL = ['admin', 'nurse'].find((id) => location.pathname.startsWith('/' + id)) || 'doctor'
const isNurse = () => PORTAL === 'nurse'
clientHeaders['X-CareLoop-Client'] = PORTAL
document.body.dataset.portal = PORTAL
document.body.dataset.level = PORTAL
document.title = 'CareLoop · ' + ROLES[PORTAL].portal
const SUBPAGES = [
  'schedule',
  'rx',
  'medsafe',
  'governance',
  'roster',
  'quality',
  'models',
  'agents',
  'field',
  'services',
  'vnpt',
  'vault',
  'datasets',
  'benchmark',
]
// Trang chỉ có ở cổng điều dưỡng, ghép từ dữ liệu và thao tác đang có.
const NURSE_PAGES = ['proposals', 'recall', 'handover', 'add-person']
// Lọc nhanh danh sách người bệnh: sắp hết thuốc hoặc khám trong 7 ngày.
const NEEDS = {
  meds: ['Sắp hết thuốc', (p) => medLeft(p).short > 0],
  visit: ['Khám trong 7 ngày', (p) => p.days <= 7],
}
let need = ''
// Màn rộng của điều dưỡng để danh sách và ca cạnh nhau, nên không đổi cả trang khi mở ca.
const wide = matchMedia('(min-width: 1241px)')
const sideBySide = () => isNurse() && wide.matches
wide.addEventListener('change', () => isNurse() && $('.panels')?.classList.remove('view-case'))
// Nhật ký của từng ca và cuộc gọi lại gần nhất, để vẽ lại ngay khi trang tự cập nhật.
const caseEvents = new Map()
const caseCalls = new Map()
let data,
  selected,
  page = 'home',
  period = 'all',
  filter = 'open',
  level = 'all',
  riskFilter = '',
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
  `<button class="${cl}" data-do="${a}" data-id="${id}">${i ? icon(i) : ''}${t}</button>`
const ib = (a, i, title, id = '') =>
  `<button class="ib" data-do="${a}" data-id="${id}" aria-label="${title}" title="${title}">${icon(i, 19)}</button>`
const badge = (c) => `<span class="pill p${c.priority}"><i></i>${priority[c.priority]}</span>`
// Bốn mức nguy cơ, luôn đi kèm chữ để không phụ thuộc vào màu.
const RISKS = [
  ['urgent', 'Khẩn cấp'],
  ['act', 'Cần nhân viên y tế can thiệp'],
  ['watch', 'Cần theo dõi'],
  ['stable', 'Ổn định'],
]
const riskTag = (r) => `<span class="risk-tag risk-${esc(r.level)}"><i></i>${esc(r.label)}</span>`
const riskMove = (direction) =>
  direction === 'up'
    ? '<span class="risk-move up">▲ Tăng so với hôm qua</span>'
    : direction === 'down'
      ? '<span class="risk-move">▼ Giảm so với hôm qua</span>'
      : ''
const RISK_GROUPS = {
  symptom: 'Triệu chứng',
  condition: 'Bệnh nền',
  history: 'Lịch sử',
  medication: 'Thuốc',
  vitals: 'Số đo',
  contact: 'Liên lạc',
}
// Thẻ mức nguy cơ kèm từng lý do, nguồn lời kể và diễn biến 7 ngày.
function riskCard(r) {
  if (!r) return ''
  return `<section class="risk-card risk-${esc(r.level)}" aria-label="Mức nguy cơ">
    <div class="risk-head"><h2>Mức nguy cơ</h2>${riskTag(r)}${riskMove(r.trend.direction)}</div>
    <ul class="risk-factors">
      ${r.factors
        .map(
          (
            f,
          ) => `<li><span class="risk-group">${RISK_GROUPS[f.group] || ''}</span><div>${esc(f.text)}${f.quote ? `<q>${esc(f.quote)}</q>` : ''}
          ${f.at || f.caseId ? `<small>${[f.at ? when(f.at) : '', f.caseId ? code(f.caseId) : f.callId ? 'Cuộc gọi #' + f.callId : ''].filter(Boolean).join(' · ')}</small>` : ''}</div></li>`,
        )
        .join('')}
    </ul>
    <div class="risk-days" role="img" aria-label="Diễn biến 7 ngày: ${r.trend.days.map((d) => short(d.at) + ' ' + d.label).join(', ')}">
      ${r.trend.days.map((d, i) => `<span title="${esc(short(d.at) + ' · ' + d.label)}"><i class="risk-${esc(d.level)}"></i>${i === 6 ? 'Nay' : short(d.at)}</span>`).join('')}
    </div>
    <p class="risk-action"><b>Gợi ý:</b> ${esc(r.action)}</p>
    ${(r.tasks || [])
      .map((t) =>
        t.kind === 'collect'
          ? '<p class="risk-task">Trong danh sách cần thu thập thêm thông tin.</p>'
          : `<div class="risk-task"><span>${t.status === 'accepted' ? 'Đã duyệt gọi hỏi thăm bổ sung' : 'Đề xuất gọi hỏi thăm bổ sung'}: <b>${when(t.due)}</b></span>${t.status === 'proposed' ? taskButtons(t.id) : ''}</div>`,
      )
      .join('')}
    ${riskHistory(r)}
    <small class="risk-note">Tiêu chí ${esc(r.version)} là bản nháp, chưa được chuyên gia y tế thẩm định. Bác sĩ quyết định mức cuối cùng.${
      r.reference
        ? ` Tài liệu về bệnh nền, không dùng để tính mức: <a href="${esc(r.reference.url)}" target="_blank" rel="noopener">${esc(r.reference.provider)} · ${esc(r.reference.topic)}</a>.`
        : ''
    }</small>
  </section>`
}
const HISTORY = {
  keep: 'Hệ thống',
  propose: 'Hệ thống',
  collect: 'Hệ thống',
  open_case: 'Hệ thống',
  raise_case: 'Hệ thống',
  keep_case: 'Hệ thống',
  accept: 'Bác sĩ',
  dismiss: 'Bác sĩ',
  raise: 'Ca xử lý',
  repeat: 'Ca xử lý',
  ack: 'Bác sĩ',
  take: 'Bác sĩ',
  recall: 'Cuộc gọi sau',
  manual: 'Bác sĩ',
  confirm: 'Người bệnh',
  backup: 'Dự phòng',
  dispatch_115: '115 mô phỏng',
  open: 'Ca xử lý',
  alert: 'Hệ thống',
  response_timeout: 'Giám sát cuộc gọi',
}
const historyLabel = (action) =>
  HISTORY[action] || (action.startsWith('call_') ? 'Giám sát cuộc gọi' : '')
const clock = (ms) => date(ms, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
function callbackText(c) {
  if (!c) return 'Chưa cần gọi lại'
  const tries = `${c.attempts}/${c.max} lần`
  return {
    queued: `Tự gọi lại lúc ${clock(c.due)} (đã gọi ${tries})`,
    ringing: `Đang gọi lại, ${tries}`,
    done: 'Đã liên lạc lại được với người bệnh',
    failed: `Đã gọi ${tries} chưa được. Cần liên hệ trực tiếp`,
    cancelled: 'Đã dừng gọi lại vì ca đã đóng',
  }[c.status]
}
// Tình trạng liên lạc với người bệnh trong và sau cuộc gọi khẩn.
const contacts = new Map()
let contactOpen = false
function contactPanel(c, contact) {
  if (!contact) return ''
  const lost = contact.status === 'lost'
  const levels = ['Khẩn cấp', 'Cần can thiệp', 'Cần theo dõi']
  const row = (label, value, bad) =>
    `<div class="${bad ? 'bad' : ''}"><span>${label}</span><b>${value}</b></div>`
  const now = {
    live: 'Đang giữ máy, còn liên lạc',
    asking: 'AI đang hỏi người bệnh còn nghe máy không',
    lost: 'Mất phản hồi, chưa rõ nguyên nhân',
    ended: 'Cuộc gọi đã kết thúc',
  }[contact.status]
  return `<section class="contact-panel ${lost ? 'lost' : ''}" aria-label="Liên lạc với người bệnh">
    <div class="contact-head">${icon(lost ? 'PhoneOff' : 'PhoneCall', 18)}<b>${now}</b><span class="contact-level p${c.priority}"><i></i>${levels[c.priority] || levels[2]}</span></div>
    <p>Lời cuối của người bệnh: “${esc(contact.words)}”</p>
    <div class="contact-grid">
      ${row('Thời điểm mất phản hồi', contact.lostAt ? clock(contact.lostAt) + ' · ' + short(contact.lostAt) : 'Chưa xảy ra', lost)}
      ${row('Nguyên nhân ghi nhận', contact.reason ? esc(contact.reason) : 'Không có', false)}
      ${row('Micro', esc(contact.mic), !contact.micOk)}
      ${row('Tín hiệu kết nối gần nhất', clock(contact.seen) + ' · ' + short(contact.seen), false)}
      ${row('Gọi lại', callbackText(contact.callback), contact.callback?.status === 'failed')}
    </div>
    ${lost ? '<small>Im lặng chỉ cho biết mất liên lạc, không phải bằng chứng người bệnh ngất.</small>' : ''}
    <details class="risk-history contact-history" ${contactOpen ? 'open' : ''}><summary>Lịch sử cảnh báo (${contact.history.length})</summary>
      <ol>${contact.history
        .map(
          (h) =>
            `<li><time>${clock(h.at)} · ${short(h.at)}</time><div><small>${historyLabel(h.action)}</small><p>${esc(h.note)}</p></div></li>`,
        )
        .join('')}</ol></details>
  </section>`
}
const levelName = (key) =>
  [...RISKS, ['unknown', 'Chưa đủ dữ liệu']].find(([k]) => k === key)?.[1] || ''
let historyOpen = false
// Lịch sử đổi mức, hành động tự động và việc bác sĩ đã làm.
function riskHistory(r) {
  if (!r.history?.length) return ''
  return `<details class="risk-history" ${historyOpen ? 'open' : ''}><summary>Lịch sử mức nguy cơ và xử lý (${r.history.length})</summary>
    <ol>${r.history
      .map(
        (
          h,
        ) => `<li><time>${when(h.at)}</time><div><small>${historyLabel(h.action)}${h.caseId ? ' · ' + code(h.caseId) : ''}</small>
        ${h.to && h.from !== h.to ? `<span>${h.from ? esc(levelName(h.from)) + ' → ' : ''}${riskTag({ level: h.to, label: levelName(h.to) })}</span>` : ''}
        <p>${esc(h.note)}</p></div></li>`,
      )
      .join('')}</ol></details>`
}
const taskButtons = (id) =>
  btn('task-accept', 'Duyệt lịch gọi', 'CalendarClock', 'btn primary handoff-btn', id) +
  btn('task-dismiss', 'Bỏ qua', '', 'btn handoff-btn', id)
const callbackList = (work) =>
  work.callbacks.items
    .map(
      (
        c,
      ) => `<div class="handoff-row"><div class="handoff-main"><div class="handoff-who"><b>${esc(c.name)}</b>${c.urgent ? '<span class="contact-level p0"><i></i>Khẩn cấp</span>' : ''}</div>
            <small class="handoff-quote">${esc(c.reason)} · ${c.status === 'ringing' ? `Đang gọi lại lần ${c.attempts}` : `Gọi lại lúc ${clock(c.due)}`}</small></div>
            ${c.caseId ? btn('focus', 'Mở ca', 'ClipboardCheck', 'btn handoff-btn', c.caseId) : btn('person', 'Xem hồ sơ', 'UserRound', 'btn handoff-btn', c.person)}</div>`,
    )
    .join('')
const proposalList = (work) =>
  work.proposals
    .map(
      (t) => `<div class="handoff-row"><div class="handoff-main">
              <div class="handoff-who"><b>${esc(t.name)}</b><small>${when(t.due)}</small></div>
              <small class="handoff-quote">${esc(t.reason)}</small></div>
              <span class="work-buttons">${taskButtons(t.id)}</span></div>`,
    )
    .join('') ||
  `<div class="handoff-empty">${icon('CircleCheckBig', 16)}<span>Không có đề xuất nào chờ duyệt.</span></div>`
const workLog = (work) =>
  `<ol class="work-log">${work.log
    .map(
      (
        l,
      ) => `<li><button data-do="${l.caseId ? 'focus' : 'person'}" data-id="${l.caseId || l.person}">
              <span>${riskTag({ level: l.level, label: levelName(l.level) })}<b>${esc(l.name)}</b><time>${when(l.at)}</time></span>
              <small>${esc(l.note)}</small></button></li>`,
    )
    .join('')}</ol>`
// Đề xuất chờ bác sĩ duyệt và những gì hệ thống vừa tự làm.
function workBoard(work) {
  if (!work) return ''
  return `<section class="card risk-board" aria-label="Xử lý tự động">
    <div class="risk-board-head"><b>${icon('ListChecks', 16)} Xử lý tự động theo mức nguy cơ</b>
      <small>${work.proposed} đề xuất chờ duyệt · ${work.planned} lịch bổ sung đã duyệt · ${work.collect} người cần thu thập thêm thông tin</small></div>
    ${
      work.callbacks.total
        ? `<div class="risk-queue callback-queue"><small class="work-title">Hàng đợi gọi lại sau khi cuộc gọi bị gián đoạn (${work.callbacks.total})</small>
        ${callbackList(work)}</div>`
        : ''
    }
    <div class="work-grid">
      <div class="risk-queue"><small class="work-title">Đề xuất gọi hỏi thăm bổ sung</small>
        ${proposalList(work)}
      </div>
      <div class="risk-queue"><small class="work-title">Hệ thống vừa thực hiện</small>
        ${workLog(work)}
      </div>
    </div>
  </section>`
}
// Các phần trong một mục của điều dưỡng, mỗi phần một dòng giải thích.
const nurseTabs = (label, tabs) =>
  `<div class="call-subtabs" role="tablist" aria-label="${label}">${tabs
    .map(
      ([id, name, sub]) =>
        `<button type="button" role="tab" class="subtab${page === id ? ' active' : ''}" data-do="go" data-id="${id}" aria-selected="${page === id}"><b>${name}</b><small>${sub}</small></button>`,
    )
    .join('')}</div>`
const nurseRxTabs = () =>
  nurseTabs('Các phần của Đối chiếu đơn thuốc', [
    ['rx', 'Đối chiếu đơn', 'Đọc ảnh đơn rồi xác nhận vào hồ sơ'],
    ['meds', 'Thuốc tới ngày khám', 'Ai sắp hết thuốc để gọi nhắc'],
  ])
// Ba việc gọi của điều dưỡng, nằm cạnh lịch gọi trong mục Cuộc gọi AI.
let shownWork = null
function nurseCallTabs() {
  shownWork = data.risk?.work || shownWork
  const w = shownWork
  return nurseTabs('Chế độ xem cuộc gọi AI', [
    ['schedule', 'Theo từng bệnh nhân', 'Lịch gọi và gọi nhắc S1'],
    ['proposals', 'Trợ lý xin gọi thêm', w ? w.proposed + ' cuộc chờ đồng ý' : 'Chờ đồng ý'],
    ['history', 'Lịch sử đã gọi', 'Nguyên văn từng cuộc'],
    [
      'recall',
      'Hàng đợi gọi lại',
      w ? w.callbacks.total + ' cuộc bị gián đoạn' : 'Cuộc bị gián đoạn',
    ],
  ])
}
function proposalsPage(work) {
  return `<section class="card box"><div class="box-head"><div><h2>Trợ lý xin gọi thêm</h2>
      <small>Duyệt thì máy thêm vào lịch gọi. Bỏ qua thì không gọi.</small></div><span class="ops-count-pill ${work.proposed ? 'has' : ''}">${work.proposed} chờ duyệt</span></div>
      <div class="handoff-list">${proposalList(work)}</div>
      ${work.proposed > work.proposals.length ? `<p class="hint">Đang hiện ${work.proposals.length} đề xuất gần giờ gọi nhất. Xử lý xong sẽ hiện tiếp.</p>` : ''}</section>
    <section class="card box"><div><h2>Hệ thống vừa thực hiện</h2><small>${work.planned} lịch bổ sung đã duyệt, ${work.collect} người cần thu thập thêm thông tin</small></div>${workLog(work)}</section>`
}
function recallPage(work, missed) {
  return `<div class="duo even"><section class="card box"><div><h2>Cuộc gọi bị gián đoạn</h2><small>Máy tự gọi lại theo giờ dưới đây</small></div>
      <div class="handoff-list">${callbackList(work) || `<div class="handoff-empty">${icon('CircleCheckBig', 16)}<span>Không có cuộc nào chờ gọi lại.</span></div>`}</div></section>
    <section class="card box"><div><h2>Người chưa nghe máy</h2><small>Gọi nhắc S1 bốn bậc</small></div>
      <div class="handoff-list">${
        missed
          .map(
            (
              p,
            ) => `<div class="handoff-row"><div class="handoff-main"><div class="handoff-who"><b>${esc(p.name)}</b><small>Bậc ${p.reminderStage} trên 4</small></div>
        <small class="handoff-quote">Bỏ lỡ ${p.missedStreak} lần liên tiếp · ${esc(p.nextAction)}</small></div>${btn('start', 'Gọi cho bác ngay', 'PhoneOutgoing', 'btn primary handoff-btn', p.personId)}</div>`,
          )
          .join('') ||
        `<div class="handoff-empty">${icon('CircleCheckBig', 16)}<span>Mọi người đều đang nghe máy.</span></div>`
      }</div></section></div>`
}
const missedPeople = async () =>
  (await api('schedule?' + new URLSearchParams({ index: 1, mode: 'by-patient', bucket: 'missed', personId: '', q: '' }))).items // prettier-ignore
// Mọi ca đang mở kèm lời dặn của lần bàn giao trước, và người chưa nghe máy.
// Lời dặn chỉ đọc lại khi mở trang hoặc vừa gửi, không đọc ở lượt tự cập nhật.
const handed = new Map()
async function handoverData(fresh) {
  const load = (i) => api('state?' + new URLSearchParams({ page: 'cases', filter: 'open', level: 'all', index: i })) // prettier-ignore
  const first = await load(1)
  const more = Array.from({ length: Math.ceil(first.total / first.limit) - 1 }, (_, i) => i + 2)
  const pages = [first, ...(await Promise.all(more.map(load)))]
  const names = new Map(pages.flatMap((s) => s.people).map((p) => [p.id, p.name]))
  const cases = pages.flatMap((s) => s.cases).map((c) => ({ ...c, name: names.get(c.person) }))
  const [missed] = await Promise.all([
    missedPeople(),
    ...cases
      .filter((c) => c.status === 'taken' && (fresh || !handed.has(c.id)))
      .slice(0, 20)
      .map(async (c) => {
        const { events } = await api('cases/' + c.id)
        const last = events
          .filter((e) => e.action === 'support' && e.note.includes('Bàn giao ca '))
          .sort((a, b) => b.id - a.id)[0]
        handed.set(c.id, last ? last.note.slice(last.note.indexOf('Bàn giao ca ')) : '')
      }),
  ])
  for (const c of cases) c.handed = handed.get(c.id)
  return { cases, missed, callbacks: first.risk?.work.callbacks.items || [] }
}
// Lọc nhanh và trang thuốc cần đủ người bệnh, không chỉ trang đang xem.
// Lượt tự cập nhật dùng lại các trang đã tải trong 30 giây, để không tải cả danh sách mỗi lần.
let loaded = { key: '', at: 0, rest: [] }
async function allPeople(state, load, fresh) {
  const key = [query, riskFilter, state.total].join('|')
  if (fresh || loaded.key !== key || Date.now() - loaded.at > 30000) {
    const pages = Math.ceil(state.total / state.limit)
    const rest = Array.from({ length: Math.max(0, pages - 1) }, (_, i) => load(i + 2))
    loaded = { key, at: Date.now(), rest: await Promise.all(rest) }
  }
  const people = [state, ...loaded.rest].flatMap((s) =>
    s.catalog.map((id) => s.people.find((p) => p.id === id)),
  )
  people.sort((a, b) => a.id - b.id)
  const list = need ? people.filter(NEEDS[need][1]) : people
  if (page === 'meds') list.sort((a, b) => medLeft(b).short - medLeft(a).short)
  const current = Math.max(1, Math.min(index, Math.ceil(list.length / state.limit)))
  const shown = list.slice((current - 1) * state.limit, current * state.limit)
  return { ...state, people, catalog: shown.map((p) => p.id), total: list.length, current }
}
// Một câu mở đầu trang Ca cần gọi: gọi ai trước và còn bao nhiêu ca.
function lead() {
  const [, waiting, taken] = data.values.at(-1)
  const all = filter === 'open' && level === 'all' && !query && index === 1
  const first = all && data.cases.find((c) => c.status === 'new')
  const next = alarms.items[0]?.name || (first && person(first.person).name)
  return `${next ? `Gọi bác ${next} trước. ` : ''}Còn ${waiting} ca chờ nhận và ${taken} ca đang xử lý.`
}
// Thanh cảnh báo ca khẩn chưa ai nhận, hiện ở mọi trang của bác sĩ.
let alarms = { items: [], total: 0, lost: [] }
let alarmed = null
let lostKnown = null
async function loadAlarms() {
  if (session?.role !== 'doctor') return
  alarms = await api('alerts')
  alarms.offset = alarms.now - Date.now()
  const known = alarmed
  alarmed = new Set(alarms.items.map((c) => c.id + ':' + c.since))
  const fresh = known && alarms.items.find((c) => !known.has(c.id + ':' + c.since))
  const missing = lostKnown && alarms.lost.find((c) => !lostKnown.has(c.callId + ':' + c.lost))
  lostKnown = new Set(alarms.lost.map((c) => c.callId + ':' + c.lost))
  renderAlarm()
  if (missing)
    toast(`${missing.name} vừa mất phản hồi (${code(missing.caseId)}): ${missing.reason}`)
  else if (fresh) toast(`Ca khẩn mới ${code(fresh.id)}: ${fresh.name} · ${fresh.issue}`)
}
// Thanh cảnh báo xuống dòng tùy bề ngang, nên tiêu đề phải bám theo chiều cao thật của nó.
new ResizeObserver(() =>
  document.body.style.setProperty('--alarm', $('#alarm').offsetHeight + 'px'),
).observe($('#alarm'))
function renderAlarm() {
  const host = $('#alarm')
  const c = alarms.items[0]
  const gone = !c && alarms.lost[0]
  host.hidden = !c && !gone
  document.title =
    (alarms.total ? `(${alarms.total}) Ca khẩn · ` : '') + 'CareLoop · ' + ROLES[PORTAL].portal
  if (gone) {
    // Ca đã có bác sĩ nhận nhưng người bệnh vừa mất phản hồi.
    host.dataset.key = ''
    host.innerHTML = `${icon('PhoneOff', 22)}<div><b>Người bệnh vừa mất phản hồi · ${esc(gone.name)}</b>
      <span>${code(gone.caseId)} · ${clock(gone.lost)} · ${esc(gone.reason)}</span></div>
      <div class="alarm-actions">${btn('focus', 'Mở ca', 'ClipboardCheck', 'btn', gone.caseId)}</div>`
    return
  }
  if (!c) {
    host.innerHTML = ''
    host.dataset.key = ''
    return
  }
  const canSend = isNurse() && data?.cases.some((x) => x.id === c.id)
  const key =
    c.lostAt +
    (c.callback?.status || '') +
    (c.callback?.due || '') +
    c.id +
    ':' +
    c.since +
    c.ack +
    c.backup +
    alarms.total +
    canSend
  if (host.dataset.key !== key) {
    host.dataset.key = key
    host.innerHTML = `${c.backup ? icon('Siren', 22) : '<span class="ring" aria-hidden="true"><b></b><small>giây</small></span>'}<div><b>Ca khẩn chưa có người nhận · ${esc(c.name)}</b>
      <span>${code(c.id)} · ${esc(c.issue)}${alarms.total > 1 ? ` · còn ${alarms.total - 1} ca khẩn khác` : ''}</span>
      ${c.lostAt ? `<span class="alarm-lost">${icon('PhoneOff', 15)} Mất phản hồi lúc ${clock(c.lostAt)}, ${esc(c.lostWhy)}. ${callbackText(c.callback)}.</span>` : ''}
      <small id="alarm-left" aria-live="off"></small></div>
      <div class="alarm-actions">${btn('take', 'Tiếp nhận ngay', 'UserRoundCheck', 'btn', c.id)}${canSend ? btn('dispatch115', 'Điều phối 115', 'Siren', 'btn ghost', c.id) : ''}${c.ack ? '<small>Đã xem</small>' : btn('ack', 'Đã xem', 'Eye', 'btn ghost', c.id)}</div>`
  }
  const left = Math.ceil((c.backupAt - Date.now() - alarms.offset) / 1000)
  ring($('#alarm .ring'), left, (c.backupAt - c.since) / 1000)
  $('#alarm-left').textContent = c.backup
    ? `Quá hạn tiếp nhận, đã chuyển ${alarms.backupDoctor} (mô phỏng)`
    : left > 0
      ? `Tự chuyển ${alarms.backupDoctor} sau ${left} giây nếu chưa tiếp nhận`
      : `Đang chuyển ${alarms.backupDoctor}…`
}
// Bảng phân loại trên trang chủ bác sĩ: số người từng mức và ai cần chú ý trước.
const hospital = createDashboard({
  icon,
  esc,
  refresh: () => refresh(true),
  open: (id) => dispatch('person', String(id)),
})
const empty = (t) => `<div class="empty">${icon('Inbox', 32)}${t}</div>`
const avatar = (p) =>
  `<span class="avatar av${(p.id - 1) % 6}">${p.name
    .split(' ')
    .slice(-2)
    .map((x) => esc(x[0]))
    .join('')}</span>`
const identity = (p) =>
  `<span class="identity">${avatar(p)}<span><b>${esc(p.name)}</b><small>${p.sex} · ${age(p)}</small></span></span>`

const viewHelpers = { esc, icon, btn, when, pid, code, short, time, age, riskTag }
// Lưu bản tổng hợp khi số liệu của hồ sơ đang mở đã khác bản gần nhất.
let reportTried = ''
async function saveReport(payload) {
  const id = payload?.person?.id
  // Chỉ bác sĩ được lưu bản tổng hợp.
  if (isNurse()) return
  if (!id || page !== 'patient-profile' || !needsReport(payload.report)) return
  const key = id + ':' + payload.report.current.sign
  if (reportTried === key) return
  reportTried = key
  try {
    await api('people/' + id + '/report', {})
    if (page === 'patient-profile' && profileView.id === id) await refresh()
  } catch {
    toast('Chưa lưu được bản tổng hợp. Số liệu trên màn hình vẫn là mới nhất.')
  }
}
// Trí nhớ đang hiện trên màn hình, để biểu mẫu sửa đúng bản bác sĩ vừa xem.
let shownMemory = null
function memorySection(memory, id) {
  shownMemory = { person: id, ...memory }
  return memoryCard(memory, id, viewHelpers)
}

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
          headers: { 'Content-Type': 'application/json', ...clientHeaders },
          body: JSON.stringify(body),
        }
      : { headers: clientHeaders },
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
async function go(next, tab = 'open', id, range = 'all') {
  const targetPage = next === 'cases' ? 'home' : next
  period = range
  clearTimeout(searchTimer)
  stopAudio()
  if (!(
    page === 'patient-profile' &&
    targetPage === 'schedule' &&
    profileView.returnTo === 'schedule'
  )) {
    schedulePage = 1
    scheduleQuery = ''
    scheduleBucket = ''
    schedulePersonId = null
  }
  page = targetPage
  filter = tab
  level = 'all'
  riskFilter = ''
  need = ''
  query = ''
  selected = id
  subViewData = null
  for (const key in tabAt) delete tabAt[key]
  document.body.classList.remove('show-menu')
  index = 1
  await refresh(false, true)
  if (next === 'cases' && $('.panels')) {
    $('.panels').scrollIntoView({ behavior: 'smooth', block: 'start' })
  } else {
    window.scrollTo(0, 0)
  }
}
// Nhóm mục đang mở trong thanh bên của cổng quản trị.
const navOpen = new Set()
// Chỉ vẽ lại khi nội dung đổi để không mất tiêu điểm bàn phím mỗi lần trang tự cập nhật.
function paint(host, html) {
  if (host.drawn === html) return
  host.drawn = html
  host.innerHTML = html
}
function chrome() {
  const role = ROLES[session.level]
  const doctor = session.role === 'doctor'
  const total = data.values.at(-1)[1] + data.values.at(-1)[2]
  const isCurrent = (id) =>
    id === 'home'
      ? ['home', 'cases'].includes(page)
      : id === 'people'
        ? ['people', 'patient-profile', 'add-person'].includes(page)
        : id === 'schedule'
          ? ['schedule', 'history', 'proposals', 'recall'].includes(page)
          : id === 'rx'
            ? ['rx', 'meds'].includes(page)
            : id === 'benchmark'
              ? ['benchmark', 'datasets'].includes(page)
              : id === 'quality'
                ? ['quality', 'models'].includes(page)
                : page === id
  const navBtn = ([id, i, label]) =>
    `<button class="nav${isCurrent(id) ? ' current' : ''}" data-do="go" data-id="${id}" title="${label}" ${isCurrent(id) ? 'aria-current="page"' : ''}>${icon(i)}<span class="nav-text">${label}</span>${
      id === 'home' && doctor ? '<span class="count" aria-hidden="true">' + total + '</span>' : ''
    }</button>`
  const list = (items, cls = '', id = '') =>
    `<div class="nav-list${cls}" ${id ? `id="${id}"` : ''}>${items.map(navBtn).join('')}</div>`
  const groups = (role.groups || []).map(([name, ids]) => [
    name,
    ids.map((id) => role.nav.find((n) => n[0] === id)),
  ])
  groups.forEach(([, items], i) => {
    if (items.some(([id]) => isCurrent(id))) navOpen.add(i)
  })
  paint(
    $('aside'),
    `<div class="brand"><img src="/logo.svg" alt=""><span>CareLoop<small class="vnpt-sub">${role.portal}</small></span></div>
    <nav aria-label="Mục trong cổng">
      ${
        groups.length
          ? groups
              .map(
                ([name, items], i) =>
                  `<button type="button" class="nav-group" data-nav-group="${i}" aria-expanded="${navOpen.has(i)}" aria-controls="nav-group-${i}"><span>${name}</span>${icon('ChevronDown', 18)}</button>${list(items, navOpen.has(i) ? '' : ' shut', 'nav-group-' + i)}`,
              )
              .join('')
          : `<div class="nav-group">${role.group}</div>${list(role.nav)}`
      }
      ${
        doctor
          ? `<div class="nav-group">Hỗ trợ người bệnh</div>
      <div class="nav-list"><a class="nav" href="/patient" target="_blank" rel="noopener" title="Điện thoại người bệnh">${icon('PhoneCall')}<span class="nav-text">Điện thoại người bệnh</span></a></div>`
          : ''
      }
    </nav>
    <div class="side-bottom">
    <div class="side-footer-links">${btn('help', '<span class="nav-text">Hướng dẫn</span>', 'CircleHelp', 'nav nav-sub')}${btn('settings', '<span class="nav-text">Cài đặt</span>', 'Settings', 'nav nav-sub')}</div>
    <div class="vnpt-live-pill ${data.voice?.tts ? 'ok' : ''}"><i></i><span class="nav-text">${data.voice?.tts ? 'VNPT TTS · Đã cấu hình' : 'Chế độ thử cục bộ'}</span></div></div>`,
  )
  paint(
    $('header'),
    `<div class="toolbar">${ib('menu', 'PanelLeft', 'Thu gọn hoặc mở menu')}<span class="head-brand" aria-hidden="true"><img src="/logo.svg" alt=""><span>CareLoop</span></span><span class="divider"></span>${icon('Hospital', 20)} <span class="ward">Phòng khám Ngoại trú</span> <span class="brandname-pill">Mô phỏng</span></div>
    <div class="toolbar right">${!doctor ? '<span class="online"><i></i>Đang giám sát</span>' : data.urgent.total ? btn('focus', data.urgent.waiting ? data.urgent.waiting + ' ca khẩn chờ nhận' : data.urgent.total + ' ca khẩn đang xử lý', 'Siren', 'urgent-link' + (data.urgent.waiting ? '' : ' taken'), data.urgent.first) : '<span class="online"><i></i>Đang trực</span>'}${doctor ? `<span class="notify">${ib('bell', 'Bell', 'Thông báo')}${data.events[0]?.id > seen ? '<i></i>' : ''}</span>` : ''}
    <span class="divider"></span><button class="profile" data-do="profile"><span class="avatar">${role.initials}</span><span>${role.name}<small>${role.label}</small></span>${icon('ChevronDown', 16)}</button></div>`,
  )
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
// Mỗi ô là một ca đang mở, ô cam là ca vượt ngưỡng. Nhiều ca thì gộp thành một cột liền.
function loadLineChart(series, capacity) {
  const pts = series?.length ? series : [{ label: 'Hiện tại', demand: 0, threshold: capacity || 5 }]
  const cap = Math.max(1, Number(capacity) || 5)
  const top = Math.max(cap + 2, ...pts.map((p) => p.demand), 8)
  const cells = top <= 16
  return `<div class="load-chart" role="img" aria-label="Biểu đồ mức tải tiếp nhận so với ngưỡng công suất ${cap} ca: ${pts.map((p) => esc(p.label) + ' ' + p.demand + ' ca').join(', ')}" style="--top:${top};--cap:${cap}">
    <span class="load-cap">Ngưỡng ${cap} ca</span>
    ${pts
      .map(
        (p) =>
          `<div class="load-col" title="${esc(p.label)}: ${p.demand} ca cần hỗ trợ"><div><b>${p.demand}</b>${
            cells
              ? Array.from(
                  { length: p.demand },
                  (_, i) => `<i class="${p.demand - i > cap ? 'over' : ''}"></i>`,
                ).join('')
              : `<i class="${p.demand > cap ? 'over' : ''}" style="height:${(100 * p.demand) / top}%"></i>`
          }</div><span>${esc(p.label)}</span></div>`,
      )
      .join('')}
  </div>`
}

// Dòng tình hình chung của ca trực, dùng cho cả hai vai.
function qualityStrip({ outcomes, response } = {}) {
  if (!outcomes || !response) return ''
  const rate = (n, total) =>
    total ? Math.round((100 * n) / total) + '% (' + n + '/' + total + ')' : 'Chưa có ca'
  const unclear = outcomes.total - outcomes.confirmed - outcomes.manual
  return `<section class="card quality-strip" aria-label="Kết quả chăm sóc trong 24 giờ">
    <div><b>Đóng ca có xác nhận · 24 giờ</b><strong>${rate(outcomes.confirmed, outcomes.total)}</strong>
    <small>Đóng theo lý do đã ghi · ${outcomes.manual} ca${unclear ? ' · Chưa rõ cách đóng ' + unclear + ' ca' : ''}</small></div>
    <div><b>Ca khẩn được nhận trong 90 giây · 24 giờ</b><strong>${rate(response.timely, response.total)}</strong>
    <small>Tính từ lúc mở ca, chỉ gồm ca đã qua 90 giây. Dữ liệu mô phỏng.</small></div>
    </section>`
}
const staffOverloaded = (ops) => ops.currentDemand > ops.shiftCapacity || ops.overdueCases >= 3

// Ba phần của trang Tổng quan: hàng đợi, tình hình người bệnh, báo cáo và kiểm định AI.
function homeTabs() {
  const [, waiting, taken] = data.values.at(-1)
  const people = data.dashboard?.rows || []
  return [
    [
      isNurse() ? 'Ca cần gọi' : 'Ca trực và hàng đợi',
      `${waiting + taken} ca đang mở, ${waiting} chờ nhận`,
    ],
    [
      'Tình hình người bệnh',
      `${people.length} người, ${people.filter((p) => p.order !== null).length} cần ưu tiên`,
    ],
    ['Báo cáo và kiểm định AI', `${data.triage.aiReview.pending} ca chờ kiểm định`],
  ]
}
// Trang chủ bác sĩ: ca khẩn, nhận định AI chờ kiểm định và người bệnh chờ được gọi lại.
function doctorHome() {
  const latest = data.values.at(-1)
  const ops = data.operations
  const tr = data.triage
  const cards = [
    [
      'Clock3',
      'Chờ tiếp nhận',
      'cases-new',
      1,
      'amber',
      ops.overdueCases ? `${ops.overdueCases} ca quá hạn SLA` : 'Đúng hạn SLA',
    ],
    [
      'Activity',
      'Đang xử lý',
      'cases-taken',
      2,
      'blue',
      `${tr.urgentOpen || 0} khẩn · ${tr.symptomOpen || 0} triệu chứng`,
    ],
    [
      'CircleCheckBig',
      'Đã đóng · 24 giờ',
      'cases-closed',
      3,
      'green',
      `Có xác nhận · ${tr.outcomes?.confirmed ?? 0} ca`,
    ],
    [
      'PhoneCall',
      'Cuộc gọi · 24 giờ',
      'history-open',
      0,
      'violet',
      ops.activeCalls ? `${ops.activeCalls} cuộc đang kết nối` : 'Sẵn sàng gọi S1',
    ],
  ]
  const row = (id, name, note, quote, action, i) => `<div class="handoff-row">
      <div class="handoff-main">
        <div class="handoff-who"><b>${esc(name)}</b><span class="mono">${code(id)}</span></div>
        <small class="handoff-quote">${esc(note)}</small><small class="handoff-quote">“${esc(quote)}”</small>
      </div>
      ${btn('focus', action, i, 'btn soft handoff-btn', id)}
    </div>`
  const nothing = (text) =>
    `<div class="handoff-empty">${icon('CircleCheckBig', 16)}<span>${text}</span></div>`
  const blocks =
    ops.currentDemand <= 24
      ? `<span class="blocks" aria-hidden="true">${Array.from({ length: ops.currentDemand }, (_, i) => `<i class="${i >= ops.shiftCapacity ? 'over' : ''}${i === ops.shiftCapacity ? ' edge' : ''}"></i>`).join('')}</span>`
      : icon('TriangleAlert', 18)

  return `<div id="home-metrics">
    ${tabPane(
      'home',
      0,
      `<div class="duty"><section class="card duty-main" aria-label="Tình hình ca trực">
      <div class="metrics">
      ${cards
        .map(
          ([i, label, target, k, tone, sub]) =>
            `<button data-do="metric" data-id="${target}" class="card stat ${tone}"><span>${icon(i, 22)}</span><div>${label}<strong>${latest[k]}</strong><small class="stat-sub">${esc(sub)}</small></div></button>`,
        )
        .join('')}
      </div>
    ${
      staffOverloaded(ops)
        ? `<div class="load-notice" role="status">${blocks}<span>Ca trực đang vượt ngưỡng: <b>${ops.currentDemand}/${ops.shiftCapacity} ca</b>, ${ops.overdueCases} ca quá hạn. Quản trị viên thấy cảnh báo này và là người gọi thêm bác sĩ.</span></div>`
        : ''
    }
    ${qualityStrip(tr)}</section>
    ${
      data.urgent.queue?.length
        ? `<section class="card care-review" aria-label="Điều phối khẩn">
      <b>Điều phối khẩn · ${data.urgent.waiting} ca chờ nhận</b>
      <small>Hiển thị tối đa 5 ca gần hạn nhất · Thông báo dự phòng mô phỏng</small>
      ${data.urgent.queue
        .map((c) => {
          const seconds = Math.ceil((c.deadline - data.now) / 1000)
          return `<div class="between"><strong>${code(c.id)} · ${seconds > 0 ? 'Còn ' + seconds : 'Quá hạn ' + Math.abs(seconds)} giây</strong>
        <span>${c.backup ? 'Đã chuyển dự phòng' : 'Chưa chuyển dự phòng'}</span>
        ${btn('focus', 'Mở ca', 'Siren', 'btn urgent', c.id)}</div>`
        })
        .join('')}
    </section>`
        : ''
    }</div>`,
      'pane-duty',
    )}
    ${tabPane('home', 1, hospital.view(data.dashboard), 'pane-people')}
    ${tabPane(
      'home',
      2,
      `${briefingCard(data.briefing, viewHelpers)}
    <div class="duo">
        <section class="card box" aria-label="Việc của bác sĩ">
          <div class="box-head"><h2>Kiểm định tổng hợp của AI</h2>
            <span class="ops-count-pill ${tr.aiReview.pending ? 'has' : ''}">${tr.aiReview.pending} ca chờ kiểm định</span>
          </div>
          <p class="ops-col-desc">Đối chiếu nhận định của AI với lời kể gốc, rồi đồng ý hoặc điều chỉnh.</p>
          <div class="handoff-list">
            ${
              tr.aiReview.queue
                .slice(0, 3)
                .map((c) =>
                  row(
                    c.id,
                    c.name,
                    priority[c.priority] + ' · ' + c.issue,
                    c.quote,
                    'Kiểm định',
                    'ClipboardCheck',
                  ),
                )
                .join('') || nothing('Mọi ca đang mở đều đã được bác sĩ kiểm định.')
            }
          </div>
        </section>
        <section class="card box" aria-label="Người bệnh chờ được hỗ trợ">
          <div class="box-head"><h2>Người bệnh chờ được hỗ trợ</h2>
            <span class="ops-count-pill ${ops.humanHandoffTotal ? 'has' : ''}">${ops.humanHandoffTotal} chờ gọi</span>
          </div>
          <p class="ops-col-desc">Người bệnh muốn gặp bác sĩ, hoặc báo sau khi gọi lại là vẫn chưa được giúp.</p>
          <div class="handoff-list">
            ${
              ops.humanHandoff
                .slice(0, 3)
                .map((h) =>
                  row(h.caseId, h.personName, h.reason, h.quote, 'Mở &amp; Gọi', 'PhoneCall'),
                )
                .join('') || nothing('Chưa có người bệnh nào chờ nối máy thêm sau AI.')
            }
          </div>
        </section>
    </div>
    ${isNurse() ? '' : workBoard(data.risk?.work)}`,
      'pane-report',
    )}
  </div>`
}

// Trang chủ quản trị viên: tải tiếp nhận, kết quả chăm sóc, tài nguyên máy chủ và việc cần chú ý.
function adminHome() {
  const ops = data.operations
  const rt = data.runtime
  const tr = data.triage
  const demand = ops.currentDemand
  const capacity = ops.shiftCapacity
  const overloaded = staffOverloaded(ops)
  const channels = [
    ['Đọc dữ liệu', rt.storage.read],
    ['Ghi dữ liệu', rt.storage.write],
    ['Xử lý hội thoại AI', rt.channels.ai],
    ['Nhận dạng giọng nói', rt.channels.stt],
    ['Giọng đọc', rt.channels.tts],
    ['Tải âm thanh và ảnh', rt.channels.upload],
    ['Tác vụ VNPT', rt.channels.vnpt],
  ].map(([name, v]) => {
    const active = v.busy ?? v.active ?? 0
    const limit = v.workers ?? v.limit ?? 1
    const tone = v.rejected || v.errors ? 'overload' : v.waiting || active >= limit ? 'warn' : 'ok'
    return { name, active, limit, waiting: v.waiting || 0, rejected: v.rejected || 0, tone }
  })
  const rejected = channels.reduce((n, c) => n + c.rejected, 0)
  const alerts = [
    demand > capacity && [
      'overload',
      `Vượt ngưỡng tiếp nhận: ${demand} ca trên ngưỡng ${capacity} ca.`,
    ],
    ops.overdueCases && ['overload', `${ops.overdueCases} ca chưa ai nhận đã quá hạn.`],
    rt.queue === 'offline' && ['overload', 'Mất kết nối hàng đợi Redis.'],
    rejected && ['overload', `Máy chủ đã từ chối ${rejected} yêu cầu vì quá tải.`],
    channels.some((c) => c.tone === 'warn') && [
      'warn',
      'Đang chạm giới hạn hoặc có hàng chờ: ' +
        channels
          .filter((c) => c.tone === 'warn')
          .map((c) => c.name)
          .join(', ') +
        '.',
    ],
    ops.outboxPending > 20 && ['warn', `${ops.outboxPending} thông báo đang chờ gửi.`],
    (!data.voice.stt || !data.voice.tts) && [
      'warn',
      'Chưa cấu hình đủ giọng nói VNPT, đang dùng giọng của trình duyệt.',
    ],
  ].filter(Boolean)
  const worst = alerts.some(([t]) => t === 'overload') ? 'overload' : alerts.length ? 'warn' : 'ok'
  const latency = rt.telemetry.latencyMs
  const uptime = Math.max(0, Number(rt.uptimeSec) || 0)
  const uptimeText =
    uptime >= 3600
      ? `${Math.floor(uptime / 3600)} giờ ${Math.floor((uptime % 3600) / 60)} phút`
      : `${Math.floor(uptime / 60)} phút ${uptime % 60} giây`
  const cards = [
    [
      'Users',
      'Ca đang mở',
      `${demand}/${capacity}`,
      'Số ca / ngưỡng tiếp nhận',
      demand > capacity ? 'amber' : 'blue',
    ],
    [
      'Clock3',
      'Quá hạn SLA',
      ops.overdueCases,
      'Chưa có bác sĩ nhận',
      ops.overdueCases ? 'amber' : 'green',
    ],
    [
      'PhoneCall',
      'Cuộc gọi đang diễn ra',
      ops.activeCalls,
      `${data.values.at(-1)[0]} cuộc trong 24 giờ`,
      'violet',
    ],
    [
      'Timer',
      'Phản hồi máy chủ',
      latency.p95 ? `${latency.p95} ms` : '—',
      latency.p95 ? `P95 · P50 ${latency.p50} ms` : 'Chưa có lượt gọi để đo',
      'blue',
    ],
  ]
  const br = ops.aiCallBreakdown
  const brTotal = Math.max(1, br.total || 0)
  const barItems = [
    { label: 'Ổn định · AI tự xử lý xong', count: br.stable, cls: 'b-stable' },
    { label: 'Không nghe máy / Chưa xác minh', count: br.missed, cls: 'b-missed' },
    { label: 'Có triệu chứng / Cần hỗ trợ', count: br.symptom, cls: 'b-symptom' },
    { label: 'Có dấu hiệu khẩn cấp', count: br.urgent, cls: 'b-urgent' },
  ]
  const steady = channels.filter((c) => c.tone === 'ok').length

  return `<div id="home-metrics">
    <div class="ops-board-head" aria-label="Bảng giám sát hệ thống">
      <div class="ops-board-title">
        <b>Bảng giám sát hệ thống CareLoop × VNPT</b>
        <small>Chạy liên tục ${uptimeText} · ${rt.storage.backend === 'postgres' ? 'PostgreSQL' : 'SQLite'} · Tự cập nhật lúc ${date(data.now, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</small>
      </div>
      <div class="ops-head-right">
        <span class="ops-badge ${worst}"><i></i>${worst === 'ok' ? 'Hệ thống ổn định' : worst === 'warn' ? 'Cần theo dõi' : 'Cảnh báo quá tải'}</span>
        ${btn('monitor', 'Chi tiết kỹ thuật', 'SlidersHorizontal', 'btn')}
      </div>
    </div>
    ${tabBar(
      'ops',
      [
        ['Ca trực và cảnh báo', `${demand} ca mở, ngưỡng ${capacity} ca`],
        ['Kết quả chăm sóc', `${br.total} lượt AI gọi người bệnh`],
        ['Máy chủ và hoạt động', `${steady}/${channels.length} nhóm tài nguyên ổn định`],
      ],
      'Các phần của Giám sát',
    )}
    ${tabPane(
      'ops',
      0,
      `<section class="metrics wide-metrics" aria-label="Chỉ số vận hành">
      ${cards
        .map(
          ([i, label, value, sub, tone]) =>
            `<div class="card stat static ${tone}"><span>${icon(i, 22)}</span><div>${label}<strong>${esc(value)}</strong><small class="stat-sub">${esc(sub)}</small></div></div>`,
        )
        .join('')}
    </section>
    <div class="duo">
      <section class="card box dark load-card" aria-label="Tải tiếp nhận và nhân sự">
        <div class="box-head"><h2>Tải tiếp nhận &amp; Nhân sự</h2>
          <span class="ops-pill ${overloaded ? 'overload' : 'ok'}"><i></i>${overloaded ? 'Quá tải' : 'Trong ngưỡng'}</span>
        </div>
        ${loadLineChart(ops.loadSeries, capacity)}
        <div class="load-summary-row">
          <span>Đang cần xử lý: <b>${demand} ca</b></span>
          <span>Công suất: <b>${capacity} ca</b> (${ops.totalStaffOnDuty} bác sĩ)</span>
        </div>
      </section>
      <div class="stack">
        <section class="card box overload-action-box ${overloaded ? 'alert' : 'calm'}">
          <h2>Gọi thêm bác sĩ</h2>
          <div class="overload-msg">${icon(overloaded ? 'TriangleAlert' : 'ShieldCheck', 18)} <span>${
            overloaded
              ? 'Số ca vượt sức tiếp nhận của ca trực. Cần gọi thêm bác sĩ.'
              : ops.extraStaffOnDuty
                ? `Đang có thêm ${ops.extraStaffOnDuty} bác sĩ tăng cường.`
                : 'Số bác sĩ đang trực đáp ứng được lượng ca hiện tại.'
          }</span></div>
          <div class="overload-btns">
            ${btn('boost-staff', 'Gọi thêm bác sĩ', 'Users', overloaded ? 'btn urgent wide' : 'btn primary wide', '1')}
            ${ops.extraStaffOnDuty ? btn('reset-staff', 'Về định biên chuẩn', '', 'link', '0') : ''}
          </div>
        </section>
        <section class="card box grow" aria-label="Việc cần chú ý">
          <div class="box-head"><h2>Việc cần chú ý</h2>
            <span class="ops-count-pill ${alerts.length ? 'has' : ''}">${alerts.length}</span>
          </div>
          <div class="alert-list">
            ${
              alerts
                .map(
                  ([tone, text]) =>
                    `<div class="alert-row ${tone}">${icon('TriangleAlert', 18)}<span>${esc(text)}</span></div>`,
                )
                .join('') ||
              `<div class="handoff-empty">${icon('CircleCheckBig', 18)}<span>Chưa có cảnh báo nào.</span></div>`
            }
          </div>
        </section>
      </div>
    </div>`,
    )}
    ${tabPane(
      'ops',
      1,
      `<div class="duo even">
        <section class="card box" aria-label="Kết quả AI gọi người bệnh">
          <div class="box-head"><h2>Kết quả AI gọi người bệnh</h2><small>${br.total} lượt</small></div>
          <div class="bar-chart">
            ${barItems
              .map((b) => {
                const p = Math.round((b.count / brTotal) * 100)
                return `<div class="bar-row">
                  <div class="bar-meta"><span>${esc(b.label)}</span><b>${b.count} <small>(${p}%)</small></b></div>
                  <div class="bar-track"><i class="${b.cls}" style="width:${b.count ? Math.max(4, p) : 0}%"></i></div>
                </div>`
              })
              .join('')}
          </div>
        </section>
        <section class="card box" aria-label="Mức nguy cơ của người bệnh">
          <div class="box-head"><h2>Mức nguy cơ</h2><small>${tr.aiReview.pending} nhận định AI đang chờ bác sĩ kiểm định</small></div>
          <div class="level-list">${[...RISKS, ['unknown', 'Chưa đủ dữ liệu']].map(([key, label]) => `<div>${riskTag({ level: key, label })}<b>${data.risk.counts[key]}</b></div>`).join('')}</div>
        </section>
      </div>
      ${qualityStrip(tr)}`,
    )}
    ${tabPane(
      'ops',
      2,
      `<div class="duo even">
        <section class="card box" aria-label="Tài nguyên máy chủ">
          <div class="box-head"><h2>Tài nguyên máy chủ</h2><small>Đang dùng / Tối đa</small></div>
          <div class="ops-sys-list">
            ${channels
              .map(
                (c) => `<div class="ops-sys-row">
                  <div class="ops-sys-top"><b>${c.name}</b><span class="ops-load-tag">${c.active}/${c.limit}</span><span class="ops-pill ${c.tone}"><i></i>${c.tone === 'ok' ? 'Ổn định' : c.tone === 'warn' ? 'Gần đầy' : 'Có lỗi'}</span></div>
                  <div class="ops-bar"><i class="${c.tone}" style="width:${Math.min(100, Math.round((c.active / c.limit) * 100))}%"></i></div>
                  ${c.waiting || c.rejected ? `<small>Đang chờ ${c.waiting} · Từ chối ${c.rejected}</small>` : ''}
                </div>`,
              )
              .join('')}
          </div>
        </section>
        <section class="card box system-log" aria-label="Hoạt động hệ thống gần đây">
          <div class="box-head"><h2>Hoạt động hệ thống gần đây</h2>${btn('go', 'Nhật ký đầy đủ', 'History', 'btn', 'vault')}</div>
          <div class="audit-list">
            ${
              data.systemEvents
                .map(
                  (e) =>
                    `<div class="audit-item"><div class="between"><b>${esc(e.actor)}</b><small>${when(e.at)}</small></div><p>${esc(e.detail)}</p></div>`,
                )
                .join('') ||
              '<div class="empty">Chưa có thay đổi nào về ca trực, cấu hình hay kết nối.</div>'
            }
          </div>
        </section>
      </div>`,
    )}
  </div>`
}
const metrics = () => (session.role === 'admin' ? adminHome() : doctorHome())

function showDetail() {
  if (!selected || !$('#detail')) return
  if (sideBySide()) {
    // Tên người bệnh không được nằm dưới thanh cảnh báo đang dính ở đầu trang.
    const { top } = $('#detail').getBoundingClientRect()
    const edge = Math.max(82, $('#alarm')?.getBoundingClientRect().bottom || 0) + 20
    // Cần khoảng 540px để thấy từ tên người bệnh tới nút chính mà không phải cuộn.
    if (top < edge || top > innerHeight - 540) scrollBy({ top: top - edge })
    return
  }
  const opened = $('.panels').classList.contains('view-case')
  $('.panels').classList.add('view-case')
  if (opened) return
  window.scrollTo(0, 0)
  $('#detail .back')?.focus({ preventScroll: true })
}

function renderQueue() {
  const statuses = [
    ['open', 'Đang mở'],
    ['new', 'Chờ nhận'],
    ['taken', 'Đang xử lý'],
    ['closed', 'Đã đóng'],
  ]
  const chipLabels = ['Mọi mức', 'Khẩn cấp', 'Triệu chứng · Ưu tiên', 'Lịch hẹn · Thường']
  const tr = data.triage || { aiHandled: 0, clinicalOpen: 0, routineOpen: 0 }
  return `<div class="panels"><section class="card queue">
    <div class="panel-title"><h2>${page === 'home' && !isNurse() ? 'Hàng đợi cần bác sĩ' : 'Danh sách ca'} <span class="count" id="total"></span></h2>
    <button data-do="reset" class="link" hidden>Xóa bộ lọc</button>
    <div id="tools">${searchField()}</div></div>
    <div class="queue-triage-strip">
      <div class="triage-ai-note">
        ${icon('ShieldCheck', 20)}
        <span>AI đã tự xử lý &amp; lưu nhật ký <b>${tr.aiHandled}</b> cuộc gọi ổn định — chỉ đẩy ca có triệu chứng hoặc cần hỗ trợ lên đây.</span>
      </div>
      ${btn('go', 'Nhật ký gọi', 'History', 'link triage-link', 'history')}
    </div>
    <div class="queue-filters"><div class="tabs" role="group" aria-label="Lọc theo trạng thái">${statuses.map(([id, t]) => btn('tab', t, '', 'tab', id)).join('')}</div>
    <div class="prio-filters" role="group" aria-label="Lọc nhanh mức độ">${chipLabels
      .map((label, i) => {
        const val = i === 0 ? 'all' : String(i - 1)
        return `<button class="prio-chip pr-${val}" data-do="setlevel" data-id="${val}">${label}</button>`
      })
      .join('')}</div></div>
    <div id="rows"></div><div id="pager"></div>${isNurse() ? dangerGuide : ''}</section>
    <section class="detail" id="detail" aria-label="Chi tiết ca"></section></div>`
}
function render() {
  chrome()
  watchAgents(page === 'agents')
  if (page === 'analytics' && session.role === 'doctor') return analyticsPage(api, esc)
  if (page === 'patient-profile') {
    keepChart(() => {
      $('#head').innerHTML = profileHead(subViewData)
      $('#content').innerHTML = renderPatientProfilePage(subViewData)
      restoreTabs()
    })
    return
  }

  const title =
    page === 'home' || page === 'cases'
      ? ROLES[session.level].homeTitle
      : ['schedule', 'history', 'proposals', 'recall'].includes(page)
        ? 'Cuộc gọi AI'
        : page === 'meds'
          ? 'Đối chiếu đơn thuốc'
          : ['benchmark', 'datasets'].includes(page)
            ? 'Dữ liệu & Đo kiểm'
            : page === 'models' && session.role === 'admin'
              ? 'Đánh giá chất lượng AI'
              : page === 'add-person'
                ? 'Thêm người bệnh'
                : ROLES[session.level].nav.find((n) => n[0] === page)?.[2] || 'CareLoop'
  const today = date(Date.now(), {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
  const headerHtml = `<div class="heading"><div><h1>${title}</h1><div class="date">${icon('CalendarDays', 16)}${today[0].toUpperCase() + today.slice(1)}</div>${isNurse() && ['home', 'cases'].includes(page) ? `<p class="lead" id="lead">${esc(lead())}</p>` : ''}</div>
    ${page === 'add-person' ? btn('go', 'Danh sách', 'ArrowLeft', 'btn', 'people') : ''}
    ${session.role === 'doctor' && page === 'people' ? btn('new-person', 'Thêm người bệnh', 'Plus', 'btn primary') : ''}
    ${session.role === 'doctor' && !['people', 'add-person'].includes(page) ? btn('simulate', 'Mô phỏng cuộc gọi', 'PhoneOutgoing', 'btn primary') : ''}</div>`
  const callSubTabs = isNurse()
    ? ['schedule', 'history', 'proposals', 'recall'].includes(page)
      ? nurseCallTabs()
      : ['rx', 'meds'].includes(page)
        ? nurseRxTabs()
        : ''
    : ['schedule', 'history'].includes(page)
      ? `<div class="call-subtabs" role="tablist" aria-label="Chế độ xem cuộc gọi AI">
        ${btn('go', 'Theo từng bệnh nhân', 'Users', 'subtab' + (page === 'schedule' ? ' active' : ''), 'schedule')}
        ${btn('go', 'Lịch sử đã gọi', 'History', 'subtab' + (page === 'history' ? ' active' : ''), 'history')}
      </div>`
      : ['benchmark', 'datasets'].includes(page)
        ? `<div class="call-subtabs" role="tablist" aria-label="Công cụ dữ liệu và đo kiểm">
          ${btn('go', 'Đo kiểm độ chính xác', 'ListChecks', 'subtab' + (page === 'benchmark' ? ' active' : ''), 'benchmark')}
          ${btn('go', 'Kho dữ liệu (21 bộ)', 'FileText', 'subtab' + (page === 'datasets' ? ' active' : ''), 'datasets')}
          ${btn('monitor', 'Vận hành máy chủ', 'Activity', 'subtab')}
        </div>`
        : session.role === 'admin' && ['quality', 'models'].includes(page)
          ? `<div class="call-subtabs" role="tablist" aria-label="Đánh giá chất lượng AI">
          ${btn('go', 'Bộ câu kiểm thử', 'ListChecks', 'subtab' + (page === 'quality' ? ' active' : ''), 'quality')}
          ${btn('go', 'So sánh mô hình', 'ScanSearch', 'subtab' + (page === 'models' ? ' active' : ''), 'models')}
        </div>`
          : ''

  $('#head').innerHTML = headerHtml
  if (session.role === 'admin' && page === 'home') {
    $('#content').innerHTML = metrics()
    return
  }
  if (NURSE_PAGES.includes(page)) {
    $('#content').innerHTML =
      callSubTabs +
      (page === 'add-person'
        ? personForm(PROTOCOLS, true)
        : page === 'handover'
          ? renderHandoverPage(subViewData, { ...viewHelpers, time, clock })
          : page === 'recall'
            ? recallPage(data.risk.work, subViewData)
            : proposalsPage(data.risk.work))
    return
  }
  if (SUBPAGES.includes(page)) {
    const bodyHtml = !subViewData
      ? empty('Đang tải phân hệ…')
      : page === 'datasets'
        ? renderDataRoom(subViewData, viewHelpers)
        : page === 'schedule'
          ? renderSchedulePage(subViewData, viewHelpers, {
              mode: scheduleMode,
              bucket: scheduleBucket,
              personId: schedulePersonId,
              query: scheduleQuery,
            })
          : page === 'vault'
            ? renderVaultPage(subViewData, viewHelpers)
            : page === 'governance'
              ? renderGovernancePage(subViewData, viewHelpers)
              : page === 'roster'
                ? renderRosterPage(subViewData, viewHelpers)
                : page === 'rx'
                  ? renderPrescriptionPage(subViewData, viewHelpers)
                  : page === 'medsafe'
                    ? renderMedicinePage(subViewData, viewHelpers)
                    : page === 'quality'
                      ? renderQualityPage(subViewData, viewHelpers)
                      : page === 'models'
                        ? renderModelsPage(subViewData, viewHelpers)
                        : page === 'agents'
                          ? renderAgentsPage(subViewData, viewHelpers)
                          : page === 'field'
                            ? renderFieldPage(subViewData, viewHelpers)
                            : page === 'services'
                              ? renderServicesPage(subViewData, viewHelpers)
                              : page === 'vnpt'
                                ? renderVnptPage(subViewData, viewHelpers)
                                : renderBenchmarkPage(subViewData, viewHelpers)
    const opened = $('.slow-turns')?.open
    const openIds = [...document.querySelectorAll('.agent-list details[open]')].map((d) => d.id)
    $('#content').innerHTML = callSubTabs + bodyHtml
    if (opened && $('.slow-turns')) $('.slow-turns').open = true
    for (const id of openIds) $('#' + id)?.setAttribute('open', '')
    if (page === 'agents') drawAgents()
    if (page === 'rx' && subViewData) {
      mountPrescription(subViewData.samples, api)
      if (rxView.find) filterRx(document, rxView.find)
    }
    return
  }

  $('#content').innerHTML = `${callSubTabs}
    ${page === 'home' ? '<div id="home-tabs">' + tabBar('home', homeTabs(), 'Các phần của Tổng quan') + '</div>' : ''}
    ${period === '24h' ? btn('allTime', '24 giờ qua · Xem tất cả', 'History', 'link range') : ''}
    ${
      page === 'home'
        ? tabPane('home', 0, renderQueue(), 'pane-queue') + metrics()
        : page === 'cases'
          ? renderQueue()
          : `<section class="card catalog"><div class="panel-title"><h2>${page === 'people' ? 'Hồ sơ người bệnh' : page === 'meds' ? 'Thuốc tới ngày khám' : 'Nhật ký cuộc gọi'}</h2>${searchField()}</div>${
              page === 'meds'
                ? '<p class="hint">Người sắp hết thuốc nằm trước. Bấm vào một người để xem thuốc trong hồ sơ.</p>' +
                  medHead
                : ''
            }${
              page === 'people' && data.risk
                ? `${isNurse() ? riskBar(data.risk.counts) : ''}<div class="risk-filter" role="group" aria-label="Lọc theo mức nguy cơ">${[...RISKS, ['unknown', 'Chưa đủ dữ liệu']].map(([key, label]) => `<button class="risk-tag risk-${key}" data-do="risk" data-id="${key}" aria-pressed="${riskFilter === key}"><i></i>${label} · ${data.risk.counts[key]}</button>`).join('')}${
                    isNurse()
                      ? Object.entries(NEEDS)
                          .map(
                            ([key, [label]]) =>
                              `<button class="risk-tag need" data-do="need" data-id="${key}" aria-pressed="${need === key}">${label}</button>`,
                          )
                          .join('')
                      : ''
                  }</div>${isNurse() ? peopleHead : ''}`
                : ''
            }<div id="rows"></div><div id="pager"></div></section>`
    }`
  $('#query').value = query
  rows()
}
function searchField() {
  return `<label class="search">${icon('Search', 16)}<input type="search" id="query" maxlength="80" placeholder="${['home', 'cases'].includes(page) ? 'Tìm tên, mã ca hoặc vấn đề…' : 'Tìm người bệnh hoặc mã hồ sơ…'}" aria-label="Tìm kiếm"></label>`
}
function rows() {
  if (!['home', 'cases', 'people', 'history', 'meds'].includes(page) || !$('#rows')) return
  if ($('#lead')) $('#lead').textContent = lead()
  const pages = Math.ceil(data.total / data.limit)
  $('#pager').innerHTML =
    pages > 1
      ? `<div class="paging"><span>${data.total.toLocaleString('vi-VN')} kết quả</span><div>${index > 1 ? ib('prev', 'ChevronLeft', 'Trang trước') : ''} ${index} / ${pages} ${index < pages ? ib('next', 'ChevronRight', 'Trang sau') : ''}</div></div>`
      : ''
  if (isNurse() && (page === 'people' || page === 'meds')) {
    const draw = page === 'people' ? personRow : medRow
    const tools = { ...viewHelpers, avatar, short, age }
    $('#rows').innerHTML =
      data.catalog.map((id) => draw(person(id), tools)).join('') || empty('Không có kết quả')
    return
  }
  if (page === 'people' || page === 'history') {
    const items =
      page === 'people'
        ? data.catalog
            .map(person)
            .map(
              (p) =>
                `<button class="catalog-row" data-do="person" data-id="${p.id}">${identity(p)}<span><b>${esc(p.condition || 'Ngoại trú')}</b><small>${pid(p.id)} · Thuốc: ${esc(p.med || 'theo đơn')} · Tái khám ${p.days} ngày${p.opened ? ` · <b>${p.opened} ca mở</b>` : ''}</small></span>${p.risk ? riskTag(p.risk) : '<span></span>'}${icon('ChevronRight')}</button>`,
            )
        : data.calls.map(
            (c) =>
              `<button class="catalog-row" data-do="call" data-id="${c.id}">${identity(person(c.person))}<span><b>#${c.id} · ${c.parent ? 'Gọi lại xác nhận' : 'Gọi hỏi thăm định kỳ'}</b><small>${when(c.created)}</small></span><span class="pill ${c.phase === 'case' ? 'p0' : c.phase === 'missed' ? 'p1' : 'p2'}"><i></i>${phases[c.phase] || 'Đang diễn ra'}</span>${icon('ChevronRight')}</button>`,
          )
    $('#rows').innerHTML = items.join('') || empty('Không có kết quả')
    return
  }
  for (const b of document.querySelectorAll('.queue .tab, .queue .prio-chip')) {
    const active = b.dataset.id === (b.dataset.do === 'tab' ? filter : level)
    b.classList.toggle('active', active)
    b.setAttribute('aria-pressed', String(active))
  }
  $('.queue [data-do=reset]').hidden = !query && level === 'all' && filter === 'open'
  const items = data.cases
  if (!items.some((c) => c.id === selected)) {
    $('.panels').classList.remove('view-case')
    selected = items[0]?.id
  }
  $('#total').textContent = data.total
  const rowHtml = (c) => {
    const p = person(c.person)
    return `<button class="case-row pr${c.priority} ${selected === c.id ? 'chosen' : ''}" aria-pressed="${selected === c.id}" data-do="select" data-id="${c.id}">
      ${avatar(p)}
      <span class="case-who"><b>${esc(p.name)}</b><small>${esc(p.sex || '')}${p.year ? ', ' + age(p) : ''} · ${code(c.id)}</small></span>
      <span class="problem"><b>${esc(c.issue)}</b><small>“${esc(c.quote)}”</small></span>
      <span class="case-state"><b class="st-${c.status}">${states[c.status]}</b>${c.status === 'taken' && c.owner ? `<small>${esc(c.owner)}</small>` : ''}
      ${c.reviewAt && c.status === 'taken' ? `<small class="${Date.parse(c.reviewAt) < Date.now() ? 'danger' : ''}">Hẹn theo dõi · ${when(Date.parse(c.reviewAt))}</small>` : ''}<small>${when(c.closed || c.created)}</small></span>
      <span class="case-badge">${badge(c)}</span>${icon('ChevronRight', 20)}
      </button>`
  }
  const shouldGroup = !query && level === 'all' && filter !== 'closed' && items.length > 0
  if (shouldGroup) {
    const urgentList = items.filter((c) => c.priority === 0)
    const symptomList = items.filter((c) => c.priority === 1)
    const routineList = items.filter((c) => c.priority === 2)
    const routineOpen = routineList.some((c) => c.id === selected)
    $('#rows').innerHTML =
      (urgentList.length
        ? `<div class="queue-group-head g-urgent">${icon('Siren', 14)}<span>Khẩn cấp · Can thiệp ngay</span><b>${urgentList.length}</b></div>` +
          urgentList.map(rowHtml).join('')
        : '') +
      (symptomList.length
        ? `<div class="queue-group-head g-symptom">${icon('Stethoscope', 14)}<span>Báo triệu chứng &amp; thuốc · Cần bác sĩ</span><b>${symptomList.length}</b></div>` +
          symptomList.map(rowHtml).join('')
        : '') +
      (routineList.length
        ? `<details class="routine-collapse" ${routineOpen ? 'open' : ''}>
            <summary class="queue-group-head g-routine">
              ${icon('CalendarDays', 14)}
              <span>Hỗ trợ lịch hẹn &amp; hành chính (không phải triệu chứng)</span>
              <b>${routineList.length}</b>
            </summary>
            ${routineList.map(rowHtml).join('')}
          </details>`
        : '')
  } else {
    $('#rows').innerHTML = items.map(rowHtml).join('') || empty('Không có ca phù hợp')
  }
  detail()
}
function waveform() {
  return `<span class="wave">${Array.from({ length: 64 }, (_, i) => '<i style="height:' + Math.round(3 + Math.abs(Math.sin(i * 3.75) * Math.cos(i * 0.26)) * 23) + 'px"></i>').join('')}</span>`
}
function summaryBox(callId, lines, verified) {
  if (!lines?.length) return ''
  return `<section class="card box summary-card">
    <div class="box-head summary-head"><h2>Phiếu tóm tắt A4</h2>${verified ? `<small class="verified">${icon('ShieldCheck', 15)} Đã khớp câu gốc</small>` : ''}</div>
    <div>${lines
      .map(
        (r) =>
          `<button class="summary-line" data-do="cite" data-id="${callId}-${r.turn}" title="Mở hội thoại gốc tại lượt #${r.turn}">
            <div><b>${esc(r.category)}:</b> ${esc(r.summary)}</div>
            <small>Lượt #${r.turn} · “${esc(r.quote)}”</small>
          </button>`,
      )
      .join('')}</div>
  </section>`
}
const STEPS = {
  take: ['Tiếp nhận ca', 'UserRoundCheck'],
  note: ['Ghi hỗ trợ', 'NotebookText'],
  callback: ['Gọi lại xác nhận', 'PhoneCall'],
  plan: ['Hẹn theo dõi', 'CalendarClock'],
  cite: ['Xem lời xác nhận', 'MessageSquareText'],
  timeline: ['Xem kết quả xử lý', 'ClipboardCheck'],
}
// Nút chính là việc tiếp theo của ca, các thao tác còn lại nằm ngay dưới.
function actions(c, p) {
  const step = (key, cl) =>
    btn(key, ...STEPS[key], cl, key === 'cite' ? p.callId + '-' + p.turn : c.id)
  if (c.status === 'closed')
    return (
      (p.next === 'cite' ? step('cite', 'btn primary wide') : '') + step('timeline', 'btn wide')
    )
  const main = '<small>Việc tiếp theo</small>' + step(p.next, 'btn primary wide')
  if (c.status === 'new') return main
  return (
    main +
    ['callback', 'note']
      .filter((key) => key !== p.next)
      .map((key) => step(key, 'btn'))
      .join('') +
    (isNurse() ? '' : btn('manual', 'Đóng ca có lý do', '', 'link', c.id))
  )
}
const progressOf = (c) => caseProgress(c, caseEvents.get(c.id), caseCalls.get(c.id))
const caseUi = { esc, when, btn }
// Phần của thẻ Xử lý ca thay đổi theo nhật ký. Chưa có nhật ký thì chưa biết việc tiếp theo.
let dockHtml = ''
function dockBody(c, p, loaded) {
  const known = caseEvents.has(c.id) && (c.status !== 'closed' || p.shut)
  if (c.status !== 'new' && !known && !loaded)
    return '<p class="hint" role="status">Đang tải nhật ký ca…</p>'
  return `${resultCard(c, p, caseUi) ? '' : whyOpen(c, esc)}${workflow(c, data.staff || [], p, caseUi)}
        <div class="case-actions">${actions(c, p)}${
          c.status === 'closed'
            ? ''
            : btn(
                'dispatch115',
                'Điều phối xe cấp cứu 115 (mô phỏng)',
                'Siren',
                c.priority === 0 ? 'btn urgent wide' : 'btn call-115',
                c.id,
              )
        }</div>`
}
function drawProgress(c) {
  const p = progressOf(c)
  if ($('#live-steps')) $('#live-steps').innerHTML = caseSteps(c, p)
  $('#live-result').innerHTML = resultCard(c, p, caseUi)
  const html = dockBody(c, p, true)
  // Đang phân công hoặc hẹn giờ thì không vẽ đè. Không có gì mới thì để yên nút đang bấm.
  if (html === dockHtml || $('#live-progress [data-work][open]')) return
  dockHtml = html
  keepFocus(() => ($('#live-progress').innerHTML = html))
}
// Lời người bệnh trong lần gọi lại gần nhất. Cuộc gọi đã kết thúc thì chỉ cần tải một lần.
async function loadCallback(c) {
  const { callId } = progressOf(c)
  const had = caseCalls.get(c.id)
  if (callId && !(had?.id === callId && phases[had.phase])) {
    const found = await api('calls/' + callId).catch(() => null)
    if (found) caseCalls.set(c.id, found.call)
  }
  if (selected === c.id && data.cases.includes(c) && $('#live-progress')) drawProgress(c)
}
// Số ngày thuốc và ngày hẹn đặt cạnh tên ca, để biết ngay vì sao phải gọi.
function supplyLine(c, p) {
  const s = supplyOf(c, p)
  if (!s) return ''
  const supply = s.days
    ? `Thuốc còn đủ khoảng <b>${s.days} ngày</b> theo đơn mẫu`
    : 'Thuốc <b>không đủ thêm 1 ngày</b> theo đơn mẫu'
  const visit = s.visit ? `Còn <b>${s.visit} ngày</b> đến lịch hẹn` : '<b>Hôm nay</b> là lịch hẹn'
  return `<p class="case-supply ${s.days < s.visit ? 'short' : ''}">
        <span>${icon('Pill', 16)}<span>${supply}</span></span>
        <span>${icon('CalendarDays', 16)}<span>${visit}</span></span></p>`
}
let lastCallHistory = []
let shownAssessment = null
let selectedDiaryCallId = null

function renderCallDiaryPanel() {
  const host = $('#live-call-diary')
  if (!host) return
  if (!lastCallHistory.length) {
    host.innerHTML =
      '<div class="diary-empty">Chưa có lịch sử cuộc gọi trước đó với bác. Bấm <b>Gọi lại xác nhận</b> hoặc <b>Mô phỏng cuộc gọi</b> để bắt đầu.</div>'
    return
  }
  const active =
    selectedDiaryCallId != null
      ? lastCallHistory.find((item) => item.id === selectedDiaryCallId) || null
      : null
  const moodBadge = (m, label) =>
    `<span class="diary-pill mood-${esc(m)}"><i></i>${esc(label)}</span>`
  host.innerHTML = `
    <div class="diary-table" role="list">
      ${lastCallHistory
        .slice(0, 8)
        .map(
          (
            item,
          ) => `<button type="button" class="diary-row ${active && item.id === active.id ? 'active' : ''}" data-do="pickday" data-id="${item.id}" aria-pressed="${Boolean(active && item.id === active.id)}">
            <div class="diary-date"><b>${esc(item.dayLabel)}</b><small>${esc(item.timeLabel)}${item.parent ? ' · Gọi lại' : ''}</small></div>
            <div class="diary-brief"><span>${esc(item.preview || item.headline)}</span><small>#${item.id} · ${item.turnCount} lượt · Bấm xem AI tóm tắt</small></div>
            ${moodBadge(item.mood, item.moodLabel)}
          </button>`,
        )
        .join('')}
    </div>
    ${
      active
        ? `<div class="diary-ai-box mood-${esc(active.mood)}">
      <div class="between" style="margin-bottom:6px;gap:8px;flex-wrap:wrap">
        <b>${icon('Stethoscope', 15)} AI tóm tắt sơ bộ ngày ${esc(active.dayLabel)} (${esc(active.timeLabel)})</b>
        ${moodBadge(active.mood, active.moodLabel)}
      </div>
      <p class="diary-ai-text">${esc(active.aiSummary)}</p>
      ${
        active.quotes?.length
          ? `<div class="diary-quotes">${active.quotes
              .slice(0, 3)
              .map((q) => `<span>“${esc(q)}”</span>`)
              .join('')}</div>`
          : ''
      }
      <div class="between" style="margin-top:8px;gap:8px;flex-wrap:wrap">
        <small class="hint-inline">Tóm tắt bám sát nguyên văn lời bác nói để bác sĩ theo dõi diễn biến từng ngày.</small>
        ${btn('call', 'Mở toàn bộ hội thoại #' + active.id, 'MessageSquareText', 'link', active.id)}
      </div>
    </div>`
        : '<div class="diary-prompt">Bấm vào một ngày ở bảng trên để AI tóm tắt sơ bộ tình trạng bác khỏe hay mệt trong ngày đó.</div>'
    }`
}

// Ba phần của trang ca: đánh giá của AI, thuốc và số đo, trò chuyện và ghi nhớ.
let shownCase = null
const caseSlots = [
  '#live-contact',
  '#live-ai-assessment',
  '#live-med-block',
  '#live-call-diary',
  '#live-memory',
  '#live-clinical-telemetry',
  '#live-case-timeline',
  '#live-patient-addr',
]
function detail() {
  const c = data.cases.find((c) => c.id === selected)
  if (!c) {
    $('#detail').innerHTML = empty('Chọn ca để xem chi tiết')
    return
  }
  const p = person(c.person)
  const age = p.year ? new Date().getFullYear() - p.year : null
  const closed = c.status === 'closed'
  const status = closed
    ? c.resolution === 'confirm'
      ? 'Người bệnh đã xác nhận'
      : c.resolution === 'manual'
        ? 'Đã đóng có lý do'
        : 'Đã đóng'
    : states[c.status]
  const stamp = closed ? when(c.closed) : c.taken ? 'Nhận lúc ' + when(c.taken) : '<b id="due"></b>'
  const progress = progressOf(c)
  dockHtml = dockBody(c, progress)
  const folded = $('#vital-details')?.dataset.id === String(c.id) && !$('#vital-details').open
  const clipBadge =
    !isNurse() && c.audioClip
      ? c.audioClip.destroyedAt
        ? `<div class="d3-pill shredded">${icon('ShieldCheck', 14)} Kho D3: Đã hủy khóa C3 (${esc(c.audioClip.clipId)})</div>`
        : `<button class="d3-pill" data-do="playclip" data-id="${esc(c.audioClip.clipId)}">${icon('ShieldCheck', 14)} ${c.audioClip.origin === 'microphone' ? 'Nghe bản ghi micro' : 'Âm mẫu mô phỏng'} (${esc(c.audioClip.algorithm)} · ${esc(c.audioClip.clipId)})</button>`
      : ''
  // Cùng một ca thì giữ nội dung đã tải trong lúc chờ bản mới, để trang không giật mỗi lần cập nhật.
  const kept =
    shownCase === c.id
      ? caseSlots.map((slot) => [slot, $(slot)?.innerHTML]).filter((x) => x[1])
      : []
  if (shownCase !== c.id) tabAt.case = 0
  shownCase = c.id
  $('#detail').innerHTML = `<div class="case-head">
      ${btn('back', 'Danh sách', 'ArrowLeft', 'btn back')}
      <div><button class="case-name" data-do="person"data-id="${p.id}" title="Mở hồ sơ người bệnh"><span role="heading" aria-level="1">${esc(p.name)}</span></button>
      <div class="date">${icon('UserRound', 16)}${esc(p.sex || '')}${age ? `, ${age} tuổi` : ''} <button class="case-id" data-do="timeline" data-id="${c.id}">${code(c.id)} ${icon('History', 16)}</button></div></div>
      <div class="case-topic">${badge(c)}<h2>${esc(c.issue)}</h2>${supplyLine(c, p)}</div>
    </div>
    ${isNurse() ? `<div id="live-steps">${caseSteps(c, progress)}</div>` : ''}
    <div class="case-grid">
      <div id="live-result">${resultCard(c, progress, caseUi)}</div>
      <div class="case-side"><section class="action-dock ${closed ? 'done' : c.priority === 0 ? 'hot' : ''}">
        <div class="dock-head">${closed || c.taken ? '' : '<span class="ring" id="due-ring" hidden><b></b><small>giây</small></span>'}
          <div><h2>${c.priority === 0 && !closed ? 'Xử lý ca &amp; Điều phối khẩn cấp' : 'Xử lý ca'}</h2>
          <div class="case-time">${closed ? `<span>${status}</span>` : ''}<span>${stamp}</span></div>
          ${c.priority === 0 && !closed ? '<small>Ưu tiên xử lý ngay</small>' : ''}</div>
          <span class="dock-state ${closed ? 'closed' : ''}">${closed ? 'Ca đã đóng' : status}</span>
        </div>
        <div id="live-progress">${dockHtml}</div>
        <div class="secondary-actions">
          ${btn('person', 'Hồ sơ chi tiết', 'UserRound', 'dock-link', p.id)}
          ${btn('timeline', 'Xem nhật ký ca', 'History', 'dock-link', c.id)}
          ${c.callId ? '' : btn('daily', 'Nhật ký số đo', 'Activity', 'dock-link', c.person)}
        </div>
      </section></div>

      <div class="case-main"><section class="quote"><div class="quote-title"><h2>${c.callId ? 'Lý do mở ca' : 'Thông tin ghi nhận'}</h2> <time id="live-told">${toldAt(c)}</time></div>
        <p>“${esc(c.quote)}”</p>
        <button class="player" data-do="read" data-id="${c.id}" title="Đọc văn bản bằng ${data.voice.tts ? 'VNPT SmartVoice' : 'giọng trình duyệt'}"><span class="play">${icon('Play', 15)}</span>${waveform()}<span>Đọc lời kể</span></button>
        ${clipBadge}
      </section>

      <section class="card box patient-section">
        <div class="box-head"><h2>Thông tin bệnh nhân &amp; Lịch sử bệnh nền</h2>
          <small class="mono" id="live-icd-tag">${pid(p.id)}</small>
        </div>
        <div class="clinical-snapshot">
          <div><span>Họ tên &amp; Tuổi</span><b>${esc(p.name)} · ${esc(p.sex || '')}${age ? ` · ${age} tuổi (${p.year})` : ''}</b></div>
          <div><span>Lịch sử bệnh nền</span><b id="live-condition-text">${esc(p.condition || 'Chưa ghi nhận')}</b></div>
          <div><span>Liên hệ khẩn</span><b id="live-relative-text">${p.relative ? esc(p.relativeName || 'Đã đăng ký') : 'Chưa đồng ý báo'}</b></div>
          <div><span>Phụ trách ca</span><b>${esc(c.owner || (c.taken ? 'Đã tiếp nhận' : 'Chưa có người nhận'))}</b></div>
        </div>
        <div class="patient-addr" id="live-patient-addr"></div>
      </section></div>
    </div>
    <div id="live-contact">${contactPanel(c, contacts.get(c.id))}</div>

    ${tabBar(
      'case',
      [
        ['Đánh giá của AI', closed ? 'Ca đã đóng' : 'Phiếu A4, nhận định, mức nguy cơ'],
        ['Thuốc và số đo', esc(p.med || 'Theo đơn')],
        ['Trò chuyện và ghi nhớ', 'Cuộc gọi theo ngày, điều AI ghi nhớ'],
      ],
      'Các phần của ca',
    )}
    ${tabPane(
      'case',
      0,
      `${c.detail ? '<p class="hint case-note">' + esc(c.detail) + '</p>' : ''}
      ${summaryBox(c.callId, c.summary, c.summaryVerified)}
      <div id="live-ai-assessment"></div>
      ${
        c.callId
          ? `<div class="actions" data-doctor>${data.voice?.stt ? btn('summaryDraft', 'Tóm tắt bằng VNPT', 'FileText', 'btn', c.id) : ''}${btn('hispush', 'Đẩy VNPT HIS', 'Hospital', 'btn', c.id)}</div>`
          : ''
      }`,
    )}
    ${tabPane(
      'case',
      1,
      `<div class="duo even"><section class="card box med-section">
        <div class="box-head"><h2>Thuốc đang sử dụng</h2><small>${esc(p.med || 'Theo đơn')}</small></div>
        <div id="live-med-block"><small class="hint-inline">Đang tải thông tin thành phần &amp; liều lượng thuốc…</small></div>
      </section>
      <details class="card box" id="vital-details" data-id="${c.id}" ${folded ? '' : 'open'}>
        <summary><h2>Sinh hiệu, huyết áp và lượng thuốc</h2>${icon('ChevronDown', 18)}</summary>
        <div id="live-clinical-telemetry"><small>Đang tải dữ liệu…</small></div>
      </details></div>`,
    )}
    ${tabPane(
      'case',
      2,
      `<section class="card box diary-section">
        <div class="box-head"><h2>Lịch sử trò chuyện cùng bác theo ngày</h2><small>Bấm từng ngày để xem AI tóm tắt</small></div>
        <div id="live-call-diary"><small class="hint-inline">Đang tải lịch sử trò chuyện theo ngày…</small></div>
      </section>
      <div id="live-memory"></div>
      <div id="live-case-timeline"></div>`,
    )}`
  for (const [slot, html] of kept) $(slot).innerHTML = html
  deadline()
  enrichDetail(c)
}
async function enrichDetail(c) {
  const caseId = c.id
  const current = $('#live-clinical-telemetry')
  try {
    const [prof, tl] = await Promise.all([api('people/' + c.person), api('cases/' + caseId)])
    if (selected !== caseId || current !== $('#live-clinical-telemetry')) return
    contacts.set(caseId, tl.contact)
    caseEvents.set(caseId, tl.events)
    $('#live-told').textContent = toldAt(c)
    loadCallback(c)
    $('#live-contact').innerHTML = contactPanel(c, tl.contact)
    const pFull = prof?.person
    if (pFull) {
      extraPeople.set(pFull.id, pFull)
      const icdTag = $('#live-icd-tag')
      if (icdTag)
        icdTag.textContent = `${pid(pFull.id)}${pFull.icd10 ? ' · ICD-10: ' + pFull.icd10 : ''}${pFull.protocol ? ' · ' + pFull.protocol : ''}`
      const condEl = $('#live-condition-text')
      if (condEl)
        condEl.textContent = `${pFull.condition || 'Chưa ghi nhận'}${pFull.followTier === 'close' ? ' · Theo dõi sát' : ' · Theo dõi định kỳ'}`
      const relEl = $('#live-relative-text')
      if (relEl && pFull.relative && pFull.relativeName) {
        relEl.textContent = `${pFull.relativeName}${pFull.relPhone ? ' · ' + pFull.relPhone : ''}`
      }
      const addrEl = $('#live-patient-addr')
      if (addrEl && (pFull.address || pFull.phone)) {
        addrEl.innerHTML = `${icon('Hospital', 14)} <span>Địa chỉ: <b>${esc(pFull.address || 'Chưa cập nhật')}</b>${pFull.phone ? ' · SĐT: <span class="mono">' + esc(pFull.phone) + '</span>' : ''}</span>`
      }
    }
    const medSlot = $('#live-med-block')
    if (medSlot && prof?.medicationDetail) {
      const md = prof.medicationDetail
      const m = prof.medication
      const medPct = m?.dispensed
        ? Math.min(100, Math.round((m.estimatedLeft / m.dispensed) * 100))
        : 0
      medSlot.innerHTML = `
        <div class="med-detail-grid">
          <div class="med-name-row">
            <strong>${esc(md.brandLabel)}</strong>
            <span class="med-class-tag">${esc(md.drugClass)}</span>
          </div>
          <div class="med-meta-list">
            <div><span>Thành phần hoạt chất</span><b>${esc(md.ingredient)} (${esc(md.dosageForm)})</b></div>
            <div><span>Liều lượng &amp; Cách dùng</span><b>${esc(md.dosageText)}</b></div>
            <div><span>Lưu ý khi theo dõi</span><small>${esc(md.caution)}</small></div>
          </div>
          ${
            m
              ? `<div class="meter-row" style="margin-top:8px"><small>Ước tính còn <b>~${m.estimatedLeft}/${m.dispensed} viên</b> · Hẹn tái khám sau <b>${pFull.days} ngày</b>${m.lowBeforeVisit ? ' · <strong class="danger">Sắp vơi trước ngày hẹn!</strong>' : ''}</small><div class="meter"><i style="width:${medPct}%;background:${m.lowBeforeVisit ? '#d97706' : '#059669'}"></i></div></div>`
              : ''
          }
        </div>`
    }
    lastCallHistory = prof?.callHistory || []
    selectedDiaryCallId = null
    renderCallDiaryPanel()
    const assessSlot = $('#live-ai-assessment')
    if (assessSlot && prof?.aiAssessment) {
      const ai = prof.aiAssessment
      shownAssessment = { caseId, sign: ai.suspectedSign }
      const review = tl?.events?.find((e) => e.caseId === caseId && e.action === 'ai_review')
      // Cuộc gọi mới có thể làm AI đổi nhận định sau khi bác sĩ đã kiểm định.
      const current = review?.note.includes(ai.suspectedSign)
      const reviewState = current
        ? ['confirmed', '✓ Bác sĩ đã kiểm định']
        : [
            esc(ai.level),
            (review ? 'AI đã đổi nhận định · Cần kiểm định lại' : 'Chờ bác sĩ kiểm định') +
              ' · ' +
              esc(ai.levelLabel),
          ]
      assessSlot.innerHTML = `<div class="duo"><section class="ai-assess-card lvl-${esc(ai.level)}">
        <div class="ai-assess-head">
          <h2>Đánh giá sơ bộ của AI</h2>
          <span class="ai-assess-badge ${reviewState[0]}">${reviewState[1]}</span>
        </div>
        <div class="ai-assess-sign">${esc(ai.suspectedSign)}</div>
        <p class="ai-assess-trend">${esc(ai.trendNote)}</p>
        <ul class="ai-assess-reasons">
          ${ai.reasoning.map((r) => `<li>${esc(r)}</li>`).join('')}
        </ul>
        <div class="ai-assess-check"><b>Gợi ý bác sĩ kiểm tra:</b> ${esc(ai.doctorCheck)}</div>
        ${review ? `<div class="ai-review-note"><b>Kết quả kiểm định · ${when(review.at)}</b><p>${esc(review.note)}</p></div>` : ''}
        <div class="ai-assess-foot">
          <small>${esc(ai.disclaimer)}</small>
          ${
            c.status !== 'closed'
              ? `<div class="actions">${current ? '' : btn('ai-agree', 'Đồng ý với AI', 'BadgeCheck', 'btn ai-confirm-btn', caseId)}${btn('ai-adjust', 'Điều chỉnh', 'NotebookText', 'btn', caseId)}</div>`
              : ''
          }
        </div>
      </section>${riskCard(prof.risk)}</div>`
      $('#live-memory').innerHTML = memorySection(prof.memory, c.person)
    }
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
        <div class="between">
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
      const evs = tl.events
        .filter((e) => e.caseId === caseId && ['support', 'dispatch_115'].includes(e.action))
        .slice(0, 4)
      tlSlot.innerHTML = evs.length
        ? `<div class="inline-timeline">
          <b>${icon('NotebookText', 14)} Ghi chú hỗ trợ &amp; Điều phối gần đây</b>
          ${evs.map((e) => `<div><span>${esc(e.note)}</span><small>${when(e.at)}</small></div>`).join('')}
        </div>`
        : ''
    }
  } catch {
    if (!current?.isConnected) return
    current.textContent = 'Không tải được dữ liệu. Mở hồ sơ để thử lại.'
    drawProgress(c)
  }
}
// Vấn đề được báo lại thì ca lấy lời kể mới nhất, nên giờ đi kèm phải là giờ báo lại.
function toldAt(c) {
  const again = caseEvents
    .get(c.id)
    ?.find((e) => ['repeat', 'raise'].includes(e.action) && e.note.includes(`“${c.quote}”`))
  return again ? 'Báo lại ' + when(again.at) : when(c.created)
}
function deadline() {
  const c = data.cases?.find((c) => c.id === selected)
  if (!$('#due') || !c) return
  const sec = Math.ceil((c.deadline - Date.now()) / 1000)
  $('#due').textContent =
    sec <= 0
      ? 'Quá hạn · ' + time(c.deadline)
      : sec < 600
        ? 'Còn ' + pad(Math.floor(sec / 60)) + ':' + pad(sec % 60) + ' để nhận ca'
        : 'Hạn nhận ' + when(c.deadline)
  $('#due').classList.toggle('danger', sec <= 0)
  ring($('#due-ring'), sec, (c.deadline - c.created) / 1000)
}
// Vòng đếm ngược. Chỉ hiện khi còn dưới 100 giây, lúc đó con số mới có ích để nhìn nhanh.
function ring(el, sec, total) {
  if (!el) return
  el.hidden = sec <= 0 || sec > 99
  el.style.setProperty('--p', Math.min(1, sec / Math.max(1, total)).toFixed(3))
  el.firstElementChild.textContent = sec
}

function modal(title, body, cls = '') {
  stopAudio()
  dialog.className = cls
  dialog.innerHTML = `<div class="panel-title"><h2>${title}</h2>${ib('dismiss', 'X', 'Đóng')}</div><div class="modal-body">${body}<div class="feedback" role="status"></div></div>`
  dialog.scrollTop = 0
  if (!dialog.open) dialog.showModal()
}
async function medicineModal(id) {
  const item = await api('medication-checks/' + id)
  modal('Đối chiếu thuốc TH-' + id, medicineDetail(item, { ...viewHelpers, canReview: !isNurse() }))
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
    ${btn('focus', 'Mở ca trên bảng bác sĩ', 'ArrowRight', 'link wide', id)}`,
  )
}
async function profile(id, offset = 0) {
  if (dialog.open) dialog.close()
  if (page !== 'patient-profile') profileView.returnTo = page === 'cases' ? 'home' : page
  const payload = await api('people/' + id + '?offset=' + offset)
  extraPeople.set(id, payload.person)
  if (profileView.id !== id || page !== 'patient-profile')
    for (const key in tabAt) delete tabAt[key]
  profileView.id = id
  profileView.offset = offset
  page = 'patient-profile'
  subViewData = payload
  document.body.classList.remove('show-menu')
  render()
  window.scrollTo(0, 0)
  saveReport(payload)
}
function profileHead(payload) {
  const p = payload?.person
  if (!p) return ''
  return `<div class="ehr-page ehr-page-head">
    ${btn('go', 'Quay lại', 'ArrowLeft', 'btn', profileView.returnTo || 'people')}
    <div>
      <h1>Hồ sơ ${pid(p.id)}</h1>
      <div class="date">${esc(p.name)} · ${esc(p.sex)} · ${age(p)} (sinh ${p.year}) · ${esc(p.condition || 'Ngoại trú')}${p.icd10 ? ' · ' + esc(p.icd10) : ''}</div>
    </div>
  </div>`
}
function renderPatientProfilePage(payload) {
  if (!payload?.person) return empty('Đang tải hồ sơ bệnh án…')
  const {
    person: p,
    separatedStores,
    wellness,
    vitals,
    readings = [],
    medication,
    medicationDetail,
    callHistory = [],
    history12m,
    missedStreak = 0,
    cases: list,
    total,
  } = payload
  const id = p.id
  const offset = profileView.offset || 0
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
          <div class="between"><h2>Theo dõi huyết áp &amp; CUSUM (S3)</h2>${cusumLabel}</div>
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
  const fact = (label, value, note = '') =>
    `<div><small>${label}</small><b>${value}</b>${note ? `<small>${note}</small>` : ''}</div>`
  const h12 = history12m || {
    periodLabel: '12 tháng gần đây',
    primaryFacility: 'Phòng khám Ngoại trú',
    department: 'Nội tổng hợp',
    totalVisits: 0,
    hospitalizations: 0,
    abnormalCount: 0,
    admissions: [],
    medHistory12m: [],
    abnormalHighlights: [],
    encounters: [],
  }
  const md = medicationDetail
  const medDetailSection = md
    ? `<section class="dossier-section">
        <div class="dossier-head"><h2>Phác đồ thuốc hiện dùng &amp; Lịch sử dùng thuốc 12 tháng</h2><small>Tái khám sau ${p.days} ngày</small></div>
        <div class="med-detail-grid">
          <div class="med-name-row">
            <strong>${esc(md.brandLabel)}</strong>
            <span class="med-class-tag">${esc(md.drugClass)}</span>
          </div>
          <div class="med-meta-list">
            <div><span>Thành phần hoạt chất</span><b>${esc(md.ingredient)} (${esc(md.dosageForm)})</b></div>
            <div><span>Liều lượng &amp; Cách dùng</span><b>${esc(md.dosageText)}</b></div>
            <div><span>Lưu ý lâm sàng</span><small>${esc(md.caution)}</small></div>
          </div>
        </div>
        ${
          medication
            ? `<div class="hint ${medication.lowBeforeVisit ? 'warn-box' : ''}">
                <b>A6 · Ước tính thuốc hiện tại:</b> Cấp ${medication.dispensed} viên cách đây ${medication.elapsed} ngày — ước tính còn <b>~${medication.estimatedLeft} viên</b> cho <b>${p.days} ngày</b> tới lịch tái khám.${medication.lowBeforeVisit ? ' Cần nhắc người bệnh đếm lại thuốc trong cuộc gọi.' : ''}
              </div>`
            : ''
        }
        ${
          h12.medHistory12m?.length
            ? `<div class="med-hist-list">${h12.medHistory12m
                .map(
                  (m) => `<div class="med-hist-row">
                    <span class="mono">${esc(m.period)}</span>
                    <div><b>${esc(m.drug)}</b> · ${esc(m.dosage)}<small>${esc(m.status)}</small></div>
                  </div>`,
                )
                .join('')}</div>`
            : ''
        }
      </section>`
    : ''

  // Hồ sơ mới tạo chưa có tiền sử. Trống không có nghĩa là người bệnh chưa từng nhập viện.
  const admissionsSection = !history12m
    ? `<section class="dossier-section">
    <div class="dossier-head"><h2>Tiền sử khám chữa bệnh 12 tháng</h2></div>
    <p class="hint">Chưa có dữ liệu từ hệ thống bệnh viện cho hồ sơ này. Bác sĩ hỏi trực tiếp người bệnh.</p>
  </section>`
    : `<section class="dossier-section">
    <div class="dossier-head"><h2>Lịch sử nhập viện &amp; Triệu chứng bất thường (${esc(h12.periodLabel)})</h2><small>${h12.hospitalizations} lần nhập viện · ${h12.abnormalCount} đợt bất thường</small></div>
    ${
      h12.admissions?.length
        ? `<div class="admit-list">${h12.admissions
            .map(
              (a) => `<div class="admit-card">
                <div class="between"><b>${esc(a.hospital)} · ${esc(a.department)}</b><span class="diary-pill mood-urgent"><i></i>Nhập viện ${a.days} ngày · ${esc(a.dateRange)}</span></div>
                <p><b>Lý do vào viện:</b> ${esc(a.reason)}</p>
                <small><b>Xử trí &amp; ra viện:</b> ${esc(a.treatment)} · Đơn ra viện: ${esc(a.dischargeMed)}</small>
              </div>`,
            )
            .join('')}</div>`
        : `<div class="admit-none">${icon('CircleCheckBig', 16)}<span>Chưa ghi nhận đợt nhập viện nào trong 12 tháng qua — kiểm soát ngoại trú ổn định.</span></div>`
    }
    ${
      h12.abnormalHighlights?.length
        ? `<div class="abnormal-strip">
            <small class="abnormal-title">Các đợt triệu chứng bất thường đã ghi nhận trong 12 tháng:</small>
            ${h12.abnormalHighlights
              .slice(0, 5)
              .map(
                (ab) => `<div class="abnormal-item">
                  <span class="mono">${esc(ab.date)}</span>
                  <span class="diary-pill ${ab.level === 'urgent' || ab.level === 'admission' ? 'mood-urgent' : 'mood-tired'}"><i></i>${esc(ab.tag)}</span>
                  <span>${esc(ab.detail)}</span>
                </div>`,
              )
              .join('')}
          </div>`
        : ''
    }
  </section>`

  const encountersTable = !history12m
    ? ''
    : `<section class="dossier-section">
    <div class="dossier-head"><h2>Dòng thời gian khám chữa bệnh 12 tháng qua</h2><small>Đầy đủ cơ sở khám, bệnh lý, thuốc &amp; diễn biến</small></div>
    <div class="ehr-table-wrap">
      <table class="ehr-table">
        <thead>
          <tr>
            <th>Thời gian</th>
            <th>Cơ sở khám &amp; Khoa</th>
            <th>Chẩn đoán &amp; Tình trạng</th>
            <th>Thuốc sử dụng</th>
            <th>Triệu chứng bất thường / Ghi chú</th>
          </tr>
        </thead>
        <tbody>
          ${h12.encounters
            .map(
              (ev) => `<tr class="ehr-row-${esc(ev.type)}">
                <td data-label="Thời gian" class="mono">${esc(ev.date)}<small>${esc(ev.typeLabel)}</small></td>
                <td data-label="Cơ sở khám"><b>${esc(ev.hospital)}</b><small>${esc(ev.department)}</small></td>
                <td data-label="Chẩn đoán"><b>${esc(ev.diagnosis)}</b></td>
                <td data-label="Thuốc">${esc(ev.medication)}</td>
                <td data-label="Ghi chú"><span>${esc(ev.abnormal)}</span><small>${esc(ev.note)}</small></td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>
  </section>`

  const recentCallsHtml = callHistory.length
    ? `<section class="dossier-section">
        <div class="dossier-head"><h2>Lịch sử trò chuyện AI gần đây (${callHistory.length} lượt)</h2><small>Bấm vào từng lượt để xem nguyên văn</small></div>
        <div class="dossier-calls">
          ${callHistory
            .map(
              (cl) => `<button class="list" data-do="call" data-id="${cl.id}">
                <span>
                  <b>${esc(cl.dayLabel)} · ${esc(cl.timeLabel)}</b> — <span class="diary-pill mood-${esc(cl.mood)}"><i></i>${esc(cl.moodLabel)}</span>
                  <small>${esc(cl.aiSummary)}</small>
                </span>
                ${icon('ChevronRight')}
              </button>`,
            )
            .join('')}
        </div>
      </section>`
    : ''

  const tabs = profileTabs(payload, esc)
  const story = storyRow(payload, (c) => data.cases.find((x) => x.id === c.id)?.owner, viewHelpers)
  // Ca khẩn nằm trên thanh để không bị giấu theo trang. Không có ca khẩn thì nhường chỗ cho thanh.
  const urgent = list.some((c) => c.priority === 0 && c.status !== 'closed')
  return `<div class="ehr-page">
    <section class="card box dark dossier-hero">
      <div class="hero-top">
        ${avatar(p)}
        <div class="hero-name"><div><b>${esc(p.name)}</b>${payload.risk ? riskTag(payload.risk) : ''}</div>
          <span class="pill ${p.followTier === 'close' ? 'p1' : 'p2'}"><i></i>${p.followTier === 'close' ? 'Nhóm theo dõi sát (2 cuộc/tuần)' : 'Nhóm ổn định (1 cuộc/tuần)'}</span>
          <p>${esc(p.sex)} · ${age(p)} (sinh ${p.year}) · Bệnh mạn tính: <b>${esc(p.condition || 'Tăng huyết áp')}</b>${missedStreak ? ` · <span class="danger"><b>${missedStreak} lượt</b> chưa bắt máy (S1)</span>` : ''}</p></div>
        <div class="actions">
          ${btn('ring', 'Gọi người bệnh', 'PhoneOutgoing', 'btn primary', id)}
          ${btn('start', 'Đóng vai trả lời', 'MessageSquareText', 'btn', id)}
          <a class="btn" href="/patient?person=${id}" target="_blank" rel="noopener">${icon('PhoneCall', 16)} Mở điện thoại bác này ↗</a>
        </div>
      </div>
      <div class="hero-facts">
        ${
          separatedStores?.d2
            ? fact(
                'Kho D1 (Danh tính &amp; Liên hệ)',
                esc(p.phone || 'Chưa có số điện thoại'),
                esc(p.address || 'Chưa có địa chỉ'),
              )
            : ''
        }
        ${fact(
          'Liên hệ khẩn, người thân',
          p.relative && p.relativeName ? esc(p.relativeName) : 'Chưa đồng ý báo người thân',
          p.relative && p.relativeName ? esc(p.relPhone || 'Chưa có liên hệ được phép') : '',
        )}
        ${fact('Cơ sở quản lý chính', esc(h12.primaryFacility), esc(h12.department))}
        ${
          separatedStores?.d2
            ? fact(
                'Kho D2 (Lâm sàng ẩn danh)',
                `<span class="mono">${esc(p.pseudoId)}${p.icd10 ? ' · ICD-10: ' + esc(p.icd10) : ''}</span>`,
                `Phác đồ ${esc(p.protocol || 'THA-v2.1')} · ${p.mode === 'extended' ? 'Thiết bị G2' : 'Cơ bản'} · ${p.followTier === 'close' ? 'Theo dõi sát' : 'Ổn định'}`,
              )
            : ''
        }
        ${fact('Dị ứng', esc(p.allergies || 'Chưa có dữ liệu'))}
        ${fact('Tái khám', `${esc(p.days ?? '—')} ngày theo hồ sơ`, 'Chưa có giờ hẹn xác nhận')}
      </div>
    </section>

    ${urgent ? story : ''}
    ${tabs.nav}
    ${tabs.start(0)}
    ${urgent ? '' : story}
    ${reportCard(payload.report, p, viewHelpers, riskCard(payload.risk)) || riskCard(payload.risk)}
    ${boardCard(payload.board, viewHelpers)}
    <section class="card erase-card" data-doctor><div><b>Xóa dữ liệu theo yêu cầu</b><small>Dùng khi người bệnh rút đồng ý. Xóa họ tên, số điện thoại, lời kể, trí nhớ AI, báo cáo và ghi âm. Không khôi phục được.</small></div>${btn('erase', 'Xóa dữ liệu người bệnh', 'X', 'btn', id)}</section>
    </div>
    ${tabs.start(1)}
    <div class="dossier-kpis">
      ${
        history12m
          ? `<div class="dkpi"><small>Lượt khám (12 tháng)</small><strong>${h12.totalVisits}</strong><span>${esc(h12.primaryFacility)}</span></div>
      <div class="dkpi ${h12.hospitalizations ? 'warn' : 'ok'}"><small>Số lần nhập viện (1 năm)</small><strong>${h12.hospitalizations}</strong><span>${h12.hospitalizations ? 'Cần theo dõi sát tái nhập viện' : 'Chưa nhập viện trong năm'}</span></div>
      <div class="dkpi ${h12.abnormalCount ? 'amber' : 'ok'}"><small>Triệu chứng bất thường</small><strong>${h12.abnormalCount}</strong><span>Đợt ghi nhận 12 tháng qua</span></div>`
          : ''
      }
      <div class="dkpi"><small>Thuốc hiện dùng</small><strong>${esc(p.med)}</strong><span>${medication ? `Còn ~${medication.estimatedLeft}/${medication.dispensed} viên · Hẹn ${p.days} ngày` : `${p.daily} viên/ngày`}</span></div>
    </div>
    ${
      history12m
        ? tabBar(
            'past',
            [
              ['Dòng thời gian khám', String(h12.encounters.length)],
              ['Nhập viện và triệu chứng', String(h12.hospitalizations + h12.abnormalCount)],
            ],
            'Bệnh án 12 tháng',
            'seg',
          )
        : ''
    }
    ${
      history12m
        ? tabPane('past', 0, encountersTable) + tabPane('past', 1, admissionsSection)
        : admissionsSection + empty('Chưa có lịch sử khám')
    }
    </div>
    ${tabs.start(2)}
    ${medDetailSection}
    <section class="suite"><h2>Tuân thủ theo lời kể</h2>${['week', 'month']
      .map((k, i) => {
        const a = payload.report?.current?.adherence?.[k]
        return a
          ? `<p>${i ? 30 : 7} ngày · Đã dùng ${a.took} · Quên ${a.missed} · Không đề cập ${a.silent}</p>`
          : ''
      })
      .join('')}</section>
    </div>
    ${tabs.start(3)}
    ${vitalsBlock}
    ${tabs.charts}
    ${
      payload.visitWeeks?.length
        ? `<section class="card care-review">
      <b>Phiếu tái khám · 28 ngày gần nhất</b>
      <small>Dữ liệu ghi nhận trong CareLoop, chia theo từng 7 ngày. Dấu — là chưa có số đo.</small>
      <div class="suite-scroll"><table><thead><tr><th>Từ ngày</th><th>Cuộc gọi</th><th>Nhỡ</th><th>Huyết áp TB (mmHg)</th><th>Số lần đo</th><th>Ca mở mới</th><th>Khẩn</th></tr></thead>
      <tbody>${payload.visitWeeks.map((w) => `<tr><td>${new Date(w.from).toLocaleDateString('vi-VN')}</td><td>${w.calls}</td><td>${w.missed}</td><td>${w.readings ? w.sys + '/' + w.dia : '—'}</td><td>${w.readings}</td><td>${w.opened}</td><td>${w.urgent}</td></tr>`).join('')}</tbody></table></div>
    </section>`
        : ''
    }
    ${dailySummary(wellness, id, viewHelpers)}
    <div class="device-box">
      <small><b>Chế độ mở rộng (G2):</b> Mô phỏng nhận số đo từ máy đo huyết áp hoặc đồng hồ thông minh tại nhà</small>
      <div class="actions">
        ${btn('device', 'Máy đo: 126/78 (ổn)', 'Activity', 'chip', `${id}-126-78-bp_monitor`)}
        ${btn('device', 'Đồng hồ: 168/102 (cao)', 'HeartPulse', 'chip', `${id}-168-102-smartwatch`)}
      </div>
    </div>
    </div>
    ${tabs.start(4)}<div class="duo even">
      <div class="stack">${recentCallsHtml || `<section class="dossier-section">${empty('Chưa có cuộc gọi')}</section>`}</div>
      <div class="stack">
        <section class="dossier-section">
          <div class="dossier-head"><h2>Lịch sử ca mở trên CareLoop (${total})</h2><small>Bấm để mở nhật ký chi tiết ca</small></div>
          ${list.map((c) => `<button class="list" data-do="timeline" data-id="${c.id}"><span>${esc(c.issue)}<small>${code(c.id)} · ${when(c.created)} · ${states[c.status]}</small></span>${icon('ChevronRight')}</button>`).join('') || empty('Chưa có ca')}
          ${offset ? btn('more', 'Trang trước', 'ChevronLeft', 'link', id + '-' + (offset - 20)) : ''}${offset + 20 < total ? btn('more', 'Xem thêm', 'ChevronRight', 'link', id + '-' + (offset + 20)) : ''}
        </section>
      </div>
    </div>
    ${memorySection(payload.memory, id)}</div>
    ${tabs.start(5)}${tabs.journal}</div>
  </div>`
}
// Chỉ hỏi những mục mà cuộc gọi, phân loại nguy cơ và ước tính thuốc cần dùng.
// Danh sách phác đồ ở máy chủ chỉ bác sĩ đọc được, nên cổng điều dưỡng giữ sẵn tên.
const PROTOCOLS = [
  ['THA-v2.1', 'Tăng huyết áp ngoại trú'],
  ['STM-v1.4', 'Suy tim mạn sau xuất viện'],
  ['DTD-v1.8', 'Đái tháo đường típ 2'],
  ['COPD-v1.2', 'Bệnh phổi tắc nghẽn mạn tính (COPD)'],
].map(([code, disease]) => ({ code, disease }))
// Bản đầy trang dùng lại đúng các ô của bản hộp thoại, chỉ chia thành hai thẻ.
function personForm(protocols, full = false) {
  const meds = [...new Set([...data.people, ...extraPeople.values()].map((p) => p.med))]
  if (full) {
    const box = document.createElement('div')
    box.innerHTML = personForm(protocols)
    const form = box.firstElementChild
    const fields = [...form.children]
    const part = (title, note, list) => {
      const section = document.createElement('section')
      section.className = 'card box'
      section.innerHTML = `<div><h2>${title}</h2><small>${note}</small></div><div class="person-form"></div>`
      section.lastElementChild.append(...list)
      return section
    }
    const asks = fields.filter((el) => el.querySelector('[name=relativeName], [name=consentAudio]'))
    const [hint] = fields
    const save = fields.at(-1)
    const info = fields.filter((el) => ![hint, save, ...asks].includes(el))
    form.className = 'person-page'
    const ask = part('Hai điều hỏi bác', 'Đọc nguyên câu cho bác nghe rồi ghi câu trả lời.', [])
    ask.lastElementChild.innerHTML = `<ol><li><q>Phòng khám lưu đoạn ghi âm bác kể về sức khỏe khi có ca. Bác đồng ý không ạ?</q></li><li><q>Khi khẩn cấp, phòng khám nhắn tin cho người thân nào ạ?</q></li></ol>`
    const [first, second] = ask.querySelectorAll('li')
    first.append(asks.find((el) => el.querySelector('[name=consentAudio]')))
    second.append(asks.find((el) => el.querySelector('[name=relativeName]')))
    save.classList.add('card')
    save.prepend(hint)
    form.replaceChildren(part('Thông tin người bệnh', 'Đọc tên và thuốc cho bác nghe để chắc là đúng người.', info), ask, save) // prettier-ignore
    return box.innerHTML
  }
  return `<form id="person-form" class="person-form">
    <p class="hint wide">Bản thử nghiệm chỉ dùng thông tin giả lập. Không nhập dữ liệu của người bệnh thật.</p>
    <label class="wide">Họ và tên<input name="name" required minlength="2" maxlength="80" autocomplete="off"></label>
    <label>Năm sinh<input name="year" type="number" required min="1900" max="${new Date().getFullYear()}" inputmode="numeric"></label>
    <label>Giới tính<select name="sex" required><option value="">Chọn</option><option>Nữ</option><option>Nam</option></select></label>
    <label>Phác đồ theo dõi<select name="protocol" required>${protocols.map((p) => `<option value="${esc(p.code)}" ${p.code === 'THA-v2.1' ? 'selected' : ''}>${esc(p.disease)}</option>`).join('')}</select></label>
    <label>Bệnh nền ghi trong hồ sơ<input name="condition" maxlength="120" placeholder="Theo phác đồ nếu để trống"></label>
    <label>Thuốc đang dùng<input name="med" required maxlength="120" list="med-names"><datalist id="med-names">${meds.map((m) => `<option value="${esc(m)}">`).join('')}</datalist></label>
    <label>Số viên mỗi ngày<input name="daily" type="number" required min="1" max="20" value="1"></label>
    <label>Số viên vừa cấp<input name="dispensed" type="number" required min="1" max="1000" value="30"></label>
    <label>Số ngày tới lịch khám<input name="days" type="number" required min="0" max="365" value="28"></label>
    <label>Tần suất gọi<select name="followTier"><option value="stable">1 cuộc mỗi tuần</option><option value="close">2 cuộc mỗi tuần, theo dõi sát</option></select></label>
    <label>Người thân đồng ý nhận tin<input name="relativeName" maxlength="80" placeholder="Để trống nếu chưa có"></label>
    <label class="check wide"><input type="checkbox" name="consentAudio"> Người bệnh đồng ý lưu đoạn ghi âm liên quan tới ca</label>
    <div class="actions"><button type="submit" class="btn primary">Tạo hồ sơ</button></div>
  </form>`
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
async function simulate() {
  const { people } = await api('state?page=phone')
  modal(
    'Mô phỏng cuộc gọi',
    `
    <p class="sub">Chọn hồ sơ mẫu để thử cuộc gọi. Bạn có thể gõ hoặc chọn câu trả lời có sẵn.</p>
    <label>Người bệnh mẫu<select id="person">${people
      .map((p) => `<option value="${p.id}">${esc(p.name)} · ${p.year}</option>`)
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
      return (
        call.turns.at(-1)?.suggestions ?? [
          'Từ hôm qua, hôm nay bác thấy mệt hơn.',
          'Bác không nhớ rõ.',
        ]
      )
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
    case 'callback': {
      // Hỏi lại cho rõ thì câu hỏi gốc nằm ở asked.
      const last = call.turns.at(-1)
      return /thuốc/.test(last.asked || last.text)
        ? ['Đã nhận được thuốc rồi.', 'Tôi chưa có thuốc.']
        : ['Đã được hỗ trợ rồi.', 'Chưa được hỗ trợ.']
    }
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
    ? (active ? 'Đang gọi tới ' : 'Cuộc gọi lại · ') + esc(p.name) + ' (#' + c.id + ')'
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
  const outboundMonitor = active
    ? `<a class="phone-preview btn wide" href="/patient?person=${c.person}" target="_blank" rel="noopener">${icon('PhoneCall', 17)} Mở điện thoại của bác ${esc(p.name)} ${icon('SquareArrowOutUpRight', 15)}</a>`
    : ''
  modal(
    title,
    `${who}
    <div class="brandname-banner">${icon('PhoneCall', 15)} <span><b>${esc(data.voiceBrandname || 'BV_NGOAITRU')}</b> · VNPT Voice Brandname · Hiện tên phòng khám trên máy người bệnh</span></div>
    ${outboundMonitor}
    ${active && c.phase !== 'verify' ? preCallBanner(p, c) : ''}
    <div class="chat" aria-live="polite">${c.turns
      .map(
        (t, idx) =>
          `<div class="${t.by} ${highlightTurn === idx + 1 ? 'turn-focus' : ''}" data-turn="${idx + 1}"><small>#${idx + 1} · ${t.by === 'bot' ? 'Trợ lý CareLoop' + (t.protocol ? ' · A1 ' + esc(t.protocol.code) + ' v' + esc(t.protocol.version) : '') : esc(p.name)}${t.decision?.source === 'vnpt_smartbot' ? ' · SmartBot · ' + esc(t.decision.intent) : t.decision?.source === 'local_model' ? ' · Máy chủ đoán · ' + esc(t.decision.intent) : t.decision?.source === 'smartbot_snapshot' ? ' · Mẫu cục bộ · ' + esc(t.decision.intent) : t.decision?.source === 'speech_check' ? ' · Nghe chưa rõ, hỏi lại' : t.decision?.source === 'vnpt_genai' ? ' · VNPT GenAI' : t.decision?.source === 'fallback' ? ' · Xử lý cục bộ' : ''}${t.signal ? ' · A3 · ' + esc(t.signal) : ''}</small><span>${esc(t.text)}</span>${t.clean ? `<small>Chuẩn hóa: ${esc(t.clean)}</small>` : ''}${frameLine(t.frame) ? `<small>Máy hiểu: ${esc(frameLine(t.frame))}</small>` : ''}${whyBlock(c.turns[idx - 1], t, esc)}</div>`,
      )
      .join('')}</div>
    ${
      active
        ? `<div class="${isCallback ? 'sim-helper-box' : ''}">
    <small class="sim-helper-title">Trả lời mẫu nếu đang thử trên một màn hình</small>
    <div class="choices">${choices(p)
      .map((s, i) => btn('choice', esc(s), '', 'chip', i))
      .join('')}</div>
    <form id="reply"><input autocomplete="off" maxlength="500" id="text" required placeholder="Nhập lời Bác ${esc(p.name)} trả lời…" aria-label="Lời người nghe">
    ${c.phase === 'verify' ? '' : ib('mic', 'Mic', 'Dùng micro cho dữ liệu giả lập')}<button aria-label="Gửi" class="btn primary">${icon('Send')}</button></form>
    <div id="mic-note" role="status"></div>
    ${c.phase !== 'verify' && !isCallback ? '<label class="toggle"><input id="retain" type="checkbox"> Đồng ý lưu bản ghi lượt này nếu mở ca</label>' : ''}
    <div class="between bottom">
      ${btn('emergency', 'Phím 5 · Báo khẩn', 'Siren', 'btn urgent')}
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
  if (active) {
    callPollTimer = setInterval(async () => {
      if (!dialog.open || !call || call.id !== c.id || busy || !$('.conversation')) return
      try {
        const latest = await api('calls/' + c.id)
        if (
          dialog.open &&
          !busy &&
          call?.id === c.id &&
          latest?.call &&
          (latest.call.turns.length !== call.turns.length || latest.call.phase !== call.phase)
        ) {
          if (phases[latest.call.phase]) await refresh()
          if (dialog.open && call?.id === c.id) conversation(latest.call, false)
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
  const r = await fetch('/api/audio/' + encodeURIComponent(clipId), { headers: clientHeaders })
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
  if (!call || call.phase === 'verify') return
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
        if (recognition !== r) return
        recording = clip
        recognition = null
        $('#text').value = text
        status(
          text
            ? 'Kiểm tra bản nhận dạng của VNPT trước khi gửi.'
            : 'Đã thu âm cục bộ. Gõ lại lời nói rồi gửi trong 90 giây.',
        )
      },
      (e) => {
        if (recognition !== r) return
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
function editingSchedule() {
  const input = $('#schedule-query')
  return (
    page === 'schedule' &&
    input &&
    (document.activeElement === input || input.value !== scheduleQuery)
  )
}
const watchAgents = liveAgents({
  paint: drawAgents,
  reload: () => refresh(true),
  sync: showSync,
})
function showSync(sync) {
  if (subViewData?.agents) subViewData.sync = sync
  drawAgents()
}
let replayTimer = 0
function drawAgents() {
  if (page === 'agents' && subViewData?.agents) paintAgents($('main'), subViewData, viewHelpers)
  clearTimeout(replayTimer)
  if (page === 'agents' && agentsView.replay?.on)
    replayTimer = setTimeout(() => {
      if (!stepReplay(subViewData.runs)) agentsView.replay = null
      drawAgents()
    }, REPLAY_BEAT)
}
async function refresh(partial = false, leaveCase = false) {
  if (
    partial &&
    ($('[data-work][open]') || document.activeElement?.matches('[data-find],[data-rx-find]'))
  )
    return
  if (partial && editingSchedule()) return
  if (
    partial &&
    ($('#smartreader-form')?.matches('[data-edited="yes"],[data-pending="yes"]') ||
      $('.connection-panel details[open], .vnpt-lab-block[open]') ||
      $('#roster-form')?.contains(document.activeElement))
  )
    return
  if (partial && document.activeElement?.matches('#handover-form textarea')) return
  const ticket = ++seq
  const everyone = page === 'meds' || (page === 'people' && Boolean(need))
  const statePage = ['home', 'cases', 'people', 'history'].includes(page)
    ? page
    : page === 'meds'
      ? 'people'
      : 'home'
  const loadState = (index) =>
    api(
      'state?' +
        new URLSearchParams({
          page: statePage,
          ...(page === 'home' && session.role === 'doctor' ? { dashboard: hospital.unit } : {}),
          filter,
          level,
          q: query,
          index,
          period,
          risk: riskFilter,
        }),
    )
  const jobs = [
    everyone
      ? loadState(1).then((state) => allPeople(state, loadState, !partial))
      : loadState(index),
  ]
  if (page === 'handover') jobs.push(handoverData(!partial))
  if (page === 'recall') jobs.push(missedPeople())
  if (SUBPAGES.includes(page)) {
    jobs.push(
      api(
        page === 'schedule'
          ? 'schedule?' +
              new URLSearchParams({
                index: schedulePage,
                mode: scheduleMode,
                bucket: scheduleBucket,
                personId: schedulePersonId || '',
                q: scheduleQuery,
              })
          : page === 'quality' && qualityView.run
            ? 'quality?run=' + encodeURIComponent(qualityView.run)
            : page === 'agents' && agentsView.session
              ? 'agents?session=' + encodeURIComponent(agentsView.session)
              : { rx: 'vnpt', roster: 'governance', medsafe: 'medication-checks' }[page] || page,
      ),
    )
  } else if (page === 'patient-profile' && profileView.id) {
    jobs.push(api('people/' + profileView.id + '?offset=' + (profileView.offset || 0)))
  }
  const [result, sub] = await Promise.all(jobs)
  if (ticket !== seq) return
  if (partial && editingSchedule()) return
  data = result
  if (page === 'schedule' && sub) {
    schedulePage = sub.current
    scheduleBucket = sub.bucket || ''
    schedulePersonId = sub.pickedId
  }
  if (sub) subViewData = page === 'benchmark' ? { ...sub, report: lastReport } : sub
  index = data.current
  // Đang điền hồ sơ mới thì chỉ cập nhật khung, không vẽ lại biểu mẫu.
  if (partial && page === 'add-person') return chrome()
  if (!partial || [...SUBPAGES, ...NURSE_PAGES, 'patient-profile'].includes(page)) {
    const listTop = page === 'schedule' && partial ? $('.queue .table-wrap')?.scrollTop : 0
    // Lưu xong một việc trong ca thì vẫn ở lại ca đó, không quay về danh sách.
    const openCase = !leaveCase && $('.panels')?.classList.contains('view-case') && selected
    partial ? keepFocus(render) : render()
    if (openCase && openCase === selected) $('.panels')?.classList.add('view-case')
    if (listTop && $('.queue .table-wrap')) $('.queue .table-wrap').scrollTop = listTop
    if (page === 'patient-profile') saveReport(sub)
    return
  }
  chrome()
  keepFocus(() => {
    if (page === 'home' && $('#home-metrics')) $('#home-metrics').outerHTML = metrics()
    if (page === 'home' && $('#home-tabs'))
      paint($('#home-tabs'), tabBar('home', homeTabs(), 'Các phần của Tổng quan'))
  })
  rows()
}
function filterRows() {
  stopAudio()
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
     r.genAi
       ? 'VNPT GenAI'
       : r.smartBot
         ? 'Cục bộ + SmartBot khi chưa rõ'
         : r.chatModel
           ? 'Đã bật LLM + đối chiếu nền'
           : 'TF-IDF cục bộ + đối chiếu nền',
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
 ${load('Đọc dữ liệu', r.storage.read)}${load('Ghi dữ liệu', r.storage.write)}${load('AI', r.ai)}${load('SmartVoice STT', r.voice.recognition)}${load('SmartVoice TTS', r.voice.speech)}${load('Tải âm thanh và ảnh', r.uploads)}${load('Tác vụ VNPT thủ công', r.vnptWork)}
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
    case 'boost-staff': {
      const ops = data.operations || {}
      modal(
        'Gọi thêm bác sĩ cho ca trực',
        `<form id="boost-staff-form" class="gov-form">
          <div class="dispatch-alert">
            <b>${icon('Users', 18)} Tăng cường bác sĩ</b>
            <p>Hiện có <b>${ops.currentDemand ?? 0} ca</b> cần xử lý (ngưỡng hiện tại: <b>${ops.shiftCapacity ?? 5} ca</b> · ${ops.totalStaffOnDuty ?? 1} bác sĩ trực). Hệ thống ghi thông báo mô phỏng tới bác sĩ dự phòng và bác sĩ trực chính, rồi nâng ngưỡng tiếp nhận.</p>
          </div>
          <label>Số bác sĩ cần thêm
            <select name="addCount">
              <option value="1" selected>+1 bác sĩ (nâng công suất thêm 4 ca)</option>
              <option value="2">+2 bác sĩ (nâng công suất thêm 8 ca)</option>
            </select>
          </label>
          <label>Lý do gửi kèm
            <textarea name="reason" rows="3" maxlength="240">Lượng bệnh nhân liên hệ tăng cao (${ops.currentDemand ?? 0} ca mở, ${ops.overdueCases ?? 0} ca quá hạn SLA), đề nghị bác sĩ dự phòng vào hỗ trợ.</textarea>
          </label>
          <div class="actions">
            <button type="submit" class="btn urgent wide">${icon('Users', 17)} Gửi yêu cầu</button>
          </div>
        </form>`,
      )
      break
    }
    case 'confirm-boost-staff': {
      const form = $('#boost-staff-form')
      const addCount = Number(form?.addCount?.value || 1)
      const reason = form?.reason?.value?.trim() || ''
      const out = await api('operations/boost-staff', { addCount, reason })
      dialog.close()
      await refresh()
      toast(
        `Đã báo thêm ${addCount} bác sĩ tới ${out.notified} · Công suất nâng lên ${out.capacity} ca`,
      )
      break
    }
    case 'reset-staff': {
      await api('operations/boost-staff', {
        addCount: 0,
        reason: 'Đưa ca trực về định biên chuẩn.',
      })
      await refresh()
      toast('Đã đưa ca trực về định biên chuẩn (1 bác sĩ · ngưỡng 5 ca).')
      break
    }
    case 'pickday':
      selectedDiaryCallId = selectedDiaryCallId === n ? null : n
      renderCallDiaryPanel()
      break
    case 'ai-agree':
      if (shownAssessment?.caseId !== n) break
      await api('cases/' + n + '/ai-review', { verdict: 'agree', sign: shownAssessment.sign })
      await refresh()
      toast('Đã lưu kết quả kiểm định ' + code(n))
      break
    case 'ai-adjust':
      if (shownAssessment?.caseId !== n) break
      modal(
        'Điều chỉnh nhận định của AI · ' + code(n),
        `<form id="ai-review-form" data-id="${n}"><p class="hint">AI ghi: <b>${esc(shownAssessment.sign)}</b></p>
        <label>Nhận định của bác sĩ
        <textarea required minlength="8" maxlength="500" placeholder="Ví dụ: Nghĩ nhiều tới phù do thuốc, chưa thấy dấu hiệu suy tim."></textarea></label>
        <p class="hint">Hồ sơ giữ cả hai nhận định. Mức ưu tiên của ca không đổi.</p>
        <button class="btn primary wide">Lưu kết quả kiểm định</button></form>`,
      )
      break
    case 'save-ai-review':
      await api('cases/' + n + '/ai-review', {
        verdict: 'adjust',
        sign: shownAssessment.sign,
        note: $('#ai-review-form textarea').value,
      })
      dialog.close()
      await refresh()
      toast('Đã lưu kết quả kiểm định ' + code(n))
      break
    case 'report-evidence': {
      const view = evidenceView(id, viewHelpers)
      if (view) modal(esc(view.title), view.body)
      break
    }
    case 'report-edit':
      modal(id === 'summary' ? 'Sửa đoạn tổng hợp' : 'Sửa nhận định', reportForm(id, viewHelpers))
      break
    case 'report-confirm':
    case 'report-restore':
    case 'report-save':
    case 'report-drop': {
      const form = $('#report-form')
      const now = shownReport()
      const kind = { save: 'edit' }[action.slice(7)] || action.slice(7)
      const own = ['edit', 'drop'].includes(kind)
      await api('people/' + now.person + '/report/review', {
        id: now.version.id,
        revision: now.data.revision || 0,
        action: kind,
        item: own ? form.dataset.item : id,
        ...(own ? { text: form.elements.text.value, note: form.elements.note.value } : {}),
      })
      dialog.close()
      await refresh()
      toast(
        {
          confirm: 'Đã xác nhận báo cáo',
          restore: 'Đã khôi phục bản của AI',
          drop: 'Đã bỏ nhận định, chữ cũ còn trong lịch sử',
          edit: 'Đã lưu bản sửa, chữ cũ còn trong lịch sử',
        }[kind],
      )
      break
    }
    case 'report-history':
      modal('Lịch sử báo cáo', historyView(viewHelpers))
      break
    case 'report-version':
      modal(
        'Báo cáo #' + n,
        versionView(await api(`people/${shownReport().person}/reports/${n}`), viewHelpers),
        'wide-dialog',
      )
      break
    case 'briefing-all':
      modal(
        'Bệnh nhân cần ưu tiên hôm nay',
        briefingList((await api('briefing')).today, viewHelpers),
        'wide-dialog',
      )
      break
    case 'briefing-history':
      modal(
        'Báo cáo đầu ngày đã lưu',
        briefingHistory((await api('briefing')).days, viewHelpers),
        'wide-dialog',
      )
      break
    case 'memory-add':
      modal('Thêm điều AI cần nhớ', memoryForm('add', n, null, viewHelpers))
      break
    case 'memory-address':
      modal('Cách xưng hô', memoryForm('address', n, shownMemory.address, viewHelpers))
      break
    case 'memory-edit': {
      const row = shownMemory.items.find((x) => x.id === n)
      if (row)
        modal('Sửa điều AI ghi nhớ', memoryForm('edit', shownMemory.person, row, viewHelpers))
      break
    }
    case 'memory-save':
    case 'memory-remove': {
      const form = $('#memory-form')
      const field = (name) => form.elements[name]?.value
      await api('people/' + form.dataset.id + '/memory', {
        action: action === 'memory-remove' ? 'remove' : form.dataset.action,
        id: Number(form.dataset.memory) || undefined,
        updated: Number(form.dataset.updated) || undefined,
        kind: field('kind'),
        text: field('text'),
        status: field('status'),
      })
      dialog.close()
      await refresh()
      toast(
        action === 'memory-remove'
          ? 'Đã bỏ khỏi trí nhớ của AI'
          : 'Đã lưu. AI sẽ dùng từ cuộc gọi sau',
      )
      break
    }
    case 'memory-source': {
      const [callId, turnNo] = id.split('-').map(Number)
      const ctx = await api('calls/' + callId)
      extraPeople.set(ctx.person.id, ctx.person)
      conversation(ctx.call, false, turnNo)
      break
    }
    case 'dispatch115': {
      const c = data.cases.find((x) => x.id === n)
      if (!c) break
      const prof = await api('people/' + c.person)
      const p = prof.person
      const age = p.year ? new Date().getFullYear() - p.year : ''
      modal(
        'Điều phối xe cấp cứu 115 · ' + code(n),
        `<form id="dispatch115-form" data-id="${n}" class="gov-form">
          <div class="dispatch-alert">
            <b>${icon('Siren', 18)} Xác nhận điều phối cấp cứu ngoại viện 115</b>
            <p>Hệ thống sẽ ghi nhận lệnh điều phối vào Nhật ký ca, Outbox S6 và thông báo đội trực. <i>(Bản demo không gọi tổng đài cấp cứu 115 thật.)</i></p>
          </div>
          <div class="clinical-snapshot" style="margin:10px 0">
            <div><span>Người bệnh</span><b>${esc(p.name)} · ${esc(p.sex || '')}${age ? ` (${age} tuổi)` : ''}</b></div>
            <div><span>Tình trạng báo khẩn</span><b class="danger">${esc(c.issue)}</b></div>
            <div><span>Địa chỉ đón xe (D1)</span><b>${esc(p.address || 'Theo hồ sơ')}</b></div>
            <div><span>SĐT &amp; Người thân</span><b>${esc(p.phone || '—')}${p.relative && p.relativeName ? ` · ${esc(p.relativeName)} (${esc(p.relPhone || '')})` : ''}</b></div>
          </div>
          <label>Chỉ đạo / thông tin bàn giao cho kíp cấp cứu 115
            <textarea name="note" rows="3" maxlength="240" placeholder="Ví dụ: Bệnh nhân 72 tuổi đau ngực kèm khó thở, tăng huyết áp độ 2, mang sẵn monitor & oxy…">${esc(c.issue + ' · Bệnh nền: ' + (p.condition || '') + ' · Thuốc: ' + (p.med || ''))}</textarea>
          </label>
          ${
            p.relative && p.relativeName
              ? `<label class="toggle"><input type="checkbox" name="notifyRelative" checked> Báo đồng thời cho người thân (${esc(p.relativeName)}) theo cờ đồng ý S6</label>`
              : '<p class="hint">Người bệnh chưa đăng ký đồng ý báo người thân — chỉ điều phối đội cấp cứu 115 và bác sĩ trực.</p>'
          }
          <div class="actions" style="margin-top:10px">
            <button type="submit" class="btn urgent wide">${icon('Siren', 17)} Xác nhận điều phối xe 115 (mô phỏng)</button>
            ${btn('callback', 'Gọi trực tiếp bệnh nhân', 'PhoneCall', 'btn wide', n)}
          </div>
        </form>`,
      )
      break
    }
    case 'confirm-dispatch115': {
      const form = $('#dispatch115-form')
      const note = form?.note?.value?.trim() || ''
      const notifyRelative = Boolean(form?.notifyRelative?.checked)
      const out = await api('cases/' + n + '/dispatch-115', { note, notifyRelative })
      dialog.close()
      await refresh()
      toast(
        `Đã ghi nhận điều phối xe cấp cứu 115 (${out.dispatchCode} · mô phỏng) tới ${out.address}` +
          (out.relativeNotified ? ' và báo người thân.' : '.'),
      )
      break
    }
    case 'sched-find':
    case 'sched-clear':
    case 'sched-mode':
    case 'sched-bucket':
    case 'schedulePage':
    case 'sched-pick': {
      const previousTop = $('.queue .table-wrap')?.scrollTop || 0
      if (action === 'sched-find' || action === 'sched-clear') {
        scheduleQuery = action === 'sched-clear' ? '' : $('#schedule-query').value.trim()
        scheduleBucket = ''
      }
      if (action === 'sched-mode') scheduleMode = id
      if (action === 'sched-bucket') scheduleBucket = id
      if (action !== 'sched-pick') schedulePage = action === 'schedulePage' ? n : 1
      schedulePersonId = action === 'sched-pick' ? n : null
      await refresh()
      if (action === 'sched-pick' && $('.queue .table-wrap'))
        $('.queue .table-wrap').scrollTop = previousTop
      if (action === 'sched-pick' && innerWidth <= 980)
        $('.schedule-details')?.scrollIntoView({ block: 'start' })
      break
    }
    case 'logout':
      await api('logout', {})
      location.href = '/'
      break
    case 'menu':
      document.body.classList.toggle(innerWidth <= 1040 ? 'show-menu' : 'collapsed')
      break
    case 'go':
      await go(id)
      break
    case 'allTime':
      await go(page, filter)
      break
    case 'metric':
      {
        const [target, tab] = id.split('-')
        await go(target, tab, undefined, tab === 'closed' || target === 'history' ? '24h' : 'all')
      }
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
    case 'summaryDraft': {
      if (
        !confirm(
          'Gửi lời thoại sau xác minh của ca ' +
            code(n) +
            ' đến VNPT SmartVoice để tạo bản nháp? CareLoop lọc thông tin nhận dạng nhưng có thể bỏ sót. Chỉ dùng dữ liệu giả lập.',
        )
      )
        break
      const out = await api('vnpt/smartvoice/summary', { caseId: n, confirmed: true })
      modal(
        'Bản nháp VNPT · ' + code(out.caseId),
        '<p class="hint">Kiểm tra lại với lời thoại gốc. Bản nháp không thay đổi hồ sơ hay phiếu đã đối chiếu.</p><p style="white-space:pre-wrap;overflow-wrap:anywhere">' +
          esc(out.summary) +
          '</p>',
      )
      break
    }
    case 'field-open': {
      fieldView.open = id
      render()
      $(
        id ? '[aria-label="Phiên đang mở"]' : '[aria-label="Mở phiên trải nghiệm"]',
      )?.scrollIntoView({
        block: 'start',
      })
      break
    }
    case 'field-create':
    case 'field-rate': {
      const form = $(action === 'field-rate' ? '#field-rate' : '#field-form')
      const body = Object.fromEntries(new FormData(form))
      const trial = await api(
        action === 'field-rate' ? 'field/' + fieldView.open + '/rate' : 'field',
        body,
      )
      fieldView.open = action === 'field-rate' ? '' : trial.id
      await refresh()
      toast(
        action === 'field-rate'
          ? 'Đã lưu điểm của ' + trial.code + '.'
          : 'Đã mở phiên ' + trial.code + '.',
      )
      break
    }
    case 'field-start':
      await api('field/' + fieldView.open + '/start', { task: id })
      await refresh()
      toast(id === 'auto' ? 'Đang gọi tới điện thoại.' : 'Đã bắt đầu. Làm xong thì ghi kết quả.')
      break
    case 'field-finish': {
      const [task, result] = id.split(':')
      await api('field/' + fieldView.open + '/finish', { task, result })
      await refresh()
      break
    }
    case 'field-withdraw': {
      const code = subViewData.trials.find((t) => t.id === id)?.code
      if (
        !confirm(
          `Xóa phiên ${code} và mọi câu đã chấm của mã này? Không thể hoàn tác. Bản thu trong thư mục của bạn phải xóa riêng.`,
        )
      )
        break
      await api('field/' + id + '/withdraw', {})
      if (fieldView.open === id) fieldView.open = ''
      await refresh()
      toast('Đã xóa dữ liệu của ' + code + '.')
      break
    }
    case 'agent-run': {
      chooseRun(subViewData.runs, id)
      drawAgents()
      $(`[data-do="agent-run"][data-id="${id}"]`)?.focus()
      break
    }
    case 'agent-step': {
      moveRun(subViewData, Number(id))
      drawAgents()
      break
    }
    case 'agent-sync': {
      const sync = await api('agents/sync', {})
      showSync(sync)
      toast(
        sync.failures ? 'Chưa lưu được, dữ liệu vẫn được giữ lại.' : 'Đã lưu các lượt đang chờ.',
      )
      break
    }
    case 'agent-play': {
      const { replay } = agentsView
      agentsView.live = null
      agentsView.replay = replay
        ? { ...replay, on: !replay.on }
        : { run: subViewData.runs[0].id, frame: 0, on: true }
      drawAgents()
      break
    }
    case 'model-more': {
      modelsView.limit += 25
      render()
      break
    }
    case 'model-label': {
      const label = $(`[data-check="${id}"] select`).value
      if (!label) throw Error('Chọn nhãn đúng trước khi xác nhận.')
      await api('models/' + id + '/label', { label })
      delete modelsView.draft[id]
      await refresh()
      toast('Đã lưu nhãn. Câu này sẽ nằm trong tệp huấn luyện.')
      break
    }
    case 'model-remove': {
      if (!confirm('Xóa câu này khỏi dữ liệu đối chiếu? Không thể hoàn tác.')) break
      await api('models/' + id + '/remove', {})
      await refresh()
      toast('Đã xóa câu.')
      break
    }
    case 'model-export': {
      const out = await api('models/export', {})
      const link = document.createElement('a')
      link.href = URL.createObjectURL(
        new Blob([JSON.stringify(out.rows, null, 1)], { type: 'application/json' }),
      )
      link.download = 'confirmed.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      toast('Đã xuất ' + out.rows.length + ' câu đã xác nhận.')
      break
    }
    case 'quality-more': {
      qualityView.limit += 25
      render()
      break
    }
    case 'quality-remove': {
      if (!confirm('Xóa lần chấm này? Bản thu trên máy của bạn không bị ảnh hưởng.')) break
      await api('quality/' + id + '/remove', {})
      qualityView.run = ''
      await refresh()
      toast('Đã xóa lần chấm.')
      break
    }
    case 'service-test': {
      const rows = [...document.querySelectorAll('.service-row')].filter(
        (row) => id === 'all' || row.dataset.service === id,
      )
      for (const row of rows) row.querySelector('.state').innerHTML = '<i></i>Đang kiểm tra…'
      const { services } = await api('services/' + id + '/test', {})
      await refresh()
      const failed = services.filter((x) => x.state !== 'ok')
      toast(
        id !== 'all'
          ? services[0].name + ': ' + services[0].label
          : failed.length
            ? 'Cần xem lại: ' + failed.map((x) => x.name).join(', ')
            : 'Tất cả dịch vụ đều trả lời.',
      )
      break
    }
    case 'need':
      need = need === id ? '' : id
      index = 1
      await refresh()
      break
    case 'meds-open':
      await profile(n)
      $('.suite-tabs [data-pt="2"]')?.click()
      break
    case 'handover-send': {
      // Mỗi ca đang xử lý nhận một dòng nhật ký. Gửi lại chỉ gửi những ca chưa lưu được.
      const text = handover.note.trim()
      if (!text) return toast('Nhập lời nhắn cho ca sau.')
      const cases = subViewData.cases.filter((c) => c.status === 'taken')
      const left = []
      for (const c of cases) {
        if (handover.saved.has(c.id)) continue
        const told = handover.told.has('ca-' + c.id) ? 'đã nói rõ' : 'chưa nói rõ'
        try {
          await api('cases/' + c.id + '/note', {
            note: `Bàn giao ca ${time(Date.now())}, ${told}: ${text}`,
          })
          handover.saved.add(c.id)
        } catch (e) {
          left.push(code(c.id) + ' (' + e.message + ')')
        }
      }
      if (left.length) {
        await refresh()
        return toast('Chưa lưu được cho ' + left.join(', ') + '. Bấm Gửi bàn giao để thử lại.')
      }
      handover.sent = { at: Date.now(), n: handover.saved.size }
      handover.note = ''
      handover.saved.clear()
      await refresh()
      toast('Đã gửi bàn giao ca')
      break
    }
    case 'handover-again':
      handover.sent = null
      render()
      $('#handover-form textarea').focus()
      break
    case 'new-person': {
      if (isNurse()) return go('add-person')
      const { protocols } = await api('governance')
      modal('Thêm người bệnh', personForm(protocols), 'person-dialog')
      break
    }
    case 'save-person': {
      const form = $('#person-form')
      const fields = Object.fromEntries(new FormData(form))
      const { id: created } = await api('people', {
        ...fields,
        consentAudio: form.consentAudio.checked,
      })
      dialog.close()
      page = 'people'
      profileView.returnTo = 'people'
      await profile(created)
      toast('Đã tạo hồ sơ. Bấm “Gọi người bệnh” để bắt đầu.')
      break
    }
    case 'ring': {
      await api('calls', { person: n, ring: true })
      await refresh()
      toast('Điện thoại của người bệnh đang đổ chuông.')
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
        headers: { 'Content-Type': 'application/json', ...clientHeaders },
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
      const selected = $('#smartbot-probe')?.value
      const expected =
        selected && form.text.value === subViewData?.setup?.smartBot?.probes?.[selected]
          ? selected
          : ''
      const out = await api('vnpt/smartbot/test', {
        botId: form?.botId?.value?.trim() || '',
        text: form?.text?.value?.trim() || '',
      })
      if (box) {
        box.hidden = false
        box.innerHTML = `<b>VNPT SmartBot (${out.ms} ms)</b>
          <div>Câu sau khi che G3: <code>${esc(out.redactedText)}</code></div>
          <div>${expected ? 'Kỳ vọng ' + esc(expected) + ' · ' + (!out.intent ? 'VNPT không trả nhãn' : out.intent === expected ? 'Khớp' : 'Chưa khớp') : ''}</div>
          <div>Ý định: ${esc(out.intent || 'Chưa xác định')}</div>
          <div>Nhánh dự kiến: ${esc(Object.hasOwn(subViewData?.setup?.smartBot?.routes || {}, out.intent) ? subViewData.setup.smartBot.routes[out.intent] : 'Giữ luồng xử lý an toàn hiện tại')}</div><div>Phản hồi: <b>${esc(out.reply)}</b></div>`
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
      if (page !== 'schedule') return go('schedule')
      if ($('#schedule-query')?.value.trim() !== scheduleQuery)
        return toast('Bấm Tìm để áp dụng bộ lọc trước khi xem lịch.')
      const rows = subViewData.items || []
      if (!rows.length) return toast('Trang này chưa có hồ sơ.')
      const plan = await api('vnpt/vncallbot/preview', { personIds: rows.map((it) => it.personId) })
      modal(
        'Xem trước lịch gọi',
        `<div class="schedule-review">
        <span class="pill ${plan.live ? 'p0' : 'p2'}">${plan.live ? 'Gọi thật qua VNPT' : 'Mô phỏng · Không gọi điện thật'}</span>
        <p><b>${plan.items.length} / ${rows.length} hồ sơ trên trang này</b> · ${esc(plan.brand)}</p>
        ${plan.excluded ? '<p class="hint">Đã loại ' + plan.excluded + ' hồ sơ đang gọi, có ca mở, chưa xác minh, đã đủ lượt nhắc hoặc không còn trong danh sách.</p>' : ''}
        <div class="audit-list">${plan.items.map((it) => `<div class="audit-item"><div class="between"><b>${esc(it.name)} · ${pid(it.personId)}</b><small>${it.dueAt <= Date.now() ? 'Đến hạn' : when(it.dueAt)}</small></div><small>${esc(it.nextAction)}</small></div>`).join('')}</div>
        ${plan.planId ? '<p class="hint">Phiếu dùng một lần trong 2 phút. Các lượt chưa tới hạn sẽ chờ theo lịch.</p>' : ''}
        <div class="actions">${btn('dismiss', 'Quay lại', '', 'btn')}${plan.planId ? btn('confirm-campaign', plan.live ? 'Xác nhận xếp lịch gọi thật' : 'Xác nhận mô phỏng', 'PhoneForwarded', 'btn primary', plan.planId) : ''}</div></div>`,
      )
      break
    }
    case 'confirm-campaign': {
      const out = await api('vnpt/vncallbot/dispatch', { planId: id, confirmed: true })
      dialog.close()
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
    case 'medcheck':
      await medicineModal(n)
      break
    case 'med-take':
    case 'med-doctor':
    case 'med-pharmacist': {
      const step =
        action === 'med-take' ? { action: 'take' } : { action: 'send', to: action.slice(4) }
      await api('medication-checks/' + n, step)
      await refresh(true)
      await medicineModal(n)
      toast(step.to ? 'Đã chuyển việc' : 'Đã nhận xử lý')
      break
    }
    case 'med-save': {
      const form = new FormData($('#med-form'))
      const verdict = form.get('verdict')
      await api('medication-checks/' + n, {
        action: verdict ? 'verify' : 'note',
        verdict,
        name: form.get('name') || '',
        note: form.get('note'),
      })
      await refresh(true)
      await medicineModal(n)
      toast(verdict ? 'Đã lưu kết luận' : 'Đã lưu ghi chú')
      break
    }
    case 'playclip':
      await playEncryptedClip(id)
      break
    case 'erase':
      modal(
        'Xóa dữ liệu người bệnh',
        `<form id="erase" data-id="${n}"><p>Toàn bộ thông tin nhận ra người bệnh, lời kể và ghi âm sẽ bị xóa. <b>Không khôi phục được.</b></p>
        <label>Gõ lại họ tên người bệnh để xác nhận<input name="name" class="wide" required autocomplete="off"></label>
        <button class="btn urgent wide">Xóa vĩnh viễn</button></form>`,
      )
      break
    case 'save-erase':
      await api('people/' + n + '/erase', { name: $('#erase input').value })
      dialog.close()
      await go('people')
      toast('Đã xóa dữ liệu theo yêu cầu')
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
    case 'risk':
      if (page !== 'people') await go('people')
      riskFilter = riskFilter === id ? '' : id
      index = 1
      await refresh()
      break
    case 'setlevel':
      level = id
      stopAudio()
      selected = null
      index = 1
      await refresh(true)
      break
    case 'tab':
      if (query === code(selected)) {
        query = ''
        $('#query').value = ''
      }
      if (filter !== id) {
        period = 'all'
        $('.range')?.remove()
      }
      filter = id
      selected = null
      stopAudio()
      index = 1
      await refresh(true)
      break
    case 'reset':
      await go(page)
      break
    case 'back':
      stopAudio()
      $('.panels').classList.remove('view-case')
      $('.queue .chosen')?.focus()
      break
    case 'select':
      stopAudio()
      selected = n
      rows()
      showDetail()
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
      if (selected !== n) await run('focus', id)
      else showDetail()
      toast('Đã tiếp nhận ' + code(n))
      break
    case 'ack':
      await api('cases/' + n + '/ack', {})
      await loadAlarms()
      toast('Đã ghi nhận bạn đã xem. Ca vẫn chờ tiếp nhận.')
      break
    case 'task-accept':
    case 'task-dismiss': {
      const accept = action === 'task-accept'
      await api('risk-tasks/' + n, { decision: accept ? 'accept' : 'dismiss' })
      await refresh(true)
      if (page === 'patient-profile') await refresh()
      toast(accept ? 'Đã thêm lịch gọi hỏi thăm bổ sung' : 'Đã bỏ qua đề xuất')
      break
    }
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
      clearTimeout(searchTimer)
      stopAudio()
      dialog.close()
      const { item } = await api('cases/' + n)
      page = 'cases'
      period = 'all'
      filter = item.status === 'closed' ? 'closed' : 'open'
      selected = n
      index = 1
      level = 'all'
      query = code(n)
      await refresh()
      showDetail()
      break
    }
    case 'plan':
      openPlan($('[data-work]'))
      break
    case 'note':
      modal(
        'Ghi hỗ trợ · ' + code(n),
        `<form id="support" data-id="${n}"><label>Việc đã làm hoặc cần theo dõi
        <textarea required maxlength="500" placeholder="Ví dụ: Đã chuyển yêu cầu đổi lịch cho phòng khám."></textarea></label>
        <p class="hint">Ghi chú được lưu vào nhật ký. Ca vẫn mở để gọi lại xác nhận.</p>
        <button class="btn primary wide">Lưu ghi chú</button></form>`,
      )
      break
    case 'save-note':
      await api('cases/' + n + '/note', { note: $('#support textarea').value })
      dialog.close()
      await refresh(true)
      toast('Đã lưu ghi chú cho ' + code(n))
      break
    case 'manual':
      modal(
        'Đóng ' + code(n) + ' có lý do',
        `<form id="manual" data-id="${n}"><p>Chỉ đóng khi đã có kết quả xử lý. Lý do sẽ được lưu trong nhật ký thay cho xác nhận qua cuộc gọi.</p>
      <textarea placeholder="Ghi rõ lý do và kết quả xử lý…" required minlength="8" maxlength="500"></textarea>
      <button class="btn primary wide">Lưu và đóng ca</button></form>`,
      )
      break
    case 'save':
      await api('cases/' + n + '/close', { note: $('dialog textarea').value })
      dialog.close()
      await run('focus', id)
      toast('Đã đóng ' + code(n))
      break
    case 'simulate':
      await simulate()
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
    case 'profile':
      modal(
        ROLES[PORTAL].portal,
        `<h3>${ROLES[session.level].name}</h3><p>${ROLES[session.level].work}</p>` +
          (session.role === 'doctor'
            ? btn('mine', 'Xem các ca đang xử lý', 'Inbox', 'btn wide')
            : '') +
          Object.keys(ROLES)
            .filter((id) => id !== PORTAL)
            .map(
              (id) =>
                `<a class="btn wide" href="/${id}" target="_blank" rel="noopener" style="margin-top:8px">${icon(ROLES[id].symbol)} Mở ${ROLES[id].portal.toLowerCase()}</a>`,
            )
            .join('') +
          `<a class="btn wide" href="/patient" target="_blank" rel="noopener" style="margin-top:8px">${icon('PhoneCall')} Mở cổng bệnh nhân</a>` +
          btn('logout', session.secure ? 'Đăng xuất' : 'Về trang chọn cổng', '', 'link wide'),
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
        `<ol>${(isNurse()
          ? [
              '<b>Ca cần gọi:</b> Nhận ca, gọi lại xác nhận, ghi hỗ trợ và điều phối xe cấp cứu 115 (mô phỏng).',
              '<b>Cuộc gọi AI:</b> Xem lịch gọi, 4 bậc gọi nhỡ S1, duyệt cuộc trợ lý xin gọi thêm và xem hàng đợi gọi lại.',
              '<b>Người bệnh:</b> Tìm hồ sơ, lọc người sắp hết thuốc hoặc sắp tới ngày khám, thêm người bệnh.',
              'Bác sĩ phụ trách đối chiếu đơn thuốc, nghe ghi âm và đóng ca.',
              '<b>Bàn giao ca:</b> Đánh dấu việc đã nói rõ và gửi lời nhắn vào nhật ký các ca đang xử lý.',
              'Bác sĩ duyệt phác đồ, kiểm định AI, sửa trí nhớ của trợ lý và xóa hồ sơ.',
            ]
          : session.role === 'doctor'
            ? [
                '<b>Tổng quan:</b> Mô phỏng cuộc gọi, tiếp nhận ca, gọi lại xác nhận trước khi đóng.',
                '<b>Kiểm định tổng hợp của AI:</b> Mở ca, so nhận định của AI với <b>Phiếu tóm tắt A4</b> và lời kể gốc, rồi đồng ý hoặc điều chỉnh.',
                '<b>Người bệnh:</b> Xem hồ sơ, biểu đồ huyết áp, ước tính thuốc và nhật ký 60 ngày.',
                '<b>Cuộc gọi AI:</b> Xem lịch gọi định kỳ, 4 bậc gọi nhỡ S1 và xếp lịch gọi.',
                '<b>Đối chiếu đơn thuốc:</b> Chọn ảnh mẫu, đọc chữ và xác nhận sau khi đã đối chiếu.',
                '<b>Phác đồ:</b> Duyệt ngưỡng cảnh báo và bộ câu hỏi AI dùng khi gọi.',
              ]
            : [
                '<b>Giám sát:</b> Xem tải tiếp nhận, tài nguyên máy chủ và các cảnh báo. Trang tự cập nhật khoảng 10 giây một lần.',
                '<b>Quá tải:</b> Bấm <b>Gọi thêm bác sĩ</b> để nâng ngưỡng tiếp nhận, hoặc đưa ca trực về định biên chuẩn.',
                '<b>Ca trực & Đầu số:</b> Đặt bác sĩ trực chính, bác sĩ dự phòng và tên hiển thị cuộc gọi.',
                '<b>Dịch vụ VNPT AI:</b> Kiểm tra khóa, thử từng dịch vụ và xem nhật ký kết nối.',
                '<b>Bảo mật & Ghi âm:</b> Hủy khóa ghi âm và xem nhật ký ai đã làm gì.',
                '<b>Dữ liệu & Đo kiểm:</b> Chạy bộ 450 câu thử 3 miền và xem kho dữ liệu.',
                'Quản trị viên không xem được hồ sơ, lời kể hay ca của người bệnh.',
              ]
        )
          .map((line) => '<li>' + line + '</li>')
          .join('')}</ol>
      <p class="hint">Chỉ dùng dữ liệu giả. Hệ thống không cung cấp dịch vụ cấp cứu thật.</p>`,
      )
      break
  }
}
// Bấm nút khác khi thao tác trước chưa xong thì chờ rồi chạy tiếp, không bỏ qua cú bấm.
// Bấm lặp đúng nút đang chạy thì vẫn bỏ qua. Chờ quá 3 giây thì báo để người dùng bấm lại.
let running = ''
let next = null
async function dispatch(action, id) {
  const key = action + ':' + id
  if (busy) {
    if (key !== running) next = { action, id, at: Date.now() }
    return
  }
  busy = true
  running = key
  try {
    await run(action, id)
  } catch (error) {
    toast(error.message)
    if (!dialog.open && !['smartreader', 'save-person'].includes(action))
      await refresh().catch(() => {})
  } finally {
    busy = false
  }
  const waiting = next
  next = null
  if (!waiting) return
  if (Date.now() - waiting.at < 3000) return dispatch(waiting.action, waiting.id)
  toast('Thao tác trước mất nhiều thời gian. Bấm lại nếu vẫn cần.')
}
function openTab(key, i, focus) {
  tabAt[key] = i
  for (const b of document.querySelectorAll(`[data-tt="${key}"]`)) {
    const on = Number(b.dataset.i) === i
    b.setAttribute('aria-selected', String(on))
    b.tabIndex = on ? 0 : -1
    if (on && focus) b.focus()
  }
  for (const pane of document.querySelectorAll(`[data-tp="${key}"]`))
    pane.hidden = Number(pane.dataset.i) !== i
}
document.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-tt]')
  if (tab) return openTab(tab.dataset.tt, Number(tab.dataset.i))
  const group = e.target.closest('[data-nav-group]')
  if (group) {
    const i = Number(group.dataset.navGroup)
    navOpen.has(i) ? navOpen.delete(i) : navOpen.add(i)
    group.setAttribute('aria-expanded', String(navOpen.has(i)))
    group.nextElementSibling.classList.toggle('shut', !navOpen.has(i))
  }
})
// Trang đơn thuốc: bấm một đơn thì mở phần đọc, bấm Danh sách đơn thì quay lại.
document.addEventListener('click', (e) => {
  const row = e.target.closest('[data-rx]')
  if (!row) return
  if (row.dataset.rx) openRx(document, row.dataset.rx)
  openTab('rx', row.dataset.rx ? 1 : 0)
  window.scrollTo(0, 0)
  $(row.dataset.rx ? '[data-rx=""]' : `[data-rx="${CSS.escape(rxView.pick)}"]`)?.focus({ preventScroll: true }) // prettier-ignore
})
document.addEventListener('input', (e) => {
  if (e.target.matches('[data-rx-find]')) filterRx(document, e.target.value)
})
// Ô bắt buộc nằm ở phần đang ẩn thì mở phần đó ra để người dùng thấy lỗi.
document.addEventListener(
  'invalid',
  (e) => {
    const pane = e.target.closest('[data-tp][hidden]')
    if (pane) openTab(pane.dataset.tp, Number(pane.dataset.i))
  },
  true,
)
document.addEventListener('keydown', (e) => {
  const tab = e.target.closest?.('[data-tt]')
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
  if (!tab || !step) return
  const all = [...tab.parentElement.children]
  openTab(tab.dataset.tt, (all.indexOf(tab) + step + all.length) % all.length, true)
})
// Trang tự vẽ lại thì trả tiêu điểm về đúng nút đang đứng, để dùng tiếp bằng bàn phím.
function keepFocus(draw) {
  const el = document.activeElement
  const keys = ['do', 'id', 'tt', 'i', 'hd', 'pt', 'filter', 'find', 'told']
  const host =
    el?.closest?.('#content') && !el.matches('input:not([data-told]), textarea') ? el : null
  const query = host?.id
    ? '#' + CSS.escape(host.id)
    : keys
        .filter((k) => host?.dataset[k] != null)
        .map((k) => `[data-${k}="${CSS.escape(host.dataset[k])}"]`)
        .join('')
  draw()
  if (query && !host.isConnected) $('#content ' + query)?.focus({ preventScroll: true })
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]')
  if (b) {
    e.preventDefault()
    dispatch(b.dataset.do, b.dataset.id)
  }
})
// Màn hình tự cập nhật nên phải nhớ bác sĩ đang mở phần lịch sử nào.
// Ghi ngay lúc bấm, vì sự kiện toggle đến sau và mất nếu trang vừa vẽ lại.
document.addEventListener(
  'click',
  (e) => {
    const box = e.target.closest('summary')?.parentElement
    if (box?.matches('.memory-source')) {
      const id = Number(box.dataset.memory)
      box.open ? openSources.delete(id) : openSources.add(id)
    }
    if (!box?.matches('.risk-history')) return
    if (box.matches('.contact-history')) contactOpen = !box.open
    else historyOpen = !box.open
  },
  true,
)
document.addEventListener('submit', (e) => {
  e.preventDefault()
  if (['login', 'dataset-search'].includes(e.target.id)) return
  if (e.target.id === 'schedule-search') return dispatch('sched-find', '')
  if (e.target.id === 'support') return dispatch('save-note', e.target.dataset.id)
  if (e.target.id === 'report-form') return dispatch('report-save', '')
  if (e.target.id === 'memory-form') return dispatch('memory-save', e.target.dataset.id)
  if (e.target.id === 'med-form') return dispatch('med-save', e.target.dataset.id)
  if (e.target.id === 'erase') return dispatch('save-erase', e.target.dataset.id)
  if (e.target.id === 'ai-review-form') return dispatch('save-ai-review', e.target.dataset.id)
  if (e.target.id === 'dispatch115-form')
    return dispatch('confirm-dispatch115', e.target.dataset.id)
  if (e.target.id === 'person-form') return dispatch('save-person', '')
  if (e.target.id === 'handover-form') return dispatch('handover-send', '')
  if (e.target.id === 'field-form') return dispatch('field-create', '')
  if (e.target.id === 'field-rate') return dispatch('field-rate', '')
  if (e.target.id === 'boost-staff-form') return dispatch('confirm-boost-staff', '')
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
  if (e.target.matches('#handover-form textarea')) {
    handover.note = e.target.value
    handover.saved.clear()
  }
})
document.addEventListener('change', (e) => {
  const { told } = e.target.dataset
  if (!told) return
  e.target.checked ? handover.told.add(told) : handover.told.delete(told)
  keepFocus(render)
})
document.addEventListener('keydown', (e) => {
  if (
    dialog.open ||
    !['home', 'cases'].includes(page) ||
    (page === 'home' && tabAt.home) ||
    $('.panels')?.classList.contains('view-case') ||
    document.activeElement?.matches('[role=tab]') ||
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
    $('.queue .chosen')?.focus()
  }
})
async function uploadQuality(input) {
  const [file] = input.files
  input.value = ''
  if (!file) return
  try {
    if (file.size > 1024 * 1024) throw Error('Tệp lớn hơn 1 MB.')
    let body
    try {
      body = JSON.parse(await file.text())
    } catch {
      throw Error('Tệp không phải JSON. Hãy chọn tệp careloop-quality do lệnh voice:score tạo ra.')
    }
    toast('Đang chấm, mất vài giây…')
    const out = await api('quality', body)
    Object.assign(qualityView, { run: out.id, limit: 25 })
    await refresh()
    toast('Đã thêm ' + out.count + ' câu vào trang đánh giá.')
  } catch (err) {
    toast(err.message)
  }
}
document.addEventListener('change', (e) => {
  if (e.target.id === 'quality-file') return uploadQuality(e.target)
  if (e.target.id === 'quality-run') {
    Object.assign(qualityView, { run: e.target.value, cause: '', region: '', noise: '', limit: 25 })
    return refresh().catch((err) => toast(err.message))
  }
  const checked = e.target.closest('[data-check]')
  if (checked) {
    modelsView.draft[checked.dataset.check] = e.target.value
    return
  }
  if (e.target.id === 'agent-session') {
    Object.assign(agentsView, { session: e.target.value, run: '', replay: null, live: null })
    return refresh()
      .then(() => $('#agent-session')?.focus())
      .catch((err) => toast(err.message))
  }
  if (e.target.id === 'model-show') {
    Object.assign(modelsView, { show: e.target.value, limit: 25 })
    render()
    return $('#model-show')?.focus()
  }
  if (e.target.dataset.quality) {
    const key = e.target.dataset.quality
    Object.assign(qualityView, { [key]: e.target.value, limit: 25 })
    render()
    // Vẽ lại làm mất tiêu điểm, trả về đúng ô vừa chọn để dùng tiếp bằng bàn phím.
    $(`[data-quality="${key}"]`)?.focus()
    return
  }
  if (e.target.id === 'smartbot-probe') {
    e.target.form.elements.namedItem('text').value =
      subViewData?.setup?.smartBot?.probes?.[e.target.value] || ''
    $('#smartbot-result').hidden = true
    return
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
  const enter = () => ({
    ...current,
    role: PORTAL === 'admin' ? 'admin' : 'doctor',
    level: PORTAL,
  })
  if (current.role === PORTAL) return enter()
  // Bản thử trên máy cá nhân không cần mật khẩu, mở địa chỉ nào là vào cổng đó.
  if (!current.secure) {
    await api('auth/token', { role: PORTAL })
    return enter()
  }
  return new Promise((resolve) => {
    modal(
      'Đăng nhập · ' + ROLES[PORTAL].portal,
      `<p class="sub">${ROLES[PORTAL].work}</p>
  <form id="login"><label>Mật khẩu<input name="password" type="password" required autocomplete="current-password" class="wide"></label><button class="btn primary wide">Đăng nhập</button></form>
  <p class="hint" style="margin-top:14px"><a href="/">Về trang chọn cổng</a></p>`,
    )
    dialog.querySelector('[data-do=dismiss]').remove()
    dialog.oncancel = (e) => e.preventDefault()
    $('#login').onsubmit = async (e) => {
      e.preventDefault()
      try {
        const { password } = Object.fromEntries(new FormData(e.currentTarget))
        await api('auth/token', { role: PORTAL, password })
        dialog.oncancel = null
        dialog.close()
        resolve(enter())
      } catch (err) {
        toast(err.message)
      }
    }
  })
}
try {
  session = await signIn()
  if (session.role === 'doctor') bindWork(api, () => refresh(true), toast)
  await refresh()
  await loadAlarms()
  setInterval(deadline, 1000)
  if (session.role === 'doctor') {
    setInterval(renderAlarm, 1000)
    // Máy chủ báo ngay khi có thay đổi. Lượt hỏi 4 giây bên dưới là dự phòng khi mất kênh này.
    const live = new EventSource('/api/stream?portal=' + PORTAL)
    let queued = 0
    live.onmessage = () => {
      clearTimeout(queued)
      queued = setTimeout(async () => {
        try {
          await loadAlarms()
          if (!busy && !dialog.open && !reader && !document.hidden) await refresh(true)
        } catch {}
      }, 150)
    }
  }
  setInterval(async () => {
    if (busy || dialog.open || document.hidden) return
    try {
      const next = await api('revision')
      if (next.revision !== data.revision) await loadAlarms()
      if (
        !busy &&
        !dialog.open &&
        !reader &&
        (next.revision !== data.revision ||
          $('.hd-status:not(:empty)') ||
          Date.now() - data.now > (session.role === 'admin' ? 10000 : 60000))
      )
        await refresh(true)
    } catch {
      hospital.status(true)
      toast('Mất kết nối máy chủ mô phỏng.')
    }
  }, 4000)
} catch {
  $('#content').innerHTML =
    '<div class="card hd-none" role="alert">Chưa kết nối được CareLoop. <button class="btn" id="retry-home">Thử lại</button></div>'
  $('#retry-home').onclick = () => location.reload()
}

// Tổng hợp sức khỏe cho bác sĩ và báo cáo đầu ngày. Số liệu và nguồn đều do máy chủ trả về,
// màn hình chỉ trình bày, không tự tính hay suy diễn thêm.
import { tabBar, tabPane } from './frame.js'
const TREND = { up: 'Tăng', down: 'Giảm', same: 'Đi ngang' }
const STATUS = {
  draft: ['p1', 'Chờ bác sĩ xem xét'],
  edited: ['p1', 'Đã chỉnh sửa, chờ xác nhận'],
  confirmed: ['p2', 'Bác sĩ đã xác nhận'],
}
const MODE = {
  vnpt: 'VNPT GenAI viết câu nối. Số liệu và nhận định do hệ thống tính từ dữ liệu gốc.',
  template: 'Viết theo mẫu. Số liệu và nhận định do hệ thống tính từ dữ liệu gốc.',
}
const SOURCE = {
  call: 'Người bệnh đọc trong cuộc gọi',
  bp_monitor: 'Máy đo huyết áp',
  smartwatch: 'Đồng hồ thông minh',
  scale: 'Cân',
}
const OUTCOME = {
  ok: 'Trò chuyện được',
  missed: 'Không nghe máy',
  failed: 'Chưa xác minh được người nghe',
  cut: 'Dừng trước khi xác minh',
  live: 'Đang gọi',
}
const ACTIONS = {
  confirm: 'xác nhận báo cáo',
  edit: 'sửa',
  drop: 'bỏ nhận định',
  restore: 'khôi phục bản của AI',
}
const DOSE = { took: 'Báo đã uống', missed: 'Báo quên uống' }

let shown = null
let showTimeline = false
// Bản đang hiện: bản đã lưu nếu còn đúng với số liệu mới nhất, nếu không thì số liệu vừa tính.
export function shownReport() {
  return shown
}
function pick({ current, saved }) {
  const fresh = saved && saved.sign === current.sign
  return {
    fresh,
    version: fresh ? saved : null,
    data: fresh ? saved.data : { ...current, edits: {} },
  }
}
export const needsReport = (report) => Boolean(report?.current) && !pick(report).fresh

const evidence = (h, id, n) =>
  n
    ? h.btn('report-evidence', 'Xem bằng chứng', '', 'link', h.esc(id))
    : '<small>Chưa có dữ liệu</small>'
const span = (h, e) => `<time>${h.short(e.at)}</time>`

function summaryText(data, h) {
  if (data.edits?.summary) return `<p>${h.esc(data.edits.summary.text)}</p>`
  const known = new Set([...data.base, ...data.items].filter((f) => f.refs.length).map((f) => f.id))
  // Dấu câu đi liền với nút để không rơi xuống dòng riêng trên màn hình hẹp.
  const parts = data.summary.map((p) => (typeof p === 'string' ? p : { ...p, end: '' }))
  parts.forEach((p, i) => {
    const mark = typeof p === 'string' && parts[i - 1]?.id && p.match(/^[.,;]+/)?.[0]
    if (!mark) return
    parts[i - 1].end = mark
    parts[i] = p.slice(mark.length)
  })
  return `<p>${parts
    .map((p) =>
      typeof p === 'string'
        ? h.esc(p)
        : known.has(p.id)
          ? `<button class="claim" data-do="report-evidence" data-id="fact:${h.esc(p.id)}" title="Xem bằng chứng">${h.esc(p.text)}${p.end}</button>`
          : h.esc(p.text) + p.end,
    )
    .join('')}</p>`
}
function itemRow(item, data, editable, h) {
  const { esc, btn, when } = h
  const edit = data.edits?.[item.id]
  return `<li class="report-item tone-${esc(item.tone)} ${edit?.dropped ? 'dropped' : ''}">
    <div>${edit ? `<del>${esc(item.text)}</del>${edit.dropped ? '' : `<b>${esc(edit.text)}</b>`}` : `<span>${esc(item.text)}</span>`}
      ${edit ? `<small>${esc(edit.actor)} ${edit.dropped ? 'bỏ nhận định này' : 'sửa'} ${when(edit.at)}${edit.note ? ': ' + esc(edit.note) : ''}${edit.carried ? ' · giữ từ bản trước vì nguồn không đổi' : ''}</small>` : ''}</div>
    <div class="report-actions">${evidence(h, 'fact:' + item.id, item.refs.length)}
      ${editable ? (edit ? btn('report-restore', 'Khôi phục', '', 'link', esc(item.id)) : btn('report-edit', 'Sửa', '', 'link', esc(item.id))) : ''}</div>
  </li>`
}
function table(data, h) {
  const { esc } = h
  const move = (t) => (t ? ` <small>${TREND[t]}</small>` : '')
  const { risk } = data
  return `<div class="report-table"><table>
    <thead><tr><th>Chỉ số</th><th>7 ngày gần nhất</th><th>7 ngày trước đó</th><th>30 ngày</th><th>Bằng chứng</th></tr></thead>
    <tbody>${data.rows
      .map(
        (r) =>
          `<tr><th scope="row">${esc(r.label)}</th><td data-label="7 ngày gần nhất"><b>${esc(r.week)}</b>${move(r.trend)}</td><td data-label="7 ngày trước đó">${esc(r.before)}</td><td data-label="30 ngày">${esc(r.month)}${move(r.monthTrend)}</td><td>${evidence(h, 'row:' + r.key, r.monthRefs.length)}</td></tr>`,
      )
      .join('')}
      <tr><th scope="row">Xu hướng nguy cơ</th><td data-label="7 ngày gần nhất"><b>${TREND[risk.week] || 'Chưa đủ dữ liệu'}</b>${risk.week && risk.week !== 'same' ? ` <small>từ ${esc(risk.weekFrom)}</small>` : ''}</td><td data-label="7 ngày trước đó">—</td><td data-label="30 ngày">${TREND[risk.month] || 'Chưa đủ dữ liệu'}</td><td>${evidence(h, 'fact:risk', data.base.find((f) => f.id === 'risk').refs.length)}</td></tr>
    </tbody></table></div>`
}

// Biểu đồ 30 ngày: huyết áp ở trên, ba dải cùng trục ngày ở dưới để đối chiếu.
function chart(days, h) {
  const { esc, short } = h
  const points = days.map((d, i) => d.bp && { i, ...d.bp }).filter(Boolean)
  const all = points.flatMap((p) => [p.sys, p.dia])
  const lo = Math.floor((Math.min(...all, 80) - 5) / 20) * 20
  const hi = Math.ceil((Math.max(...all, 140) + 5) / 20) * 20
  const x = (i) => ((i + 0.5) / days.length) * 100
  const y = (v) => ((hi - v) / (hi - lo)) * 100
  const ticks = Array.from({ length: (hi - lo) / 20 + 1 }, (_, i) => lo + i * 20)
  const line = (key) =>
    `<polyline class="bp-${key}" points="${points.map((p) => `${x(p.i)},${y(p[key])}`).join(' ')}"/>`
  const dots = (key) =>
    points
      .map((p) => `<i class="dot-${key}" style="left:${x(p.i)}%;top:${y(p[key])}%"></i>`)
      .join('')
  const last = points.at(-1)
  const strip = (label, cell) =>
    `<div class="strip-label">${label}</div><div class="strip" aria-hidden="true">${days.map((d) => `<span>${cell(d)}</span>`).join('')}</div>`
  return `<div class="report-chart" tabindex="0" role="img" aria-label="Huyết áp, mức nguy cơ, triệu chứng và việc dùng thuốc trong 30 ngày. Dùng phím mũi tên để xem từng ngày, hoặc mở dòng thời gian bên dưới.">
    <div class="chart-legend"><span><i class="key-sys"></i>Tâm thu</span><span><i class="key-dia"></i>Tâm trương</span><small>mmHg, trung bình mỗi ngày</small></div>
    <div class="axis">${ticks.map((t) => `<span style="top:${y(t)}%">${t}</span>`).join('')}</div>
    <div class="plot">${ticks.map((t) => `<hr style="top:${y(t)}%">`).join('')}
      ${points.length ? `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${line('sys')}${line('dia')}</svg>${dots('sys')}${dots('dia')}<b style="left:${x(last.i)}%;top:${y(last.sys)}%">${last.sys}/${last.dia}</b>` : '<p>Chưa có số đo huyết áp trong 30 ngày.</p>'}
    </div>
    ${strip('Nguy cơ', (d) => `<i class="cell risk-${esc(d.risk)}"></i>`)}
    ${strip('Triệu chứng', (d) => (d.symptoms.length ? '<i class="mark">●</i>' : ''))}
    ${strip('Dùng thuốc', (d) => (d.dose === 'missed' ? '<i class="mark miss">✕</i>' : d.dose === 'took' ? '<i class="mark took">✓</i>' : ''))}
    <div class="strip-label"></div><div class="strip-days"><span>${short(days[0].at)}</span><span>${short(days[14].at)}</span><span>Hôm nay</span></div>
    <div class="hair" hidden></div><div class="chart-tip" role="status" hidden></div>
  </div>
  <small class="chart-note">✓ báo đã uống thuốc, ✕ báo quên uống. Ô trống là ngày không có thông tin, không có nghĩa là ổn.</small>`
}
function point(box, index) {
  const days = shown?.report.current.chart
  if (!days) return
  const i = Math.max(0, Math.min(days.length - 1, index))
  box.dataset.at = i
  const d = days[i]
  const plot = box.querySelector('.plot')
  const left = plot.offsetLeft + ((i + 0.5) / days.length) * plot.offsetWidth
  const hair = box.querySelector('.hair')
  const tip = box.querySelector('.chart-tip')
  hair.hidden = tip.hidden = false
  hair.style.left = left + 'px'
  tip.replaceChildren(
    ...[
      shown.h.short(d.at),
      d.bp
        ? `${d.bp.sys}/${d.bp.dia} mmHg${d.bp.n > 1 ? ` · ${d.bp.n} lần đo` : ''}`
        : 'Không có số đo',
      'Nguy cơ: ' + d.riskLabel,
      ...(d.symptoms.length ? ['Báo: ' + d.symptoms.join(', ')] : []),
      ...(d.dose ? [DOSE[d.dose] + ' thuốc'] : []),
    ].map((text, n) => {
      const el = document.createElement(n === 1 ? 'b' : 'span')
      el.textContent = text
      return el
    }),
  )
  tip.style.left = Math.max(0, Math.min(box.clientWidth - tip.offsetWidth, left + 12)) + 'px'
}
const hide = (box) => box.querySelectorAll('.hair,.chart-tip').forEach((el) => (el.hidden = true))
document.addEventListener('pointermove', (e) => {
  const box = e.target.closest?.('.report-chart')
  document
    .querySelectorAll('.report-chart')
    .forEach((el) => el !== box && !el.matches(':focus-visible') && hide(el))
  if (!box) return
  const r = box.querySelector('.plot').getBoundingClientRect()
  if (e.clientX >= r.left && e.clientX <= r.right)
    point(box, Math.floor(((e.clientX - r.left) / r.width) * 30))
})
document.addEventListener('keydown', (e) => {
  const box = e.target.closest?.('.report-chart')
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
  if (!box || !step) return
  e.preventDefault()
  point(box, Number(box.dataset.at ?? 30) + step)
})
// Trang tự vẽ lại khi có dữ liệu mới: giữ ngày đang xem và vị trí bàn phím trên biểu đồ.
export function keepChart(redraw) {
  const old = document.querySelector('.report-chart')
  const at = old && !old.querySelector('.chart-tip').hidden ? Number(old.dataset.at) : null
  const focused = old && document.activeElement === old
  redraw()
  const box = document.querySelector('.report-chart')
  if (!box) return
  if (old?.dataset.at !== undefined) box.dataset.at = old.dataset.at
  if (focused) box.focus({ preventScroll: true })
  if (at !== null) point(box, at)
}
// Đổi cỡ màn hình thì vị trí cũ của chú thích không còn đúng.
addEventListener('resize', () => document.querySelectorAll('.report-chart').forEach(hide))
document.addEventListener('focusout', (e) => e.target.matches?.('.report-chart') && hide(e.target))
document.addEventListener(
  'toggle',
  (e) => e.target.matches?.('.report-timeline') && (showTimeline = e.target.open),
  true,
)

// Báo cáo nằm cạnh thẻ mức nguy cơ (side). Nội dung dài chia thành bốn phần, bấm để chuyển.
export function reportCard(report, person, h, side = '') {
  if (!report?.current) return ''
  const { esc, btn, when, riskTag, icon, age } = h
  const { fresh, version, data } = pick(report)
  shown = { report, version, data, person: person.id, h }
  const { current } = report
  const status = STATUS[version?.status || 'draft']
  const older = report.history.find((r) => r.status === 'confirmed' && r.id !== version?.id)
  const a = current.adherence
  const eventRow = (e, where) =>
    `<li class="tone-${esc(e.tone)}">${span(h, e)}<span>${esc(e.text)}</span>${evidence(h, `${where}:${e.id}`, e.refs.length)}</li>`
  return `<section class="report-card" aria-label="Tổng hợp sức khỏe bằng AI">
    <div class="duo"><div class="card box">
    <div class="report-head">
      <div><h2>Tổng hợp sức khỏe bằng AI</h2>
        <p><b>${esc(person.name)}</b> · ${age(person)} · Bệnh nền: ${esc(person.condition || 'chưa ghi nhận')}</p>
        <p>Mức nguy cơ hiện tại ${riskTag(current.risk)}</p></div>
      <div class="report-state"><span class="pill ${status[0]}"><i></i>${status[1]}</span>
        <small>${version?.reviewed ? `${esc(version.actor)} · ${when(version.reviewed)}` : version ? `Bản #${version.id} · ${when(version.at)}` : 'Đang lưu bản mới…'}</small></div>
    </div>
    ${older && version?.status !== 'confirmed' ? `<p class="report-new">Có dữ liệu mới sau bản đã xác nhận lúc ${when(older.reviewed)}. ${btn('report-version', 'Xem bản đó', '', 'link', older.id)}</p>` : ''}
    <div class="report-summary">${summaryText(data, h)}
      <small>${data.edits?.summary ? `${esc(data.edits.summary.actor)} viết lại ${when(data.edits.summary.at)}.` : MODE[version?.mode || 'template']}
      ${fresh ? (data.edits?.summary ? btn('report-restore', 'Khôi phục', '', 'link', 'summary') : btn('report-edit', 'Sửa đoạn này', '', 'link', 'summary')) : ''}</small></div>
    <div class="report-foot">
      <div class="actions">${fresh && version.status !== 'confirmed' ? btn('report-confirm', 'Xác nhận báo cáo', 'CircleCheckBig', 'btn primary', version.id) : ''}
        ${btn('report-history', `Lịch sử báo cáo (${report.history.length})`, 'NotebookText', 'btn')}</div>
      <small>Tổng hợp từ lời kể và số đo, không phải chẩn đoán, không gợi ý đổi thuốc. Tiêu chí là bản nháp, chưa được chuyên gia y tế thẩm định.</small></div>
    </div>${side}</div>
    <div class="card box">
    <div class="box-head"><h2>Nội dung bác sĩ cần xem xét</h2>${tabBar(
      'report',
      [
        ['Cần xem xét', String(data.items.length)],
        ['Số liệu'],
        ['Diễn biến 7 ngày'],
        ['Xu hướng 30 ngày'],
      ],
      'Các phần của báo cáo',
      'seg',
    )}</div>
    ${tabPane(
      'report',
      0,
      `${data.items.length ? `<ul class="report-items">${data.items.map((i) => itemRow(i, data, fresh, h)).join('')}</ul>` : `<p class="hint">${data.talks ? 'Dữ liệu 7 ngày qua không có nội dung nào chạm tiêu chí cần xem xét.' : 'Chưa trò chuyện được cuộc nào trong 7 ngày qua nên chưa đủ thông tin để nhận định.'}</p>`}`,
    )}
    ${tabPane(
      'report',
      1,
      `${table(data, h)}
    <p class="report-dose"><b>Dùng thuốc theo lời người bệnh, 30 ngày:</b> ${a.month.took} lần báo đã uống, ${a.month.missed} lần báo quên, ${a.month.silent} cuộc gọi không nhắc tới thuốc. Đây không phải số viên đã uống thật.</p>`,
    )}
    ${tabPane(
      'report',
      2,
      `${data.notable.length ? `<ol class="report-events">${data.notable.map((e) => eventRow(e, 'notable')).join('')}</ol>` : '<p class="hint">Không có diễn biến đáng chú ý.</p>'}`,
    )}
    ${tabPane(
      'report',
      3,
      `${chart(current.chart, h)}
    <details class="report-timeline" ${showTimeline ? 'open' : ''}><summary>Dòng thời gian sức khỏe 30 ngày (${current.timeline.length} mốc)</summary>
      <ol class="report-events">${current.timeline
        .toReversed()
        .map((e) => eventRow(e, 'timeline'))
        .join('')}</ol></details>`,
    )}
    </div>
  </section>`
}

function refRow(r, h) {
  const { esc, btn, when, code } = h
  const open =
    r.type === 'turn'
      ? btn(
          'memory-source',
          `Mở cuộc gọi #${r.callId}, lượt ${r.turn}`,
          '',
          'link',
          `${r.callId}-${r.turn}`,
        )
      : r.type === 'case'
        ? btn('timeline', `Mở nhật ký ${code(r.caseId)}`, '', 'link', r.caseId)
        : r.callId
          ? btn('call', `Mở cuộc gọi #${r.callId}`, '', 'link', r.callId)
          : ''
  const text = {
    turn: () => `<q>${esc(r.quote)}</q>`,
    reading: () =>
      `<b>${esc(r.sys)}/${esc(r.dia)} mmHg</b><small>${SOURCE[r.source] || 'Số đo đã lưu'} · số đo #${r.readingId}</small>`,
    call: () => `<span>${OUTCOME[r.outcome]}</span>`,
    case: () => `<span>Ca ${code(r.caseId)}</span>${r.quote ? `<q>${esc(r.quote)}</q>` : ''}`,
  }[r.type]()
  return `<li><time>${when(r.at)}</time><div>${text}${open ? `<div>${open}</div>` : ''}</div></li>`
}
// Tìm nguồn theo mã nút bấm. Mã gồm nơi xuất hiện và tên nhận định.
export function evidenceView(id, h) {
  if (!shown) return null
  const at = id.indexOf(':')
  const [where, key] = [id.slice(0, at), id.slice(at + 1)]
  const { data, report } = shown
  const list = (refs) => `<ul class="evidence-list">${refs.map((r) => refRow(r, h)).join('')}</ul>`
  if (where === 'row') {
    const row = data.rows.find((r) => r.key === key)
    if (!row) return null
    const older = row.monthRefs.filter((r) => r.at < data.from).toReversed()
    return {
      title: row.label,
      body:
        `<h3>7 ngày gần nhất: ${h.esc(row.week)}</h3>` +
        (row.refs.length ? list(row.refs.toReversed()) : '<p class="hint">Không có.</p>') +
        (older.length ? `<h3>Trước đó, trong 30 ngày</h3>${list(older)}` : ''),
    }
  }
  const found = {
    fact: () => [...data.items, ...data.base].find((x) => x.id === key),
    notable: () => data.notable.find((x) => x.id === key),
    timeline: () => report.current.timeline.find((x) => x.id === key),
  }[where]?.()
  if (!found) return null
  const text = found.text || found.phrase || found.clause
  return {
    title: 'Bằng chứng',
    body: `<p class="evidence-claim">${h.esc(text[0].toUpperCase() + text.slice(1))}</p>${list(found.refs)}`,
  }
}
export function reportForm(id, h) {
  const { data } = shown
  const whole = id === 'summary'
  const text = whole
    ? data.summary.map((p) => p.text || p).join('')
    : data.items.find((x) => x.id === id).text
  return `<form id="report-form" data-item="${h.esc(id)}">
    <p class="hint">AI ghi: ${h.esc(text)}</p>
    <label class="memory-field"><span>Nội dung bác sĩ ghi</span><textarea name="text" rows="${whole ? 6 : 3}" maxlength="1200" required>${h.esc(text)}</textarea></label>
    <label class="memory-field"><span>Lý do ${whole ? '(không bắt buộc)' : '(bắt buộc khi bỏ nhận định)'}</span><textarea name="note" rows="2" maxlength="500" placeholder="Ví dụ: Đã gọi lại, người bệnh nhầm ngày"></textarea></label>
    <div class="actions"><button class="btn primary">Lưu bản sửa</button>${whole ? '' : h.btn('report-drop', 'Bỏ nhận định này', '', 'btn')}</div>
    <p class="hint">Chữ cũ được giữ trong lịch sử. Nếu AI hiểu sai lời kể, sửa thêm ở phần Điều AI ghi nhớ để các lần sau không đếm nhầm.</p></form>`
}
function logList(log, h) {
  const { esc, when } = h
  return log.length
    ? `<ol class="report-log">${log
        .map(
          (l) =>
            `<li><time>${when(l.at)}</time><div><b>${esc(l.actor)}</b> ${ACTIONS[l.action]}${l.old_text ? `<del>${esc(l.old_text)}</del><span>${esc(l.new_text)}</span>` : ''}${l.note ? `<small>Lý do: ${esc(l.note)}</small>` : ''}</div></li>`,
        )
        .join('')}</ol>`
    : '<p class="hint">Chưa có lần xác nhận hoặc chỉnh sửa nào.</p>'
}
export function historyView(h) {
  const { history, log } = shown.report
  return `<h3>Các bản báo cáo</h3><ul class="evidence-list">${history
    .map(
      (r) =>
        `<li><time>${h.when(r.at)}</time><div><b>Bản #${r.id}</b> · ${STATUS[r.status][1]}<small>${r.reviewed ? `${h.esc(r.actor)} · ${h.when(r.reviewed)}` : 'Chưa có bác sĩ xem xét'}</small><div>${h.btn('report-version', 'Xem bản này', '', 'link', r.id)}</div></div></li>`,
    )
    .join('')}</ul><h3>Nhật ký kiểm định</h3>${logList(log, h)}`
}
export function versionView(r, h) {
  const { esc, when } = h
  return `<p><b>${STATUS[r.status][1]}</b>${r.reviewed ? ` · ${esc(r.actor)} · ${when(r.reviewed)}` : ''}</p>
    <div class="report-summary">${r.data.edits.summary ? `<p>${esc(r.data.edits.summary.text)}</p>` : `<p>${esc(r.data.summary.map((p) => p.text || p).join(''))}</p>`}<small>${MODE[r.mode]} Dữ liệu tính tới ${when(r.data.at)}.</small></div>
    <table class="version-table"><tbody>${r.data.rows.map((x) => `<tr><th scope="row">${esc(x.label)}</th><td>${esc(x.week)}</td></tr>`).join('')}</tbody></table>
    <ul class="report-items">${r.data.items
      .map((i) => {
        const e = r.data.edits[i.id]
        return `<li class="report-item"><div>${e ? `<del>${esc(i.text)}</del>${e.dropped ? '' : `<b>${esc(e.text)}</b>`}` : esc(i.text)}</div></li>`
      })
      .join('')}</ul><h3>Nhật ký kiểm định</h3>${logList(r.log, h)}`
}

// ---- Báo cáo đầu ngày ----
function patientRow(r, h) {
  const { esc, btn, riskTag, when } = h
  return `<li class="${r.reviewed ? 'seen' : ''}"><div><div class="brief-who"><b>${esc(r.name)}</b>${riskTag(r)}${r.direction === 'up' ? '<small class="brief-up">▲ Tăng so với hôm qua</small>' : ''}</div>
      <small>${r.reasons.map(esc).join(' · ')}</small>
      ${r.reviewed ? `<small class="brief-seen">Đã xác nhận báo cáo ${when(r.reviewed)}</small>` : ''}</div>
    ${btn('person', 'Xem tổng hợp', 'ClipboardCheck', r.reviewed ? 'btn' : 'btn primary', r.personId)}</li>`
}
const reasonLine = (b, h) =>
  b.reasons.length
    ? `<ul class="brief-reasons" aria-label="Lý do cần xem">${b.reasons
        .slice(0, 6)
        .map((r) => `<li>${h.esc(r.label)} <b>${r.people}</b></li>`)
        .join('')}</ul>`
    : ''
export function briefingCard(b, h) {
  if (!b) return ''
  const { btn, icon, short, time } = h
  const facts = [
    b.urgent ? `${b.urgent} ở mức Khẩn cấp` : '',
    b.rising ? `${b.rising} tăng mức so với hôm qua` : '',
    b.total ? `${b.total - b.waiting}/${b.total} đã được bác sĩ xác nhận hôm nay` : '',
  ].filter(Boolean)
  const then = [
    b.morning && b.morning.total !== b.total
      ? `Lúc ${time(b.morning.at)} là ${b.morning.total} người.`
      : '',
    b.yesterday ? `Bản ngày ${short(b.yesterday.at)}: ${b.yesterday.total} người.` : '',
  ].join(' ')
  return `<section class="card briefing" aria-label="Báo cáo đầu ngày">
    <div class="between"><b>${icon('ClipboardList', 17)} Báo cáo đầu ngày ${short(b.day)}</b>${btn('briefing-history', 'Các ngày trước', '', 'link')}</div>
    <h2>${b.total ? `Hôm nay có <strong>${b.total}</strong> bệnh nhân cần ưu tiên xem xét` : 'Hôm nay chưa có bệnh nhân nào cần ưu tiên xem xét'}</h2>
    <p>${facts.join(', ')}${facts.length ? '. ' : ''}${then}</p>
    ${reasonLine(b, h)}
    <ol class="brief-list">${b.items
      .slice(0, 5)
      .map((r) => patientRow(r, h))
      .join('')}</ol>
    <div class="between brief-foot"><small>24 giờ qua: ${b.calls} cuộc gọi, ${b.missed} không nghe máy. Theo dõi ${b.all} người bệnh, ${b.unknown} người chưa đủ dữ liệu để xếp mức.</small>
      ${b.total > 5 ? btn('briefing-all', `Xem cả ${b.total} người`, '', 'link') : ''}</div>
  </section>`
}
export const briefingList = (b, h) =>
  `<div class="briefing">${reasonLine(b, h)}<ol class="brief-list">${b.items.map((r) => patientRow(r, h)).join('')}</ol></div>`
export const briefingHistory = (days, h) =>
  days.length
    ? days
        .map(
          (
            b,
          ) => `<details class="briefing"><summary><b>${h.short(b.day)}</b> · ${b.total} người cần ưu tiên${b.urgent ? `, ${b.urgent} khẩn cấp` : ''} <small>lưu lúc ${h.time(b.at)}</small></summary>
      ${reasonLine(b, h)}<ol class="brief-list">${b.items.map((r) => patientRow({ ...r, name: r.name || 'Hồ sơ đã xóa' }, h)).join('')}</ol></details>`,
        )
        .join('')
    : '<p class="hint">Hệ thống lưu một bản mỗi ngày từ 6 giờ sáng. Chưa có bản nào.</p>'

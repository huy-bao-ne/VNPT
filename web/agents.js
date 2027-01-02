// Trang Giám sát Multi-Agent của quản trị viên: sơ đồ sáng theo từng bước, bảng trạng thái,
// dòng thời gian từng lượt, lịch sử quyết định và phát lại. Máy chủ không gửi lời nói hay tên người bệnh.
import { HOW_LINES, fusionLine } from './explain.js'
import { tabBar, tabPane } from './frame.js'
import { formatMs } from './services.js'

const LANES = [
  ['Kiểm tra khẩn', ['safety']],
  ['Hiểu người bệnh', ['context', 'conversation', 'consistency']],
  ['Chuyên môn', ['medication', 'verification', 'knowledge', 'risk']],
  ['Quyết định', ['orchestrator']],
  ['Hành động', ['emergency', 'followup', 'summary', 'monitoring']],
]
const SHADOW = { phobert: 'PhoBERT', xlmr: 'XLM-R' }
const SHADOW_IDLE = {
  ok: 'Chờ lượt nói tiếp theo',
  partial: 'Chờ lượt nói tiếp theo',
  offline: 'Mất kết nối, cuộc gọi không bị ảnh hưởng',
}
const STATUS = {
  running: ['run', 'Đang chạy'],
  done: ['good', 'Hoàn thành'],
  watching: ['good', 'Đang giám sát'],
  alert: ['bad', 'Phát hiện nguy cơ'],
  pending: ['warn', 'Chờ xử lý'],
  fallback: ['warn', 'Dùng dự phòng'],
  error: ['bad', 'Gặp lỗi'],
  waiting: ['idle', 'Đang chờ'],
  skipped: ['idle', 'Không cần chạy'],
}
const ALERT = {
  conversation: ['bad', 'Nghi tình huống khẩn'],
  consistency: ['warn', 'Có mâu thuẫn'],
  summary: ['warn', 'Cần kiểm tra lại'],
  monitoring: ['bad', 'Mất liên lạc'],
}
const MODE = { api: 'API thật', local: 'Nội bộ', fallback: 'Dự phòng', shadow: 'Shadow Mode' }
const KIND = { start: 'Mở phiên', signal: 'Tín hiệu', end: 'Kết thúc' }
// Trong một lượt, một Agent có thể chạy nhiều bước. Bước đáng chú ý nhất đại diện cho cả lượt.
const WEIGHT = ['error', 'alert', 'fallback', 'pending', 'watching', 'done']
const BEAT = 450

// session trống nghĩa là luôn theo phiên mới nhất. live là lượt đang chạy, nhận qua kênh trực tiếp.
export const agentsView = { session: '', run: '', live: null, replay: null }

const stateTag = ([tone, label]) => `<span class="state ${tone}"><i></i>${label}</span>`
const stateOf = (key, step) =>
  step.status === 'alert' && key === 'risk'
    ? ['bad', step.decision]
    : (step.status === 'alert' && ALERT[key]) || STATUS[step.status]
const nameOfRun = (r) => (r.kind === 'turn' ? 'Lượt ' + r.turn : KIND[r.kind])
const bySteps = (run) => [...run.steps].sort((a, b) => a.from - b.from)
const endOf = (s) => s.from + s.ms

// Các khung hình khi phát lại: mỗi khung là lúc một bước bắt đầu, bước chạy chồng thời gian sáng cùng lúc.
export function framesOf(run) {
  const steps = bySteps(run)
  const frames = steps.map((now, i) => ({
    running: steps.filter((s, j) => j === i || (j < i && endOf(s) > now.from)).map((s) => s.key),
    done: steps.filter((s, j) => j < i && endOf(s) <= now.from),
  }))
  return [...frames, { running: [], done: steps }]
}
// Trạng thái từng Agent tại một thời điểm của phiên.
export function nodesAt(agents, runs, run, { running = [], done = run?.steps || [] } = {}) {
  const earlier = runs.filter((r) => run && r.seq < run.seq).flatMap((r) => r.steps)
  const live = run && (running.length || run === agentsView.live)
  return new Map(
    [...agents.map((a) => a.key), ...Object.keys(SHADOW)].map((key) => {
      const own = done.filter((s) => s.key === key)
      if (running.includes(key)) return [key, { status: 'running', decision: 'Đang xử lý' }]
      if (own.length) {
        const main = WEIGHT.map((w) => own.findLast((s) => s.status === w)).find(Boolean) || own[0]
        return [key, { ...main, ms: own.reduce((sum, s) => sum + s.ms, 0), ran: true }]
      }
      // Giám sát cuộc gọi và ca đang chờ kéo dài qua nhiều lượt.
      const kept = earlier.findLast((s) => s.key === key)
      if (kept && ['watching', 'pending'].includes(kept.status)) return [key, { ...kept, ms: null }]
      const idle = agents.find((a) => a.key === key)?.idle
      if (!idle) return [key, null]
      if (!run) return [key, { status: 'waiting', decision: 'Chưa có cuộc gọi' }]
      if (live) return [key, { status: 'waiting', decision: 'Chưa tới lượt' }]
      return [key, { status: idle.status, decision: idle.text }]
    }),
  )
}

function shown(data) {
  const { runs } = data
  if (agentsView.live) return { run: agentsView.live, frame: { running: [...agentsView.live.running], done: agentsView.live.steps } } // prettier-ignore
  const replay = agentsView.replay
  if (replay) {
    const run = runs.find((r) => r.id === replay.run)
    if (run) return { run, frame: framesOf(run)[replay.frame] }
    agentsView.replay = null
  }
  // Mặc định xem lượt nói gần nhất, vì tín hiệu kết thúc chỉ có một hai bước.
  const run = runs.find((r) => r.id === agentsView.run) || runs.findLast((r) => r.kind === 'turn') || runs.at(-1) // prettier-ignore
  return { run, frame: undefined }
}

export function renderAgentsPage(data, helpers) {
  const { btn, icon, esc, time } = helpers
  const { sessions, session } = data
  const label = (s) =>
    `${s.id.slice(0, 6).toUpperCase()} · ${time(s.at)} · ${s.turns} lượt · ${esc(s.outcome)}`
  const listed = sessions.some((s) => s.id === session)
  return `<div class="agents-page"><div id="agent-sync">${syncNote(data.sync, helpers)}</div>
    ${tabBar(
      'agents',
      [
        ['Luồng Agent', session ? `${sessions.length} phiên gần đây` : 'Chưa có phiên nào'],
        ['Trạng thái từng Agent', `${data.agents.length} Agent, khai báo và số liệu`],
      ],
      'Các phần của Giám sát Multi-Agent',
    )}
    ${tabPane(
      'agents',
      0,
      `<section class="card box dark" aria-label="Sơ đồ Agent">
      <div class="box-head"><h2>Luồng Agent</h2><div id="agent-now" role="status"></div></div>
      <div class="detail-body">
        ${
          session
            ? `<div class="agent-tools">
          <label>Phiên gọi<select id="agent-session"><option value="">Luôn theo phiên mới nhất</option>${sessions
            .map(
              (s) =>
                `<option value="${s.id}" ${agentsView.session === s.id ? 'selected' : ''}>${label(s)}</option>`,
            )
            .join(
              '',
            )}${agentsView.session && !listed ? `<option value="${esc(session)}" selected>Phiên cũ hơn</option>` : ''}</select></label>
          <div id="agent-controls"></div></div>`
            : `<p class="agent-empty">${icon('PhoneCall', 18)} Chưa có phiên nào. Gọi thử ở <a href="/patient" target="_blank" rel="noopener">màn hình người bệnh</a>, sơ đồ sẽ sáng theo từng bước.</p>`
        }
        <div id="agent-map"></div>
        <p class="hint">${icon('CircleHelp', 15)} Đèn được làm chậm để kịp nhìn, số mili giây là thời gian thật. Gặp dấu hiệu khẩn, A3 chuyển thẳng tới A0 và A11 mở ca, không chờ A2, A5 hay dịch vụ ngoài.</p>
      </div></section>
    <section class="card box" aria-label="Dòng thời gian" ${session ? '' : 'hidden'}>
      <div class="box-head"><h2>Dòng thời gian của lượt</h2><small id="agent-total"></small></div>
      <div class="detail-body" id="agent-time"></div></section>
    ${session ? historyCard(data, helpers) : ''}`,
    )}
    ${tabPane(
      'agents',
      1,
      `<section class="card box" aria-label="Trạng thái Agent">
      <div class="box-head"><h2>Trạng thái từng Agent</h2><small id="agent-scope"></small></div>
      <div class="detail-body"><table class="time-table agent-table"><thead><tr><th>Agent</th><th>Trạng thái</th><th>Công nghệ</th><th>Nguồn</th><th>Độ trễ</th></tr></thead><tbody id="agent-rows"></tbody></table></div></section>
    ${healthCard(data, helpers)}
    ${registryCard(data, helpers)}`,
    )}
  </div>`
}

// Báo rõ khi lịch sử chưa lưu xong, để không ai tưởng bản đang xem đã đủ và bền.
function syncNote(sync, { icon, btn, time }) {
  if (!sync || sync.ok) return ''
  const parts = []
  if (sync.waiting)
    parts.push(
      `${sync.waiting} lượt đang giữ tạm trong bộ nhớ${sync.since ? ' từ ' + time(sync.since) : ''}. ${
        sync.retryAt
          ? 'Hệ thống sẽ tự thử lại.'
          : 'Đã thử nhiều lần không được nên tạm ngừng tự thử.'
      } Tắt máy chủ trước khi lưu xong thì các lượt này mất.`,
    )
  if (sync.lost) parts.push(`${sync.lost} lượt cũ đã bị bỏ vì hàng chờ đầy.`)
  return `<section class="card agent-sync" role="alert">${icon('TriangleAlert', 20)}<div><b>${
    sync.waiting ? 'Lịch sử Agent chưa đồng bộ' : 'Lịch sử Agent bị thiếu'
  }</b><p>${parts.join(' ')} Cuộc gọi và hồ sơ người bệnh được lưu riêng, không nằm trong hàng chờ này.</p></div>${
    sync.waiting ? btn('agent-sync', 'Thử lưu lại', 'RefreshCw', 'btn') : ''
  }</section>`
}

// Chỉ vẽ lại phần đổi theo thời gian, để nút đang bấm không mất tiêu điểm.
export function paintAgents(root, data, helpers) {
  const at = (id) => root.querySelector('#' + id)
  if (!at('agent-map')) return
  const { run, frame } = shown(data)
  const nodes = nodesAt(data.agents, run?.session === data.session ? data.runs : [], run, frame)
  const { replay, live } = agentsView
  const put = (id, html) => {
    const el = at(id)
    if (el && el.innerHTML !== html) el.innerHTML = html
  }
  // Chỉ vẽ lại khi trạng thái đổi, để nút đang bấm không mất tiêu điểm.
  const note = JSON.stringify(data.sync)
  if (at('agent-sync') && at('agent-sync').dataset.state !== note) {
    at('agent-sync').dataset.state = note
    at('agent-sync').innerHTML = syncNote(data.sync, helpers)
  }
  put(
    'agent-now',
    live
      ? stateTag(['run', `Đang chạy trực tiếp: ${nameOfRun(live).toLowerCase()}`])
      : replay
        ? stateTag(['run', `${replay.on ? 'Đang phát lại' : 'Tạm dừng'}: ${nameOfRun(run).toLowerCase()}`]) // prettier-ignore
        : run
          ? `<span>${nameOfRun(run)} · ${helpers.time(run.at)} · <b>${helpers.esc(run.outcome)}</b></span>`
          : '',
  )
  controls(at('agent-controls'), helpers)
  put('agent-map', mapHtml(data, nodes, helpers))
  root.querySelector('.agent-tools + #agent-map') ||
    (root.querySelector('.agent-empty').hidden = Boolean(live))
  put('agent-rows', rowsHtml(data, nodes, helpers))
  put('agent-scope', run ? nameOfRun(run) : 'Chưa có cuộc gọi')
  if (run && !live) {
    put('agent-total', run.kind === 'turn' ? `Trả lời sau ${formatMs(run.ms)}` : '')
    put('agent-time', timeHtml(data, run, helpers))
  }
}

// Nút giữ nguyên phần tử khi đổi nhãn, để bàn phím không mất vị trí lúc đang phát.
function controls(el, { btn }) {
  if (!el) return
  const on = agentsView.replay?.on
  if (!el.children.length)
    el.innerHTML =
      btn('agent-step', 'Lượt trước', 'ChevronLeft', 'btn', '-1') +
      btn('agent-play', 'Phát lại phiên', 'Play', 'btn primary') +
      btn('agent-step', 'Lượt sau', 'ChevronRight', 'btn', '1')
  const state = on ? 'on' : agentsView.replay ? 'paused' : 'off'
  const play = el.children[1]
  if (play.dataset.state === state) return
  const box = document.createElement('div')
  box.innerHTML = btn('agent-play', { on: 'Tạm dừng', paused: 'Phát tiếp', off: 'Phát lại phiên' }[state], on ? 'Pause' : 'Play', 'btn primary') // prettier-ignore
  play.innerHTML = box.firstElementChild.innerHTML
  play.dataset.state = state
}

function mapHtml({ agents, shadow }, nodes, { esc, icon }) {
  const card = (key) => {
    const a = agents.find((x) => x.key === key)
    const n = nodes.get(key)
    return `<li class="agent-node" data-agent="${key}" data-status="${n.status}" data-mode="${n.ran ? n.mode : ''}">
      <b><span>${a.code}</span> ${esc(a.name)}</b>${stateTag(stateOf(key, n))}
      <small>${esc(n.decision)}</small>${n.ran ? `<em>${MODE[n.mode]} · ${formatMs(n.ms)}</em>` : ''}</li>`
  }
  const model = (key) => {
    const n = nodes.get(key)
    return `<li class="agent-node shadow" data-agent="${key}" data-status="${n?.status || 'waiting'}"><b>${SHADOW[key]}</b>${
      n?.status === 'running' || n?.ran
        ? `${stateTag(STATUS[n.status])}<small>${esc(n.decision)}</small>${n.ran ? `<em>${formatMs(n.ms)}</em>` : ''}`
        : `${stateTag(['idle', shadow.state === 'offline' ? 'Mất kết nối' : SHADOW_IDLE[shadow.state] ? 'Đang chờ' : 'Đang tắt'])}<small>${SHADOW_IDLE[shadow.state] || 'Cuộc gọi chạy bằng bộ luật như bình thường'}</small>`
    }</li>`
  }
  return `<ol class="agent-lanes">${LANES.map(
    ([title, keys], i) => `<li><h3>${i + 1}. ${title}</h3><ul>${keys.map(card).join('')}</ul></li>`,
  ).join('')}</ol>
  <div class="agent-shadow"><div><h3>${icon('Eye', 16)} Đối chiếu, Shadow Mode</h3><p>Chạy sau khi người bệnh đã nhận câu trả lời. Không đổi câu trả lời, không hạ cảnh báo.</p></div><ul>${Object.keys(SHADOW).map(model).join('')}</ul></div>`
}

function rowsHtml({ agents, shadow }, nodes, { esc }) {
  const line = (key, name, n, tool, note = '') =>
    `<tr data-row="${key}"><th scope="row">${name}${note}</th><td data-label="Trạng thái">${stateTag(stateOf(key, n))}<small>${esc(n.decision)}${n.cause ? ' · Lỗi: ' + esc(n.cause) : ''}</small></td><td data-label="Công nghệ">${esc(n.tool || tool)}</td><td data-label="Nguồn">${n.ran ? `<span class="agent-mode ${n.mode}">${MODE[n.mode]}</span>` : '—'}</td><td data-label="Độ trễ">${n.ran ? formatMs(n.ms) : '—'}</td></tr>`
  return (
    agents
      .map((a) => line(a.key, `${a.code} ${esc(a.name)}`, nodes.get(a.key), a.tools[0]))
      .join('') +
    Object.entries(SHADOW)
      .map(([key, name]) => {
        const n = nodes.get(key) || {
          status: shadow.state === 'offline' ? 'error' : 'waiting',
          decision: SHADOW_IDLE[shadow.state] || 'Chưa bật dịch vụ mô hình',
        }
        return line(key, name, n, 'Mô hình trên CPU', '<small>Shadow Mode</small>')
      })
      .join('')
  )
}

// Vì sao lượt này đi theo hướng đó: ai báo động, A0 chọn gì, theo quy tắc nào và đã gỡ bất đồng nào.
function whyHtml(agents, run, esc) {
  const verdict = run.steps.find((s) => s.key === 'orchestrator')
  if (!verdict) return ''
  const fact = (name, value, tone = '') =>
    `<div${tone && ` class="${tone}"`}><dt>${name}</dt><dd>${value}</dd></div>`
  const named = (mode) => [...new Set(run.steps.filter((s) => s.mode === mode).map((s) => (mode === 'api' ? s.tool : titleOf(agents, s.key))))] // prettier-ignore
  const spare = named('fallback')
  const picked = run.steps.find((s) => s.key === 'conversation')?.picked
  return `<dl class="agent-why">
    ${fact('Mã vết và mã phiên', `<code>${esc(run.id.slice(0, 8))}</code> thuộc phiên <code>${esc(run.session.slice(0, 8))}</code>`)}
    ${fact('Bắt đầu và kết thúc', `${clock(run.at)} đến ${clock(run.at + run.ms)}, ${formatMs(run.ms)}`)}
    ${fact('Dịch vụ VNPT để hiểu ý', esc(named('api').join(', ')) || 'Không gọi, bộ luật đủ để trả lời')}
    ${picked ? fact('Hai nguồn hiểu ý', `${esc(fusionLine(picked))} ${esc(HOW_LINES[picked.how] || '')}`, picked.how === 'alarm' ? 'bad' : '') : ''}
    ${fact('Lỗi và dự phòng', spare.length ? esc(spare.join(', ')) + ' dùng phương án dự phòng' : 'Không có', spare.length ? 'warn' : '')}
    ${fact('Đầu vào đã che', esc((run.input || ['Chưa ghi']).join(', ')))}
    ${fact('Agent phát hiện cảnh báo', run.alarm ? esc(titleOf(agents, run.alarm)) : 'Không có', run.alarm ? 'bad' : '')}
    ${fact('A0 quyết định', `<b>${esc(verdict.decision)}</b>, theo đề xuất của ${esc(titleOf(agents, verdict.by) || 'bộ luật')}`, verdict.status === 'alert' ? 'bad' : '')}
    ${fact('Quy tắc và bằng chứng', `<ul>${verdict.basis.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`)}
    ${fact('Bất đồng đã xử lý', verdict.conflicts ? `<ul>${verdict.conflicts.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : 'Không có', verdict.conflicts ? 'warn' : '')}
  </dl>`
}
const clock = (ms) =>
  new Date(ms).toLocaleTimeString('vi-VN', { hour12: false }) +
  ',' +
  String(Math.round(ms) % 1000).padStart(3, '0')
const titleOf = (agents, key) => {
  const a = agents.find((x) => x.key === key)
  return a ? `${a.code} ${a.name}` : SHADOW[key]
}
const whenOf = (agents, key) =>
  agents.find((x) => x.key === key)?.when || 'Đối chiếu sau khi đã trả lời'
function timeHtml({ agents, runs }, run, { esc, btn }) {
  const steps = bySteps(run)
  const before = steps.filter((s) => s.from < run.ms)
  const after = steps.filter((s) => s.from >= run.ms)
  const scale = Math.max(run.ms, ...before.map(endOf), 0.1)
  const at = (ms) => ((ms / scale) * 100).toFixed(2) + '%'
  const tone = (s) => ({ alert: 'bad', error: 'bad', fallback: 'warn' })[s.status] || ''
  const row = (s, bar) =>
    `<tr><th scope="row">${esc(titleOf(agents, s.key))}</th><td class="agent-bar">${bar ? `<div aria-hidden="true"><i class="${tone(s)}" style="left:${at(s.from)};width:max(3px,${at(s.ms)})"></i></div>` : '<small>Sau khi đã trả lời</small>'}</td><td data-label="Bắt đầu">${bar ? formatMs(s.from) : '—'}</td><td data-label="Thời gian chạy"><b>${formatMs(s.ms)}</b></td><td data-label="Quyết định">${esc(s.decision)}<small>${esc([MODE[s.mode], ...s.basis].join(' · '))}</small><small>Chạy vì: ${esc(whenOf(agents, s.key))}</small></td></tr>`
  return `${whyHtml(agents, run, esc)}<div class="agent-runs" role="group" aria-label="Chọn lượt">${runs
    .map((r) =>
      btn('agent-run', nameOfRun(r), '', 'subtab' + (r.id === run.id ? ' active' : ''), r.id),
    )
    .join('')}</div>
  <table class="time-table agent-time"><thead><tr><th>Agent</th><th>Từ 0 tới ${formatMs(scale)}</th><th>Bắt đầu</th><th>Thời gian chạy</th><th>Quyết định và căn cứ</th></tr></thead><tbody>${before.map((s) => row(s, true)).join('')}${after.map((s) => row(s, false)).join('')}</tbody></table>`
}

function historyCard({ agents, runs }, { esc, time, icon }) {
  const weighty = (s) => s.status !== 'done' || ['conversation', 'knowledge'].includes(s.key)
  const rows = runs
    .filter((r) => r.kind !== 'start')
    .map((r) => {
      const main = bySteps(r).filter((s) => weighty(s) && s.status !== 'watching')
      return `<li><div><b>${nameOfRun(r)}</b><small>${time(r.at)}</small></div><div><b>${esc(r.outcome)}</b>${
        main.length
          ? `<ul>${main.map((s) => `<li><span>${esc(titleOf(agents, s.key))}:</span> ${esc(s.decision)}${s.basis.length ? `<small>Căn cứ: ${esc(s.basis.join(', '))}</small>` : ''}</li>`).join('')}</ul>`
          : ''
      }</div></li>`
    })
  return `<section class="card box" aria-label="Lịch sử quyết định"><div class="box-head"><h2>Lịch sử quyết định</h2><small>Giữ 30 ngày</small></div><div class="detail-body">
    ${rows.length ? `<ol class="agent-history">${rows.join('')}</ol>` : '<p class="agent-empty">Phiên mới mở, chưa có quyết định nào.</p>'}
    <p class="hint">${icon('ShieldCheck', 15)} Không lưu tên, lời nói, tên thuốc hay số đo. Mã phiên là mã ngẫu nhiên, không dò ngược được người bệnh. Bác sĩ xem lời thoại gốc trong hồ sơ.</p></div></section>`
}

// Chất lượng AI theo thời gian: 24 giờ qua so với các lượt trước đó. Ít số liệu thì nói rõ là chưa kết luận.
const HEALTH = {
  ok: ['good', 'Ổn định'],
  worse: ['bad', 'Đang giảm'],
  few: ['idle', 'Chưa đủ số liệu'],
}
const CANARY = {
  ok: 'Ổn định',
  set: 'Vừa đặt mốc',
  changed: 'Nhãn đổi nhiều, cần đo lại đủ bộ',
  worse: 'Đang giảm, cần đo lại đủ bộ',
  broken: 'Tệp kết quả bị hỏng',
}
function healthCard({ health }, { esc, time }) {
  if (!health) return ''
  const rate = ({ n, bad }) => (n ? `${((bad / n) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}% <small>${bad}/${n}</small>` : '—') // prettier-ignore
  const c = health.canary
  return `<section class="card box" id="ai-health" aria-label="Theo dõi chất lượng AI"><div class="box-head"><h2>Theo dõi chất lượng AI</h2>${stateTag(HEALTH[health.status])}</div><div class="detail-body">
    ${health.broken.map((b) => `<p class="agent-alert"><b>${esc(b.name)}</b> bị lỗi ở ${b.n} lượt trong 24 giờ qua. Cuộc gọi đã dùng phương án dự phòng.</p>`).join('')}
    <table class="time-table"><thead><tr><th>Chỉ số, càng thấp càng tốt</th><th>24 giờ qua</th><th>Trước đó</th><th>Kết luận</th></tr></thead><tbody>${health.measures
      .map(
        (m) =>
          `<tr data-health="${m.key}"><th scope="row">${esc(m.name)}</th><td data-label="24 giờ qua">${rate(m.now)}</td><td data-label="Trước đó">${rate(m.before)}</td><td data-label="Kết luận">${stateTag(HEALTH[m.status])}</td></tr>`,
      )
      .join('')}</tbody></table>
    <p class="hint">${c ? `VNPT SmartBot với ${c.total ?? 39} câu canh: <b>${CANARY[c.status] || 'Chưa rõ'}</b>${c.total ? `, đúng ${c.right} câu${c.before == null ? '' : ` (mốc ${c.before})`}, kiểm tra ${time(c.at)}` : ''}.` : 'Chưa kiểm tra VNPT SmartBot bằng bộ câu canh. Chạy npm run monitor:smartbot.'}</p>
    <p class="hint">Chỉ báo giảm khi mỗi bên có từ 30 lượt và chênh từ 5 điểm phần trăm. Đây là dấu hiệu kỹ thuật, không thay cho đánh giá y tế.</p></div></section>`
}
function registryCard({ agents }, { esc }) {
  const list = (items) => items.map(esc).join(', ') || 'Không'
  const fact = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`
  return `<section class="card box" aria-label="Khai báo Agent"><div class="box-head"><h2>Khai báo và số liệu từng Agent</h2><small>Từ các lượt gần đây</small></div><div class="detail-body agent-list">${agents
    .map(
      (
        a,
      ) => `<details id="agent-${a.key}"><summary><b>${a.code} ${esc(a.name)}</b><span>${esc(a.task)}</span><small>${
        a.stats.count ? `P95 ${formatMs(a.stats.p95)}` : 'Chưa chạy'
      }</small></summary><dl>
      ${fact('Khi nào chạy', esc(a.when))}${fact('Phiên bản', esc(a.version))}${fact('Dịch vụ hoặc mô hình', list(a.tools))}
      ${fact('Dữ liệu vào', list(a.input))}${fact('Dữ liệu ra', list(a.output))}
      ${fact('Được đọc', list(a.access.read))}${fact('Được ghi', list(a.access.write))}
      ${fact('Gửi ra ngoài', esc(a.access.sends))}${fact('Thời gian tối đa', formatMs(a.timeoutMs) + (a.cutoff ? ', quá thì dừng chờ và dùng dự phòng' : ', quá thì ghi nhận để theo dõi'))}
      ${fact('Khi lỗi', esc(a.fallback))}
      ${fact('Đã chạy', a.stats.count ? `${a.stats.count} bước, trung vị ${formatMs(a.stats.p50)}, dùng dự phòng ${a.stats.fallback}, quá thời gian ${a.stats.late}` : 'Chưa có số liệu')}
    </dl></details>`,
    )
    .join('')}</div></section>`
}

// Phát lại: trả về false khi đã hết phiên.
export function stepReplay(runs) {
  const r = agentsView.replay
  const i = runs.findIndex((x) => x.id === r?.run)
  if (i < 0) return false
  if (r.frame < framesOf(runs[i]).length - 1) r.frame++
  else if (runs[i + 1]) Object.assign(r, { run: runs[i + 1].id, frame: 0 })
  else return false
  return true
}
export function chooseRun(runs, id) {
  Object.assign(agentsView, { run: id, replay: null, live: null })
  return runs.some((r) => r.id === id)
}
export function moveRun(data, by) {
  const now = shown(data).run
  const i = data.runs.findIndex((r) => r.id === now?.id)
  const next = data.runs[i + by]
  if (next) chooseRun(data.runs, next.id)
}

// Nhận từng bước qua kênh trực tiếp và cho hiện lần lượt, mỗi nhịp một bước.
export function liveAgents({ paint, reload, sync }) {
  let source, timer, later
  const queue = []
  function show(e) {
    let run = agentsView.live
    if (run?.id !== e.run) {
      // Bước đến sau khi đã xem xong lượt đó sẽ có trong dữ liệu tải lại.
      if (e.type === 'finish' || !['turn', 'start'].includes(e.kind)) return
      run = agentsView.live = { id: e.run, session: e.session, seq: Infinity, turn: e.turn, kind: e.kind, at: Date.now(), steps: [], running: new Set() } // prettier-ignore
    }
    if (e.type === 'start') run.running.add(e.key)
    if (e.type === 'step') {
      run.running.delete(e.step.key)
      run.steps.push(e.step)
    }
  }
  function beat() {
    let e
    while ((e = queue.shift())) {
      show(e)
      if (e.type === 'step') break
    }
    // Bị dồn quá nhiều thì bỏ phần trình diễn, dữ liệu tải lại vẫn đủ.
    if (queue.length > 80) queue.length = 0
    if (!queue.length && !agentsView.live?.running.size) {
      clearTimeout(later)
      later = setTimeout(async () => {
        if (queue.length) return
        await reload().catch(() => {})
        if (queue.length) return
        agentsView.live = null
        paint()
      }, 900)
    }
    paint()
    timer = queue.length ? setTimeout(beat, BEAT / 2) : 0
  }
  return (on) => {
    if (on === Boolean(source)) return
    if (!on) {
      source.close()
      source = null
      queue.length = 0
      clearTimeout(timer)
      clearTimeout(later)
      timer = 0
      agentsView.live = null
      return
    }
    source = new EventSource('/api/agents/stream?portal=admin')
    source.onmessage = (m) => {
      const e = JSON.parse(m.data)
      if (e.type === 'sync') return sync(e.sync)
      // Đang phát lại hoặc đang xem một phiên khác thì không chen vào.
      if (agentsView.replay || (agentsView.session && agentsView.session !== e.session)) return
      if (e.type !== 'finish') agentsView.run = ''
      queue.push(e)
      if (!timer) beat()
    }
  }
}
export const REPLAY_BEAT = BEAT

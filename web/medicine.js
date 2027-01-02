// Màn hình An toàn dùng thuốc: lời người bệnh, gợi ý của máy và kết luận của nhân viên y tế đặt riêng.
import { tabBar, tabPane } from './frame.js'

const STATE = {
  HIGH_RISK_CONFLICT: ['bad', 'Khác đơn, tên dễ nhầm'],
  MISMATCH: ['bad', 'Khác đơn'],
  AMBIGUOUS: ['warn', 'Chưa rõ tên'],
  UNVERIFIED: ['idle', 'Chưa xác minh được'],
  MATCHED: ['good', 'Khớp đơn'],
}
const WORK = { open: 'Chờ nhận', taken: 'Đang xử lý', verified: 'Đã xác minh' }
const VERDICTS = {
  correct: 'Đúng thuốc trong đơn',
  misheard: 'Máy nghe nhầm tên',
  different: 'Đang dùng thuốc khác đơn',
  allowed: 'Thuốc khác, bác sĩ đã biết',
  unknown: 'Chưa xác định được',
}
const SEND_TO = { doctor: 'bác sĩ', pharmacist: 'dược sĩ' }
const ACTION = {
  heard: 'Ghi nhận lời người bệnh',
  handoff: 'Máy chuyển nhân viên y tế',
  take: 'Nhận xử lý',
  note: 'Ghi chú',
  send: 'Chuyển',
  verify: 'Kết luận',
}
const tag = (state) => `<span class="state ${STATE[state][0]}"><i></i>${STATE[state][1]}</span>`
const USE = { stopped: 'nói là đã ngừng', not_yet: 'nói là chưa uống', not_taken: 'nói là không uống' } // prettier-ignore
const KIND = { named: 'đã rõ tên,', corrected: 'người bệnh sửa lời,', added: 'bổ sung,' }
const num = (n) => String(n).replace('.', ',')
// Từng thuốc nghe được trong một câu. Số viên và số lần là lời người bệnh, không phải hướng dẫn liều.
const drugList = (drugs, esc) =>
  drugs?.length
    ? `<ul class="med-drugs">${drugs
        .map((d) => {
          const facts = [
            d.mg && num(d.mg) + ' mg',
            d.count && num(d.count) + ' viên',
            d.perDay && num(d.perDay) + ' lần mỗi ngày',
            USE[d.use] || (d.taken === false && 'nói là không uống'),
            d.other && 'của người khác',
          ].filter(Boolean)
          return `<li><b>${esc(d.name || '“' + d.heard + '”')}</b>${tag(d.state)}${facts.length ? `<small>${facts.join(' · ')}</small>` : ''}</li>`
        })
        .join('')}</ul>`
    : ''
// Sổ thuốc của cả cuộc gọi: mỗi thuốc một dòng, kèm lượt nói và lời đã sửa.
const label = (x) => [x.name || 'chưa rõ tên', x.mg && num(x.mg) + ' mg'].filter(Boolean).join(' ')
const nth = (turns, at) => turns.slice(0, at).filter((t) => t.by === 'user').length
function ledger(c, esc) {
  if (!c.medications?.length) return ''
  return `<h3>Các thuốc nghe được trong cuộc gọi</h3><ul class="med-drugs med-ledger">${c.medications
    .map((m) => {
      const facts = [
        m.mg && num(m.mg) + ' mg',
        m.count && num(m.count) + ' viên',
        m.perDay && num(m.perDay) + ' lần mỗi ngày',
        USE[m.use],
        m.owner === 'other' && 'của người khác',
        'nghe ở lượt ' + nth(c.turns, m.sourceTurn),
      ].filter(Boolean)
      const past = m.history.map((h) => `<small>Lượt ${nth(c.turns, h.turn)}: ${KIND[h.kind]} “${esc(label(h.before))}” thành “${esc(label(h.after))}”</small>`).join('') // prettier-ignore
      return `<li><b>${esc(m.name || (m.heard ? '“' + m.heard + '”' : 'Thuốc chưa rõ tên'))}</b>${tag(m.verification)}<small>${facts.join(' · ')}</small>${past}</li>`
    })
    .join(
      '',
    )}</ul>${c.requiresReview ? '<p class="hint">Còn thuốc cần nhân viên y tế kiểm tra.</p>' : ''}`
}
const guess = (ai) => (ai.name ? `${ai.name} (${ai.active})` : 'Không đoán được')

function card(row, { esc, when }) {
  return `<button type="button" class="med-card" data-do="medcheck" data-id="${row.id}">
    <span class="med-top"><b>${row.code}</b><span>${esc(row.name)}</span>${tag(row.ai.state)}</span>
    ${row.quotes.map((q) => `<q>${esc(q.text)}</q>`).join('')}
    <span class="med-facts"><span><small>Trong đơn</small>${esc(row.prescribed)}</span>
      <span><small>Máy gợi ý</small>${esc(guess(row.ai))}</span>
      <span><small>Đã hỏi lại</small>${row.asked} lần</span>
      <span><small>${WORK[row.status]}</small>${esc(row.owner || (row.sentTo ? 'Chuyển ' + SEND_TO[row.sentTo] : 'Chưa có người nhận'))}</span>
      <span><small>Lúc</small>${when(row.at)}</span></span>
  </button>`
}
const bars = (items, label, esc) => {
  const top = Math.max(1, ...items.map((x) => x.n))
  return items.length
    ? `<ul class="med-bars">${items.map((x) => `<li><span>${esc(label(x))}</span><i style="width:${(100 * x.n) / top}%"></i><b>${x.n}</b></li>`).join('')}</ul>`
    : '<p class="hint">Chưa có dữ liệu.</p>'
}

export function renderMedicinePage(ctx, helpers) {
  const { esc } = helpers
  const todo = ctx.rows.filter((r) => r.status !== 'verified')
  const done = ctx.rows.filter((r) => r.status === 'verified')
  const conflict = todo.filter((r) => ['HIGH_RISK_CONFLICT', 'MISMATCH'].includes(r.ai.state))
  const list = (rows, none) =>
    rows.length
      ? `<div class="med-list">${rows.map((r) => card(r, helpers)).join('')}</div>`
      : `<div class="empty">${none}</div>`
  return `${tabBar(
    'medsafe',
    [
      ['Cần kiểm tra', `${todo.length} việc, ${conflict.length} khác đơn`],
      ['Đã xác minh', `${done.length} việc`],
      ['Thống kê', 'Tên hay bị nghe nhầm'],
    ],
    'Các phần của An toàn dùng thuốc',
  )}
  <p class="hint">Máy chỉ gợi ý tên thuốc. Đơn thuốc không tự thay đổi, kết luận do nhân viên y tế ghi.</p>
  ${tabPane('medsafe', 0, list(todo, 'Không còn việc cần kiểm tra'))}
  ${tabPane('medsafe', 1, list(done, 'Chưa có kết luận nào'))}
  ${tabPane(
    'medsafe',
    2,
    `<div class="duo"><section class="card box"><h2>Tên thuốc hay bị nghe nhầm</h2>
      <p class="hint">Chỉ đếm khi nhân viên y tế đã kết luận là máy nghe nhầm.</p>${bars(ctx.misheard, (x) => `${x.prescribed} → “${x.heard || 'không rõ'}”`, esc)}</section>
    <section class="card box"><h2>Thuốc hay phải hỏi lại</h2>
      <p class="hint">Theo thuốc trong đơn của người bệnh.</p>${bars(ctx.unclear, (x) => x.prescribed, esc)}</section></div>
    <section class="card box"><h2>Kết quả đối chiếu</h2><div class="med-facts">${Object.keys(STATE)
      .map((k) => `<span>${tag(k)}<b>${ctx.count[k] || 0}</b></span>`)
      .join('')}</div></section>`,
  )}`
}

// Bảng chi tiết của một lần đối chiếu. canReview: bác sĩ, được nghe ghi âm và ghi kết luận.
export function medicineDetail(c, { esc, icon, btn, when, canReview }) {
  const { ai, staff } = c
  const open = c.status !== 'verified'
  const clip = new Map(c.clips.map((x) => [x.turnIndex, x.clipId]))
  return `<div class="med-detail">
    <div class="between"><b>${c.code} · ${esc(c.name)}</b>${tag(ai.state)}</div>
    <h3>Người bệnh nói nguyên văn</h3>
    ${c.quotes.map((q) => `<blockquote>${esc(q.text)}<small>${when(q.at)}${q.strength ? ' · Hàm lượng nghe được: ' + esc(String(q.strength).replace('.', ',')) + ' mg' : ''}</small>${drugList(q.drugs || q.names, esc)}${canReview && clip.has(q.turn) ? `<button type="button" class="d3-pill" data-do="playclip" data-id="${esc(clip.get(q.turn))}">${icon('Volume2', 14)} Nghe lại</button>` : ''}</blockquote>`).join('')}
    ${ledger(c, esc)}
    <div class="med-two">
      <section><h3>Thuốc trong đơn</h3><p><b>${esc(c.prescribed)}</b></p></section>
      <section><h3>Máy gợi ý</h3><p><b>${esc(guess(ai))}</b></p><small>${esc(ai.reason)} · đã hỏi lại ${c.asked} lần</small>
        ${ai.candidates.length > 1 ? `<small>Các tên gần giống: ${ai.candidates.map((x) => esc(x.name)).join(', ')}</small>` : ''}
        ${ai.lasa ? `<small>Cặp dễ nhầm ${esc(ai.lasa.a.name)} và ${esc(ai.lasa.b.name)}. Nguồn: ${ai.lasa.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join('; ')}</small>` : ''}</section>
      <section><h3>Nhân viên y tế kết luận</h3>${staff ? `<p><b>${esc(staff.label)}</b>${staff.name ? ' · ' + esc(staff.name) : ''}</p><small>${esc(staff.note)}</small><small>${esc(staff.by)} · ${when(staff.at)}</small>` : '<p>Chưa có</p>'}</section>
    </div>
    ${
      open
        ? `<div class="med-actions">${c.status === 'open' ? btn('med-take', 'Nhận xử lý', 'UserRoundCheck', 'btn primary', c.id) : `<span>Đang xử lý: <b>${esc(c.owner)}</b></span>`}
      ${btn('med-doctor', 'Chuyển bác sĩ', 'Stethoscope', 'btn', c.id)}${btn('med-pharmacist', 'Chuyển dược sĩ', 'Pill', 'btn', c.id)}</div>`
        : ''
    }
    <form id="med-form" data-id="${c.id}">
      ${
        canReview
          ? `<label>Kết quả xác minh<select name="verdict"><option value="">Chỉ ghi chú, chưa kết luận</option>${Object.entries(
              VERDICTS,
            )
              .map(([k, v]) => `<option value="${k}">${v}</option>`)
              .join('')}</select></label>
      <label>Tên thuốc đọc được trên hộp (nếu có)<input name="name" maxlength="80" autocomplete="off"></label>`
          : ''
      }
      <label>Ghi chú<textarea name="note" rows="2" maxlength="500" required placeholder="Ví dụ: gọi lại, người nhà đọc nhãn hộp"></textarea></label>
      <button class="btn primary">Lưu</button></form>
    <details><summary>Hội thoại của cuộc gọi</summary><div class="med-talk">${c.turns.map((t) => `<p class="${t.by === 'bot' ? 'bot' : 'user'}"><b>${t.by === 'bot' ? 'Trợ lý' : 'Người bệnh'}</b> ${esc(t.text)}</p>`).join('')}</div></details>
    <details><summary>Lịch sử thay đổi</summary><ol class="med-log">${c.log.map((e) => `<li><b>${ACTION[e.action]}</b> ${esc(e.action === 'heard' ? STATE[e.note][1] : e.note)}<small>${esc(e.actor)} · ${when(e.at)}</small></li>`).join('')}</ol></details>
  </div>`
}

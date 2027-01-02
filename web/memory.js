// Điều AI ghi nhớ về một người bệnh. Mỗi dòng dẫn về đúng cuộc gọi, câu nói và thời điểm.
const STATUS = {
  symptom: { open: 'Chưa hết', improving: 'Đã đỡ', resolved: 'Đã hết' },
  instruction: { open: 'Đang áp dụng', improving: 'Đang áp dụng', resolved: 'Đã xong' },
  other: { open: 'Cần theo dõi', improving: 'Đang tốt lên', resolved: 'Đã ổn', noted: 'Ghi nhận' },
}
const KINDS = {
  symptom: 'Triệu chứng',
  medicine: 'Dùng thuốc',
  vital: 'Số đo',
  appointment: 'Lịch khám',
  instruction: 'Chỉ dẫn của bác sĩ',
  note: 'Ghi chú của bác sĩ',
}
const ACTIONS = {
  new: 'Ghi nhận lần đầu',
  update: 'Cập nhật',
  again: 'Tái phát',
  answer: 'Người bệnh trả lời',
  edit: 'Bác sĩ sửa',
  remove: 'Bác sĩ bỏ',
}
const ADDRESSES = ['ông', 'bà', 'bác', 'cô', 'chú', 'anh', 'chị']
const statusOf = (r) => (STATUS[r.kind] || STATUS.other)[r.status] || STATUS.other[r.status]

// Các dòng nguồn đang mở, để màn hình tự cập nhật không đóng lại phần bác sĩ đang đọc.
export const openSources = new Set()

function sourceLine(r, { esc, when, btn }) {
  const from = r.callId
    ? btn(
        'memory-source',
        `Cuộc gọi #${r.callId}, lượt ${r.turn}`,
        '',
        'link',
        `${r.callId}-${r.turn}`,
      )
    : esc(r.actor || 'Bác sĩ')
  return `<li><time>${when(r.at)}</time><div><b>${ACTIONS[r.action]}</b> · ${esc(r.text)} · ${statusOf(r)}
    ${r.quote ? `<q>${esc(r.quote)}</q>` : ''}<small>${from}</small></div></li>`
}
function row(r, h) {
  const { esc, when, btn } = h
  const history = r.history.map((x) => ({ ...x, kind: r.kind }))
  const said = history.find((x) => x.quote)
  return `<li class="memory-row memory-${esc(r.status)}">
    <div class="between"><b>${esc(r.text)}</b><span class="memory-status">${statusOf(r)}</span></div>
    ${said ? `<q>${esc(said.quote)}</q>` : ''}
    <small>${KINDS[r.kind]} · ghi nhận ${when(r.at)}${history.length > 1 ? ` · cập nhật ${when(history[0].at)}` : ''}</small>
    <div class="memory-foot">
      <details class="memory-source" data-memory="${r.id}" ${openSources.has(r.id) ? 'open' : ''}><summary>Nguồn và lịch sử (${history.length})</summary><ol>${history.map((x) => sourceLine(x, h)).join('')}</ol></details>
      ${btn('memory-edit', 'Sửa', '', 'link', r.id)}
    </div>
  </li>`
}
const WEEK = 7 * 86400000
const dayOf = (at) => Math.floor((at + 7 * 3600000) / 86400000)
const SINCE = { improving: 'Đỡ ', resolved: 'Hết ' }
// Lần kể mới nhất về một triệu chứng, đi cùng lần kể trước đó ở một cuộc gọi khác.
export function lastPair(items, now) {
  return items
    .filter((r) => r.kind === 'symptom')
    .map((r) => r.history.filter((x) => x.callId && x.quote))
    .map(([last, ...older]) => [older.find((x) => x.callId !== last.callId), last])
    .filter(([before, last]) => before && now - last.at < WEEK)
    .sort((a, b) => b[1].at - a[1].at)[0]
}
// Ca khẩn đang mở đứng trước, rồi lời kể hôm trước cạnh lời kể hôm nay.
export function storyRow({ memory, report, cases }, ownerOf, h, now = Date.now()) {
  const { esc, btn, time, short, code } = h
  const urgent = cases.find((c) => c.priority === 0 && c.status !== 'closed')
  const pair = lastPair(memory?.items || [], now) || []
  if (!urgent && !pair.length) return ''
  const day = (at) =>
    ['Hôm nay', 'Hôm qua', 'Hôm kia'][dayOf(now) - dayOf(at)] || 'Ngày ' + short(at)
  const proof = (x) => btn('memory-source', 'Xem bằng chứng', '', 'link', `${x.callId}-${x.turn}`)
  const told = (x) => {
    const name = SINCE[x.status]
      ? SINCE[x.status] + x.text[0].toLowerCase() + x.text.slice(1)
      : x.text
    return `<li><b>${day(x.at)} · ${esc(name)}</b><div><q>${esc(x.quote)}</q>${proof(x)}</div></li>`
  }
  const event = (c) => {
    const turn = report?.current?.items
      .find((i) => i.id === 'case:' + c.id)
      ?.refs.find((r) => r.type === 'turn')
    const owner = ownerOf(c)
    const taken = owner ? esc(owner) + ' đã tiếp nhận' : 'Đã có người nhận'
    return `<li class="story-new"><b>${day(c.created)} ${time(c.created)} · ${esc(c.issue)}</b>
      <div>${c.quote ? `<q>${esc(c.quote)}</q>` : ''}${turn ? proof(turn) : btn('timeline', 'Xem nhật ký ca', '', 'link', c.id)}</div>
      <span>${c.status === 'new' ? `Chưa có người nhận · ${code(c.id)} đang mở` : `${taken} · ${code(c.id)} vẫn đang mở`}</span></li>`
  }
  return `<ol class="story" aria-label="Diễn biến mới nhất">${urgent ? event(urgent) : ''}${pair.map(told).join('')}</ol>`
}
// Chín mục mà mọi Agent cùng đọc trong cuộc gọi. Bác sĩ thấy đúng những gì AI đang dựa vào.
export function boardCard(b, { esc, when }) {
  if (!b) return ''
  const list = (items, show) =>
    items.length ? `<ul>${items.map((x) => `<li>${show(x)}</li>`).join('')}</ul>` : '<span class="muted">Không có</span>' // prettier-ignore
  const from = (x) => (x.callId ? ` <small>cuộc gọi #${x.callId}, lượt ${x.turn}</small>` : '')
  const row = (name, html, tone = '') => `<div${tone && ` class="${tone}"`}><dt>${name}</dt><dd>${html}</dd></div>` // prettier-ignore
  return `<section class="card board" aria-label="Trí nhớ chung của các Agent"><div class="panel-title"><h2>Trí nhớ chung của các Agent</h2><small>Đọc trực tiếp từ hồ sơ và cuộc gọi</small></div><dl class="detail-body">
    ${row('Người bệnh', `${esc(b.patient.age)} tuổi, ${esc(b.patient.sex || 'chưa rõ giới tính')}`)}
    ${row('Bệnh nền', list(b.conditions, esc))}
    ${row(
      'Thuốc đang dùng',
      list(
        b.medicines,
        (m) => esc(m.text) + (m.daily ? ` <small>${esc(m.daily)} viên mỗi ngày</small>` : from(m)),
      ),
    )}
    ${row(
      'Triệu chứng hiện tại',
      list(
        b.current,
        (m) => esc(m.text) + (m.status === 'improving' ? ' <small>đang đỡ</small>' : '') + from(m),
      ),
    )}
    ${row(
      'Triệu chứng đã hết',
      list(b.history, (m) => esc(m.text) + ` <small>${when(m.at)}</small>`),
    )}
    ${row('Mức nguy cơ', esc(b.risk.label) + (b.risk.since ? ` <small>từ ${when(b.risk.since)}</small>` : ''))}
    ${row(
      'Đã hỏi trong cuộc gọi gần nhất',
      list(b.asked, (m) => esc(m.text)),
    )}
    ${row(
      'Chưa xác nhận',
      list(b.unconfirmed, (m) => esc(m.text) + from(m)),
      b.unconfirmed.length ? 'warn' : '',
    )}
    ${row(
      'Việc đang chờ',
      list(
        b.pending,
        (m) =>
          esc(m.text) +
          (m.caseId
            ? ` <small>${m.priority === 0 ? 'khẩn, ' : ''}${m.taken ? 'đã có người nhận' : 'chưa có người nhận'}</small>`
            : ` <small>${when(m.at)}</small>`),
      ),
      b.pending.some((m) => m.priority === 0) ? 'bad' : '',
    )}
  </dl></section>`
}
export function memoryCard(m, person, h) {
  if (!m) return ''
  const { esc, btn, when } = h
  const live = (r) => ['open', 'improving'].includes(r.status)
  const orders = m.items.filter((r) => ['instruction', 'note'].includes(r.kind))
  const told = m.items.filter((r) => !orders.includes(r))
  const group = (title, rows, none = '') =>
    rows.length || none
      ? `<h3>${title}</h3>${rows.length ? `<ul class="memory-list">${rows.map((r) => row(r, h)).join('')}</ul>` : `<p class="hint">${none}</p>`}`
      : ''
  return `<section class="card memory-card" aria-label="Điều AI ghi nhớ">
    <div class="between memory-head"><div><b>Điều AI ghi nhớ</b><small>AI dùng các điều này để hỏi tiếp ở cuộc gọi sau, chỉ sau khi xác minh đúng người bệnh.</small></div>
      <div class="actions">${btn('memory-address', 'Xưng hô: ' + (m.address || 'tự động'), '', 'btn', person)}${btn('memory-add', 'Thêm chỉ dẫn', 'NotebookText', 'btn', person)}</div></div>
    ${group('Chưa giải quyết', told.filter(live), 'Không có vấn đề nào đang chờ hỏi lại.')}
    ${group('Chỉ dẫn và ghi chú của bác sĩ', orders)}
    ${group(
      'Đã ổn và số đo',
      told.filter((r) => !live(r)),
    )}
    ${m.style?.why.length ? `<h3>Cách nói chuyện phù hợp</h3><ul class="memory-style">${m.style.why.map((x) => `<li>${esc(x)}.</li>`).join('')}</ul><p class="hint">Đếm từ ${m.style.calls} cuộc gọi gần đây. Chỉ đổi cách đọc và cách chờ, không đổi câu hỏi hay mức nguy cơ. Người bệnh tự chọn trên máy thì theo lựa chọn đó.</p>` : ''}
    ${
      m.calls.length
        ? `<h3>Tóm tắt các cuộc gọi</h3><ol class="memory-calls">${m.calls
            .map(
              (c) =>
                `<li><time>${when(c.at)}</time><div>${esc(c.text)}<small>${btn('call', 'Mở cuộc gọi #' + c.callId, '', 'link', c.callId)}</small></div></li>`,
            )
            .join('')}</ol>`
        : ''
    }
  </section>`
}
const field = (label, control) =>
  `<label class="memory-field"><span>${label}</span>${control}</label>`
const options = (list, now) =>
  list
    .map(([v, label]) => `<option value="${v}" ${v === now ? 'selected' : ''}>${label}</option>`)
    .join('')

export function memoryForm(action, person, r, { esc, btn }) {
  const text = (value, hint) =>
    field(
      'Nội dung',
      `<textarea name="text" rows="3" maxlength="200" required placeholder="${hint}">${esc(value)}</textarea>`,
    )
  const body = {
    add: () =>
      field(
        'Loại',
        `<select name="kind">${options([
          ['instruction', 'Chỉ dẫn cho AI khi gọi'],
          ['symptom', 'Triệu chứng cần hỏi lại'],
          ['note', 'Ghi chú, AI không đọc ra'],
        ])}</select>`,
      ) +
      text('', 'Ví dụ: Bác có đo huyết áp trước khi ăn sáng không ạ?') +
      '<p class="hint">Chỉ dẫn kết thúc bằng dấu hỏi sẽ được AI hỏi trong cuộc gọi. Còn lại AI đọc nguyên văn ở cuối cuộc gọi, nên viết đúng như lời nói với người bệnh.</p>',
    edit: () =>
      text(r.text, 'Nội dung đúng') +
      (r.status === 'noted'
        ? ''
        : field(
            'Tình trạng',
            `<select name="status">${options(
              Object.entries(STATUS[r.kind] || STATUS.other).filter(
                ([k]) => k !== 'noted' && (r.kind !== 'instruction' || k !== 'improving'),
              ),
              r.status,
            )}</select>`,
          )),
    address: () =>
      field(
        'AI gọi người bệnh là',
        `<select name="text">${options(
          ADDRESSES.map((x) => [x, x]),
          r || 'bác',
        )}</select>`,
      ),
  }[action]()
  return `<form id="memory-form" data-id="${person}" data-action="${action}" ${r?.id ? `data-memory="${r.id}" data-updated="${r.updated}"` : ''}>${body}
    <div class="actions"><button class="btn primary">Lưu</button>${action === 'edit' ? btn('memory-remove', 'Bỏ khỏi trí nhớ', '', 'btn', r.id) : ''}</div></form>`
}

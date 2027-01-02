// Một ca đang ở đâu và cần làm gì tiếp, đọc từ nhật ký ca và lần gọi lại gần nhất.
// Đã gọi chưa chắc đã được giúp, nên mỗi cách kết thúc cuộc gọi lại có một tên riêng.
const OUTCOMES = {
  pending: 'Vẫn cần hỗ trợ',
  missed: 'Chưa bắt máy',
  failed: 'Chưa xác minh được người nghe',
  case: 'Bác báo vấn đề khác',
  dropped: 'Mất liên lạc giữa chừng',
  ended: 'Dừng khi chưa xác nhận',
}
const MANUAL = ' đóng ca • '
const heard = (t) => t.by === 'user' && !t.text.startsWith('[Đã ẩn')

// Cuộc gọi lại đã nghe bác trả lời mà chưa rõ là được giúp hay chưa, nên đang hỏi lại.
// Bác xin chờ, xin nghe lại câu hỏi, hay “rồi” sau khi xin chờ thì không tính.
export function askingAgain(call) {
  const said = call?.phase === 'callback' ? call.turns.findLastIndex(heard) : -1
  if (said < 1) return false
  const { answer } = call.turns[said]
  return !['pause', 'repeat', 'redo'].includes(answer) && !(call.turns[said - 1].waiting && answer === 'confirm') // prettier-ignore
}
// Máy nghe nhầm thì sửa cách nào. Còn hỏi đúng câu đó thì sửa chữ là đủ ('edit'). Đã sang câu khác
// thì câu sửa sẽ bị hiểu vào câu mới, nên phải nhờ hỏi lại câu vừa rồi ('redo').
// Câu nào lùi lại được thì theo goBack trong src/clinical/answers.js.
export function fixWay(call) {
  const [before, , now] = call.turns.slice(-3)
  if (call.phase === 'callback' || now?.asked) return 'edit'
  return call.phase === 'ask' && before?.phase && !before.memory ? 'redo' : ''
}

export function caseProgress(c, events = [], call = null, now = Date.now()) {
  const start = events.findIndex((e) => e.action === 'call')
  const called = events[start]
  const callId = Number(called?.note.match(/#(\d+)/)?.[1]) || 0
  const talk = call?.id === callId ? call : null
  // Nhật ký xếp mới trước, nên kết quả của lần gọi này nằm trước dòng “Bắt đầu gọi lại”.
  const end = events
    .slice(0, Math.max(0, start))
    .find((e) => ['confirm', 'pending', 'missed'].includes(e.action))
  const phase =
    { confirm: 'confirmed', missed: 'missed' }[end?.action] ||
    (end && !OUTCOMES[talk?.phase] ? 'pending' : talk?.phase)
  // Cuộc gọi vừa xong mà nhật ký tải từ trước đó thì chưa kết luận, đợi nhật ký mới.
  const helped = end?.action === 'confirm'
  const active = Boolean(phase) && !helped && !OUTCOMES[phase]
  const turns = talk?.turns || []
  const said = turns.findLastIndex(heard)
  const words = turns[said]?.text || ''
  const tries = events.filter((e) => e.action === 'call').length

  const shut = c.status === 'closed' && events.find((e) => ['confirm', 'manual'].includes(e.action))
  const cut = shut ? shut.note.indexOf(MANUAL) : -1
  // Lần hẹn đã đến giờ và đã gọi rồi thì không còn là lần hẹn tiếp theo.
  const due = c.status === 'taken' ? Date.parse(c.reviewAt) : NaN
  const review =
    due > now || (due <= now && !(called?.at >= due)) ? { at: due, late: due <= now } : null
  const supported = events.some((e) => e.action === 'support')
  return {
    loaded: events.length > 0,
    tries,
    callId,
    helped,
    words,
    supported,
    review,
    turn: said + 1,
    at: end?.at || called?.at || 0,
    outcome: helped
      ? received(end.note, words)
      : active
        ? talking(talk)
        : phase === 'pending' && ['unsure', 'unclear'].includes(turns[said]?.answer)
          ? 'Trả lời chưa rõ'
          : OUTCOMES[phase] || '',
    shut: shut
      ? { at: shut.at, who: shut.note.slice(0, Math.max(0, cut)), reason: shut.note.slice(cut < 0 ? 0 : cut + MANUAL.length) } // prettier-ignore
      : null,
    next: nextStep(c, { active, review, tries, supported, cite: helped && said >= 0 }),
  }
}
const received = (note, words) =>
  !/thuốc/.test(note) ? 'Đã được hỗ trợ' : /đủ/i.test(words) ? 'Đã nhận đủ' : 'Đã nhận thuốc'
const talking = (call) =>
  call.phase === 'verify'
    ? 'Đang chờ bác nghe máy'
    : askingAgain(call)
      ? 'Trả lời chưa rõ, đang hỏi lại'
      : 'Đang hỏi bác'
// Việc tiếp theo, cũng là nút chính duy nhất của ca.
function nextStep(c, { active, review, tries, supported, cite }) {
  if (c.status === 'new') return 'take'
  if (c.status === 'closed') return cite ? 'cite' : 'timeline'
  if (active || review) return 'callback'
  if (tries) return 'plan'
  return supported ? 'callback' : 'note'
}

export const whyOpen = (c, esc) =>
  `<p class="case-why">${c.callId ? 'Lý do mở ca' : 'Thông tin ghi nhận'} · “${esc(c.quote)}”</p>`
// Kết quả của lần gọi lại gần nhất, đứng đầu ca và để riêng với lý do mở ca.
export function resultCard(c, p, { esc, when }) {
  const title = `Gọi lại lần ${p.tries} · ${p.outcome}`
  const card = (head, at, lead, note = '') =>
    `<section class="quote case-result ${p.helped ? 'helped' : ''}"><div class="quote-title"><h2>${head}</h2> <time>${when(at)}</time></div>${lead && `<p>${lead}</p>`}${note && `<small>${note}</small>`}${whyOpen(c, esc)}</section>`
  const said = p.words && `“${esc(p.words)}”`
  if (c.status === 'taken') return p.outcome ? card(title, p.at, said) : ''
  if (!p.shut) return ''
  if (p.helped) return card(title, p.at, said, 'Ca tự đóng sau khi bác xác nhận')
  return card(
    'Đóng ca có lý do' + (p.shut.who ? ' · ' + esc(p.shut.who) : ''),
    p.shut.at,
    esc(p.shut.reason),
    p.tries ? title : 'Chưa gọi lại để bác xác nhận',
  )
}

// Số ngày thuốc còn đủ và số ngày đến lịch hẹn. Ca báo sắp hết thuốc thì lấy theo số viên bác đếm
// lúc mở ca, các ca khác lấy ước tính theo đơn mẫu. Ca khẩn không lẫn chuyện thuốc.
export function supplyOf(c, p = {}) {
  if (c.priority === 0) return null
  const told = c.detail?.match(/đủ khoảng (\d+) ngày theo đơn mẫu\. Còn (\d+) ngày đến lịch hẹn/)
  if (told) return { days: Number(told[1]), visit: Number(told[2]) }
  if (!p.dispensed || !Number.isInteger(p.days)) return null
  const daily = p.daily || 1
  const left = Math.max(0, p.dispensed - (p.elapsedDays || 0) * daily)
  return { days: Math.floor(left / daily), visit: p.days }
}

// Người phụ trách, lần hẹn tiếp theo và các thao tác phân công. Nút Hẹn theo dõi nằm ngay cạnh.
export function workflow(c, staff, p, { esc, when, btn }) {
  const minutes = Math.max(0, Math.floor(((c.taken || Date.now()) - c.created) / 60000))
  if (c.status === 'new')
    return '<p class="hint" role="status">Chưa tiếp nhận · Đã chờ ' + minutes + ' phút</p>'
  const owner = 'Phụ trách · ' + esc(c.owner || 'Bác sĩ trực')
  if (c.status !== 'taken') return `<p class="hint">${owner}</p>`
  const plan = p.review
    ? `<small class="${p.review.late ? 'danger' : ''}">${p.review.late ? 'Đã quá hẹn' : 'Hẹn theo dõi'} ${when(p.review.at)}</small>`
    : '<small>Chưa hẹn lần gọi tiếp theo</small>'
  return `<div class="case-owner"><details class="suite" data-work="${c.id}" data-due="${p.review?.at || ''}"><summary><span>${owner} · Chờ&nbsp;${minutes}&nbsp;phút</span> ${plan}</summary>
 <label>Thao tác<select name="kind"><option value="assign">Phân công / chuyển phụ trách</option><option value="refer">Chuyển bác sĩ</option><option value="review_due">Hẹn theo dõi (giờ Việt Nam)</option><option value="result">Ghi kết quả</option></select></label>
 <label>Người nhận<select name="staff">${staff.map((s) => '<option>' + esc(s) + '</option>').join('')}</select></label>
 <label hidden>Thời gian<input type="datetime-local" name="due"></label>
 <label>Ghi nhận xử lý<textarea maxlength="360"></textarea></label><p role="status"></p><button data-work-save>Lưu vào nhật ký</button></details>
 ${p.next === 'plan' ? '' : btn('plan', p.review ? 'Đổi hẹn' : 'Hẹn theo dõi', 'CalendarClock', 'btn', c.id)}</div>`
}
// Mở sẵn phần Hẹn theo dõi: giờ đã hẹn nếu còn hiệu lực, nếu chưa thì 9 giờ sáng mai.
export function openPlan(el) {
  const field = (name) => el.querySelector(name)
  const local = (ms) => new Date(ms + 7 * 3600000).toISOString()
  const due = Number(el.dataset.due)
  el.open = true
  field('[name=kind]').value = 'review_due'
  field('[name=kind]').dispatchEvent(new Event('change', { bubbles: true }))
  field('[name=due]').value =
    due > Date.now()
      ? local(due).slice(0, 16)
      : local(Date.now() + 86400000).slice(0, 10) + 'T09:00'
  field('textarea').value ||= 'Gọi lại để hỏi kết quả hỗ trợ.'
  field('[name=due]').focus()
  el.scrollIntoView({ block: 'nearest' })
}
export function bindWork(api, refresh, toast) {
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-work]')
    if (!el || e.target.name !== 'kind') return
    el.querySelector('[name=staff]').parentElement.hidden = !['refer', 'assign'].includes(
      e.target.value,
    )
    el.querySelector('[name=due]').parentElement.hidden = e.target.value !== 'review_due'
  })
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-work-save]')
    if (!b || b.disabled) return
    const el = b.closest('[data-work]'),
      get = (k) => el.querySelector(k).value.trim(),
      kind = get('[name=kind]'),
      note = get('textarea')
    const value =
      kind === 'review_due' ? Date.parse(get('[name=due]') + ':00+07:00') : get('[name=staff]')
    const status = el.querySelector('[role=status]')
    if (!note) {
      status.textContent = 'Nhập nội dung xử lý.'
      return
    }
    b.disabled = true
    try {
      await api('cases/' + el.dataset.work + '/note', { note, work: { kind, value } })
      status.textContent = 'Đã lưu'
      el.open = false
      toast(kind === 'review_due' ? 'Đã lưu lịch hẹn theo dõi' : 'Đã ghi nhận xử lý')
      try {
        await refresh()
      } catch {
        toast('Đã lưu. Hãy tải lại danh sách.')
      }
    } catch (err) {
      status.textContent = err.message
      b.disabled = false
    }
  })
}

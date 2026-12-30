// Luồng 2 · Điện thoại cho Người cao tuổi (/patient)
// Thiết kế tối giản theo nguyên tắc tiếp cận người lớn tuổi:
// - Chữ lớn (18–24px), độ tương phản cao, mỗi bước chỉ 1 câu hỏi lớn + 2 đến 4 nút bấm khổng lồ.
// - Tự động đọc to bằng VNPT SmartVoice TTS (tốc độ chậm 0,9x), có nút "Nghe lại câu hỏi".
// - Nút "Bấm để nói" bằng micro và nút đỏ lớn "PHÍM 5 · BÁO KHẨN CẤP NGAY" luôn ở vị trí dễ bấm nhất.
// - Mọi tùy chọn kỹ thuật (chọn hồ sơ mẫu, chọn giọng 3 miền) giấu gọn trong nút "⚙ Chọn người bệnh mẫu".
import { playVoice } from './voice-client.js'
import icons from './icons.js'

const $ = (s) => document.querySelector(s)
const esc = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const normalize = (t) =>
  String(t || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
const icon = (name, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" aria-hidden="true">${icons[name] || ''}</svg>`
const code = (id) => 'CA-' + String(id).padStart(4, '0')

const ACTIVE_PHASES = new Set(['verify', 'ask', 'clarify', 'follow', 'count', 'callback'])
const END_LABELS = {
  failed: 'Chưa đúng năm sinh — cuộc gọi đã dừng để giữ kín thông tin của bác.',
  case: 'Đã chuyển thông tin sang phòng khám',
  done: 'Cảm ơn bác! Sức khỏe hôm nay ổn định.',
  ended: 'Đã kết thúc cuộc gọi.',
  missed: 'Bác chưa nghe máy — phòng khám sẽ gọi lại sau.',
  pending: 'Đã báo điều dưỡng liên hệ hỗ trợ thêm cho bác.',
  confirmed: 'Tuyệt vời! Bác đã xác nhận được hỗ trợ xong.',
}

const urlPerson = Number(new URLSearchParams(location.search).get('person'))
const state = {
  session: null,
  people: [],
  voice: { tts: false, stt: false, defaultRegion: 'female_north', voices: [] },
  voiceBrandname: 'BV_NGOAITRU',
  revision: 0,
  personId:
    (Number.isInteger(urlPerson) && urlPerson > 0
      ? urlPerson
      : Number(localStorage.patientPersonId)) || 1,
  ttsEnabled: localStorage.patientSound !== 'false',
  ttsRegion: localStorage.patientTtsRegion || '',
  ttsSpeed: Number(localStorage.patientTtsSpeed) || 0.9,
  call: null,
  liveCase: null,
  incoming: null,
  busy: false,
  speaking: false,
  listening: false,
}

let reader = null
let recognition = null
let toastTimer = null

function toast(msg) {
  const el = $('#toast')
  el.textContent = msg
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 3600)
}

async function api(path, body) {
  const r = await fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
  )
  const out = await r.json().catch(() => ({}))
  if (!r.ok) throw Error(out.error || 'Chưa kết nối được, bác thử bấm lại nhé.')
  return out
}

function stopAudio() {
  if (recognition) {
    recognition.abort()
    recognition = null
    state.listening = false
  }
  if (reader) {
    reader.abort?.()
    reader.pause?.()
    reader = null
    window.speechSynthesis?.cancel()
  }
  state.speaking = false
}

function speakBotTurn(call, force = false) {
  if ((!state.ttsEnabled && !force) || !call?.turns?.length) return
  const lastBot = [...call.turns].reverse().find((t) => t.by === 'bot')
  if (!lastBot) return
  stopAudio()
  state.speaking = true
  render()
  if (state.voice.tts && call.turns.at(-1)?.by === 'bot') {
    const r = playVoice(
      call,
      () => {
        if (reader === r) {
          reader = null
          state.speaking = false
          render()
        }
      },
      (err) => {
        if (reader === r) {
          reader = null
          state.speaking = false
          toast(err)
          render()
        }
      },
      {
        region: state.ttsRegion || state.voice.defaultRegion || 'female_north',
        speed: state.ttsSpeed,
      },
    )
    reader = r
    r.start()
    return
  }
  const synth = window.speechSynthesis
  if (!synth) {
    state.speaking = false
    render()
    return
  }
  const u = new SpeechSynthesisUtterance(lastBot.text)
  u.lang = 'vi-VN'
  u.rate = state.ttsSpeed
  u.onend = u.onerror = () => {
    state.speaking = false
    render()
  }
  synth.speak(u)
}

function currentPerson() {
  return state.people.find((p) => p.id === state.personId) || state.people[0]
}

// Các nút bấm trả lời đơn giản, dễ hiểu cho từng bước cuộc gọi
function elderlyChoices(p, call) {
  switch (call.phase) {
    case 'verify':
      return [
        { label: `✓ Đúng, tôi sinh năm ${p.year}`, text: String(p.year), tone: 'choice-ok' },
        { label: 'Thử trả lời sai năm sinh (1900)', text: '1900', tone: 'soft' },
      ]
    case 'follow':
      return [
        {
          label: 'Từ hôm qua, hôm nay thấy mệt hơn',
          text: 'Từ hôm qua, hôm nay bác thấy mệt hơn.',
          tone: 'choice-warn',
        },
        { label: 'Tôi không nhớ rõ lắm', text: 'Bác không nhớ rõ.', tone: 'choice-blue' },
      ]
    case 'ask':
      return [
        {
          label: '✓ Tôi vẫn khỏe, bình thường',
          text: 'Bác vẫn khỏe, không có gì bất thường.',
          tone: 'choice-ok',
        },
        {
          label: '⚠ Chiều mang dép thấy hơi chật',
          text: 'Chiều mang dép thấy hơi chật.',
          tone: 'choice-warn',
        },
        {
          label: '💊 Thuốc sắp hết (chỉ còn 2 viên)',
          text: 'Còn hai viên, tuần sau con bác mới về.',
          tone: 'choice-warn',
        },
        {
          label: '📅 Tôi muốn đổi lịch tái khám',
          text: 'Bác muốn đổi lịch tái khám.',
          tone: 'choice-blue',
        },
      ]
    case 'count':
      return [
        {
          label: `Còn 2 viên ${p.med}`,
          text: 'Bác đếm lại còn hai viên ' + p.med + '.',
          tone: 'choice-warn',
        },
        {
          label: `Vẫn còn đủ (8 viên ${p.med})`,
          text: 'Còn tám viên ' + p.med + '.',
          tone: 'choice-ok',
        },
      ]
    case 'clarify':
      return [
        {
          label: normalize(call.turns.at(-1)?.text).includes('dep')
            ? 'Đúng, chân tôi bị sưng lên'
            : 'Đúng rồi cháu ạ',
          text: normalize(call.turns.at(-1)?.text).includes('dep')
            ? 'Chân bác sưng lên.'
            : 'Đúng rồi.',
          tone: 'choice-warn',
        },
        { label: 'Không phải, tôi ổn', text: 'Không phải ạ.', tone: 'choice-ok' },
      ]
    case 'callback':
      return [
        {
          label: '✓ Rồi, điều dưỡng đã hỗ trợ tôi xong',
          text: 'Đã được hỗ trợ rồi.',
          tone: 'choice-ok',
        },
        { label: 'Chưa, tôi vẫn cần hỗ trợ thêm', text: 'Chưa được hỗ trợ.', tone: 'choice-warn' },
      ]
    default:
      return []
  }
}

async function syncState() {
  const data = await api('state?page=history')
  state.people = data.people || []
  state.voice = data.voice || state.voice
  state.voiceBrandname = data.voiceBrandname || 'BV_NGOAITRU'
  state.revision = data.revision || 0
  if (!state.people.some((p) => p.id === state.personId) && state.people[0]) {
    state.personId = state.people[0].id
  }
  const incoming = (data.calls || []).find(
    (c) =>
      c.person === state.personId &&
      ACTIVE_PHASES.has(c.phase) &&
      (!state.call || state.call.id !== c.id),
  )
  if (incoming && (!state.call || !ACTIVE_PHASES.has(state.call.phase))) {
    state.incoming = incoming
  } else if (!incoming) {
    state.incoming = null
  }
  if (state.call && ACTIVE_PHASES.has(state.call.phase)) {
    const latest = await api('calls/' + state.call.id)
    if (latest?.call && latest.call.turns.length !== state.call.turns.length) {
      state.call = latest.call
      speakBotTurn(state.call)
    }
  }
  if (state.call?.caseId) {
    try {
      const tl = await api('cases/' + state.call.caseId)
      state.liveCase = tl?.item || null
    } catch {}
  } else {
    state.liveCase = null
  }
}

function renderDrawer() {
  const drawer = $('#demo-drawer')
  const p = currentPerson()
  if (!drawer || !p) return
  const voices = state.voice.voices?.length
    ? state.voice.voices
    : [
        { id: 'female_north', label: 'Nữ miền Bắc (VNPT)' },
        { id: 'male_north', label: 'Nam miền Bắc (VNPT)' },
        { id: 'female_central', label: 'Nữ miền Trung (VNPT)' },
        { id: 'male_central', label: 'Nam miền Trung (VNPT)' },
        { id: 'female_south', label: 'Nữ miền Nam (VNPT)' },
        { id: 'male_south', label: 'Nam miền Nam (VNPT)' },
      ]
  const activeRegion = state.ttsRegion || state.voice.defaultRegion || 'female_north'
  drawer.innerHTML = `
    <div class="demo-grid">
      <label class="field">Đóng vai người bệnh mẫu
        <select id="pick-person">
          ${state.people.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)} (${x.year}) · ${esc(x.med)}</option>`).join('')}
        </select>
      </label>
      <label class="field">Giọng đọc VNPT SmartVoice (3 miền)
        <select id="pick-region" ${state.voice.tts ? '' : 'disabled'}>
          ${voices.map((v) => `<option value="${esc(v.id)}" ${v.id === activeRegion ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}
        </select>
      </label>
      <label class="field">Tốc độ nói cho người cao tuổi
        <select id="pick-speed">
          <option value="0.9" ${state.ttsSpeed === 0.9 ? 'selected' : ''}>0,9x · Chậm rõ (khuyên dùng)</option>
          <option value="1" ${state.ttsSpeed === 1 ? 'selected' : ''}>1,0x · Chuẩn</option>
          <option value="1.1" ${state.ttsSpeed === 1.1 ? 'selected' : ''}>1,1x · Nhanh hơn</option>
        </select>
      </label>
      <label class="toggle-row">
        <input type="checkbox" id="pick-sound" ${state.ttsEnabled ? 'checked' : ''}>
        <span>Tự động đọc to câu hỏi</span>
      </label>
    </div>`
}

function renderLogin() {
  $('#app').innerHTML = `
    <div class="phone-shell">
      <div class="phone-screen">
        <div class="status-bar"><span>VinaPhone 4G</span><span>CareLoop</span></div>
        <div class="caller-header">
          <div class="verified-tag">${icon('ShieldCheck', 15)} Kết nối phòng khám</div>
          <h1>Mở Điện thoại Người bệnh</h1>
          <p>Nhập mật khẩu phiên thử để bắt đầu.</p>
        </div>
        <div class="screen-body">
          <form id="patient-login" style="display:grid;gap:12px">
            <input type="hidden" name="role" value="nurse">
            <label class="field">Mật khẩu trong .env
              <input name="password" type="password" required autocomplete="current-password">
            </label>
            <button class="big-btn green" type="submit">${icon('PhoneCall', 20)} Mở điện thoại</button>
          </form>
        </div>
      </div>
    </div>`
}

function updateDialectBtn() {
  const b = $('#quick-dialect')
  if (!b) return
  const r = state.ttsRegion || state.voice.defaultRegion || 'female_north'
  const label = r.includes('south') ? 'Nam' : r.includes('central') ? 'Trung' : 'Bắc'
  b.textContent = '🔊 Giọng: ' + label
}
function render() {
  if (!state.session?.role) return renderLogin()
  const p = currentPerson()
  if (!p) return
  renderDrawer()
  updateDialectBtn()
  const call = state.call
  const isActive = Boolean(call && ACTIVE_PHASES.has(call.phase))
  const nowStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })

  let bodyHtml = ''

  // Chuông gọi đến từ Điều dưỡng (khi bên Cổng Bệnh viện bấm Gọi lại xác nhận)
  if (state.incoming && !isActive) {
    bodyHtml += `
      <div class="ring-banner">
        <strong>${icon('PhoneIncoming', 22)} Phòng khám đang gọi lại cho bác!</strong>
        <p>${esc(state.voiceBrandname)} gọi xác nhận bác đã được hỗ trợ chưa.</p>
        <div class="choice-stack">
          <button class="big-btn green" data-act="pickup" data-id="${state.incoming.id}">${icon('PhoneCall', 22)} NGHE MÁY NGAY</button>
          <button class="big-btn soft" data-act="decline" data-id="${state.incoming.id}">Chưa nghe được lúc này</button>
        </div>
      </div>`
  }

  if (!call) {
    // Màn hình chờ cực kỳ gọn gàng: chỉ lời chào + 2 nút khổng lồ
    bodyHtml += `
      <div class="greeting-box">
        <div class="clock">${nowStr}</div>
        <h2>Xin chào Bác ${esc(p.name.split(' ').slice(-1)[0])}</h2>
        <p>${esc(p.condition || 'Hồ sơ theo dõi ngoại trú')} · Thuốc: <b>${esc(p.med || 'theo đơn')}</b></p>
        <div class="patient-status-tag ${state.voice.tts ? 'ok' : ''}"><i></i>${state.voice.tts ? 'Đang kết nối VNPT SmartVoice · Phòng khám đang trực' : 'Phòng khám đang trực · Sẵn sàng hỗ trợ'}</div>
      </div>
      <button class="big-btn green" data-act="start" ${state.busy ? 'disabled' : ''}>
        ${icon('PhoneCall', 24)} Nhận cuộc gọi hỏi thăm ngay
      </button>
      <button class="big-btn red" data-act="sos-now" ${state.busy ? 'disabled' : ''}>
        ${icon('Siren', 24)} GỌI KHẨN CẤP NGAY (PHÍM 5)
      </button>`
  } else if (isActive) {
    // Màn hình đang nghe gọi: 1 câu hỏi thật to + nút trả lời cỡ đại + nút micro + nút khẩn đỏ
    const lastBot = [...call.turns].reverse().find((t) => t.by === 'bot')
    const choices = elderlyChoices(p, call)
    bodyHtml += `
      <div class="bot-prompt-card">
        <div class="prompt-label">
          <span>${state.speaking ? '<span class="voice-bars" aria-hidden="true"><i></i><i></i><i></i></span> Trợ lý đang đọc to…' : icon('AudioLines', 16) + ' Trợ lý CareLoop hỏi bác:'}</span>
          <span>#${call.id}</span>
        </div>
        <p class="prompt-text">${esc(lastBot?.text || '')}</p>
        <div class="replay-row">
          <button class="big-btn soft" style="min-height:46px;font-size:15px" data-act="replay">
            ${icon('Volume2', 18)} Nghe lại câu hỏi
          </button>
        </div>
      </div>

      <div class="choice-stack">
        ${choices
          .map(
            (c, idx) =>
              `<button class="big-btn ${c.tone}" data-act="choice" data-id="${idx}" ${state.busy ? 'disabled' : ''}>${esc(c.label)}</button>`,
          )
          .join('')}
        <button class="big-btn mic-btn ${state.listening ? 'recording' : ''}" data-act="mic" ${state.busy ? 'disabled' : ''}>
          ${icon('Mic', 22)} ${state.listening ? 'Đang nghe bác nói… (bấm để dừng)' : 'Bấm để nói bằng giọng nói'}
        </button>
      </div>

      <button class="big-btn red" data-act="emergency" ${state.busy ? 'disabled' : ''}>
        ${icon('Siren', 22)} PHÍM 5 · BÁO KHẨN CẤP NGAY
      </button>

      <details class="extra-tools">
        <summary>Gõ chữ hoặc xem lại lời thoại (${call.turns.length} lượt)</summary>
        <form id="patient-reply" class="reply-form">
          <input id="reply-input" maxlength="500" placeholder="Gõ câu trả lời tại đây…" autocomplete="off" required>
          <button type="submit">Gửi</button>
        </form>
        <div class="mini-log">
          ${call.turns
            .map(
              (t) =>
                `<div class="${t.by}"><b>${t.by === 'bot' ? 'Trợ lý:' : 'Bác:'}</b> ${esc(t.text)}</div>`,
            )
            .join('')}
        </div>
        <div class="two-col" style="margin-top:10px">
          ${call.phase === 'verify' && call.turns.length === 1 ? `<button class="big-btn soft" style="min-height:44px;font-size:14px" data-act="noanswer">Không bắt máy</button>` : '<span></span>'}
          <button class="big-btn soft" style="min-height:44px;font-size:14px" data-act="hangup">Gác máy</button>
        </div>
      </details>`
  } else {
    // Màn hình kết thúc cuộc gọi rõ ràng, trấn an người bệnh
    const isUrgent =
      call.turns.some((t) => t.by === 'bot' && t.text.includes('ca khẩn')) || call.phase === 'case'
    const lastBot = [...call.turns].reverse().find((t) => t.by === 'bot')
    const lc = state.liveCase
    const liveStatusBlock = call.caseId
      ? `<div class="live-tracker ${lc?.status === 'closed' ? 'done' : lc?.status === 'taken' ? 'taken' : 'waiting'}">
          <strong>${
            lc?.status === 'closed'
              ? '✓ ĐÃ HỖ TRỢ XONG VÀ ĐÓNG CA AN TOÀN'
              : lc?.status === 'taken'
                ? '● ĐIỀU DƯỠNG MINH ANH ĐÃ TIẾP NHẬN CA!'
                : '● ĐANG CHỜ ĐIỀU DƯỠNG TIẾP NHẬN (' + code(call.caseId) + ')'
          }</strong>
          <span>${
            lc?.status === 'closed'
              ? 'Phòng khám đã ghi nhận bác ổn định.'
              : lc?.status === 'taken'
                ? 'Bác giữ máy nhé — phòng khám đang chuẩn bị gọi lại xác nhận cho bác.'
                : 'Ca đã bật lên màn hình trực bệnh viện. Màn hình này tự cập nhật ngay khi có người nhận.'
          }</span>
        </div>`
      : ''
    bodyHtml += `
      <div class="result-card ${isUrgent ? 'urgent' : ''}">
        <strong>${esc(END_LABELS[call.phase] || 'Đã xong cuộc gọi')}</strong>
        <div>${esc(lastBot?.text || '')}</div>
      </div>
      ${liveStatusBlock}
      ${
        call.caseId && isUrgent
          ? `<div class="choice-stack">
              <button class="big-btn choice-warn" data-act="s4" data-id="alone">Tôi đang ở một mình (giữ máy giúp tôi)</button>
              <button class="big-btn choice-blue" data-act="s4" data-id="someone_calling_115">Có người nhà đang gọi 115 rồi</button>
            </div>`
          : ''
      }
      <button class="big-btn blue" data-act="reset">
        ${icon('ArrowLeft', 20)} Quay về màn hình chính
      </button>`
  }

  $('#app').innerHTML = `
    <div class="phone-shell">
      <div class="phone-screen">
        <div class="status-bar">
          <span>VinaPhone 4G</span>
          <span>${nowStr}</span>
        </div>
        <div class="caller-header">
          <div class="verified-tag">${icon('PhoneCall', 14)} VNPT Voice Brandname · Phòng khám thật</div>
          <h1>${esc(state.voiceBrandname)}</h1>
          <p>${call ? (call.parent ? 'Điều dưỡng gọi lại xác nhận' : 'Trợ lý gọi hỏi thăm sức khỏe') : 'Bác ' + esc(p.name) + ' · Đang chờ cuộc gọi'}</p>
        </div>
        <div class="screen-body">${bodyHtml}</div>
      </div>
    </div>`
}

async function sendTurn(text) {
  if (!state.call || !text?.trim()) return
  stopAudio()
  state.busy = true
  render()
  try {
    state.call = await api('calls/' + state.call.id + '/turn', {
      text: text.trim(),
      version: state.call.turns.length,
    })
    render()
    speakBotTurn(state.call)
    if (state.call.caseId) {
      toast(`Đã báo ca ${code(state.call.caseId)} sang Cổng Bệnh viện!`)
    }
  } finally {
    state.busy = false
    render()
  }
}

function toggleMic() {
  if (recognition) {
    stopAudio()
    render()
    return
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!SR) return toast('Trình duyệt chưa hỗ trợ micro — bác cứ bấm các nút lớn ở trên nhé.')
  const r = new SR()
  r.lang = 'vi-VN'
  r.interimResults = false
  recognition = r
  state.listening = true
  render()
  r.onresult = (e) => {
    const transcript = e.results[0]?.[0]?.transcript?.trim()
    stopAudio()
    if (transcript) sendTurn(transcript).catch((err) => toast(err.message))
  }
  r.onerror = () => {
    stopAudio()
    toast('Chưa nghe rõ. Bác bấm nút nói lại hoặc bấm các nút trả lời lớn nhé.')
    render()
  }
  r.onend = () => {
    recognition = null
    state.listening = false
    render()
  }
  r.start()
}

$('#quick-dialect')?.addEventListener('click', () => {
  const order = ['female_north', 'female_central', 'female_south']
  const cur = state.ttsRegion || state.voice.defaultRegion || 'female_north'
  const next = order[(order.indexOf(cur) + 1) % order.length]
  state.ttsRegion = next
  localStorage.patientTtsRegion = next
  updateDialectBtn()
  renderDrawer()
  toast(
    'Đã đổi sang giọng VNPT SmartVoice: ' +
      (next === 'female_south'
        ? 'Nữ miền Nam'
        : next === 'female_central'
          ? 'Nữ miền Trung'
          : 'Nữ miền Bắc'),
  )
})

$('#toggle-demo-opts')?.addEventListener('click', () => {
  const drawer = $('#demo-drawer')
  if (drawer) drawer.hidden = !drawer.hidden
})

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]')
  if (!btn || state.busy) return
  const act = btn.dataset.act
  const id = btn.dataset.id
  try {
    if (act === 'start') {
      state.busy = true
      render()
      state.call = await api('calls', { person: state.personId })
      state.incoming = null
      state.busy = false
      render()
      speakBotTurn(state.call)
    } else if (act === 'sos-now') {
      // 1 bấm từ màn hình chờ: mở cuộc gọi và kích hoạt Phím 5 báo khẩn ngay lập tức
      state.busy = true
      render()
      const started = await api('calls', { person: state.personId })
      state.call = await api('calls/' + started.id + '/turn', {
        text: '5',
        version: started.turns.length,
      })
      state.incoming = null
      state.busy = false
      render()
      speakBotTurn(state.call)
      if (state.call.caseId) toast(`Đã báo khẩn ${code(state.call.caseId)} tới Điều dưỡng trực!`)
    } else if (act === 'pickup') {
      state.busy = true
      render()
      const ctx = await api('calls/' + Number(id))
      state.call = ctx.call
      state.incoming = null
      state.busy = false
      render()
      speakBotTurn(state.call)
    } else if (act === 'decline') {
      await api('calls/' + Number(id) + '/no-answer', {})
      state.incoming = null
      toast('Đã hẹn phòng khám gọi lại sau.')
      render()
    } else if (act === 'replay') {
      speakBotTurn(state.call, true)
    } else if (act === 'choice') {
      const p = currentPerson()
      const list = elderlyChoices(p, state.call)
      if (list[Number(id)]) await sendTurn(list[Number(id)].text)
    } else if (act === 'emergency') {
      await sendTurn('5')
    } else if (act === 'noanswer') {
      stopAudio()
      state.call = await api('calls/' + state.call.id + '/no-answer', {})
      render()
    } else if (act === 'hangup') {
      stopAudio()
      state.call = await api('calls/' + state.call.id + '/end', {})
      render()
    } else if (act === 's4') {
      const out = await api('calls/' + state.call.id + '/emergency-context', { scenario: id })
      state.call = out
      toast(out.logNote || 'Đã báo tình huống cho điều dưỡng trực')
      render()
    } else if (act === 'reset') {
      stopAudio()
      state.call = null
      state.liveCase = null
      await syncState()
      render()
    } else if (act === 'mic') {
      toggleMic()
    }
  } catch (err) {
    state.busy = false
    toast(err.message)
    render()
  }
})

document.addEventListener('change', async (e) => {
  if (e.target.id === 'pick-person') {
    state.personId = Number(e.target.value)
    localStorage.patientPersonId = String(state.personId)
    await syncState().catch(() => {})
    render()
  } else if (e.target.id === 'pick-sound') {
    state.ttsEnabled = e.target.checked
    localStorage.patientSound = String(state.ttsEnabled)
  } else if (e.target.id === 'pick-region') {
    state.ttsRegion = e.target.value
    localStorage.patientTtsRegion = state.ttsRegion
  } else if (e.target.id === 'pick-speed') {
    state.ttsSpeed = Number(e.target.value) || 0.9
    localStorage.patientTtsSpeed = String(state.ttsSpeed)
  }
})

document.addEventListener('submit', async (e) => {
  e.preventDefault()
  try {
    if (e.target.id === 'patient-login') {
      const payload = Object.fromEntries(new FormData(e.target).entries())
      const res = await api('auth/token', payload)
      state.session = { secure: true, role: res.role }
      await syncState()
      render()
      return
    }
    if (e.target.id === 'patient-reply') {
      const input = $('#reply-input')
      const val = input.value.trim()
      if (!val) return
      input.value = ''
      await sendTurn(val)
    }
  } catch (err) {
    toast(err.message)
  }
})

async function boot() {
  try {
    const s = await api('session')
    if (!s.role && (!s.secure || s.localDemo)) {
      await api('auth/token', { role: 'nurse' })
      state.session = { ...s, role: 'nurse' }
    } else {
      state.session = s
    }
    if (state.session.role) await syncState()
    render()
    setInterval(async () => {
      if (!state.session?.role || state.busy || document.hidden) return
      try {
        const rev = await api('revision')
        if (rev.revision !== state.revision) {
          await syncState()
          render()
        }
      } catch {}
    }, 2500)
  } catch {
    $('#app').innerHTML =
      '<div class="phone-shell"><div class="loading">Chưa kết nối được máy chủ CareLoop.</div></div>'
  }
}

boot()

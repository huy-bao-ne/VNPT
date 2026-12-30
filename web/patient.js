// Luồng 2 · Giao diện Điện thoại Người bệnh (/patient)
// Tách riêng khỏi Cổng Bệnh viện (/) để dễ đọc mã nguồn và dễ mở 2 màn hình song song khi demo:
// - Bên này: Người cao tuổi nghe gọi (VNPT Voice Brandname + VNPT SmartVoice TTS 3 miền + Phím 5 báo khẩn).
// - Bên kia (/): Điều dưỡng & Bác sĩ thấy ca mới bật lên theo thời gian thực và có thể bấm "Gọi lại xác nhận"
//   để điện thoại người bệnh ở đây tự đổ chuông nhận cuộc gọi lại.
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
const icon = (name, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" aria-hidden="true">${icons[name] || ''}</svg>`
const code = (id) => 'CA-' + String(id).padStart(4, '0')

const ACTIVE_PHASES = new Set(['verify', 'ask', 'clarify', 'follow', 'count', 'callback'])
const END_LABELS = {
  failed: 'Xác minh không khớp — đã dừng an toàn để bảo vệ thông tin sức khỏe',
  case: 'Đã chuyển thông tin sang phòng khám',
  done: 'Đã hoàn tất cuộc gọi hỏi thăm',
  ended: 'Đã kết thúc cuộc gọi',
  missed: 'Chưa bắt máy (đã xếp lịch gọi nhắc S1)',
  pending: 'Đã báo phòng khám hỗ trợ thêm',
  confirmed: 'Đã xác nhận được hỗ trợ và đóng ca',
}

let state = {
  session: null,
  people: [],
  voice: { tts: false, stt: false, defaultRegion: 'female_north', voices: [] },
  voiceBrandname: 'BV_NGOAITRU',
  revision: 0,
  personId: Number(localStorage.patientPersonId) || 1,
  ttsEnabled: localStorage.patientSound !== 'false',
  ttsRegion: localStorage.patientTtsRegion || '',
  ttsSpeed: Number(localStorage.patientTtsSpeed) || 0.9,
  call: null,
  incoming: null,
  busy: false,
  speaking: false,
  listening: false,
  lastToast: null,
}

let reader = null
let recognition = null
let toastTimer = null

function toast(msg) {
  const el = $('#toast')
  el.textContent = msg
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 3800)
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
  if (!r.ok) throw Error(out.error || 'Không xử lý được yêu cầu.')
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

function speakBotTurn(call) {
  if (!state.ttsEnabled || !call?.turns?.length) return
  const last = call.turns.at(-1)
  if (last.by !== 'bot') return
  stopAudio()
  state.speaking = true
  if (state.voice.tts) {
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
    return
  }
  const u = new SpeechSynthesisUtterance(last.text)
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

function quickChoices(p, call) {
  switch (call.phase) {
    case 'verify':
      return [String(p.year), '1900']
    case 'follow':
      return ['Từ hôm qua, hôm nay bác thấy mệt hơn.', 'Bác không nhớ rõ.']
    case 'ask':
      return [
        'Bác vẫn khỏe, không có gì bất thường.',
        'Chiều mang dép thấy hơi chật.',
        'Còn hai viên, tuần sau con bác mới về.',
        'Huyết áp sáng nay 165/98.',
        'Bác đang đau ngực dữ dội, khó thở quá.',
        'Bác muốn đổi lịch tái khám.',
      ]
    case 'count':
      return ['Bác đếm lại còn hai viên ' + p.med + '.', 'Còn tám viên ' + p.med + '.']
    case 'clarify':
      return [
        normalize(call.turns.at(-1)?.text).includes('dep') ? 'Chân bác sưng lên.' : 'Đúng rồi ạ.',
        'Không phải ạ.',
      ]
    case 'callback':
      return ['Đã được hỗ trợ rồi.', 'Chưa được hỗ trợ.']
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
  // Phát hiện cuộc gọi đang mở cho người bệnh này (ví dụ Điều dưỡng bên Luồng 1 bấm "Gọi lại xác nhận")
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
  // Nếu đang trong cuộc gọi mà Luồng 1 vừa thao tác thêm lượt, cập nhật lại hội thoại mới nhất
  if (state.call && ACTIVE_PHASES.has(state.call.phase)) {
    const latest = await api('calls/' + state.call.id)
    if (latest?.call && latest.call.turns.length !== state.call.turns.length) {
      state.call = latest.call
      speakBotTurn(state.call)
    }
  }
}

function renderLogin() {
  $('#app').innerHTML = `
    <div class="phone-shell">
      <div class="phone-screen">
        <div class="status-bar"><span>VinaPhone 4G</span><span>CareLoop · Luồng 2</span></div>
        <div class="brandname-card">
          <div class="brandname-badge">${icon('ShieldCheck', 14)} Kết nối phiên thử nghiệm</div>
          <h1>Điện thoại Người bệnh</h1>
          <p>Máy chủ đang bật bảo mật (có khóa VNPT thật). Nhập mật khẩu nội bộ trong .env để kết nối điện thoại giả lập.</p>
        </div>
        <div class="screen-body">
          <form id="patient-login" class="patient-card" style="display:grid;gap:12px">
            <label class="field">Vai trò phiên thử
              <select name="role">
                <option value="nurse">Phiên thử chuẩn (Điều dưỡng)</option>
                <option value="doctor">Phiên thử Bác sĩ</option>
              </select>
            </label>
            <label class="field">Mật khẩu trong .env
              <input name="password" type="password" required autocomplete="current-password" placeholder="Nhập CARELOOP_NURSE_PASSWORD">
            </label>
            <button class="btn primary wide" type="submit">${icon('PhoneCall', 18)} Mở điện thoại người bệnh</button>
          </form>
          <p style="font-size:12.5px;color:#50627d;margin:0">Mẹo: Nếu bạn đã đăng nhập ở <b>Luồng 1 (Cổng Bệnh viện)</b> trên cùng trình duyệt, tải lại trang này sẽ tự nối phiên luôn không cần nhập lại mật khẩu.</p>
        </div>
      </div>
    </div>`
}

function render() {
  if (!state.session?.role) return renderLogin()
  const p = currentPerson()
  if (!p) return
  const call = state.call
  const isActive = Boolean(call && ACTIVE_PHASES.has(call.phase))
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

  let bodyHtml = ''
  if (state.incoming && !isActive) {
    const isCallback = Boolean(state.incoming.parent)
    bodyHtml += `
      <div class="ring-banner">
        <strong>${icon('PhoneIncoming', 18)} ${isCallback ? 'Cuộc gọi lại xác nhận từ phòng khám!' : 'Có cuộc gọi đến từ phòng khám'}</strong>
        <small>${esc(state.voiceBrandname)} · Cuộc gọi #${state.incoming.id} · Đã xác thực VinaPhone</small>
        <div class="ring-actions">
          <button class="btn answer" data-act="pickup" data-id="${state.incoming.id}">${icon('PhoneCall', 18)} Nghe máy</button>
          <button class="btn" data-act="decline" data-id="${state.incoming.id}">${icon('PhoneOff', 17)} Không bắt máy</button>
        </div>
      </div>`
  }

  if (!call) {
    bodyHtml += `
      <div class="patient-card" style="display:grid;gap:12px">
        <div class="meta-pill">${icon('UserRound', 14)} Hồ sơ đang đóng vai · NB-${String(p.id).padStart(4, '0')}</div>
        <label class="field">Chọn người bệnh cao tuổi
          <select id="pick-person">
            ${state.people.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)} · Sinh năm ${x.year} (${esc(x.med)})</option>`).join('')}
          </select>
        </label>
        <label class="toggle-row">
          <input type="checkbox" id="pick-sound" ${state.ttsEnabled ? 'checked' : ''}>
          <span>Phát loa bằng ${state.voice.tts ? 'VNPT SmartVoice thật' : 'giọng trình duyệt'}</span>
        </label>
        ${
          state.voice.tts
            ? `<label class="field">Giọng đọc VNPT SmartVoice (3 miền)
                <select id="pick-region">${voices.map((v) => `<option value="${esc(v.id)}" ${v.id === activeRegion ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select>
              </label>
              <label class="field">Tốc độ nói
                <select id="pick-speed">
                  <option value="0.9" ${state.ttsSpeed === 0.9 ? 'selected' : ''}>0,9x · Chậm rõ cho người cao tuổi</option>
                  <option value="1" ${state.ttsSpeed === 1 ? 'selected' : ''}>1,0x · Chuẩn</option>
                  <option value="1.1" ${state.ttsSpeed === 1.1 ? 'selected' : ''}>1,1x · Nhanh nhẹ</option>
                </select>
              </label>`
            : ''
        }
        <button class="btn answer wide" data-act="start" ${state.busy ? 'disabled' : ''}>
          ${icon('PhoneCall', 19)} Nhận cuộc gọi hỏi thăm ngay
        </button>
      </div>
      <div class="sync-banner">
        <b>Đồng bộ 2 chiều với Luồng 1:</b> Giữ nguyên màn hình này — khi Điều dưỡng ở Cổng Bệnh viện bấm <b>Gọi lại xác nhận</b> cho <b>${esc(p.name)}</b>, điện thoại này sẽ tự đổ chuông!
      </div>`
  } else {
    const isUrgent =
      call.turns.some((t) => t.by === 'bot' && t.text.includes('ca khẩn')) || call.phase === 'case'
    const choices = isActive ? quickChoices(p, call) : []
    bodyHtml += `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <span class="meta-pill">${icon('AudioLines', 14)} ${state.speaking ? 'VNPT SmartVoice đang nói…' : isActive ? 'Đang trong cuộc gọi #' + call.id : 'Cuộc gọi #' + call.id + ' đã xong'}</span>
        <button class="chip" data-act="toggle-sound">${icon(state.ttsEnabled ? 'Volume2' : 'VolumeX', 15)} ${state.ttsEnabled ? 'Đang bật loa' : 'Đang tắt loa'}</button>
      </div>
      <div class="chat-box" id="chat-box" aria-live="polite">
        ${call.turns
          .map(
            (t) =>
              `<div class="bubble ${t.by}"><small>${t.by === 'bot' ? 'Trợ lý CareLoop (VNPT)' : esc(p.name)}</small>${esc(t.text)}</div>`,
          )
          .join('')}
      </div>`

    if (isActive) {
      bodyHtml += `
        <div class="quick-choices">
          ${choices.map((text, idx) => `<button class="chip" data-act="choice" data-id="${idx}" ${state.busy ? 'disabled' : ''}>${esc(text)}</button>`).join('')}
        </div>
        <form id="patient-reply" class="reply-form">
          <input id="reply-input" maxlength="500" placeholder="Bác nói hoặc gõ trả lời tại đây…" autocomplete="off" required>
          <button type="button" class="icon-btn ${state.listening ? 'recording' : ''}" data-act="mic" title="Nói bằng micro">${icon('Mic', 19)}</button>
          <button type="submit" class="icon-btn" title="Gửi">${icon('Send', 18)}</button>
        </form>
        <button class="btn urgent wide" data-act="emergency" ${state.busy ? 'disabled' : ''}>
          ${icon('Siren', 20)} PHÍM 5 · BÁO KHẨN CẤP NGAY
        </button>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          ${call.phase === 'verify' && call.turns.length === 1 ? `<button class="btn" data-act="noanswer">${icon('ClockAlert', 16)} Không bắt máy</button>` : '<span></span>'}
          <button class="btn" data-act="hangup">${icon('PhoneOff', 16)} Gác máy</button>
        </div>`
    } else {
      bodyHtml += `
        <div class="sync-banner ${isUrgent ? 'urgent' : ''}">
          <b>${esc(END_LABELS[call.phase] || 'Đã kết thúc')}</b>
          ${call.caseId ? `<br>Đã tạo <b>${code(call.caseId)}</b> và đẩy sang <b>Cổng Bệnh viện (Luồng 1)</b> ngay lập tức!` : ''}
        </div>
        ${
          call.caseId && isUrgent
            ? `<div class="quick-choices">
                <button class="chip" data-act="s4" data-id="alone">Bác ở một mình (giữ dây & 115)</button>
                <button class="chip" data-act="s4" data-id="someone_calling_115">Có người gọi 115</button>
                <button class="chip" data-act="s4" data-id="dropped">Mô phỏng rớt máy (gọi lại 45s)</button>
              </div>`
            : ''
        }
        <button class="btn primary wide" data-act="reset">${icon('PhoneOutgoing', 18)} Quay về màn hình chờ điện thoại</button>`
    }
  }

  $('#app').innerHTML = `
    <div class="phone-shell">
      <div class="phone-screen">
        <div class="status-bar">
          <span>VinaPhone 4G</span>
          <span>${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
        <div class="brandname-card">
          <div class="brandname-badge">${icon('PhoneCall', 13)} VNPT Voice Brandname · Đã xác thực</div>
          <h1>${esc(state.voiceBrandname)}</h1>
          <p>${call ? (call.parent ? 'Cuộc gọi lại xác nhận hỗ trợ' : 'Cuộc gọi hỏi thăm sức khỏe định kỳ') : 'Chế độ giả lập điện thoại người bệnh cao tuổi'}</p>
        </div>
        <div class="screen-body">${bodyHtml}</div>
      </div>
    </div>

    <aside class="side-card">
      <h2>Hướng dẫn demo 2 luồng song song</h2>
      <p>Đặt cửa sổ <b>Luồng 1 (Cổng Bệnh viện)</b> bên trái và <b>Luồng 2 (Điện thoại này)</b> bên phải:</p>
      <ol>
        <li>Bấm <b>Nhận cuộc gọi hỏi thăm ngay</b> để nghe trợ lý gọi bằng <b>VNPT SmartVoice thật</b>.</li>
        <li>Thử nhập năm sinh <b>${p.year}</b> rồi bấm <b>Phím 5 · Báo khẩn cấp</b> hoặc chọn <i>“Chiều mang dép thấy hơi chật”</i>.</li>
        <li>Quan sát ca mới bật lên ngay ở <b>Cổng Bệnh viện (/)</b> trong vòng 1–4 giây.</li>
        <li>Bên Cổng Bệnh viện, Điều dưỡng bấm <b>Tiếp nhận ca → Gọi lại xác nhận</b>: điện thoại này sẽ <b>tự đổ chuông</b> để người bệnh bấm <b>Nghe máy → Đã được hỗ trợ rồi</b> và đóng ca khép kín vòng lặp!</li>
      </ol>
    </aside>`

  const chatBox = $('#chat-box')
  if (chatBox) chatBox.scrollTop = chatBox.scrollHeight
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
      toast(`Đã chuyển ${code(state.call.caseId)} sang Cổng Bệnh viện!`)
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
  if (!SR)
    return toast('Trình duyệt chưa hỗ trợ nhận dạng giọng nói; bác hãy bấm nút gợi ý hoặc gõ chữ.')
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
    toast('Không nghe rõ từ micro. Bác thử bấm lại hoặc gõ chữ.')
    render()
  }
  r.onend = () => {
    recognition = null
    state.listening = false
    render()
  }
  r.start()
}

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
      toast('Đã ghi nhận không bắt máy (chuyển lịch gọi nhắc S1).')
      render()
    } else if (act === 'choice') {
      const p = currentPerson()
      const list = quickChoices(p, state.call)
      await sendTurn(list[Number(id)])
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
      toast(out.logNote || 'Đã cập nhật điều phối khẩn S4')
      render()
    } else if (act === 'reset') {
      stopAudio()
      state.call = null
      await syncState()
      render()
    } else if (act === 'toggle-sound') {
      state.ttsEnabled = !state.ttsEnabled
      localStorage.patientSound = String(state.ttsEnabled)
      if (!state.ttsEnabled) stopAudio()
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
    // Tự kiểm tra thay đổi từ Luồng 1 (ví dụ Điều dưỡng gọi lại xác nhận)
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

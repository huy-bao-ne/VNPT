import { comfort, connection } from './patient-comfort.js'
// Luồng 2 · Điện thoại cho Người cao tuổi (/patient)
// Thiết kế tối giản theo nguyên tắc tiếp cận người lớn tuổi:
// - Chữ lớn (18–24px), độ tương phản cao, mỗi bước chỉ 1 câu hỏi lớn + 2 đến 4 nút bấm khổng lồ.
// - Tự động đọc to bằng VNPT SmartVoice TTS (tốc độ chậm 0,9x), có nút "Nghe lại câu hỏi".
// - Nút "Bấm để nói" bằng micro và nút đỏ lớn "PHÍM 5 · BÁO KHẨN CẤP NGAY" luôn ở vị trí dễ bấm nhất.
// - Mọi tùy chọn kỹ thuật (chọn hồ sơ mẫu, chọn giọng 3 miền) giấu gọn trong nút "⚙ Chọn người bệnh mẫu".
import {
  clientHeaders,
  pauseForTurn,
  playVoice,
  recordVoice,
  endOfSpeechWaitMs,
  isUnfinished,
} from './voice-client.js'
import { isEcho } from './barge-in.js'
import { createCallMonitor } from './call-monitor.js'
import { askingAgain, fixWay } from './case-work.js'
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
  failed: 'Chưa xác minh được người nghe. Cuộc gọi đã dừng.',
  case: 'Đã chuyển thông tin sang phòng khám',
  done: 'Cảm ơn bác đã trả lời.',
  ended: 'Đã kết thúc cuộc gọi.',
  dropped: 'Cuộc gọi bị gián đoạn',
  missed: 'Bác chưa nghe máy — phòng khám sẽ gọi lại sau.',
  pending: 'Đã báo bác sĩ liên hệ hỗ trợ thêm cho bác.',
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
  ttsSpeed: Number(localStorage.patientTtsSpeed) || 1,
  call: null,
  liveCase: null,
  incoming: null,
  busy: false,
  speaking: false,
  listening: false,
  fillerNote: '',
  sending: '',
  pendingInterruptedDraft: false,
  draftThresholdMs: 500,
  mic: 'unused',
  limits: null,
  checking: false,
  offline: false,
  cutWords: '',
  unsent: null,
  heard: null,
  releasedId: null,
}

// Ca khẩn đã báo bác sĩ nhưng máy vẫn giữ, để biết ngay khi người bệnh ngừng phản hồi.
const isHeld = (call) =>
  call?.phase === 'case' &&
  state.releasedId !== call.id &&
  (state.liveCase?.id === call.caseId ? state.liveCase.priority : call.priority) === 0 &&
  !(state.liveCase?.id === call.caseId && state.liveCase.status === 'closed')
const isLive = (call) => Boolean(call && (ACTIVE_PHASES.has(call.phase) || isHeld(call)))

const CHECK_PROMPT = 'Bác ơi, bác còn nghe cháu nói không ạ?'
const MIC_HELP = {
  denied: 'Micro chưa được cấp quyền. Bác bấm biểu tượng ổ khóa cạnh địa chỉ trang để cho phép.',
  missing: 'Không tìm thấy micro. Bác cắm tai nghe có micro hoặc dùng nút bấm.',
  muted: 'Micro đang bị tắt tiếng, cháu không nghe được bác.',
  lost: 'Micro vừa bị ngắt, cháu không nghe được bác.',
}
let voiceActive = false
const monitor = createCallMonitor({
  limits: () => state.limits,
  // Mạng yếu có thể treo yêu cầu, nên quá 8 giây thì coi là chưa tới và gửi lại.
  send: (id, data) => api('calls/' + id + '/signal', data, 8000),
  onAsk() {
    state.checking = true
    speakCheck()
    render()
  },
  onLink(on) {
    state.offline = !on
    render()
    if (on) resend().catch(() => {})
  },
  onEnded(out) {
    const call = state.call
    if (state.busy || !call) return
    if (isHeld(call)) state.releasedId = call.id
    else if (ACTIVE_PHASES.has(call.phase) && !ACTIVE_PHASES.has(out.phase))
      state.call = {
        ...call,
        phase: out.phase,
        caseId: out.caseId || call.caseId,
        dropped: out.status === 'lost',
      }
    else return
    leaveHandsFree()
    stopAudio()
    render()
  },
})
setInterval(() => monitor.tick(), 500)
// Cập nhật bộ theo dõi theo trạng thái màn hình, gọi mỗi lần vẽ lại.
let shownCall = null
function syncMonitor() {
  if (shownCall !== state.call?.id) {
    shownCall = state.call?.id
    state.checking = false
    state.cutWords = ''
  }
  if (!state.limits || !isLive(state.call)) {
    state.checking = state.offline = false
    return monitor.stop()
  }
  monitor.set({
    speaking: state.speaking,
    busy: state.busy,
    handsFree: Boolean(handsFree),
    voice: voiceActive || (state.listening && !handsFree),
    // Người bệnh vừa xin chờ một chút thì đừng hỏi dồn.
    waiting: Boolean(state.call.turns?.at(-1)?.waiting),
    mic: state.mic,
  })
  monitor.watch(state.call.id, isHeld(state.call))
}
function setMic(mic) {
  const next = mic === 'on' && !handsFree ? 'unused' : mic
  if (next === state.mic) return
  state.mic = next
  if (next === 'lost' && handsFree) {
    leaveHandsFree()
    toast(MIC_HELP.lost)
  }
  render()
}
// Người bệnh chạm màn hình hoặc gõ phím nghĩa là vẫn còn liên lạc.
for (const type of ['pointerdown', 'keydown'])
  document.addEventListener(type, ({ target }) => {
    const act = target.closest?.('[data-act]')?.dataset.act
    if (['pickup', 'decline', 'hangup', 'reset'].includes(act)) return
    monitor.activity()
    if (!state.checking) return
    state.checking = false
    // Vẽ lại sau khi cú chạm đã hoàn tất, để không làm mất nút đang bấm.
    if (!act) render()
  })
window.addEventListener('offline', () => monitor.connection(false))
window.addEventListener('online', () => monitor.connection(true))

// Câu trả lời kẹt lại lúc mất mạng. Cuộc gọi còn thì gửi tiếp, đã đóng thì gửi bổ sung cho bác sĩ.
async function resend() {
  const { unsent } = state
  if (!unsent) return
  state.unsent = null
  try {
    await deliver(unsent)
  } catch (e) {
    // Mạng lại đứt giữa chừng thì giữ câu này cho lần sau.
    if (e.offline) state.unsent = unsent
    throw e
  }
}
async function deliver(unsent) {
  const { call } = await api('calls/' + unsent.id)
  if (call.turns.slice(unsent.version).some((t) => t.by === 'user')) {
    if (state.call?.id === unsent.id) await syncState()
    return render()
  }
  if (state.call?.id === unsent.id && isLive(state.call) && isLive({ ...state.call, ...call }))
    return sendTurn(unsent.text)
  const out = await monitor.late(unsent.id, unsent.text, (unsent.key ||= monitor.newKey()))
  if (out?.caseId && state.call?.id === unsent.id) {
    state.call = { ...state.call, phase: 'case', caseId: out.caseId, priority: 0 }
    toast(`Đã gửi lời bác tới bác sĩ, ${code(out.caseId)}.`)
  }
  render()
}

let handsFree = null
let speaker = localStorage.careSpeaker !== 'no'
let slowPause = localStorage.careSlowPause === 'yes'
// Gợi ý từ các cuộc gọi trước của chính người này. Người bệnh đã tự chọn trên máy thì không đụng vào.
let style = null
function useStyle(call) {
  if (call?.style) style = { callId: call.id, ...call.style }
  if (style && style.callId !== call?.id) style = null
}
const waitsLong = () => slowPause || (!localStorage.careSlowPause && Boolean(style?.wait))
const readingSpeed = () => localStorage.patientTtsSpeed ? state.ttsSpeed : style?.speed || state.ttsSpeed // prettier-ignore
document.addEventListener('change', ({ target }) => {
  if (target.id === 'speaker-mode') {
    speaker = target.checked
    localStorage.careSpeaker = speaker ? 'yes' : 'no'
    render()
  }
  if (target.id === 'slow-mode') {
    slowPause = target.checked
    localStorage.careSlowPause = slowPause ? 'yes' : 'no'
  }
})
function leaveHandsFree() {
  if (!handsFree) return
  handsFree.stream?.getTracks().forEach((t) => t.stop())
  handsFree = null
  voiceActive = false
  if (state.mic === 'on') state.mic = 'unused'
  stopAudio()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && handsFree) {
    leaveHandsFree()
    render()
  }
})
let reader = null
let recognition = null
let micStatus = ''
let toastTimer = null

function toast(msg) {
  const el = $('#toast')
  el.textContent = msg
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 3600)
}

clientHeaders['X-CareLoop-Client'] = 'patient'
async function api(path, body, wait) {
  const request = fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...clientHeaders },
          body: JSON.stringify(body),
          ...(wait ? { signal: AbortSignal.timeout(wait) } : {}),
        }
      : { headers: clientHeaders },
  )
  const r = await request.catch(() => {
    throw Object.assign(Error('Mất kết nối. Nếu đang nguy cấp, bác gọi ngay 115.'), {
      offline: true,
    })
  })
  const out = await r.json().catch(() => ({}))
  if (!r.ok)
    throw Object.assign(Error(out.error || 'Chưa kết nối được, bác thử bấm lại nhé.'), {
      status: r.status,
    })
  return out
}

function stopAudio() {
  if (recognition) {
    const old = recognition
    recognition = null
    old.abort()
    micStatus = ''
    state.listening = false
  }
  stopPlayback()
}
function stopPlayback() {
  if (reader) {
    reader.abort?.()
    reader.pause?.()
    reader = null
  }
  if (state.speaking) window.speechSynthesis?.cancel()
  state.speaking = false
  state.fillerNote = ''
}

// Đọc câu hỏi lại mà không ngắt micro đang nghe.
function speakCheck() {
  if (!state.ttsEnabled && !handsFree) return
  stopPlayback()
  state.speaking = true
  const end = () => {
    if (reader !== r) return
    reader = null
    state.speaking = false
    render()
  }
  let r
  if (state.voice.tts) {
    r = playVoice({ check: true }, end, end, {
      region: state.ttsRegion || state.voice.defaultRegion || 'female_north',
      speed: readingSpeed(),
      trackLevel: Boolean(handsFree),
    })
    reader = r
    r.start()
  } else if (window.speechSynthesis) {
    r = new SpeechSynthesisUtterance(CHECK_PROMPT)
    r.lang = 'vi-VN'
    r.rate = readingSpeed()
    r.onend = r.onerror = end
    reader = r
    speechSynthesis.speak(r)
    // Một số trình duyệt không báo đọc xong, nên tự kết thúc để bộ đếm chạy tiếp.
    setTimeout(end, 6000)
  } else state.speaking = false
}

// Nói chen mà không nghe ra lời nào thì đọc tiếp câu đang dở, tối đa hai lần cho mỗi lượt.
function resumeReading(from) {
  const key = state.call.id + ':' + state.call.turns.length
  state.resumed = state.resumed?.key === key ? state.resumed : { key, times: 0 }
  if (++state.resumed.times > 2) return toggleMic()
  speakBotTurn(state.call, false, from)
}
function speakBotTurn(call, force = false, from = 0) {
  useStyle(call)
  if (!isLive(call) || call.phase === 'verify') leaveHandsFree()
  if ((!state.ttsEnabled && !force && !handsFree) || !call?.turns?.length) return
  const lastBot = [...call.turns].reverse().find((t) => t.by === 'bot')
  if (!lastBot) return
  stopAudio()
  state.speaking = true
  render()
  // Đo từ lúc người bệnh nói xong tới lúc câu trả lời bắt đầu phát, không tính câu đệm.
  const { heard } = state
  state.heard = null
  const answered = () => {
    if (!heard || heard.callId !== call.id) return
    const { callId, turn, pauseMs, speechEnd, cutMs } = heard
    const totalMs = performance.now() - speechEnd
    api('telemetry/voice', { callId, turn, pauseMs, totalMs, cutMs }).catch(() => {})
  }
  if (state.voice.tts && call.turns.at(-1)?.by === 'bot') {
    const r = playVoice(
      call,
      () => {
        if (reader === r) {
          reader = null
          state.speaking = false
          state.fillerNote = ''
          render()
        }
      },
      (err) => {
        if (reader === r) {
          reader = null
          state.speaking = false
          state.fillerNote = ''
          stopAudio()
          leaveHandsFree()
          toast(err)
          render()
        }
      },
      {
        region: state.ttsRegion || state.voice.defaultRegion || 'female_north',
        speed: readingSpeed(),
        from,
        trackLevel: state.voice.stt,
        enableFiller: !handsFree,
        fillerDelayMs: 600,
        onFiller: (caption) => {
          if (reader !== r) return
          state.fillerNote = caption
          render()
        },
        onAnswer: answered,
        onFirstSound: ({ firstSoundMs, fillerUsed }) => {
          api('telemetry/voice', { firstSoundMs, fillerUsed })
            .then((res) => {
              if (res?.draftThresholdMs) state.draftThresholdMs = res.draftThresholdMs
            })
            .catch(() => {})
        },
      },
    )
    reader = r
    if (handsFree) toggleMic(true)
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
  reader = u
  u.onstart = answered
  u.onend = u.onerror = () => {
    if (reader !== u) return
    reader = null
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
        { label: `Tôi sinh năm ${p.year}`, text: String(p.year), tone: 'choice-ok' },
        { label: 'Trả lời năm 1900 (mẫu sai)', text: '1900', tone: 'soft' },
      ]
    case 'follow':
      if (call.turns.at(-1)?.suggestions)
        return call.turns.at(-1).suggestions.map((text) => ({
          text,
          label:
            text === 'Có'
              ? 'Có dấu hiệu vừa kể'
              : text === 'Không'
                ? 'Không có dấu hiệu vừa kể'
                : text,
          tone:
            text === 'Có' || text.includes('hơn.') || text === 'Nặng hơn'
              ? 'choice-warn'
              : 'choice-blue',
        }))
      if (call.turns.at(-1)?.topic === 'headache')
        return [
          { label: 'Có dấu hiệu vừa kể', text: 'Có', tone: 'choice-warn' },
          {
            label: 'Không, nhưng vẫn còn đau',
            text: 'Không, nhưng vẫn còn đau',
            tone: 'choice-blue',
          },
          { label: 'Tôi không chắc', text: 'Tôi không chắc', tone: 'soft' },
        ]
      return [
        {
          label: 'Từ hôm qua, hôm nay thấy mệt hơn',
          text: 'Từ hôm qua, hôm nay bác thấy mệt hơn.',
          tone: 'choice-warn',
        },
        { label: 'Tôi không nhớ rõ lắm', text: 'Bác không nhớ rõ.', tone: 'choice-blue' },
      ]
    case 'ask': {
      if (call.turns.at(-1)?.suggestions)
        return [...call.turns.at(-1).suggestions, 'Thuốc sắp hết, chỉ còn 2 viên'].map(
          (text, i) => ({
            text,
            label: text,
            tone: ['choice-ok', 'choice-blue', 'choice-warn', 'choice-warn'][i],
          }),
        )
      if (call.turns.at(-1)?.source)
        return [
          {
            text: 'Bệnh này có triệu chứng gì?',
            label: 'Bệnh này có triệu chứng gì?',
            tone: 'choice-blue',
          },
          { text: 'Tôi muốn gặp bác sĩ', label: 'Gặp bác sĩ', tone: 'soft' },
          { text: 'Không cần gì', label: 'Kết thúc', tone: 'choice-ok' },
        ]
      // Chỉ đổi gợi ý trong màn hình đóng vai. Máy chủ vẫn xử lý câu trả lời.
      const prompt = normalize(call.turns.at(-1)?.text)
      const sample = (text, tone = 'choice-warn') => ({ label: text, text, tone })
      if (call.turns.at(-1)?.topic === 'advice')
        return [
          sample('Mấy hôm nay đau đầu có phải do trời lạnh không?', 'choice-blue'),
          sample('Tôi hơi mệt'),
          sample('Hôm nay bác thấy nặng hơn hôm qua'),
          sample('Bác đau ngực và khó thở'),
        ]
      const medicine = sample('Thuốc sắp hết, chỉ còn 2 viên')
      const appointment = sample('Tôi muốn đổi lịch tái khám', 'choice-blue')
      const ok = sample('Tôi vẫn khỏe', 'choice-ok')
      const swelling = sample('Chiều mang dép thấy hơi chật')
      const options = [
        [
          /do huyet ap/,
          [sample('Huyết áp sáng nay 130/80', 'choice-blue'), sample('Tôi chưa đo huyết áp')],
        ],
        [/tuc nguc|hoa mat/, [ok, sample('Tôi thấy chóng mặt'), sample('Tôi đang tức ngực')]],
        [
          /thuoc xit|xit thuoc/,
          [sample('Tôi sắp hết thuốc xịt'), sample('Tôi cần phòng khám gọi lại')],
        ],
        [/thuoc|but tiem/, [medicine, sample('Tôi quên uống thuốc')]],
        [/dep|co chan/, [ok, swelling]],
        [/ke cao goi|hut hoi/, [ok, sample('Tôi đang khó thở')]],
        [
          /can nang/,
          [sample('Tôi tăng cân nhanh'), sample('Hôm nay tôi nặng 58 kg', 'choice-blue')],
        ],
        [/an uong/, [ok, sample('Dạo này bác ăn uống kém.')]],
        [/ban chan/, [ok, sample('Tôi thấy tê ở bàn chân')]],
        [/con can ho tro|trieu chung gi khac/, [sample('Không ạ.', 'choice-ok'), swelling]],
      ]
      const answers = options.find(([pattern]) => pattern.test(prompt))?.[1] || [ok, swelling]
      return [...new Set([...answers, medicine, appointment])].slice(0, 4)
    }
    case 'count':
      if (!call.med)
        return [
          {
            label: 'Tôi không nhớ tên thuốc',
            text: 'Bác không nhớ tên thuốc.',
            tone: 'choice-blue',
          },
        ]
      return [
        {
          label: `Còn 2 viên ${call.med}`,
          text: 'Bác đếm lại còn hai viên ' + call.med + '.',
          tone: 'choice-warn',
        },
        {
          label: `Còn 8 viên ${call.med}`,
          text: 'Còn tám viên ' + call.med + '.',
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
    case 'callback': {
      const last = call.turns.at(-1)
      const medicine = /thuốc/.test(last.asked || last.text)
      if (askingAgain(call))
        return medicine
          ? [
              { label: 'Đã nhận đủ', text: 'Đã nhận đủ thuốc rồi.', tone: 'choice-ok' },
              { label: 'Chưa nhận', text: 'Chưa nhận được thuốc.', tone: 'choice-warn' },
            ]
          : [
              { label: 'Đã được hỗ trợ', text: 'Đã được hỗ trợ rồi.', tone: 'choice-ok' },
              { label: 'Chưa được hỗ trợ', text: 'Chưa được hỗ trợ.', tone: 'choice-warn' },
            ]
      if (medicine)
        return [
          { label: 'Tôi đã nhận được thuốc', text: 'Đã nhận được thuốc rồi.', tone: 'choice-ok' },
          { label: 'Tôi chưa có thuốc', text: 'Tôi chưa có thuốc.', tone: 'choice-warn' },
        ]
      return [
        {
          label: 'Tôi đã được hỗ trợ rồi',
          text: 'Đã được hỗ trợ rồi.',
          tone: 'choice-ok',
        },
        { label: 'Chưa, tôi vẫn cần hỗ trợ thêm', text: 'Chưa được hỗ trợ.', tone: 'choice-warn' },
      ]
    }
    default:
      return []
  }
}

// Trạng thái bằng chữ ngay trên câu hỏi: lúc nào bác được nói, lúc nào cần chờ.
function talkState() {
  if (state.busy) return ['busy', icon('Clock3', 24), 'Đang xử lý']
  if (micStatus.includes('xin quyền')) return ['busy', icon('Mic', 24), 'Đang mở micro']
  if (state.speaking)
    return ['', '<span class="voice-bars" aria-hidden="true"><i></i><i></i><i></i></span>', 'Trợ lý đang nói'] // prettier-ignore
  if (!handsFree && !state.listening) return ['', icon('MessageSquareText', 24), 'Mời bác trả lời']
  if (/nhận dạng|xử lý/.test(micStatus)) return ['busy', icon('Clock3', 24), 'Đang xử lý']
  if (!micStatus || micStatus.startsWith('Chuẩn bị')) return ['busy', icon('Mic', 24), 'Chuẩn bị nghe'] // prettier-ignore
  return ['live', icon('Mic', 24), 'Đang nghe bác']
}

let syncId = 0
async function syncState() {
  const ticket = ++syncId
  const initial = state.call
  const data = await api('state?page=phone&person=' + state.personId)
  if (ticket !== syncId || initial !== state.call) return
  state.agenda = data.agenda
    ? {
        ...data.agenda,
        calls: data.agenda.calls.map((c) => ({
          ...c,
          label: END_LABELS[c.phase] || 'Đang kết nối',
        })),
      }
    : null
  state.botReady = data.testBotReady
  state.missedId = data.missedId
  state.limits = data.monitor
  state.people = data.people
  state.voice = data.voice || state.voice
  state.voiceBrandname = data.voiceBrandname || 'BV_NGOAITRU'
  state.personId = currentPerson()?.id
  if (initial && ACTIVE_PHASES.has(initial.phase)) {
    const latest = await api('calls/' + initial.id)
    if (ticket !== syncId || initial !== state.call) return
    if (latest.call.phase !== initial.phase || latest.call.turns.length !== initial.turns.length) {
      stopAudio()
      state.call = latest.call
      if (state.call.phase === 'count') state.call.med = latest.person.med
      speakBotTurn(state.call)
    }
  }
  const call = state.call
  state.incoming =
    !ACTIVE_PHASES.has(call?.phase) && data.calls[0]?.id !== call?.id ? data.calls[0] : null
  if (call?.caseId) {
    const tl = await api('cases/' + call.caseId)
    if (ticket !== syncId || call !== state.call) return
    state.liveCase = tl.item
  } else state.liveCase = null
  state.revision = data.revision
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
  const choice = (name, value, on, label, off = '') =>
    `<label class="tile-choice"><input type="radio" name="${name}" value="${esc(value)}" ${on ? 'checked' : ''} ${off}><span>${label}</span></label>`
  const voiceLabel = (label) => {
    const [, sex, place] = label.replace(' (VNPT)', '').match(/^(\S+) (.+)$/) || [, label, '']
    return `<b>${esc(sex)}</b> ${esc(place)}`
  }
  drawer.innerHTML = `
    <div class="demo-grid">
      <h2>Hồ sơ và giọng đọc</h2>
      <label class="field">Đóng vai người bệnh mẫu
        <select id="pick-person" ${state.busy || ACTIVE_PHASES.has(state.call?.phase) ? 'disabled' : ''}>
          ${state.people.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)} (${x.year})</option>`).join('')}
        </select>
      </label>
      <fieldset><legend>Giọng đọc VNPT SmartVoice (3 miền)</legend><div class="tile-group voices">
        ${voices.map((v) => choice('pick-region', v.id, v.id === activeRegion, voiceLabel(v.label), state.voice.tts ? '' : 'disabled')).join('')}
      </div></fieldset>
      <fieldset><legend>Tốc độ nói cho người cao tuổi</legend><div class="tile-group">
        ${choice('pick-speed', '0.9', state.ttsSpeed === 0.9, '<b>0,9x</b> Chậm rõ (khuyên dùng)')}
        ${choice('pick-speed', '1', state.ttsSpeed === 1, '<b>1,0x</b> Chuẩn')}
        ${choice('pick-speed', '1.1', state.ttsSpeed === 1.1, '<b>1,1x</b> Nhanh hơn')}
      </div></fieldset>
      <label class="toggle-row">
        <input type="checkbox" id="pick-sound" ${state.ttsEnabled ? 'checked' : ''}>
        <span>Tự động đọc to câu hỏi</span>
      </label>
    </div>`
}

function renderLogin() {
  $('#app').innerHTML = `
    <div class="phone-shell">
      <div class="phone-screen scr-home">
        <div class="caller-header">
          <div class="caller-top"><img class="callmark" src="/logo.svg" alt=""><div class="verified-tag">CareLoop · Cuộc gọi thử</div></div>
          <h1>Mở Điện thoại Người bệnh</h1>
          <p>Nhập mật khẩu phiên thử để bắt đầu.</p>
        </div>
        <div class="screen-body">
          <form id="patient-login" class="choice-stack">
            <input type="hidden" name="role" value="patient">
            <label class="field">Mật khẩu người bệnh (CARELOOP_PATIENT_PASSWORD)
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
  b.hidden = !state.voice.tts
  b.textContent = 'Giọng miền ' + label
}
function render() {
  if (!state.session?.role) return renderLogin()
  const p = currentPerson()
  if (!p) return
  syncMonitor()
  updateLab()
  renderDrawer()
  updateDialectBtn()
  const previous = $('#app').dataset.turn
  const call = state.call
  const turn = [state.personId, call?.id, call?.turns.length, call?.phase, state.incoming?.id].join(
    ':',
  )
  const draft = previous === turn ? $('#reply-input')?.value : ''
  const editing = previous === turn && $('.extra-tools')?.open
  const typing = editing && document.activeElement === $('#reply-input')
  const isActive = Boolean(call && ACTIVE_PHASES.has(call.phase))

  let bodyHtml = isLive(call) && !state.incoming ? alertsHtml() : ''
  // Kiểu màn và các nút nằm cố định ở cuối màn.
  let screen = 'home'
  let dockHtml = ''

  // Chuông gọi đến từ bác sĩ (khi bên Cổng Bệnh viện bấm Gọi lại xác nhận)
  if (state.incoming && !isActive) {
    screen = 'ring'
    bodyHtml += `
      <div class="ring-banner">
        <strong>${icon('PhoneIncoming', 22)} Phòng khám đang gọi cho bác!</strong>
        <p>${esc(state.voiceBrandname)} gọi ${state.incoming.callback ? 'lại vì cuộc gọi vừa rồi bị gián đoạn.' : state.incoming.parent ? 'xác nhận bác đã được hỗ trợ chưa.' : 'để hỏi thăm bác.'}</p>
      </div>`
    dockHtml = `<div class="ring-actions">
          <button class="big-btn soft" data-act="decline" data-id="${state.incoming.id}">Để sau</button>
          <button class="big-btn green" data-act="pickup" data-id="${state.incoming.id}">${icon('PhoneCall', 24)} Nghe máy</button>
        </div>`
  } else if (!call) {
    bodyHtml += `
      <div class="greeting-box">
        <p>Bác có thể trả lời bằng giọng nói hoặc chọn câu trả lời trên màn hình.</p>
      </div>
      ${state.missedId ? '<button class="big-btn blue" data-act="return-call">Gọi lại phòng khám</button>' : ''}
      <button class="big-btn green" data-act="start" ${state.busy ? 'disabled' : ''}>
        ${icon('PhoneCall', 24)} Nhận cuộc gọi hỏi thăm ngay
      </button>
      <button class="big-btn soft" data-act="advice">Hỏi về sức khỏe</button>`
    dockHtml = `<button class="big-btn red" data-act="sos-now" ${state.busy ? 'disabled' : ''}>
        ${icon('TriangleAlert', 28)} <span>GỌI KHẨN CẤP NGAY (PHÍM 5)</span>
      </button>`
  } else if (isActive) {
    screen = 'talk'
    // Màn hình đang nghe gọi: 1 câu hỏi thật to + nút trả lời cỡ đại + nút micro + nút khẩn đỏ
    const lastBot = [...call.turns].reverse().find((t) => t.by === 'bot')
    const unclear = askingAgain(call)
    const choices = handsFree && !unclear ? [] : elderlyChoices(p, call)
    const canTalk = call.phase !== 'verify' && state.voice.stt && state.voice.tts
    const lastSpoken = call.turns
      .slice(3)
      .filter((t) => t.by === 'user' && !t.text.includes('[Đã ẩn'))
      .at(-1)
    // Câu máy vừa nghe được hiện ngay khi đang gửi, để bác biết máy nghe đúng hay nhầm.
    const heard = state.busy ? state.sending : lastSpoken?.answer === 'redo' ? '' : lastSpoken?.text
    const fix = state.busy ? '' : fixWay(call)
    const [tone, sign, now] = talkState()
    bodyHtml += `
      <div class="bot-prompt-card">
        <div class="prompt-label">
          <strong class="talk-state ${tone}" role="status">${sign} ${now}</strong>
          <span>#${call.id}</span>
        </div>
        <p class="prompt-text">${esc(lastBot?.text || '')}</p>
        ${sourceHtml(lastBot?.source)}
      </div>

      <div class="choice-stack">
        ${!handsFree && call.phase === 'ask' ? '<b class="sample-label">Gợi ý trả lời cho hồ sơ mẫu</b>' : ''}
        <div class="choices ${unclear ? 'pair' : ''}">${choices
          .map(
            (c, idx) =>
              `<button class="big-btn ${c.tone}" data-act="choice" data-id="${idx}" ${state.busy ? 'disabled' : ''}>${esc(c.label)}</button>`,
          )
          .join('')}</div>
        ${
          heard && (handsFree || unclear)
            ? `<div class="heard ${unclear && !state.busy ? 'unclear' : ''}">
          <p>Bác vừa nói · <q>${esc(heard)}</q></p>
          ${
            fix === 'edit'
              ? `<button class="big-btn soft" data-act="fix">Sửa</button>
          <small>${unclear ? '<b>Cháu chưa rõ ý bác.</b> Bác nói lại, hoặc chọn một câu ở trên.' : 'Cháu nghe nhầm thì bác nói lại, hoặc bấm Sửa.'}</small>`
              : fix === 'redo'
                ? `<button class="big-btn soft" data-act="redo">Trả lời lại</button>
          <small>Cháu nghe nhầm thì bác bấm Trả lời lại.</small>`
                : ''
          }
        </div>`
            : ''
        }
        ${
          canTalk
            ? `<div class="free-talk">
          ${
            handsFree
              ? ''
              : `<div class="talk-options">
            <label><input type="checkbox" id="speaker-mode" ${speaker ? 'checked' : ''}> Loa ngoài · chống vọng</label>
            <label><input type="checkbox" id="slow-mode" ${slowPause ? 'checked' : ''}> Chờ lâu hơn khi tôi nói chậm</label>
          </div>`
          }
          ${handsFree && speaker && state.speaking ? '<button class="big-btn blue" data-act="speak-now">Dừng đọc để tôi nói</button>' : ''}
          <small>${handsFree ? esc(state.busy ? 'Bác chờ cháu một chút nhé.' : state.speaking && !micStatus.includes('xin quyền') ? state.fillerNote || 'Bác cứ nói chen, trợ lý sẽ dừng lại' : micStatus.includes('xin quyền') ? micStatus + ' Trình duyệt hỏi thì bác bấm Cho phép.' : micStatus || 'Bác chờ cháu mở micro nhé.') : (speaker ? 'Có thể nói chen cả khi dùng loa ngoài. ' : 'Chế độ tai nghe: đeo tai nghe để trợ lý dừng nhanh hơn. ') + 'Tự gửi giọng nói tới VNPT khi ngừng nói. Chỉ dùng dữ liệu mẫu.'}</small>
        </div>`
            : ''
        }
        ${
          call.phase === 'verify' || handsFree
            ? ''
            : `<button class="big-btn mic-btn ${state.listening ? 'recording' : ''}" data-act="mic" ${state.busy ? 'disabled' : ''}>
          ${icon('Mic', 22)} ${state.listening ? 'Dừng ghi âm' : 'Bấm để nói'}
        </button>
        <small role="status">${esc(micStatus || (state.voice.stt ? 'Ghi tối đa 30 giây và gửi giọng nói đến VNPT. CareLoop không lưu bản ghi này.' : 'Dùng nhận dạng giọng nói của trình duyệt.'))} Kiểm tra lời vừa nói trước khi bấm Gửi.</small>`
        }
      </div>`
    dockHtml = `
      <div class="tools">
        <button class="tool" data-act="replay">${icon('Volume2', 24)}<span>Nghe lại <i>câu hỏi</i></span></button>
        <details class="extra-tools">
          <summary class="tool">${icon('FileText', 24)}<span>Gõ chữ <i>hoặc xem lại lời thoại (${call.turns.length} lượt)</i></span></summary>
          <form id="patient-reply" class="reply-form">
            <input id="reply-input" maxlength="500" aria-label="Câu trả lời của bác" placeholder="Gõ câu trả lời tại đây…" autocomplete="off" required>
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
        </details>
        ${
          canTalk
            ? `<button class="tool ${handsFree ? 'on' : ''}" data-act="handsfree" aria-pressed="${Boolean(handsFree)}" ${state.busy && !handsFree ? 'disabled' : ''}>${icon('Mic', 24)}<span><i>${handsFree ? 'Tắt' : 'Bật trò chuyện'}</i> Rảnh tay</span></button>`
            : ''
        }
        ${call.phase === 'verify' && call.turns.length === 1 ? `<button class="tool" data-act="noanswer">${icon('PhoneOff', 24)}<span>Không bắt máy</span></button>` : ''}
        <button class="tool" data-act="hangup">${icon('PhoneOff', 24)}<span>Gác máy</span></button>
      </div>
      <button class="big-btn red" data-act="emergency" ${state.busy ? 'disabled' : ''}>
        ${icon('TriangleAlert', 28)} <span>PHÍM 5 · BÁO KHẨN CẤP NGAY</span>
      </button>`
  } else {
    // Màn hình kết thúc cuộc gọi rõ ràng, trấn an người bệnh
    const lc = state.liveCase?.id === call.caseId ? state.liveCase : null
    const isUrgent = call.phase === 'case' && (lc?.priority ?? call.priority) === 0
    screen = isUrgent ? 'sos' : 'end'
    const step = lc?.status === 'closed' ? 2 : lc?.status === 'taken' ? 1 : 0
    const lastBot = [...call.turns].reverse().find((t) => t.by === 'bot')
    const held = isHeld(call)
    const liveStatusBlock = call.caseId
      ? `<div class="live-tracker ${lc?.status === 'closed' ? 'done' : lc?.status === 'taken' ? 'taken' : 'waiting'}" role="status">
        <strong>${lc?.status === 'closed' ? 'Phòng khám đã đóng ca' : lc?.status === 'taken' ? 'Phòng khám đã tiếp nhận' : call.parent && !lc ? 'Đang cập nhật kết quả' : 'Đang chờ tiếp nhận'}</strong>
        <span>${code(call.caseId)} · ${lc?.status === 'closed' ? (lc.resolution === 'confirm' ? 'Bác đã xác nhận được hỗ trợ.' : 'Nhân viên đã ghi lại kết quả xử lý.') : lc?.status === 'taken' ? 'Đã có người nhận. Phòng khám sẽ gọi lại cho bác.' : 'Có người nhận thì màn hình này sẽ báo cho bác.'}</span>
        <ol class="track" aria-hidden="true">${['Chờ nhận', 'Có người nhận', 'Xong']
          .map(
            (name, i) => `<li class="${i < step ? 'past' : i === step ? 'now' : ''}">${name}</li>`,
          )
          .join('')}</ol>
      </div>`
      : ''
    bodyHtml += `
      <div class="result-card ${isUrgent ? 'urgent' : ''}">
        <i class="mark">${icon(isUrgent ? 'PhoneCall' : call.dropped || ['missed', 'failed', 'dropped'].includes(call.phase) ? 'PhoneOff' : 'Check', 28)}</i>
        <strong>${esc(call.dropped ? END_LABELS.dropped : END_LABELS[call.phase] || 'Đã xong cuộc gọi')}</strong>
        <div>${call.dropped || call.phase === 'dropped' ? 'Cháu chưa nghe bác trả lời. Phòng khám sẽ tự gọi lại cho bác.' : call.phase === 'missed' ? 'Bác có thể gọi lại khi thuận tiện.' : call.phase === 'ended' ? 'Bác đã gác máy.' : esc(lastBot?.text || '')}</div>
        ${call.phase === 'missed' ? '<button class="big-btn blue" data-act="return-call">Gọi lại phòng khám</button>' : ''}
      </div>
      ${liveStatusBlock}
      ${
        call.caseId && isUrgent && lc?.status !== 'closed'
          ? `<div class="choice-stack">
              ${held ? holdHtml() : ''}
              <button class="big-btn choice-warn" data-act="s4" data-id="alone">Tôi đang ở một mình (giữ máy giúp tôi)</button>
              <button class="big-btn choice-blue" data-act="s4" data-id="someone_calling_115">Có người nhà đang gọi 115 rồi</button>
            </div>`
          : ''
      }
`
    dockHtml = `<button class="big-btn blue" data-act="reset">
        ${icon(held ? 'PhoneOff' : 'ArrowLeft', 22)} ${held ? 'Gác máy' : 'Quay về màn hình chính'}
      </button>`
  }

  $('#app').dataset.turn = turn
  $('#app').innerHTML = `
    <div class="phone-shell">
      <div class="phone-screen scr-${screen}">
        <div class="caller-header">
          <div class="caller-top"><img class="callmark" src="/logo.svg" alt=""><h1>${esc(state.voiceBrandname)}</h1><div class="verified-tag">CareLoop · Cuộc gọi thử</div></div>
          ${screen === 'home' ? `<h2>Chào bác ${esc(p.name.split(' ').at(-1))}!</h2>` : ''}
          <p>${state.incoming ? 'Cuộc gọi đến' : call ? (call.parent ? 'Bác sĩ gọi lại xác nhận' : 'Trợ lý gọi hỏi thăm sức khỏe') : 'Bác ' + esc(p.name) + ' · Đang chờ cuộc gọi'}</p>
        </div>
        <div class="screen-body">${bodyHtml}
          <div class="safety-pledge">${icon('ShieldCheck', 22)}<span>Không gọi 115 thật. Phòng khám không bao giờ hỏi tiền, mã OTP hay số CCCD qua điện thoại.</span></div>
        </div>
        ${dockHtml ? `<div class="dock">${dockHtml}</div>` : ''}
      </div>
    </div>`
  if (editing && $('.extra-tools')) {
    $('.extra-tools').open = true
    $('#reply-input').value = draft
    if (typing) $('#reply-input').focus({ preventScroll: true })
  }
  if (previous && previous !== turn) window.scrollTo(0, 0)
  comfort(state, esc)
}

// Cảnh báo của cuộc gọi: AI đang hỏi lại, mất mạng hoặc micro không hoạt động.
function alertsHtml() {
  const lost = monitor.lost && !state.offline
  return [
    state.offline
      ? `<div class="link-alert red" role="alert">${icon('WifiOff', 24)}<span><b>Mất kết nối Internet</b>Cháu đang thử kết nối lại. Nếu đang nguy cấp, bác gọi ngay 115.</span></div>`
      : '',
    MIC_HELP[state.mic]
      ? `<div class="link-alert" role="alert">${icon('MicOff', 24)}<span><b>Lỗi thiết bị</b>${MIC_HELP[state.mic]}</span></div>`
      : '',
    state.checking || lost
      ? `<div class="link-alert blue" role="alert"><span><b>${CHECK_PROMPT}</b>${lost ? 'Cháu chưa nghe bác trả lời nên đã báo phòng khám. Phòng khám sẽ gọi lại.' : 'Bác nói hoặc bấm nút dưới đây nhé.'}</span>
          <button class="big-btn green" data-act="here">Tôi vẫn nghe</button></div>`
      : '',
  ].join('')
}
// Màn hình giữ máy sau khi đã báo khẩn: vẫn nghe tiếp để biết người bệnh còn phản hồi.
function holdHtml() {
  const canTalk = state.voice.stt && state.voice.tts
  const status = state.busy
    ? 'Đang ghi lại lời bác…'
    : state.speaking
      ? 'Trợ lý đang nói…'
      : micStatus || 'Cháu đang nghe, bác cứ nói nhé.'
  return `<div class="hold-line" role="status">${icon('PhoneCall', 20)}<span><b>Cháu vẫn đang giữ máy với bác</b>${handsFree ? esc(status) : 'Bác cần gì cứ nói hoặc bấm nút.'}</span></div>
    ${canTalk ? `<button class="big-btn ${handsFree ? 'soft' : 'green'}" data-act="handsfree">${icon('Mic', 22)} ${handsFree ? 'Tắt rảnh tay' : 'Bật micro để nói tiếp'}</button>` : ''}`
}

async function sendTurn(text, tapped = false, voiced = null) {
  if (state.busy || !state.call || !text?.trim()) return
  syncId++
  stopAudio()
  state.busy = true
  state.sending = text.trim()
  render()
  const interruptedDraft = state.pendingInterruptedDraft
  state.pendingInterruptedDraft = false
  const sent = { id: state.call.id, version: state.call.turns.length, text: text.trim() }
  const draft = state.cutWords
  const held = isHeld(state.call)
  try {
    const { repeat, ...call } = held
      ? await api('calls/' + sent.id + '/hold', { text: sent.text })
      : await api('calls/' + sent.id + '/turn', {
          text: sent.text,
          version: sent.version,
          ...(interruptedDraft ? { interruptedDraft: true } : {}),
          ...(tapped ? { tapped: true } : {}),
          ...(draft ? { draft } : {}),
          ...(voiced?.barged ? { interrupted: true, unheard: voiced.unheard === true } : {}),
        })
    state.call = call
    state.heard =
      voiced?.speechEnd && !repeat ? { ...voiced, callId: sent.id, turn: sent.version } : null
    state.cutWords = ''
    state.checking = false
    monitor.reset()
    if (held) {
      render()
      return speakBotTurn(state.call)
    }
    if (state.hangupRequested) {
      if (ACTIVE_PHASES.has(state.call.phase))
        state.call = await api('calls/' + state.call.id + '/end', {})
      return
    }
    if (state.call.phase === 'count')
      state.call.med = (await api('calls/' + state.call.id)).person.med
    if (state.hangupRequested) {
      state.call = await api('calls/' + state.call.id + '/end', {})
      return
    }
    render()
    speakBotTurn(state.call)
    if (state.call.caseId && state.call.phase === 'case') {
      toast(`Đã báo ca ${code(state.call.caseId)} sang Cổng Bệnh viện!`)
    }
  } catch (err) {
    if (err.offline) {
      state.unsent = { ...sent, text: [draft, sent.text].filter(Boolean).join(' ') }
      state.cutWords = ''
      monitor.connection(false)
    }
    leaveHandsFree()
    throw err
  } finally {
    state.hangupRequested = false
    state.busy = false
    render()
  }
}

window.addEventListener('pagehide', () => {
  leaveHandsFree()
  stopAudio()
})

// Đưa câu máy nghe được vào ô gõ chữ, để bác sửa trước khi gửi.
function editReply(text) {
  const input = $('#reply-input')
  if (!input) return
  $('.extra-tools').open = true
  input.value = text
  input.focus()
  toast('Bác kiểm tra lại rồi bấm Gửi nhé.')
}

function toggleMic(duringPlayback = false) {
  const initial = state.call
  if (!initial || initial.phase === 'verify' || (state.busy && !duringPlayback)) return
  if (recognition) {
    recognition.stop()
    return
  }
  if (!duringPlayback) stopAudio()
  let r
  const session = handsFree
  const current = () => recognition === r && state.call === initial
  function finish(text, err, meta = {}) {
    if (!current()) return
    recognition = null
    state.listening = false
    voiceActive = false
    micStatus = ''
    state.pendingInterruptedDraft = Boolean(meta?.interruptedDraft)
    if (session && session === handsFree) {
      // Tiếng loa lọt vào micro không phải lời người bệnh, nên bỏ đi và đọc tiếp.
      const lastBot = initial.turns.findLast((t) => t.by === 'bot')?.text || ''
      const echo = meta?.barged && text && isEcho(text, lastBot)
      if (echo || (meta?.barged && ['idle', 'unclear'].includes(meta.code))) {
        if (monitor.id && !isHeld(initial)) return resumeReading(meta.part)
      }
      // Im lặng hoặc nghe chưa rõ thì cứ nghe tiếp, bộ theo dõi sẽ quyết định lúc hỏi lại.
      if (monitor.id && ['idle', 'unclear'].includes(meta?.code)) {
        if (meta.code === 'unclear') toast('Cháu chưa nghe rõ. Bác nói lại giúp cháu nhé.')
        toggleMic(state.speaking)
        return
      }
      if (text && !err && !isHeld(initial) && !state.cutWords && isUnfinished(text)) {
        state.cutWords = text.trim().slice(0, 300)
        toggleMic()
        monitor
          .cut(state.cutWords, initial.turns.length)
          .then((out) => {
            if (state.call !== initial) return
            // Máy chủ đã nhận câu này ở lần gửi trước, chỉ cần lấy kết quả.
            if (!out) return syncState().then(render)
            if (!out.call) return
            state.cutWords = ''
            state.call = out.call
            monitor.reset()
            speakBotTurn(state.call)
            render()
          })
          .catch(() => {})
        return
      }
      if (!text?.trim() || err || text.length > 500) {
        leaveHandsFree()
        render()
        return toast(err || 'Chưa nhận được câu hợp lệ. Bác bật lại rảnh tay nhé.')
      }
      sendTurn(text, false, meta).catch((e) => toast(e.message))
      return
    }
    render()
    if (!text) return toast(err || 'Chưa nghe rõ. Bác thử nói lại hoặc gõ chữ nhé.')
    editReply(text)
  }
  let quietAt = 0
  const waitMs = endOfSpeechWaitMs(initial.phase)
  if (state.voice.stt) {
    r = recordVoice(
      (text, _recording, meta) => finish(text, '', meta),
      (err, code, meta) => finish('', err, { ...meta, code }),
      (msg) => {
        if (!current()) return
        micStatus = msg
        render()
      },
      {
        session,
        onMic: (mic) => {
          if (!session || session === handsFree) setMic(mic)
        },
        onVoice: () => {
          if (!current()) return
          voiceActive = true
          syncMonitor()
        },
        ...(monitor.id ? { idleMs: 60000 } : {}),
        isSpeaking: () => current() && state.speaking,
        duck: (quiet) => {
          if (!current()) return
          reader?.duck?.(quiet)
          if (quiet) quietAt = performance.now()
        },
        outputLevel: () => reader?.level?.() ?? 0,
        // Người bệnh nói chen: bỏ câu đang đọc cùng các câu còn lại, ghi lại đã im nhanh tới đâu.
        interrupt: (onset) => {
          if (!current() || handsFree !== session || !state.speaking) return null
          const out = {
            cutMs: Math.max(0, Math.round(quietAt - onset)),
            unheard: reader?.unheard ?? false,
            part: reader?.part ?? 0,
          }
          stopPlayback()
          state.checking = false
          return out
        },
        slow: waitsLong(),
        // Mã cuộc gọi và số lượt để máy chủ ghi đúng thời gian nhận diện của lượt này.
        id: initial.id,
        version: initial.turns.length,
        retain: 'no',
        local: 'no',
        autoStopMs: session ? pauseForTurn(initial.phase, waitsLong()) : waitMs,
        draftMs: state.draftThresholdMs,
      },
    )
  } else {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) return toast('Trình duyệt chưa hỗ trợ micro. Bác có thể bấm nút hoặc gõ chữ.')
    r = new SR()
    r.lang = 'vi-VN'
    r.continuous = true
    r.interimResults = true
    let transcript = '',
      endTimer = null,
      draftTimer = null,
      draftStarted = false,
      interruptedDraft = false
    const clearTimers = () => {
      clearTimeout(endTimer)
      clearTimeout(draftTimer)
    }
    r.onresult = (e) => {
      if (!current()) return
      transcript = Array.from(e.results)
        .map((x) => x[0]?.transcript || '')
        .join(' ')
        .trim()
      if (draftStarted) {
        interruptedDraft = true
        draftStarted = false
      }
      clearTimers()
      const adaptiveMs = endOfSpeechWaitMs(initial.phase, transcript)
      draftTimer = setTimeout(() => {
        if (!current()) return
        draftStarted = true
        micStatus = `Đang chuẩn bị nháp (${(state.draftThresholdMs / 1000).toFixed(1)}s)…`
        render()
      }, state.draftThresholdMs)
      endTimer = setTimeout(() => {
        clearTimers()
        try {
          r.stop()
        } catch {}
      }, adaptiveMs)
    }
    r.onerror = (e) => {
      if (e.error === 'not-allowed') setMic('denied')
      if (e.error === 'audio-capture') setMic('missing')
      clearTimers()
      finish(transcript, '', { interruptedDraft })
    }
    r.onend = () => {
      clearTimers()
      finish(transcript, '', { interruptedDraft })
    }
  }
  recognition = r
  state.listening = true
  render()
  try {
    r.start()
  } catch {
    finish('', 'Không mở được micro.')
  }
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
  if (!btn) return
  if (btn.dataset.act === 'speak-now' && handsFree && speaker) {
    stopPlayback()
    micStatus = 'Chuẩn bị nghe…'
    render()
    return
  }
  if (btn.dataset.act === 'handsfree' && handsFree) {
    leaveHandsFree()
    render()
    return
  }
  if (state.busy) {
    if (btn.dataset.act === 'hangup' && handsFree) {
      leaveHandsFree()
      state.hangupRequested = true
      render()
    }
    return
  }
  cancelTestAudio()
  syncId++
  const act = btn.dataset.act
  const id = btn.dataset.id
  try {
    if (act === 'handsfree') {
      if (!isLive(state.call) || state.call.phase === 'verify' || document.hidden) return
      if (recognition) stopAudio()
      handsFree = { speaker }
      state.mic = 'unused'
      toggleMic(state.speaking)
      return
    }
    if (['reset', 'hangup', 'noanswer', 'emergency', 'decline'].includes(act)) leaveHandsFree()
    if (act === 'here') {
      state.checking = false
      render()
    } else if (['start', 'return-call', 'advice'].includes(act)) {
      state.busy = true
      render()
      state.call = await api('calls', {
        person: state.personId,
        ...(act === 'return-call'
          ? { missedId: state.call?.phase === 'missed' ? state.call.id : state.missedId }
          : {}),
        ...(act === 'advice' ? { advice: true } : {}),
      })
      state.missedId = null
      state.liveCase = null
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
      if (state.call.caseId) toast(`Đã báo khẩn ${code(state.call.caseId)} tới bác sĩ trực!`)
    } else if (act === 'pickup') {
      state.busy = true
      render()
      const ctx = await api('calls/' + Number(id))
      if (ctx.call.person !== state.personId) throw Error('Cuộc gọi không khớp với hồ sơ đã chọn.')
      state.call = ctx.call
      if (state.call.phase === 'count') state.call.med = ctx.person.med
      state.liveCase = null
      state.incoming = null
      state.busy = false
      render()
      speakBotTurn(state.call)
    } else if (act === 'decline') {
      state.busy = true
      await api(
        'calls/' + Number(id) + (state.incoming?.phase === 'verify' ? '/no-answer' : '/end'),
        {},
      )
      state.busy = false
      state.incoming = null
      await syncState()
      toast('Đã ghi nhận bác chưa nghe máy.')
      render()
    } else if (act === 'replay') {
      speakBotTurn(state.call, true)
    } else if (act === 'choice') {
      const p = currentPerson()
      const list = elderlyChoices(p, state.call)
      if (list[Number(id)]) await sendTurn(list[Number(id)].text, true)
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
      state.call = { ...out, priority: state.call.priority }
      toast(out.logNote || 'Đã báo tình huống cho bác sĩ trực')
      if (id === 'someone_calling_115') {
        leaveHandsFree()
        state.releasedId = state.call.id
      } else if (handsFree) speakBotTurn(state.call)
      render()
    } else if (act === 'reset') {
      stopAudio()
      if (isHeld(state.call)) monitor.hangup()
      state.call = null
      state.liveCase = null
      await syncState()
      render()
    } else if (act === 'mic') {
      toggleMic()
    } else if (act === 'redo') {
      await sendTurn('Cháu nghe nhầm rồi.', true)
    } else if (act === 'fix') {
      const said = state.call.turns.findLast((t) => t.by === 'user')
      leaveHandsFree()
      stopAudio()
      render()
      editReply(said.text)
    }
  } catch (err) {
    state.busy = false
    toast(err.message)
    render()
  }
})

document.addEventListener('change', async (e) => {
  if (e.target.id === 'pick-person') {
    if (state.busy || ACTIVE_PHASES.has(state.call?.phase)) return
    stopAudio()
    state.call = state.liveCase = state.incoming = null
    state.busy = true
    state.personId = Number(e.target.value)
    localStorage.patientPersonId = String(state.personId)
    $('#demo-drawer').hidden = true
    await syncState().catch(() => toast('Chưa tải được hồ sơ. Vui lòng thử lại.'))
    state.busy = false
    render()
  } else if (e.target.id === 'pick-sound') {
    state.ttsEnabled = e.target.checked
    if (!e.target.checked && handsFree) {
      leaveHandsFree()
      render()
    }
    localStorage.patientSound = String(state.ttsEnabled)
  } else if (e.target.name === 'pick-region') {
    state.ttsRegion = e.target.value
    localStorage.patientTtsRegion = state.ttsRegion
    updateDialectBtn()
  } else if (e.target.name === 'pick-speed') {
    state.ttsSpeed = Number(e.target.value) || 1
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
      await sendTurn(val, true)
    }
  } catch (err) {
    toast(err.message)
  }
})

async function boot() {
  try {
    const s = await api('session')
    if (!s.role && !s.secure) {
      await api('auth/token', { role: 'patient' })
      state.session = { ...s, role: 'patient' }
    } else {
      state.session = s
    }
    if (state.session.role) await syncState()
    render()
    setInterval(async () => {
      if (!state.session?.role || state.busy || document.hidden) return
      try {
        const rev = await api('revision')
        connection(false)
        if (!state.busy && rev.revision !== state.revision) {
          await syncState()
          render()
        }
      } catch {
        connection(true)
      }
    }, 2500)
  } catch {
    $('#app').innerHTML =
      '<div class="phone-shell"><div class="loading">Chưa kết nối được máy chủ CareLoop.</div></div>'
  }
}

boot()

let testMic,
  audioUrl,
  pending = false
const statusOf = (id, value, ok = false) => {
  const node = $('#' + id)
  node.textContent = value
  node.dataset.ok = String(ok)
}
function updateLab() {
  $('#lab').hidden = Boolean(handsFree)
  for (const [id, ready] of [
    ['stt', state.voice.stt],
    ['tts', state.voice.tts],
    ['bot', state.botReady],
  ]) {
    if (!$('#' + id).textContent || !ready) statusOf(id, ready ? 'Đã cấu hình' : 'Thiếu cấu hình')
  }
  $('#listen').disabled = pending || !state.voice.stt || state.listening
  $('#askbot').disabled = pending || !!testMic || !state.botReady
  $('#listenback').disabled = pending || !!testMic || !state.voice.tts
  $('#phrase').readOnly = pending || !!testMic
  if (!$('#notice').textContent)
    $('#notice').textContent = state.botReady
      ? 'Mỗi lần gửi là một lượt thử riêng.'
      : 'Kiểm tra khóa SmartBot và Bot ID trong .env rồi khởi động lại máy chủ.'
}
function cancelTestAudio() {
  $('#sound').pause()
  if (testMic) {
    testMic.abort()
    testMic = null
    $('#listen').textContent = 'Bấm để nói'
    statusOf('stt', 'Đã hủy')
    updateLab()
  }
}
function resetAnswer() {
  $('#sound').pause()
  $('#sound').hidden = $('#listenback').hidden = true
  $('#sound').removeAttribute('src')
  if (audioUrl) URL.revokeObjectURL(audioUrl)
  audioUrl = null
  $('#intent').textContent = ''
  $('#response').textContent = 'Chưa có phản hồi.'
  for (const id of ['bot', 'tts']) statusOf(id, '')
  updateLab()
}
$('.examples').onclick = (e) => {
  if (e.target.tagName !== 'BUTTON' || pending || testMic) return
  $('#phrase').value = e.target.textContent
  resetAnswer()
}
$('#phrase').oninput = resetAnswer
$('#listen').onclick = () => {
  if (testMic) return testMic.stop()
  stopAudio()
  resetAnswer()
  const end = (text, error) => {
    testMic = null
    $('#listen').textContent = 'Bấm để nói'
    if (text) $('#phrase').value = text
    statusOf('stt', text ? 'Đã nhận' : 'Chưa nhận', !!text)
    $('#notice').textContent =
      error || (text ? 'Kiểm tra câu vừa nói rồi bấm Gửi SmartBot.' : 'Chưa nghe rõ, hãy thử lại.')
    updateLab()
  }
  testMic = recordVoice(
    (text) => end(text),
    (err) => end('', err),
    (msg) => {
      $('#notice').textContent = msg
    },
    { retain: 'no', local: 'no', autoStopMs: 1600 },
  )
  $('#listen').textContent = 'Dừng ghi'
  statusOf('stt', 'Đang nghe')
  render()
  testMic.start()
}
$('#trial').onsubmit = async (e) => {
  e.preventDefault()
  const text = $('#phrase').value.trim()
  if (!text || pending || testMic || !state.botReady) return
  pending = true
  resetAnswer()
  statusOf('bot', 'Đang gửi')
  $('#notice').textContent = 'Đang chờ VNPT SmartBot…'
  try {
    const out = await api('vnpt/smartbot/test', { text, personId: state.personId })
    if (out.mode !== 'vnpt_smartbot_live' || !out.ok)
      throw Error('Chưa nhận được phản hồi trực tiếp từ VNPT.')
    statusOf('bot', out.ms + ' ms', true)
    $('#intent').textContent = 'Ý định · ' + (out.intent || 'Chưa xác định')
    $('#response').textContent = out.reply
    $('#listenback').hidden = !state.voice.tts || !out.reply || out.reply.length > 450
    $('#notice').textContent = 'Đã gửi sau khi lọc thông tin nhận dạng · ' + out.redactedText
  } catch (err) {
    statusOf('bot', 'Lỗi')
    $('#notice').textContent = err.message
  } finally {
    pending = false
    updateLab()
  }
}
$('#listenback').onclick = async () => {
  pending = true
  updateLab()
  statusOf('tts', 'Đang tạo')
  try {
    const r = await fetch('/api/vnpt/smartvoice/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...clientHeaders },
      body: JSON.stringify({
        text: $('#response').textContent,
        region: state.ttsRegion || state.voice.defaultRegion,
        speed: state.ttsSpeed,
      }),
    })
    if (!r.ok || !r.headers.get('content-type')?.startsWith('audio/'))
      throw Error((await r.json().catch(() => ({}))).error || 'Không nhận được âm thanh.')
    const player = $('#sound')
    audioUrl = URL.createObjectURL(await r.blob())
    player.src = audioUrl
    player.hidden = false
    $('#listenback').hidden = true
    statusOf('tts', r.headers.get('X-CareLoop-Latency-Ms') + ' ms', true)
    if (!state.listening && !state.speaking) await player.play().catch(() => {})
  } catch (err) {
    statusOf('tts', 'Lỗi')
    $('#notice').textContent = err.message
  } finally {
    pending = false
    updateLab()
  }
}
window.addEventListener('pagehide', cancelTestAudio)

function sourceHtml(source) {
  if (!source || !/^https:\/\/www\.(who\.int|nhs\.uk|cdc\.gov)\//.test(source.url)) return ''
  return `<div class="source-line">${esc(source.topic)} ${source.code ? '· ' + esc(source.code) + ' · ' + esc(source.id) : ''}<br><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">Đọc nguồn ${esc(source.provider)} ↗</a></div>`
}
$('#lookup').onsubmit = async (event) => {
  event.preventDefault()
  const form = event.currentTarget,
    button = form.querySelector('button'),
    box = $('#evidence')
  if (button.disabled) return
  const text = $('#question').value.trim()
  if (!text) {
    box.textContent = 'Bác nhập câu hỏi trước nhé.'
    return
  }
  button.disabled = true
  box.textContent = 'Đang tra cứu…'
  try {
    const out = await api('knowledge', { text, useGenAI: $('#use-gen').checked })
    if ($('#question').value.trim() !== text) {
      box.textContent = ''
      return
    }
    box.innerHTML = `<p>${esc(out.answer)}</p>${sourceHtml(out.source)}${out.mode ? '<small>' + (out.mode === 'vnpt_extract' ? 'VNPT GenAI · Trích đoạn' : 'Tra cứu cục bộ') + '</small>' : ''}`
  } catch (e) {
    box.textContent = e.message
  } finally {
    button.disabled = false
  }
}
$('#question').oninput = () => {
  $('#evidence').textContent = ''
}

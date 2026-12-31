// Theo dõi một cuộc gọi trên trang người bệnh: im lặng, kết nối và micro.
// Chỉ đo thời gian và báo tín hiệu. Máy chủ quyết định việc mở ca, báo bác sĩ và gọi lại.
const BEAT_MS = 4000
const NORMAL_CHECKS = 2

export function createCallMonitor({
  limits,
  send,
  onAsk = () => {},
  onLink = () => {},
  onEnded = () => {},
  now = () => performance.now(),
}) {
  let id = null,
    urgent = false,
    sensitive = false,
    stage = 0,
    lost = false,
    since = 0,
    lastBeat = 0,
    offlineSince = 0,
    beating = false,
    chain = Promise.resolve()
  let state = { speaking: false, busy: false, voice: false, handsFree: false, mic: 'unused' }
  const careful = () => urgent || sensitive
  const heardable = () => state.handsFree && ['on', 'unused'].includes(state.mic)

  // Gửi lần lượt để máy chủ nhận đúng thứ tự “đã hỏi” rồi mới tới “mất phản hồi”.
  function post(kind, extra = {}) {
    const target = id
    const job = chain.then(async () => {
      try {
        const out = await send(target, { kind, mic: state.mic, ...extra })
        if (target !== id) return out
        sensitive = Boolean(out.sensitive)
        if (offlineSince) {
          const seconds = (now() - offlineSince) / 1000
          offlineSince = 0
          since = now()
          onLink(true, seconds)
          if (out.status !== 'ended') await send(target, { kind: 'gap', mic: state.mic, seconds })
        }
        if (out.status === 'ended' || (out.status === 'lost' && !urgent)) onEnded(out)
        return out
      } catch (e) {
        if (target === id && e.offline && !offlineSince) {
          offlineSince = now()
          onLink(false, 0)
        }
        return null
      }
    })
    chain = job
    return job
  }
  function beat() {
    if (beating) return
    beating = true
    lastBeat = now()
    post('beat').finally(() => (beating = false))
  }
  // Im lặng: hỏi lại trước, hết lượt hỏi mà vẫn im thì mới báo mất phản hồi.
  function quiet(kind = 'ask', extra) {
    since = now()
    if (stage < (careful() ? 1 : NORMAL_CHECKS)) {
      stage++
      onAsk()
      return post(kind, extra)
    }
    lost = true
    return post('lost')
  }
  function waitMs() {
    // Không nghe được giọng thì chỉ biết qua thao tác chạm, nên chờ lâu hơn.
    const scale = heardable() ? 1000 : 2000
    if (stage) return limits().silenceConfirmSec * scale
    if (careful()) return limits().silenceUrgentSec * scale
    return heardable() ? limits().silenceAskSec * 1000 : limits().tapAskSec * 1000
  }

  return {
    get stage() {
      return stage
    },
    get lost() {
      return lost
    },
    get offline() {
      return Boolean(offlineSince)
    },
    get id() {
      return id
    },
    watch(callId, isUrgent) {
      if (callId === id) {
        if (isUrgent !== urgent) {
          urgent = isUrgent
          stage = 0
          lost = false
          since = now()
        }
        return
      }
      id = callId
      urgent = isUrgent
      sensitive = false
      stage = 0
      lost = false
      offlineSince = 0
      since = now()
      beat()
    },
    stop() {
      id = null
      stage = 0
      lost = false
      offlineSince = 0
    },
    set(next) {
      const mic = state.mic
      state = { ...state, ...next }
      if (id && state.mic !== mic) beat()
    },
    // Người bệnh chạm màn hình, gõ chữ hoặc nói thành câu.
    activity() {
      if (!id) return
      since = now()
      if (!stage && !lost) return
      stage = 0
      lost = false
      post('heard')
    },
    // Máy chủ đã nhận câu trả lời, bắt đầu đếm lại từ đầu.
    reset() {
      stage = 0
      lost = false
      since = now()
    },
    // Đang nói thì ngừng đột ngột: hỏi ngay, không chờ hết ngưỡng im lặng.
    cut(words, version) {
      if (!id) return Promise.resolve(null)
      stage = 0
      lost = false
      return quiet('cut', { words, version })
    },
    hangup() {
      return id ? post('hangup') : Promise.resolve(null)
    },
    late(callId, words) {
      return send(callId, { kind: 'late', words })
    },
    connection(on) {
      if (!id) return
      if (on) beat()
      else if (!offlineSince) {
        offlineSince = now()
        onLink(false, 0)
      }
    },
    tick() {
      if (!id) return
      const t = now()
      if (t - lastBeat >= BEAT_MS) beat()
      if (state.speaking || state.busy || state.voice || offlineSince) {
        since = t
        return
      }
      if (!lost && t - since >= waitMs()) quiet()
    },
  }
}

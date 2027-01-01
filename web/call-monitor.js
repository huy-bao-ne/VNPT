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
    sending = false
  // Tín hiệu chờ máy chủ xác nhận, gửi lại theo đúng thứ tự cho tới khi được nhận.
  const queue = []
  let state = {
    speaking: false,
    busy: false,
    voice: false,
    handsFree: false,
    waiting: false,
    mic: 'unused',
  }
  const careful = () => urgent || sensitive
  const heardable = () => state.handsFree && ['on', 'unused'].includes(state.mic)

  const newKey = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
  // Lỗi mạng và lỗi tạm thời của máy chủ thì thử lại, lỗi do nội dung thì bỏ.
  const retryable = (e) => e.offline || e.status === 429 || e.status >= 500

  // Khóa giúp máy chủ bỏ qua bản gửi lại khi tín hiệu đã tới nơi mà phản hồi bị mất.
  function post(kind, extra = {}) {
    return new Promise((resolve) => {
      const body = { kind, mic: state.mic, ...extra, ...(kind === 'beat' ? {} : { key: newKey() }) }
      queue.push({ target: id, kind, body, resolve })
      flush()
    })
  }
  async function flush() {
    if (sending) return
    sending = true
    while (queue.length) {
      const item = queue[0]
      let out = null
      try {
        out = await send(item.target, item.body)
      } catch (e) {
        if (retryable(e)) {
          if (e.offline && id && !offlineSince) {
            offlineSince = now()
            onLink(false, 0)
          }
          // Nhịp kết nối cũ không cần gửi lại, nhịp sau sẽ thay thế.
          if (item.kind === 'beat') item.resolve(null)
          else {
            item.body.resent = true
            break
          }
        }
      }
      queue.shift()
      if (out && item.target === id) settle(item, out)
      item.resolve(out)
      if (!out && offlineSince) break
    }
    sending = false
  }
  // Khớp trạng thái hai bên sau mỗi lần máy chủ trả lời.
  function settle(item, out) {
    sensitive = Boolean(out.sensitive)
    if (offlineSince) {
      const seconds = (now() - offlineSince) / 1000
      offlineSince = 0
      since = now()
      onLink(true, seconds)
      if (out.status !== 'ended') post('gap', { seconds })
      // Lúc mất mạng người bệnh có thể chưa nghe được câu hỏi, nên hỏi lại thành tiếng và đếm lại.
      if (stage && !lost && out.status !== 'ended') onAsk()
    }
    if (out.status === 'ended' || (out.status === 'lost' && !urgent)) return onEnded(out)
    if (state.busy || queue.some((x) => x !== item && x.target === id && x.kind !== 'gap')) return
    if (out.status === 'lost') lost = true
    else if (out.status === 'live' && lost) {
      // Máy chủ chưa ghi nhận mất phản hồi, nên hỏi lại từ đầu thay vì tự kết luận.
      reset()
    } else if (out.status === 'live' && stage && ['beat', 'gap'].includes(item.kind)) post('ask')
  }
  function reset() {
    stage = 0
    lost = false
    since = now()
  }
  function beat() {
    lastBeat = now()
    // Tín hiệu đang chờ cũng cho máy chủ biết trang gọi còn mở.
    if (queue.length) flush()
    else post('beat')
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
    // Người bệnh vừa xin chờ để nhớ hoặc đi lấy thuốc: im lặng lúc này là đang nghĩ.
    if (state.waiting && !stage && !careful()) return limits().silenceAskSec * 3000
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
    reset,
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
    late(callId, words, key) {
      return send(callId, { kind: 'late', words, key })
    },
    newKey,
    connection(on) {
      if (!id) return
      if (on) beat()
      else if (!offlineSince) {
        offlineSince = now()
        onLink(false, 0)
      }
    },
    tick() {
      const t = now()
      // Tín hiệu gác máy của cuộc gọi vừa đóng vẫn phải tới được máy chủ.
      if (!id) {
        if (queue.length && t - lastBeat >= BEAT_MS) beat()
        return
      }
      if (t - lastBeat >= BEAT_MS) beat()
      if (state.speaking || state.busy || state.voice || offlineSince) {
        since = t
        return
      }
      if (!lost && t - since >= waitMs()) quiet()
    },
  }
}

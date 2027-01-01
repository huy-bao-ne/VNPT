// Lớp bảo vệ chung cho mọi lượt gọi dịch vụ ngoài: giữ kết nối, thử lại có giới hạn và ngắt mạch.
// Dịch vụ hỏng thì báo lỗi ngay để cuộc gọi chuyển sang phương án dự phòng, không bắt người bệnh chờ.
// Luật nhận dấu hiệu khẩn chạy trên máy chủ nên không đi qua lớp này.

const fault = (status, message, code) => Object.assign(new Error(message), { status, code })

// Mỗi dịch vụ được chờ tối đa bao lâu (ms) và được thử lại mấy lần.
export const POLICY = {
  stt: { timeout: 10000, retries: 1 },
  tts: { timeout: 10000, retries: 1 },
  summary: { timeout: 10000, retries: 0 },
  smartbot: { timeout: 10000, retries: 1 },
  genai: { timeout: 1800, retries: 0 },
  smartreader: { timeout: 25000, retries: 0 },
}
const FAILS = 5
const REST = { error: 15000, timeout: 15000, quota: 5000, auth: 60000, expired: 60000 }
const LONGEST = 120000
// Chỉ thử lại lỗi tới nhanh. Lỗi tới chậm mà thử lại thì người bệnh phải chờ gấp đôi.
const QUICK = 2500

const NAMES = {
  stt: 'nhận dạng giọng nói',
  tts: 'giọng đọc',
  summary: 'tóm tắt',
  smartbot: 'SmartBot',
  genai: 'GenAI',
  smartreader: 'SmartReader',
}
// Hỏng đường truyền hoặc máy chủ VNPT lỗi tạm thời thì gọi lại có thể được. Sai khóa, hết hạn mức,
// câu nói không rõ thì gọi lại cũng vậy.
function temporary(e) {
  if (e?.code === 'unavailable') return true
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError' || e?.code === 'timeout') return false
  return e instanceof TypeError || e?.network === true || e?.cause instanceof TypeError
}
export function kindOf(e) {
  if (['quota', 'auth', 'expired', 'timeout'].includes(e?.code)) return e.code
  if (e?.name === 'TimeoutError' || e?.status === 504) return 'timeout'
  // Câu không rõ, yêu cầu sai hoặc người dùng đã hủy không nói lên điều gì về dịch vụ.
  if (e?.code === 'unclear' || e?.code === 'cancelled') return null
  if (e?.status >= 400 && e?.status < 500) return null
  return 'error'
}

export function createGuard(name, { now = Date.now, retries = POLICY[name]?.retries ?? 0 } = {}) {
  let fails = 0,
    openUntil = 0,
    trips = 0,
    reason = null,
    trying = false
  const stats = { calls: 0, retried: 0, blocked: 0, opened: 0 }

  function good() {
    fails = trips = openUntil = 0
    reason = null
  }
  function bad(kind) {
    if (!kind) return
    fails++
    reason = kind
    // Hết hạn mức hay sai khóa thì gọi tiếp chỉ tốn thêm lượt, nên nghỉ ngay từ lần đầu.
    if (fails < FAILS && !['quota', 'auth', 'expired'].includes(kind) && !trips) return
    openUntil = now() + Math.min(LONGEST, REST[kind] * 2 ** Math.min(trips, 5))
    trips++
    stats.opened++
  }
  // force: quản trị viên bấm Kiểm tra thì luôn gọi thật.
  async function call(work, { signal, force = false } = {}) {
    if (signal?.aborted) throw cancelled()
    const waiting = openUntil && !force
    if (waiting && (now() < openUntil || trying)) {
      stats.blocked++
      throw fault(reason === 'quota' ? 429 : 503, `Tạm ngừng gọi VNPT ${NAMES[name] || name} để chờ phục hồi.`, reason) // prettier-ignore
    }
    // Hết giờ nghỉ thì cho đúng một lượt đi thử, các lượt khác vẫn dùng phương án dự phòng.
    if (waiting) trying = true
    try {
      for (let attempt = 0; ; attempt++) {
        const from = performance.now()
        stats.calls++
        try {
          const value = await work(attempt)
          good()
          return value
        } catch (e) {
          if (signal?.aborted) throw cancelled()
          if (attempt < retries && temporary(e) && performance.now() - from < QUICK) {
            stats.retried++
            continue
          }
          // Có trả lời nhưng nghe không ra chữ nghĩa là dịch vụ vẫn sống.
          if (e?.code === 'unclear') good()
          else bad(kindOf(e))
          throw e
        }
      }
    } finally {
      if (waiting) trying = false
    }
  }
  return {
    call,
    stats,
    get state() {
      return !openUntil ? 'closed' : now() < openUntil ? 'open' : 'half-open'
    },
    info: () => ({
      state: !openUntil ? 'closed' : now() < openUntil ? 'open' : 'half-open',
      reason,
      retryInSec: openUntil ? Math.max(0, Math.ceil((openUntil - now()) / 1000)) : 0,
      ...stats,
    }),
  }
}
export const cancelled = () => fault(499, 'Yêu cầu đã được hủy.', 'cancelled')

// Hết giờ hoặc người gọi hủy thì dừng ngay lượt gọi ra ngoài.
export const deadline = (ms, signal) =>
  signal ? AbortSignal.any([AbortSignal.timeout(ms), signal]) : AbortSignal.timeout(ms)

// Node đóng kết nối sau 4 giây nghỉ, trong khi hai lượt nói thường cách nhau lâu hơn. Mở lại kết nối tới
// VNPT tốn 70–200 ms mỗi lần. Giữ 30 giây thì lượt sau dùng lại được.
export const KEEP_MS = 30000
export async function keepConnections() {
  const key = Symbol.for('undici.globalDispatcher.1')
  try {
    await fetch('data:,').then((r) => r.text())
    const Agent = globalThis[key]?.constructor
    if (Agent?.name !== 'Agent') return false
    globalThis[key] = new Agent({ keepAliveTimeout: KEEP_MS, keepAliveMaxTimeout: 60000 })
    return true
  } catch {
    // Bản Node khác không cho đổi thì chạy như cũ.
    return false
  }
}

// Nhận ra tiếng người trong âm thanh của micro. Độ to một mình thì nhầm tiếng gõ bàn, tiếng quạt với lời nói
// và bỏ sót người nói nhỏ. Giọng người có dây thanh rung đều 75–400 lần mỗi giây, nên đo thêm độ đều đó.
const LOW_HZ = 75
const HIGH_HZ = 400

// Độ đều của sóng âm, từ 0 (tiếng ồn) tới 1 (giọng rung đều). null khi đoạn âm không cho biết gì.
export function voicedness(samples, rate) {
  const step = Math.max(1, Math.round(rate / 8000))
  const n = Math.floor(samples.length / step)
  const x = new Float32Array(n)
  let mean = 0
  let all = 0
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let k = 0; k < step; k++) sum += samples[i * step + k]
    x[i] = sum / step
    mean += x[i] / n
  }
  for (let i = 0; i < n; i++) all += (x[i] -= mean) * x[i]
  if (all / n < 1e-8) return null
  // Chỉ giữ dải trầm dưới khoảng 600 Hz. Tiếng ly chén cũng rung đều nhưng nằm gần hết ở dải cao.
  const keep = 1 - Math.exp((-2 * Math.PI * 600 * step) / rate)
  let p = 0,
    q = 0,
    energy = 0
  for (let i = 0; i < n; i++) {
    p += keep * (x[i] - p)
    q += keep * (p - q)
    x[i] = q
    energy += q * q
  }
  if (energy < all * 0.08) return 0
  const from = Math.floor(rate / step / HIGH_HZ)
  const to = Math.min(Math.ceil(rate / step / LOW_HZ), Math.floor(n * 0.6))
  let best = 0
  for (let lag = from; lag <= to; lag++) {
    let sum = 0,
      a = 0,
      b = 0
    for (let i = lag; i < n; i++) {
      sum += x[i] * x[i - lag]
      a += x[i] * x[i]
      b += x[i - lag] * x[i - lag]
    }
    best = Math.max(best, sum / Math.sqrt(a * b + 1e-12))
  }
  return best
}

const CLEAR = 0.7
// Nói to không rung (thì thầm, khàn) vẫn được nhận nếu kéo dài, để không bỏ sót người yếu giọng.
const HOARSE_MS = 400
// Phụ âm gió như “s, x, kh” không rung nhưng không dài quá mức này.
const HISS_MS = 600

// push nhận từng đoạn âm, trả về đoạn đó có phải tiếng người hay không.
export function speechGate() {
  let loudSince = 0,
    lastClear = -Infinity,
    everClear = false
  return {
    push({ t, rms, floor, tone }) {
      const loud = rms > Math.max(0.018, Math.min(0.06, floor * 2.2))
      if (tone === null) return loud
      const clear = tone >= CLEAR
      // Nói nhỏ: chưa tới ngưỡng độ to nhưng rõ là giọng người và hơn tiếng ồn nền.
      const soft = clear && rms > Math.max(0.008, floor * 1.6)
      if (soft || (loud && clear)) {
        lastClear = t
        everClear = true
        loudSince ||= t
        return true
      }
      if (!loud) {
        loudSince = 0
        return false
      }
      loudSince ||= t
      return everClear ? t - lastClear <= HISS_MS : t - loudSince >= HOARSE_MS
    },
  }
}

// Mỗi người ngừng giữa câu một kiểu. Nhớ vài khoảng ngừng gần đây mà sau đó họ nói tiếp, rồi chờ lâu hơn
// khoảng đó một chút. Chỉ kéo dài, không bao giờ rút ngắn mức chờ gốc.
export function paceOf(gaps = []) {
  return {
    gaps,
    resumed(ms) {
      if (ms < 250) return
      gaps.push(ms)
      if (gaps.length > 6) gaps.shift()
    },
    wait(base) {
      if (gaps.length < 2) return base
      const usual = [...gaps].sort((a, b) => b - a)[1]
      return Math.min(base + 900, Math.max(base, usual + 300))
    },
  }
}

// “Để bác nhớ xem…”, “ừm”, “chờ bác chút”: đang nghĩ, không phải đã nói xong hay mất phản hồi.
const THINKING =
  /(?:^|[\s,.…])(?:ờ+|ừm+|ờm|để (?:bác|tôi|tui|ông|bà)(?: (?:xem|nhớ|coi|nghĩ|tính|đếm)(?: (?:xem|lại|coi|đã|thử))*)|(?:chờ|đợi)(?: (?:bác|tôi|tui|ông|bà))?(?: (?:một|chút|xíu|tí|lát))+|hình như(?: là)?|xem nào|coi nào|gì nhỉ|gì ta|là gì ấy)[\s,.…?]*$/iu
export const isThinking = (text) => THINKING.test(String(text || '').normalize('NFC'))

// Trình duyệt có thể không bật được lọc vọng hay lọc ồn dù trang đã xin. Đọc lại để biết thật sự có gì.
export function micFeatures(track) {
  const s = track?.getSettings?.() ?? {}
  const of = (v) => (v === true || typeof v === 'string' ? 'on' : v === false ? 'off' : 'unknown')
  return {
    echo: of(s.echoCancellation),
    noise: of(s.noiseSuppression),
    gain: of(s.autoGainControl),
  }
}

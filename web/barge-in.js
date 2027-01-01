// Nhận ra người bệnh nói chen trong lúc trợ lý đang đọc, mà không nhầm tiếng loa của chính trợ lý.
//   1. Biết loa đang phát to cỡ nào nên đoán được tiếng vọng lọt vào micro. Chỉ nghi khi micro to hơn hẳn.
//   2. Khi nghi thì cho trợ lý im ngay rồi nghe tiếp. Tiếng vọng tắt theo loa, tiếng người thì vẫn còn.
// Nhờ bước 2, trợ lý im sau khoảng 0,1 giây, và chỉ bỏ câu đang đọc khi chắc là có người nói.
const QUIET = 0.018
// Âm loa còn vang trong phòng hoặc trễ qua loa không dây, chờ hết rồi mới xét.
const SETTLE = { speaker: 160, headset: 50 }
const DECIDE = 400
const REST = 250
const MEMORY = 350

export function bargeDetector({ speaker = false, echo } = {}) {
  let gain = echo ?? (speaker ? 0.45 : 0.12),
    hot = 0,
    onset = 0,
    probe = null,
    restUntil = 0,
    loud = []
  const settle = speaker ? SETTLE.speaker : SETTLE.headset

  // t là thời điểm (ms), mic và out là độ lớn của micro và loa, floor là tiếng ồn nền.
  // Trả về “probe” (tạm im để nghe), “confirm” (đúng là người bệnh) hoặc “reject” (đọc tiếp).
  function push({ t, mic, out, floor = 0 }) {
    if (probe) {
      const since = t - probe.at
      if (since < settle) return null
      probe.seen++
      if (mic > Math.max(QUIET, floor * 2.4)) probe.voiced++
      if (probe.voiced >= 3) {
        probe = null
        hot = 0
        return 'confirm'
      }
      if (since < settle + DECIDE && !(probe.seen >= 5 && !probe.voiced)) return null
      // Tiếng tắt theo loa: nhớ độ vọng này để lần sau không dừng nhầm nữa.
      gain = Math.min(2, Math.max(gain, probe.ratio))
      probe = null
      hot = 0
      restUntil = t + REST
      loud = []
      return 'reject'
    }
    loud = loud.filter((x) => t - x.t < MEMORY)
    loud.push({ t, out })
    const near = Math.max(...loud.map((x) => x.out))
    if (t < restUntil) return null
    const ratio = near > 0.01 ? mic / near : 0
    if (mic > Math.max(speaker ? 0.032 : 0.028, floor * 2.6, near * gain * 1.5)) {
      if (!hot++) onset = t
      if (hot < 2) return null
      probe = { at: t, seen: 0, voiced: 0, ratio }
      return 'probe'
    }
    hot = 0
    if (near > 0.02) gain = ratio > gain ? gain * 0.7 + ratio * 0.3 : gain * 0.995 + ratio * 0.005
    return null
  }
  return {
    push,
    get onset() {
      return onset
    },
    get echo() {
      return gain
    },
  }
}

// Tiếng ồn nền: mức thấp nhất trong hai giây gần đây, vì lời nói luôn có chỗ ngắt còn quạt thì không.
export function noiseFloor(start = 0.006) {
  const seen = []
  let floor = start
  return {
    push(t, level) {
      seen.push({ t, level })
      while (t - seen[0].t > 2000) seen.shift()
      if (t - seen[0].t >= 600) floor = Math.min(0.03, Math.min(...seen.map((x) => x.level)))
      return floor
    },
    get level() {
      return floor
    },
  }
}

const wordsOf = (s) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}\d]+/gu) || []
// Lớp chặn cuối: lời vừa nghe gần như trùng một đoạn trợ lý vừa đọc thì đó là tiếng loa.
// Câu có dấu hiệu nguy hiểm không bao giờ bị bỏ, kể cả khi trùng lời trợ lý.
const DANGER = /(?<!\p{L})(?:đau|khó|ngất|yếu|tức|máu|cứu|ngã|thở|liệt|méo|co giật|115)(?!\p{L})/iu
export function isEcho(heard, spoken) {
  const a = wordsOf(heard)
  if (a.length < 4 || DANGER.test(heard)) return false
  const b = wordsOf(spoken)
  const pairs = new Set(b.slice(1).map((w, i) => b[i] + ' ' + w))
  const same = a.slice(1).filter((w, i) => pairs.has(a[i] + ' ' + w)).length
  return same / (a.length - 1) >= 0.75
}

// Độ lớn của tệp âm thanh theo từng đoạn 20 ms, để biết loa đang phát to hay nhỏ.
export async function envelopeOf(buffer) {
  const ctx = new OfflineAudioContext(1, 1, 16000)
  const samples = (await ctx.decodeAudioData(buffer)).getChannelData(0)
  const out = new Float32Array(Math.ceil(samples.length / 320))
  for (let i = 0; i < out.length; i++) {
    const part = samples.subarray(i * 320, (i + 1) * 320)
    let sum = 0
    for (const x of part) sum += x * x
    out[i] = Math.sqrt(sum / part.length)
  }
  return out
}

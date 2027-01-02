// Nhận ra người bệnh nói chen trong lúc trợ lý đang đọc, mà không nhầm tiếng loa của chính trợ lý.
//   1. Biết loa đang phát to cỡ nào, tự học xem tiếng vọng tới micro chậm bao lâu và to bao nhiêu.
//      Micro to hơn tiếng vọng đoán được thì nghi là có người nói.
//   2. Khi nghi thì cho trợ lý im ngay rồi nghe tiếp. Tiếng vọng tắt theo loa, tiếng người thì vẫn còn.
// Nhờ bước 2, nghi nhầm chỉ làm trợ lý ngập ngừng một chút, nên bước 1 được phép nhạy.
const QUIET = 0.018
// Âm loa còn vang trong phòng hoặc trễ qua loa không dây, chờ hết rồi mới xét.
const SETTLE = { speaker: 160, headset: 50 }
const DECIDE = 450
const REST = 100
// Mỗi bước 50 ms. Nhớ 2 giây gần nhất, thử độ trễ từ 0 tới 300 ms.
const MEMORY = 40
const LAGS = 7
const ENOUGH = 14

// Trừ tiếng quạt ra, để lúc loa nghỉ không bị tính là tiếng vọng to.
const above = (mic, floor) => Math.sqrt(Math.max(0, mic * mic - 1.3 * floor * floor))

export function bargeDetector({ speaker = false, echo } = {}) {
  let gain = echo?.gain ?? (speaker ? 0.45 : 0.12),
    lag = echo?.lag ?? null,
    hot = 0,
    onset = 0,
    probe = null,
    restUntil = 0,
    least = 0,
    past = []
  const settle = speaker ? SETTLE.speaker : SETTLE.headset
  const loudest = (i, from, to) => {
    let max = 0
    for (let k = Math.max(0, i - to); k <= Math.min(past.length - 1, i - from); k++)
      max = Math.max(max, past[k].out)
    return max
  }
  const near = (i, l) => (l === null ? loudest(i, 0, LAGS) : loudest(i, l - 1, l + 1))
  // Độ trễ đúng là độ trễ mà tiếng micro luôn khớp với loa, kể cả lúc loa nghỉ giữa các chữ.
  // Bỏ vài bước cuối vì đó có thể đã là tiếng người bệnh.
  function learn(floor) {
    const end = past.length - 3
    if (end < ENOUGH) return
    let best = null
    for (let l = 0; l < LAGS; l++) {
      const ratios = []
      for (let i = l + 1; i < end; i++) ratios.push(above(past[i].mic, floor) / (near(i, l) + 0.01))
      ratios.sort((x, y) => x - y)
      const high = ratios[Math.floor(ratios.length * 0.94)]
      if (!best || high < best.high) best = { high, l }
    }
    lag = best.l
    gain = Math.min(2, Math.max(best.high, least))
    least *= 0.98
  }

  // t là thời điểm (ms), mic và out là độ lớn của micro và loa, floor là tiếng ồn nền.
  // Trả về “probe” (tạm im để nghe), “confirm” (đúng là người bệnh) hoặc “reject” (đọc tiếp).
  function push({ t, mic, out, floor = 0 }) {
    if (probe) {
      const since = t - probe.at
      if (since < settle) return null
      probe.seen++
      if (mic > Math.max(QUIET, floor * 2.4)) probe.voiced++
      // Chưa biết loa trễ bao lâu thì chờ quá 300 ms, để đuôi tiếng của loa không dây kịp tắt.
      const tail = !speaker ? 0 : lag === null ? 340 : lag * 50 + 140
      if (probe.voiced >= 3 && since >= tail) {
        probe = null
        hot = 0
        return 'confirm'
      }
      // “Khoan… bác đau ngực”: đã nghe một tiếng sau khi loa im thì chờ thêm chữ kế tiếp.
      if (since < settle + DECIDE + (probe.voiced ? 300 : 0)) return null
      // Loa đã im mà vẫn nghe tiếng thì có thể là người bệnh nói ngắt quãng, nên lần sau vẫn nhạy như cũ.
      // Không nghe gì mới là tiếng vọng: nhớ độ to này một lúc để không dừng nhầm liên tục.
      if (!probe.voiced) least = Math.min(2, probe.ratio)
      restUntil = probe.voiced ? 0 : t + REST
      probe = null
      hot = 0
      return 'reject'
    }
    past.push({ mic, out })
    if (past.length > MEMORY) past.shift()
    if (t < restUntil) return null
    if (!hot) learn(floor)
    const loud = above(mic, floor)
    const now = past.length - 1
    const expected = (near(now, lag) + 0.01) * gain
    if (mic > Math.max(speaker ? 0.03 : 0.028, floor * 2.6) && loud > expected * 1.2) {
      if (!hot++) onset = t
      if (hot < 2) return null
      probe = { at: t, seen: 0, voiced: 0, ratio: loud / (near(now, lag) + 0.01) }
      return 'probe'
    }
    hot = 0
    return null
  }
  return {
    push,
    get onset() {
      return onset
    },
    // Giữ lại cho lượt sau, vì loa và phòng thường không đổi trong một cuộc gọi.
    get echo() {
      return { gain, lag }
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
const DANGER =
  /(?<!\p{L})(?:đau|khó|ngất|xỉu|yếu|tức|máu|cứu|ngã|té|thở|ngộp|ngạt|nghẹn|liệt|tê|méo|tím|run|mờ|nôn|ói|lịm|gục|chết|co giật|bất tỉnh|115)(?!\p{L})/iu
// Chữ làm nên câu trả lời. Trợ lý hỏi “Bác đã uống thuốc chưa”, bác đáp “Bác đã uống thuốc rồi” thì gần
// trùng lời, nhưng chữ “rồi” không có trong câu hỏi nên đó là lời người bệnh.
const ANSWER = new Set('rồi không chưa có vẫn đỡ bớt hết nặng quên đúng sai phải ừ dạ vâng hông hổng nỏ chẳng chả nhầm'.split(' ')) // prettier-ignore
export function isEcho(heard, spoken) {
  const a = wordsOf(heard)
  if (a.length < 4 || DANGER.test(heard)) return false
  const b = wordsOf(spoken)
  if (a.some((w) => ANSWER.has(w) && !b.includes(w))) return false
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

// Cổng thoại G1 kết nối VNPT SmartVoice:
// - Track 1 dùng multipart v1/grpc/standard. Cấu hình cũ dùng STT v3 (nhị phân WAV mono PCM 16-bit, 16 kHz, tối đa 30 giây, tắt lưu log phía API)
// - TTS v2 (gộp yêu cầu trùng đang chạy, bộ nhớ đệm LRU 8 MB, chỉ tải tệp âm thanh từ miền idg-obs.vnpt.vn / ic-smartvoice.vnpt.vn)
import { readFileSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { isCommon } from './speech.js'
import { contradicts, readAnswer } from './clinical/answers.js'
import { symptomsIn } from './clinical/risk.js'
import { feelsWell, screen } from './dialogue.js'
import { POLICY, cancelled, createGuard, deadline } from './vnpt/guard.js'
import { tokenDays } from './vnpt/token-info.js'
// Mã lỗi cho biết vì sao dịch vụ ngoài không dùng được: auth, expired, quota, timeout hoặc error.
export const fault = (status, message, code) =>
  Object.assign(new Error(message), { status, ...(code ? { code } : {}) })

// Bộ giới hạn số luồng đồng thời để bảo vệ kênh SmartVoice và AI khi tải cao.
// Có chỗ chờ thì việc đến sau xếp hàng ngắn, vì một câu trả lời cần đọc nhiều câu liền nhau.
// limit: số việc chạy cùng lúc. room: số việc được xếp hàng. patience: chờ quá lâu thì báo bận, vì
// người bệnh đang đợi câu trả lời, trả lời quá muộn cũng như không.
export function limiter(limit, room = 0, patience = 0) {
  const stats = { active: 0, limit, rejected: 0, errors: 0, completed: 0 }
  const busy = () => {
    stats.rejected++
    return fault(429, 'Kênh đang bận. Vui lòng thử lại hoặc nhập bằng chữ.')
  }
  const waiting = []
  return {
    stats,
    async run(fn, signal) {
      if (stats.active >= limit) {
        if (waiting.length >= room) throw busy()
        // Người nhường chỗ giữ nguyên số đang chạy, nên không ai chen vào giữa.
        await new Promise((resolve, reject) => {
          const turn = () => {
            clearTimeout(timer)
            resolve()
          }
          const timer =
            patience &&
            setTimeout(() => {
              waiting.splice(waiting.indexOf(turn), 1)
              reject(busy())
            }, patience)
          waiting.push(turn)
        })
      } else stats.active++
      try {
        // Chờ tới lượt thì người gọi đã bỏ đi: không tốn lượt gọi VNPT nữa.
        if (signal?.aborted) throw cancelled()
        const value = await fn()
        stats.completed++
        return value
      } catch (e) {
        stats.errors++
        throw e
      } finally {
        const next = waiting.shift()
        if (next) next()
        else stats.active--
      }
    },
  }
}
// Kiểm tra chặt header RIFF/WAVE PCM mono 16 kHz 16-bit trước khi gửi sang VNPT STT v3.
export const maxWav = 44 + 16000 * 2 * 30
export function validateWav(b) {
  if (
    b.length <= 44 ||
    b.length > maxWav ||
    b.length % 2 ||
    b.toString('ascii', 0, 4) !== 'RIFF' ||
    b.toString('ascii', 8, 16) !== 'WAVEfmt ' ||
    b.readUInt32LE(4) !== b.length - 8 ||
    b.readUInt32LE(16) !== 16 ||
    b.readUInt16LE(20) !== 1 ||
    b.readUInt16LE(22) !== 1 ||
    b.readUInt32LE(24) !== 16000 ||
    b.readUInt32LE(28) !== 32000 ||
    b.readUInt16LE(32) !== 2 ||
    b.readUInt16LE(34) !== 16 ||
    b.toString('ascii', 36, 40) !== 'data' ||
    b.readUInt32LE(40) !== b.length - 44
  )
    throw fault(400, 'Cần WAV mono PCM 16-bit, 16 kHz, tối đa 30 giây.')
}
// VNPT hay bỏ mất chữ đầu của câu ngắn khi âm thanh bắt đầu quá sát: “Không cần gì” còn “Cần gì”.
// Thêm khoảng lặng hai đầu thì nghe đủ. Câu gần 30 giây chỉ thêm phần còn chỗ.
const EDGE = 16000
export function padWav(b) {
  const room = Math.min(EDGE, Math.floor((maxWav - b.length) / 4) * 2)
  if (room <= 0) return b
  const out = Buffer.alloc(b.length + room * 2)
  b.copy(out, 0, 0, 44)
  b.copy(out, 44 + room, 44)
  out.writeUInt32LE(out.length - 8, 4)
  out.writeUInt32LE(out.length - 44, 40)
  return out
}
// Hai cụm vô nghĩa mà VNPT trả về cho “huyết áp” và “hơi mệt” khi thử với giọng đọc mẫu.
export const fixHeard = (text) =>
  text
    .replace(/(?<!\p{L})(huyết) app(?!\p{L})/giu, '$1 áp')
    // “Đau ngực” từng bị nghe thành “đeo ngực” và “đáo ngược”, những cụm không có nghĩa.
    .replace(/(?<!\p{L})(đ)(?:eo|áo|ao) (?:ngực|ngược)(?!\p{L})/giu, '$1au ngực')
    .replace(/(?<!\p{L})(hơi) mẹ(?!\p{L}|\s+\p{L})/giu, '$1 mệt')
    // VNPT viết tiếng “không” thành số 0 và “một chút” thành “1 chút”. Giữ nguyên số đếm thật.
    .replace(
      /(?<![\d.,/:]\s*|\p{L})0(?=\s*$|\s+(?!viên|vỉ|gói|ống|ngày|giờ|phút|độ|phẩy|phần|trên|mg|ml)\p{L})/giu,
      (_, at, all) => (all.slice(0, at).trim() ? 'không' : 'Không'),
    )
    // “Rồi con”, “chưa con” bị nghe thành “rồi 0”, “chưa 0”.
    .replace(/(?<=(?:rồi|chưa|ạ|ơi) )(?:không|0)(?=\s*$)/giu, 'con')
    .replace(/(?<![\d.,/])1(?= (?:chút|tí|xíu|lát|lúc|mình)(?!\p{L}))/giu, 'một')
// VNPT trả rỗng cho câu một tiếng như “Có”, và hay nghe nhầm lời đáp ngắn của miền Trung.
// Ghép câu dẫn “Dạ cháu ơi, bác trả lời là” phía trước thì giữ được tiếng đầu câu: “Ra rồi con ơi”
// trở lại thành “Ho ra máu rồi con ơi”.
const LEAD = readFileSync(new URL('../datasets/voice-lead.wav', import.meta.url)).subarray(44)
const LEAD_RE = /^(?:dạ )?(?:cháu |chào )?ơi,? (?:bác|bà|bạn|các) trả lời là,?\s*/i
const LEAD_MAX = 44 + 16000 * 2 * 4
const SHORT = new Set(
  'có,không,rồi,chưa,dạ,vâng,ừ,đau,mệt,đỡ,có ạ,không ạ,dạ có,dạ không,vâng ạ,rồi ạ,chưa ạ,không có,không đau,đỡ rồi,vẫn vậy,vẫn đau,uống rồi'.split(
    ',',
  ),
)
export function withLead(b) {
  const out = Buffer.concat([b.subarray(0, 44), LEAD, b.subarray(44)])
  out.writeUInt32LE(out.length - 8, 4)
  out.writeUInt32LE(out.length - 44, 40)
  return out
}
export function afterLead(transcript) {
  const text = transcript.normalize('NFC').trim()
  if (!LEAD_RE.test(text)) return null
  const said = fixHeard(text.replace(LEAD_RE, '').trim())
  return said ? said[0].toUpperCase() + said.slice(1) : null
}
export function shortAnswer(transcript) {
  const said = afterLead(transcript)
    ?.replace(/[.,!?]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return said && SHORT.has(said.toLowerCase()) ? said : null
}
const makesSense = (text) =>
  screen(text) === 'urgent' ||
  feelsWell(text) ||
  symptomsIn(text).length > 0 ||
  !['unclear', undefined].includes(readAnswer(text)?.intent)
const unclear = () => fault(422, 'Không nghe rõ hoặc lời quá dài. Vui lòng nói lại.', 'unclear')
// Chọn giữa lần nghe kèm câu dẫn và lần nghe thường. Trả null khi phải hỏi lại.
export function agree(led, plain) {
  const said = led && afterLead(led)
  // Chỉ nghe ra khi có câu dẫn thì chỉ nhận lời đáp đã biết, để tiếng ồn không thành lời.
  if (!plain) return said && (shortAnswer(led) || makesSense(said)) ? said : null
  if (!said) return plain
  // Một trong hai lần nghe ra dấu hiệu khẩn thì không bỏ qua.
  for (const text of [said, plain]) if (screen(text) === 'urgent') return text
  // Hai lần nghe trái nghĩa nhau, thường vì một lần mất chữ “không”, “chưa”: không đoán.
  if (contradicts(readAnswer(said)?.intent, readAnswer(plain)?.intent)) return null
  if (makesSense(said)) return said
  if (makesSense(plain)) return plain
  // Cả hai đều chưa ra ý: lấy lần có vẻ nhắc tới chỗ đau để trợ lý hỏi lại cho chắc.
  return screen(said) === 'unclear' || readAnswer(said) ? said : plain
}
export async function bytes(r, max) {
  const chunks = []
  let size = 0
  for await (const part of r.body) {
    size += part.length
    if (size > max) throw Error('oversize')
    chunks.push(part)
  }
  return Buffer.concat(chunks)
}
// Đọc phần lỗi nhà cung cấp trả về để phân biệt khóa sai, khóa hết hạn và hết hạn mức.
export async function refusal(response) {
  const text = await bytes(response, 8192)
    .then(String)
    .catch(() => '')
  if (
    [402, 429].includes(response.status) ||
    /quota|rate.?limit|too many requests|out of (credit|request)|hết (hạn mức|lượt)/i.test(text)
  )
    return 'quota'
  if (/expired|hết hạn/i.test(text)) return 'expired'
  if ([401, 403].includes(response.status)) return 'auth'
  return /UNAVAILABLE/.test(text) ? 'unavailable' : 'error'
}
export const REFUSED = {
  auth: 'VNPT từ chối xác thực. Kiểm tra token của dịch vụ.',
  expired: 'Khóa VNPT đã hết hạn. Tạo khóa mới trên cổng VNPT.',
  quota: 'VNPT đang giới hạn lượt gọi.',
}
const ALLOWED_TTS_ORIGINS = new Set(['https://idg-obs.vnpt.vn', 'https://ic-smartvoice.vnpt.vn'])

export const TTS_VOICES = [
  { id: 'female_north', label: 'Nữ miền Bắc (VNPT)', dialect: 'Bắc' },
  { id: 'male_north', label: 'Nam miền Bắc (VNPT)', dialect: 'Bắc' },
  { id: 'female_central', label: 'Nữ miền Trung (VNPT)', dialect: 'Trung' },
  { id: 'male_central', label: 'Nam miền Trung (VNPT)', dialect: 'Trung' },
  { id: 'female_south', label: 'Nữ miền Nam (VNPT)', dialect: 'Nam' },
  { id: 'male_south', label: 'Nam miền Nam (VNPT)', dialect: 'Nam' },
]

const VALID_VOICE_IDS = new Set(TTS_VOICES.map((v) => v.id))

export function resolveVoiceRegion(value, fallback = 'female_north') {
  const clean = typeof value === 'string' ? value.trim() : ''
  if (VALID_VOICE_IDS.has(clean)) return clean
  const fb = typeof fallback === 'string' ? fallback.trim() : ''
  return VALID_VOICE_IDS.has(fb) ? fb : 'female_north'
}

export function resolveVoiceSpeed(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 1
  return Math.round(Math.min(1.2, Math.max(0.8, n)) * 100) / 100
}

// Nơi giữ giọng đọc. Câu dùng chung ở lại lâu và có thể ghi ra đĩa để lần khởi động sau dùng ngay.
// Câu có thể chứa thông tin riêng chỉ nằm trong bộ nhớ hai phút, đủ để phát và nghe lại.
const COMMON_BYTES = 48 * 1024 * 1024
const PRIVATE_BYTES = 8 * 1024 * 1024
const PRIVATE_MS = 120000
function speechStore(dir) {
  const common = new Map(),
    personal = new Map()
  const size = (map) => [...map.values()].reduce((sum, x) => sum + x.audio.length, 0)
  const file = (key) =>
    join(dir, createHash('sha256').update(key).digest('hex').slice(0, 32) + '.wav')
  const isWav = (b) =>
    b.length > 44 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WAVE'
  function sweep() {
    for (const [key, x] of personal) if (x.until <= Date.now()) personal.delete(key)
  }
  setInterval(sweep, 30000).unref()
  function keep(map, max, key, entry) {
    map.delete(key)
    map.set(key, entry)
    let total = size(map)
    for (const [old, x] of map) {
      if (total <= max || old === key) break
      map.delete(old)
      total -= x.audio.length
    }
  }
  return {
    get count() {
      return common.size + personal.size
    },
    async get(key, shared) {
      sweep()
      const map = shared ? common : personal
      const hit = map.get(key)
      if (hit) {
        map.delete(key)
        map.set(key, hit)
        return hit.audio
      }
      if (!shared || !dir) return null
      const audio = await readFile(file(key)).catch(() => null)
      if (!audio || !isWav(audio)) return null
      keep(common, COMMON_BYTES, key, { audio })
      return audio
    },
    put(key, shared, audio) {
      if (!shared)
        return keep(personal, PRIVATE_BYTES, key, { audio, until: Date.now() + PRIVATE_MS })
      keep(common, COMMON_BYTES, key, { audio })
      if (!dir) return
      const target = file(key)
      const temp = target + '.' + process.pid + '.tmp'
      mkdir(dir, { recursive: true })
        .then(() => writeFile(temp, audio))
        .then(() => rename(temp, target))
        .catch((e) => console.error('Chưa lưu được giọng đọc sẵn:', e.code || e.message))
    },
  }
}

// Số lượt gọi VNPT cùng lúc. Trước đây là 6 và 4, quá số đó thì người bệnh bị báo bận ngay.
export const STT_AT_ONCE = 16,
  TTS_AT_ONCE = 12
export function smartVoice(env, request = fetch) {
  const missing = {}
  function credentials(kind) {
    const prefix = 'VNPT_' + kind + '_'
    const id = env[prefix + 'TOKEN_ID']?.trim(),
      key = env[prefix + 'TOKEN_KEY']?.trim(),
      token = env[prefix + 'ACCESS_TOKEN']?.trim().replace(/^Bearer(?:\s+|$)/i, '')
    missing[kind.toLowerCase()] = ['TOKEN_ID', 'TOKEN_KEY', 'ACCESS_TOKEN'].filter(
      (k, i) => ![id, key, token][i],
    )
    return id && key && token
      ? { 'Token-id': id, 'Token-key': key, Authorization: 'Bearer ' + token }
      : null
  }
  const stt = credentials('STT'),
    tts = credentials('TTS'),
    track1 = env.VNPT_STT_MODE === 'track1',
    summaries = limiter(2),
    recognition = limiter(STT_AT_ONCE, 48, 4000),
    speech = limiter(TTS_AT_ONCE, 48, 6000)
  const store = speechStore(env.CARELOOP_VOICE_CACHE || ''),
    inFlight = new Map()
  const guards = {
    stt: createGuard('stt'),
    tts: createGuard('tts'),
    summary: createGuard('summary'),
  }
  const run = (kind, token, route, headers, body, transform, { signal, force } = {}) => {
    if (!token) throw fault(503, 'Chưa cấu hình token VNPT SmartVoice.')
    return guards[kind].call(() => once(kind, token, route, headers, body, transform, signal), {
      signal,
      force,
    })
  }
  async function once(kind, token, route, headers, body, transform, stop) {
    const signal = deadline(POLICY[kind].timeout, stop)
    try {
      const response = await request('https://api.idg.vnpt.vn/' + route, {
        method: 'POST',
        headers: { ...token, ...headers },
        body,
        signal,
        redirect: 'error',
      })
      if (!response.ok) {
        const code = await refusal(response)
        throw fault(
          code === 'quota' ? 429 : 502,
          REFUSED[code] || 'Không nhận được kết quả hợp lệ từ SmartVoice.',
          code,
        )
      }
      const json = JSON.parse((await bytes(response, 128 * 1024)).toString())
      if (json.message !== 'IDG-00000000' || !json.object) throw Error()
      return await transform(json.object, signal)
    } catch (e) {
      if (e.status) throw e
      if (stop?.aborted) throw cancelled()
      throw Object.assign(
        fault(
          signal.aborted ? 504 : 502,
          signal.aborted
            ? 'SmartVoice quá thời gian chờ.'
            : 'Không nhận được kết quả hợp lệ từ SmartVoice.',
          signal.aborted ? 'timeout' : 'error',
        ),
        // Đứt đường truyền thì được gọi lại một lần.
        { network: e instanceof TypeError },
      )
    }
  }
  // Kênh nhận dạng của VNPT đôi khi báo UNAVAILABLE ở lần gọi đầu rồi chạy lại bình thường, lớp bảo vệ
  // sẽ gọi lại một lần. signal: trang gọi đã bỏ bản nhận dạng này thì ngừng luôn.
  function transcribe(b, { signal, force } = {}) {
    validateWav(b)
    const listen = (x) => hear(x, { signal, force })
    return recognition.run(async () => {
      if (b.length > LEAD_MAX) return listen(padWav(b))
      // Lời đáp ngắn được nghe hai lần cùng lúc, một lần kèm câu dẫn, nên không chậm hơn nghe một lần.
      const [led, plain] = await Promise.allSettled([
        listen(padWav(withLead(b))),
        listen(padWav(b)),
      ])
      const broken = [led, plain].filter((r) => r.reason && r.reason.code !== 'unclear')
      if (broken.length === 2) throw broken[1].reason
      const transcript = agree(led.value?.transcript, plain.value?.transcript)
      if (!transcript) throw broken[0]?.reason || plain.reason || unclear()
      return { transcript }
    }, signal)
  }
  async function hear(b, options) {
    if (track1) {
      const form = new FormData()
      form.append('audioFile', new Blob([b], { type: 'audio/wav' }), 'voice.wav')
      form.append('clientSession', crypto.randomUUID())
      return run(
        'stt',
        stt,
        'stt-service/v1/grpc/standard',
        {},
        form,
        (obj) => {
          const rows = obj.results ?? obj.result
          const transcript = Array.isArray(rows)
            ? rows
                .map((r) => r?.alternatives?.[0]?.transcript?.trim())
                .filter(Boolean)
                .join(' ')
            : ''
          if (!transcript || transcript.length > 500) throw unclear()
          return { transcript: fixHeard(transcript) }
        },
        options,
      )
    }
    return run(
      'stt',
      stt,
      'stt-service/v3/standard',
      {
        'Content-Type': 'audio/wav',
        'Sample-Rate': '16000',
        'bit-per-rate': '16',
        'save-log': 'false',
        domain: 'general',
      },
      b,
      (obj) => {
        const transcript = obj.transcript?.trim()
        if (!transcript || transcript.length > 500) throw unclear()
        return { transcript: fixHeard(transcript) }
      },
      options,
    )
  }
  function summarize(text) {
    if (typeof text !== 'string' || !text.trim() || text.length > 12000)
      throw fault(422, 'Độ dài cuộc thoại không phù hợp.')
    return summaries.run(() =>
      run(
        'summary',
        stt,
        'eval-emotion-service/v1/conversation/summary',
        { 'Content-Type': 'application/json' },
        JSON.stringify({ text, languageCode: 'vi-VN', endMeeting: true }),
        (obj) => {
          const summary = typeof obj.summary === 'string' ? obj.summary.trim() : ''
          if (!summary || summary.length > 5000)
            throw fault(502, 'SmartVoice chưa trả về bản tóm tắt.')
          return { summary }
        },
      ),
    )
  }
  async function synthesize(text, options = {}) {
    if (!text || text.length > 500) throw fault(400, 'Câu đọc không hợp lệ.')
    const region = resolveVoiceRegion(options.region, env.VNPT_TTS_REGION)
    const speed = resolveVoiceSpeed(options.speed)
    const cacheKey = `${region}|${speed}|${text}`
    // Lượt kiểm tra kết nối phải gọi thật, không lấy bản đã lưu.
    const shared = isCommon(text)
    if (!options.fresh) {
      if (inFlight.has(cacheKey)) return inFlight.get(cacheKey)
      const saved = await store.get(cacheKey, shared)
      if (saved) return saved
      if (inFlight.has(cacheKey)) return inFlight.get(cacheKey)
    }
    const promise = speech.run(() =>
      run(
        'tts',
        tts,
        'tts-service/v2/standard',
        { 'Content-Type': 'application/json' },
        JSON.stringify({
          text,
          region,
          model: 'news',
          speed,
          audio_format: 'wav',
          text_split: false,
        }),
        async (obj, signal) => {
          if (obj.code !== 'success' || obj.playlist?.length !== 1) throw Error()
          const url = new URL(obj.playlist[0].audio_link)
          if (!ALLOWED_TTS_ORIGINS.has(url.origin) || url.username || url.password) throw Error()
          // Signed storage links never receive the service credentials.
          const res = await request(url, { signal, redirect: 'error' })
          if (!res.ok) throw Error()
          const audio = await bytes(res, 3 * 1024 * 1024)
          if (
            audio.length <= 44 ||
            audio.toString('ascii', 0, 4) !== 'RIFF' ||
            audio.toString('ascii', 8, 12) !== 'WAVE'
          )
            throw Error()
          store.put(cacheKey, shared, audio)
          return audio
        },
        { force: options.fresh === true },
      ),
    )
    inFlight.set(cacheKey, promise)
    try {
      return await promise
    } finally {
      inFlight.delete(cacheKey)
    }
  }
  return {
    transcribe,
    summarize,
    synthesize,
    info: () => ({
      stt: !!stt,
      tts: !!tts,
      sttMode: track1 ? 'track1' : 'v3',
      remainingDays: { stt: tokenDays(stt?.Authorization), tts: tokenDays(tts?.Authorization) },
      defaultRegion: resolveVoiceRegion(env.VNPT_TTS_REGION),
      voices: TTS_VOICES,
      missing,
      recognition: recognition.stats,
      speech: speech.stats,
      cached: store.count,
      guards: Object.fromEntries(Object.entries(guards).map(([k, g]) => [k, g.info()])),
    }),
  }
}

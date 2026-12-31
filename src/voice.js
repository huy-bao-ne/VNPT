// Cổng thoại G1 kết nối VNPT SmartVoice:
// - Track 1 dùng multipart v1/grpc/standard. Cấu hình cũ dùng STT v3 (nhị phân WAV mono PCM 16-bit, 16 kHz, tối đa 30 giây, tắt lưu log phía API)
// - TTS v2 (gộp yêu cầu trùng đang chạy, bộ nhớ đệm LRU 8 MB, chỉ tải tệp âm thanh từ miền idg-obs.vnpt.vn / ic-smartvoice.vnpt.vn)
import { readFileSync } from 'node:fs'
import { tokenDays } from './vnpt/token-info.js'
// Mã lỗi cho biết vì sao dịch vụ ngoài không dùng được: auth, expired, quota, timeout hoặc error.
export const fault = (status, message, code) =>
  Object.assign(new Error(message), { status, ...(code ? { code } : {}) })

// Bộ giới hạn số luồng đồng thời để bảo vệ kênh SmartVoice và AI khi tải cao.
export function limiter(limit) {
  const stats = { active: 0, limit, rejected: 0, errors: 0, completed: 0 }
  return {
    stats,
    async run(fn) {
      if (stats.active >= limit) {
        stats.rejected++
        throw fault(429, 'Kênh đang bận. Vui lòng thử lại hoặc nhập bằng chữ.')
      }
      stats.active++
      try {
        const value = await fn()
        stats.completed++
        return value
      } catch (e) {
        stats.errors++
        throw e
      } finally {
        stats.active--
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
    .replace(/(?<!\p{L})(hơi) mẹ(?!\p{L}|\s+\p{L})/giu, '$1 mệt')
// VNPT trả rỗng cho câu một tiếng như “Có” hay “Không”. Ghép câu dẫn “Xin chào bác sĩ, tôi nói là”
// phía trước thì nghe được. Chỉ nhận những câu trả lời ngắn đã biết, còn lại vẫn coi là chưa nghe rõ.
const LEAD = readFileSync(new URL('../datasets/voice-lead.wav', import.meta.url)).subarray(44)
const LEAD_RE = /^xin chào bác s[ĩỹ],? tôi nói là\s*/i
const SHORT_MAX = 44 + 16000 * 2 * 2.5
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
export function shortAnswer(transcript) {
  const text = transcript.normalize('NFC').trim()
  if (!LEAD_RE.test(text)) return null
  // VNPT viết tiếng “không” đứng một mình thành số 0.
  const answer = text
    .replace(LEAD_RE, '')
    .replace(/[.,!?]/g, '')
    .replace(/(^|\s)0(?=\s|$)/g, '$1không')
  const clean = answer.toLowerCase().replace(/\s+/g, ' ').trim()
  return SHORT.has(clean) ? clean[0].toUpperCase() + clean.slice(1) : null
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
    recognition = limiter(6),
    speech = limiter(4)
  const cache = new Map(),
    inFlight = new Map()
  let size = 0
  async function run(token, route, headers, body, transform) {
    if (!token) throw fault(503, 'Chưa cấu hình token VNPT SmartVoice.')
    const signal = AbortSignal.timeout(10000)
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
      throw fault(
        signal.aborted ? 504 : 502,
        signal.aborted
          ? 'SmartVoice quá thời gian chờ.'
          : 'Không nhận được kết quả hợp lệ từ SmartVoice.',
        signal.aborted ? 'timeout' : 'error',
      )
    }
  }
  // Kênh nhận dạng của VNPT đôi khi báo UNAVAILABLE ở lần gọi đầu rồi chạy lại bình thường.
  const again = (work) =>
    work().catch((e) => {
      if (e.code !== 'unavailable') throw e
      return work()
    })
  function transcribe(b) {
    validateWav(b)
    return recognition.run(() =>
      listen(padWav(b)).catch(async (e) => {
        if (e.code !== 'unclear' || b.length > SHORT_MAX) throw e
        const second = await listen(padWav(withLead(b))).catch(() => null)
        const transcript = second && shortAnswer(second.transcript)
        if (!transcript) throw e
        return { transcript }
      }),
    )
  }
  function listen(b) {
    if (track1)
      return again(() => {
        const form = new FormData()
        form.append('audioFile', new Blob([b], { type: 'audio/wav' }), 'voice.wav')
        form.append('clientSession', crypto.randomUUID())
        return run(stt, 'stt-service/v1/grpc/standard', {}, form, (obj) => {
          const rows = obj.results ?? obj.result
          const transcript = Array.isArray(rows)
            ? rows
                .map((r) => r?.alternatives?.[0]?.transcript?.trim())
                .filter(Boolean)
                .join(' ')
            : ''
          if (!transcript || transcript.length > 500)
            throw fault(422, 'Không nghe rõ hoặc lời quá dài. Vui lòng nói lại.', 'unclear')
          return { transcript: fixHeard(transcript) }
        })
      })
    return again(() =>
      run(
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
          if (!transcript || transcript.length > 500)
            throw fault(422, 'Không nghe rõ hoặc lời quá dài. Vui lòng nói lại.', 'unclear')
          return { transcript: fixHeard(transcript) }
        },
      ),
    )
  }
  function summarize(text) {
    if (typeof text !== 'string' || !text.trim() || text.length > 12000)
      throw fault(422, 'Độ dài cuộc thoại không phù hợp.')
    return summaries.run(() =>
      run(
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
    if (!options.fresh) {
      if (cache.has(cacheKey)) return cache.get(cacheKey)
      if (inFlight.has(cacheKey)) return inFlight.get(cacheKey)
    }
    const promise = speech.run(() =>
      run(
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
          while (cache.size >= 40 || size + audio.length > 8 * 1024 * 1024) {
            const first = cache.keys().next().value
            size -= cache.get(first).length
            cache.delete(first)
          }
          if (cache.has(cacheKey)) size -= cache.get(cacheKey).length
          cache.set(cacheKey, audio)
          size += audio.length
          return audio
        },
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
      cached: cache.size,
    }),
  }
}

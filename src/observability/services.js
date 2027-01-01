// Trạng thái thật của tám dịch vụ mà cuộc gọi phụ thuộc.
// Có hai nguồn: quản trị viên bấm Kiểm tra, hoặc chính cuộc gọi vừa dùng dịch vụ đó.
// Chỉ trả trạng thái, thời gian và lời giải thích. Không bao giờ trả khóa hay địa chỉ có khóa.
import { readFileSync } from 'node:fs'
import { lookup } from '../knowledge.js'
import { normalize } from '../dialogue.js'
import { TARGETS } from './turns.js'

const LABELS = {
  configured: 'Đã cấu hình, chưa kiểm tra',
  ok: 'Kết nối thành công',
  auth: 'Sai thông tin xác thực',
  expired: 'Khóa đã hết hạn',
  quota: 'Hết hạn mức',
  timeout: 'Quá thời gian phản hồi',
  error: 'Có phản hồi nhưng bị lỗi',
  fallback: 'Đang dùng phương án dự phòng',
  missing: 'Chưa cấu hình',
}
const VOICE_TEXT = 'Hôm nay bác hơi chóng mặt, sáng nay bác quên uống thuốc.'
const file = (path) => readFileSync(new URL('../../datasets/' + path, import.meta.url))

// Lỗi mạng của Node cũng có code (ECONNREFUSED…), nên chỉ nhận các mã đã biết.
export function faultCode(e) {
  if (['auth', 'expired', 'quota', 'timeout'].includes(e?.code)) return e.code
  return e?.name === 'TimeoutError' || e?.status === 504 ? 'timeout' : 'error'
}
// Yêu cầu sai, câu nói không rõ hoặc hết chỗ trên máy chủ không phải lỗi của nhà cung cấp.
const ownFault = (e) => e?.code === 'cancelled' || (!e?.code && e?.status >= 400 && e?.status < 500)

// Bọc các dịch vụ AI để biết cuộc gọi vừa dùng được dịch vụ nào, kể cả khi chạy ở tiến trình khác.
export function tracedAi(vnpt, trace) {
  const watch = (key, work) => async (args) => {
    const from = performance.now()
    try {
      const value = await work(args)
      trace.push({ key, ms: performance.now() - from })
      return value
    } catch (e) {
      trace.push({ key, ms: performance.now() - from, code: faultCode(e), detail: e.message })
      throw e
    }
  }
  const genAi = watch('genai', vnpt.askGenAi)
  return {
    genAi: vnpt.config.genAi ? (args) => genAi(args).catch(() => null) : null,
    smartBot: vnpt.config.smartBot
      ? { ...vnpt.smartBot, converse: watch('smartbot', vnpt.smartBot.converse) }
      : null,
  }
}
export async function probeGenAi(vnpt) {
  const out = await vnpt.askGenAi({
    messages: [
      { role: 'system', content: 'Trả về intent là symptom nếu người nói nêu triệu chứng.' },
      { role: 'user', content: VOICE_TEXT },
    ],
    schemaName: 'dialogue',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['intent'],
      properties: { intent: { enum: ['symptom', 'unknown'] } },
    },
    timeout: 10000,
    force: true,
  })
  return 'Mô hình trả nhãn “' + String(out?.intent).slice(0, 40) + '” cho câu mẫu.'
}

// Mỗi dịch vụ: khi nào coi là đã cấu hình, cách gọi thử thật và phương án thay thế khi hỏng.
export function serviceList({ voice, vnpt, jobs, read, write }) {
  const png = () => file('prescription-images/rx-001.png')
  const words = (s) => normalize(s).match(/[a-z0-9]+/g) || []
  const days = (key) => vnpt.tokenReadiness()[key].remainingDays
  const guardOf = (key) => voice.info().guards?.[key] ?? vnpt.guards?.()[key] ?? null
  return {
    stt: {
      name: 'VNPT Speech to Text',
      use: 'Chuyển lời người bệnh thành chữ',
      fallback: 'Nhận dạng giọng nói của trình duyệt hoặc nút bấm',
      target: TARGETS.stt,
      configured: () => voice.info().stt,
      days: () => voice.info().remainingDays?.stt,
      guard: () => guardOf('stt'),
      async test() {
        const { transcript } = await voice.transcribe(file('voice-check.wav'), { force: true })
        const heard = new Set(words(transcript))
        const hit = words(VOICE_TEXT).filter((w) => heard.has(w)).length
        if (hit < words(VOICE_TEXT).length / 2) throw Error(`Nghe sai câu mẫu: “${transcript}”`)
        return `Nghe đúng ${hit}/${words(VOICE_TEXT).length} chữ của câu mẫu: “${transcript}”`
      },
    },
    tts: {
      name: 'VNPT Text to Speech',
      use: 'Đọc câu trả lời thành tiếng',
      fallback: 'Giọng đọc của trình duyệt',
      target: TARGETS.tts,
      configured: () => voice.info().tts,
      days: () => voice.info().remainingDays?.tts,
      guard: () => guardOf('tts'),
      async test() {
        const wav = await voice.synthesize('Xin chào bác.', { fresh: true })
        return `Nhận tệp âm thanh ${Math.round(wav.length / 1024)} KB.`
      },
    },
    smartbot: {
      name: 'VNPT SmartBot',
      use: 'Hiểu ý khi máy chủ chưa chắc câu trả lời',
      fallback: 'Bộ hiểu ý trên máy chủ',
      target: TARGETS.bot,
      configured: () => vnpt.config.smartBot,
      days: () => days('smartBot'),
      guard: () => guardOf('smartbot'),
      async test() {
        const { intent } = await vnpt.smartBot.converse({
          text: 'Tôi muốn gặp bác sĩ',
          force: true,
        })
        return intent ? 'Nhận ý định “' + intent + '” cho câu mẫu.' : 'Bot trả lời tự do.'
      },
    },
    genai: {
      name: 'VNPT GenAI',
      use: 'Hiểu ý câu nói và viết câu nối trong báo cáo',
      fallback: 'SmartBot hoặc bộ hiểu ý trên máy chủ, báo cáo dùng mẫu câu có sẵn',
      target: TARGETS.ai,
      configured: async () => (jobs ? !!(await jobs.workerInfo())?.genAi : vnpt.config.genAi),
      days: () => (jobs ? null : days('genAi')),
      guard: () => (jobs ? null : guardOf('genai')),
      test: () => (jobs ? jobs.probe() : probeGenAi(vnpt)),
    },
    smartreader: {
      name: 'VNPT SmartReader',
      use: 'Đọc ảnh đơn thuốc',
      fallback: 'Đọc chữ bằng Tesseract trên máy chủ',
      configured: () => vnpt.config.smartReaderTokens,
      days: () => days('smartReader'),
      guard: () => guardOf('smartreader'),
      async test() {
        const { text } = await vnpt.readSample(png(), { force: true })
        return `Đọc được ${text.length} ký tự từ ảnh đơn giả lập.`
      },
    },
    ekyc: {
      name: 'VNPT eKYC',
      use: 'Đối chiếu giấy tờ tại quầy, không dùng trong cuộc gọi',
      configured: () => vnpt.ekyc.configured,
      days: () => days('ekyc'),
      async test() {
        const { cardLiveness } = await vnpt.ekyc.verify({
          front: { buffer: png(), contentType: 'image/png', ext: 'png' },
        })
        if (!cardLiveness.ok) throw Error('Dịch vụ kiểm tra giấy tờ chưa trả kết quả hợp lệ.')
        return `Trả lời đúng cho ảnh không phải giấy tờ: “${cardLiveness.livenessMsg}”`
      },
    },
    database: {
      name: 'Database',
      use: 'Hồ sơ, cuộc gọi và ca của người bệnh',
      configured: () => true,
      async test() {
        await Promise.all([read('ping', []), write('ping', [])])
        return 'Đọc và ghi đều trả lời.'
      },
    },
    rag: {
      name: 'Medical RAG',
      use: 'Tra tài liệu y khoa kèm nguồn',
      target: TARGETS.rag,
      configured: () => true,
      async test() {
        const { status, source } = lookup('Tăng huyết áp là gì?')
        if (status !== 'grounded' || !source?.url) throw Error('Câu mẫu không tìm thấy nguồn.')
        return `Tìm thấy tài liệu của ${source.provider} cho câu mẫu.`
      },
    },
  }
}

export function createServiceMonitor(services) {
  const last = new Map()
  const running = new Map()
  function note(key, { ms, code = 'ok', detail = '', source = 'call' }) {
    last.set(key, {
      at: Date.now(),
      ms: Math.max(0, Math.round(ms * 10) / 10),
      code,
      detail,
      source,
    })
  }
  // Ghi lại kết quả của lượt gọi thật mà không đổi giá trị trả về hay lỗi.
  // Nhanh hơn 30 ms là bản đã lưu trên máy chủ, không cho biết gì về dịch vụ bên ngoài.
  async function observe(key, work) {
    const from = performance.now()
    try {
      const value = await work()
      const ms = performance.now() - from
      if (ms >= 30) note(key, { ms })
      return value
    } catch (e) {
      if (e.code === 'unclear') note(key, { ms: performance.now() - from })
      else if (!ownFault(e))
        note(key, { ms: performance.now() - from, code: faultCode(e), detail: e.message })
      throw e
    }
  }
  async function describe(key) {
    const { name, use, fallback, target, configured, days, guard } = services[key]
    const seen = last.get(key)
    const left = days?.() ?? null
    const ready = await configured()
    const state = !ready
      ? fallback
        ? 'fallback'
        : 'missing'
      : seen
        ? seen.code
        : left === 0
          ? 'expired'
          : 'configured'
    const down = !['ok', 'configured'].includes(state)
    return {
      key,
      name,
      use,
      state,
      label: LABELS[state],
      fallback: down && fallback ? fallback : null,
      detail: ready ? seen?.detail || '' : 'Chưa có khóa kết nối trên máy chủ.',
      ms: ready ? (seen?.ms ?? null) : null,
      at: ready ? (seen?.at ?? null) : null,
      source: ready ? (seen?.source ?? null) : null,
      target: target ?? null,
      days: left,
      // Ngắt mạch: đang tạm ngừng gọi bao lâu nữa, đã thử lại và chặn bao nhiêu lượt.
      guard: (ready && guard?.()) || null,
    }
  }
  async function check(key) {
    if (await services[key].configured()) {
      const from = performance.now()
      // Hai người cùng bấm thì dùng chung một lượt gọi.
      if (!running.has(key))
        running.set(
          key,
          services[key]
            .test()
            .then(
              (detail) => note(key, { ms: performance.now() - from, detail, source: 'test' }),
              (e) =>
                note(key, {
                  ms: performance.now() - from,
                  code: faultCode(e),
                  detail: e.message,
                  source: 'test',
                }),
            )
            .finally(() => running.delete(key)),
        )
      await running.get(key)
    }
    return describe(key)
  }
  const keys = Object.keys(services)
  return {
    has: (key) => Object.hasOwn(services, key),
    note,
    observe,
    check,
    checkAll: () => Promise.all(keys.map(check)),
    list: () => Promise.all(keys.map(describe)),
  }
}

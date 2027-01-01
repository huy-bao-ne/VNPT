// VNPT mô phỏng cho thử tải: trễ giống số đo thật, không gửi gì ra mạng, không tốn hạn mức.
// Nạp bằng node --import trước server.js. Câu người bệnh “nói” được ghi trong biên độ của đoạn ghi âm.
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { wav } from '../web/voice-client.js'
import { PHRASES } from './load-phrases.js'

const later = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), {
      once: true,
    })
  })
const between = (a, b) => a + Math.random() * (b - a)
const json = (object) => Response.json({ message: 'IDG-00000000', object })
const silence = Buffer.from(wav(new Float32Array(24000)))

globalThis.fetch = async (url, { body, signal } = {}) => {
  const target = String(url)
  if (target.includes('stt-service')) {
    const samples = new Int16Array(new Uint8Array(body).buffer.slice(44))
    // Câu người bệnh là đoạn bằng phẳng, câu dẫn mà máy chủ ghép thêm thì dao động.
    let level = 0
    for (let i = 400; i < samples.length; i += 400)
      if (samples[i] >= 900 && samples[i] === samples[i - 1] && samples[i] === samples[i - 200])
        level = samples[i]
    await later(between(350, 700), signal)
    const led = samples.length > 90000 ? 'cháu ơi bác trả lời là ' : ''
    return json({ transcript: led + PHRASES[Math.round((level - 1000) / 200)].text })
  }
  if (target.includes('/v1/conversation')) {
    await later(between(150, 330), signal)
    return json({ sb: { intent_name: 'fallback', card_data: [] } })
  }
  if (target.startsWith('https://idg-obs.vnpt.vn/')) {
    await later(between(30, 80), signal)
    return new Response(silence)
  }
  if (target.includes('tts-service')) {
    await later(between(250, 450), signal)
    return json({ code: 'success', playlist: [{ audio_link: 'https://idg-obs.vnpt.vn/tep.wav' }] })
  }
  return new Response('{}', { status: 503 })
}

// Số đo của chính tiến trình máy chủ.
const lag = monitorEventLoopDelay({ resolution: 10 })
lag.enable()
let cpu = process.cpuUsage(),
  at = performance.now()
setInterval(() => {
  const now = performance.now(),
    used = process.cpuUsage(cpu)
  process.send?.({
    cpu: ((used.user + used.system) / 1000 / (now - at)) * 100,
    rss: process.memoryUsage().rss / 1048576,
    heap: process.memoryUsage().heapUsed / 1048576,
    lag: lag.percentile(99) / 1e6,
  })
  cpu = process.cpuUsage()
  at = now
  lag.reset()
}, 1000).unref()
process.channel?.unref()

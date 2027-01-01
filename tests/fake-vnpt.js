// Thay mọi lời gọi mạng của máy chủ bằng dịch vụ VNPT giả. Nạp bằng node --import trong kiểm thử.
// FAKE_PHRASES là danh sách câu mà tai giả nhận ra: câu thứ i phát ở tần số 300 + 60 × i Hz.
import { readFileSync } from 'node:fs'
import { wav } from '../web/voice-client.js'

const phrases = JSON.parse(process.env.FAKE_PHRASES || '[]')
export const pitch = (i) => 300 + 60 * i
const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Tìm tần số mạnh nhất trong đoạn ghi âm, để kiểm thử đi qua đúng micro và bộ cắt câu của trang.
// Chấm từng khung 50 ms rồi lấy số đông. Máy bận làm âm thanh giả bị ngắt quãng, nên một vài khung
// hỏng không được làm hỏng cả câu.
const FRAME = 800
function phraseIn(buffer) {
  const samples = new Int16Array(buffer.slice(44))
  const frames = []
  for (let from = 0; from + FRAME <= samples.length; from += FRAME) {
    const frame = samples.subarray(from, from + FRAME)
    frames.push({ frame, energy: frame.reduce((sum, s) => sum + s * s, 0) })
  }
  const loudest = Math.max(0, ...frames.map((f) => f.energy))
  const loud = frames.filter((f) => f.energy > 0.1 * loudest)
  const votes = phrases.map(() => 0)
  for (const { frame, energy } of loud) {
    const power = phrases.map((_, i) => {
      const step = (2 * Math.PI * pitch(i)) / 16000
      let re = 0,
        im = 0
      for (let n = 0; n < FRAME; n++) {
        re += frame[n] * Math.cos(step * n)
        im += frame[n] * Math.sin(step * n)
      }
      return re * re + im * im
    })
    const best = Math.max(...power)
    // Một nốt đều cho tỷ lệ gần 0,5. Thấp hơn hẳn là khung hỏng hoặc là tiếng nói.
    if (best > 0.2 * energy * FRAME) votes[power.indexOf(best)]++
  }
  const most = Math.max(...votes)
  // Không tần số nào chiếm số đông: đó là câu mẫu mà quản trị viên dùng để gọi thử.
  return most < 3 || most < 0.3 * loud.length
    ? 'Hôm nay bác hơi chóng mặt sáng nay bác quên uống thuốc'
    : phrases[votes.indexOf(most)]
}
// Giọng đọc giả có nhịp không đều như lời nói: chữ to chữ nhỏ, chữ dài chữ ngắn, có chỗ nghỉ.
// Nhịp đều sẽ che mất lỗi nhận ra người nói chen.
function voiceFor(text) {
  const samples = new Float32Array(Math.round(16 * 55 * text.length))
  let at = 0
  for (const word of text.split(/\s+/)) {
    const seed = [...word].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, at % 97)
    const length = 16 * (130 + (seed % 130))
    const loud = 0.15 + 0.35 * ((seed % 17) / 16)
    for (let i = 0; i < length && at + i < samples.length; i++)
      samples[at + i] =
        loud * Math.sin((Math.PI * i) / length) * Math.sin((2 * Math.PI * 180 * i) / 16000)
    at += length + 16 * (/[,.?]$/.test(word) ? 220 : 15 + (seed % 40))
  }
  return samples
}
// Máy chủ ghép câu dẫn trước lời đáp ngắn. Tai giả nghe ra câu dẫn như VNPT thật.
const LEAD = readFileSync(new URL('../datasets/voice-lead.wav', import.meta.url)).subarray(44)
function hear(wave) {
  const all = Buffer.from(wave)
  const at = all.indexOf(LEAD.subarray(0, 8000))
  if (at < 0) return phraseIn(wave)
  const rest = Buffer.concat([all.subarray(0, 44), all.subarray(at + LEAD.length)])
  return 'cháu ơi bác trả lời là ' + phraseIn(new Uint8Array(rest).buffer)
}
const json = (object) => Response.json({ message: 'IDG-00000000', object })
globalThis.fetch = async (url, options = {}) => {
  const target = String(url)
  if (target.startsWith('https://idg-obs.vnpt.vn/'))
    return new Response(
      Buffer.from(
        wav(
          process.env.FAKE_SPEECH
            ? voiceFor(decodeURIComponent(target.split('?')[1]))
            : new Float32Array(1600),
        ),
      ),
    )
  // Ghi thẳng ra luồng, vì console của máy chủ đã che nội dung.
  process.stdout.write(
    'FAKE ' + JSON.stringify({ url: target, body: String(options.body || '') }) + '\n',
  )
  if (phrases.length) {
    if (target.includes('stt-service')) {
      await later(120)
      const wave = options.body.get
        ? await options.body.get('audioFile').arrayBuffer()
        : new Uint8Array(options.body).buffer
      const transcript = hear(wave)
      return json({ transcript, result: [{ alternatives: [{ transcript }] }] })
    }
    if (target.includes('/v1/conversation')) {
      await later(90)
      const human = /bác sĩ|người phụ trách/.test(options.body)
      const better = /khoan khoái/.test(options.body)
      const intent_name = human ? 'gap_dieu_duong' : better ? 'better' : 'fallback'
      return json({ sb: { intent_name, card_data: [] } })
    }
    if (target.includes('addFile'))
      return String(new Headers(options.headers).get('token-id')).startsWith('ekyc')
        ? new Response('{"error":"invalid_token"}', { status: 401 })
        : json({ hash: 'anh-mau' })
    if (target.includes('ocr/scan')) return json({ phrases: [['Đơn thuốc giả lập']] })
    await later(150)
  }
  if (target.includes('tts-service'))
    return json({
      code: 'success',
      playlist: [
        {
          audio_link:
            'https://idg-obs.vnpt.vn/tep.wav?' + encodeURIComponent(JSON.parse(options.body).text),
        },
      ],
    })
  return new Response('{}', { status: 503 })
}

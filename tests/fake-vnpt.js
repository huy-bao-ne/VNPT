// Thay mọi lời gọi mạng của máy chủ bằng dịch vụ VNPT giả. Nạp bằng node --import trong kiểm thử.
// FAKE_PHRASES là danh sách câu mà tai giả nhận ra: câu thứ i phát ở tần số 300 + 60 × i Hz.
import { wav } from '../web/voice-client.js'

const phrases = JSON.parse(process.env.FAKE_PHRASES || '[]')
export const pitch = (i) => 300 + 60 * i
const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Tìm tần số mạnh nhất trong đoạn ghi âm, để kiểm thử đi qua đúng micro và bộ cắt câu của trang.
// So từng khung 50 ms, vì máy bận làm âm thanh giả bị ngắt quãng.
const FRAME = 800
function phraseIn(buffer) {
  const samples = new Int16Array(buffer.slice(44))
  const energy = samples.reduce((sum, s) => sum + s * s, 0)
  const power = phrases.map((_, i) => {
    const step = (2 * Math.PI * pitch(i)) / 16000
    let sum = 0
    for (let from = 0; from + FRAME <= samples.length; from += FRAME) {
      let re = 0,
        im = 0
      for (let n = from; n < from + FRAME; n++) {
        re += samples[n] * Math.cos(step * n)
        im += samples[n] * Math.sin(step * n)
      }
      sum += re * re + im * im
    }
    return sum
  })
  const best = Math.max(...power)
  // Một nốt đều cho tỷ lệ gần 0,5. Thấp hơn hẳn là câu mẫu mà quản trị viên dùng để gọi thử.
  return best < 0.2 * energy * FRAME
    ? 'Hôm nay bác hơi chóng mặt sáng nay bác quên uống thuốc'
    : phrases[power.indexOf(best)]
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
  console.log('FAKE ' + JSON.stringify({ url: target, body: String(options.body || '') }))
  if (phrases.length) {
    if (target.includes('stt-service')) {
      await later(120)
      const wave = options.body.get
        ? await options.body.get('audioFile').arrayBuffer()
        : new Uint8Array(options.body).buffer
      return json({
        transcript: phraseIn(wave),
        result: [{ alternatives: [{ transcript: phraseIn(wave) }] }],
      })
    }
    if (target.includes('/v1/conversation')) {
      await later(90)
      const human = /bác sĩ|người phụ trách/.test(options.body)
      return json({ sb: { intent_name: human ? 'gap_dieu_duong' : 'fallback', card_data: [] } })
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

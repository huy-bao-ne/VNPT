// Thay mọi lời gọi mạng của máy chủ bằng dịch vụ VNPT giả. Nạp bằng node --import trong kiểm thử.
import { wav } from '../web/voice-client.js'

const json = (object) => Response.json({ message: 'IDG-00000000', object })
globalThis.fetch = async (url, options = {}) => {
  const target = String(url)
  if (target.startsWith('https://idg-obs.vnpt.vn/'))
    return new Response(Buffer.from(wav(new Float32Array(1600))))
  console.log('FAKE ' + JSON.stringify({ url: target, body: String(options.body || '') }))
  if (target.includes('tts-service'))
    return json({
      code: 'success',
      playlist: [{ audio_link: 'https://idg-obs.vnpt.vn/tep.wav' }],
    })
  return new Response('{}', { status: 503 })
}

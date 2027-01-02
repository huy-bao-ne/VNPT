// VNPT giả có thể hỏng theo ý muốn trong lúc máy chủ đang chạy. Nạp bằng node --import trong outage.test.js.
// Mỗi lượt gọi đọc kiểu hỏng từ tệp FAKE_MODE: ok, offline, quota, auth, garbage hoặc slow.
import { appendFileSync, readFileSync } from 'node:fs'
import { wav } from '../web/voice-client.js'

const json = (body, status = 200) => Response.json(body, { status })
globalThis.fetch = async (url, options = {}) => {
  const mode = readFileSync(process.env.FAKE_MODE, 'utf8').trim()
  const target = String(url)
  const kind = target.includes('stt-service') ? 'stt' : target.includes('tts-service') || target.includes('idg-obs') ? 'tts' : target.includes('/v1/conversation') ? 'bot' : 'other' // prettier-ignore
  appendFileSync(process.env.FAKE_MODE + '.log', mode + ' ' + kind + '\n')
  if (mode === 'offline') throw new TypeError('fetch failed')
  if (mode === 'quota') return json({ message: 'Quota exceeded' }, 429)
  if (mode === 'auth') return json({ error: 'invalid_token' }, 401)
  if (mode === 'garbage') return new Response('<html>bad gateway</html>', { status: 200 })
  if (mode === 'slow')
    return new Promise((_, reject) => {
      options.signal?.addEventListener('abort', () => reject(options.signal.reason))
    })
  const transcript = 'bác thấy bình thường'
  if (kind === 'stt') return json({ message: 'IDG-00000000', object: { transcript, result: [{ alternatives: [{ transcript }] }] } }) // prettier-ignore
  if (kind === 'bot') return json({ message: 'IDG-00000000', object: { sb: { intent_name: 'better', card_data: [] } } }) // prettier-ignore
  if (target.includes('idg-obs')) return new Response(Buffer.from(wav(new Float32Array(1600))))
  if (kind === 'tts') return json({ message: 'IDG-00000000', object: { code: 'success', playlist: [{ audio_link: 'https://idg-obs.vnpt.vn/tep.wav' }] } }) // prettier-ignore
  return new Response('{}', { status: 503 })
}

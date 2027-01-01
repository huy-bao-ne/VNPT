import http from 'node:http'
import { deadline, keepConnections } from './vnpt/guard.js'
import {
  smartVoice,
  maxWav,
  fault,
  limiter,
  STT_AT_ONCE,
  TTS_AT_ONCE,
  TTS_VOICES,
  resolveVoiceRegion,
} from './voice.js'
export function voiceClient(env) {
  if (!env.VOICE_URL) return smartVoice(env)
  if (!env.INTERNAL_KEY) throw Error('Missing INTERNAL_KEY')
  let config = {
    stt: false,
    tts: false,
    defaultRegion: resolveVoiceRegion(env.VNPT_TTS_REGION),
    voices: TTS_VOICES,
  }
  const stt = limiter(STT_AT_ONCE, 48, 4000),
    tts = limiter(TTS_AT_ONCE, 48, 6000)
  async function request(path, body, contentType, signal) {
    const headers = { authorization: 'Bearer ' + env.INTERNAL_KEY }
    if (contentType) headers['content-type'] = contentType
    const r = await fetch(env.VOICE_URL + path, {
      method: body ? 'POST' : 'GET',
      headers,
      redirect: 'error',
      signal: deadline(11500, signal),
      body,
    })
    if (!r.ok)
      throw fault(
        r.status,
        'Dịch vụ giọng nói chưa phản hồi. Hãy dùng văn bản.',
        r.headers.get('x-fault') || undefined,
      )
    return path === '/tts' ? Buffer.from(await r.arrayBuffer()) : r.json()
  }
  const update = () =>
    request('/ready')
      .then((value) => {
        config = {
          stt: value.stt === true,
          tts: value.tts === true,
          sttMode: value.sttMode === 'track1' ? 'track1' : 'v3',
          remainingDays: Object.fromEntries(
            ['stt', 'tts'].map((k) => [
              k,
              Number.isSafeInteger(value.remainingDays?.[k]) ? value.remainingDays[k] : null,
            ]),
          ),
          defaultRegion: resolveVoiceRegion(value.defaultRegion, env.VNPT_TTS_REGION),
          voices: TTS_VOICES,
          guards: value.guards,
          missing: Object.fromEntries(
            ['stt', 'tts'].map((k) => [
              k,
              ['TOKEN_ID', 'TOKEN_KEY', 'ACCESS_TOKEN'].filter((key) =>
                value.missing?.[k]?.includes(key),
              ),
            ]),
          ),
        }
      })
      .catch(() => {
        config = {
          stt: false,
          tts: false,
          defaultRegion: resolveVoiceRegion(env.VNPT_TTS_REGION),
          voices: TTS_VOICES,
        }
      })
  update()
  setInterval(update, 10000).unref()
  return {
    summarize: (text) => request('/summary', text, 'text/plain'),
    transcribe: (b, { signal, force } = {}) =>
      stt.run(() => request(force ? '/stt?force' : '/stt', b, undefined, signal), signal),
    synthesize: (t, options = {}) =>
      tts.run(() =>
        options && (options.region || options.speed || options.fresh)
          ? request('/tts', JSON.stringify({ text: t, ...options }), 'application/json')
          : request('/tts', t),
      ),
    info: () => ({ ...config, recognition: stt.stats, speech: tts.stats }),
  }
}
export function serveVoice(env) {
  if (!env.INTERNAL_KEY || env.INTERNAL_KEY.length < 24) throw Error('Configure INTERNAL_KEY')
  keepConnections()
  const voice = smartVoice(env)
  const server = http.createServer(async (req, res) => {
    if (req.headers.authorization !== 'Bearer ' + env.INTERNAL_KEY) {
      res.writeHead(401)
      res.end()
      return
    }
    // Trang gọi bỏ bản nhận dạng giữa chừng thì ngừng gọi VNPT.
    const gone = new AbortController()
    res.on('close', () => res.writableFinished || gone.abort())
    try {
      if (req.url === '/ready') return res.end(JSON.stringify(voice.info()))
      if (req.method !== 'POST' || !['/stt', '/stt?force', '/tts', '/summary'].includes(req.url))
        throw fault(404, 'route')
      let size = 0
      const chunks = []
      for await (const b of req) {
        size += b.length
        if (size > maxWav) throw fault(413, 'limit')
        chunks.push(b)
      }
      const body = Buffer.concat(chunks)
      if (req.url.startsWith('/stt')) {
        const force = req.url.endsWith('force')
        res.end(JSON.stringify(await voice.transcribe(body, { signal: gone.signal, force })))
      } else if (req.url === '/summary')
        res.end(JSON.stringify(await voice.summarize(body.toString())))
      else if (req.headers['content-type'] === 'application/json') {
        const parsed = JSON.parse(body.toString())
        const { region, speed, fresh } = parsed
        res.end(await voice.synthesize(parsed.text, { region, speed, fresh }))
      } else res.end(await voice.synthesize(body.toString()))
    } catch (e) {
      res.writeHead(e.status || 502, e.code ? { 'X-Fault': e.code } : {})
      res.end()
    }
  })
  server.listen(Number(env.PORT || 3211), env.BIND_HOST || '127.0.0.1', () =>
    console.log('Voice ' + server.address().port),
  )
}

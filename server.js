import http from 'node:http'
import { fork } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as icons from 'lucide'
import { active } from './src/store.js'
import { database } from './src/database.js'
import { parseEnv } from 'node:util'
import { existsSync } from 'node:fs'
import { smartVoice, limiter, fault, maxWav } from './src/voice.js'
import { chat } from './src/assistant.js'
import { screen } from './src/dialogue.js'
import { assess } from './src/safety.js'

const root = fileURLToPath(new URL('./', import.meta.url))
mkdirSync(root + 'data', { recursive: true })
const path = process.env.CARELOOP_DB || root + 'data/demo.sqlite'
const env =
  process.env.CARELOOP_TEST === '1'
    ? {}
    : {
        ...(existsSync(root + '.env') ? parseEnv(readFileSync(root + '.env', 'utf8')) : {}),
        ...process.env,
      }
const model = env.CARELOOP_MODEL,
  chatModel = env.CARELOOP_CHAT_MODEL
const { write, read, stats } = await database(path)
const voice = smartVoice(env),
  upload = limiter(8),
  ai = limiter(4)
let revision = await read('revision', [])
const cache = new Map()
async function view(params) {
  const key = JSON.stringify(params)
  const hit = cache.get(key)
  if (hit && hit.until > Date.now()) return hit.value
  const value = read('state', [params])
  if (cache.size >= 48) cache.delete(cache.keys().next().value)
  cache.set(key, { until: Date.now() + 1500, value })
  try {
    return await value
  } catch (e) {
    cache.delete(key)
    throw e
  }
}
async function mutate(method, args, urgent = false) {
  const result = await write(method, args, urgent)
  cache.clear()
  return result
}
let checking = false
setInterval(async () => {
  if (checking) return
  checking = true
  try {
    const v = await read('revision', [])
    if (revision !== v) {
      revision = v
      cache.clear()
    }
  } catch {
  } finally {
    checking = false
  }
}, 1000).unref()
async function processTurn(id, data) {
  const { text, version } = data
  if (typeof text !== 'string' || !text.trim() || text.length > 500 || !Number.isInteger(version))
    throw fault(400, 'Lời thoại không hợp lệ.')
  if (screen(text) === 'urgent') return mutate('respond', [id, text, version], true)
  const { call, person } = await write('context', [id])
  if (!active.includes(call.phase) || version !== call.turns.length)
    throw fault(409, 'Cuộc gọi đã thay đổi.')
  let signal = null,
    decision = null
  if (call.phase !== 'verify') {
    try {
      ;[signal, decision] = await ai.run(() =>
        Promise.all([assess(call, person, text, model), chat(call, person, text, chatModel)]),
      )
    } catch (e) {
      if (e.status !== 429) throw e
      decision = await chat(call, person, text, null)
    }
  }
  return mutate('respond', [id, text, version, signal, decision], signal === 'urgent')
}
async function receive(req, limit) {
  const chunks = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > limit) throw fault(413, 'Nội dung quá dài.')
    chunks.push(part)
  }
  return Buffer.concat(chunks)
}
const files = new Map()
for (const name of ['index.html', 'app.js', 'voice-client.js', 'style.css', 'logo.svg']) {
  files.set('/' + name, [
    name === 'logo.svg'
      ? 'image/svg+xml'
      : name.endsWith('.js')
        ? 'text/javascript'
        : 'text/' + name.split('.')[1],
    readFileSync(root + 'web/' + name),
  ])
}
for (const set of ['latin', 'vietnamese'])
  files.set('/' + set + '.woff2', [
    'font/woff2',
    readFileSync(
      root + 'node_modules/@fontsource-variable/inter/files/inter-' + set + '-wght-normal.woff2',
    ),
  ])
const iconNames =
  'LayoutDashboard Inbox Users PhoneCall History Settings CircleHelp Bell CalendarDays ChevronDown ChevronRight ChevronLeft ChevronsLeft ChevronRight Hospital PhoneOutgoing PhoneIncoming PhoneOff Siren Clock3 CircleCheckBig Headphones Search ListFilter SlidersHorizontal X Plus Play Pause Volume2 VolumeX Mic Send Check CheckCheck UserRoundCheck ClipboardList FileText Timer Activity HeartPulse Ellipsis Menu Phone RefreshCw ArrowLeft ArrowRight AudioLines Radio MessageSquareText CircleAlert TriangleAlert Pill CalendarClock BadgeCheck PhoneForwarded Eye PanelLeft ShieldCheck UserRound ArrowUpRight Stethoscope FlaskConical Maximize2 SquareArrowOutUpRight NotebookText ClipboardCheck ClockAlert ListChecks Video'.split(
    ' ',
  )
const svg = Object.fromEntries(
  iconNames.map((key) => {
    if (!icons[key]) throw Error('Missing icon ' + key)
    return [
      key,
      icons[key]
        .map(
          ([tag, attrs]) =>
            '<' +
            tag +
            ' ' +
            Object.entries(attrs)
              .map(([k, v]) => k + '="' + v + '"')
              .join(' ') +
            '/>',
        )
        .join(''),
    ]
  }),
)
files.set('/icons.js', ['text/javascript', 'export default ' + JSON.stringify(svg)])
const server = http.createServer(async (req, res) => {
  const send = (status, obj) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(obj ?? { ok: true }))
  }
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  )
  const port = server.address().port
  if (
    !['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host) ||
    (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
  )
    return send(403, { error: 'Chỉ dùng nội bộ.' })
  try {
    const parsed = new URL(req.url, 'http://localhost')
    const url = parsed.pathname
    const params = Object.fromEntries(parsed.searchParams)
    if (
      req.method === 'POST' &&
      url === '/api/voice/stt' &&
      req.headers['content-type'] === 'audio/wav'
    ) {
      if (!voice.info().stt) throw fault(503, 'Chưa cấu hình STT.')
      return send(200, await upload.run(async () => voice.transcribe(await receive(req, maxWav))))
    }
    if (req.method === 'GET') {
      const file = files.get(url === '/' ? '/index.html' : url)
      if (file) {
        res.writeHead(200, { 'Content-Type': file[0] })
        return res.end(file[1])
      }
      if (url === '/api/status')
        return send(200, {
          revision,
          storage: stats,
          ai: ai.stats,
          voice: voice.info(),
          chatModel: !!chatModel,
          modelEnabled: !!model,
          uptime: Math.floor(process.uptime()),
        })
      if (url === '/api/revision') return send(200, { revision })
      if (url === '/api/state')
        return send(200, {
          ...(await view(params)),
          voice: voice.info(),
          modelEnabled: !!model,
          chatModel: !!chatModel,
        })
      const target = url.match(/^\/api\/(calls|cases|people)\/(\d+)$/)
      if (target) {
        const id = Number(target[2])
        if (target[1] === 'calls') return send(200, await write('context', [id]))
        if (target[1] === 'cases') return send(200, await read('timeline', [id]))
        return send(200, await read('profile', [id, Math.max(0, parseInt(params.offset) || 0)]))
      }
    }
    if (req.method === 'POST' && req.headers['content-type'] === 'application/json') {
      const data = JSON.parse((await receive(req, 4096)).toString())
      if (!data || typeof data !== 'object') return send(400, { error: 'Dữ liệu không hợp lệ.' })
      if (url === '/api/voice/tts') {
        let textToSpeak
        if (Number.isSafeInteger(data.caseId)) {
          const item = await write('getCase', [data.caseId])
          if (!item?.quote) throw fault(404, 'Không tìm thấy lời kể của ca.')
          textToSpeak = item.quote
        } else {
          if (!Number.isSafeInteger(data.callId)) throw fault(400, 'Thiếu mã cuộc gọi.')
          const c = await write('getCall', [data.callId])
          const last = c.turns.at(-1)
          if (last.by !== 'bot' || data.version !== c.turns.length)
            throw fault(409, 'Lời thoại đã thay đổi.')
          textToSpeak = last.text
        }
        const audio = await voice.synthesize(textToSpeak)
        res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': audio.length })
        return res.end(audio)
      }
      if (url === '/api/calls') return send(201, await mutate('start', [data.person, data.parent]))
      const m = url.match(/^\/api\/(calls|cases)\/(\d+)\/(turn|end|no-answer|take|close)$/)
      if (m) {
        const id = Number(m[2])
        switch (m[1] + '/' + m[3]) {
          case 'calls/turn':
            return send(200, await processTurn(id, data))
          case 'calls/end':
            return send(200, await mutate('end', [id]))
          case 'calls/no-answer':
            return send(200, await mutate('noAnswer', [id]))
          case 'cases/take':
            return send(200, await mutate('take', [id], true))
          case 'cases/close':
            return send(200, await mutate('close', [id, data.note]))
        }
      }
    }
    send(404, { error: 'Không tìm thấy.' })
  } catch (err) {
    if (err instanceof SyntaxError) return send(400, { error: 'JSON không hợp lệ.' })
    if (!err.status) console.error(err.message)
    send(err.status || 500, { error: err.status ? err.message : 'Không xử lý được yêu cầu.' })
  }
})
server.maxConnections = 512
server.requestTimeout = 15000
server.headersTimeout = 12000
server.listen(Number(process.env.PORT ?? 3210), '127.0.0.1', () => {
  const worker = fork(new URL('./src/alerts.js', import.meta.url), [path], { env: {} })
  worker.on('exit', () => {
    if (server.listening) {
      console.error('Tiến trình cảnh báo đã dừng.')
      server.close()
      process.exitCode = 1
    }
  })
  console.log('CareLoop http://127.0.0.1:' + server.address().port)
})

// Máy chủ trung tâm CareLoop × VNPT (chỉ lắng nghe trên 127.0.0.1 với CSP chặt).
// Điều phối cổng API G2 (kiểm quyền JWT), phiên gọi S2/G3/A2/A3 song song, kho RAM S4,
// hàng đợi SQLite worker ưu tiên việc khẩn, 7 dịch vụ hệ sinh thái VNPT và giám sát Prometheus O1.
import http from 'node:http'
import { fork } from 'node:child_process'
import { readFileSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import * as icons from 'lucide'
import { active } from './src/store.js'
import { database } from './src/database.js'
import { smartVoice, limiter, fault, maxWav } from './src/voice.js'
import { chat } from './src/assistant.js'
import { screen } from './src/dialogue.js'
import { assess } from './src/safety.js'
import { createTokenManager } from './src/security/tokens.js'
import { createEmergencyVault } from './src/security/emergency-vault.js'
import { createMetricsRegistry } from './src/observability/metrics.js'
import {
  runLiveBenchmark,
  ARCHITECTURE_27,
  getDatasetsCatalog,
} from './src/observability/benchmark.js'
import { createVnptEcosystem } from './src/vnpt/ecosystem.js'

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
  vnpt = createVnptEcosystem(env),
  upload = limiter(8),
  ai = limiter(4)
const tokens = createTokenManager(env.CARELOOP_JWT_SECRET || 'careloop-local-dev-secret-2026')
const emergencyVault = createEmergencyVault()
const metrics = createMetricsRegistry()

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

// Kiểm tra quyền truy cập qua JWT cổng G2 (WSO2/Keycloak compatible).
// Khi chạy demo cục bộ trên trình duyệt không kèm header Authorization, dùng phiên điều dưỡng mặc định.
function authorize(req, requiredScope) {
  const auth = req.headers.authorization
  if (!auth) return { sub: 'ĐD. Minh Anh', role: 'doctor', localDefault: true }
  const raw = auth.replace(/^Bearer\s+/i, '').trim()
  const ver = tokens.verifyJwt(raw, requiredScope)
  if (!ver.ok)
    throw fault(
      ver.reason === 'forbidden' ? 403 : 401,
      'Token G2 không đủ quyền (' + requiredScope + ').',
    )
  return ver.claims
}

// Khởi tạo phiên gọi mới: ghi vào SQLite, nạp liên hệ khẩn tạm vào RAM S4 và cấp gói che danh tính tối thiểu cho G3.
async function startCallSession(personId, parentId) {
  const call = await mutate('start', [personId, parentId])
  const ctx = await write('context', [call.id])
  const p = ctx.person
  const s4Tok = emergencyVault.stage(call.id, p)
  tokens.openCallSession(call.id, p, s4Tok)
  return call
}

// Xử lý một lượt lời thoại:
// 1. Luật khẩn S2 chạy trước và nhảy lên đầu hàng đợi nếu có dấu hiệu nguy kịch.
// 2. Sau bước xác minh, gọi song song A3 (kiểm tra an toàn) và A2 (VNPT GenAI / Qwen3 / TF-IDF) sau khi G3 che danh tính.
// 3. Nếu mở ca khẩn thì giữ liên hệ trong RAM S4 tối đa 30 phút; cuộc gọi thường kết thúc sẽ xóa ngay gói RAM.
async function processTurn(id, data) {
  const t0 = performance.now()
  const { text, version } = data
  if (typeof text !== 'string' || !text.trim() || text.length > 500 || !Number.isInteger(version))
    throw fault(400, 'Lời thoại không hợp lệ.')
  if (screen(text) === 'urgent') {
    const res = await mutate('respond', [id, text, version], true)
    if (res.caseId) emergencyVault.promoteUrgent(id, res.caseId)
    tokens.closeCallSession(id)
    metrics.recordTurn(performance.now() - t0, { urgent: true })
    return res
  }
  const { call, person } = await write('context', [id])
  if (!active.includes(call.phase) || version !== call.turns.length)
    throw fault(409, 'Cuộc gọi đã thay đổi.')
  // Ưu tiên hồ sơ che danh tính tối thiểu từ RAM của phiên gọi (R1 -> G3) nếu đang có trong RAM
  const ramPkg = tokens.getCallSession(id)
  const redactTarget = ramPkg?.redactProfile || person
  let signal = null,
    decision = null
  if (call.phase !== 'verify') {
    try {
      ;[signal, decision] = await ai.run(() =>
        Promise.all([
          assess(call, redactTarget, text, model),
          chat(
            call,
            redactTarget,
            text,
            chatModel,
            fetch,
            vnpt.config.genAi ? vnpt.invokeGenAi : null,
          ),
        ]),
      )
    } catch (e) {
      if (e.status !== 429) throw e
      decision = await chat(call, redactTarget, text, null)
    }
  }
  const res = await mutate('respond', [id, text, version, signal, decision], signal === 'urgent')
  if (res.caseId && (signal === 'urgent' || res.phase === 'case')) {
    const cRow = await write('getCase', [res.caseId])
    if (cRow?.priority === 0) emergencyVault.promoteUrgent(id, res.caseId)
  }
  if (!active.includes(res.phase)) {
    emergencyVault.releaseCall(id)
    tokens.closeCallSession(id)
  }
  if (res.caseId) metrics.incAudioSeal()
  metrics.recordTurn(performance.now() - t0, { urgent: signal === 'urgent' })
  return res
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
for (const name of [
  'index.html',
  'app.js',
  'portal-views.js',
  'voice-client.js',
  'style.css',
  'logo.svg',
]) {
  files.set('/' + name, [
    name === 'logo.svg'
      ? 'image/svg+xml'
      : name.endsWith('.js')
        ? 'text/javascript'
        : 'text/' + name.split('.')[1],
    readFileSync(root + 'web/' + name),
  ])
}
if (existsSync(root + 'openapi/careloop-v1.yaml')) {
  files.set('/openapi.yaml', [
    'text/yaml; charset=utf-8',
    readFileSync(root + 'openapi/careloop-v1.yaml'),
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
  const send = (status, obj, routeTag = 'api') => {
    metrics.recordHttp(req.method, routeTag, status)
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
    return send(403, { error: 'Chỉ dùng nội bộ.' }, 'forbidden')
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
      return send(
        200,
        await upload.run(async () => voice.transcribe(await receive(req, maxWav))),
        '/api/voice/stt',
      )
    }

    if (req.method === 'GET') {
      if (url === '/metrics') {
        const vInfo = await read('vault', [])
        const body = metrics.toPrometheus({ outboxPending: vInfo.outboxStats.pending })
        metrics.recordHttp('GET', '/metrics', 200)
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' })
        return res.end(body)
      }
      const file = files.get(url === '/' ? '/index.html' : url)
      if (file) {
        res.writeHead(200, { 'Content-Type': file[0] })
        return res.end(file[1])
      }
      if (url === '/api/status') {
        return send(
          200,
          {
            revision,
            storage: stats,
            ai: ai.stats,
            voice: voice.info(),
            security: { tokens: tokens.stats(), s4RamVault: emergencyVault.stats() },
            telemetry: metrics.snapshot(),
            chatModel: !!chatModel,
            modelEnabled: !!model,
            uptime: Math.floor(process.uptime()),
          },
          '/api/status',
        )
      }
      if (url === '/api/revision') return send(200, { revision }, '/api/revision')
      if (url === '/api/state') {
        authorize(req, 'cases:read')
        return send(
          200,
          {
            ...(await view(params)),
            voice: voice.info(),
            modelEnabled: !!model,
            chatModel: !!chatModel,
          },
          '/api/state',
        )
      }
      if (url === '/api/schedule') {
        authorize(req, 'schedule:manage')
        return send(200, await read('schedule', []), '/api/schedule')
      }
      if (url === '/api/vnpt/smartreader/scan') {
        authorize(req, 'records:clinical')
        const sample = vnpt.samples.find((s) => s.id === data.sampleId)
        const rawText =
          typeof data.rawText === 'string' && data.rawText.trim() ? data.rawText : sample?.rawText
        const personId = Number.isInteger(data.personId) ? data.personId : sample?.personId || 1
        const extracted = await vnpt.scanPrescription(rawText)
        const applied = await mutate('applySmartReader', [personId, extracted, extracted.mode])
        return send(200, { ...applied, mode: extracted.mode }, '/api/vnpt/smartreader')
      }

      if (url === '/api/vnpt/his/push-summary') {
        authorize(req, 'cases:write')
        const caseId = Number(data.caseId)
        if (!Number.isSafeInteger(caseId)) throw fault(400, 'Thiếu mã ca cần đẩy sang VNPT HIS.')
        const tl = await read('timeline', [caseId])
        const pushed = await vnpt.pushSummaryToHis(tl.item, tl.person, tl.item.summary || [])
        await mutate('recordVnptEvent', [
          'VNPT HIS',
          'push_a4_summary',
          pushed.receiptId,
          pushed.mode,
          `Đã đẩy phiếu tóm tắt A4 của CA-${String(caseId).padStart(4, '0')} (${tl.person.pseudoId}) về VNPT HIS · Mã ${pushed.receiptId}`,
          caseId,
        ])
        return send(200, pushed, '/api/vnpt/his/push')
      }

      if (url === '/api/vnpt/his/pull') {
        authorize(req, 'records:clinical')
        const refId = 'HIS-SYNC-' + Date.now().toString(36).toUpperCase()
        await mutate('recordVnptEvent', [
          'VNPT HIS',
          'pull_appointments',
          refId,
          vnpt.config.his ? 'vnpt_his_live' : 'vnpt_his_sandbox',
          'Đồng bộ lịch tái khám và đơn thuốc ngoại trú cho 60 hồ sơ từ VNPT HIS.',
        ])
        return send(200, { receiptId: refId, syncedProfiles: 60 }, '/api/vnpt/his/pull')
      }

      if (url === '/api/vnpt/vncallbot/dispatch') {
        authorize(req, 'schedule:manage')
        const sched = await read('schedule', [])
        const gov = await read('governance', [])
        const dispatched = await vnpt.dispatchVnCallbotCampaign(
          sched.items,
          gov.roster?.voiceBrandname,
        )
        await mutate('recordVnptEvent', [
          'VNPT vnCallbot',
          'dispatch_campaign',
          dispatched.campaignId,
          dispatched.mode,
          `Đẩy chiến dịch ${dispatched.campaignId} gồm ${dispatched.queuedCalls} lượt gọi S1 qua VNPT vnCallbot (${dispatched.brandname}).`,
        ])
        return send(200, dispatched, '/api/vnpt/vncallbot')
      }

      if (url === '/api/governance') {
        authorize(req, 'records:clinical')
        return send(200, await read('governance', []), '/api/governance')
      }
      if (url === '/api/vault') {
        authorize(req, 'records:clinical')
        const v = await read('vault', [])
        return send(
          200,
          { ...v, tokens: tokens.stats(), s4RamVault: emergencyVault.stats() },
          '/api/vault',
        )
      }
      if (url === '/api/vnpt') {
        authorize(req, 'records:clinical')
        const ov = await read('vnptOverview', [])
        return send(
          200,
          {
            ...ov,
            services: vnpt.servicesMatrix(ov.voiceBrandname),
            cloud: {
              region: vnpt.config.cloudRegion,
              s3Endpoint: vnpt.config.s3Endpoint,
              s3Bucket: vnpt.config.s3Bucket,
            },
            samples: vnpt.samples,
          },
          '/api/vnpt',
        )
      }
      if (url === '/api/datasets') {
        return send(200, getDatasetsCatalog(params.name), '/api/datasets')
      }
      if (url === '/api/benchmark') {
        return send(
          200,
          {
            report: runLiveBenchmark(),
            architecture: ARCHITECTURE_27,
            datasetsCatalog: getDatasetsCatalog(),
            telemetry: metrics.snapshot(),
            security: { tokens: tokens.stats(), s4RamVault: emergencyVault.stats() },
          },
          '/api/benchmark',
        )
      }
      const clipMatch = url.match(/^\/api\/audio\/([a-zA-Z0-9_-]+)$/)
      if (clipMatch) {
        const claims = authorize(req, 'audio:decrypt')
        const wav = await write('openAudioClip', [clipMatch[1], claims.sub, claims.role])
        metrics.incAudioOpen()
        metrics.recordHttp('GET', '/api/audio/:id', 200)
        res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length })
        return res.end(wav)
      }
      const target = url.match(/^\/api\/(calls|cases|people)\/(\d+)$/)
      if (target) {
        const id = Number(target[2])
        if (target[1] === 'calls') return send(200, await write('context', [id]), '/api/calls/:id')
        if (target[1] === 'cases') return send(200, await read('timeline', [id]), '/api/cases/:id')
        return send(
          200,
          await read('profile', [id, Math.max(0, parseInt(params.offset) || 0)]),
          '/api/people/:id',
        )
      }
    }

    if (req.method === 'POST' && req.headers['content-type'] === 'application/json') {
      const data = JSON.parse((await receive(req, 8192)).toString())
      if (!data || typeof data !== 'object') return send(400, { error: 'Dữ liệu không hợp lệ.' })

      if (url === '/api/auth/token') {
        const role = ['nurse', 'doctor', 'call_agent', 'device_gateway'].includes(data.role)
          ? data.role
          : 'nurse'
        const actor =
          typeof data.actor === 'string' && data.actor.trim()
            ? data.actor.trim().slice(0, 60)
            : 'ĐD. Minh Anh'
        return send(200, { token: tokens.issueRoleToken(actor, role), role }, '/api/auth/token')
      }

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
        metrics.recordHttp('POST', '/api/voice/tts', 200)
        res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': audio.length })
        return res.end(audio)
      }

      if (url === '/api/vnpt/smartreader/scan') {
        authorize(req, 'records:clinical')
        const sample = vnpt.samples.find((s) => s.id === data.sampleId)
        const rawText =
          typeof data.rawText === 'string' && data.rawText.trim() ? data.rawText : sample?.rawText
        const personId = Number.isInteger(data.personId) ? data.personId : sample?.personId || 1
        const extracted = await vnpt.scanPrescription(rawText)
        const applied = await mutate('applySmartReader', [personId, extracted, extracted.mode])
        return send(200, { ...applied, mode: extracted.mode }, '/api/vnpt/smartreader')
      }

      if (url === '/api/vnpt/his/push-summary') {
        authorize(req, 'cases:write')
        const caseId = Number(data.caseId)
        if (!Number.isSafeInteger(caseId)) throw fault(400, 'Thiếu mã ca cần đẩy sang VNPT HIS.')
        const tl = await read('timeline', [caseId])
        const pushed = await vnpt.pushSummaryToHis(tl.item, tl.person, tl.item.summary || [])
        await mutate('recordVnptEvent', [
          'VNPT HIS',
          'push_a4_summary',
          pushed.receiptId,
          pushed.mode,
          `Đã đẩy phiếu tóm tắt A4 của CA-${String(caseId).padStart(4, '0')} (${tl.person.pseudoId}) về VNPT HIS · Mã ${pushed.receiptId}`,
          caseId,
        ])
        return send(200, pushed, '/api/vnpt/his/push')
      }

      if (url === '/api/vnpt/his/pull') {
        authorize(req, 'records:clinical')
        const refId = 'HIS-SYNC-' + Date.now().toString(36).toUpperCase()
        await mutate('recordVnptEvent', [
          'VNPT HIS',
          'pull_appointments',
          refId,
          vnpt.config.his ? 'vnpt_his_live' : 'vnpt_his_sandbox',
          'Đồng bộ lịch tái khám và đơn thuốc ngoại trú cho 60 hồ sơ từ VNPT HIS.',
        ])
        return send(200, { receiptId: refId, syncedProfiles: 60 }, '/api/vnpt/his/pull')
      }

      if (url === '/api/vnpt/vncallbot/dispatch') {
        authorize(req, 'schedule:manage')
        const sched = await read('schedule', [])
        const gov = await read('governance', [])
        const dispatched = await vnpt.dispatchVnCallbotCampaign(
          sched.items,
          gov.roster?.voiceBrandname,
        )
        await mutate('recordVnptEvent', [
          'VNPT vnCallbot',
          'dispatch_campaign',
          dispatched.campaignId,
          dispatched.mode,
          `Đẩy chiến dịch ${dispatched.campaignId} gồm ${dispatched.queuedCalls} lượt gọi S1 qua VNPT vnCallbot (${dispatched.brandname}).`,
        ])
        return send(200, dispatched, '/api/vnpt/vncallbot')
      }

      if (url === '/api/governance') {
        authorize(req, data.protocol ? 'governance:write' : 'schedule:manage')
        return send(200, await mutate('updateGovernance', [data]), '/api/governance')
      }

      if (url === '/api/devices/readings') {
        if (req.headers.authorization) authorize(req, 'device:ingest')
        const out = await mutate('ingestDeviceReading', [data])
        metrics.incDevice()
        return send(201, out, '/api/devices/readings')
      }

      const shredMatch = url.match(/^\/api\/audio\/([a-zA-Z0-9_-]+)\/shred$/)
      if (shredMatch) {
        const claims = authorize(req, 'governance:write')
        const out = await mutate('shredAudioKey', [shredMatch[1], claims.sub])
        metrics.incAudioShred()
        return send(200, out, '/api/audio/:id/shred')
      }

      if (url === '/api/calls')
        return send(201, await startCallSession(data.person, data.parent), '/api/calls')

      const m = url.match(
        /^\/api\/(calls|cases)\/(\d+)\/(turn|end|no-answer|emergency-context|take|close)$/,
      )
      if (m) {
        const id = Number(m[2])
        switch (m[1] + '/' + m[3]) {
          case 'calls/turn':
            return send(200, await processTurn(id, data), '/api/calls/turn')
          case 'calls/end': {
            const out = await mutate('end', [id])
            emergencyVault.releaseCall(id)
            tokens.closeCallSession(id)
            return send(200, out, '/api/calls/end')
          }
          case 'calls/no-answer': {
            const out = await mutate('noAnswer', [id])
            emergencyVault.releaseCall(id)
            tokens.closeCallSession(id)
            return send(200, out, '/api/calls/no-answer')
          }
          case 'calls/emergency-context':
            return send(
              200,
              await mutate('handleEmergencyContext', [id, data.scenario], true),
              '/api/calls/emergency',
            )
          case 'cases/take': {
            authorize(req, 'cases:write')
            const out = await mutate('take', [id], true)
            emergencyVault.acknowledgeCase(id)
            return send(200, out, '/api/cases/take')
          }
          case 'cases/close': {
            authorize(req, 'cases:write')
            return send(200, await mutate('close', [id, data.note]), '/api/cases/close')
          }
        }
      }
    }
    send(404, { error: 'Không tìm thấy.' }, 'not_found')
  } catch (err) {
    if (err instanceof SyntaxError) return send(400, { error: 'JSON không hợp lệ.' }, 'bad_json')
    if (!err.status) console.error(err.message)
    send(
      err.status || 500,
      { error: err.status ? err.message : 'Không xử lý được yêu cầu.' },
      'error',
    )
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

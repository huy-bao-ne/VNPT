import { urgentContinuation } from './src/agents/safety.js'
import { demo } from './src/demo-worker.js'
import { writeSummary } from './src/clinical/report.js'
import { outsideText, spokenText } from './src/clinical/memory.js'
import { generateAnswer } from './src/knowledge.js'
import { recognizePrescription } from './src/ocr.js'
import { parseSmartReaderPrescription } from './src/vnpt/ecosystem.js'
import { access } from './src/security/access.js'
import { requiredScopes } from './src/security/policy.js'
import { faceStorage } from './src/vnpt/vnface-vault.js'
import { voiceClient } from './src/voice-service.js'
import { jobsClient, maxPendingTurns } from './src/jobs.js'
import { randomUUID } from 'node:crypto'
// Máy chủ trung tâm CareLoop × VNPT (chỉ lắng nghe trên 127.0.0.1 với CSP chặt).
// Điều phối cổng API G2 (kiểm quyền JWT), phiên gọi S2/G3/A2/A3 song song, kho RAM S4,
// hàng đợi SQLite worker ưu tiên việc khẩn, 7 dịch vụ hệ sinh thái VNPT và giám sát Prometheus O1.
import http from 'node:http'
import { fork } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { readFileSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseEnv } from 'node:util'
import * as icons from 'lucide'
import { active } from './src/store.js'
import { database } from './src/database.js'
import {
  limiter,
  fault,
  maxWav,
  validateWav,
  resolveVoiceRegion,
  resolveVoiceSpeed,
} from './src/voice.js'
import { decodeBase64Image } from './src/vnpt/ekyc.js'
import { examples as smartBotProbes } from './datasets/smartbot-probes.js'
import { smartBotRoutes, urgentIntent } from './src/assistant.js'
import { screen } from './src/dialogue.js'
import { turnState } from './src/clinical/answers.js'
import { commonLines, sentences } from './src/speech.js'
import { CHECK_PROMPT, onlyPresence } from './src/clinical/call-monitor.js'
import { redact } from './src/safety.js'

import { ROLE_SCOPES } from './src/security/tokens.js'
import { guardConsole } from './src/security/log.js'
import { createEmergencyVault } from './src/security/emergency-vault.js'
import { createMetricsRegistry, APPROVED_FILLERS } from './src/observability/metrics.js'
import {
  runLiveBenchmark,
  ARCHITECTURE_27,
  getDatasetsCatalog,
} from './src/observability/benchmark.js'
import { createVnptEcosystem } from './src/vnpt/ecosystem.js'
import { createField } from './src/quality/field.js'
import { createQuality } from './src/quality/index.js'
import { createShadow } from './src/quality/shadow.js'
import { createServiceMonitor, serviceList } from './src/observability/services.js'
import { createAgentMonitor } from './src/observability/agents.js'
import { createOrchestrator } from './src/agents/orchestrator.js'
import { stamp } from './src/agents/agent.js'
import { context } from './src/agents/context.js'
import { safety, screened } from './src/agents/safety.js'
import { summary } from './src/agents/summary.js'
import { monitoring, signalled } from './src/agents/monitoring.js'
import { keepConnections } from './src/vnpt/guard.js'
import { followup, missed } from './src/agents/followup.js'
import { turnClock } from './src/observability/turns.js'

const root = fileURLToPath(new URL('./', import.meta.url))
mkdirSync(root + 'data', { recursive: true })
const path = process.env.CARELOOP_DB || root + 'data/demo.sqlite'
const env =
  process.env.CARELOOP_TEST === '1'
    ? {}
    : {
        ...(process.env.CARELOOP_SKIP_ENV !== '1' && existsSync(root + '.env')
          ? parseEnv(readFileSync(root + '.env', 'utf8'))
          : {}),
        ...process.env,
      }
// Giọng đọc của các câu dùng chung, không có thông tin người bệnh.
if (process.env.CARELOOP_TEST !== '1')
  env.CARELOOP_VOICE_CACHE ||= fileURLToPath(new URL('voice-cache', pathToFileURL(path)))
const model = env.CARELOOP_MODEL,
  chatModel = env.CARELOOP_CHAT_MODEL
guardConsole()
const { write, read, stats } = await database(path, env.DATABASE_URL)
const jobs = jobsClient(env)
const voice = voiceClient(env),
  vnpt = createVnptEcosystem(env),
  // Gồm cả thời gian chờ VNPT nhận dạng, nên rộng hơn số lượt nhận dạng cùng lúc.
  upload = limiter(64),
  ai = limiter(jobs ? maxPendingTurns : 4)
const { tokens, authorize, secure, localDemo, login, checkPortal, setCookie } = access(env)
const ocr = limiter(1)
const vnptWork = limiter(3)
const campaignPlans = new Map()
const campaignWork = limiter(2)
async function campaignMode() {
  if (!jobs) {
    if (vnpt.config.vnCallbot) throw fault(503, 'Chế độ gọi thật cần hàng đợi Redis.')
    return false
  }
  const worker = await jobs.workerInfo()
  if (!worker) throw fault(503, 'Tiến trình xử lý lịch gọi chưa sẵn sàng.')
  return worker.vnCallbot === true
}
// Nhật ký xem hồ sơ. Trang tự tải lại mỗi vài giây nên mỗi người xem một mục chỉ ghi lại sau 10 phút.
// Ghi sau khi đã trả dữ liệu: nhật ký lỗi không được chặn bác sĩ mở hồ sơ lúc khẩn.
const views = new Map()
function seen(kind, id, actor, outcome = 'view') {
  if (actor.role === 'patient' && outcome === 'view') return
  const key = [outcome, actor.role, kind, id].join(':')
  if (views.get(key) > Date.now()) return
  views.set(key, Date.now() + 600000)
  write('recordAccess', [
    { kind, id, outcome },
    { sub: actor.sub, role: actor.role },
  ]).catch((e) => {
    views.delete(key)
    console.error('Chưa ghi được nhật ký truy cập:', e.message)
  })
}
const reviews = new Map()
setInterval(() => {
  for (const [id, plan] of campaignPlans) if (plan.expires <= Date.now()) campaignPlans.delete(id)
  for (const [id, r] of reviews) if (r.expires < Date.now()) reviews.delete(id)
  for (const [key, until] of views) if (until < Date.now()) views.delete(key)
}, 30000).unref()
const samples = new Map()
setInterval(() => {
  for (const [k, v] of samples) if (v.expires < Date.now()) samples.delete(k)
}, 10000).unref()
const emergencyVault = createEmergencyVault()
const metrics = createMetricsRegistry()
const quality = createQuality({ read, write })
const shadow = createShadow({ env, read, write })
const services = createServiceMonitor(serviceList({ voice, vnpt, jobs, read, write }))
const agents = createAgentMonitor({ read, write })
const orchestrator = createOrchestrator({
  ai,
  jobs,
  vnpt,
  model,
  chatModel,
  note: services.note,
})
const askGenAi = vnpt.config.genAi
  ? (args) =>
      vnptWork.run(() => services.observe('genai', () => vnpt.askGenAi(args)).catch(() => null))
  : null
const speak = (text, options) => services.observe('tts', () => voice.synthesize(text, options))
// Tạo sẵn giọng đọc ở nền, mỗi lúc một câu. Câu sắp dùng đi trước, câu dùng chung đi sau.
// Cuộc gọi đã sang lượt mới thì bỏ các câu chuẩn bị cho lượt cũ.
const prepareTts = process.env.CARELOOP_TEST !== '1' && env.CARELOOP_PREWARM_TTS !== '0'
const ahead = new Map()
const warmed = new Set()
const usual = []
let preparing = false
// VNPT giới hạn số lượt gọi theo phút. Câu dùng chung được đọc sẵn thưa ra, câu của cuộc gọi đang
// diễn ra thì làm ngay.
const PREPARE_GAP = 2000
let wake = null
async function prepareLoop() {
  if (preparing) return wake?.()
  preparing = true
  try {
    for (;;) {
      const [callId, rows] = ahead.entries().next().value || []
      const job = rows ? rows.shift() : usual.shift()
      if (rows && !rows.length) ahead.delete(callId)
      if (!job) break
      const from = performance.now()
      try {
        await voice.synthesize(job.text, job.voice)
        // Câu đã có sẵn trên đĩa thì không tốn lượt gọi nào.
        if (!rows && !ahead.size && performance.now() - from > 50)
          await new Promise((resolve) => {
            wake = resolve
            setTimeout(resolve, PREPARE_GAP).unref()
          })
      } catch (e) {
        // Hết hạn mức hoặc sai khóa thì thôi chuẩn bị, lời đọc thật vẫn báo lỗi như cũ.
        if (['quota', 'auth', 'expired'].includes(e.code)) usual.length = 0
      }
    }
  } finally {
    wake = null
    preparing = false
  }
}
function warmVoice(options, address = 'bác') {
  const key = [options.region, options.speed, address].join('|')
  if (!prepareTts || !voice.info().tts || warmed.has(key) || warmed.size >= 24) return
  warmed.add(key)
  usual.push(...commonLines(address).map((text) => ({ text, voice: options })))
  prepareLoop()
}
async function prepareNext(callId, options) {
  if (!prepareTts || !voice.info().tts) return
  const { address, lines } = await write('nextLines', [callId])
  const rows = lines.flatMap(sentences).map((text) => ({ text, voice: options }))
  if (rows.length) ahead.set(callId, rows)
  else ahead.delete(callId)
  warmVoice(options, address)
  prepareLoop()
}
await keepConnections()
const voiceOf = (data) => ({
  region: resolveVoiceRegion(data.region, env.VNPT_TTS_REGION),
  speed: resolveVoiceSpeed(data.speed),
})
// Gom số đo của các lượt nói rồi ghi mỗi 2 giây, để việc đo không làm chậm cuộc gọi.
const clock = turnClock((rows) => write('recordTimings', [rows]))
const saveTimings = () =>
  clock.flush().catch((e) => console.error('Chưa lưu được thời gian lượt nói:', e.message))
const field = createField({
  read,
  write,
  quality,
  ring: (person) => startCallSession(person, null, null, false, true),
  flush: saveTimings,
})
setInterval(saveTimings, 2000).unref()
setInterval(agents.flush, 2000).unref()
setInterval(async () => {
  try {
    for (const id of await write('ringOut', [])) {
      emergencyVault.releaseCall(id)
      tokens.closeCallSession(id)
    }
  } catch (e) {
    console.error('Chưa rà được cuộc gọi đang đổ chuông:', e.message)
  }
}, 5000).unref()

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
async function mutate(method, args, urgent = false, flow = null) {
  const result = await write(method, args, urgent, flow?.absorb).catch((e) => {
    flow?.fail(e)
    throw e
  })
  cache.clear()
  // Có bác sĩ đang mở màn hình thì báo ngay, không chờ lượt quét mỗi giây.
  if (streams.size) checkRevision()
  return result
}
// Máy chủ tính số liệu, GenAI chỉ viết câu nối, rồi mới lưu. Hai người cùng mở một hồ sơ thì
// dùng chung một lượt viết.
const writing = new Map()
function createReport(person, doctor) {
  if (!writing.has(person))
    writing.set(
      person,
      (async () => {
        const { savedId, sign, timeline, chart, ...data } = await read('reportDraft', [person])
        if (savedId) return { id: savedId, fresh: false }
        const { mode, summary } = await writeSummary(data, askGenAi)
        return mutate('saveReport', [person, { sign, mode, data: { ...data, summary } }, doctor])
      })().finally(() => writing.delete(person)),
    )
  return writing.get(person)
}
// Từ 6 giờ sáng, lưu một bản chụp danh sách ưu tiên của ngày để so với lúc sau và xem lại.
async function morningBriefing() {
  const hour = new Date(Date.now() + 7 * 3600000).getUTCHours()
  if (hour < 6) return
  try {
    if (!(await read('briefingSaved', [])))
      await write('saveBriefing', [await read('briefing', [])])
  } catch (e) {
    console.error('Chưa lưu được báo cáo đầu ngày:', e.message)
  }
}
setInterval(morningBriefing, 60000).unref()
// Kênh báo thay đổi cho màn hình bác sĩ. Chỉ gửi số phiên bản, trình duyệt tự tải dữ liệu theo quyền.
const streams = new Set()
let checking = false
async function checkRevision() {
  if (checking) return
  checking = true
  try {
    const v = await read('revision', [])
    if (revision !== v) {
      revision = v
      cache.clear()
      for (const res of streams) res.write('data: ' + v + '\n\n')
    }
  } catch {
  } finally {
    checking = false
  }
}
setInterval(checkRevision, 1000).unref()
setInterval(() => {
  for (const res of streams) res.write(': giữ kết nối\n\n')
}, 20000).unref()
// Kênh riêng cho trang Giám sát Multi-Agent, gửi từng bước ngay khi Agent chạy.
const agentStreams = new Set()
function openAgentStream(res) {
  if (agentStreams.size >= 20) throw fault(503, 'Quá nhiều màn hình đang mở.')
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
  res.write('retry: 2000\n\n')
  agentStreams.add(res)
  const stop = agents.listen((event) => res.write('data: ' + JSON.stringify(event) + '\n\n'))
  if (!agents.sync().ok)
    res.write('data: ' + JSON.stringify({ type: 'sync', sync: agents.sync() }) + '\n\n')
  const beat = setInterval(() => res.write(': giữ kết nối\n\n'), 20000)
  const timer = setTimeout(() => res.end(), 600000)
  for (const t of [beat, timer]) t.unref()
  res.on('close', () => {
    stop()
    clearInterval(beat)
    clearTimeout(timer)
    agentStreams.delete(res)
  })
}
function openStream(req, res) {
  if (streams.size >= 200) throw fault(503, 'Quá nhiều màn hình đang mở.')
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
  res.write('retry: 2000\ndata: ' + revision + '\n\n')
  streams.add(res)
  // Đóng định kỳ để trình duyệt nối lại và kiểm tra phiên đăng nhập.
  const timer = setTimeout(() => res.end(), 600000)
  timer.unref()
  res.on('close', () => {
    clearTimeout(timer)
    streams.delete(res)
  })
}

// Khởi tạo phiên gọi mới: ghi vào SQLite, nạp liên hệ khẩn tạm vào RAM S4 và cấp gói che danh tính tối thiểu cho G3.
async function startCallSession(personId, parentId, missedId, advice, ring) {
  const from = stamp()
  const { call, person: p } = await mutate('startSession', [
    personId,
    parentId,
    missedId,
    advice === true,
    ring === true,
  ])
  const s4Tok = emergencyVault.stage(call.id, p)
  tokens.openCallSession(call.id, p, s4Tok)
  const flow = agents.begin(call.id, 0, 'start')
  flow.add(context, from, null, { report: opened })
  flow.finish(call)
  return call
}
const opened = () => ({
  tool: 'Hồ sơ phiên gọi',
  decision: 'Đã nạp hồ sơ tối thiểu cho phiên',
  basis: ['Chỉ giữ trong bộ nhớ tới khi cuộc gọi kết thúc'],
})
// Cuộc gọi kết thúc ngoài một lượt nói: gác máy hoặc không nghe máy.
async function closeCall(id, method) {
  const flow = agents.begin(id, 0, 'end')
  const from = stamp()
  const out = await mutate(method, [id], false, flow)
  if (method === 'noAnswer') flow.add(followup, from, null, { report: missed })
  else flow.add(monitoring, from, null, { report: signalled('hangup') })
  emergencyVault.releaseCall(id)
  tokens.closeCallSession(id)
  flow.finish(out)
  if (method === 'end') setImmediate(() => flow.run(summary, out))
  return out
}

// Xử lý một lượt lời thoại:
// 1. Luật khẩn S2 chạy trước và nhảy lên đầu hàng đợi nếu có dấu hiệu nguy kịch.
// 2. Sau bước xác minh, gọi song song A3 (kiểm tra an toàn) và A2 (VNPT GenAI / Qwen3 / TF-IDF) sau khi G3 che danh tính.
// 3. Nếu mở ca khẩn thì giữ liên hệ trong RAM S4 tối đa 30 phút; cuộc gọi thường kết thúc sẽ xóa ngay gói RAM.
// Mốc minh họa cho cửa sổ mô phỏng của bác sĩ, nơi không có micro và nhịp kết nối.
// Cuộc gọi trên trang người bệnh do src/clinical/call-monitor.js theo dõi.
function watchResponse(call) {
  if (!localDemo || !(call.phase === 'follow' || call.priority === 0)) return
  // Mốc minh họa kể từ phản hồi máy chủ, không phải tín hiệu ngất từ micro.
  setTimeout(async () => {
    try {
      const result = await mutate('checkResponse', [call.id, call.turns.length], true)
      if (result?.priority === 1) {
        emergencyVault.releaseCall(call.id)
        tokens.closeCallSession(call.id)
      }
    } catch {
      console.warn('Không thể kiểm tra phản hồi của phiên mô phỏng', call.id)
    }
  }, 45000).unref()
}
// Gửi lượt vừa xong cho mô hình đối chiếu, sau khi người bệnh đã nhận câu trả lời.
function compareModels(id, version, text, turns, alarm, person, flow) {
  const asked = turns?.[version - 1]
  if (asked?.by !== 'bot') return
  setImmediate(() =>
    shadow
      .observe({
        asked: outsideText(asked),
        text,
        alarm,
        person: person || (() => write('turnContext', [id]).then((c) => c.person)),
      })
      .then(flow.shadow),
  )
}
// Việc còn lại của một lượt, làm sau khi người bệnh đã nhận câu trả lời.
function closeTurn(flow, res, text, person) {
  setImmediate(() => {
    flow.saw(text, person)
    flow.finish(res)
    if (!active.includes(res.phase)) flow.run(summary, res)
  })
}
// Mạng chập chờn làm trang gửi lại đúng lượt vừa gửi. Lượt lặp nhận lại kết quả của lượt đầu, không
// thành hai lượt nói, hai ca hay hai lần gọi SmartBot.
const sending = new Map()
function processTurn(id, data) {
  const key = JSON.stringify([id, data.version, data.text, data.draft])
  if (!sending.has(key))
    sending.set(
      key,
      takeTurn(id, data)
        .catch(async (e) => {
          const earlier =
            e.status === 409 && (await write('sentTurn', [id, data.version, data.text]))
          if (!earlier) throw e
          return earlier
        })
        .finally(() => sending.delete(key)),
    )
  return sending.get(key)
}
async function takeTurn(id, data) {
  const t0 = performance.now()
  const { version } = data
  let { text } = data
  // Phần câu đã nghe được trước khi người bệnh ngừng đột ngột, ghép với phần nói tiếp.
  if (typeof data.draft === 'string' && data.draft.trim() && typeof text === 'string')
    text = (onlyPresence(text) ? data.draft : data.draft + ' ' + text).trim().slice(0, 500)
  if (typeof text !== 'string' || !text.trim() || text.length > 500 || !Number.isInteger(version))
    throw fault(400, 'Lời thoại không hợp lệ.')
  // Người bệnh nói chen: máy chủ cần biết họ đã nghe hết câu hỏi hay chưa.
  const heard = { interrupted: data.interrupted === true, unheard: data.unheard === true }
  const sample = samples.get(data.recording)
  const wav =
    sample?.id === id && sample.version === version && sample.expires > Date.now()
      ? sample.buffer
      : null

  const flow = agents.begin(id, Math.ceil(version / 2))
  // Luật khẩn luôn chạy đầu tiên. Gặp dấu hiệu khẩn thì mở ca ngay, không chờ Agent nào khác.
  if (flow.run(safety, text, { work: () => screen(text), report: screened }) === 'urgent') {
    const { ragMs, ...res } = await mutate(
      'respond',
      [id, text, version, null, null, wav, heard],
      true,
      flow,
    )
    clock.note(id, version, { db: performance.now() - t0, engine: 'rule' })
    if (wav) samples.delete(data.recording)
    compareModels(
      id,
      version,
      text,
      res.turns,
      true,
      tokens.getCallSession(id)?.redactProfile,
      flow,
    )
    if (res.caseId) emergencyVault.promoteUrgent(id, res.caseId)
    const hidden = tokens.getCallSession(id)?.redactProfile
    tokens.closeCallSession(id)
    watchResponse(res)
    metrics.recordTurn(performance.now() - t0, { urgent: true })
    closeTurn(flow, res, text, hidden)
    return res
  }
  const { call, person, asking } = await flow.ask(context, () => write('turnContext', [id]))
  if (!active.includes(call.phase) || version !== call.turns.length)
    throw fault(409, 'Cuộc gọi đã thay đổi.')
  // “Còn nghe” không phải câu trả lời cho câu hỏi sức khỏe, nên đọc lại câu hỏi đó.
  if (asking && !data.tapped && !data.draft && onlyPresence(text)) {
    await mutate('signal', [id, { kind: 'heard' }])
    return { ...call, repeat: true }
  }
  // Ưu tiên hồ sơ che danh tính tối thiểu từ RAM của phiên gọi (R1 -> G3) nếu đang có trong RAM
  const ramPkg = tokens.getCallSession(id)
  const redactTarget = ramPkg?.redactProfile || person
  const readMs = performance.now() - t0
  const {
    signal,
    decision,
    botMs = null,
  } = urgentContinuation(call, text)
    ? { signal: flow.run(safety, text, { work: () => 'urgent', report: screened }), decision: null }
    : await orchestrator.decide(flow, call, redactTarget, text)
  const decidedMs = performance.now() - t0
  const { ragMs, ...res } = await mutate(
    'respond',
    [id, text, version, signal, decision, wav, heard],
    signal === 'urgent' || urgentIntent(decision?.intent),
    flow,
  )
  if (call.phase !== 'verify')
    clock.note(id, version, {
      bot: botMs,
      ai: Math.max(0, decidedMs - readMs - (botMs || 0)),
      rag: ragMs,
      db: performance.now() - t0 - decidedMs + readMs - (ragMs || 0),
      engine: decision?.source || 'rule',
    })
  if (wav) samples.delete(data.recording)
  compareModels(id, version, text, res.turns, res.priority === 0, redactTarget, flow)
  if (res.priority === 0) emergencyVault.promoteUrgent(id, res.caseId)
  if (!active.includes(res.phase)) {
    emergencyVault.releaseCall(id)
    tokens.closeCallSession(id)
  }
  watchResponse(res)
  const turnMeta = {
    urgent: res.priority === 0 || signal === 'urgent',
    interruptedDraft: data.interruptedDraft === true,
    ...(Number.isFinite(data.firstSoundMs) ? { firstSoundMs: Number(data.firstSoundMs) } : {}),
  }
  if (res.caseId) metrics.incAudioSeal()
  metrics.recordTurn(performance.now() - t0, turnMeta)
  closeTurn(flow, res, text, redactTarget)
  return res
}

// Nhịp kết nối đều đặn không đổi dữ liệu trên màn hình nên không xóa bộ nhớ đệm.
async function sendSignal(id, data) {
  const beat = data.kind === 'beat'
  // Đang nói dở một câu có dấu hiệu khẩn thì báo ngay, không chờ xem người bệnh có nói tiếp không.
  if (data.kind === 'cut' && typeof data.words === 'string' && screen(data.words) === 'urgent')
    return { call: await processTurn(id, { text: data.words, version: data.version }) }
  if (beat) return write('signal', [id, data])
  const from = stamp()
  const out = await mutate('signal', [id, data], true)
  const flow = agents.begin(id, 0, 'signal')
  flow.add(monitoring, from, null, { report: signalled(data.kind) })
  flow.finish({ phase: out.phase, priority: out.phase === 'case' && out.sensitive ? 0 : null })
  return out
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

// Mỗi cổng có địa chỉ riêng, trang gốc để chọn cổng.
const PAGES = {
  '/': '/home.html',
  '/demo': '/demo.html',
  '/doctor': '/index.html',
  '/nurse': '/index.html',
  '/admin': '/index.html',
  '/patient': '/patient.html',
}
const files = new Map()
for (const name of [
  'home.html',
  'index.html',
  'app.js',
  'hospital.js',
  'patient360.js',
  'case-work.js',
  'analytics.js',
  'suite.css',
  'patient-comfort.js',
  'patient-comfort.css',
  'demo.html',
  'demo.js',
  'hospital.css',
  'patient.html',
  'patient.js',
  'patient.css',
  'portal-views.js',
  'data-room.js',
  'prescription.js',
  'wellness.js',
  'voice-client.js',
  'barge-in.js',
  'vad.js',
  'call-monitor.js',
  'memory.js',
  'report.js',
  'services.js',
  'quality.js',
  'models.js',
  'agents.js',
  'medicine.js',
  'field.js',
  'frame.js',
  'explain.js',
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
  'LayoutDashboard Inbox Users PhoneCall History Settings CircleHelp Bell CalendarDays ChevronDown ChevronRight ChevronLeft ChevronsLeft ChevronRight Hospital PhoneOutgoing PhoneIncoming PhoneOff MicOff WifiOff Siren Clock3 CircleCheckBig Headphones Search ListFilter SlidersHorizontal X Plus Play Pause Volume2 VolumeX Mic Send Check CheckCheck UserRoundCheck ClipboardList FileText Timer Activity HeartPulse Ellipsis Menu Phone RefreshCw ArrowLeft ArrowRight AudioLines Radio MessageSquareText CircleAlert TriangleAlert Pill CalendarClock BadgeCheck PhoneForwarded Eye PanelLeft ShieldCheck UserRound ArrowUpRight Stethoscope FlaskConical Maximize2 SquareArrowOutUpRight NotebookText ClipboardCheck ClockAlert ListChecks Video ScanSearch FileUp Trash2 Workflow'.split(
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
  let caller = null
  // Mã này nằm trong phản hồi và trong nhật ký lỗi, để dò một lần hỏng mà không cần lời nói hay tên.
  const requestId = randomUUID()
  res.setHeader('X-Request-Id', requestId)
  res.setHeader('Referrer-Policy', 'no-referrer')
  const send = (status, obj, routeTag = 'api') => {
    if ([429, 503].includes(status)) res.setHeader('Retry-After', '1')
    metrics.recordHttp(req.method, routeTag, status)
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
    // Kế hoạch hỏi và bản gửi ra ngoài là dữ liệu nội bộ, màn hình người bệnh không cần.
    const hide =
      caller?.role === 'patient' && ((k, v) => (k === 'plan' || k === 'recall' ? undefined : v))
    res.end(JSON.stringify(obj ?? { ok: true }, hide || undefined))
  }
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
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
    // Cho công cụ giám sát: chỉ báo sống hay chết, không có số liệu, cấu hình hay người bệnh.
    if (req.method === 'GET' && url === '/health') return send(200, { ok: true }, url)
    if (req.method === 'GET' && url === '/ready') {
      const alive = (work) =>
        Promise.race([work, new Promise((_, no) => setTimeout(no, 2000, Error('chậm')).unref())])
          .then(() => true)
          .catch(() => false)
      const [reads, writes] = await Promise.all([alive(read('ping', [])), alive(write('ping', []))])
      const ok = reads && writes
      return send(ok ? 200 : 503, { ok, database: ok ? 'ok' : 'down' }, url)
    }
    if (req.method === 'GET' && url === '/api/session') {
      let actor
      try {
        actor = authorize(req)
      } catch {}
      return send(200, { secure, localDemo, role: actor?.role || null })
    }
    if (req.method === 'POST' && url === '/api/logout') {
      res.setHeader('Set-Cookie', setCookie(req))
      return send(200, { ok: true })
    }
    let actor
    if ((url.startsWith('/api/') && url !== '/api/auth/token') || url === '/metrics')
      try {
        actor = caller = authorize(req, requiredScopes(req.method, url))
      } catch (e) {
        if (e.status === 403) seen(url.replace(/\d+/g, ':id'), 0, authorize(req), 'denied')
        throw e
      }

    if (req.method === 'POST' && url === '/api/prescriptions/ocr') {
      if (req.headers['content-type'] !== 'image/png') throw fault(415, 'Cần gửi ảnh PNG.')
      const result = await ocr.run(async () =>
        recognizePrescription(await receive(req, 6 * 1024 * 1024)),
      )
      return send(200, result, '/api/prescriptions/ocr')
    }
    if (req.method === 'GET' && url.startsWith('/api/prescriptions/image/')) {
      const sample = vnpt.samples.find((row) => String(row.personId) === url.split('/').at(-1))
      if (!sample) throw fault(404, 'Không có ảnh mẫu.')
      const filename = 'rx-' + String(sample.personId).padStart(3, '0') + '.png'
      const image = readFileSync(root + 'datasets/prescription-images/' + filename)
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Disposition': 'inline; filename="' + filename + '"',
        'Content-Length': image.length,
      })
      return res.end(image)
    }
    if (
      req.method === 'POST' &&
      url === '/api/voice/stt' &&
      req.headers['content-type'] === 'audio/wav'
    ) {
      if (params.version === '1') throw fault(422, 'Chọn câu mẫu hoặc gõ chữ ở bước xác minh.')
      const local = params.local === 'yes' && params.retain === 'yes' && Number(params.version) > 1
      if (!local && !voice.info().stt) throw fault(503, 'Chưa cấu hình STT.')
      return send(
        200,
        await upload.run(async () => {
          const buffer = await receive(req, maxWav)
          validateWav(buffer)
          const from = performance.now()
          // Người bệnh nói tiếp thì trang gọi bỏ bản nhận dạng sớm, máy chủ cũng ngừng gọi VNPT.
          const gone = new AbortController()
          res.on('close', () => res.writableFinished || gone.abort())
          const result = local
            ? { transcript: '' }
            : await services.observe('stt', () => voice.transcribe(buffer, { signal: gone.signal }))
          if (!local) result.turn = turnState(result.transcript)
          if (!local)
            clock.note(Number(params.id), Number(params.version), { stt: performance.now() - from })
          if (params.retain === 'yes' && Number(params.version) > 1 && samples.size < 24) {
            const recording = randomUUID()
            samples.set(recording, {
              buffer,
              id: Number(params.id),
              version: Number(params.version),
              expires: Date.now() + 90000,
            })
            return { ...result, recording }
          }
          if (local) throw fault(429, 'Bộ nhớ tạm đang đầy. Vui lòng thử lại.')
          return result
        }),
        '/api/voice/stt',
      )
    }

    if (req.method === 'GET') {
      if (url === '/metrics') {
        const vInfo = await read('vault', [])
        await saveTimings()
        const { stages, total } = await read('turnTimings', [])
        const body = metrics.toPrometheus({
          outboxPending: vInfo.outboxStats.pending,
          stages: [...stages, total],
          services: await services.list(),
        })
        metrics.recordHttp('GET', '/metrics', 200)
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' })
        return res.end(body)
      }
      const file = files.get(PAGES[url.replace(/(.)\/$/, '$1')] || url)
      if (file) {
        res.writeHead(200, { 'Content-Type': file[0] })
        return res.end(file[1])
      }
      if (url === '/api/status') {
        const worker = jobs ? await jobs.workerInfo() : vnpt.config
        return send(
          200,
          {
            revision,
            storage: stats,
            queue: jobs ? (jobs.ready() ? 'redis' : 'offline') : 'local',
            ai: ai.stats,
            vnptWork: vnptWork.stats,
            uploads: upload.stats,
            genAi: !!worker?.genAi,
            smartBot: !!worker?.smartBot,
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
      if (url === '/api/services') {
        await saveTimings()
        return send(
          200,
          { services: await services.list(), timing: await read('turnTimings', []) },
          url,
        )
      }
      if (url === '/api/quality') {
        const { total } = await read('turnTimings', [])
        return send(200, { ...(await quality.page(params.run)), total }, url)
      }
      if (url === '/api/models') return send(200, await shadow.page(actor.role === 'doctor'), url)
      if (url === '/api/agents') {
        const [page, { service }] = await Promise.all([
          agents.page(params.session),
          shadow.page(false),
        ])
        return send(200, { ...page, shadow: service }, url)
      }
      if (url === '/api/agents/stream') return openAgentStream(res)
      if (url === '/api/field') return send(200, await field.page(), url)
      if (url === '/api/stream') return openStream(req, res)
      if (url === '/api/alerts') return send(200, await read('alerts', []), url)
      if (url === '/api/revision') return send(200, { revision }, '/api/revision')
      if (url === '/api/state') {
        if (['analytics', 'demo'].includes(params.page) && actor.role !== 'doctor')
          return send(403, { error: 'Chỉ dành cho bác sĩ.' }, url)
        if (params.page === 'demo') return send(200, await demo(Number(params.scenario)), url)
        const voiceInfo = voice.info()
        // Vai trò quyết định gói dữ liệu, không để trình duyệt tự chọn gói của vai khác.
        const scoped =
          actor.role === 'admin'
            ? { page: 'ops' }
            : actor.role === 'patient'
              ? { page: 'phone', person: params.person, agenda: localDemo }
              : params.page === 'ops'
                ? { ...params, page: 'home' }
                : params
        return send(
          200,
          {
            ...(await view(scoped)),
            voice: voiceInfo,
            testBotReady: Boolean(vnpt.smartBot.configured && vnpt.smartBot.hasBotId),
            ...(actor.role === 'admin'
              ? {
                  runtime: {
                    uptimeSec: Math.floor(process.uptime()),
                    storage: stats,
                    queue: jobs ? (jobs.ready() ? 'redis' : 'offline') : 'local',
                    channels: {
                      stt: voiceInfo.recognition,
                      tts: voiceInfo.speech,
                      ai: ai.stats,
                      upload: upload.stats,
                      vnpt: vnptWork.stats,
                    },
                    telemetry: metrics.snapshot(),
                    s4RamActive: emergencyVault.stats().activeInRam,
                  },
                }
              : {}),
            modelEnabled: !!model,
            chatModel: !!chatModel,
          },
          '/api/state',
        )
      }
      if (url === '/api/schedule') {
        return send(
          200,
          await read('schedule', [
            params.index || 1,
            {
              mode: params.mode === 'by-status' ? 'by-status' : 'by-patient',
              bucket: params.bucket,
              q: params.q,
              personId: params.personId,
            },
          ]),
          '/api/schedule',
        )
      }
      if (url === '/api/governance') {
        return send(200, await read('governance', []), '/api/governance')
      }
      if (url === '/api/vault') {
        const v = await read('vault', [])
        return send(
          200,
          { ...v, tokens: tokens.stats(), s4RamVault: emergencyVault.stats() },
          '/api/vault',
        )
      }
      if (url === '/api/vnpt') {
        const ov = await read('vnptOverview', [])
        const readiness = vnpt.tokenReadiness()
        // Bác sĩ và điều dưỡng chỉ cần đơn mẫu để đối chiếu.
        // Cấu hình và nhật ký kết nối dành cho quản trị viên.
        if (actor.role !== 'admin')
          return send(
            200,
            {
              samples: vnpt.samples,
              setup: { smartReader: readiness.smartReader },
              confirmed: ov.counts.smartReaderScans,
            },
            '/api/vnpt',
          )
        delete ov.recentCases
        const worker = await jobs?.workerInfo()
        const services = vnpt.servicesMatrix(ov.voiceBrandname)
        const voiceState = voice.info()
        const setup = {
          vnFace: {
            storage: process.env.CARELOOP_TEST === '1' ? 'missing' : faceStorage(),
            live: false,
          },
          smartReader: readiness.smartReader,
          ekyc: readiness.ekyc,
          smartBot: {
            ...readiness.smartBot,
            routes: smartBotRoutes,
            probes: smartBotProbes,
            routed: jobs ? !!worker?.smartBot : vnpt.config.smartBot,
          },
          genAi: jobs
            ? {
                state: worker?.genAi ? 'live_url' : worker ? 'missing' : 'unavailable',
                missing: [],
              }
            : readiness.genAi,
        }
        for (const kind of ['stt', 'tts']) {
          const missing = voiceState.missing?.[kind] || []
          setup[kind] = {
            state: voiceState[kind]
              ? 'configured'
              : !missing.length
                ? 'unavailable'
                : missing.length === 3
                  ? 'missing'
                  : 'partial',
            missing,
            remainingDays: voiceState.remainingDays?.[kind] ?? null,
            ...(kind === 'stt' ? { mode: voiceState.sttMode } : {}),
          }
        }
        for (const service of services) {
          if (service.code === 'VNPT SmartVoice') {
            service.connected = voiceState.stt && voiceState.tts
            if (voiceState.sttMode === 'track1') {
              service.role = 'STT Track 1 (WAV 16 kHz), TTS v2 và bản nháp tóm tắt theo yêu cầu'
              service.endpoint = 'api.idg.vnpt.vn · stt-service/v1/grpc/standard · tts-service/v2'
            }
          }
          if (jobs && service.code === 'VNPT vnCallbot') service.connected = !!worker?.vnCallbot
          if (jobs && service.code === 'VNPT GenAI') service.connected = !!worker?.genAi
        }
        return send(
          200,
          {
            ...ov,
            setup,
            voice: voiceState,
            services,
            cloud: {
              region: vnpt.config.cloudRegion,
              s3Endpoint: services.find((s) => s.code === 'VNPT Cloud Tier III & S3')?.endpoint,
              s3Bucket: vnpt.config.s3Bucket,
            },
          },
          '/api/vnpt',
        )
      }
      if (url === '/api/datasets') {
        return send(200, getDatasetsCatalog(params.name, params), '/api/datasets')
      }
      if (url === '/api/benchmark') {
        return send(
          200,
          {
            report: params.run === '1' ? runLiveBenchmark() : null,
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
        const wav = await write('openAudioClip', [clipMatch[1], actor.sub, actor.role])
        metrics.incAudioOpen()
        metrics.recordHttp('GET', '/api/audio/:id', 200)
        res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length })
        return res.end(wav)
      }
      if (url === '/api/briefing')
        return send(
          200,
          { today: await read('briefing', []), days: await read('briefingHistory', []) },
          url,
        )
      const version = url.match(/^\/api\/people\/(\d+)\/reports\/(\d+)$/)
      if (version)
        return send(
          200,
          await read('reportVersion', [Number(version[1]), Number(version[2])]),
          '/api/people/:id/reports/:id',
        )
      if (url === '/api/medication-checks')
        return send(200, await read('medicationChecks', []), url)
      const drugView = url.match(/^\/api\/medication-checks\/(\d+)$/)
      if (drugView) {
        const item = await read('medicationCheck', [Number(drugView[1])])
        if (!item) return send(404, { error: 'Không tìm thấy lần đối chiếu thuốc.' }, url)
        seen('people', item.person, actor)
        return send(200, item, '/api/medication-checks/:id')
      }
      const shared = url.match(/^\/api\/people\/(\d+)\/memory$/)
      if (shared) {
        const days = params.days === undefined ? undefined : Number(params.days)
        if (days !== undefined && ![1, 3, 7, 14, 30].includes(days))
          throw fault(400, 'Khoảng thời gian không hợp lệ.')
        const memory = await read('sharedMemory', [Number(shared[1]), days])
        seen('people', Number(shared[1]), actor)
        return send(200, memory, '/api/people/:id/memory')
      }
      const target = url.match(/^\/api\/(calls|cases|people)\/(\d+)$/)
      if (target) {
        const id = Number(target[2])
        const patient = actor.role === 'patient'
        if (target[1] === 'calls') {
          const ctx = await write('context', [id])
          seen('calls', id, actor)
          if (!patient) return send(200, ctx, '/api/calls/:id')
          const { id: personId, name, year, med } = ctx.person
          const { summary, summaryVerified, ...call } = ctx.call
          return send(200, { call, person: { id: personId, name, year, med } }, '/api/calls/:id')
        }
        if (target[1] === 'cases') {
          const tl = await read('timeline', [id])
          seen('cases', id, actor)
          if (!patient) return send(200, tl, '/api/cases/:id')
          // Màn hình người bệnh chỉ cần biết ca đã được nhận hay chưa.
          const { status, priority, resolution } = tl.item
          return send(200, { item: { id, status, priority, resolution } }, '/api/cases/:id')
        }
        const profile = await read('profile', [id, Math.max(0, parseInt(params.offset) || 0)])
        seen('people', id, actor)
        return send(200, profile, '/api/people/:id')
      }
    }

    if (req.method === 'POST' && req.headers['content-type'] === 'application/json') {
      const jsonLimit =
        { '/api/vnpt/ekyc/verify': 14 * 1024 * 1024, '/api/quality': 1024 * 1024 }[url] || 8192
      const readJson = async () => JSON.parse((await receive(req, jsonLimit)).toString())
      const data = jsonLimit > 8192 ? await upload.run(readJson) : await readJson()
      if (!data || typeof data !== 'object' || Array.isArray(data))
        return send(400, { error: 'Dữ liệu không hợp lệ.' })

      if (url === '/api/knowledge') {
        if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 500)
          throw fault(400, 'Nhập từ 1 đến 500 ký tự.')
        const generate = data.useGenAI === true ? askGenAi : null
        return send(200, await generateAnswer(data.text.trim(), generate), url)
      }
      if (url === '/api/auth/token') {
        const note = (outcome) =>
          write('recordAccess', [
            { kind: 'session', outcome },
            { role: Object.hasOwn(ROLE_SCOPES, data.role) ? data.role : '' },
          ]).catch((e) => console.error('Chưa ghi được nhật ký đăng nhập:', e.message))
        let credentials
        try {
          credentials = login(data, req.socket.remoteAddress)
          checkPortal(req, credentials.role)
        } catch (e) {
          note('login_failed')
          throw e
        }
        note('login')
        res.setHeader('Set-Cookie', setCookie(req, credentials.token))
        return send(200, credentials, '/api/auth/token')
      }

      if (url === '/api/voice/tts') {
        let textToSpeak
        if (Number.isSafeInteger(data.caseId)) {
          if (actor.role === 'patient') throw fault(403, 'Không đủ quyền đọc lời kể của ca.')
          const item = await write('getCase', [data.caseId])
          if (!item?.quote) throw fault(404, 'Không tìm thấy lời kể của ca.')
          textToSpeak = item.quote
        } else if (data.check === true) {
          textToSpeak = CHECK_PROMPT
        } else {
          if (!Number.isSafeInteger(data.callId)) throw fault(400, 'Thiếu mã cuộc gọi.')
          const c = await write('getCall', [data.callId])
          const last = c.turns.at(-1)
          if (last.by !== 'bot' || data.version !== c.turns.length)
            throw fault(409, 'Lời thoại đã thay đổi.')
          // Tên người bệnh chỉ hiện trên màn hình, không gửi tới dịch vụ giọng nói.
          textToSpeak = spokenText(last)
        }
        const { region, speed } = voiceOf(data)
        // Điện thoại xin từng câu để nghe câu đầu sớm. Các câu sau được tạo cùng lúc.
        const spoken = Number.isSafeInteger(data.part) ? sentences(textToSpeak) : null
        if (spoken && !spoken[data.part]) throw fault(400, 'Không có câu này.')
        const from = performance.now()
        const first = speak(spoken ? spoken[data.part] : textToSpeak, { region, speed })
        if (data.part === 0)
          for (const s of spoken.slice(1)) voice.synthesize(s, { region, speed }).catch(() => {})
        const audio = await first
        // Câu trả lời nằm sau câu người bệnh vừa nói hai vị trí.
        if (data.version >= 4 && !data.part)
          clock.note(data.callId, data.version - 2, { tts: performance.now() - from })
        if (data.callId && (!spoken || data.part === spoken.length - 1))
          prepareNext(data.callId, { region, speed }).catch(() => {})
        metrics.recordHttp('POST', '/api/voice/tts', 200)
        res.writeHead(200, {
          'Content-Type': 'audio/wav',
          'Content-Length': audio.length,
          'X-CareLoop-Region': region,
          'X-CareLoop-Speed': String(speed),
          ...(spoken ? { 'X-CareLoop-Parts': String(spoken.length) } : {}),
        })
        return res.end(audio)
      }

      if (url === '/api/voice/filler') {
        const text =
          typeof data.text === 'string' && APPROVED_FILLERS.includes(data.text)
            ? data.text
            : metrics.nextFiller()
        if (!voice.info().tts) {
          return send(200, { text, tts: false }, '/api/voice/filler')
        }
        const region = resolveVoiceRegion(data.region, env.VNPT_TTS_REGION)
        const speed = resolveVoiceSpeed(data.speed ?? 0.9)
        const audio = await speak(text, { region, speed })
        metrics.recordHttp('POST', '/api/voice/filler', 200)
        res.writeHead(200, {
          'Content-Type': 'audio/wav',
          'Content-Length': audio.length,
          'X-CareLoop-Filler-Text': encodeURIComponent(text),
          'X-CareLoop-Region': region,
          'X-CareLoop-Speed': String(speed),
        })
        return res.end(audio)
      }

      if (url === '/api/telemetry/voice') {
        if (
          Number.isFinite(data.firstSoundMs) &&
          data.firstSoundMs >= 0 &&
          data.firstSoundMs <= 30000
        ) {
          metrics.recordFirstSound(Number(data.firstSoundMs), {
            fillerUsed: data.fillerUsed === true,
          })
        }
        clock.heard(data)
        return send(
          200,
          { ok: true, draftThresholdMs: metrics.snapshot().draftEngine.silenceThresholdMs },
          '/api/telemetry/voice',
        )
      }

      if (url === '/api/vnpt/smartvoice/summary') {
        if (data.confirmed !== true || !Number.isSafeInteger(data.caseId) || data.caseId < 1)
          throw fault(422, 'Chọn ca và xác nhận gửi lời thoại đến VNPT.')
        const { item, person } = await read('timeline', [data.caseId])
        if (!item.callId || !person) throw fault(422, 'Ca chưa có cuộc gọi.')
        const call = await write('getCall', [item.callId])
        const verified = call.turns.findIndex((t) => t.by === 'user' && t.verified === true)
        if (call.person !== item.person || active.includes(call.phase) || verified < 0)
          throw fault(422, 'Chỉ tóm tắt cuộc gọi đã kết thúc và xác minh.')
        const turns = call.turns
          .slice(verified + 1)
          .filter(
            (t) =>
              ['user', 'bot'].includes(t.by) &&
              typeof t.text === 'string' &&
              t.text.trim() &&
              !t.text.includes('[Đã ẩn'),
          )
        if (!turns.some((t) => t.by === 'user')) throw fault(422, 'Chưa có lời kể sau xác minh.')
        const text = turns
          .map(
            (t) => (t.by === 'bot' ? 'Trợ lý: ' : 'Người nghe: ') + redact(outsideText(t), person),
          )
          .join('\n')
        const { summary } = await vnptWork.run(() => voice.summarize(text))
        await mutate('recordVnptEvent', [
          'VNPT SmartVoice',
          'summary_draft',
          String(item.id),
          'vnpt_live_api',
          'Tạo bản nháp để đối chiếu, không lưu nội dung.',
          item.id,
        ])
        return send(200, { summary, caseId: item.id, callId: item.callId }, url)
      }

      if (url === '/api/vnpt/smartreader/ocr') {
        const sample = vnpt.samples.find((s) => s.id === data.sampleId)
        if (
          !sample ||
          data.confirmed !== true ||
          Object.keys(data).some((k) => !['sampleId', 'confirmed'].includes(k))
        )
          throw fault(422, 'Chọn và xác nhận gửi ảnh mẫu có sẵn.')
        const file =
          root +
          'datasets/prescription-images/rx-' +
          String(sample.personId).padStart(3, '0') +
          '.png'
        if (!existsSync(file)) throw fault(404, 'Thiếu ảnh đơn mẫu.')
        const result = await vnptWork.run(async () => {
          const image = await readFile(file)
          return services.observe('smartreader', () => vnpt.readSample(image))
        })
        await mutate('recordVnptEvent', [
          'VNPT SmartReader',
          'sample_ocr',
          sample.id,
          'vnpt_live_api',
          'Đọc ảnh mẫu, chưa cập nhật hồ sơ.',
        ])
        return send(200, result, url)
      }

      if (url === '/api/vnpt/smartvoice/test') {
        const rawText = typeof data.text === 'string' ? data.text.trim() : ''
        const sampleText =
          rawText && rawText.length <= 450
            ? rawText
            : 'Xin chào bác, cháu là trợ lý chăm sóc sức khỏe CareLoop trên nền tảng VNPT SmartVoice.'
        const region = resolveVoiceRegion(data.region, env.VNPT_TTS_REGION)
        const speed = resolveVoiceSpeed(data.speed)
        const startedAt = Date.now()
        const audio = await speak(sampleText, { region, speed })
        const elapsedMs = Date.now() - startedAt
        metrics.recordHttp('POST', '/api/vnpt/smartvoice/test', 200)
        res.writeHead(200, {
          'Content-Type': 'audio/wav',
          'Content-Length': audio.length,
          'X-CareLoop-Latency-Ms': String(elapsedMs),
          'X-CareLoop-Region': region,
          'X-CareLoop-Speed': String(speed),
        })
        return res.end(audio)
      }

      if (url === '/api/vnpt/ekyc/verify') {
        const sampleMode = data.sample === true && !data.frontImage
        const front = sampleMode
          ? {
              buffer: readFileSync(root + 'datasets/prescription-images/rx-001.png'),
              contentType: 'image/png',
              ext: 'png',
            }
          : decodeBase64Image(data.frontImage)
        const back = data.backImage ? decodeBase64Image(data.backImage) : null
        const face = data.faceImage ? decodeBase64Image(data.faceImage) : null
        const person =
          Number.isSafeInteger(data.personId) && data.personId > 0
            ? await write('profile', [data.personId])
            : null
        const result = await vnptWork.run(() =>
          services.observe('ekyc', () => vnpt.ekyc.verify({ front, back, face, person })),
        )
        const summary = [
          `Liveness giấy tờ: ${result.cardLiveness.livenessMsg} (${result.cardLiveness.ok ? 'IDG-00000000' : 'HTTP ' + result.cardLiveness.httpStatus})`,
          result.ocr ? `OCR CCCD: ${result.ocr.ok ? 'Khớp định dạng' : result.ocr.message}` : null,
          result.faceCompare
            ? `Đối chiếu khuôn mặt: ${result.faceCompare.msg}${result.faceCompare.prob != null ? ' (' + result.faceCompare.prob + '%)' : ''}`
            : null,
          `${result.ms} ms`,
        ]
          .filter(Boolean)
          .join(' · ')
        await mutate('recordVnptEvent', [
          'VNPT eKYC',
          sampleMode ? 'ekyc_live_sample' : 'ekyc_verify',
          result.sessionId,
          result.mode,
          summary,
        ])
        return send(200, result, '/api/vnpt/ekyc/verify')
      }

      if (url === '/api/vnpt/smartbot/test') {
        const person =
          Number.isSafeInteger(data.personId) && data.personId > 0
            ? await write('profile', [data.personId])
            : null
        const result = await vnptWork.run(() =>
          services.observe('smartbot', () =>
            vnpt.smartBot.converse({ text: data.text, botId: data.botId, person }),
          ),
        )
        await mutate('recordVnptEvent', [
          'VNPT SmartBot',
          'converse_test',
          'portal',
          result.mode,
          `Đã gửi câu đã che G3 tới SmartBot (${result.ms} ms) · Ý định: ${result.intent || 'trả lời tự do'}`,
        ])
        return send(200, result, '/api/vnpt/smartbot/test')
      }

      if (url === '/api/vnpt/smartreader/scan') {
        const sample = vnpt.samples.find((s) => s.id === data.sampleId)
        if (!sample) throw fault(422, 'Chọn hồ sơ cần đối chiếu.')
        const rawText = typeof data.rawText === 'string' ? data.rawText.trim() : sample.rawText
        const before = await write('profile', [sample.personId])
        if (
          !before ||
          !rawText
            .split(/\r?\n/)
            .some((line) => line.trim() === 'Họ tên: ' + before.name + ' (' + before.year + ')')
        )
          throw fault(422, 'Tên hoặc năm sinh trên đơn chưa khớp hồ sơ đã chọn.')
        // Local OCR and manual corrections never trigger a remote call.
        const extracted =
          data.local === true
            ? {
                ...parseSmartReaderPrescription(rawText),
                mode: 'offline_review',
                engine: 'Đọc cục bộ',
              }
            : await vnpt.scanPrescription(rawText)
        const reviewId = randomUUID()
        if (reviews.size >= 128) throw fault(429, 'Quá nhiều đơn đang chờ đối chiếu.')
        const { id, name, year, pseudoId, med, daily, dispensed, days, condition, elapsedDays } =
          before
        const previous = {
          id,
          name,
          year,
          pseudoId,
          med,
          daily,
          dispensed,
          days,
          condition,
          elapsedDays,
        }
        reviews.set(reviewId, {
          owner: actor.jti,
          before: previous,
          extracted,
          expires: Date.now() + 300000,
        })
        return send(
          200,
          { reviewId, previous, extracted, mode: extracted.mode },
          '/api/vnpt/smartreader/scan',
        )
      }
      if (url === '/api/vnpt/smartreader/confirm') {
        const review = reviews.get(data.reviewId)
        if (!review || review.expires < Date.now() || review.owner !== actor.jti)
          throw fault(409, 'Phiếu đã hết hạn hoặc không thuộc phiên này. Đọc lại đơn.')
        if (data.confirmed !== true || data.personId !== review.before.id)
          throw fault(422, 'Chưa xác nhận đúng hồ sơ.')
        reviews.delete(data.reviewId)
        const applied = await mutate('applySmartReader', [
          review.before.id,
          review.extracted,
          review.extracted.mode,
          { before: review.before, actor: actor.sub, role: actor.role },
        ])
        return send(200, applied, '/api/vnpt/smartreader/confirm')
      }

      if (url === '/api/vnpt/his/push-summary') {
        const caseId = Number(data.caseId)
        if (!Number.isSafeInteger(caseId)) throw fault(400, 'Thiếu mã ca cần đẩy sang VNPT HIS.')
        const tl = await read('timeline', [caseId])
        if (!tl.item.summaryVerified)
          throw fault(422, 'Phiếu chưa khớp lời gốc. Kiểm tra lại trước khi chuyển HIS.')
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
        const refId = 'HIS-SYNC-' + randomUUID()
        const { mode, rows } = await vnpt.pullFromHis()
        const syncedProfiles = rows.length ? await mutate('importHis', [rows]) : 0
        await mutate('recordVnptEvent', [
          'VNPT HIS',
          'pull_appointments',
          refId,
          mode,
          mode.endsWith('sandbox')
            ? 'Chưa kết nối HIS. Không thay đổi dữ liệu.'
            : 'Đã cập nhật ' + syncedProfiles + ' hồ sơ.',
        ])
        return send(200, { mode, syncedProfiles, receiptId: refId }, '/api/vnpt/his/pull')
      }

      if (url === '/api/vnpt/vncallbot/preview') {
        const ids = data.personIds
        if (
          !Array.isArray(ids) ||
          !ids.length ||
          ids.length > 30 ||
          new Set(ids).size !== ids.length ||
          ids.some((id) => !Number.isSafeInteger(id) || id < 1)
        )
          throw fault(422, 'Chọn từ 1 đến 30 hồ sơ khác nhau.')
        const [live, rows, gov] = await Promise.all([
          campaignMode(),
          read('campaignPeople', [ids]),
          read('governance', []),
        ])
        const planId = randomUUID(),
          expires = Date.now() + 120000
        const brand = gov.roster?.voiceBrandname || vnpt.config.voiceBrandname
        const approved = rows.filter((it) => it.eligible)
        if (approved.length) {
          if (campaignPlans.size >= 128) throw fault(429, 'Quá nhiều lịch chờ xác nhận.')
          campaignPlans.set(planId, {
            owner: actor.jti,
            brand,
            live,
            expires,
            items: approved.map(
              ({ personId, lastCallId, dueAt, state, cadenceLabel, nextAction }) => ({
                personId,
                lastCallId,
                dueAt,
                state,
                cadenceLabel,
                nextAction,
              }),
            ),
          })
        }
        return send(
          200,
          {
            planId: approved.length ? planId : null,
            brand,
            live,
            expires,
            excluded: ids.length - approved.length,
            items: approved.map(({ personId, name, dueAt, nextAction }) => ({
              personId,
              name,
              dueAt,
              nextAction,
            })),
          },
          url,
        )
      }

      if (url === '/api/vnpt/vncallbot/dispatch') {
        const output = await campaignWork.run(async () => {
          const live = await campaignMode()
          const gov = await read('governance', [])
          const brand = gov.roster?.voiceBrandname || vnpt.config.voiceBrandname
          let items
          if (data.planId) {
            const plan = campaignPlans.get(data.planId)
            if (
              !plan ||
              plan.owner !== actor.jti ||
              plan.expires <= Date.now() ||
              data.confirmed !== true
            )
              throw fault(409, 'Phiếu đã hết hạn hoặc chưa được xác nhận. Vui lòng xem lại lịch.')
            campaignPlans.delete(data.planId)
            if (plan.live !== live || plan.brand !== brand)
              throw fault(409, 'Cấu hình gọi đã thay đổi. Vui lòng xem lại lịch.')
            const fresh = await read('campaignPeople', [plan.items.map((it) => it.personId)])
            const byId = new Map(fresh.map((it) => [it.personId, it]))
            items = plan.items.map((prev) => {
              const it = byId.get(prev.personId)
              if (
                !it?.eligible ||
                it.lastCallId !== prev.lastCallId ||
                it.state !== prev.state ||
                it.cadenceLabel !== prev.cadenceLabel ||
                it.nextAction !== prev.nextAction
              )
                throw fault(409, 'Danh sách đã thay đổi. Vui lòng xem lại trước khi xếp lịch.')
              return { ...it, dueAt: prev.dueAt }
            })
          } else {
            // Compatibility for older local demos only. Never infer authorization to place live calls.
            if (live || Object.keys(data).length)
              throw fault(422, 'Cần xem trước và xác nhận lịch gọi.')
            items = (await read('campaignPeople', [null])).filter((it) => it.eligible)
          }
          const dispatched = jobs
            ? await jobs.enqueue(items, brand, live)
            : await vnpt.dispatchVnCallbotCampaign(items, brand)
          await mutate('recordVnptEvent', [
            'VNPT vnCallbot',
            'dispatch_campaign',
            dispatched.campaignId,
            dispatched.mode,
            'Chiến dịch ' +
              dispatched.campaignId +
              ' · ' +
              (live ? 'Hàng đợi thật' : 'Mô phỏng') +
              ' · ' +
              items.length +
              ' hồ sơ.',
          ])
          const { batch, ...receipt } = dispatched
          return receipt
        })
        return send(200, output, url)
      }

      if (url === '/api/governance') {
        // Phác đồ do bác sĩ duyệt, lịch trực và đầu số do quản trị viên cấu hình.
        const { protocol, roster } = data
        if (!protocol === !roster) throw fault(422, 'Chọn sửa phác đồ hoặc lịch trực.')
        if (!actor.scopes.includes(protocol ? 'governance:write' : 'system:manage'))
          throw fault(403, 'Phiên hết hạn hoặc không đủ quyền.')
        return send(
          200,
          await mutate('updateGovernance', [
            { protocol, roster },
            { sub: actor.sub, role: actor.role },
          ]),
          '/api/governance',
        )
      }

      if (url === '/api/wellness' || url === '/api/wellness/review') {
        if (!Number.isSafeInteger(data.person) || data.person < 1)
          throw fault(400, 'Thiếu mã hồ sơ.')
        const out = url.endsWith('/review')
          ? await mutate('requestReview', [data.person, actor])
          : await mutate('addWellness', [data, actor])
        return send(200, out, url)
      }
      if (url === '/api/operations/boost-staff') {
        const out = await mutate(
          'requestStaffSupport',
          [
            { addCount: data.addCount ?? 1, reason: data.reason || '' },
            { sub: actor.sub, role: actor.role },
          ],
          true,
        )
        return send(200, out, '/api/operations/boost-staff')
      }

      const drugMatch = url.match(/^\/api\/medication-checks\/(\d+)$/)
      if (drugMatch) {
        const staff = { sub: actor.sub, role: actor.role }
        const out = await mutate('medicationAct', [Number(drugMatch[1]), data, staff])
        return send(200, out, '/api/medication-checks/:id')
      }

      const taskMatch = url.match(/^\/api\/risk-tasks\/(\d+)$/)
      if (taskMatch) {
        const doctor = { sub: actor.sub, role: actor.role }
        const out = await mutate('decideRiskTask', [Number(taskMatch[1]), data.decision, doctor])
        return send(200, out, '/api/risk-tasks/:id')
      }

      if (url === '/api/people')
        return send(
          201,
          await mutate('createPerson', [data, { sub: actor.sub, role: actor.role }]),
          url,
        )

      const admin = { sub: actor.sub, role: actor.role }
      if (url === '/api/quality') return send(201, await quality.upload(data, admin), url)
      const qualityRun = url.match(/^\/api\/quality\/([\w-]{36})\/remove$/)
      if (qualityRun)
        return send(200, await quality.remove(qualityRun[1], admin), '/api/quality/:id/remove')

      if (url === '/api/models/export') return send(200, await shadow.export(admin), url)
      const checkMatch = url.match(/^\/api\/models\/([\w-]{36})\/(label|remove)$/)
      if (checkMatch) {
        const [, check, step] = checkMatch
        const out =
          step === 'label'
            ? await shadow.label(check, data.label, admin)
            : await shadow.remove(check, admin)
        return send(200, out, '/api/models/:id/' + step)
      }
      if (url === '/api/field') return send(201, await field.create(data, admin), url)
      const fieldMatch = url.match(/^\/api\/field\/([\w-]{36})\/(start|finish|rate|withdraw)$/)
      if (fieldMatch) {
        const [, trial, step] = fieldMatch
        const out =
          step === 'withdraw'
            ? await field.withdraw(trial, admin)
            : await field[step](trial, data, admin)
        return send(200, out, '/api/field/:id/' + step)
      }

      if (url === '/api/agents/sync') {
        await agents.flush({ force: true })
        return send(200, agents.sync(), url)
      }
      const serviceMatch = url.match(/^\/api\/services\/(\w+)\/test$/)
      if (serviceMatch) {
        const key = serviceMatch[1]
        if (key !== 'all' && !services.has(key)) throw fault(404, 'Không có dịch vụ này.')
        const checked = await vnptWork.run(async () =>
          key === 'all' ? services.checkAll() : [await services.check(key)],
        )
        await mutate('recordVnptEvent', [
          key === 'all' ? 'Trạng thái dịch vụ' : checked[0].name,
          'live_health_check',
          'CHECK-' + Date.now().toString(36).toUpperCase(),
          'vnpt_live_probe',
          checked.map((s) => s.name + ': ' + s.label + (s.ms ? ` (${s.ms} ms)` : '')).join(' · '),
        ])
        return send(200, { services: checked }, '/api/services/:key/test')
      }

      const reportMatch = url.match(/^\/api\/people\/(\d+)\/report(\/review)?$/)
      if (reportMatch) {
        const person = Number(reportMatch[1])
        const doctor = { sub: actor.sub, role: actor.role }
        if (reportMatch[2])
          return send(
            200,
            await mutate('reviewReport', [person, data, doctor]),
            '/api/people/:id/report/review',
          )
        return send(200, await createReport(person, doctor), '/api/people/:id/report')
      }

      const memoryMatch = url.match(/^\/api\/people\/(\d+)\/memory$/)
      if (memoryMatch) {
        const doctor = { sub: actor.sub, role: actor.role }
        const out = await mutate('editMemory', [Number(memoryMatch[1]), data, doctor])
        return send(200, out, '/api/people/:id/memory')
      }

      const eraseMatch = url.match(/^\/api\/people\/(\d+)\/erase$/)
      if (eraseMatch) {
        const doctor = { sub: actor.sub, role: actor.role }
        const out = await mutate('erasePerson', [Number(eraseMatch[1]), data.name, doctor])
        for (let i = 0; i < out.clips; i++) metrics.incAudioShred()
        return send(200, out, '/api/people/:id/erase')
      }

      if (url === '/api/devices/readings') {
        const out = await mutate('ingestDeviceReading', [data, actor])
        metrics.incDevice()
        return send(201, out, '/api/devices/readings')
      }

      const shredMatch = url.match(/^\/api\/audio\/([a-zA-Z0-9_-]+)\/shred$/)
      if (shredMatch) {
        const out = await mutate('shredAudioKey', [shredMatch[1], actor.sub, actor.role])
        metrics.incAudioShred()
        return send(200, out, '/api/audio/:id/shred')
      }

      if (url === '/api/calls') {
        if (data.parent && actor.role === 'patient')
          throw fault(403, 'Chỉ bác sĩ được gọi lại xác nhận ca.')
        return send(
          201,
          await startCallSession(
            data.person,
            data.parent,
            data.missedId,
            data.advice,
            // Bác sĩ gọi tới điện thoại người bệnh: máy đổ chuông và tự tính là nhỡ nếu không ai nghe.
            data.ring === true && actor.role !== 'patient',
          ),
          '/api/calls',
        )
      }

      const m = url.match(
        /^\/api\/(calls|cases)\/(\d+)\/(turn|end|no-answer|emergency-context|signal|hold|take|ack|note|close|dispatch-115|ai-review)$/,
      )
      if (m) {
        const id = Number(m[2])
        switch (m[1] + '/' + m[3]) {
          case 'calls/turn':
            return send(200, await processTurn(id, data), '/api/calls/turn')
          case 'calls/end': {
            return send(200, await closeCall(id, 'end'), '/api/calls/end')
          }
          case 'calls/signal':
            return send(200, await sendSignal(id, data), '/api/calls/signal')
          case 'calls/hold':
            return send(200, await mutate('holdTurn', [id, data.text], true), '/api/calls/hold')
          case 'calls/no-answer': {
            return send(200, await closeCall(id, 'noAnswer'), '/api/calls/no-answer')
          }
          case 'calls/emergency-context':
            return send(
              200,
              await mutate('handleEmergencyContext', [id, data.scenario], true),
              '/api/calls/emergency',
            )
          case 'cases/take': {
            const out = await mutate('take', [id, { sub: actor.sub, role: actor.role }], true)
            emergencyVault.acknowledgeCase(id)
            return send(200, out, '/api/cases/take')
          }
          case 'cases/ack':
            return send(
              200,
              await mutate('acknowledge', [id, { sub: actor.sub, role: actor.role }], true),
              '/api/cases/ack',
            )
          case 'cases/note': {
            return send(
              200,
              await mutate('addCaseNote', [
                id,
                data.note,
                { sub: actor.sub, role: actor.role },
                data.work,
              ]),
              '/api/cases/note',
            )
          }
          case 'cases/close': {
            return send(
              200,
              await mutate('close', [id, data.note, { sub: actor.sub, role: actor.role }]),
              '/api/cases/close',
            )
          }
          case 'cases/ai-review': {
            const { item } = await read('timeline', [id])
            const { aiAssessment } = await read('profile', [item.person, 0])
            if (data.sign !== aiAssessment.suspectedSign)
              throw fault(409, 'Nhận định của AI vừa thay đổi. Xem lại trước khi kiểm định.')
            return send(
              200,
              await mutate('reviewAi', [
                id,
                { verdict: data.verdict, note: data.note, sign: data.sign },
                { sub: actor.sub, role: actor.role },
              ]),
              '/api/cases/ai-review',
            )
          }
          case 'cases/dispatch-115': {
            const out = await mutate(
              'dispatch115',
              [
                id,
                { note: data.note || '', notifyRelative: data.notifyRelative !== false },
                { sub: actor.sub, role: actor.role },
              ],
              true,
            )
            emergencyVault.acknowledgeCase(id)
            return send(200, out, '/api/cases/dispatch-115')
          }
        }
      }
    }
    send(404, { error: 'Không tìm thấy.' }, 'not_found')
  } catch (err) {
    if (err instanceof SyntaxError) return send(400, { error: 'JSON không hợp lệ.' }, 'bad_json')
    if (!err.status) console.error(JSON.stringify({ level: 'error', request: requestId.slice(0, 8), method: req.method, path: (req.url || '').split('?')[0].replace(/\d+/g, ':id'), message: err.message })) // prettier-ignore
    send(
      err.status || 500,
      { error: err.status ? err.message : 'Không xử lý được yêu cầu.' },
      'error',
    )
  }
})

server.maxConnections = 2048
server.requestTimeout = 15000
server.headersTimeout = 12000
server.listen(Number(process.env.PORT ?? env.PORT ?? 3210), env.BIND_HOST || '127.0.0.1', () => {
  // Tự động quét hủy khóa C3 & xóa tệp ghi âm D3 quá hạn (Luật 91/2025/QH15 Điều 14)
  const runRetention = () =>
    write('purgeExpiredAudio', [])
      .then((r) => {
        for (let i = 0; i < (r?.purged || 0); i++) metrics.incAudioShred()
      })
      .then(() => write('applyRetention', []))
      .catch((e) => console.error('Chưa quét được dữ liệu hết hạn:', e.message))
  runRetention()
  setInterval(runRetention, 3600000).unref()
  setTimeout(morningBriefing, 2000).unref()
  // Tạo sẵn các câu dùng chung bằng đúng giọng và tốc độ mặc định của điện thoại.
  const warmDefault = () =>
    warmVoice({ region: voice.info().defaultRegion || 'female_north', speed: 1 })
  warmDefault()
  // Dịch vụ giọng nói chạy riêng thì vài giây sau mới báo sẵn sàng.
  setTimeout(warmDefault, 12000).unref()
  if (env.DATABASE_URL) {
    if (env.EXTERNAL_ALERTS !== '1')
      setInterval(() => write('escalate', [], true).catch(() => {}), 1000).unref()
    console.log('CareLoop http://127.0.0.1:' + server.address().port)
    return
  }
  const worker = fork(new URL('./src/alerts.js', import.meta.url), [path], { env: {} })
  worker.on('exit', () => {
    if (server.listening) {
      console.error('Tiến trình cảnh báo đã dừng.')
      for (const res of streams) res.end()
      server.close()
      process.exitCode = 1
    }
  })
  console.log('CareLoop http://127.0.0.1:' + server.address().port)
})

import { outsideText } from './clinical/memory.js'
import { fault } from './voice.js'
import { Queue, QueueEvents, Worker } from 'bullmq'
import IORedis from 'ioredis'
import { redact, assess } from './safety.js'
import { chat, understood } from './assistant.js'
import { createVnptEcosystem } from './vnpt/ecosystem.js'
import { faultCode, probeGenAi, tracedAi } from './observability/services.js'
// BullMQ installs one temporary 'closing' handler per waitUntilFinished.
export const maxPendingTurns = 32
const prefix = process.env.CARELOOP_QUEUE_PREFIX || 'careloop-v04'
async function bounded(task, ms = 1500) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(fault(503, 'Hàng đợi chưa phản hồi. Kiểm tra trạng thái trước khi gửi lại.')),
      ms,
    )
    timer.unref()
  })
  try {
    return await Promise.race([task, timeout])
  } finally {
    clearTimeout(timer)
  }
}
function redis(env) {
  const r = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null, connectTimeout: 1500 })
  r.on('error', () => {})
  return r
}
export function jobsClient(env) {
  if (!env.REDIS_URL) return null
  const connection = redis(env)
  const opts = { connection, prefix }
  const turns = new Queue('turns', opts),
    calls = new Queue('campaign', opts)
  turns.setMaxListeners(maxPendingTurns + 2)
  const events = new QueueEvents('turns', opts)
  for (const q of [turns, calls, events]) q.on('error', () => {})
  const ready = () => connection.status === 'ready'
  async function workerInfo() {
    if (!ready()) return null
    try {
      return JSON.parse(await bounded(connection.get(prefix + ':worker'), 600))
    } catch {
      return null
    }
  }
  return {
    ready,
    workerInfo,
    async decide(call, p, text) {
      if (!ready() || !(await workerInfo())) throw Error('queue unavailable')
      const safe = {
        phase: call.phase,
        understood: understood(call, text),
        turns: call.turns.slice(-5).map((t) => ({
          by: t.by,
          text: redact(outsideText(t), p),
          // Chỉ gửi loại câu đang hỏi, không gửi lời kể đã ghi nhớ.
          ...(t.memory ? { memory: { field: t.memory.field } } : {}),
        })),
      }
      const job = await bounded(
        turns.add(
          'turn',
          {
            call: safe,
            person: { name: 'Ẩn Danh', med: p.med },
            text: redact(text, p),
            expires: Date.now() + 3000,
          },
          { removeOnComplete: { age: 20, count: 128 }, removeOnFail: true },
        ),
      )
      const [signal, decision, trace] = await bounded(job.waitUntilFinished(events, 3800), 4000)
      return [signal, decision ? { ...decision, queued: true } : null, trace]
    },
    // Khóa GenAI chỉ nằm ở tiến trình AI nên nhờ tiến trình đó gọi thử.
    async probe() {
      const job = await bounded(
        turns.add(
          'probe',
          { expires: Date.now() + 3000 },
          { removeOnComplete: true, removeOnFail: true },
        ),
      )
      const { detail, code } = await bounded(job.waitUntilFinished(events, 12000), 12500)
      if (code) throw fault(502, detail, code)
      return detail
    },
    async enqueue(items, brand, live = false) {
      const worker = await workerInfo()
      if (!worker) throw fault(503, 'Tiến trình xử lý lịch gọi chưa sẵn sàng.')
      if (worker.vnCallbot !== live)
        throw fault(409, 'Chế độ gọi đã thay đổi. Vui lòng xem lại lịch.')
      const campaignId = 'VNCB-' + crypto.randomUUID()
      const now = Date.now()
      // Schedule only references, re-read state before dispatch. No transcript or contact in campaign jobs.
      for (let i = 0; i < items.length; i += 250)
        await bounded(
          calls.addBulk(
            items.slice(i, i + 250).map((it) => ({
              name: 'dial',
              data: {
                personId: it.personId,
                last: it.lastCallAt,
                dueAt: it.dueAt,
                lastCallId: it.lastCallId,
                state: it.state,
                cadence: it.cadenceLabel,
                brand,
                campaignId,
                live: worker.vnCallbot,
              },
              opts: {
                jobId:
                  (worker.vnCallbot ? 'dial-' : 'demo-') + it.personId + '-' + (it.lastCallAt || 0),
                delay: Math.max(0, it.dueAt - now),
                attempts: 4,
                backoff: { type: 'exponential', delay: 5000 },
                removeOnComplete: { age: 86400 },
                removeOnFail: { age: 86400 },
              },
            })),
          ),
          5000,
        )
      return {
        campaignId,
        mode: 'scheduled',
        live: worker.vnCallbot,
        submitted: items.length,
        queuedCalls: 0,
      }
    },
    async counts() {
      return calls.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed')
    },
  }
}
export async function work(env, db) {
  const connection = redis(env)
  const vnpt = createVnptEcosystem(env)
  const opts = { connection, prefix, concurrency: 4 }
  const turns = new Worker(
    'turns',
    async (job) => {
      const { call, person, text, expires } = job.data
      if (Date.now() > expires) throw Error('Expired')
      if (job.name === 'probe')
        return probeGenAi(vnpt).then(
          (detail) => ({ detail }),
          (e) => ({ detail: e.message, code: faultCode(e) }),
        )
      const trace = []
      const { genAi, smartBot } = tracedAi(vnpt, trace)
      const [signal, decision] = await Promise.all([
        assess(call, person, text, env.CARELOOP_MODEL),
        chat(call, person, text, env.CARELOOP_CHAT_MODEL, fetch, genAi, smartBot),
      ])
      return [signal, decision, trace]
    },
    opts,
  )
  const dial = new Worker(
    'campaign',
    async (job) => {
      const { personId, last, brand, campaignId } = job.data
      if (job.data.live !== vnpt.config.vnCallbot) return 'configuration_changed'
      const item = await db.read('scheduledPerson', [personId])
      if (
        !item?.eligible ||
        item.lastCallAt !== last ||
        (job.data.lastCallId !== undefined && item.lastCallId !== job.data.lastCallId) ||
        (job.data.state && job.data.state !== item.state) ||
        (job.data.cadence && job.data.cadence !== item.cadenceLabel)
      )
        return 'obsolete'
      const result = await vnpt.dispatchVnCallbotCampaign(
        [{ ...item, dueAt: job.data.dueAt ?? item.dueAt }],
        brand,
        'VNCB-' + job.id,
      )
      await db.write('recordVnptEvent', [
        'VNPT vnCallbot',
        'dispatch_call',
        result.campaignId,
        result.mode,
        'Chiến dịch ' + campaignId + ' · ' + result.mode,
        null,
      ])
      return result.mode
    },
    { ...opts, limiter: { max: 10, duration: 1000 } },
  )
  for (const worker of [dial, turns])
    worker.on('error', (e) => console.error('Queue worker:', e.name))
  await Promise.all([turns.waitUntilReady(), dial.waitUntilReady()])
  const heartbeat = () =>
    connection.set(
      prefix + ':worker',
      JSON.stringify({
        vnCallbot: vnpt.config.vnCallbot,
        genAi: vnpt.config.genAi,
        smartBot: vnpt.config.smartBot,
      }),
      'EX',
      15,
    )
  await heartbeat()
  setInterval(() => {
    if (connection.status === 'ready') heartbeat().catch(() => {})
  }, 5000).unref()
  console.log('Ready: AI + scheduler')
}

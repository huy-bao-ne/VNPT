// Requires local test PostgreSQL with CREATEDB and a dedicated local Redis. No live telephony.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { wav } from '../web/voice-client.js'
import pg from 'pg'
import Redis from 'ioredis'
const url = new URL(process.env.DATABASE_URL)
const redisUrl = new URL(process.env.REDIS_URL)
for (const endpoint of [url, redisUrl]) assert.equal(endpoint.hostname, '127.0.0.1')
const id = 'test_' + randomUUID().replaceAll('-', '')
const control = new pg.Client({ connectionString: url.href })
const admin = control
await admin.connect()
await admin.query('CREATE DATABASE ' + id)
url.pathname = '/' + id
const dir = mkdtempSync(join(tmpdir(), 'cluster-'))
const children = []
const password = randomUUID()
const adminPassword = randomUUID()
const env = {
  ...process.env,
  PORT: '0',
  BIND_HOST: '127.0.0.1',
  DATABASE_URL: url.href,
  CARELOOP_DB: join(dir, 'test.sqlite'),
  CARELOOP_SKIP_ENV: '1',
  CARELOOP_QUEUE_PREFIX: id,
  CARELOOP_DOCTOR_PASSWORD: password,
  CARELOOP_ADMIN_PASSWORD: adminPassword,
  CARELOOP_PATIENT_PASSWORD: randomUUID(),
  EXTERNAL_ALERTS: '1',
  INTERNAL_KEY: randomUUID(),
}
// Mô hình giả cho Shadow Mode, để thử bảng đối chiếu trên PostgreSQL.
const guess = (version) => ({ version, ms: 50, intent: 'other', confidence: 0.9, urgent: 0.01 })
const models = createServer((req, res) =>
  req
    .resume()
    .on('end', () =>
      res.end(
        JSON.stringify({ models: { phobert: guess('phobert-thu'), xlmr: guess('xlmr-thu') } }),
      ),
    ),
)
await new Promise((done) => models.listen(0, '127.0.0.1', done))
Object.assign(env, {
  AI_SERVICE_URL: 'http://127.0.0.1:' + models.address().port,
  AI_INFERENCE_ENABLED: 'true',
  AI_SHADOW_MODE: 'true',
  AI_TIMEOUT_MS: '500',
})
for (const key of Object.keys(env))
  if (
    key.startsWith('VNPT_') ||
    ['CARELOOP_MODEL', 'CARELOOP_CHAT_MODEL', 'CARELOOP_TEST'].includes(key)
  )
    delete env[key]
async function start(block) {
  const proc = spawn(process.execPath, [block === 'gateway' ? 'server.js' : 'src/service.js'], {
    env: { ...env, CARELOOP_BLOCK: block },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  children.push(proc)
  const rl = createInterface({ input: proc.stdout })
  const line = await Promise.race([
    once(rl, 'line').then((a) => a[0]),
    once(proc, 'exit').then(() => {
      throw Error(block + ' stopped')
    }),
  ])
  console.log(block, line)
  return line.split(' ')[1]
}
let db = new pg.Client({ connectionString: url.href })
const redis = new Redis(redisUrl.href)
try {
  await db.connect()
  env.VOICE_URL = 'http://127.0.0.1:' + (await start('voice'))
  const base = (await start('gateway')) + '/api/'
  await start('ai')
  await start('alerts')
  let token
  async function api(path, body, status = 200) {
    const r = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    const v = await r.json()
    assert.equal(r.status, status, path + ' ' + r.status + ' ' + (v.error || ''))
    return v
  }
  await api('state', null, 401)
  await api('auth/token', { role: 'doctor' }, 401)
  await api('auth/token', { role: 'admin', password }, 401)
  await api('auth/token', { role: 'nurse', password }, 403)
  const doctor = (await api('auth/token', { role: 'doctor', password })).token
  const admin = (await api('auth/token', { role: 'admin', password: adminPassword })).token
  token = admin
  await api('governance', { protocol: { code: 'invalid' } }, 403)
  await api('schedule', null, 403)
  const st = await api('status')
  assert.equal(st.storage.backend, 'postgres')
  assert.equal(st.queue, 'redis')
  const ops = await api('state')
  assert.equal(ops.cases, undefined)
  assert.deepEqual(Object.keys(ops.risk), ['counts', 'rising'])
  assert.equal(typeof ops.operations.shiftCapacity, 'number')
  await api('governance', { roster: { primaryDoctor: 'Doctor A', backupDoctor: 'Doctor B' } })
  await api('governance', { roster: { backupEscalateSec: 5 } }, 400)
  await api('alerts', null, 403)
  token = doctor
  await api('governance', { roster: { primaryDoctor: 'X' } }, 403)
  await api('status', null, 403)
  await api('state?page=home&q=tran')
  const { risk } = await api('state?page=home')
  assert.equal(risk.queue[0].level, 'urgent')
  assert.equal((await api('state?page=people&risk=act')).total, risk.counts.act)
  assert.equal((await api('people/' + risk.queue[0].personId)).risk.trend.days.length, 7)
  const c = await api('calls', { person: 1 }, 201)
  const say = (text, version) => api('calls/' + c.id + '/turn', { text, version })
  await say('1954', 1)
  const follow = await say('Dạo này bác ăn uống kém.', 3)
  assert.equal(follow.phase, 'follow')
  assert(follow.turns.at(-1).decision.queued, 'BullMQ did not process the turn')
  assert.equal((await say('Từ hôm qua', 5)).phase, 'follow')
  const result = await say('Vẫn vậy', 7)
  await api('cases/' + result.caseId + '/take', {})
  const { person } = (await api('cases/' + result.caseId)).item
  const { suspectedSign: sign } = (await api('people/' + person)).aiAssessment
  await api('cases/' + result.caseId + '/ai-review', { verdict: 'agree', sign: 'cũ' }, 409)
  await api('cases/' + result.caseId + '/ai-review', { verdict: 'agree', sign })
  await api('cases/' + result.caseId + '/close', { note: 'Kết thúc thử nghiệm' })
  const urgent = await api('calls', { person: 2 }, 201)
  const rec = await api('calls', { person: 1 }, 201)
  await api('calls/' + rec.id + '/turn', { text: '1954', version: 1 })
  const wavBuffer = Buffer.from(
    wav(Float32Array.from({ length: 4000 }, (_, i) => ((i % 200) - 100) / 200)),
  )
  const auth = { authorization: 'Bearer ' + token }
  const uploaded = await fetch(
    base + 'voice/stt?local=yes&retain=yes&id=' + rec.id + '&version=3',
    { method: 'POST', headers: { ...auth, 'Content-Type': 'audio/wav' }, body: wavBuffer },
  )
  const { recording } = await uploaded.json()
  assert(recording)
  const r = await api('calls/' + rec.id + '/turn', { text: 'khó thở', version: 3, recording })
  const clip = (await api('cases/' + r.caseId)).item.audioClip
  assert.equal(clip.origin, 'microphone')
  const replay = await fetch(base + 'audio/' + clip.clipId, { headers: auth })
  assert.deepEqual(Buffer.from(await replay.arrayBuffer()), wavBuffer)
  const a = await api('calls/' + urgent.id + '/turn', { text: '5', version: 1 })
  await db.query('UPDATE careloop.cases SET created=created-50000 WHERE id=$1', [a.caseId])
  await sleep(2100)
  const detail = await api('cases/' + a.caseId)
  assert(detail.events.some((e) => e.action === 'backup'))
  // Mức nguy cơ, hành động và cảnh báo trên PostgreSQL. Báo lại cùng vấn đề không mở ca trùng.
  const riskOf = async (id) => (await api('people/' + id)).risk
  assert((await riskOf(2)).history.some((h) => h.to === 'urgent' && h.caseId === a.caseId))
  assert((await api('alerts')).items.some((x) => x.id === a.caseId && x.backup))
  const repeat = await api('calls', { person: 2 }, 201)
  const same = await api('calls/' + repeat.id + '/turn', { text: '5', version: 1 })
  assert.equal(same.caseId, a.caseId)
  await api('cases/' + a.caseId + '/ack', {})
  const [proposal] = (await api('state?page=home')).risk.work.proposals
  await api('risk-tasks/' + proposal.id, { decision: 'accept' })
  await api('risk-tasks/' + proposal.id, { decision: 'accept' }, 409)
  assert.equal((await riskOf(proposal.person)).tasks[0].status, 'accepted')
  // Giám sát cuộc gọi: tiến trình cảnh báo riêng phát hiện mất tín hiệu và tự gọi lại.
  const lone = await api('calls', { person: 3 }, 201)
  const { caseId: held } = await api('calls/' + lone.id + '/turn', { text: 'khó thở', version: 1 })
  const signal = (kind, mic = 'on') => api('calls/' + lone.id + '/signal', { kind, mic })
  assert.equal((await signal('beat')).status, 'live')
  assert.equal((await signal('ask')).status, 'asking')
  assert.equal((await api('calls/' + lone.id + '/hold', { text: 'Bác còn mệt' })).caseId, held)
  assert.equal((await signal('beat', 'denied')).status, 'live')
  await db.query('UPDATE careloop.call_watch SET seen=0 WHERE callId=$1', [lone.id])
  await sleep(2100)
  const cut = (await api('cases/' + held)).contact
  assert.deepEqual([cut.status, cut.micOk, cut.callback.status], ['lost', false, 'queued'])
  assert.equal(cut.words, 'Bác còn mệt')
  assert((await api('alerts')).items.some((x) => x.id === held && x.lostAt))
  assert((await riskOf(3)).history.some((h) => h.action === 'call_lost'))
  await db.query('UPDATE careloop.callbacks SET due=0 WHERE person=3')
  await sleep(2100)
  assert.equal((await api('cases/' + held)).contact.callback.status, 'ringing')
  assert.equal((await api('state?page=home')).risk.work.callbacks.items[0].caseId, held)
  // Trí nhớ qua hai ngày và tín hiệu gửi lại, trên cùng lược đồ PostgreSQL.
  const twice = { kind: 'ask', mic: 'on', key: 'thu-gui-lai' }
  const again = await api('calls', { person: 41 }, 201)
  const reply = (c, text) => api('calls/' + c.id + '/turn', { text, version: c.turns.length })
  let talk = await reply(again, String((await api('people/41')).person.year))
  assert.equal((await api('calls/' + talk.id + '/signal', twice)).status, 'asking')
  assert.equal(
    (await api('calls/' + talk.id + '/signal', { ...twice, resent: true })).status,
    'asking',
  )
  const asks = await db.query(
    "SELECT count(*) n FROM careloop.call_log WHERE callId=$1 AND kind='ask'",
    [talk.id],
  )
  assert.equal(Number(asks.rows[0].n), 1)
  talk = await reply(talk, 'Hôm nay bác hơi chóng mặt, sáng nay bác quên uống thuốc.')
  assert.equal(talk.phase, 'case')
  await db.query('UPDATE careloop.patient_memory SET updated=updated-86400000 WHERE person=41')
  talk = await reply(
    await api('calls', { person: 41 }, 201),
    String((await api('people/41')).person.year),
  )
  assert.match(talk.turns.at(-1).text, /hôm qua bà có chia sẻ với cháu là bà bị chóng mặt/)
  await reply(talk, 'Đỡ nhiều rồi cháu.')
  const remembered = (await api('people/41')).memory
  const dizzy = remembered.items.find((r) => r.topic === 'dizzy')
  assert.deepEqual([dizzy.status, dizzy.callId, dizzy.history.length], ['improving', talk.id, 2])
  assert.match(remembered.calls[0].text, /đã đỡ/)
  const fix = { action: 'edit', id: dizzy.id, updated: dizzy.updated, status: 'resolved' }
  await api('people/41/memory', fix)
  await api('people/41/memory', fix, 409)
  await api('people/42/memory', fix, 409)
  token = admin
  await api('people/41/memory', fix, 403)
  token = doctor
  // Báo cáo: số liệu, lưu bản, sửa có kiểm phiên bản, quyền xem và báo cáo đầu ngày trên PostgreSQL.
  const { report } = await api('people/41')
  const dizzyRow = report.current.rows.find((r) => r.key === 'symptom:dizzy')
  assert.equal(Number(dizzyRow.week), 1)
  const source = await api('calls/' + dizzyRow.refs[0].callId)
  assert.equal(source.call.turns[dizzyRow.refs[0].turn - 1].text, dizzyRow.refs[0].quote)
  const made = await api('people/41/report', {})
  assert.equal((await api('people/41/report', {})).id, made.id)
  const draft = (await api('people/41')).report
  assert.equal(draft.saved.id, made.id)
  const change = {
    id: made.id,
    revision: draft.saved.data.revision || 0,
    action: 'edit',
    item: 'symptom:dizzy',
    text: 'Chóng mặt nhẹ, đã đỡ.',
  }
  const edited = await api('people/41/report/review', change)
  await api('people/41/report/review', change, 409)
  await api('people/42/report/review', { ...change, revision: edited.revision }, 404)
  await api('people/41/report/review', {
    id: made.id,
    revision: edited.revision,
    action: 'confirm',
  })
  const checked = (await api('people/41')).report
  assert.equal(checked.saved.status, 'confirmed')
  assert.deepEqual(
    checked.log.map((l) => l.action),
    ['confirm', 'edit'],
  )
  assert.equal((await api('people/41/reports/' + made.id)).id, made.id)
  await api('people/42/reports/' + made.id, null, 404)
  const { today } = await api('briefing')
  assert.equal(today.items.length, today.total)
  assert(today.items.every((p) => p.reasons.length))
  token = admin
  await api('briefing', null, 403)
  await api('people/41/reports/' + made.id, null, 403)
  await api('people/41/report', {}, 403)
  await api('people/41/report/review', { ...change, revision: 2 }, 403)
  assert.equal((await api('state?page=home')).briefing, undefined)
  token = doctor
  const live = await fetch(base + 'stream', { headers: { Authorization: 'Bearer ' + token } })
  const pushed = live.body.getReader()
  assert.match(Buffer.from((await pushed.read()).value).toString(), /data: \d+/)
  await pushed.cancel()
  assert(detail.notifications.some((e) => e.recipient.includes('Doctor B')))
  // PostgreSQL từ chối chữ trong cột refId BIGINT, SQLite thì không.
  const dispatched = await api('cases/' + a.caseId + '/dispatch-115', { note: 'Thử nghiệm' })
  assert.equal(dispatched.caseId, a.caseId)
  await api('operations/boost-staff', { addCount: 1 }, 403)
  token = admin
  const boosted = await api('operations/boost-staff', { addCount: 1, reason: 'Thử nghiệm' })
  token = doctor
  assert.equal(boosted.extraStaffOnDuty, 1)
  await sleep(2100)
  const jobs = (
    await db.query(
      "SELECT topic,refid,status FROM careloop.outbox WHERE topic IN ('emergency.dispatch_115','ops.staff_boost') ORDER BY id",
    )
  ).rows
  assert.deepEqual(
    jobs.map((j) => [j.topic, j.refid === null ? null : Number(j.refid), j.status]),
    [
      ['emergency.dispatch_115', a.caseId, 'dispatched'],
      ['ops.staff_boost', null, 'dispatched'],
    ],
  )
  const campaign = await api('vnpt/vncallbot/dispatch', {})
  assert.equal(campaign.mode, 'scheduled')
  // Chờ tới khi hàng đợi gọi xong, tối đa 8 giây, vì máy bận có thể chậm hơn.
  let dialed = 0
  for (let i = 0; i < 40 && !dialed; i++) {
    await sleep(200)
    const { rows } = await db.query(
      "SELECT COUNT(*) n FROM careloop.vnpt_logs WHERE action='dispatch_call'",
    )
    dialed = Number(rows[0].n)
  }
  assert(dialed > 0)
  if (process.argv.includes('--load')) {
    await db.query(`SET search_path TO careloop,public;
  INSERT INTO people(id,name,year,sex,med,daily,days,relative,lookup,pseudoId)
    SELECT n,'Demo '||n,1954,'Nữ','Demo',1,7,0,'demo '||n,'TEST-'||n FROM generate_series(61,10000) n;
  INSERT INTO calls(person,created,phase,turns) SELECT n%10000+1,1700000000000+n,'done','[]' FROM generate_series(1,100000) n;`)
    const times = {},
      start = performance.now()
    async function hit(kind, path, body, expected) {
      const ts = performance.now()
      const value = await api(path, body, expected)
      ;(times[kind] ??= []).push(performance.now() - ts)
      return value
    }
    const results = await Promise.allSettled(
      Array.from({ length: 1000 }, async (_, i) => {
        if (i % 5 === 0) {
          const c = await hit('start', 'calls', { person: 100 + i }, 201)
          const a = await hit('urgent', 'calls/' + c.id + '/turn', { text: '5', version: 1 })
          await hit('take', 'cases/' + a.caseId + '/take', {})
        } else if (i % 5 === 1) {
          const c = await hit('start', 'calls', { person: 100 + i }, 201)
          await hit('verify', 'calls/' + c.id + '/turn', { text: '1954', version: 1 })
          const answer = await hit('intent', 'calls/' + c.id + '/turn', {
            text: 'Dạo này ăn uống kém.',
            version: 3,
          })
          assert.equal(answer.phase, 'follow')
        } else if (i % 5 === 2) await hit('revision', 'revision')
        else await hit('page', 'state?page=history&index=' + ((i % 25) + 1))
      }),
    )
    const failures = results.filter((x) => x.status === 'rejected')
    console.log('PG + Redis, 1000 users', {
      ms: Math.round(performance.now() - start),
      failures: failures.length,
      latency: Object.fromEntries(
        Object.entries(times).map(([k, v]) => {
          v.sort((a, b) => a - b)
          return [k, { requests: v.length, p95: Math.round(v[Math.ceil(v.length * 0.95) - 1]) }]
        }),
      ),
    })
    if (failures.length) throw failures[0].reason
  }
  // Bác sĩ tạo hồ sơ, quản trị viên xem trạng thái dịch vụ và thời gian từng công đoạn.
  await api('services', null, 403)
  const fresh = {
    name: 'Lê Thị Thử',
    year: 1955,
    sex: 'Nữ',
    protocol: 'THA-v2.1',
    med: 'Amlodipin',
    daily: 1,
    dispensed: 30,
    days: 28,
  }
  const added = await api('people', fresh, 201)
  await api('people', fresh, 409)
  assert.equal((await api('people/' + added.id)).history12m, null)
  const ring = await api('calls', { person: added.id, ring: true }, 201)
  await api('calls/' + ring.id + '/turn', { text: '1955', version: 1 })
  token = admin
  await api('people', fresh, 403)
  await sleep(2500)
  const probed = (await api('services/all/test', {})).services
  const state = Object.fromEntries(probed.map((s) => [s.key, s.state]))
  assert.deepEqual(
    [state.database, state.rag, state.genai, state.stt],
    ['ok', 'ok', 'fallback', 'fallback'],
  )
  const { timing } = await api('services')
  assert(timing.stages.find((s) => s.key === 'db').count > 0, 'Chưa ghi thời gian vào PostgreSQL')
  await api('services/khongco/test', {}, 404)
  // Phiên thử nghiệm thực địa phải đọc được cuộc gọi và ghi lại đúng trên PostgreSQL.
  const join = { code: 'N07', ageGroup: '70-79', device: 'phone', noise: 'tv', consent: 'signed' }
  const trial = await api('field', { ...join, person: 57 }, 201)
  await api('field', { ...join, person: 58 }, 409)
  for (const task of ['auto', 'advice', 'barge']) {
    await api(`field/${trial.id}/start`, { task })
    const out = await api(`field/${trial.id}/finish`, { task, result: 'failed' })
    assert.equal(Boolean(out.tasks[task].call), task === 'auto')
  }
  const marks = { hear: 4, fast: 4, natural: 3, echo: 5, easy: 4, again: 4 }
  await api(`field/${trial.id}/rate`, marks)
  assert.equal((await api('field')).report.ratings.echo.mean, 5)
  await api(`field/${trial.id}/withdraw`, {})
  assert.equal((await api('field')).trials.length, 0)
  token = doctor
  const { rows } = await api('models')
  assert(rows.length > 1, 'Shadow Mode did not save to PostgreSQL')
  assert(rows.some((x) => x.status === 'urgent'))
  await api(`models/${rows[0].id}/label`, { label: 'other' })
  await api(`models/${rows[1].id}/remove`, {})
  const kept = (await api('models/export', {})).rows
  assert.deepEqual([kept.length, kept[0].intent], [1, 'other'])
  assert.equal((await api('models')).rows.length, rows.length - 1)
  token = admin
  assert.equal((await api('models')).rows, undefined)
  // Vết Agent lưu được trên PostgreSQL và ghi đúng lượt chạy qua hàng đợi.
  const traced = await api('agents')
  assert.equal(traced.agents.length, 10)
  assert(traced.sessions.some((s) => s.urgent))
  const saved = (await db.query('SELECT data FROM agent_runs')).rows.map((r) => r.data).join()
  assert.match(saved, /Xử lý qua hàng đợi/)
  assert.doesNotMatch(saved, /1954|ăn uống|Vẫn vậy/)
  token = doctor
  await api('agents', null, 403)
  token = doctor
  console.log('Shadow Mode on PostgreSQL passed')
  // PostgreSQL mất kết nối trong lúc một cuộc gọi đang diễn ra, rồi hoạt động lại.
  const cutoff = await api('calls', { person: 2 }, 201)
  const before = (await db.query('SELECT count(*)::int AS n FROM agent_runs')).rows[0].n
  const gone = new Promise((done) => db.on('error', done))
  await control.query(`ALTER DATABASE ${id} WITH ALLOW_CONNECTIONS false`)
  await control.query(
    'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()',
    [id],
  )
  await gone
  await api(`calls/${cutoff.id}/turn`, { text: '5', version: 1 }, 500)
  // Để qua ít nhất một nhịp ghi lịch sử trong lúc cơ sở dữ liệu còn hỏng.
  await new Promise((r) => setTimeout(r, 3000))
  await control.query(`ALTER DATABASE ${id} WITH ALLOW_CONNECTIONS true`)
  const resent = await api(`calls/${cutoff.id}/turn`, { text: '5', version: 1 })
  assert.equal(resent.priority, 0)
  db = new pg.Client({ connectionString: url.href })
  db.on('error', () => {})
  await db.connect()
  token = admin
  assert.equal((await api('agents/sync', {})).ok, true)
  const after = (await db.query('SELECT data FROM agent_runs ORDER BY at,seq')).rows
  // Mở phiên, lượt hỏng và lượt gửi lại đều còn trong lịch sử.
  assert(after.length >= before + 2, `${before} → ${after.length}`)
  assert(after.some((r) => r.data.includes('Lỗi, chưa lưu được lượt này')))
  token = doctor
  console.log('PostgreSQL outage and recovery passed')
  // Stop the AI worker without stopping the gateway or the emergency service.
  const ai = children[2]
  const stopped = once(ai, 'exit')
  ai.kill()
  await stopped
  await redis.del(id + ':worker')
  await api('vnpt/vncallbot/dispatch', {}, 503)
  const offline = await api('calls', { person: 1 }, 201)
  await api('calls/' + offline.id + '/turn', { text: '1954', version: 1 })
  const response = await api('calls/' + offline.id + '/turn', {
    text: 'Dạo này bác ăn uống kém.',
    version: 3,
  })
  assert.equal(response.phase, 'follow')
  assert.equal(response.turns.at(-1).decision.source, 'local')
  const emergency = await api('calls/' + offline.id + '/turn', { text: '5', version: 5 })
  assert.equal(emergency.priority, 0)
  console.log('Fallback with AI stopped passed')
  console.log('PostgreSQL, BullMQ, Redis, RBAC, roster, urgent escalation, mock campaign passed')
} finally {
  models.close()
  for (const proc of children) proc.kill()
  await Promise.all(
    children.map((p) => (p.exitCode === null && !p.signalCode ? once(p, 'exit') : null)),
  )
  await db.end()
  await admin.query('DROP DATABASE ' + id + ' WITH (FORCE)')
  await admin.end()
  const keys = await redis.keys(id + ':*')
  if (keys.length) await redis.del(...keys)
  redis.disconnect()
  rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createStore, escalate } from '../src/store.js'
import { createViews } from '../src/views.js'
import { createVnptEcosystem } from '../src/vnpt/ecosystem.js'
import { access } from '../src/security/access.js'
import { wav } from '../web/voice-client.js'

test('S4 uses current roster for primary, escalation and hotline exactly once', (t) => {
  const s = createStore(':memory:', false)
  t.after(() => s.db.close())
  s.updateGovernance({
    roster: {
      primaryDoctor: 'A',
      backupDoctor: 'B',
      healthStation: 'C',
      hospitalHotline: 'hotline-test',
    },
  })
  s.respond(s.start(1).id, '5', 1)
  escalate(s.db, Date.now() + 50000)
  escalate(s.db, Date.now() + 90000)
  const rows = s.db.prepare('SELECT * FROM notifications ORDER BY id').all()
  assert.deepEqual(
    rows.map((r) => r.recipient),
    ['A', s.profile(1).relativeName, 'B · C'],
  )
  assert.match(rows[1].message, /hotline-test/)
})
test('Restart keeps updated prescription and clinical profile', () => {
  const dir = mkdtempSync(join(tmpdir(), 'careloop04-')),
    file = join(dir, 'db')
  let s = createStore(file, false)
  try {
    s.applySmartReader(1, { med: 'Demo', daily: 2, dispensed: 77, days: 11, condition: 'mẫu' })
    const before = s.profile(1)
    s.db.close()
    s = createStore(file, false)
    assert.deepEqual(s.profile(1), before)
    assert.equal(
      s.db.prepare('SELECT dispensed FROM d2_clinical WHERE pseudoId=?').get(before.pseudoId)
        .dispensed,
      77,
    )
  } finally {
    s.db.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
  }
})
test('S1 keeps streak across 501 calls to others and paginates', (t) => {
  const s = createStore(':memory:', false)
  t.after(() => s.db.close())
  const v = createViews(s.db)
  s.noAnswer(s.start(1).id)
  const before = v.scheduledPerson(1)
  s.db.exec(
    "WITH RECURSIVE nums(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM nums WHERE n<501) INSERT INTO calls(person,created,phase,turns) SELECT 2,unixepoch()*1000,'done','[]' FROM nums",
  )
  const after = v.scheduledPerson(1)
  assert.equal(after.missedStreak, 1)
  assert.equal(after.dueAt, before.dueAt)
  assert.equal(v.schedule(2).items.length, 30)
})
test('HIS pulls paginated records and rolls back invalid batches', async (t) => {
  const s = createStore(':memory:', false)
  t.after(() => s.db.close())
  let calls = 0
  const vnpt = createVnptEcosystem(
    { VNPT_HIS_URL: 'https://example.invalid', VNPT_HIS_API_KEY: 'test' },
    async () => {
      calls++
      return Response.json({
        items: [
          {
            pseudoId: s.profile(calls).pseudoId,
            med: 'D',
            days: 10,
            dispensed: 55,
            elapsedDays: 2,
            daily: 1,
          },
        ],
        nextCursor: calls === 1 ? 'two' : null,
      })
    },
  )
  const { rows } = await vnpt.pullFromHis()
  assert.equal(s.importHis(rows), 2)
  assert.throws(() =>
    s.importHis([
      { ...rows[0], days: 20 },
      { ...rows[1], daily: -1 },
    ]),
  )
  assert.equal(s.profile(1).days, 10)
})
test('Callbot batches all scheduled people, never masks a live service error', async () => {
  const list = Array.from({ length: 207 }, (_, i) => ({ personId: i + 1 }))
  const credentials = {
    VNPT_VNCALLBOT_URL: 'https://example.invalid',
    VNPT_VNCALLBOT_TOKEN: 'test',
  }
  const sizes = []
  const api = createVnptEcosystem(credentials, async (u, options) => {
    const n = JSON.parse(options.body).calls.length
    sizes.push(n)
    return Response.json({ queuedCalls: n })
  })
  assert.equal((await api.dispatchVnCallbotCampaign(list)).queuedCalls, 207)
  assert.deepEqual(sizes, [100, 100, 7])
  const bad = createVnptEcosystem(credentials, async () => new Response('', { status: 503 }))
  await assert.rejects(bad.dispatchVnCallbotCampaign(list), { status: 502 })
})
test('No anonymous API access, passwordless roles stay on loopback sample data', () => {
  const roles = ['doctor', 'admin', 'patient']
  for (const env of [{ BIND_HOST: '0.0.0.0' }, { CARELOOP_SECURE: '1' }, { DATABASE_URL: 'x' }])
    for (const role of roles)
      assert.throws(() => access(env).login({ role }, 'loopback'), { status: 401 })
  const a = access({})
  assert.throws(() => a.authorize({ headers: {} }, 'cases:read'), { status: 401 })
  for (const role of roles) {
    assert.equal(a.login({ role }, 'loopback').role, role)
    assert.throws(() => a.login({ role }, '10.0.0.5'), { status: 401 })
  }
  assert.throws(() => a.login({ role: 'device_gateway' }, 'loopback'), { status: 401 })
  for (const role of ['dieu-duong', undefined, 'constructor'])
    assert.throws(() => a.login({ role }, 'loopback'), { status: 403 })
  const { token } = a.login({ role: 'admin' }, 'loopback')
  assert.throws(
    () => a.authorize({ headers: { authorization: 'Bearer ' + token } }, 'governance:write'),
    { status: 403 },
  )
  // CARELOOP_LOCAL_DEMO=1 chỉ cho phép chọn vai trò nhanh trên loopback khi không bật CARELOOP_SECURE=1 / BIND_HOST công khai
  const demo = access({ CARELOOP_LOCAL_DEMO: '1', VNPT_TTS_ACCESS_TOKEN: 'tok' })
  assert.equal(demo.localDemo, true)
  assert.equal(demo.login({ role: 'doctor' }, '127.0.0.1').role, 'doctor')
  assert.throws(() => demo.login({ role: 'doctor' }, '10.0.0.5'), { status: 401 })
  assert.equal(access({ CARELOOP_LOCAL_DEMO: '1', BIND_HOST: '0.0.0.0' }).localDemo, false)
  assert.equal(access({ CARELOOP_LOCAL_DEMO: '1', CARELOOP_SECURE: '1' }).localDemo, false)
})
test('D3 round-trips submitted PCM. Patient opt-out prevents sealing.', (t) => {
  const s = createStore(':memory:', false)
  t.after(() => s.db.close())
  const audio = Buffer.from(wav(new Float32Array(4100).fill(0.125)))
  // Hai người khác nhau, vì cùng người báo lại cùng vấn đề thì dùng chung một ca.
  for (const [consent, id] of [
    [1, 1],
    [0, 2],
  ]) {
    s.db.prepare('UPDATE d1_identity SET consentAudio=? WHERE id=?').run(consent, id)
    const c = s.start(id)
    s.respond(c.id, String(s.profile(id).year), 1)
    const a = s.respond(c.id, '5', 3, null, null, audio)
    const clip = createViews(s.db).timeline(a.caseId).item.audioClip
    if (consent) {
      assert.equal(clip.origin, 'microphone')
      assert.deepEqual(s.openAudioClip(clip.clipId), audio)
    } else assert.equal(clip, null)
  }
})

test('Text-only emergency never creates a synthetic recording', (t) => {
  const s = createStore(':memory:', false)
  t.after(() => s.db.close())
  const c = s.start(1)
  const a = s.respond(c.id, '5', 1)
  assert.equal(createViews(s.db).timeline(a.caseId).item.audioClip, null)
})

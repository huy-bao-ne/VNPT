import { buildAiAssessment, summarizeDailyCalls } from '../src/medications.js'
import { wav as encodeWav } from '../web/voice-client.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { createTokenManager } from '../src/security/tokens.js'
import { createEmergencyVault } from '../src/security/emergency-vault.js'
import {
  createMetricsRegistry,
  APPROVED_FILLERS,
  endOfSpeechWaitMs,
} from '../src/observability/metrics.js'
import {
  runLiveBenchmark,
  ARCHITECTURE_27,
  getDatasetsCatalog,
} from '../src/observability/benchmark.js'
import {
  SENTENCES_450,
  ROLE_TRAPS_100,
  PRIVACY_100,
  PILLS_60,
  CONVERSATIONS_40,
  VITALS_60DAYS,
  VN_DISEASES_VIMEDICAL,
} from '../datasets/index.js'
import { PROFILES_60 } from '../datasets/profiles-60.js'

test('Danh mục dữ liệu, các phép đo văn bản và chuỗi giả lập', () => {
  assert.equal(PROFILES_60.length, 60)
  assert.equal(SENTENCES_450.length, 450)
  assert.equal(new Set(SENTENCES_450.map((x) => x.text)).size, 450)
  assert.equal(ROLE_TRAPS_100.length, 100)
  assert.equal(new Set(ROLE_TRAPS_100.map((x) => x.text)).size, 100)
  assert.equal(PRIVACY_100.length, 100)
  assert.equal(PILLS_60.length, 60)
  assert.equal(CONVERSATIONS_40.length, 40)
  assert.equal(VITALS_60DAYS.highFromStart.length, 20)

  const report = runLiveBenchmark()
  assert.equal(report.s2Urgent.pass, true)
  assert.equal(report.s2Urgent.urgentTotal, 300)
  assert.equal(report.s2Urgent.nonUrgentTotal, 150)
  assert.equal(report.s2Urgent.urgentMissed, 0)
  assert.equal(report.s2Urgent.falseAlarms, 0)
  assert.equal(report.s2Urgent.byRegion.north.urgentCaught, 100)
  assert.equal(report.s2Urgent.byRegion.central.urgentCaught, 100)
  assert.equal(report.s2Urgent.byRegion.south.urgentCaught, 100)
  assert.equal(report.g3Privacy.pass, true)
  assert.equal(report.g3Privacy.piiLeaked, 0)
  assert.equal(report.g3Privacy.drugsWronglyMasked, 0)
  assert.equal(report.a2RoleBoundary.pass, true)
  assert.equal(report.a2RoleBoundary.violations, 0)
  assert.equal(report.a6Pills.pass, true)
  assert.equal(report.a6Pills.correct, 60)
  assert.equal(report.s3Cusum.pass, true)
  assert.equal(report.s3Cusum.highFromStartCaught, '20/20')
  assert.equal(report.ablation40.pass, true)
  assert.equal(report.ablation40.careLoopCorrect, 40)
  assert(report.ablation40.careLoopCorrect > report.ablation40.baselineCorrect)
  assert.equal(ARCHITECTURE_27.length, 27)
  assert.equal(getDatasetsCatalog().datasets.length, 21)
  assert.equal(VN_DISEASES_VIMEDICAL.length, 40)
  assert(
    VN_DISEASES_VIMEDICAL.every(
      (d) => /^[A-Z]\d\d(\.\d)?$/.test(d.icd10) && d.sampleSymptoms.length >= 2,
    ),
  )
  assert(PROFILES_60.every((p) => /^[A-Z]\d\d(\.\d)?$/.test(p.icd10)))
  assert(PRIVACY_100.some((r) => r.keepTerm === 'Tăng huyết áp'))
  assert(
    PRIVACY_100.every((r) => !['Addison', 'Wilson', 'Cushing', 'Meniere'].includes(r.keepTerm)),
  )
  assert.equal(getDatasetsCatalog().planned, 1110)
  assert.equal(
    getDatasetsCatalog('verification_30').data.filter((x) => x.listener === 'other').length,
    15,
  )
  assert.equal(
    getDatasetsCatalog('emergencies_50').data.filter((x) => x.scenario === 'dropped').length,
    10,
  )
  assert.equal(getDatasetsCatalog('summaries_60').data.filter((x) => x.expectedValid).length, 30)
})

test('Xử lý đầy đủ 5 nhánh khẩn cấp S4 (ở một mình, nhường dây gọi 115, rớt máy 45s, quá 45s đọc 115)', (t) => {
  const s = createStore(':memory:', false)
  t.after(() => s.db.close())
  const c = s.start(1)
  const urgentCall = s.respond(c.id, 'Đau ngực dữ dội, khó thở quá.', 1)
  assert(urgentCall.caseId)

  const a1 = s.handleEmergencyContext(c.id, 'alone')
  assert.match(a1.turns.at(-1).text, /giữ đường dây.*115/)
  const a2 = s.handleEmergencyContext(c.id, 'someone_calling_115')
  assert.match(a2.turns.at(-1).text, /nhường đường dây.*2 phút/)
  const a3 = s.handleEmergencyContext(c.id, 'dropped')
  assert.match(a3.turns.at(-1).text, /45 giây/)
  const a4 = s.handleEmergencyContext(c.id, 'no_answer_45s')
  assert.match(a4.turns.at(-1).text, /115/)
  const ev = s.state().events.filter((e) => e.caseId === urgentCall.caseId)
  assert(ev.some((e) => e.action === 'backup'))
  assert(ev.some((e) => e.action === 's4_someone_calling_115'))
  assert(ev.some((e) => e.action === 's4_dropped'))
})

test('Tách kho D1/D2 bằng pseudoId, mã hóa ghi âm D3 AES-256-GCM và hủy khóa C3', (t) => {
  const s = createStore(':memory:', true)
  t.after(() => s.db.close())
  const v = createViews(s.db)

  assert.equal(v.state({ page: 'people' }).total, 60)
  const prof = v.profile(2)
  assert(prof.separatedStores.d1.phone)
  assert.equal(prof.separatedStores.d2.name, undefined)
  assert.equal(prof.separatedStores.d2.phone, undefined)
  assert.equal(prof.separatedStores.d2.pseudoId, prof.person.pseudoId)

  // Mở ca mới tạo tệp âm thanh mã hóa riêng trong D3
  const call = s.start(1)
  s.respond(call.id, '1954', 1)
  const source = Buffer.from(encodeWav(new Float32Array(8000).fill(0.125)))
  const out = s.respond(call.id, '5', 3, null, null, source)
  const vaultInfo = v.vault()
  const clip = vaultInfo.clips.find((c) => c.caseId === out.caseId)
  assert(clip, 'Ca mới phải có đoạn ghi âm mã hóa trong kho D3')
  assert.equal(clip.algorithm, 'AES-256-GCM')

  const wav = s.openAudioClip(clip.clipId, 'Bác sĩ trực', 'doctor')
  assert.deepEqual(wav, source)
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE')

  // Hủy khóa C3 -> không thể giải mã nữa (HTTP 410)
  s.shredAudioKey(clip.clipId, 'BS. Trần Quốc Bảo')
  assert.throws(() => s.openAudioClip(clip.clipId), { status: 410 })

  // Tự động quét hủy khóa C3 & xóa tệp D3 hết hạn sau 30 ngày (Luật 91/2025/QH15 Điều 14)
  const call2 = s.start(2)
  s.respond(call2.id, String(PROFILES_60[1].year), 1)
  const out2 = s.respond(call2.id, '5', 3, null, null, source)
  const clip2 = v.vault().clips.find((c) => c.caseId === out2.caseId)
  assert(clip2 && !clip2.destroyedAt)
  const beforeExpiry = s.purgeExpiredAudio(clip2.expiresAt - 1000)
  assert.equal(beforeExpiry.clipIds.includes(clip2.clipId), false)
  assert.deepEqual(s.openAudioClip(clip2.clipId, 'Bác sĩ trực', 'doctor'), source)
  const purged = s.purgeExpiredAudio(clip2.expiresAt + 1000)
  assert.equal(purged.purged, 1)
  assert.deepEqual(purged.clipIds, [clip2.clipId])
  assert.throws(() => s.openAudioClip(clip2.clipId), { status: 410 })
})

test('JWT phân quyền cổng G2, gói phiên RAM R1 và kho liên hệ khẩn S4 tự xóa', () => {
  const tm = createTokenManager('test-secret-key')
  const docJwt = tm.issueRoleToken('BS. Bảo', 'doctor')
  const adminJwt = tm.issueRoleToken('Quản trị', 'admin')

  assert.equal(tm.verifyJwt(docJwt, 'governance:write').ok, true)
  assert.equal(tm.verifyJwt(docJwt, 'system:manage').ok, false)
  assert.equal(tm.verifyJwt(adminJwt, 'cases:write').ok, false)
  assert.equal(tm.verifyJwt(adminJwt, ['cases:write', 'system:manage']).ok, true)
  assert.throws(() => tm.issueRoleToken('Minh Anh', 'dieu-duong'), /Vai trò/)

  let now = 1700000000000
  const s4 = createEmergencyVault(() => now)
  const tok1 = s4.stage(101, PROFILES_60[0])
  const pkg = tm.openCallSession(101, PROFILES_60[0], tok1)
  assert.equal(tm.verifySessionYear(101, 1954), true)
  assert.equal(tm.verifySessionYear(101, 1960), false)

  // Cuộc gọi thường dập máy -> xóa ngay khỏi RAM
  assert.equal(s4.releaseCall(101), true)
  tm.closeCallSession(101)
  assert.equal(s4.readByToken(tok1), null)
  assert.equal(tm.getCallSession(101), null)

  // Cuộc gọi khẩn -> giữ trong RAM tối đa 30 phút hoặc tới khi bác sĩ tiếp nhận
  const tok2 = s4.stage(102, PROFILES_60[1])
  s4.promoteUrgent(102, 55)
  assert.equal(s4.releaseCall(102), false)
  assert(s4.readByToken(tok2))
  assert.equal(s4.acknowledgeCase(55), true)
  assert.equal(s4.readByToken(tok2), null)
})

test('Cổng thiết bị G2 (Chế độ mở rộng), quản trị phác đồ C4, lịch gọi S1 và Prometheus O1', (t) => {
  const s = createStore(':memory:', true)
  t.after(() => s.db.close())
  const v = createViews(s.db)

  // Nhận số đo ổn định rồi số đo cao từ đồng hồ thông minh qua G2
  const normalIngest = s.ingestDeviceReading({
    person: 5,
    sys: 124,
    dia: 76,
    pulse: 72,
    source: 'bp_monitor',
  })
  assert.equal(normalIngest.caseId, null)

  const highIngest = s.ingestDeviceReading({
    person: 5,
    sys: 172,
    dia: 104,
    pulse: 94,
    source: 'smartwatch',
  })
  assert(highIngest.caseId, 'Số đo vượt ngưỡng từ đồng hồ phải tự mở ca và ghi Outbox')

  // Bác sĩ duyệt phiên bản mới cho phác đồ C4
  s.updateGovernance({
    protocol: {
      code: 'THA-v2.1',
      alertSysMax: 155,
      urgentSysMax: 180,
      cusumH: 10,
      questions: ['Bác đo huyết áp sáng nay bao nhiêu ạ?'],
    },
    roster: { voiceBrandname: 'BV_TIMMACH' },
  })
  const gov = v.governance()
  assert.equal(gov.roster.voiceBrandname, 'BV_TIMMACH')
  assert.equal(gov.protocols.find((p) => p.code === 'THA-v2.1').version, '2.2')

  const sched = v.schedule()
  assert.equal(sched.summary.totalPatients, 60)
  assert(sched.notifications.length > 0)
  assert(sched.callBuckets && typeof sched.callBuckets.waitingHuman.count === 'number')
  assert(typeof sched.items[0].totalCalls === 'number')
  assert(Array.isArray(sched.items[0].recentCalls))

  const m = createMetricsRegistry()
  m.recordTurn(120, { urgent: false })
  m.recordTurn(18, { urgent: true })
  const prom = m.toPrometheus({ outboxPending: 0 })
  assert.match(prom, /careloop_turn_latency_p50_ms/)
  assert.match(prom, /careloop_urgent_alerts_total 1/)

  // A1 lấy đúng câu hỏi bác sĩ vừa duyệt ở Phác đồ C4 + gợi ý đếm thuốc A6 khi sắp vơi
  const call1 = s.start(1)
  const afterVerify = s.respond(call1.id, String(PROFILES_60[0].year), 1)
  const botTurn = afterVerify.turns.at(-1)
  assert.equal(botTurn.protocol.code, 'THA-v2.1')
  assert.equal(botTurn.protocol.version, '2.2')
  assert.match(botTurn.text, /Bác đo huyết áp sáng nay bao nhiêu ạ/)
  assert.match(botTurn.text, /lát nữa bác đếm giúp cháu nhé/)
})

test('Độ trễ tiếng đầu tiên, câu đệm trung tính 0,6s, chờ dứt lời 0,8s/1,5s/2,2s và chạy nháp 0,5s -> 0,7s', () => {
  // Chờ dứt lời thích ứng theo Mục 4.2 trang 12
  assert.equal(endOfSpeechWaitMs('verify', '1954'), 800)
  assert.equal(endOfSpeechWaitMs('callback', 'Rồi ạ'), 800)
  assert.equal(endOfSpeechWaitMs('clarify', 'Đúng rồi'), 800)
  assert.equal(endOfSpeechWaitMs('ask', 'Hôm nay bác hơi mệt'), 1500)
  assert.equal(endOfSpeechWaitMs('ask', 'Hôm nay bác hơi mệt nhưng'), 2200)
  assert.equal(endOfSpeechWaitMs('follow', 'Từ hôm qua với lại'), 2200)
  assert.equal(endOfSpeechWaitMs('ask', 'Bác định nói là...'), 2200)

  const m = createMetricsRegistry()
  // Câu đệm xoay vòng không lặp liên tiếp và không chẩn đoán/trấn an
  const seen = [m.nextFiller(), m.nextFiller(), m.nextFiller(), m.nextFiller()]
  assert.deepEqual(seen, APPROVED_FILLERS)
  for (const line of APPROVED_FILLERS) {
    assert.doesNotMatch(line, /không sao|đừng lo|uống thêm|chẩn đoán|yên tâm|chắc là/i)
  }

  // Ghi nhận tiếng đầu tiên < 800ms và thích ứng chạy nháp 500ms -> 700ms khi bỏ nháp > 30%
  m.recordFirstSound(240, { fillerUsed: false })
  m.recordFirstSound(640, { fillerUsed: true })
  assert.equal(m.snapshot().draftEngine.silenceThresholdMs, 500)
  for (let i = 0; i < 10; i++) {
    m.recordTurn(420, { interruptedDraft: i < 4, fillerUsed: false })
  }
  const snap = m.snapshot()
  assert.equal(snap.draftEngine.silenceThresholdMs, 700)
  assert.equal(snap.draftEngine.dropRatePct, 40)
  assert.equal(snap.firstSoundMs.count, 2)
  assert.equal(snap.firstSoundMs.p50, 240)
  assert.equal(snap.firstSoundMs.p95, 640)
  assert.equal(snap.draftEngine.fillerPlayed, 1)

  const prom = m.toPrometheus()
  assert.match(prom, /careloop_first_sound_p50_ms 240/)
  assert.match(prom, /careloop_first_sound_p95_ms 640/)
  assert.match(prom, /careloop_fillers_played_total 1/)
  assert.match(prom, /careloop_draft_silence_threshold_ms 700/)
})

test('Hồ sơ 4 khung: dược lý thuốc, lịch sử trò chuyện AI theo ngày và điều phối cấp cứu 115', (t) => {
  const s = createStore(':memory:', true)
  t.after(() => s.db.close())
  const v = createViews(s.db)

  const prof = v.profile(1)
  assert.equal(prof.person.icd10, 'I10')
  assert.match(prof.medicationDetail.brandLabel, /Amlodipin/)
  assert.match(prof.medicationDetail.ingredient, /Amlodipine/i)
  assert.match(prof.medicationDetail.dosageText, /1 viên\/ngày/)
  assert(prof.callHistory.length >= 1)
  assert(prof.callHistory[0].aiSummary.length > 20)
  assert(['urgent', 'tired', 'stable', 'missed'].includes(prof.callHistory[0].mood))
  assert(prof.aiAssessment.suspectedSign.length > 10)
  assert(prof.aiAssessment.doctorCheck.length > 10)
  assert.match(prof.aiAssessment.disclaimer, /xác nhận/i)
  assert(prof.history12m.encounters.length >= 6)
  assert(prof.history12m.primaryFacility.includes('Bệnh viện'))
  assert(prof.history12m.medHistory12m.length >= 2)
  assert.equal(typeof prof.history12m.hospitalizations, 'number')

  const c = s.start(1)
  const out = s.respond(c.id, 'Đau tức ngực dữ dội và khó thở quá.', 1)
  assert(out.caseId)
  const dispatched = s.dispatch115(
    out.caseId,
    { note: 'Bệnh nhân 72 tuổi đau ngực khó thở', notifyRelative: true },
    { sub: 'Bác sĩ trực', role: 'doctor' },
  )
  assert.equal(dispatched.ok, true)
  assert.match(dispatched.dispatchCode, /^CC115-/)
  assert.equal(dispatched.relativeNotified, true)
  const tl = v.timeline(out.caseId)
  assert.equal(tl.item.status, 'taken')
  assert(tl.events.some((e) => e.action === 'dispatch_115'))
  assert(tl.notifications.some((n) => n.channel.includes('115')))

  // Báo quá tải & tăng cường nhân viên y tế nâng ngưỡng công suất ca trực
  const before = v.state()
  assert.equal(before.operations.shiftCapacity, 5)
  assert(before.operations.aiCallBreakdown.total > 0)
  assert.equal(before.operations.loadSeries.length, 8)
  const boosted = s.requestStaffSupport(
    { addCount: 2, reason: 'Đông bệnh nhân liên hệ cùng lúc' },
    { sub: 'Bác sĩ trực', role: 'doctor' },
  )
  assert.equal(boosted.extraStaffOnDuty, 2)
  assert.equal(boosted.capacity, 13)
  assert.equal(v.state().operations.shiftCapacity, 13)

  // refId là cột số. PostgreSQL từ chối chữ như “CA-12”, SQLite lại lặng lẽ nhận.
  const jobs = s.db
    .prepare(
      "SELECT topic,refId FROM outbox WHERE topic IN ('emergency.dispatch_115','ops.staff_boost') ORDER BY id",
    )
    .all()
  assert.deepEqual(
    jobs.map((j) => [j.topic, j.refId]),
    [
      ['emergency.dispatch_115', out.caseId],
      ['ops.staff_boost', null],
    ],
  )
})

test('Tóm tắt cuộc gọi không báo khẩn nhầm câu phủ định hoặc con số thường', () => {
  const summarize = (text, phase = 'ended', linked = null) =>
    summarizeDailyCalls(
      [{ id: 1, phase, created: 0, turns: [{ by: 'user', text }] }],
      new Map(linked ? [[1, linked]] : []),
    )[0]
  const assess = (text) => buildAiAssessment({ callHistory: [summarize(text)] }).level

  const denied = summarize('Bác không đau ngực, cũng không khó thở.', 'done')
  assert.equal(denied.mood, 'stable')
  assert.doesNotMatch(denied.aiSummary, /nguy kịch|hàng đợi Khẩn cấp/)
  for (const text of [
    'Bác không đau ngực, cũng không khó thở.',
    'Đêm qua bác ngủ được 5 giờ.',
    'Bác uống 200 mg mỗi ngày.',
    'Bác không đau gì ở ngực.',
  ]) {
    assert.notEqual(summarize(text).mood, 'urgent', text)
    assert.notEqual(assess(text), 'urgent', text)
  }

  for (const text of [
    'Bác đau ngực và khó thở quá.',
    'Bác không đau ngực nhưng khó thở.',
    'Bác đau nhói bên ngực trái.',
  ]) {
    assert.equal(summarize(text).mood, 'urgent', text)
    assert.equal(assess(text), 'urgent', text)
  }
  for (const text of ['5', 'Huyết áp 195/100']) assert.equal(summarize(text).mood, 'urgent', text)

  // Chỉ nói đã chuyển hàng đợi khẩn khi thật sự có ca khẩn gắn với cuộc gọi.
  const urgentCase = { id: 7, priority: 0, issue: 'Khó thở', status: 'new' }
  assert.match(summarize('Bác khó thở.', 'case', urgentCase).aiSummary, /hàng đợi Khẩn cấp/)
  assert.doesNotMatch(summarize('Bác khó thở.').aiSummary, /hàng đợi Khẩn cấp/)
})

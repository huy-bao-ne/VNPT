import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { createTokenManager } from '../src/security/tokens.js'
import { createEmergencyVault } from '../src/security/emergency-vault.js'
import { createMetricsRegistry } from '../src/observability/metrics.js'
import { runLiveBenchmark, ARCHITECTURE_27 } from '../src/observability/benchmark.js'
import { SENTENCES_450 } from '../datasets/sentences-450.js'
import { PROFILES_60 } from '../datasets/profiles-60.js'

test('Bộ dữ liệu chuẩn đủ 450 câu 3 miền (300 khẩn, 150 không khẩn) và 60 hồ sơ mạn tính', () => {
  assert.equal(PROFILES_60.length, 60)
  assert.equal(SENTENCES_450.length, 450)
  const report = runLiveBenchmark()
  assert.equal(report.s2Urgent.urgentTotal, 300)
  assert.equal(report.s2Urgent.nonUrgentTotal, 150)
  assert.equal(report.s2Urgent.urgentMissed, 0)
  assert.equal(report.s2Urgent.falseAlarms, 0)
  assert.equal(report.s2Urgent.byRegion.north.urgentCaught, 100)
  assert.equal(report.s2Urgent.byRegion.central.urgentCaught, 100)
  assert.equal(report.s2Urgent.byRegion.south.urgentCaught, 100)
  assert.equal(report.g3Privacy.piiLeaked, 0)
  assert.equal(report.g3Privacy.drugsWronglyMasked, 0)
  assert.equal(ARCHITECTURE_27.length, 27)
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
  const out = s.respond(call.id, '5', 1)
  const vaultInfo = v.vault()
  const clip = vaultInfo.clips.find((c) => c.caseId === out.caseId)
  assert(clip, 'Ca mới phải có đoạn ghi âm mã hóa trong kho D3')
  assert.equal(clip.algorithm, 'AES-256-GCM')

  const wav = s.openAudioClip(clip.clipId, 'ĐD. Minh Anh', 'nurse')
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE')

  // Hủy khóa C3 (Crypto-shredding OpenBao) -> không thể giải mã nữa (HTTP 410)
  s.shredAudioKey(clip.clipId, 'BS. Trần Quốc Bảo')
  assert.throws(() => s.openAudioClip(clip.clipId), { status: 410 })
})

test('JWT phân quyền cổng G2, gói phiên RAM R1 và kho liên hệ khẩn S4 tự xóa', () => {
  const tm = createTokenManager('test-secret-key')
  const nurseJwt = tm.issueRoleToken('Minh Anh', 'nurse')
  const docJwt = tm.issueRoleToken('BS. Bảo', 'doctor')

  assert.equal(tm.verifyJwt(nurseJwt, 'cases:write').ok, true)
  assert.equal(tm.verifyJwt(nurseJwt, 'governance:write').ok, false)
  assert.equal(tm.verifyJwt(docJwt, 'governance:write').ok, true)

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

  // Cuộc gọi khẩn -> giữ trong RAM tối đa 30 phút hoặc tới khi điều dưỡng tiếp nhận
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

  const m = createMetricsRegistry()
  m.recordTurn(120, { urgent: false })
  m.recordTurn(18, { urgent: true })
  const prom = m.toPrometheus({ outboxPending: 0 })
  assert.match(prom, /careloop_turn_latency_p50_ms/)
  assert.match(prom, /careloop_urgent_alerts_total 1/)
})

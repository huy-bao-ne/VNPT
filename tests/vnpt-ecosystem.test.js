import test from 'node:test'
import assert from 'node:assert/strict'
import { createVnptEcosystem, parseSmartReaderPrescription } from '../src/vnpt/ecosystem.js'
import { chat } from '../src/assistant.js'
import { createStore, people } from '../src/store.js'
import { createViews } from '../src/views.js'

test('VNPT SmartReader trích xuất đơn thuốc giấy và cập nhật kho D2 / A6', async (t) => {
  const s = createStore(':memory:', true)
  t.after(() => s.db.close())
  const v = createViews(s.db)

  const parsed = parseSmartReaderPrescription(
    'KHOA NỘI TIẾT - VNPT HIS\nChẩn đoán: Đái tháo đường típ 2\n1. Metformin 850mg - SL: 60 viên - Uống 2 viên/ngày\nHẹn tái khám sau: 5 ngày',
  )
  assert.equal(parsed.med, 'Metformin')
  assert.equal(parsed.dispensed, 60)
  assert.equal(parsed.daily, 2)
  assert.equal(parsed.days, 5)

  const vnpt = createVnptEcosystem({})
  const out = await vnpt.scanPrescription(vnpt.samples[2].rawText)
  const applied = s.applySmartReader(3, out, out.mode)
  assert.equal(applied.person.med, 'Metformin')
  assert.equal(applied.person.elapsedDays, 0)
  assert.equal(v.vnptOverview().counts.smartReaderScans, 1)
})

test('VNPT GenAI gửi đúng header xác thực VNPT và chỉ trả nhãn ý định JSON', async (t) => {
  const s = createStore(':memory:', false)
  t.after(() => s.db.close())
  let sent
  const vnpt = createVnptEcosystem(
    {
      VNPT_GENAI_URL: 'https://api.idg.vnpt.vn/genai/v1/chat/completions',
      VNPT_GENAI_TOKEN_ID: 'gid',
      VNPT_GENAI_TOKEN_KEY: 'gkey',
      VNPT_GENAI_ACCESS_TOKEN: 'Bearer gtok',
    },
    async (url, opts) => {
      sent = { url, ...opts }
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ intent: 'appointment' }) } }],
      })
    },
  )

  const c0 = s.start(1)
  const c1 = s.respond(c0.id, '1954', 1)
  const decision = await chat(
    c1,
    people[0],
    'bác bận không đi khám được',
    null,
    fetch,
    vnpt.invokeGenAi,
  )
  assert.equal(decision.source, 'vnpt_genai')
  assert.equal(decision.intent, 'appointment')
  assert.equal(sent.headers['Token-id'], 'gid')
  assert.equal(sent.headers['Token-key'], 'gkey')
  assert.equal(sent.headers.Authorization, 'Bearer gtok')
})

test('VNPT HIS đẩy phiếu tóm tắt A4, vnCallbot nhận lô S1 và đủ 7 sản phẩm nền tảng VNPT', async (t) => {
  const s = createStore(':memory:', true)
  t.after(() => s.db.close())
  const v = createViews(s.db)
  const vnpt = createVnptEcosystem({
    VNPT_VOICE_BRANDNAME: 'BV_NGOAITRU',
    VNPT_CLOUD_REGION: 'vn-hcm-tier3',
  })

  const matrix = vnpt.servicesMatrix('BV_NGOAITRU')
  assert.equal(matrix.length, 7)
  assert(matrix.some((x) => x.code === 'VNPT SmartVoice'))
  assert(matrix.some((x) => x.code === 'VNPT GenAI'))
  assert(matrix.some((x) => x.code === 'VNPT SmartReader'))
  assert(matrix.some((x) => x.code === 'VNPT HIS'))
  assert(matrix.some((x) => x.code === 'VNPT Voice Brandname'))
  assert(matrix.some((x) => x.code === 'VNPT vnCallbot'))
  assert(matrix.some((x) => x.code === 'VNPT Cloud Tier III & S3'))

  const firstCase = v.state({ page: 'cases' }).cases[0]
  const tl = v.timeline(firstCase.id)
  const pushed = await vnpt.pushSummaryToHis(tl.item, tl.person, tl.item.summary)
  assert.match(pushed.receiptId, /^HIS-/)
  assert.equal(pushed.payload.patientPseudoId, tl.person.pseudoId)
  s.recordVnptEvent(
    'VNPT HIS',
    'push_a4_summary',
    pushed.receiptId,
    pushed.mode,
    'Đẩy A4',
    firstCase.id,
  )

  const sched = v.schedule()
  const campaign = await vnpt.dispatchVnCallbotCampaign(sched.items, 'BV_NGOAITRU')
  assert.match(campaign.campaignId, /^VNCB-/)
  assert.equal(campaign.brandname, 'BV_NGOAITRU')
  assert.equal(campaign.queuedCalls, sched.items.length)
  s.recordVnptEvent(
    'VNPT vnCallbot',
    'dispatch_campaign',
    campaign.campaignId,
    campaign.mode,
    'Đẩy lô S1',
  )

  const ov = v.vnptOverview()
  assert.equal(ov.counts.hisSyncs, 1)
  assert.equal(ov.counts.vnCallbotRuns, 1)
})

test('tokenReadiness phản ánh trung thực SmartReader, eKYC, SmartBot và không lộ khóa', () => {
  const secretEnv = {
    VNPT_SMARTREADER_TOKEN_ID: 'sr-id-secret',
    VNPT_SMARTREADER_TOKEN_KEY: 'sr-key-secret',
    VNPT_SMARTREADER_ACCESS_TOKEN: 'sr-tok-secret',
    VNPT_EKYC_URL: 'https://api.idg.vnpt.vn/ekyc/v1',
    VNPT_EKYC_TOKEN_ID: 'ekyc-id-secret',
    VNPT_EKYC_TOKEN_KEY: 'ekyc-key-secret',
    VNPT_EKYC_ACCESS_TOKEN: 'ekyc-tok-secret',
    VNPT_SMARTBOT_TOKEN_ID: 'sb-id-only',
  }
  const readiness = createVnptEcosystem(secretEnv).tokenReadiness()
  assert.equal(readiness.smartReader.state, 'configured_tokens')
  assert.equal(readiness.smartReader.hasUrl, false)
  assert.deepEqual(readiness.smartReader.missing, [])
  assert.equal(readiness.ekyc.state, 'live_url')
  assert.equal(readiness.ekyc.hasUrl, true)
  assert.equal(readiness.smartBot.state, 'partial')
  assert.deepEqual(readiness.smartBot.missing, ['TOKEN_KEY', 'ACCESS_TOKEN'])
  assert.doesNotMatch(JSON.stringify(readiness), /secret|sb-id-only/)
})

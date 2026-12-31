import test from 'node:test'
import assert from 'node:assert/strict'
import { createVnptEcosystem, parseSmartReaderPrescription } from '../src/vnpt/ecosystem.js'
import { createVnptEkyc, decodeBase64Image } from '../src/vnpt/ekyc.js'
import { createVnptSmartBot } from '../src/vnpt/smartbot.js'
import { greeting, question, lowMedQuestion, callback } from '../src/dialogue.js'
import { APPROVED_FILLERS } from '../src/observability/metrics.js'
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

test('VNPT eKYC tải ảnh, kiểm tra liveness, che số CCCD và đối chiếu hồ sơ', async () => {
  const pngDataUrl =
    'data:image/png;base64,' + Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]).toString('base64')
  const decoded = decodeBase64Image(pngDataUrl)
  assert.equal(decoded.contentType, 'image/png')
  assert.throws(() => decodeBase64Image('data:text/plain;base64,aGk='), { status: 400 })

  const called = []
  const ekyc = createVnptEkyc(
    {
      VNPT_EKYC_TOKEN_ID: 'eid',
      VNPT_EKYC_TOKEN_KEY: 'ekey',
      VNPT_EKYC_ACCESS_TOKEN: 'etok',
    },
    async (url) => {
      called.push(String(url))
      if (String(url).endsWith('/file-service/v1/addFile')) {
        return Response.json({
          message: 'IDG-00000000',
          logID: 'log-up',
          object: { hash: 'idg-hash-1', storageType: 'IDG01', uploadedDate: '2026-12-30' },
        })
      }
      if (String(url).endsWith('/ai/v1/card/liveness')) {
        return Response.json({
          message: 'IDG-00000000',
          dataSign: 'sig-1',
          logID: 'log-live',
          object: { liveness: 'success', liveness_msg: 'Giấy tờ thật', fake_liveness: false },
        })
      }
      if (String(url).endsWith('/ai/v1/ocr/id')) {
        return Response.json({
          message: 'IDG-00000000',
          dataSign: 'sig-2',
          object: { name: 'NGUYỄN THỊ LAN', birth_day: '12/05/1954', id: '079154001234' },
        })
      }
      if (String(url).endsWith('/ai/v1/face/liveness')) {
        return Response.json({
          message: 'IDG-00000000',
          object: { liveness: 'success', liveness_msg: 'Người thật', is_eye_open: 'yes' },
        })
      }
      return Response.json({
        message: 'IDG-00000000',
        object: { msg: 'MATCH', prob: 98.42 },
      })
    },
  )

  const out = await ekyc.verify({
    front: decoded,
    back: decoded,
    face: decoded,
    person: { id: 1, pseudoId: 'PS-0001', name: 'Nguyễn Thị Lan', year: 1954 },
  })
  assert.equal(out.mode, 'vnpt_ekyc_live')
  assert.equal(out.cardLiveness.ok, true)
  assert.equal(out.cardLiveness.signed, true)
  assert.equal(out.ocr.idMasked, '********1234')
  assert.doesNotMatch(JSON.stringify(out), /079154001234/)
  assert.equal(out.profileMatch.verified, true)
  assert.equal(out.faceCompare.match, true)
  assert.equal(called.length, 7)
})

test('VNPT SmartBot luôn che danh tính G3 trước khi gửi và hỗ trợ SSE', async () => {
  let sentBody
  const bot = createVnptSmartBot(
    {
      VNPT_SMARTBOT_TOKEN_ID: 'sbid',
      VNPT_SMARTBOT_TOKEN_KEY: 'sbkey',
      VNPT_SMARTBOT_ACCESS_TOKEN: 'sbtok',
      VNPT_SMARTBOT_BOT_ID: 'bot-careloop',
    },
    async (_url, opts) => {
      sentBody = JSON.parse(opts.body)
      return new Response(
        'data: {"object":{"sb":{"intent_name":"appointment","card_data":[{"text":"Bác có lịch tái khám thứ Sáu."}]}}}\n\n',
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      )
    },
  )

  const out = await bot.converse({
    text: 'Bác Nguyễn Thị Lan số 0912345678 muốn hỏi lịch khám',
    person: { name: 'Nguyễn Thị Lan', med: 'Amlodipin' },
  })
  assert.equal(out.ok, true)
  assert.doesNotMatch(sentBody.text, /Nguyễn Thị Lan|0912345678/)
  assert.equal(out.intent, 'appointment')
  assert.match(out.reply, /tái khám/)

  const noBotId = createVnptSmartBot({
    VNPT_SMARTBOT_TOKEN_ID: 'a',
    VNPT_SMARTBOT_TOKEN_KEY: 'b',
    VNPT_SMARTBOT_ACCESS_TOKEN: 'c',
  })
  await assert.rejects(noBotId.converse({ text: 'xin chào' }), { status: 422 })
})

test('Tuân thủ Mục 6.2: lời thoại điện thoại không bao giờ hỏi tiền, OTP hay số giấy tờ', () => {
  const forbidden =
    /\b(?:otp|cccd|cmnd|can cuoc|chung minh|chuyen tien|chuyen khoan|so tai khoan|so giay to)\b/i
  const prompts = [greeting, question, lowMedQuestion('Amlodipin'), callback, ...APPROVED_FILLERS]
  for (const line of prompts) {
    assert.doesNotMatch(line, forbidden)
  }
  const vnpt = createVnptEcosystem({})
  const brand = vnpt.servicesMatrix('BV_NGOAITRU').find((s) => s.code === 'VNPT Voice Brandname')
  assert.match(brand.sovereign, /không bao giờ hỏi tiền, OTP hay số giấy tờ/i)
})

// Lớp tích hợp 7 dịch vụ nền tảng VNPT theo Hình 5 (Mục 3.2 & 4.2 của đề xuất CareLoop):
// 1. VNPT SmartVoice (G1 - STT v3 / TTS v2)
// 2. VNPT GenAI (A2 Hội thoại / A4 Tóm tắt)
// 3. VNPT SmartReader (OCR sổ khám và đơn thuốc giấy -> cập nhật A6 / D2)
// 4. VNPT HIS (Đồng bộ lịch hẹn, đơn thuốc và đẩy phiếu tóm tắt A4 về bệnh án điện tử)
// 5. VNPT Voice Brandname (Hiển thị tên cơ sở y tế trên mạng VinaPhone chống giả mạo)
// 6. VNPT vnCallbot (Tùy chọn giao quay số và chiến dịch gọi nhắc S1)
// 7. VNPT Cloud Tier III & Object Storage S3 (Hạ tầng GPU + kho ghi âm D3 chủ quyền tại Việt Nam)

import { createGuard } from './guard.js'
import { bytes, fault, refusal, REFUSED } from '../voice.js'
import { normalize } from '../dialogue.js'
import { createVnptEkyc } from './ekyc.js'
import { createVnptSmartBot } from './smartbot.js'

import { PRESCRIPTIONS } from '../../datasets/index.js'
export const PAPER_PRESCRIPTION_SAMPLES = PRESCRIPTIONS

import { tokenDays } from './token-info.js'

const KNOWN_DRUGS = [
  'Amlodipin',
  'Losartan',
  'Metformin',
  'Furosemid',
  'Bisoprolol',
  'Perindopril',
  'Gliclazid',
  'Valsartan',
  'Atorvastatin',
  'Spironolacton',
  'Empagliflozin',
  'Budesonid',
  'Tiotropium',
]

// Phân tích văn bản đơn thuốc trả về từ VNPT SmartReader OCR thành dữ liệu có cấu trúc cho A6/D2.
export function parseSmartReaderPrescription(rawText) {
  const text = String(rawText || '').trim()
  if (!text || text.length < 10) {
    const err = new Error('Nội dung đơn thuốc quá ngắn để SmartReader trích xuất.')
    err.status = 400
    throw err
  }
  const norm = normalize(text)
  const meds = KNOWN_DRUGS.filter((d) => new RegExp('\\b' + normalize(d) + '\\b').test(norm))
  const med = meds.length === 1 ? meds[0] : null
  const qtyMatch = norm.match(/(?:sl|so luong|cap|tong)[:\s]*(\d{1,4})\s*vien/)
  const dailyMatch = norm.match(/\b(\d{1,3})\s*vien\s*(?:\/|moi )?\s*ngay/)
  const daysMatch = norm.match(/(?:tai kham|hen kham|lich hen)[^0-9]{0,20}(\d{1,3})\s*ngay/)
  const diagMatch = text.match(/Chẩn đoán\s*:\s*([^\n]+)/i)

  const dispensed = Number(qtyMatch?.[1]),
    daily = Number(dailyMatch?.[1]),
    days = Number(daysMatch?.[1])
  if (
    !med ||
    !(dispensed > 0 && dispensed <= 180 && daily > 0 && daily <= 6 && days > 0 && days <= 60) ||
    norm.match(/\b\d+\s*vien\s*(?:\/|moi )?\s*ngay/g)?.length !== 1
  ) {
    throw Object.assign(
      Error(
        'Cần một thuốc nhận diện được, số lượng cấp, số viên mỗi ngày và ngày tái khám rõ ràng. Chưa cập nhật hồ sơ.',
      ),
      { status: 422 },
    )
  }
  const condition = diagMatch ? diagMatch[1].trim().slice(0, 80) : null

  return {
    med,
    dispensed,
    daily,
    days,
    condition,
    confidence: null,
    engine: 'VNPT SmartReader OCR',
  }
}

function unavailable(service) {
  return Object.assign(
    new Error(service + ' chưa xác nhận thành công. Kiểm tra kết nối và quyền truy cập.'),
    { status: 502 },
  )
}
async function reject(response, name) {
  const code = await refusal(response)
  throw Object.assign(unavailable(name), REFUSED[code] ? { message: REFUSED[code] } : {}, { code })
}
export function createVnptEcosystem(env = {}, request = fetch) {
  const has = (...keys) => keys.every((k) => Boolean(env[k]?.trim()))
  const missingOf = (prefix) =>
    ['TOKEN_ID', 'TOKEN_KEY', 'ACCESS_TOKEN'].filter((k) => !env[prefix + k]?.trim())

  const config = {
    smartVoiceStt: has('VNPT_STT_TOKEN_ID', 'VNPT_STT_TOKEN_KEY', 'VNPT_STT_ACCESS_TOKEN'),
    smartVoiceTts: has('VNPT_TTS_TOKEN_ID', 'VNPT_TTS_TOKEN_KEY', 'VNPT_TTS_ACCESS_TOKEN'),
    genAi: has(
      'VNPT_GENAI_URL',
      'VNPT_GENAI_TOKEN_ID',
      'VNPT_GENAI_TOKEN_KEY',
      'VNPT_GENAI_ACCESS_TOKEN',
    ),
    smartReaderTokens: has(
      'VNPT_SMARTREADER_TOKEN_ID',
      'VNPT_SMARTREADER_TOKEN_KEY',
      'VNPT_SMARTREADER_ACCESS_TOKEN',
    ),
    smartReader: has(
      'VNPT_SMARTREADER_URL',
      'VNPT_SMARTREADER_TOKEN_ID',
      'VNPT_SMARTREADER_TOKEN_KEY',
      'VNPT_SMARTREADER_ACCESS_TOKEN',
    ),
    ekycTokens: has('VNPT_EKYC_TOKEN_ID', 'VNPT_EKYC_TOKEN_KEY', 'VNPT_EKYC_ACCESS_TOKEN'),
    ekyc: has('VNPT_EKYC_TOKEN_ID', 'VNPT_EKYC_TOKEN_KEY', 'VNPT_EKYC_ACCESS_TOKEN'),
    smartBotTokens: has(
      'VNPT_SMARTBOT_TOKEN_ID',
      'VNPT_SMARTBOT_TOKEN_KEY',
      'VNPT_SMARTBOT_ACCESS_TOKEN',
    ),
    smartBot: has(
      'VNPT_SMARTBOT_BOT_ID',
      'VNPT_SMARTBOT_TOKEN_ID',
      'VNPT_SMARTBOT_TOKEN_KEY',
      'VNPT_SMARTBOT_ACCESS_TOKEN',
    ),
    his: has('VNPT_HIS_URL', 'VNPT_HIS_API_KEY'),
    vnCallbot: has('VNPT_VNCALLBOT_URL', 'VNPT_VNCALLBOT_TOKEN'),
    cloudRegion: env.VNPT_CLOUD_REGION?.trim() || 'vn-hcm-tier3',
    s3Endpoint: env.VNPT_S3_ENDPOINT?.trim() || 'https://s3.vnptcloud.vn',
    s3Bucket: env.VNPT_S3_BUCKET?.trim() || 'careloop-d3-audio-encrypted',
    voiceBrandname: env.VNPT_VOICE_BRANDNAME?.trim() || 'BV_NGOAITRU',
  }

  function tokenStatus(prefix, urlKey, extraReady = false) {
    const missing = missingOf(prefix)
    const hasUrl = (urlKey && Boolean(env[urlKey]?.trim())) || extraReady
    const remainingDays = tokenDays(env[prefix + 'ACCESS_TOKEN'])
    const state =
      missing.length === 0
        ? hasUrl
          ? 'live_url'
          : 'configured_tokens'
        : missing.length === 3
          ? 'missing'
          : 'partial'
    return { state, missing, hasUrl, remainingDays }
  }

  const ekycClient = createVnptEkyc(env, request)
  const smartBotClient = createVnptSmartBot(env, request)

  function tokenReadiness() {
    return {
      smartReader: {
        ...tokenStatus('VNPT_SMARTREADER_', 'VNPT_SMARTREADER_URL'),
        imageOcr: config.smartReaderTokens,
      },
      ekyc: tokenStatus('VNPT_EKYC_', 'VNPT_EKYC_URL', ekycClient.configured),
      smartBot: {
        ...tokenStatus('VNPT_SMARTBOT_', null, smartBotClient.hasBotId),
        hasBotId: smartBotClient.hasBotId,
      },
      genAi: tokenStatus('VNPT_GENAI_', 'VNPT_GENAI_URL'),
    }
  }

  // Kiểm tra xác thực thật tới VNPT IDG file-service bằng bộ khóa SmartReader
  async function uploadSample(samplePngBuffer) {
    if (!config.smartReaderTokens)
      throw Object.assign(new Error('Chưa cấu hình đầy đủ 3 khóa VNPT SmartReader.'), {
        status: 503,
      })
    const fd = new FormData()
    fd.append('file', new Blob([samplePngBuffer], { type: 'image/png' }), 'prescription-check.png')
    fd.append('title', 'prescription-check')
    fd.append('description', 'careloop-smartreader-check')
    const headers = vnptHeaders('VNPT_SMARTREADER_')
    delete headers['Content-Type']
    const res = await request('https://api.idg.vnpt.vn/file-service/v1/addFile', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers,
      body: fd,
    })
    if (!res.ok) await reject(res, 'VNPT SmartReader file-service')
    const json = await res.json().catch(() => null)
    if (json?.message !== 'IDG-00000000' || !json?.object?.hash)
      throw unavailable('VNPT SmartReader file-service')
    return json.object.hash
  }

  const readSample = (buffer, options) => readerGuard.call(() => readOnce(buffer), options)
  async function readOnce(buffer) {
    try {
      const hash = await uploadSample(buffer)
      const session = crypto.randomUUID().replaceAll('-', '').slice(0, 12).match(/../g).join('-')
      const res = await request('https://api.idg.vnpt.vn/rpa-service/aidigdoc/v1/ocr/scan', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
        headers: vnptHeaders('VNPT_SMARTREADER_'),
        body: JSON.stringify({
          file_hash: hash,
          file_type: 'image',
          token: crypto.randomUUID(),
          client_session: session + '-' + Date.now(),
          details: false,
        }),
      })
      if (!res.ok) await reject(res, 'SmartReader OCR')
      const json = JSON.parse((await bytes(res, 512 * 1024)).toString())
      const pages = json.object?.phrases
      if (json.message !== 'IDG-00000000' || !Array.isArray(pages))
        throw unavailable('SmartReader OCR')
      const text = pages
        .flat()
        .filter((t) => typeof t === 'string' && t.trim())
        .join('\n')
        .trim()
      if (!text || text.length > 3000) throw unavailable('SmartReader OCR')
      return { text }
    } catch (e) {
      if (e.status) throw e
      throw Object.assign(unavailable('SmartReader OCR'), {
        code: e.name === 'TimeoutError' ? 'timeout' : 'error',
      })
    }
  }

  function vnptHeaders(prefix) {
    const token = env[prefix + 'ACCESS_TOKEN']?.trim().replace(/^Bearer\s+/i, '')
    return {
      'Content-Type': 'application/json',
      'Token-id': env[prefix + 'TOKEN_ID']?.trim(),
      'Token-key': env[prefix + 'TOKEN_KEY']?.trim(),
      Authorization: 'Bearer ' + token,
    }
  }

  // VNPT GenAI adapter cho phân loại ý định A2 hoặc kiểm tra ngữ cảnh A3 theo JSON Schema.
  // askGenAi báo rõ lý do lỗi để theo dõi dịch vụ, invokeGenAi trả null để nơi gọi dùng phương án dự phòng.
  const invokeGenAi = (args) => askGenAi(args).catch(() => null)
  const genAiGuard = createGuard('genai')
  const readerGuard = createGuard('smartreader')
  async function askGenAi(args) {
    if (!config.genAi) throw fault(503, 'Chưa cấu hình VNPT GenAI.')
    return genAiGuard.call(() => askOnce(args), { force: args.force })
  }
  async function askOnce({ messages, schemaName, schema, maxTokens = 64, timeout = 1800 }) {
    const response = await request(env.VNPT_GENAI_URL.trim(), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
      headers: vnptHeaders('VNPT_GENAI_'),
      body: JSON.stringify({
        model: env.VNPT_GENAI_MODEL?.trim() || 'vnpt-genai-healthcare-vn',
        temperature: 0,
        stream: false,
        max_tokens: maxTokens,
        response_format: {
          type: 'json_schema',
          json_schema: { name: schemaName, strict: true, schema },
        },
        messages,
      }),
    })
    if (!response.ok) await reject(response, 'VNPT GenAI')
    const data = await response.json()
    const raw = data?.choices?.[0]?.message?.content
    if (!raw) throw fault(502, 'VNPT GenAI chưa trả về nội dung.', 'error')
    return JSON.parse(raw)
  }

  // VNPT SmartReader adapter: gọi API OCR VNPT nếu đã cấu hình, ngược lại dùng bộ trích xuất mẫu nội bộ.
  async function scanPrescription(rawText) {
    if (config.smartReader) {
      try {
        const res = await request(env.VNPT_SMARTREADER_URL.trim(), {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
          headers: vnptHeaders('VNPT_SMARTREADER_'),
          body: JSON.stringify({ document_type: 'medical_prescription', text: rawText }),
        })
        if (res.ok) {
          const out = await res.json()
          const ocrText = out?.object?.text?.trim()
          if (!ocrText) throw unavailable('SmartReader')
          return { ...parseSmartReaderPrescription(ocrText), mode: 'vnpt_live_api' }
        }
      } catch {}
      throw unavailable('SmartReader')
    }
    return { ...parseSmartReaderPrescription(rawText), mode: 'vnpt_sandbox' }
  }

  // VNPT HIS adapter: đẩy phiếu tóm tắt A4 (gắn câu gốc) về bệnh án ngoại trú.
  async function pushSummaryToHis(caseItem, person, summaryLines) {
    const payload = {
      sourceSystem: 'CareLoop-VNPT',
      hospitalFacility: config.voiceBrandname,
      patientPseudoId: person.pseudoId,
      patientCode: 'NB-' + String(person.id).padStart(4, '0'),
      caseCode: 'CA-' + String(caseItem.id).padStart(4, '0'),
      issue: caseItem.issue,
      priority: caseItem.priority,
      status: caseItem.status,
      verifiedSummary: summaryLines,
      syncedAt: new Date().toISOString(),
    }
    let mode = 'vnpt_his_sandbox'
    let receiptId = `HIS-${Date.now().toString(36).toUpperCase()}-${caseItem.id}`
    if (config.his) {
      try {
        const res = await request(env.VNPT_HIS_URL.trim() + '/outpatient/summaries', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(6000),
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': env.VNPT_HIS_API_KEY.trim(),
          },
          body: JSON.stringify(payload),
        })
        if (res.ok) {
          const data = await res.json().catch(() => ({}))
          if (typeof data.receiptId === 'string' && data.receiptId) {
            receiptId = data.receiptId
            mode = 'vnpt_his_live'
          }
        }
      } catch {}
    }
    if (config.his && mode !== 'vnpt_his_live') throw unavailable('VNPT HIS')
    return { receiptId, mode, payload }
  }

  // The hospital gateway must implement the CareLoop contract documented in deploy/README.md.
  async function pullFromHis() {
    if (!config.his) return { mode: 'vnpt_his_sandbox', rows: [] }
    try {
      const rows = []
      let cursor = ''
      const seen = new Set()
      do {
        if (seen.has(cursor) || seen.size >= 500) throw unavailable('VNPT HIS')
        seen.add(cursor)
        const url = new URL(env.VNPT_HIS_URL.trim().replace(/\/$/, '') + '/outpatient/appointments')
        if (cursor) url.searchParams.set('cursor', cursor)
        const res = await request(url, {
          redirect: 'error',
          headers: { 'X-API-Key': env.VNPT_HIS_API_KEY.trim() },
          signal: AbortSignal.timeout(6000),
        })
        if (!res.ok) throw unavailable('VNPT HIS')
        const data = await res.json()
        if (!Array.isArray(data.items) || rows.length + data.items.length > 50000)
          throw unavailable('VNPT HIS')
        rows.push(...data.items)
        cursor = data.nextCursor || ''
      } while (cursor)
      return { mode: 'vnpt_his_live', rows }
    } catch {
      throw unavailable('VNPT HIS')
    }
  }

  async function dispatchVnCallbotCampaign(items, brandname, id) {
    const campaignId = id || 'VNCB-' + crypto.randomUUID()
    const batch = items.map((it) => ({
      pseudoId: it.pseudoId,
      personId: it.personId,
      voiceBrandname: brandname || config.voiceBrandname,
      cadence: it.cadenceLabel,
      reason: it.nextAction,
      dueAt: it.dueAt,
    }))
    const mode = config.vnCallbot ? 'vncallbot_live' : 'vncallbot_sandbox'
    if (config.vnCallbot) {
      for (let i = 0; i < batch.length; i += 100) {
        const key = campaignId + '-' + i / 100
        try {
          const res = await request(env.VNPT_VNCALLBOT_URL.trim() + '/campaigns', {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(6000),
            headers: {
              'Content-Type': 'application/json',
              Authorization: 'Bearer ' + env.VNPT_VNCALLBOT_TOKEN.trim(),
              'Idempotency-Key': key,
            },
            body: JSON.stringify({
              campaignId: key,
              brandname: brandname || config.voiceBrandname,
              calls: batch.slice(i, i + 100),
            }),
          })
          if (!res.ok) throw Error()
          const data = await res.json()
          if (data.queuedCalls !== Math.min(100, batch.length - i)) throw Error()
        } catch {
          throw unavailable('vnCallbot, lô ' + (i / 100 + 1))
        }
      }
    }
    return {
      campaignId,
      mode,
      brandname: brandname || config.voiceBrandname,
      queuedCalls: batch.length,
      batch,
    }
  }

  // Integration URLs can contain credentials in their path or query string.
  function endpointLabel(value, fallback) {
    if (!value?.trim()) return fallback
    try {
      const u = new URL(value)
      if (['https:', 'http:'].includes(u.protocol)) return u.origin
    } catch {}
    return 'Kiểm tra địa chỉ dịch vụ'
  }
  function servicesMatrix(rosterBrandname) {
    return [
      {
        code: 'VNPT SmartVoice',
        layer: 'Nghe & nói tiếng Việt (G1)',
        role: 'STT v3 (WAV 16kHz, save-log=false) và TTS v2 (cache LRU, miền ic-smartvoice.vnpt.vn / idg-obs.vnpt.vn)',
        connected: config.smartVoiceStt || config.smartVoiceTts,
        endpoint: 'api.idg.vnpt.vn/stt-service/v3 · tts-service/v2',
        sovereign: 'Dữ liệu âm thanh xử lý trong nước',
      },
      {
        code: 'VNPT GenAI',
        layer: 'Mô hình ngôn ngữ (A2)',
        role: 'Phân loại ý định chọn nhánh câu đã duyệt (dự phòng Qwen3 trên VNPT Cloud GPU)',
        connected: config.genAi,
        endpoint: endpointLabel(env.VNPT_GENAI_URL, 'VNPT GenAI API / VNPT Cloud GPU Qwen3'),
        sovereign: 'Che danh tính G3 trước khi gửi mô hình',
      },
      {
        code: 'VNPT SmartReader',
        layer: 'OCR đơn thuốc & sổ khám giấy',
        role: 'Đọc ảnh đơn mẫu. Nhân viên đối chiếu trước khi cập nhật hồ sơ.',
        connected: config.smartReaderTokens,
        endpoint: 'api.idg.vnpt.vn · OCR ảnh mẫu',
        sovereign: 'Chuẩn hóa đơn giấy ngoại trú tiếng Việt',
      },
      {
        code: 'VNPT HIS',
        layer: 'Hồ sơ bệnh án điện tử (400+ BV)',
        role: 'Đồng bộ lịch hẹn & đơn thuốc từ VNPT HIS, trả phiếu tóm tắt A4 đã đối chiếu về hồ sơ khám',
        connected: config.his,
        endpoint: endpointLabel(env.VNPT_HIS_URL, 'Cổng tích hợp VNPT HIS (HL7 / REST)'),
        sovereign: 'Bác sĩ không phải nhập liệu hai lần',
      },
      {
        code: 'VNPT Voice Brandname',
        layer: 'Đường gọi hiển thị tên (VinaPhone)',
        role: `Hiện tên "${rosterBrandname || config.voiceBrandname}" thay cho số lạ để người cao tuổi yên tâm nghe máy`,
        connected: false,
        endpoint: `VinaPhone SIP / Voice Brandname (${rosterBrandname || config.voiceBrandname})`,
        sovereign: 'Chống giả mạo Mục 6.2 · không bao giờ hỏi tiền, OTP hay số giấy tờ',
      },
      {
        code: 'VNPT vnCallbot',
        layer: 'Quay số & chiến dịch gọi nhắc (S1)',
        role: 'Nhận danh sách gọi định kỳ 2 cuộc/tuần hoặc 1 cuộc/tuần và tự động gọi nhắc 4 bậc',
        connected: config.vnCallbot,
        endpoint: endpointLabel(env.VNPT_VNCALLBOT_URL, 'VNPT vnCallbot Campaign API'),
        sovereign: 'Hợp tác trực tiếp hạ tầng thoại VNPT',
      },
      {
        code: 'VNPT Cloud Tier III & S3',
        layer: 'Hạ tầng chủ quyền (D1, D2, D3, GPU)',
        role: `8 trung tâm dữ liệu Tier III tại Việt Nam (${config.cloudRegion}), kho ghi âm AES-256-GCM chuẩn S3 (${config.s3Bucket})`,
        connected: false,
        endpoint: endpointLabel(config.s3Endpoint, 'VNPT Cloud S3'),
        sovereign: 'D3 lưu tệp mã hóa trên ổ đĩa máy chủ',
      },
    ]
  }

  return {
    config,
    ekyc: ekycClient,
    smartBot: smartBotClient,
    guards: () => ({
      smartbot: smartBotClient.guard(),
      genai: genAiGuard.info(),
      smartreader: readerGuard.info(),
    }),
    invokeGenAi,
    askGenAi,
    scanPrescription,
    readSample,
    pushSummaryToHis,
    pullFromHis,
    dispatchVnCallbotCampaign,
    servicesMatrix,
    tokenReadiness,
    samples: PAPER_PRESCRIPTION_SAMPLES,
  }
}

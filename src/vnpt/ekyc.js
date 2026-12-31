// Tích hợp trực tiếp VNPT eKYC (https://api.idg.vnpt.vn):
// 1. POST /file-service/v1/addFile   -> Tải ảnh tạm lên kho IDG lấy hash
// 2. POST /ai/v1/card/liveness       -> Chống giả mạo giấy tờ (màn hình/photocopy)
// 3. POST /ai/v1/ocr/id              -> Bóc tách thông tin CCCD/CMND (che số CCCD trước khi trả về)
// 4. POST /ai/v1/face/liveness       -> Chống giả mạo chân dung (ISO 30107-3)
// 5. POST /ai/v1/face/compare        -> Đối chiếu 1:1 chân dung với ảnh giấy tờ
import { randomUUID } from 'node:crypto'
import { fault, refusal, REFUSED } from '../voice.js'
import { normalize } from '../dialogue.js'

const BASE = 'https://api.idg.vnpt.vn'
const MAX_IMG_BYTES = 5 * 1024 * 1024

function maskIdNumber(raw) {
  const s = String(raw || '').replace(/\s+/g, '')
  if (!s) return null
  if (s.length <= 4) return '****'
  return '*'.repeat(s.length - 4) + s.slice(-4)
}

export function decodeBase64Image(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) throw fault(400, 'Thiếu dữ liệu ảnh đầu vào.')
  const m = dataUrl.trim().match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/)
  if (!m) throw fault(400, 'Chỉ chấp nhận ảnh PNG, JPEG hoặc WebP dạng base64.')
  const contentType = m[1]
  const buf = Buffer.from(m[2], 'base64')
  if (!buf.length || buf.length > MAX_IMG_BYTES) throw fault(413, 'Ảnh vượt quá giới hạn 5 MB.')
  return { buffer: buf, contentType, ext: contentType.split('/')[1] }
}

export function createVnptEkyc(env = {}, request = fetch) {
  const id = env.VNPT_EKYC_TOKEN_ID?.trim()
  const key = env.VNPT_EKYC_TOKEN_KEY?.trim()
  const token = env.VNPT_EKYC_ACCESS_TOKEN?.trim().replace(/^Bearer(?:\s+|$)/i, '')
  const configured = Boolean(id && key && token)
  const baseUrl = (env.VNPT_EKYC_URL?.trim() || BASE).replace(/\/$/, '')

  function authHeaders(extra = {}) {
    if (!configured) throw fault(503, 'Chưa cấu hình đầy đủ 3 khóa VNPT eKYC trong .env.')
    return {
      'Token-id': id,
      'Token-key': key,
      Authorization: 'Bearer ' + token,
      ...extra,
    }
  }

  async function uploadFile(buffer, filename = 'document.png', contentType = 'image/png') {
    if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_IMG_BYTES)
      throw fault(400, 'Tệp ảnh không hợp lệ hoặc quá 5 MB.')
    const fd = new FormData()
    fd.append('file', new Blob([buffer], { type: contentType }), filename)
    fd.append('title', filename.replace(/\.[^.]+$/, ''))
    fd.append('description', 'careloop-ekyc')
    const r = await request(baseUrl + '/file-service/v1/addFile', {
      method: 'POST',
      headers: authHeaders(),
      body: fd,
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    })
    if (!r.ok) {
      const code = await refusal(r)
      throw fault(502, REFUSED[code] || 'VNPT eKYC không tiếp nhận tệp ảnh (file-service).', code)
    }
    const json = await r.json().catch(() => null)
    if (json?.message !== 'IDG-00000000' || !json?.object?.hash)
      throw fault(502, 'VNPT eKYC không tiếp nhận tệp ảnh (file-service).')
    return {
      hash: json.object.hash,
      storageType: json.object.storageType || 'IDG01',
      uploadedDate: json.object.uploadedDate || null,
      logID: json.logID || null,
    }
  }

  async function postJson(path, body) {
    const r = await request(baseUrl + path, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    })
    const json = await r.json().catch(() => null)
    return { status: r.status, ok: r.ok, json }
  }

  async function checkCardLiveness(hash, sessionId) {
    const { status, ok, json } = await postJson('/ai/v1/card/liveness', {
      img: hash,
      client_session: sessionId,
      token: sessionId,
    })
    const obj = json?.object || {}
    return {
      ok: ok && json?.message === 'IDG-00000000',
      httpStatus: status,
      liveness: obj.liveness || (ok ? 'checked' : 'unverified'),
      livenessMsg: obj.liveness_msg || json?.message || 'Đã kiểm tra liveness giấy tờ',
      fakeLiveness: obj.fake_liveness ?? null,
      signed: Boolean(json?.dataSign),
      logID: json?.logID || null,
    }
  }

  async function ocrIdCard(frontHash, backHash, sessionId) {
    const { status, ok, json } = await postJson('/ai/v1/ocr/id', {
      img_front: frontHash,
      img_back: backHash || frontHash,
      client_session: sessionId,
      type: -1,
      validate_postcode: true,
      token: sessionId,
    })
    const obj = json?.object || {}
    return {
      ok: ok && json?.message === 'IDG-00000000',
      httpStatus: status,
      name: obj.name || null,
      birthDay: obj.birth_day || null,
      idMasked: maskIdNumber(obj.id),
      cardType: obj.card_type || null,
      recentLocation: obj.recent_location || null,
      message: json?.message || (ok ? 'IDG-00000000' : 'Ảnh không phải CCCD/CMND hợp lệ'),
      signed: Boolean(json?.dataSign),
      logID: json?.logID || null,
    }
  }

  async function checkFaceLiveness(faceHash, sessionId) {
    const { status, ok, json } = await postJson('/ai/v1/face/liveness', {
      img: faceHash,
      client_session: sessionId,
      token: sessionId,
    })
    const obj = json?.object || {}
    return {
      ok: ok && json?.message === 'IDG-00000000',
      httpStatus: status,
      liveness: obj.liveness || (ok ? 'checked' : 'unverified'),
      livenessMsg: obj.liveness_msg || json?.message || 'Chưa nhận diện được khuôn mặt',
      isEyeOpen: obj.is_eye_open ?? null,
      signed: Boolean(json?.dataSign),
      logID: json?.logID || null,
    }
  }

  async function compareFace(frontHash, faceHash, sessionId) {
    const { status, ok, json } = await postJson('/ai/v1/face/compare', {
      img_front: frontHash,
      img_face: faceHash,
      client_session: sessionId,
      token: sessionId,
    })
    const obj = json?.object || {}
    return {
      ok: ok && json?.message === 'IDG-00000000',
      httpStatus: status,
      match: obj.msg === 'MATCH',
      prob: typeof obj.prob === 'number' ? Math.round(obj.prob * 100) / 100 : null,
      msg: obj.msg || json?.message || 'Không đối chiếu được khuôn mặt',
      signed: Boolean(json?.dataSign),
      logID: json?.logID || null,
    }
  }

  async function verify({ front, back, face, person }) {
    const t0 = Date.now()
    const sessionId = 'careloop-' + randomUUID().slice(0, 12)
    const frontUp = await uploadFile(front.buffer, 'front.' + front.ext, front.contentType)
    const cardLiveness = await checkCardLiveness(frontUp.hash, sessionId)

    let ocr = null
    if (back) {
      const backUp = await uploadFile(back.buffer, 'back.' + back.ext, back.contentType)
      ocr = await ocrIdCard(frontUp.hash, backUp.hash, sessionId)
    }

    let faceLiveness = null
    let faceCompare = null
    if (face) {
      const faceUp = await uploadFile(face.buffer, 'face.' + face.ext, face.contentType)
      ;[faceLiveness, faceCompare] = await Promise.all([
        checkFaceLiveness(faceUp.hash, sessionId),
        compareFace(frontUp.hash, faceUp.hash, sessionId),
      ])
    }

    let profileMatch = null
    if (person && ocr?.ok) {
      const sameName = ocr.name ? normalize(ocr.name) === normalize(person.name) : false
      const sameYear = ocr.birthDay ? String(ocr.birthDay).includes(String(person.year)) : false
      profileMatch = {
        personId: person.id,
        pseudoId: person.pseudoId,
        sameName,
        sameYear,
        verified: sameName && sameYear,
      }
    }

    return {
      mode: 'vnpt_ekyc_live',
      sessionId,
      ms: Date.now() - t0,
      upload: {
        storageType: frontUp.storageType,
        uploadedDate: frontUp.uploadedDate,
        logID: frontUp.logID,
      },
      cardLiveness,
      ocr,
      faceLiveness,
      faceCompare,
      profileMatch,
    }
  }

  return {
    configured,
    uploadFile,
    checkCardLiveness,
    ocrIdCard,
    checkFaceLiveness,
    compareFace,
    verify,
  }
}

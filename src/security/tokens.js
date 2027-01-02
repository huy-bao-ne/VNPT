import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto'

// G2 & C1/C2: Cấp và kiểm chứng JWT theo vai trò (tương thích lược đồ quyền WSO2/Keycloak)
// kèm gói phiên tối thiểu trong RAM cho ứng dụng gọi (không cho phép G3/A2 truy vấn kho D1).

export const ROLE_SCOPES = {
  // Bác sĩ: hồ sơ, ca và kiểm định tổng hợp của AI.
  doctor: [
    'cases:read',
    'cases:write',
    'records:clinical',
    'identity:read',
    'audio:decrypt',
    'schedule:manage',
    'clinical:review',
    'governance:write',
  ],
  // Điều dưỡng: xem hồ sơ, nhận ca, gọi lại, ghi hỗ trợ, đóng ca có lý do, nghe ghi âm và đối chiếu
  // đơn thuốc. Không duyệt phác đồ hay nhận định của AI, không sửa trí nhớ, không xóa hồ sơ.
  nurse: [
    'cases:read',
    'cases:write',
    'cases:close',
    'records:read',
    'identity:read',
    'audio:decrypt',
    'schedule:manage',
    'prescriptions:check',
  ],
  // Quản trị viên: giám sát và vận hành, không đọc hồ sơ hay xử lý ca.
  admin: ['system:read', 'system:manage'],
  // Người bệnh: chỉ các thao tác trên màn hình điện thoại.
  patient: ['patient:call'],
  call_agent: ['call:session'],
  device_gateway: ['device:ingest'],
}

const b64url = (buf) => Buffer.from(buf).toString('base64url')

export function createTokenManager(secret = randomBytes(32)) {
  const key = Buffer.isBuffer(secret) ? secret : Buffer.from(String(secret))
  const sessions = new Map()
  let issued = 0,
    verified = 0,
    rejected = 0,
    purgedSessions = 0

  function signJwt(payload, ttlSec = 3600) {
    const now = Math.floor(Date.now() / 1000)
    const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
    const body = b64url(
      JSON.stringify({
        iss: 'careloop-g2-gateway',
        iat: now,
        exp: now + ttlSec,
        ...payload,
      }),
    )
    const sig = createHmac('sha256', key).update(`${header}.${body}`).digest('base64url')
    issued++
    return `${header}.${body}.${sig}`
  }

  // requiredScope là một quyền, hoặc danh sách quyền mà phiên chỉ cần có một.
  function verifyJwt(token, requiredScope = null) {
    try {
      if (typeof token !== 'string') throw Error('missing')
      const parts = token.split('.')
      if (parts.length !== 3) throw Error('malformed')
      const expected = createHmac('sha256', key).update(`${parts[0]}.${parts[1]}`).digest()
      const actual = Buffer.from(parts[2], 'base64url')
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
        throw Error('bad_sig')
      const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
      if (
        claims.iss !== 'careloop-g2-gateway' ||
        !Number.isFinite(claims.exp) ||
        claims.exp <= Math.floor(Date.now() / 1000)
      )
        throw Error('expired')
      if (requiredScope && ![requiredScope].flat().some((s) => claims.scopes?.includes(s)))
        throw Error('forbidden')
      verified++
      return { ok: true, claims }
    } catch (e) {
      rejected++
      return { ok: false, reason: e.message }
    }
  }

  function issueRoleToken(actor, role, ttlSec = 3600) {
    if (!Object.hasOwn(ROLE_SCOPES, role)) throw Error('Vai trò không hợp lệ: ' + role)
    const scopes = ROLE_SCOPES[role]
    return signJwt({ sub: actor, role, scopes, jti: randomBytes(16).toString('hex') }, ttlSec)
  }

  // R1 tạo gói dữ liệu tối thiểu cho đúng phiên gọi trong RAM: chỉ giữ chuỗi cần che và mã băm năm sinh.
  function openCallSession(callId, person, emergencyToken, ttlMs = 20 * 60 * 1000) {
    const salt = randomBytes(8).toString('hex')
    const yearHash = createHash('sha256').update(`${salt}:${person.year}`).digest('hex')
    const pkg = {
      callId,
      pseudoId: person.pseudoId || `PS-${String(person.id).padStart(6, '0')}`,
      salt,
      yearHash,
      redactProfile: {
        name: person.name,
        med: person.med,
        relative: Boolean(person.relative),
        relativeName: person.relativeName || '',
      },
      emergencyToken,
      token: signJwt(
        { sub: `call-${callId}`, role: 'call_agent', scopes: ['call:session'], callId },
        Math.ceil(ttlMs / 1000),
      ),
      createdAt: Date.now(),
      expiresAt: Date.now() + ttlMs,
    }
    sessions.set(callId, pkg)
    return pkg
  }

  function verifySessionYear(callId, candidateYear) {
    const pkg = sessions.get(callId)
    if (!pkg || pkg.expiresAt < Date.now()) return false
    const check = createHash('sha256')
      .update(`${pkg.salt}:${String(candidateYear).trim()}`)
      .digest('hex')
    return check === pkg.yearHash
  }

  function getCallSession(callId) {
    const pkg = sessions.get(callId)
    if (!pkg) return null
    if (pkg.expiresAt < Date.now()) {
      sessions.delete(callId)
      purgedSessions++
      return null
    }
    return pkg
  }

  function closeCallSession(callId) {
    if (sessions.delete(callId)) purgedSessions++
  }

  function stats() {
    const now = Date.now()
    for (const [id, pkg] of sessions) {
      if (pkg.expiresAt < now) {
        sessions.delete(id)
        purgedSessions++
      }
    }
    return {
      activeCallSessionsInRam: sessions.size,
      purgedSessions,
      jwtIssued: issued,
      jwtVerified: verified,
      jwtRejected: rejected,
    }
  }

  return {
    signJwt,
    verifyJwt,
    issueRoleToken,
    openCallSession,
    verifySessionYear,
    getCallSession,
    closeCallSession,
    stats,
  }
}

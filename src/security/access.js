import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createTokenManager } from './tokens.js'
import { fault } from '../voice.js'

const ACTORS = {
  doctor: 'Bác sĩ trực',
  nurse: 'Điều dưỡng trực',
  admin: 'Quản trị viên',
  patient: 'Người bệnh',
  device_gateway: 'Thiết bị',
}

// Mỗi cổng giữ một cookie riêng để mở song song trên một trình duyệt. Ảnh và liên kết tải tệp
// không gửi được header nên quản trị viên khai báo cổng bằng ?portal=, còn lại mặc định là bác sĩ.
const PORTALS = ['doctor', 'admin', 'patient']
const portalOf = (req) =>
  req.headers['x-careloop-client'] ||
  new URL(req.url || '/', 'http://localhost').searchParams.get('portal')
// Điều dưỡng dùng chung cổng với bác sĩ, khác nhau ở quyền.
export const portalFor = (role) => (role === 'nurse' ? 'doctor' : role)
const cookieOf = (req) => {
  const portal = portalOf(req)
  return 'careloop_' + (PORTALS.includes(portal) ? portal : 'doctor')
}

export function access(env) {
  const passwords = {
    doctor: env.CARELOOP_DOCTOR_PASSWORD,
    nurse: env.CARELOOP_NURSE_PASSWORD,
    admin: env.CARELOOP_ADMIN_PASSWORD,
    patient: env.CARELOOP_PATIENT_PASSWORD,
    device_gateway: env.CARELOOP_DEVICE_PASSWORD,
  }
  const loopbackHost = !env.BIND_HOST || ['127.0.0.1', 'localhost', '::1'].includes(env.BIND_HOST)
  const localDemo = Boolean(
    env.CARELOOP_LOCAL_DEMO === '1' &&
    env.CARELOOP_SECURE !== '1' &&
    loopbackHost &&
    !env.DATABASE_URL &&
    !env.REDIS_URL,
  )
  const secure =
    !localDemo &&
    Boolean(
      !loopbackHost ||
      env.DATABASE_URL ||
      env.REDIS_URL ||
      env.CARELOOP_SECURE === '1' ||
      Object.values(passwords).some(Boolean) ||
      Object.keys(env).some((k) => k.startsWith('VNPT_') && /(TOKEN|API_KEY)$/.test(k) && env[k]),
    )
  const isLoopback = (addr) => ['127.0.0.1', '::1', '::ffff:127.0.0.1', 'loopback'].includes(addr)
  const tokens = createTokenManager(env.CARELOOP_JWT_SECRET || randomBytes(32))
  const failures = new Map()
  function login(data, address) {
    const { role } = data
    if (typeof role !== 'string' || !Object.hasOwn(passwords, role))
      throw fault(403, 'Vai trò không hợp lệ.')
    // Bản thử trên máy cá nhân cho chọn vai không cần mật khẩu, trừ thiết bị đo.
    const pickRole = !secure && role !== 'device_gateway' && isLoopback(address)
    if (!pickRole) {
      const f = failures.get(address)
      if (f?.until > Date.now() && f.n >= 10) throw fault(429, 'Thử lại sau 1 phút.')
      const pass = Buffer.from(passwords[role] || '')
      const candidate = Buffer.from(typeof data.password === 'string' ? data.password : '')
      if (
        pass.length < 12 ||
        pass.length !== candidate.length ||
        !timingSafeEqual(pass, candidate)
      ) {
        failures.set(
          address,
          f?.until > Date.now() ? { ...f, n: f.n + 1 } : { until: Date.now() + 60000, n: 1 },
        )
        throw fault(401, 'Tài khoản chưa được cấu hình hoặc mật khẩu không đúng.')
      }
      failures.delete(address)
    }
    return {
      role,
      token: tokens.issueRoleToken(ACTORS[role], role, 8 * 3600),
    }
  }
  // Vai nào đăng nhập ở cổng của vai đó.
  function checkPortal(req, role) {
    const portal = portalOf(req)
    if (PORTALS.includes(portal) && portal !== portalFor(role))
      throw fault(403, 'Tài khoản này thuộc cổng khác.')
  }
  function setCookie(req, token = '') {
    return `${cookieOf(req)}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${token ? 28800 : 0}`
  }
  function authorize(req, scope) {
    const cookies = new Map(
      (req.headers.cookie || '').split(';').map((part) => {
        const at = part.indexOf('=')
        return [part.slice(0, at).trim(), part.slice(at + 1).trim()]
      }),
    )
    const raw = req.headers.authorization?.replace(/^Bearer\s+/i, '') || cookies.get(cookieOf(req))
    if (!raw) throw fault(401, 'Vui lòng đăng nhập.')
    const result = tokens.verifyJwt(raw, scope)
    if (!result.ok)
      throw fault(result.reason === 'forbidden' ? 403 : 401, 'Phiên hết hạn hoặc không đủ quyền.')
    // Phiên của vai không còn trong hệ thống phải đăng nhập lại.
    if (!Object.hasOwn(passwords, result.claims.role)) throw fault(401, 'Vui lòng đăng nhập lại.')
    return result.claims
  }
  return { secure, localDemo, tokens, login, checkPortal, authorize, setCookie }
}

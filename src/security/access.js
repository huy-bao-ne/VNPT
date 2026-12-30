import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createTokenManager } from './tokens.js'
import { fault } from '../voice.js'

export function access(env) {
  const passwords = {
    nurse: env.CARELOOP_NURSE_PASSWORD,
    doctor: env.CARELOOP_DOCTOR_PASSWORD,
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
    const role = data.role || 'nurse'
    if (!Object.hasOwn(passwords, role)) throw fault(403, 'Vai trò không hợp lệ.')
    const demoBypass = localDemo && (role === 'nurse' || role === 'doctor') && isLoopback(address)
    if (!demoBypass && (secure || role !== 'nurse')) {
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
      token: tokens.issueRoleToken(
        role === 'doctor' ? 'Bác sĩ trực' : role === 'nurse' ? 'ĐD. Minh Anh' : 'Thiết bị',
        role,
        8 * 3600,
      ),
    }
  }
  function authorize(req, scope) {
    const raw =
      req.headers.authorization?.replace(/^Bearer\s+/i, '') ||
      req.headers.cookie?.match(/(?:^|;\s*)careloop=([^;]+)/)?.[1]
    if (!raw) throw fault(401, 'Vui lòng đăng nhập.')
    const result = tokens.verifyJwt(raw, scope)
    if (!result.ok)
      throw fault(result.reason === 'forbidden' ? 403 : 401, 'Phiên hết hạn hoặc không đủ quyền.')
    return result.claims
  }
  return { secure, localDemo, tokens, login, authorize }
}

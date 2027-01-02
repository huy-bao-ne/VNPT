import { randomBytes } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { parseEnv } from 'node:util'
mkdirSync('data', { recursive: true })
const keys = [
  'POSTGRES_PASSWORD',
  'REDIS_PASSWORD',
  'INTERNAL_KEY',
  'CARELOOP_DOCTOR_PASSWORD',
  'CARELOOP_NURSE_PASSWORD',
  'CARELOOP_ADMIN_PASSWORD',
  'CARELOOP_PATIENT_PASSWORD',
  'CARELOOP_DEVICE_PASSWORD',
  'CARELOOP_JWT_SECRET',
]
if (!existsSync('data/cluster.env')) {
  writeFileSync(
    'data/cluster.env',
    keys.map((key) => key + '=' + randomBytes(24).toString('hex')).join('\n') + '\n',
    { mode: 0o600, flag: 'wx' },
  )
} else {
  // Tệp tạo từ bản cũ chưa có mật khẩu của vai mới. Chỉ thêm dòng thiếu, giữ nguyên các dòng đang có.
  const text = readFileSync('data/cluster.env', 'utf8')
  const current = parseEnv(text)
  const missing = [
    'CARELOOP_NURSE_PASSWORD',
    'CARELOOP_ADMIN_PASSWORD',
    'CARELOOP_PATIENT_PASSWORD',
  ].filter((key) => !current[key])
  if (missing.length)
    appendFileSync(
      'data/cluster.env',
      (text.endsWith('\n') ? '' : '\n') +
        missing.map((key) => key + '=' + randomBytes(24).toString('hex')).join('\n') +
        '\n',
    )
}
console.log(
  'Tài khoản và khóa cục bộ nằm trong data/cluster.env. Không gửi tệp này cho người khác.',
)

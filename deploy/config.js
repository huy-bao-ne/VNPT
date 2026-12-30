import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
mkdirSync('data', { recursive: true })
const keys = [
  'POSTGRES_PASSWORD',
  'REDIS_PASSWORD',
  'INTERNAL_KEY',
  'CARELOOP_NURSE_PASSWORD',
  'CARELOOP_DOCTOR_PASSWORD',
  'CARELOOP_DEVICE_PASSWORD',
  'CARELOOP_JWT_SECRET',
]
if (!existsSync('data/cluster.env')) {
  writeFileSync(
    'data/cluster.env',
    keys.map((key) => key + '=' + randomBytes(24).toString('hex')).join('\n') + '\n',
    { mode: 0o600, flag: 'wx' },
  )
}
console.log(
  'Tài khoản và khóa cục bộ nằm trong data/cluster.env. Không gửi tệp này cho người khác.',
)

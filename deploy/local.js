// Windows x64 demo. Use separate persistent stores, never the test cluster or demo.sqlite.
import './config.js'
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { resolve } from 'node:path'
import { createServer } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import Redis from 'ioredis'

const dir = resolve('data/native04')
const pgBin = resolve('data/tools/node_modules/@embedded-postgres/windows-x64/native/bin')
const redisBin = resolve('data/tools/redis/Redis-8.12.2-Windows-x64-msys2/redis-server.exe')
const data = dir + '/pg'
const control = dir + '/stop'
if (process.argv.includes('--stop')) {
  if (existsSync(dir)) writeFileSync(control, 'stop')
  process.exit(0)
}
if (!existsSync(redisBin) || !existsSync(pgBin + '/initdb.exe'))
  throw Error('Thiếu PostgreSQL và Redis. Xem deploy/README.md.')
const conf = parseEnv(readFileSync('data/cluster.env', 'utf8'))
for (const key of ['POSTGRES_PASSWORD', 'REDIS_PASSWORD'])
  if (!/^[a-f0-9]{48}$/.test(conf[key])) throw Error('Check ' + key + ' in data/cluster.env')
const app = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {}
const port = 3210
for (const p of [port, 3211, 55435, 56405]) {
  const check = createServer()
  check.listen(p, '127.0.0.1')
  await once(check, 'listening')
  await new Promise((r) => check.close(r))
}
mkdirSync(dir, { recursive: true })
if (existsSync(control)) unlinkSync(control)
function pgCtl(...args) {
  execFileSync(pgBin + '/pg_ctl.exe', ['-D', data, '-w', ...args], {
    windowsHide: true,
    stdio: 'inherit',
  })
}
if (!existsSync(data + '/PG_VERSION')) {
  const file = dir + '/init.password'
  writeFileSync(file, conf.POSTGRES_PASSWORD + '\n', { mode: 0o600 })
  try {
    execFileSync(
      pgBin + '/initdb.exe',
      [
        '-D',
        data,
        '-U',
        'careloop',
        '--encoding=UTF8',
        '--locale=C',
        '--auth=scram-sha-256',
        '--pwfile=' + file,
      ],
      { windowsHide: true, stdio: 'inherit' },
    )
  } finally {
    unlinkSync(file)
  }
}
const url = 'redis://:' + conf.REDIS_PASSWORD + '@127.0.0.1:56405'
const base = {
  ...process.env,
  ...app,
  ...conf,
  CARELOOP_SKIP_ENV: '1',
  CARELOOP_TEST: '0',
  BIND_HOST: '127.0.0.1',
  CARELOOP_DB: dir + '/records.sqlite',
  EXTERNAL_ALERTS: '1',
  VOICE_URL: 'http://127.0.0.1:3211',
  DATABASE_URL: 'postgresql://careloop:' + conf.POSTGRES_PASSWORD + '@127.0.0.1:55435/postgres',
  REDIS_URL: url,
}
const children = new Set()
let stopping = false,
  pgStarted = false,
  redis,
  cache,
  watch
async function stop(code) {
  if (stopping) return
  stopping = true
  clearInterval(watch)
  for (const proc of children) if (proc.exitCode === null) proc.kill()
  if (cache?.status === 'ready') await cache.shutdown().catch(() => {})
  cache?.disconnect()
  if (redis && redis.exitCode === null) redis.kill()
  if (pgStarted) pgCtl('stop', '-m', 'fast')
  process.exit(code)
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => stop(0))
// Match the split in docker-compose. Only the owning process receives each service key.
function serviceEnvironment(block) {
  const group = {
    voice: /^VNPT_(STT|TTS)_/,
    ai: /^VNPT_(GENAI|SMARTBOT|VNCALLBOT)_/,
    gateway: /^VNPT_(SMARTREADER|SMARTBOT|EKYC|HIS|CLOUD|S3|VOICE)_/,
  }[block]
  const env = { ...base, PORT: block === 'voice' ? '3211' : String(port), CARELOOP_BLOCK: block }
  for (const name of Object.keys(env)) {
    const key = name.toUpperCase()
    if (
      key.startsWith('CARELOOP_TRIAL_') ||
      (key.startsWith('VNPT_') && !group?.test(key)) ||
      ['REDIS_PASSWORD', 'POSTGRES_PASSWORD'].includes(key) ||
      (block !== 'gateway' && /^CARELOOP_(.*_PASSWORD|JWT_SECRET)$/.test(key)) ||
      (block === 'voice' && key === 'DATABASE_URL') ||
      (!['gateway', 'ai'].includes(block) && key === 'REDIS_URL') ||
      (!['gateway', 'voice'].includes(block) && key === 'INTERNAL_KEY')
    )
      delete env[name]
  }
  return env
}
async function start(block) {
  const child = spawn(process.execPath, [block === 'gateway' ? 'server.js' : 'src/service.js'], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
    env: serviceEnvironment(block),
  })
  children.add(child)
  let started = false
  child.on('exit', () => {
    children.delete(child)
    if (stopping || !started) return
    console.warn(block + ' stopped. Restarting in 2 seconds.')
    setTimeout(() => {
      if (!stopping) start(block).catch(() => stop(1))
    }, 2000)
  })
  const log = createInterface({ input: child.stdout })
  log.on('line', (line) => console.log(line))
  await once(log, 'line', { signal: AbortSignal.timeout(30000) })
  started = true
}
try {
  pgCtl('start', '-l', dir + '/postgres.log', '-o', '-p 55435 -h 127.0.0.1')
  pgStarted = true
  writeFileSync(
    dir + '/redis.conf',
    'bind 127.0.0.1\nport 56405\nprotected-mode yes\nappendonly yes\nmaxmemory-policy noeviction\nrequirepass ' +
      conf.REDIS_PASSWORD +
      '\n',
    { mode: 0o600 },
  )
  redis = spawn(redisBin, ['redis.conf'], {
    cwd: dir,
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  redis.on('exit', () => {
    if (!stopping) {
      console.error('Redis stopped')
      stop(1)
    }
  })
  cache = new Redis(url, { maxRetriesPerRequest: 5, commandTimeout: 2500 })
  cache.on('error', () => {})
  await cache.ping()
  for (const block of ['voice', 'gateway', 'ai', 'alerts']) await start(block)
  console.log('CareLoop v0.4 ready at http://127.0.0.1:3210')
  watch = setInterval(() => {
    if (existsSync(control)) stop(0)
  }, 1000)
  if (process.argv.includes('--check')) {
    await sleep(500)
    await stop(0)
  }
} catch (e) {
  console.error(e.message)
  await stop(1)
}

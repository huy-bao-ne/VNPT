// Đo Shadow Mode với trọng số thật: node tests/models-live.js
// Tự mở AI Service, đo độ trễ, rồi tắt dịch vụ giữa cuộc gọi để xem cuộc gọi có chạy tiếp không.
// Câu đo lấy từ tập dò, không dùng bộ kiểm tra độc lập.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { freemem, tmpdir } from 'node:os'
import { join } from 'node:path'

const python = [
  process.env.AI_PYTHON,
  'ai-service/.venv/Scripts/python.exe',
  'ai-service/.venv/bin/python',
].find((x) => x && existsSync(x))
if (!python) throw new Error('Chưa cài AI Service. Xem ai-service/README.md.')
const folder = mkdtempSync(join(tmpdir(), 'careloop-live-'))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const quantile = (list, q) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * q)]
const show = (name, list) =>
  console.log(
    `${name}: trung vị ${Math.round(quantile(list, 0.5))} ms, P95 ${Math.round(quantile(list, 0.95))} ms (${list.length} lượt)`,
  )
const url = 'http://127.0.0.1:8011'
const started = []
const run = (file, args, env) => {
  const child = spawn(file, args, { env, stdio: ['ignore', 'pipe', 'ignore'] })
  started.push(child)
  return child
}
const stop = (child) => {
  if (child.exitCode !== null || child.signalCode) return
  const gone = new Promise((done) => child.once('exit', done))
  child.kill()
  return gone
}
const clean = Object.entries(process.env).filter(([k]) => !/^(VNPT|CARELOOP|AI)_/.test(k))
const careloop = async (name, on) => {
  const child = run(process.execPath, ['server.js'], {
    ...Object.fromEntries(clean),
    PORT: '0',
    CARELOOP_DB: join(folder, name + '.sqlite'),
    CARELOOP_SKIP_ENV: '1',
    CARELOOP_LOCAL_DEMO: '1',
    DATABASE_URL: '',
    REDIS_URL: '',
    AI_SERVICE_URL: url,
    AI_INFERENCE_ENABLED: String(on),
    AI_SHADOW_MODE: 'true',
    AI_TIMEOUT_MS: '500',
  })
  const base = await new Promise((done) =>
    child.stdout.on('data', (x) => {
      const m = String(x).match(/CareLoop (http:\S+)/)
      if (m) done(m[1])
    }),
  )
  const login = async (role) => {
    const headers = { 'Content-Type': 'application/json', 'X-CareLoop-Client': role }
    const send = async (path, body) => {
      const r = await fetch(base + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers,
        body: body && JSON.stringify(body),
      })
      if (r.headers.get('set-cookie')) headers.cookie = r.headers.get('set-cookie').split(';')[0]
      assert(r.ok, path + ' ' + r.status)
      return r.json()
    }
    await send('auth/token', { role })
    return send
  }
  return { child, patient: await login('patient'), doctor: await login('doctor') }
}
const reply = (call) => [call.phase, call.turns.map((t) => [t.role ?? t.who, t.text])]

try {
  const ai = run(python, ['ai-service/main.py'], { ...process.env, AI_PORT: '8011' })
  const free = freemem()
  let health
  for (let i = 0; i < 90 && health?.status !== 'ok'; i++) {
    await wait(1000)
    health = await fetch(url + '/health').then((r) => r.json(), () => null) // prettier-ignore
  }
  assert.equal(health?.status, 'ok', 'Dịch vụ phải nạp được cả hai mô hình')
  const { models } = await fetch(url + '/models').then((r) => r.json())
  console.log('Mô hình:', models.map((m) => m.version).join(', '))
  console.log(`Bộ nhớ trống giảm ${((free - freemem()) / 2 ** 30).toFixed(1)} GB`)

  // 1. Thời gian suy luận, từng câu một.
  const all = JSON.parse(readFileSync('ml/corpus/eval-sets.json', 'utf8')).filter((r) => r.set === 'dev') // prettier-ignore
  assert(all.length > 200)
  const rows = all.filter((_, i) => i % Math.floor(all.length / 200) === 0).slice(0, 200)
  const took = { phobert: [], xlmr: [], both: [] }
  for (const { question, answer } of rows) {
    const at = performance.now()
    const r = await fetch(url + '/compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, answer }),
    }).then((x) => x.json())
    took.both.push(performance.now() - at)
    for (const key of ['phobert', 'xlmr']) took[key].push(r.models[key].ms)
  }
  show('PhoBERT', took.phobert)
  show('XLM-R', took.xlmr)
  show('Cả hai, tính cả đường truyền', took.both)

  // 2. Cùng lời nói trên hai máy chủ, một bật một tắt mô hình.
  const lines = ['1957', 'Bác nhắc lại giùm', 'Con nói lại đi', 'Tự nhiên đau ngực quá']
  const [off, on] = [await careloop('tat', false), await careloop('bat', true)]
  const turn = { off: [], on: [] }
  for (let i = 0; i < 8; i++) {
    const seen = []
    for (const [name, app] of [
      ['off', off],
      ['on', on],
    ]) {
      // prettier-ignore
      let call = await app.patient('calls', { person: 9 })
      for (const text of lines) {
        const at = performance.now()
        call = await app.patient(`calls/${call.id}/turn`, { text, version: call.turns.length })
        turn[name].push(performance.now() - at)
        await wait(250)
      }
      seen.push(reply(call))
    }
    assert.deepEqual(seen[1], seen[0], 'Mô hình không được đổi câu trả lời')
  }
  show('Trả lời khi tắt mô hình', turn.off)
  show('Trả lời khi bật mô hình', turn.on)
  const { stats } = await on.doctor('models')
  console.log('Lượt gửi sang mô hình:', JSON.stringify(stats))
  assert(stats.saved > 0)

  // 3. Dịch vụ chết giữa cuộc gọi.
  let call = await on.patient('calls', { person: 9 })
  const say = async (text) => {
    call = await on.patient(`calls/${call.id}/turn`, { text, version: call.turns.length })
  }
  await say('1957')
  await say('Bác nhắc lại giùm')
  await stop(ai)
  await say('Con nói lại đi')
  await say('Tự nhiên đau ngực quá')
  await wait(700)
  assert.equal(call.phase, 'case', 'Vẫn phải mở ca khẩn khi AI Service đã tắt')
  const after = (await on.doctor('models')).stats
  assert(after.offline + after.timeout > stats.offline + stats.timeout)
  console.log('Đạt: AI Service tắt giữa cuộc gọi, cuộc gọi vẫn mở ca khẩn.')
  assert(quantile(took.phobert, 0.95) <= 200 && quantile(took.xlmr, 0.95) <= 200, 'P95 phải ≤ 200 ms') // prettier-ignore
} finally {
  await Promise.all(started.map(stop))
  await wait(300)
  rmSync(folder, { recursive: true, force: true })
}

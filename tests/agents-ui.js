// Trang Giám sát Multi-Agent trên trình duyệt thật: node tests/agents-ui.js
// GenAI và hai mô hình đối chiếu là dịch vụ giả trên máy này, không tốn hạn mức VNPT.
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'
import { openTabs } from './open-tabs.js'

const folder = mkdtempSync(join(tmpdir(), 'careloop-agents-'))
let genAi = 'ok'
const fake = http.createServer((req, res) => {
  let body = ''
  req.on('data', (x) => (body += x))
  req.on('end', () => {
    const reply = (x, ms) => setTimeout(() => res.end(JSON.stringify(x)), ms)
    if (req.url.startsWith('/genai')) {
      if (genAi === 'ok')
        return reply({ choices: [{ message: { content: '{"intent":"appointment"}' } }] }, 700)
      res.statusCode = 429
      return reply({}, 5)
    }
    const keys = ['phobert', 'xlmr']
    const guess = (k) => ({ intent: k === 'xlmr' ? 'urgent' : 'other', confidence: 0.9, urgent: 0.1, ms: 50, version: k + '-thu' }) // prettier-ignore
    reply({ models: body ? Object.fromEntries(keys.map((k) => [k, guess(k)])) : keys.map((key) => ({ key, ready: true, version: key + '-thu' })) }, 60) // prettier-ignore
  })
})
await new Promise((done) => fake.listen(0, '127.0.0.1', done))
const at = 'http://127.0.0.1:' + fake.address().port
const clean = Object.entries(process.env).filter(([k]) => !/^(VNPT|CARELOOP|AI)_/.test(k))
const server = spawn(process.execPath, ['server.js'], {
  env: {
    ...Object.fromEntries(clean),
    PORT: '0',
    CARELOOP_DB: join(folder, 'thu.sqlite'),
    CARELOOP_SKIP_ENV: '1',
    CARELOOP_LOCAL_DEMO: '1',
    DATABASE_URL: '',
    REDIS_URL: '',
    VNPT_GENAI_URL: at + '/genai',
    VNPT_GENAI_TOKEN_ID: 'gia',
    VNPT_GENAI_TOKEN_KEY: 'gia',
    VNPT_GENAI_ACCESS_TOKEN: 'gia',
    AI_SERVICE_URL: at,
    AI_INFERENCE_ENABLED: 'true',
    AI_SHADOW_MODE: 'true',
    AI_TIMEOUT_MS: '500',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  const base = await new Promise((done) =>
    server.stdout.on('data', (x) => {
      const m = String(x).match(/CareLoop (http:\S+)/)
      if (m) done(m[1])
    }),
  )
  const headers = { 'Content-Type': 'application/json', 'X-CareLoop-Client': 'patient' }
  const post = async (path, body) => {
    const r = await fetch(base + '/api/' + path, { method: 'POST', headers, body: JSON.stringify(body) }) // prettier-ignore
    if (r.headers.get('set-cookie')) headers.cookie = r.headers.get('set-cookie').split(';')[0]
    assert(r.ok, path + ' ' + r.status)
    return r.json()
  }
  await post('auth/token', { role: 'patient' })

  browser = openTabs(
    await chromium.launch({
      ...(process.env.BROWSER_PATH
        ? { executablePath: process.env.BROWSER_PATH }
        : { channel: process.env.BROWSER_CHANNEL || 'msedge' }),
      headless: true,
    }),
  )
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const shot = (name) => {
    mkdirSync('test-results', { recursive: true })
    return page.screenshot({ path: `test-results/agents-${name}.png`, fullPage: true })
  }
  await page.goto(base + '/admin')
  await page.locator('nav').getByText('Giám sát Multi-Agent').click()
  await page.getByText('Chưa có phiên nào.').waitFor()
  assert.equal(await page.locator('#agent-rows tr').count(), 15)
  await shot('empty')

  // Đèn phải sáng trong lúc lượt nói còn đang chạy, không phải chờ trang tải lại.
  const node = (key) => page.locator(`.agent-node[data-agent=${key}]`)
  const lit = (key, status) => page.locator(`.agent-node[data-agent=${key}][data-status=${status}]`)
  let call = await post('calls', { person: 9 })
  call = await post(`calls/${call.id}/turn`, { text: '1957', version: call.turns.length })
  const slow = post(`calls/${call.id}/turn`, { text: 'Bữa ni con trai bác mới về chơi', version: call.turns.length }) // prettier-ignore
  await lit('conversation', 'running').waitFor()
  await shot('live')
  call = await slow
  await page.locator('#agent-now', { hasText: call.phase === 'case' ? 'Chuyển bác sĩ' : 'Hỏi tiếp người bệnh' }).waitFor() // prettier-ignore
  assert.match(await node('conversation').innerText(), /API thật/)
  assert.match(await page.locator('[data-row=conversation]').innerText(), /VNPT GenAI/)
  assert.match(await page.locator('[data-row=phobert]').innerText(), /Shadow Mode[\s\S]*Cùng nhãn/)
  assert.match(await page.locator('[data-row=xlmr]').innerText(), /Khác nhãn/)
  await shot('turn')

  // GenAI hết hạn mức: lượt vẫn trả lời và trang ghi rõ đã dùng dự phòng.
  genAi = 'quota'
  call = await post('calls', { person: 9 })
  for (const text of ['1957', 'Bữa ni con trai bác mới về chơi'])
    call = await post(`calls/${call.id}/turn`, { text, version: call.turns.length })
  await page.locator('[data-row=conversation]', { hasText: 'Dự phòng' }).waitFor()
  await page.locator('#agent-time', { hasText: 'hết hạn mức' }).waitFor()

  if (!['case', 'done'].includes(call.phase)) await post(`calls/${call.id}/end`, {})

  // Câu khẩn: A3 báo ngay, A0 chọn báo khẩn, A11 mở ca, A2/A5 không chen vào.
  call = await post('calls', { person: 9 })
  call = await post(`calls/${call.id}/turn`, { text: '1957', version: call.turns.length })
  call = await post(`calls/${call.id}/turn`, { text: 'Tự nhiên đau ngực quá', version: call.turns.length }) // prettier-ignore
  assert.equal(call.priority, 0)
  await page.locator('#agent-now', { hasText: 'Mở ca khẩn' }).waitFor()
  assert.equal(await node('safety').getAttribute('data-status'), 'alert')
  assert.equal(await node('risk').getAttribute('data-status'), 'alert')
  assert.equal(await node('emergency').getAttribute('data-status'), 'pending')
  assert.equal(await node('orchestrator').getAttribute('data-status'), 'alert')
  // Khung giải thích: ai báo động, quyết định, quy tắc và bằng chứng. Ghi sau khi đã trả lời.
  const why = page.locator('.agent-why')
  await why.getByText('Lời đáp 5 chữ').waitFor()
  assert.match(await why.innerText(), /A3 Safety[\s\S]*Báo khẩn[\s\S]*Quy tắc ưu tiên 1\//)
  assert.equal(await node('conversation').getAttribute('data-status'), 'skipped')
  await page.locator('#agent-knowledge summary').click()
  await shot('urgent')

  // Phát lại từ đầu phiên, tạm dừng, chuyển lượt. Trang tự tải lại không được làm mất chỗ đang xem.
  await page.getByRole('button', { name: 'Phát lại phiên' }).click()
  await page.locator('#agent-now', { hasText: 'Đang phát lại: lượt 1' }).waitFor()
  await page.getByRole('button', { name: 'Tạm dừng' }).click()
  const still = await page.locator('#agent-map').innerHTML()
  await page.waitForTimeout(1200)
  assert.equal(await page.locator('#agent-map').innerHTML(), still)
  await page.getByRole('button', { name: 'Phát tiếp' }).click()
  await page.locator('#agent-now', { hasText: 'Đang phát lại: lượt 2' }).waitFor()
  await lit('emergency', 'running').waitFor()
  await page.getByRole('button', { name: 'Phát lại phiên' }).waitFor({ timeout: 15000 })
  await page.getByRole('button', { name: 'Lượt trước' }).click()
  await page.locator('.agent-runs .active', { hasText: 'Lượt 1' }).waitFor()
  assert(await page.locator('#agent-knowledge').getAttribute('open') !== null) // prettier-ignore
  const sessions = page.locator('#agent-session option')
  assert.equal(await sessions.count(), 4)
  await page.locator('#agent-session').selectOption({ index: 3 })
  await page.locator('.agent-history', { hasText: 'Lượt 2' }).waitFor()

  // Giai đoạn 40: thẻ theo dõi chất lượng ở phần thứ hai. Vài lượt thử thì phải nói là chưa đủ số liệu.
  await page.getByRole('tab', { name: /Trạng thái từng Agent/ }).click()
  const health = page.locator('#ai-health')
  await health.locator('tr[data-health=late]', { hasText: 'Chưa đủ số liệu' }).waitFor()
  assert.equal(await health.locator('tr[data-health]').count(), 6)
  assert.match(await health.innerText(), /SmartBot với 39 câu canh/)
  assert.doesNotMatch(await health.innerText(), /đau ngực|con trai|undefined|NaN/)
  await shot('health')
  await page.getByRole('tab', { name: /Luồng Agent/ }).click()

  // Cơ sở dữ liệu từ chối ghi lịch sử Agent: trang báo rõ, vẫn thấy lượt mới, rồi lưu đủ khi có lại.
  const db = new DatabaseSync(join(folder, 'thu.sqlite'))
  db.exec(
    "CREATE TRIGGER chan BEFORE INSERT ON agent_runs BEGIN SELECT RAISE(ABORT,'thử mất kết nối'); END",
  )
  const count = () => db.prepare('SELECT count(*) AS n FROM agent_runs').get().n
  const kept = count()
  call = await post('calls', { person: 9 })
  call = await post(`calls/${call.id}/turn`, { text: '1957', version: call.turns.length })
  // Cảnh báo phải tự hiện, không cần tải lại trang.
  const note = page.locator('.agent-sync')
  await note.waitFor()
  assert.match(await note.innerText(), /chưa đồng bộ[\s\S]*2 lượt đang giữ tạm/)
  const retry = page.getByRole('button', { name: 'Thử lưu lại' })
  await retry.click()
  await page.getByText('Chưa lưu được, dữ liệu vẫn được giữ lại.').waitFor()
  assert.equal(count(), kept)
  await shot('unsynced')
  db.exec('DROP TRIGGER chan')
  // Nhịp tự thử lại có thể lưu xong ngay trước khi bấm.
  await retry.click({ timeout: 3000 }).catch(() => {})
  await note.waitFor({ state: 'detached' })
  assert.equal(count(), kept + 2)
  db.close()

  // Không lộ dữ liệu người bệnh và không tràn ngang trên điện thoại.
  const text = await page.locator('main').innerText()
  assert.doesNotMatch(text, /1957|1962|con trai|đau ngực|undefined|NaN|\[object/i)
  for (const width of [1100, 768, 390]) {
    await page.setViewportSize({ width, height: 844 })
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert(wide <= 0, `Tràn ngang ${wide}px ở khổ ${width}px`)
  }
  await shot('phone')
  assert.deepEqual(errors, [])
  console.log(
    'Đạt: đèn trực tiếp, bảng, dòng thời gian, phát lại, mất kết nối rồi lưu lại và khổ điện thoại.',
  )
} finally {
  await browser?.close()
  fake.close().closeAllConnections()
  const gone = new Promise((done) => server.once('exit', done))
  server.kill()
  await gone
  await new Promise((r) => setTimeout(r, 300))
  rmSync(folder, { recursive: true, force: true })
}

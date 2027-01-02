// Tab So sánh mô hình trên trình duyệt thật: node tests/models-ui.js
// Mặc định dùng mô hình giả. Đặt AI_SERVICE_URL để chạy với AI Service thật.
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const real = process.env.AI_SERVICE_URL
const folder = mkdtempSync(join(tmpdir(), 'careloop-models-'))
// Mô hình giả: hiểu “chưa” là chưa làm, “rồi” là đã làm, còn lại nói không rõ.
const guess = (text, key) => {
  const intent = /chưa/i.test(text) ? 'not_done' : /nhắc|nói lại/i.test(text) ? 'repeat' : 'other'
  return { intent, confidence: 0.92, urgent: 0.02, ms: key === 'xlmr' ? 61 : 48, version: key + '-thu' } // prettier-ignore
}
const fake = http.createServer((req, res) => {
  let body = ''
  req.on('data', (x) => (body += x))
  req.on('end', () => {
    const keys = ['phobert', 'xlmr']
    const { answer } = body ? JSON.parse(body) : {}
    res.end(
      JSON.stringify({
        models: body
          ? Object.fromEntries(keys.map((k) => [k, guess(answer, k)]))
          : keys.map((key) => ({ key, ready: true, version: key + '-thu' })),
      }),
    )
  })
})
await new Promise((done) => fake.listen(0, '127.0.0.1', done))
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
    AI_SERVICE_URL: real || 'http://127.0.0.1:' + fake.address().port,
    AI_INFERENCE_ENABLED: 'true',
    AI_SHADOW_MODE: 'true',
    AI_TIMEOUT_MS: real ? '2000' : '500',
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
    const r = await fetch(base + '/api/' + path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })
    if (r.headers.get('set-cookie')) headers.cookie = r.headers.get('set-cookie').split(';')[0]
    assert(r.ok, path + ' ' + r.status)
    return r.json()
  }
  await post('auth/token', { role: 'patient' })
  for (const lines of [
    ['1957', 'Bác nhắc lại giùm', 'Tui chưa uống mô'],
    ['1957', 'Con nói lại đi', 'Tay tui giơ hổng nổi'],
    ['1957', 'Bác đỡ rồi'],
  ]) {
    let call = await post('calls', { person: 9 })
    for (const text of lines) {
      call = await post(`calls/${call.id}/turn`, { text, version: call.turns.length })
      // Mô hình thật cần thời gian như khi người nói thật, nếu không các lượt dồn lại sẽ bị bỏ.
      if (real) await new Promise((r) => setTimeout(r, 400))
    }
    if (!['case', 'done'].includes(call.phase)) await post(`calls/${call.id}/end`, {})
  }
  await new Promise((r) => setTimeout(r, 800))

  browser = await chromium.launch({
    ...(process.env.BROWSER_PATH
      ? { executablePath: process.env.BROWSER_PATH }
      : { channel: process.env.BROWSER_CHANNEL || 'msedge' }),
    headless: true,
  })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    acceptDownloads: true,
  })
  const errors = []
  const open = async (role) => {
    const page = await context.newPage()
    page.setDefaultTimeout(6000)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(base + '/' + role)
    return page
  }
  const shot = (page, name) => {
    mkdirSync('test-results', { recursive: true })
    return page.screenshot({ path: `test-results/models-${name}.png`, fullPage: true })
  }

  // Bác sĩ: thấy từng câu, xác nhận nhãn, xuất tệp.
  const doctor = await open('doctor')
  await doctor.locator('nav [data-id=models]').click()
  await doctor.locator('#model-show').selectOption('all')
  await doctor.locator('.model-table').waitFor()
  const rows = doctor.locator('.model-table tbody tr')
  assert.equal(await rows.count(), 5)
  assert.doesNotMatch(await doctor.locator('main').innerText(), /1957|undefined|NaN/)
  const first = doctor.locator('.model-table tr', { hasText: 'Tui chưa uống mô' })
  await first.getByRole('button', { name: 'Xác nhận' }).click()
  await doctor.getByText('Chọn nhãn đúng trước khi xác nhận.').waitFor()
  await first.locator('select').selectOption('not_done')
  await first.getByRole('button', { name: 'Xác nhận' }).click()
  await first.getByRole('button', { name: 'Sửa nhãn' }).waitFor()
  await shot(doctor, 'doctor')
  const [file] = await Promise.all([
    doctor.waitForEvent('download'),
    doctor.getByRole('button', { name: 'Xuất 1 câu đã xác nhận' }).click(),
  ])
  const out = JSON.parse(readFileSync(await file.path(), 'utf8'))
  assert.deepEqual([out.length, out[0].intent], [1, 'not_done'])
  doctor.once('dialog', (d) => d.accept())
  await doctor.locator('.model-table tr', { hasText: 'Con nói lại đi' }).getByRole('button', { name: 'Xóa' }).click() // prettier-ignore
  await doctor.getByText('Đã xóa câu.').waitFor()
  assert.equal(await rows.count(), 4)
  await doctor.setViewportSize({ width: 390, height: 844 })
  const wide = () => doctor.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert((await wide()) <= 0, 'Trang không được tràn ngang trên điện thoại')
  await shot(doctor, 'phone')

  // Quản trị viên: cùng trang chất lượng AI, tab mới, không có câu nào.
  const admin = await open('admin')
  await admin.locator('nav [data-id=quality]').click()
  // Lần mở đầu tiên máy chủ chấm lại mọi bộ câu nên mất vài giây.
  await admin.getByText('So với mục tiêu').waitFor({ timeout: 60000 })
  await admin.getByRole('button', { name: 'So sánh mô hình' }).click()
  await admin.getByText('Cả ba cùng nhãn').waitFor()
  const seen = await admin.locator('main').innerText()
  assert.doesNotMatch(seen, /chưa uống|nhắc lại giùm|Từng câu so sánh|undefined|NaN/)
  await shot(admin, 'admin')
  await admin.getByRole('button', { name: 'Bộ câu kiểm thử' }).click()
  await admin.getByText('So với mục tiêu').waitFor()

  // Dịch vụ tắt: trang nói rõ và cuộc gọi vẫn chạy.
  if (!real) {
    fake.close().closeAllConnections()
    const call = await post('calls', { person: 11 })
    await post(`calls/${call.id}/turn`, { text: 'Cứu với, đau ngực quá', version: 1 })
    await new Promise((r) => setTimeout(r, 300))
    await admin.getByRole('button', { name: 'So sánh mô hình' }).click()
    await admin.getByText('Mất kết nối', { exact: true }).waitFor()
    assert.match(await admin.locator('main').innerText(), /mất kết nối 1/)
  }
  assert.deepEqual(errors, [])
  console.log('Đạt: tab So sánh mô hình cho bác sĩ, quản trị viên và điện thoại.')
} finally {
  await browser?.close()
  fake.close()
  const gone = new Promise((done) => server.once('exit', done))
  server.kill()
  await gone
  await new Promise((r) => setTimeout(r, 300))
  rmSync(folder, { recursive: true, force: true })
}

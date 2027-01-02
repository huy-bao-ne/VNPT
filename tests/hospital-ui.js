import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
const dir = await mkdtemp(join(tmpdir(), 'careloop-'))
const password = crypto.randomUUID()
const safeEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('VNPT_') && !k.startsWith('CARELOOP_')),
)
const server = spawn(process.execPath, ['server.js'], {
  env: {
    ...safeEnv,
    CARELOOP_TEST: '1',
    CARELOOP_SKIP_ENV: '1',
    BIND_HOST: '127.0.0.1',
    DATABASE_URL: '',
    REDIS_URL: '',
    VOICE_URL: '',
    CARELOOP_DOCTOR_PASSWORD: password,
    CARELOOP_ADMIN_PASSWORD: password,
    CARELOOP_PATIENT_PASSWORD: password,
    PORT: '0',
    CARELOOP_DB: join(dir, 'ui.db'),
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  const [line] = await Promise.all([
    new Promise((resolve, reject) => {
      createInterface({ input: server.stdout }).once('line', resolve)
      server.once('exit', () => reject(Error('Server stopped')))
    }),
  ])
  browser = await chromium.launch({
    ...(process.env.BROWSER_PATH
      ? { executablePath: process.env.BROWSER_PATH }
      : { channel: process.env.BROWSER_CHANNEL || 'msedge' }),
    headless: true,
  })
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
  const errors = []
  const newPage = async () => {
    const next = await context.newPage()
    next.setDefaultTimeout(4000)
    next.on('pageerror', (e) => {
      errors.push(e.message)
      console.log(e)
    })
    return next
  }
  const baseUrl = line.split(' ')[1]
  let page = await newPage()
  page.setDefaultTimeout(15000)
  await page.goto(baseUrl + '/doctor')
  const board = page.locator('#hospital')
  await page.locator('[data-tt=home][data-i="1"]').click()
  await board.waitFor()
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 930 })
    const overflow = await board.evaluate((el) => el.scrollWidth - el.clientWidth)
    console.log(width, overflow)
    assert(overflow <= 1)
    if (process.env.SHOTS)
      await board.screenshot({ path: 'test-results/hospital-' + width + '.png' })
  }
  for (const [name, n] of [
    ['week', 8],
    ['month', 6],
    ['day', 7],
  ]) {
    await board.locator('[data-hd=' + name + ']').click()
    await board.locator('[data-hd=' + name + '][aria-pressed=true]').waitFor()
    assert.equal(await board.locator('.hd-plot button').count(), n)
  }
  await board.locator('[data-filter=owner]').selectOption('Bác sĩ trực')
  await board.locator('[data-filter=level]').selectOption('unknown')
  await board.getByText(/Không có hồ sơ phù hợp/).waitFor()
  await board.locator('[data-filter=condition]').selectOption({ index: 1 })
  await board.locator('[data-filter=level]').selectOption('urgent')
  await board.locator('[data-hd=reset]').first().click()
  assert.equal(await board.locator('.risk-tile').count(), 4)
  await page.route('**/api/state?*', (route) => route.abort())
  await board.locator('.hd-tools [data-hd=reload]').click()
  await board.getByText(/Không thể cập nhật/).waitFor()
  await page.unroute('**/api/state?*')
  await board.getByText('Thử lại').click()
  await board.locator('.hd-status:empty').waitFor({ state: 'attached' })
  await board.locator('button.hd-row').first().click()
  await page.locator('.risk-card').first().waitFor()
  assert.deepEqual(errors, [])
  console.log('Dashboard UI passed')
} finally {
  await browser?.close()
  server.kill()
  await rm(dir, { recursive: true, force: true, maxRetries: 4 })
}

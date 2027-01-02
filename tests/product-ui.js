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
    CARELOOP_LOCAL_DEMO: '1',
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
  const shot = async (name) => {
    for (const width of [1920, 1440, 1280, 1024, 768, 430, 390, 360, 320]) {
      await page.setViewportSize({ width, height: 960 })
      const delta = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      if (delta > 1) errors.push(name + ' ' + width + ': ' + delta)
      if (process.env.SHOTS && [1440, 390].includes(width)) {
        if (name === 'workflow')
          await page.locator('[data-work]').evaluate((el) => el.scrollIntoView({ block: 'center' }))
        else if (['history', 'medicine', 'vitals', 'calls', 'journal'].includes(name))
          await page
            .locator('[data-pane]:not([hidden])')
            .evaluate((el) => el.scrollIntoView({ block: 'center' }))
        else await page.evaluate(() => window.scrollTo(0, 0))
        await page.screenshot({ path: 'test-results/' + name + '-' + width + '.png' })
      }
    }
    console.log(name, errors)
    await page.setViewportSize({ width: 1440, height: 960 })
  }
  const click = (s) => page.locator(s).first().click()
  await page.goto(baseUrl + '/doctor')
  await click('[data-tt=home][data-i="1"]')
  await page.waitForSelector('#hospital')
  await shot('dashboard')
  await click('button.hd-row')
  await page.waitForSelector('.suite-tabs')
  await shot('profile')
  for (const i of [1, 2, 3, 4, 5]) {
    await click('[data-pt="' + i + '"]')
    await page.waitForSelector('[data-pane="' + i + '"]')
    await shot(['profile', 'history', 'medicine', 'vitals', 'calls', 'journal'][i])
  }
  await page.fill('[data-find=q]', 'zzzzzzzzzz')
  assert.match(await page.innerText('#match'), /Không có/)
  await page.fill('[data-find=q]', '')
  await click('[data-do=go][data-id=home]')
  await click('[data-tt=home][data-i="0"]')
  await click('#rows .case-row.chosen')
  await click('#detail [data-do=take]')
  await click('#detail [data-work] summary')
  await page.fill('[data-work] textarea', 'Đã trao đổi trong ca mẫu')
  await shot('workflow')
  await click('[data-work-save]')
  await page.waitForSelector('[data-work]:not([open])')
  await click('[data-do=go][data-id=analytics]')
  await page.waitForSelector('#analysis article')
  await page.route('**/api/state?page=analytics*', (r) => r.abort())
  await click('#apply-range')
  await page.waitForSelector('#analysis [role=alert]')
  await page.unroute('**/api/state?page=analytics*')
  await click('#apply-range')
  await page.waitForSelector('#analysis article')
  await shot('analytics')
  await click('[data-tt=analysis][data-i="2"]')
  if (process.env.SHOTS)
    await page
      .locator('#analysis article')
      .last()
      .screenshot({ path: 'test-results/benchmark.png' })
  const download = page.waitForEvent('download')
  await click('#csv')
  assert.match((await download).suggestedFilename(), /csv$/)
  await page.goto(baseUrl + '/patient?person=9')
  await page.waitForSelector('.caller-header')
  await page.focus('#large')
  await page.keyboard.press('Enter')
  assert.equal(await page.getAttribute('#large', 'aria-pressed'), 'true')
  await click('#contrast')
  await shot('patient-large')
  await click('#contrast')
  await click('#large')
  await shot('patient')
  await click('#agenda')
  await page.waitForSelector('.comfort-info[open]')
  if (process.env.SHOTS)
    await page.locator('.comfort-info').screenshot({ path: 'test-results/agenda.png' })
  await page.keyboard.press('Escape')
  for (const mode of ['analytics', 'demo']) {
    const r = await context.request.get(baseUrl + '/api/state?page=' + mode, {
      headers: { 'X-CareLoop-Client': 'patient' },
    })
    assert.equal(r.status(), 403)
  }
  await page.goto(baseUrl + '/admin')
  await page.waitForSelector('#home-metrics')
  for (const mode of ['analytics', 'demo']) {
    const r = await context.request.get(baseUrl + '/api/state?page=' + mode, {
      headers: { 'X-CareLoop-Client': 'admin' },
    })
    assert.equal(r.status(), 403)
  }
  await page.goto(baseUrl + '/demo')
  await click('#run')
  await page.waitForFunction(() => document.querySelector('progress').value === 2)
  assert.match(await page.innerText('#actual'), /^Đạt/)
  await shot('demo')
  for (const i of [8, 12]) {
    await page
      .locator('#choices button')
      .nth(i - 1)
      .click()
    await click('#run')
    await page.waitForFunction(() => document.querySelector('progress').value === 2)
    assert.match(await page.innerText('#actual'), /^Đạt/)
  }
  await click('#reset')
  assert.equal(await page.innerText('#actual'), 'Chưa chạy')
  assert.deepEqual(errors, [])
  console.log('Suite UI passed')
} finally {
  await browser?.close()
  server.kill()
  await rm(dir, { recursive: true, force: true, maxRetries: 4 })
}

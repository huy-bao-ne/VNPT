// Thử màn hình An toàn dùng thuốc bằng trình duyệt thật: điều dưỡng nhận và chuyển, bác sĩ kết luận.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { chromium } from 'playwright-core'
import { createStore } from '../src/store.js'
import { medicineTalk } from './medicine-talk.js'

const dir = await mkdtemp(join(tmpdir(), 'careloop-med-'))
const path = join(dir, 'ui.db')
const store = createStore(path, true)
const talk = medicineTalk(store, 'Amlodipin')
talk(['Bác uống ni mô đi pin rồi cháu ạ'])
talk(['Bác uống cái thuốc a mờ lô gì đó rồi.', 'Bác không nhớ nữa.'])
talk(['Bác uống thuốc tên là omeprazol', 'ô mê pra zôn'])
talk(['Bác uống amlodipin với một viên nữa', 'Losartan', 'À nhầm, metformin'])
store.db.close()
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VNPT|CARELOOP)_/.test(k))) // prettier-ignore
const password = crypto.randomUUID()
const server = spawn(process.execPath, ['server.js'], {
  env: { ...env, CARELOOP_TEST: '1', CARELOOP_SKIP_ENV: '1', BIND_HOST: '127.0.0.1', DATABASE_URL: '', REDIS_URL: '', VOICE_URL: '', CARELOOP_DOCTOR_PASSWORD: password, CARELOOP_ADMIN_PASSWORD: password, CARELOOP_PATIENT_PASSWORD: password, PORT: '0', CARELOOP_DB: path }, // prettier-ignore
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  const line = await new Promise((resolve, reject) => {
    createInterface({ input: server.stdout }).once('line', resolve)
    server.once('exit', () => reject(Error('Máy chủ dừng')))
  })
  const base = line.split(' ')[1]
  browser = await chromium.launch({
    ...(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: process.env.BROWSER_CHANNEL || 'msedge' }), // prettier-ignore
    headless: true,
  })
  const errors = []
  const open = async (portal) => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 960 } })).newPage() // prettier-ignore
    page.setDefaultTimeout(15000)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(base + '/' + portal)
    await page.locator('[data-do=go][data-id=medsafe]').click()
    await page.locator('.med-card').first().waitFor()
    return page
  }
  const shot = async (page, name) => {
    if (!process.env.SHOTS) return
    await mkdir('test-results', { recursive: true })
    await page.screenshot({ path: `test-results/medicine-${name}.png` })
  }

  const nurse = await open('nurse')
  assert.equal(await nurse.locator('.med-card').count(), 4)
  const first = nurse.locator('.med-card').first()
  assert.match(await first.innerText(), /NB-\d{4}[\s\S]*tên dễ nhầm[\s\S]*ni mô đi pin[\s\S]*Amlodipin[\s\S]*Nimodipin/i) // prettier-ignore
  await shot(nurse, 'list')
  for (const width of [1440, 1024, 768, 390, 320]) {
    await nurse.setViewportSize({ width, height: 930 })
    const over = await nurse.locator('#content').evaluate((el) => el.scrollWidth - el.clientWidth)
    assert(over <= 1, `Tràn ngang ở ${width}: ${over}`)
  }
  await shot(nurse, 'phone')
  await nurse.setViewportSize({ width: 1440, height: 960 })
  await first.click()
  await nurse.locator('.med-detail').waitFor()
  assert.equal(await nurse.locator('#med-form select').count(), 0)
  await nurse.locator('[data-do=med-take]').click()
  await nurse.getByText('Đang xử lý:').waitFor()
  await nurse.locator('#med-form textarea').fill('Gọi lại, người nhà chưa tìm thấy hộp')
  await nurse.locator('#med-form button').click()
  await nurse.getByText('Đã lưu ghi chú').waitFor()
  await nurse.locator('[data-do=med-doctor]').click()
  await nurse.getByText('Đã chuyển việc').waitFor()

  await nurse.locator('dialog [data-do=dismiss]').click()
  // Nhiều thuốc qua nhiều lượt: màn hình và API cùng thấy đủ từng thuốc, lượt nói và lời đã sửa.
  const many = nurse.locator('.med-card', { hasText: 'với một viên nữa' })
  const id = await many.getAttribute('data-id')
  await many.click()
  const ledger = nurse.locator('.med-ledger')
  await ledger.waitFor()
  assert.equal(await ledger.locator('li').count(), 2)
  assert.match(
    await ledger.innerText(),
    /Amlodipin[\s\S]*nghe ở lượt 2[\s\S]*Lượt 4: người bệnh sửa lời/,
  )
  await shot(nurse, 'ledger')
  // Bắt đúng lời đáp của API mà màn hình gọi, để có phiên đăng nhập thật.
  await nurse.locator('dialog [data-do=dismiss]').click()
  const [reply] = await Promise.all([
    nurse.waitForResponse((r) => r.url().endsWith('/api/medication-checks/' + id)),
    many.click(),
  ])
  const api = await reply.json()
  assert.deepEqual(api.medications.map((m) => m.id), ['T1', 'T2']) // prettier-ignore
  assert.equal(api.requiresReview, true)
  assert.equal(api.medications[1].history.length, 2)
  await nurse.locator('dialog [data-do=dismiss]').click()

  const doctor = await open('doctor')
  await doctor.locator('.med-card').first().click()
  await doctor.locator('.med-detail').waitFor()
  await doctor.getByText('Nguồn:').waitFor()
  await shot(doctor, 'detail')
  await doctor.locator('#med-form select').selectOption('misheard')
  await doctor.locator('#med-form input').fill('Amlodipin 5 mg')
  await doctor.locator('#med-form textarea').fill('Gọi lại, đọc nhãn hộp')
  await doctor.locator('#med-form button').click()
  await doctor.getByText('Đã lưu kết luận').waitFor()
  const two = await doctor.locator('.med-two').innerText()
  assert.match(two, /Nimodipin[\s\S]*Máy nghe nhầm tên/)
  await doctor.getByText('Lịch sử thay đổi').click()
  assert.equal(await doctor.locator('.med-log li').count(), 6)
  await doctor.locator('dialog [data-do=dismiss]').click()
  await doctor.locator('[data-tt=medsafe][data-i="2"]').click()
  assert.match(await doctor.locator('.med-bars').first().innerText(), /Amlodipin[\s\S]*1/)
  await shot(doctor, 'stats')
  assert.deepEqual(errors, [])
  console.log('Màn hình An toàn dùng thuốc đạt')
} finally {
  await browser?.close()
  server.kill()
  await rm(dir, { recursive: true, force: true, maxRetries: 4 })
}

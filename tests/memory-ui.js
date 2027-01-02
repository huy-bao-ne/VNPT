// Demo ba ngày trên trình duyệt thật: hai cuộc gọi trước đã có trong kho, cuộc thứ ba gọi tại đây.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
import { PATIENT, prepareDemo } from '../deploy/demo-memory.js'

const dir = await mkdtemp(join(tmpdir(), 'careloop-memory-'))
const db = join(dir, 'memory.db')
const [first] = prepareDemo(db)
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('VNPT_') && !k.startsWith('CARELOOP_')),
)
const server = spawn(process.execPath, ['server.js'], {
  env: {
    ...env,
    CARELOOP_TEST: '1',
    CARELOOP_SKIP_ENV: '1',
    BIND_HOST: '127.0.0.1',
    DATABASE_URL: '',
    REDIS_URL: '',
    VOICE_URL: '',
    PORT: '0',
    CARELOOP_DB: db,
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const shot = async (page, name) =>
  process.env.SHOTS && page.screenshot({ path: `test-results/${name}.png` })
let browser
try {
  const line = await new Promise((resolve, reject) => {
    createInterface({ input: server.stdout }).once('line', resolve)
    server.once('exit', () => reject(Error('Server stopped')))
  })
  const baseUrl = line.split(' ')[1]
  browser = await chromium.launch({
    ...(process.env.BROWSER_PATH
      ? { executablePath: process.env.BROWSER_PATH }
      : { channel: process.env.BROWSER_CHANNEL || 'msedge' }),
    headless: true,
  })
  const errors = []
  const open = async (path, viewport) => {
    const page = await (await browser.newContext({ viewport })).newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(12000)
    await page.goto(baseUrl + path)
    return page
  }

  // Người bệnh: mọi dữ liệu trình duyệt nhận được đều được kiểm tra, không chỉ phần nhìn thấy.
  const phone = await open('/patient?person=' + PATIENT, { width: 390, height: 844 })
  let received = ''
  phone.on('response', async (r) => {
    if (r.url().includes('/api/')) received += await r.text().catch(() => '')
  })
  await phone.locator('[data-act=start]').first().click()
  await phone.locator('[data-act=choice]').nth(1).click()
  await phone
    .getByText(/chưa xác minh được/)
    .first()
    .waitFor()
  assert.doesNotMatch(received, /chóng mặt|quên uống thuốc|"plan"/)
  await phone.locator('[data-act=choice]').first().click()
  await phone
    .getByText(/hôm qua bác nói là đã đỡ chóng mặt/)
    .first()
    .waitFor()
  await shot(phone, 'memory-phone')
  // Trả lời theo câu hỏi đang hiện, vì câu hỏi về thuốc phụ thuộc giờ gọi.
  const answers = [
    [/còn thấy chóng mặt/, 'Hết hẳn rồi cháu.'],
    [/đã uống thuốc theo đơn/, 'Bác uống rồi.'],
    [/trước khi ăn sáng/, 'Có cháu ạ.'],
    [/huyết áp của bác là/, '128/80'],
    [/khó chịu gì khác/, 'Không ạ.'],
  ]
  let question = phone.getByText(answers[0][0]).first()
  for (let i = 0; i < answers.length; i++) {
    const shown = await question.innerText()
    const text = answers.find(([about]) => about.test(shown))[1]
    const replied = phone.waitForResponse((r) => r.url().endsWith('/turn'))
    const choice = phone.locator('[data-act=choice]').filter({ hasText: text }).first()
    if (await choice.count()) await choice.click()
    else {
      if (!(await phone.locator('#reply-input').isVisible()))
        await phone.locator('.extra-tools summary').click()
      await phone.fill('#reply-input', text)
      await phone.locator('#patient-reply button').click()
    }
    const { turns, phase } = await (await replied).json()
    question = phone.getByText(turns.at(-1).text).first()
    await question.waitFor()
    if (phase === 'done') break
  }
  await phone
    .getByText(/Cháu xin phép kết thúc cuộc gọi/)
    .first()
    .waitFor()
  assert.doesNotMatch(received, /"plan"|"recall"|memory_log/)

  // Bác sĩ: xem diễn biến ba ngày và lần về đúng câu nói gốc.
  const doctor = await open('/doctor', { width: 1440, height: 1000 })
  await doctor.locator('[data-tt=home][data-i="0"]').waitFor()
  await doctor.evaluate((id) => {
    const b = document.createElement('button')
    b.dataset.do = 'person'
    b.dataset.id = id
    b.id = 'open-profile'
    document.body.append(b)
  }, PATIENT)
  await doctor.evaluate(() => document.querySelector('#open-profile').click())
  await doctor.locator('.ehr-page .suite-tabs [data-pt="4"]').click()
  const card = doctor.locator('.ehr-page .memory-card')
  await card.waitFor()
  const center = (page) =>
    page.evaluate(() =>
      document.querySelector('.ehr-page .memory-card').scrollIntoView({ block: 'start' }),
    )
  const row = card
    .locator('.memory-row')
    .filter({ has: doctor.locator('.between b', { hasText: 'Chóng mặt' }) })
  await row.getByText('Đã hết').first().waitFor()
  await row.locator('summary').click()
  assert.equal(await row.locator('.memory-source li').count(), 3)
  assert.equal(await card.locator('.memory-calls li').count(), 3)
  await center(doctor)
  await shot(doctor, 'memory-card')
  await row.getByText(`Cuộc gọi #${first.id}, lượt 4`).click()
  await doctor
    .locator('.turn-focus')
    .getByText('Hôm nay bác hơi chóng mặt, sáng nay bác quên uống thuốc.')
    .waitFor()
  await shot(doctor, 'memory-source')
  await doctor.locator('dialog [data-do=dismiss]').first().click()

  // Sửa trí nhớ, thêm chỉ dẫn, bỏ một điều.
  await row.getByRole('button', { name: 'Sửa' }).click()
  await doctor.fill('#memory-form textarea', 'Chóng mặt khi đứng dậy')
  await doctor.selectOption('#memory-form select', 'improving')
  await shot(doctor, 'memory-edit')
  await doctor.getByRole('button', { name: 'Lưu', exact: true }).click()
  await card.getByText('Chóng mặt khi đứng dậy').first().waitFor()
  await card.getByText('Bác sĩ sửa').first().waitFor()
  await card.getByRole('button', { name: 'Thêm chỉ dẫn' }).click()
  await doctor.fill('#memory-form textarea', 'Bác nhớ mang theo sổ đo huyết áp khi đi khám')
  await doctor.getByRole('button', { name: 'Lưu', exact: true }).click()
  const order = card.locator('.memory-row').filter({ hasText: 'mang theo sổ' })
  await order.first().waitFor()
  await order.getByRole('button', { name: 'Sửa' }).click()
  await doctor.getByRole('button', { name: 'Bỏ khỏi trí nhớ' }).click()
  await order.waitFor({ state: 'detached' })
  await doctor.setViewportSize({ width: 390, height: 844 })
  await center(doctor)
  assert(await doctor.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await shot(doctor, 'memory-mobile')

  // Màn hình quản trị viên không có tên hay nội dung trí nhớ của người bệnh.
  const admin = await open('/admin', { width: 1440, height: 900 })
  await admin.getByRole('button', { name: 'Ca trực & Đầu số' }).first().waitFor()
  assert.doesNotMatch(await admin.locator('body').innerText(), /chóng mặt khi đứng dậy/i)
  assert.deepEqual(errors, [])
  console.log('Memory UI test passed')
} finally {
  await browser?.close()
  server.kill()
  await rm(dir, { recursive: true, force: true, maxRetries: 4 })
}

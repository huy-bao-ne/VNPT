// Quyền điều dưỡng, nhật ký xem hồ sơ và xóa dữ liệu theo yêu cầu trên trình duyệt thật.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
import { PATIENT, prepareDemo } from '../deploy/demo-memory.js'

const dir = await mkdtemp(join(tmpdir(), 'careloop-security-'))
const db = join(dir, 'security.db')
prepareDemo(db)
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

  const ask = (page, method, path, body) =>
    page.evaluate(
      async ([method, path, body]) => {
        const portal = document.body.dataset.portal
        const r = await fetch('/api/' + path, {
          method,
          headers: { 'Content-Type': 'application/json', 'X-CareLoop-Client': portal },
          body: body && JSON.stringify(body),
        })
        return [r.status, await r.json()]
      },
      [method, path, body],
    )
  const doctor = await open('/doctor', { width: 1440, height: 1000 })
  const person = async (page, path) => {
    await page.goto(baseUrl + path)
    await page.getByRole('button', { name: 'Người bệnh', exact: true }).first().click()
    await page.locator(`[data-do=person][data-id="${PATIENT}"]`).first().click()
    await page.locator('.board').waitFor()
  }
  await person(doctor, '/doctor')
  assert.equal(await doctor.locator('[data-do=erase]').isVisible(), true)
  await shot(doctor, 'security-doctor')
  const [, profile] = await ask(doctor, 'GET', 'people/' + PATIENT)
  const { name } = profile.person

  // Điều dưỡng: cổng và phiên riêng, không thấy nút của bác sĩ, máy chủ cũng chặn.
  const nurse = await open('/nurse', { width: 1440, height: 1000 })
  await nurse.locator('.profile').getByText('Điều dưỡng', { exact: true }).waitFor()
  assert.equal(await nurse.getByRole('button', { name: 'Phác đồ & Câu hỏi AI' }).count(), 0)
  await person(nurse, '/nurse')
  for (const action of ['erase', 'memory-edit', 'memory-add', 'report-confirm'])
    for (const el of await nurse.locator(`[data-do=${action}]`).all())
      assert.equal(await el.isVisible(), false, action)
  await shot(nurse, 'security-nurse')
  const [, { cases }] = await ask(nurse, 'GET', 'state?page=cases&filter=new')
  const caseId = cases[0].id
  assert.equal((await ask(nurse, 'POST', `cases/${caseId}/take`, {}))[0], 200)
  assert.equal((await ask(nurse, 'POST', `cases/${caseId}/note`, { note: 'Đã gọi lại.' }))[0], 200)
  for (const [path, body] of [
    [`cases/${caseId}/ai-review`, { verdict: 'agree', sign: 'ổn định' }],
    [`people/${PATIENT}/erase`, { name }],
    ['governance', { protocol: { code: 'THA-v2.1' } }],
  ])
    assert.equal((await ask(nurse, 'POST', path, body))[0], 403, path)
  assert.equal((await ask(nurse, 'GET', 'vnpt'))[0], 403)
  const closing = { note: 'Đã gọi lại, bác đã đỡ.' }
  assert.equal((await ask(nurse, 'POST', `cases/${caseId}/close`, closing))[0], 403)
  assert.equal((await ask(doctor, 'POST', `cases/${caseId}/close`, closing))[0], 200)

  // Hai phiên cùng mở, không phiên nào thay phiên kia.
  assert.equal((await ask(doctor, 'GET', 'session'))[1].role, 'doctor')
  assert.equal((await ask(nurse, 'GET', 'session'))[1].role, 'nurse')
  await nurse.close()

  // Bác sĩ xóa dữ liệu theo yêu cầu.
  const [, mine] = await ask(doctor, 'GET', 'people/' + PATIENT)
  for (const c of mine.cases.filter((c) => c.status !== 'closed')) {
    await ask(doctor, 'POST', `cases/${c.id}/take`, {})
    await ask(doctor, 'POST', `cases/${c.id}/close`, { note: 'Đã liên hệ và xử lý xong.' })
  }
  await person(doctor, '/doctor')
  await doctor.locator('[data-do=erase]').click()
  await doctor.locator('#erase input').fill('Tên Khác')
  await doctor.getByRole('button', { name: 'Xóa vĩnh viễn' }).click()
  await doctor.getByText('Họ tên nhập lại chưa khớp.').first().waitFor()
  await doctor.locator('#erase input').fill(name)
  await shot(doctor, 'security-erase')
  await doctor.getByRole('button', { name: 'Xóa vĩnh viễn' }).click()
  await doctor.getByText('Đã xóa dữ liệu theo yêu cầu').first().waitFor()
  assert.equal((await ask(doctor, 'GET', 'people/' + PATIENT))[0], 410)
  const [, list] = await ask(doctor, 'GET', 'state?page=people')
  assert(!JSON.stringify(list).includes(name))

  // Quản trị viên: thấy ai đã mở hồ sơ nào bằng mã ẩn danh, và bảng chính sách lưu trữ.
  const admin = await open('/admin', { width: 1440, height: 1000 })
  await admin.getByRole('button', { name: 'Hệ thống và dữ liệu' }).click()
  await admin.getByRole('button', { name: 'Bảo mật & Ghi âm' }).click()
  let text = ''
  const tabs = admin.locator('[data-tt=vault]')
  await tabs.first().waitFor()
  for (const tab of await tabs.all()) {
    await tab.click()
    text += await admin.locator('main').innerText()
  }
  assert(text.includes('Chính sách lưu trữ và xóa dữ liệu'))
  for (const word of ['view_record', 'erase_person', 'denied', '(nurse)', '365 ngày'])
    assert(text.includes(word), word)
  assert(!text.includes(name))
  await shot(admin, 'security-vault')
  await admin.setViewportSize({ width: 390, height: 844 })
  assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log(
    'Đạt: quyền điều dưỡng, xóa dữ liệu theo yêu cầu, nhật ký truy cập và chính sách lưu trữ.',
  )
} finally {
  await browser?.close()
  server.kill()
  if (server.exitCode === null) await new Promise((r) => server.once('exit', r))
  await rm(dir, { recursive: true, force: true, maxRetries: 5 })
}

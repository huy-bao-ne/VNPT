// Quy trình đầy đủ trên trình duyệt: báo cáo đầu ngày → hồ sơ → bằng chứng → sửa → xác nhận,
// rồi người bệnh gọi cuộc thứ bảy và báo cáo đổi theo.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { REPORT_PATIENT, prepareReport } from '../deploy/demo-report.js'

const folder = mkdtempSync(join(tmpdir(), 'careloop-report-'))
const path = join(folder, 'demo.sqlite')
await prepareReport(path)

// Dịch vụ GenAI giả: ghi lại những gì được gửi đi và trả câu theo từng tình huống.
const sent = []
let reply = (n) => 'Trong tuần qua, hệ thống {f1}. ' + n + '.'
const genAi = createServer((req, res) => {
  let body = ''
  req.on('data', (x) => (body += x))
  req.on('end', () => {
    // Cùng một địa chỉ còn nhận câu hỏi phân loại ý định khi người bệnh trả lời.
    if (!body.includes('patient_summary')) return res.end('{}')
    sent.push(body)
    const facts = JSON.parse(JSON.parse(body).messages[1].content)
    const rest = facts.slice(2).map((f) => `{${f.ma}}`)
    const text = reply('Đồng thời ghi nhận ' + [...rest, '{f2}'].join(', '))
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ text }) } }] }))
  })
}).listen(0)
await new Promise((r) => genAi.once('listening', r))

const server = spawn(process.execPath, ['server.js'], {
  env: {
    ...process.env,
    PORT: '0',
    CARELOOP_DB: path,
    // Không đọc khóa thật trong .env, dịch vụ ngoài đều là bản giả trong bài kiểm này.
    CARELOOP_SKIP_ENV: '1',
    CARELOOP_LOCAL_DEMO: '1',
    DATABASE_URL: '',
    REDIS_URL: '',
    ...(process.argv.includes('--no-genai')
      ? { VNPT_GENAI_URL: '' }
      : {
          VNPT_GENAI_URL: `http://127.0.0.1:${genAi.address().port}/`,
          VNPT_GENAI_ACCESS_TOKEN: 'khoa-thu',
          VNPT_GENAI_TOKEN_ID: 'thu',
          VNPT_GENAI_TOKEN_KEY: 'thu',
        }),
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const base = await new Promise((done, fail) => {
  server.stdout.on('data', (x) => {
    const m = String(x).match(/http:\/\/127\.0\.0\.1:\d+/)
    if (m) done(m[0])
  })
  server.once('exit', () => fail(Error('Máy chủ dừng sớm')))
})
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_PATH || undefined,
  channel: process.env.BROWSER_PATH ? undefined : 'msedge',
})
const errors = []
const shot = (page, name) =>
  process.env.SHOTS &&
  page.screenshot({ path: `test-results/${name}.png`, fullPage: name !== 'report-evidence' })
try {
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 } })
  const doctor = await context.newPage()
  doctor.on('pageerror', (e) => errors.push(e.message))
  doctor.setDefaultTimeout(8000)
  await doctor.goto(base + '/doctor')

  // 1. Mở máy đầu ngày là biết bao nhiêu người cần xem và vì sao.
  const brief = doctor.locator('section.briefing')
  await brief.getByText(/Hôm nay có \d+ bệnh nhân cần ưu tiên xem xét/).waitFor()
  assert.match(await brief.locator('.brief-reasons').innerText(), /Chóng mặt 2/)
  const mine = brief.locator('.brief-list li').filter({ hasText: 'Vũ Quốc Huy' })
  assert.match(await mine.innerText(), /Chóng mặt trên nền/)
  await shot(doctor, 'briefing')

  // 2. Bảng tổng hợp dùng đúng số liệu đã dựng trong một tháng demo.
  await mine.getByRole('button', { name: 'Xem tổng hợp' }).click()
  const card = doctor.locator('.report-card')
  await card.getByText('Chờ bác sĩ xem xét').waitFor()
  await card.getByText('Xác nhận báo cáo').waitFor()
  const row = (name) => card.locator('.report-table tr').filter({ hasText: name })
  assert.match(await row('Cuộc gọi thành công').innerText(), /4\/6/)
  assert.match(await row('Lần báo chóng mặt').innerText(), /2/)
  assert.match(await row('Lần báo quên uống thuốc').innerText(), /2/)
  assert.match(await row('Huyết áp trung bình').innerText(), /148\/92 mmHg\s*Tăng/)
  assert.match(await row('Xu hướng nguy cơ').innerText(), /Tăng/)
  await shot(doctor, 'report')
  const claims = await card.locator('.report-summary').innerText()
  assert.match(claims, /trò chuyện được 4 trong 6 cuộc gọi/)
  if (!process.argv.includes('--no-genai')) {
    assert.match(claims, /VNPT GenAI viết câu nối/)
    // Không gửi tên, số đo hay lời kể ra ngoài.
    assert(sent.length > 0)
    for (const body of sent) {
      const given = JSON.parse(body).messages[1].content
      assert.doesNotMatch(given, /Quốc|Metformin|cháu/)
      assert.doesNotMatch(given.replace(/f\d/g, ''), /\d/)
    }
  } else assert.match(claims, /Viết theo mẫu/)

  // 3. Bằng chứng dẫn tới đúng câu nói trong đúng cuộc gọi, và tới từng số đo.
  await row('Lần báo chóng mặt').getByRole('button').click()
  await doctor.locator('dialog q', { hasText: 'Hôm nay bác hơi chóng mặt' }).waitFor()
  await shot(doctor, 'report-evidence')
  await doctor
    .locator('dialog li', { hasText: 'Hôm nay bác hơi chóng mặt' })
    .getByRole('button')
    .click()
  await doctor.locator('.turn-focus', { hasText: 'Hôm nay bác hơi chóng mặt' }).waitFor()
  await doctor.locator('dialog [aria-label=Đóng]').click()
  await row('Huyết áp trung bình').getByRole('button').click()
  await doctor
    .locator('dialog li', { hasText: '155/95 mmHg' })
    .getByText('Máy đo huyết áp')
    .waitFor()
  await doctor.locator('dialog [aria-label=Đóng]').click()
  await card.locator('.claim', { hasText: 'mức nguy cơ là' }).click()
  await doctor.locator('dialog q').first().waitFor()
  await doctor.locator('dialog [aria-label=Đóng]').click()

  // 4. Bác sĩ sửa một nhận định, bỏ một nhận định, rồi xác nhận. Chữ cũ vẫn còn.
  const item = (text) => card.locator('.report-item').filter({ hasText: text })
  await item('Chóng mặt được báo').getByRole('button', { name: 'Sửa' }).click()
  await doctor.fill('#report-form [name=text]', 'Chóng mặt khi đứng dậy nhanh, hai lần trong tuần.')
  await doctor.locator('#report-form .primary').click()
  await item('Chóng mặt khi đứng dậy nhanh').locator('del').waitFor()
  await item('Việc dùng thuốc').getByRole('button', { name: 'Sửa' }).click()
  await doctor.locator('#report-form [data-do=report-drop]').click()
  await doctor.getByText('Ghi lý do bỏ nhận định, từ 5 ký tự.').waitFor()
  await doctor.fill('#report-form [name=note]', 'Đã gọi lại, bác uống bù rồi')
  await doctor.locator('#report-form [data-do=report-drop]').click()
  await card.locator('.report-item.dropped', { hasText: 'Việc dùng thuốc' }).waitFor()
  assert.doesNotMatch(await card.locator('.report-summary').innerText(), /quên uống thuốc/)
  await card.getByText('Đã chỉnh sửa, chờ xác nhận').waitFor()
  await card.getByRole('button', { name: 'Xác nhận báo cáo' }).click()
  await card.getByText('Bác sĩ đã xác nhận').waitFor()
  await shot(doctor, 'report-reviewed')
  await card.getByRole('button', { name: /Lịch sử báo cáo/ }).click()
  await doctor.locator('dialog', { hasText: 'Lý do: Đã gọi lại, bác uống bù rồi' }).waitFor()
  await doctor.locator('dialog [data-do=report-version]').last().click()
  await doctor.locator('dialog h2', { hasText: 'Báo cáo #1' }).waitFor()
  await doctor.locator('dialog [aria-label=Đóng]').click()

  // 5. Người bệnh gọi hôm nay. Báo cáo tự đổi, bản đã xác nhận vẫn xem lại được.
  const phone = await context.newPage()
  phone.on('pageerror', (e) => errors.push(e.message))
  phone.setDefaultTimeout(8000)
  await phone.goto(base + '/patient?person=' + REPORT_PATIENT)
  await phone.locator('[data-act=start]').click()
  await phone.locator('[data-act=choice]').first().click()
  const still = phone.getByText(/còn thấy chóng mặt không ạ/).first()
  await still.waitFor()
  if (!(await phone.locator('#reply-input').isVisible()))
    await phone.locator('.extra-tools summary').click()
  await phone.fill('#reply-input', 'Bác vẫn còn chóng mặt.')
  await phone.locator('#patient-reply button').click()
  await row('Lần báo chóng mặt').getByText('3', { exact: true }).first().waitFor()
  assert.match(await row('Cuộc gọi thành công').innerText(), /5\/7/)
  await card.getByText(/Có dữ liệu mới sau bản đã xác nhận/).waitFor()
  await card.getByText('Chờ bác sĩ xem xét').waitFor()
  // Nhận định đã bỏ vẫn bỏ vì nguồn không đổi, chóng mặt có nguồn mới nên cần xem lại.
  await card.locator('.report-item.dropped', { hasText: 'giữ từ bản trước' }).waitFor()
  await item('Chóng mặt được báo trong 3 cuộc gọi').waitFor()

  // 6. Biểu đồ đọc được bằng bàn phím và không tràn trên điện thoại.
  await card.locator('.report-chart').focus()
  await doctor.keyboard.press('ArrowLeft')
  await doctor.keyboard.press('ArrowLeft')
  await card.locator('.chart-tip', { hasText: '155/95 mmHg' }).waitFor()
  // Trang vẽ lại khi có dữ liệu mới thì chú thích và vị trí bàn phím vẫn còn.
  const drawn = await card.elementHandle()
  if (!(await phone.locator('#reply-input').isVisible()))
    await phone.locator('.extra-tools summary').click()
  await phone.fill('#reply-input', 'Sáng nay bác uống thuốc rồi.')
  await phone.locator('#patient-reply button').click()
  await doctor.waitForFunction((el) => !el.isConnected, drawn)
  await card.locator('.chart-tip', { hasText: '155/95 mmHg' }).waitFor()
  assert(await card.locator('.report-chart').evaluate((el) => el === document.activeElement))
  await doctor.setViewportSize({ width: 390, height: 844 })
  const wide = await doctor.evaluate(() =>
    [...document.querySelectorAll('.report-card *')]
      .filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
      .map((e) => e.className || e.tagName),
  )
  assert.deepEqual(wide, [])
  assert(await doctor.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  if (process.env.SHOTS) await shot(doctor, 'report-mobile')

  // 7. Quản trị viên không đọc được báo cáo cá nhân và danh sách tên người bệnh.
  const admin = await context.newPage()
  await admin.goto(base + '/admin')
  await admin.locator('main').waitFor()
  const status = await admin.evaluate(async (id) => {
    const get = (url, body) =>
      fetch('/api/' + url, {
        method: body ? 'POST' : 'GET',
        headers: { 'X-CareLoop-Client': 'admin', 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
    const state = await (await get('state?page=home')).json()
    return [
      (await get('briefing')).status,
      (await get(`people/${id}/reports/1`)).status,
      (await get(`people/${id}/report`, {})).status,
      (await get(`people/${id}/report/review`, { action: 'confirm', id: 1 })).status,
      state.briefing === undefined,
    ]
  }, REPORT_PATIENT)
  assert.deepEqual(status, [403, 403, 403, 403, true])
  assert.deepEqual(errors, [])
  console.log('Report UI test passed')
} finally {
  await browser.close()
  server.removeAllListeners('exit')
  server.kill()
  genAi.close()
  await new Promise((r) => setTimeout(r, 400))
  rmSync(folder, { recursive: true, force: true })
}

import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
import { PROFILES_60 } from '../datasets/profiles-60.js'
const dir = await mkdtemp(join(tmpdir(), 'careloop-'))
const secure = process.argv.includes('--secure')
const password = crypto.randomUUID()
const safeEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('VNPT_') && !k.startsWith('CARELOOP_')),
)
const server = spawn(process.execPath, ['server.js'], {
  env: {
    ...safeEnv,
    CARELOOP_TEST: secure ? '0' : '1',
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
  const click = (t) => page.getByRole('button', { name: t, exact: true }).first().click()
  const check = (t) => page.getByText(t, { exact: true }).first().waitFor()
  const homes = { doctor: 'Tổng quan ca trực', admin: 'Giám sát hệ thống' }
  // Vào cổng từ trang chọn cổng, bản có mật khẩu thì đăng nhập ngay tại cổng đó.
  const enter = async (role) => {
    await page.goto(baseUrl)
    assert.equal(await page.locator('.portal-card').count(), 4)
    await page.locator(`.portal-card[data-portal=${role}]`).click()
    if (secure) {
      await page.fill('#login input', password)
      await click('Đăng nhập')
    }
    await check(homes[role])
    assert.equal(new URL(page.url()).pathname, '/' + role)
  }
  const call = (path, body) =>
    page.evaluate(
      async ([url, data]) =>
        (
          await fetch('/api/' + url, {
            method: data ? 'POST' : 'GET',
            headers: {
              'Content-Type': 'application/json',
              'X-CareLoop-Client': document.body.dataset.portal,
            },
            ...(data ? { body: JSON.stringify(data) } : {}),
          })
        ).status,
      [path, body],
    )
  await enter('doctor')
  // Bốn mức nguy cơ: đếm, lọc danh sách rồi mở hồ sơ xem lý do.
  await page.locator('[data-tt=home][data-i="1"]').click()
  assert.equal(await page.locator('.risk-tile').count(), 4)
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/risk-home.png' })
  const actCount = Number(await page.locator('.risk-tile.risk-act strong').textContent())
  assert(actCount > 0)
  await page.locator('.risk-tile.risk-act').click()
  await page.locator('.risk-filter [data-id=act][aria-pressed=true]').waitFor()
  assert.equal(await page.locator('#rows .catalog-row').count(), actCount)
  assert.equal(await page.locator('#rows .risk-tag.risk-act').count(), actCount)
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/risk-list.png' })
  await page.locator('#rows .catalog-row').first().click()
  await page.locator('.risk-card.risk-act .risk-factors li').first().waitFor()
  assert.equal(await page.locator('.risk-card .risk-days i').count(), 7)
  await page
    .getByText(/chưa được chuyên gia y tế thẩm định/)
    .first()
    .waitFor()
  if (process.env.SHOTS)
    await page.locator('.risk-card').screenshot({ path: 'test-results/risk-card.png' })
  await click('Tổng quan')
  await page.locator('[data-tt=home][data-i="0"]').click()
  await page.evaluate(() => document.fonts.ready)
  async function snapshot(w, h) {
    await page.setViewportSize({ width: w, height: h })
    if (process.env.SHOTS) await page.screenshot({ path: 'test-results/' + w + '.png' })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await snapshot(1440, 960)
  await snapshot(390, 844)
  await page.locator('.case-row').first().click()
  await page.locator('#detail [data-do=take]').waitFor()
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/detail-mobile.png' })
  await click('Danh sách')
  await page.locator('.prio-chip.pr-2').click()
  await page.locator('.case-row .pill.p2').first().waitFor()
  await page.locator('header .urgent-link').click()
  await page.locator('#detail .pill.p0').waitFor()
  await click('Danh sách')
  await click('Xóa bộ lọc')
  await click('Thu gọn hoặc mở menu')
  await click('Tổng quan')
  await check('Tổng quan ca trực')
  await snapshot(1280, 800)
  await page.locator('[data-do=metric][data-id=cases-closed]').click()
  await page.locator('.range').waitFor()
  assert.equal(await page.locator('.case-row').count(), 9)
  await click('Tổng quan')
  await check('Tổng quan ca trực')
  await click('Mô phỏng cuộc gọi')
  await click('Bắt đầu cuộc gọi')
  await click('1954')
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/call.png' })
  await click('Chiều mang dép thấy hơi chật.')
  await click('Chân bác sưng lên.')
  await page.locator('dialog [data-do=focus]').click()
  // Mạng chậm: bấm nút kế tiếp khi lượt tiếp nhận chưa xong thì vẫn phải được thực hiện.
  await page.route('**/api/cases/*/take', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600))
    await route.continue()
  })
  await click('Tiếp nhận ca')
  // Bác sĩ điều chỉnh nhận định của AI, ca vẫn mở và cả hai nhận định đều được giữ.
  await click('Điều chỉnh')
  await page.fill('#ai-review-form textarea', 'Nghĩ nhiều tới phù do đứng lâu.')
  await click('Lưu kết quả kiểm định')
  await check('✓ Bác sĩ đã kiểm định')
  await page
    .locator('.ai-review-note')
    .getByText(/Nghĩ nhiều tới phù do đứng lâu.*AI ghi/)
    .waitFor()
  await click('Ghi hỗ trợ')
  await page.fill('#support textarea', 'Đã chuyển yêu cầu cho phòng khám.')
  await click('Lưu ghi chú')
  await page
    .locator('#live-case-timeline')
    .getByText(/Đã chuyển yêu cầu/)
    .waitFor()
  await click('Gọi lại xác nhận')
  await click('1954')
  await click('Chưa được hỗ trợ.')
  await page.locator('dialog [data-do=focus]').click()
  await click('Gọi lại xác nhận')
  await click('1954')
  await click('Đã được hỗ trợ rồi.')
  await page.locator('dialog [data-do=focus]').click()
  await check('Xem kết quả xử lý')
  await click('Mô phỏng cuộc gọi')
  await click('Bắt đầu cuộc gọi')
  await click('Phím 5 · Báo khẩn')
  await page.locator('dialog [data-do=focus]').click()
  await check('Chưa xác minh người nghe')
  await click('Xem nhật ký ca')
  await check('Báo người trực (mô phỏng)')
  await click('Đóng')
  await page.setViewportSize({ width: 390, height: 844 })
  await click('Thu gọn hoặc mở menu')
  await click('Người bệnh')
  await page.locator('#query').fill('tran van minh')
  await page.waitForFunction(() => document.querySelectorAll('.catalog-row').length === 1)
  await page.locator('.catalog-row').click()
  await check('Hồ sơ NB-0002')
  await check('CUSUM báo tăng chậm')
  await click('Quay lại')
  await click('Thu gọn hoặc mở menu')
  await click('Cuộc gọi AI')
  await click('Lịch sử đã gọi')
  await click('Trang sau')
  await check('2 / 5')
  await page.setViewportSize({ width: 1280, height: 800 })
  await click('Mô phỏng cuộc gọi')
  await click('Bắt đầu cuộc gọi')
  await click('Không bắt máy')
  await check('Không bắt máy (S1) · Dữ liệu mô phỏng')
  await click('Hoàn tất')
  await click('Mô phỏng cuộc gọi')
  await click('Bắt đầu cuộc gọi')
  await click('1954')
  await click('Dạo này bác ăn uống kém.')
  await click('Từ hôm qua, hôm nay bác thấy mệt hơn.')
  await page.locator('dialog [data-do=focus]').click()
  await page.locator('#detail').getByText('Cần kiểm tra triệu chứng').waitFor()
  await check('Phiếu tóm tắt A4')
  await check('Đã khớp câu gốc')
  await page.locator('#detail .summary-line').last().click()
  await page.locator('dialog .turn-focus').waitFor()
  await click('Đóng')
  await click('Cuộc gọi AI')
  await check('Lịch gọi định kỳ & Gọi nhắc S1')
  await click('Phác đồ & Câu hỏi AI')
  await check('Bộ câu hỏi & Ngưỡng cảnh báo lâm sàng có phiên bản (C4)')
  await page.locator('[data-do=editproto]').first().waitFor()
  assert.equal(await page.locator('.risk-rule').count(), 4)
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/risk-rules.png' })
  await click('Đối chiếu đơn thuốc')
  await click('Đọc và đối chiếu đơn')
  await click('Xác nhận đúng hồ sơ')
  assert.equal(await page.getByRole('button', { name: 'Bảo mật & Ghi âm' }).count(), 0)
  for (const [path, body] of [
    ['status'],
    ['vault'],
    ['operations/boost-staff', { addCount: 1 }],
    ['audio/khong-co/shred', {}],
    ['governance', { roster: { primaryDoctor: 'X' } }],
  ])
    assert.equal(await call(path, body), 403, 'bác sĩ: ' + path)

  // Luồng quản trị viên: giám sát và vận hành, không đọc hồ sơ hay xử lý ca.
  const doctorPage = page
  page = await newPage()
  await enter('admin')
  await check('Bảng giám sát hệ thống CareLoop × VNPT')
  assert.equal(await page.locator('.queue, .case-row, [data-do=simulate]').count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Người bệnh', exact: true }).count(), 0)
  for (const [path, body] of [
    ['people/1'],
    ['cases/1'],
    ['calls/1'],
    ['schedule'],
    ['calls', { person: 1 }],
    ['cases/1/take', {}],
    ['cases/1/ai-review', { verdict: 'agree', sign: 'x' }],
    ['governance', { protocol: { code: 'THA-v2.1' } }],
  ])
    assert.equal(await call(path, body), 403, 'quản trị viên: ' + path)
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/admin.png', fullPage: true })
  const capacity = () => page.locator('.load-summary-row b').nth(1).textContent()
  assert.equal(await capacity(), '5 ca')
  await click('Gọi thêm bác sĩ')
  await click('Gửi yêu cầu')
  await page.waitForFunction(
    () => document.querySelectorAll('.load-summary-row b')[1]?.textContent === '9 ca',
  )
  await click('Về định biên chuẩn')
  await page.waitForFunction(
    () => document.querySelectorAll('.load-summary-row b')[1]?.textContent === '5 ca',
  )
  const snapshotQuality = async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.SHOTS)
      await page.screenshot({ path: 'test-results/quality-mobile.png', fullPage: true })
    await page.setViewportSize({ width: 1280, height: 800 })
  }
  await click('Chi tiết kỹ thuật')
  await check('Vận hành hệ thống')
  await click('Đóng')
  await snapshot(390, 844)
  await page.setViewportSize({ width: 1280, height: 800 })
  await click('Ca trực & Đầu số')
  await page.fill('[name=backupDoctor]', 'BS. Thử Nghiệm')
  await click('Lưu cấu hình ca trực')
  await check('Đã cập nhật lịch trực và Voice Brandname')
  await click('Bảo mật & Ghi âm')
  await check('Kho ghi âm mã hóa D3 & Kho khóa C3 (AES-256-GCM · ổ đĩa máy chủ)')
  assert.equal(await page.locator('[data-do=playclip]').count(), 0)
  page.once('dialog', (d) => d.accept())
  await page.locator('[data-do=shredclip]').first().click()
  await page.getByText('Đã hủy khóa C3', { exact: true }).first().waitFor()
  await click('Dịch vụ VNPT AI')
  await check('Cấu hình tích hợp')
  await check('Dịch vụ và dữ liệu sử dụng')
  await click('Đồng bộ lịch hẹn từ VNPT HIS')
  await check('Chưa cấu hình HIS. Không thay đổi hồ sơ.')
  // Đánh giá chất lượng AI: điểm so mục tiêu, lọc từng câu, tải kết quả bản thu rồi xóa.
  await click('Đánh giá chất lượng AI')
  await page.locator('.goal-table tbody tr').nth(7).waitFor({ timeout: 60000 })
  assert.match(await page.locator('.quality-page').innerText(), /Chưa có giọng người thật/)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/quality.png', fullPage: true })
  await page.locator('[data-quality=region]').selectOption('central')
  await page.locator('[data-quality=show]').selectOption('all')
  const places = await page.locator('.quality-place').allTextContents()
  assert(places.length && places.every((t) => t.includes('Miền Trung')))
  const upload = (rows) =>
    page.locator('#quality-file').setInputFiles({
      name: 'careloop-quality.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({ format: 'careloop-quality/1', set: 'test', source: 'people', rows }),
      ),
    })
  await upload([{ id: 'LA-001', speakerId: 'B01', heard: 'x' }])
  await check('Tệp có mã câu không thuộc bộ này.')
  await upload([{ id: 'KT-001', speakerId: 'B01', heard: '<b>Chưa</b>', ageGroup: '70-79' }])
  await check('Đã thêm 1 câu vào trang đánh giá.')
  assert.equal(await page.locator('.quality-words b').count(), 0, 'Chữ nghe được phải được thoát')
  assert.match(await page.locator('.quality-page').innerText(), /giọng người thật, chấm/)
  page.once('dialog', (d) => d.accept())
  await click('Xóa lần chấm này')
  await check('Đã xóa lần chấm.')
  await snapshotQuality()

  // Thử nghiệm thực địa: mở phiên, máy tự gọi, ghi ba việc, chấm điểm, rồi rút đồng ý.
  await click('Thử nghiệm thực địa')
  await page.getByText('0/30 người').first().waitFor()
  assert.match(await page.locator('.field-page').innerText(), /Chưa có dữ liệu/)
  await page.locator('#field-form [name=code]').selectOption('T03')
  await page.fill('#field-form [name=person]', '58')
  for (const [name, value] of [
    ['ageGroup', '60-69'],
    ['device', 'laptop'],
    ['noise', 'fan'],
    ['consent', 'signed'],
  ])
    await page.locator(`#field-form [name=${name}]`).selectOption(value)
  await click('Mở phiên')
  await check('Phiên T03')
  for (const task of ['auto', 'advice', 'barge']) {
    const line = page.locator(`[data-task=${task}]`)
    await line.getByRole('button', { name: 'Bắt đầu' }).click()
    await line.getByRole('button', { name: 'Không làm được' }).click()
    await line.getByRole('button', { name: 'Làm lại' }).waitFor()
  }
  for (const box of await page.locator('#field-rate fieldset').all())
    await box.locator('label').nth(3).click()
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  if (process.env.SHOTS)
    await page.screenshot({ path: 'test-results/field-mobile.png', fullPage: true })
  await page.setViewportSize({ width: 1280, height: 800 })
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/field.png', fullPage: true })
  await click('Lưu điểm')
  await check('Đã lưu điểm của T03.')
  assert.equal(await page.locator('.field-marks tbody tr').count(), 6)
  if (process.env.SHOTS)
    await page.screenshot({ path: 'test-results/field-report.png', fullPage: true })
  page.once('dialog', (d) => d.accept())
  await click('Rút đồng ý')
  await check('Đã xóa dữ liệu của T03.')
  await click('Dữ liệu & Đo kiểm')
  await check('Ma trận 27 thành phần chức năng (4 khối chạy MVP)')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  // Thu giọng thật: phải có thư mục, đồng ý, nhóm tuổi và thiết bị thì mới ghi âm được.
  await click('Kho dữ liệu (20 bộ)')
  await page.evaluate(() => {
    window.showDirectoryPicker = () => navigator.storage.getDirectory()
  })
  await click('Thu 300 câu thực địa')
  assert.match(await page.locator('#line option').first().textContent(), /TD-\d{3}/)
  const canRecord = () => page.locator('#listen-line').isEnabled()
  await page.locator('#choose-folder').click()
  await page.getByText('0/300 lượt · Bộ thực địa').waitFor()
  for (const [id, value] of [
    ['#consent', 'signed'],
    ['#age-group', '80+'],
    ['#device', 'phone'],
  ]) {
    assert.equal(await canRecord(), false, 'Chưa chọn ' + id)
    await page.locator(id).selectOption(value)
  }
  assert.equal(await canRecord(), true)
  assert.equal(await page.locator('#to-vnpt').isChecked(), false)
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/record.png' })
  await page.keyboard.press('Escape')
  // Hai cổng mở cùng lúc, đăng xuất cổng này không ảnh hưởng cổng kia.
  const download = await page.evaluate(
    async () => (await fetch('/api/datasets?portal=admin&name=sentences_450')).status,
  )
  assert.equal(download, 200)
  await page.locator('button.profile').click()
  await click(secure ? 'Đăng xuất' : 'Về trang chọn cổng')
  await page.locator('.portal-card').first().waitFor()
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/home.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.close()
  page = doctorPage
  assert.equal(await call('people/1'), 200)

  // Kiểm tra Luồng 2 · Điện thoại Người bệnh (/patient) giao diện chữ lớn cho người cao tuổi
  // Kiểm tra đồng bộ giữa cổng và điện thoại ở đúng hồ sơ mẫu.
  const phone = await page.context().newPage()
  phone.on('pageerror', (e) => errors.push(e.message))
  phone.setDefaultTimeout(8000)
  await phone.setViewportSize({ width: 390, height: 844 })
  await phone.goto(baseUrl + '/patient?person=1')
  if (secure) {
    await phone.fill('#patient-login [name=password]', password)
    await phone.locator('#patient-login button').click()
  }
  await phone.locator('.greeting-box').waitFor()
  assert(!/Amlodipin|Tăng huyết áp/.test(await phone.locator('#app').innerText()))
  if (process.env.SHOTS) await phone.screenshot({ path: 'test-results/phone.png' })
  // Hai cửa sổ cùng trình duyệt giữ hai phiên riêng, người bệnh không đọc được hồ sơ và ca.
  const patientCall = (path, body, from = phone) =>
    from.evaluate(
      async ([url, data]) => {
        const r = await fetch('/api/' + url, {
          method: data ? 'POST' : 'GET',
          headers: { 'X-CareLoop-Client': 'patient', 'Content-Type': 'application/json' },
          ...(data ? { body: JSON.stringify(data) } : {}),
        })
        return { status: r.status, body: await r.json() }
      },
      [path, body],
    )
  for (const [path, body] of [
    ['people/1'],
    ['status'],
    ['cases/1/take', {}],
    ['calls', { person: 1, parent: 1 }],
    ['voice/tts', { caseId: 1 }],
  ])
    assert.equal((await patientCall(path, body)).status, 403, 'người bệnh: ' + path)
  assert.deepEqual(Object.keys((await patientCall('cases/1')).body), ['item'])
  assert.equal((await patientCall('state?page=home')).body.cases, undefined)
  assert.equal(await call('people/1'), 200)
  await phone.locator('[data-act=start]').click()
  await phone.locator('[data-act=choice]').first().click()
  await phone.getByText(/Thuốc sắp hết/).waitFor()
  if (process.env.SHOTS) await phone.screenshot({ path: 'test-results/question.png' })
  await phone.getByText(/Thuốc sắp hết/).click()
  await phone.getByText('Còn 2 viên Amlodipin', { exact: true }).click()
  await phone.locator('.result-card').waitFor()
  assert.equal(await phone.locator('[data-act=s4]').count(), 0)
  const code = (await phone.locator('.live-tracker span').textContent()).split(' · ')[0]
  await page.bringToFront()
  await click('Tổng quan')
  await page.fill('#query', code)
  await page.locator('.case-id').filter({ hasText: code }).waitFor()
  await click('Tiếp nhận ca')
  await click('Gọi lại xác nhận')
  await phone.bringToFront()
  await phone.locator('[data-act=pickup]').waitFor()
  assert.equal(await phone.locator('[data-act=start], .result-card').count(), 0)
  await phone.locator('[data-act=pickup]').click()
  await phone.locator('[data-act=choice]').first().click()
  await phone
    .locator('.choice-ok')
    .filter({ hasText: /đã được hỗ trợ|đã nhận được thuốc/i })
    .click()
  await phone.locator('.result-card').waitFor()
  await page.bringToFront()
  await page.locator('dialog [data-do=focus]').click({ timeout: 9000 })
  await check('Người bệnh đã xác nhận')
  await phone.close()
  await page.goto(baseUrl + '/patient')
  await check('GỌI KHẨN CẤP NGAY (PHÍM 5)')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await click('Nhận cuộc gọi hỏi thăm ngay')
  await check('PHÍM 5 · BÁO KHẨN CẤP NGAY')
  await click('PHÍM 5 · BÁO KHẨN CẤP NGAY')
  await check('Đã chuyển thông tin sang phòng khám')
  // Kịch bản demo: người bệnh đang ổn định báo nặng, màn hình bác sĩ tự hiện cảnh báo.
  const desk = await newPage()
  await desk.goto(baseUrl + '/doctor')
  await desk.locator('[data-tt=home][data-i="0"]').waitFor()
  const alarm = desk.locator('#alarm')
  // Cửa sổ người bệnh gọi, còn cửa sổ bác sĩ không tải lại trang.
  const send = async (path, body) => {
    const out = await patientCall(path, body, page)
    assert(out.status < 300, path + ' ' + JSON.stringify(out.body))
    return out.body
  }
  for (const path of ['alerts', 'stream'])
    assert.equal((await patientCall(path, undefined, page)).status, 403)
  const emergency = async (person) => {
    const c = await send('calls', { person })
    const year = PROFILES_60.find((p) => p.id === person).year
    await send('calls/' + c.id + '/turn', { text: String(year), version: 1 })
    const out = await send('calls/' + c.id + '/turn', {
      text: 'Bác đau tức ngực, khó thở',
      version: 3,
    })
    return out.caseId
  }
  // Nhận hết ca khẩn còn lại của các bước trước để thanh cảnh báo chỉ còn ca mới.
  await desk.bringToFront()
  while (await alarm.isVisible()) {
    const old = await alarm.locator('[data-do=take]').getAttribute('data-id')
    await alarm.locator('[data-do=take]').click()
    await desk.waitForFunction(
      (id) => document.querySelector('#alarm [data-do=take]')?.dataset.id !== id,
      old,
    )
  }
  const started = Date.now()
  const caseId = await emergency(9)
  await alarm.getByText(/Ca khẩn chưa có người nhận/).waitFor()
  assert(Date.now() - started < 3000, 'cảnh báo phải hiện trong 3 giây')
  await alarm.getByText(/Tự chuyển .* giây nếu chưa tiếp nhận/).waitFor()
  if (process.env.SHOTS) await desk.screenshot({ path: 'test-results/alarm.png' })
  await alarm.getByRole('button', { name: 'Đã xem' }).click()
  await alarm.getByText('Đã xem', { exact: true }).waitFor()
  await alarm.getByRole('button', { name: 'Tiếp nhận ngay' }).click()
  await alarm.waitFor({ state: 'hidden' })
  await desk.locator('#detail .risk-card.risk-urgent').waitFor()
  await desk.locator('#detail [data-do=manual]').click()
  await desk.fill('#manual textarea', 'Đã hỗ trợ và chuyển khám trong buổi thử.')
  await desk.getByRole('button', { name: 'Lưu và đóng ca' }).click()
  await desk.locator('#detail .risk-history summary').click()
  await desk
    .getByText(new RegExp('Mở ca khẩn CA-0*' + caseId))
    .first()
    .waitFor()
  await desk
    .getByText(/đóng ca •/)
    .first()
    .waitFor()
  if (process.env.SHOTS) {
    await desk.locator('#detail .risk-history').scrollIntoViewIfNeeded()
    await desk.screenshot({ path: 'test-results/history.png' })
  }
  // Đề xuất gọi bổ sung: bác sĩ duyệt ngay trên trang tổng quan.
  await desk.getByRole('button', { name: 'Tổng quan' }).first().click()
  await desk.locator('[data-do=task-accept]').first().waitFor()
  if (process.env.SHOTS) await desk.screenshot({ path: 'test-results/work.png', fullPage: true })
  await desk.locator('[data-do=task-accept]').first().click()
  await desk.getByText('Đã thêm lịch gọi hỏi thăm bổ sung').waitFor()
  await desk.getByText(/· 1 lịch bổ sung đã duyệt/).waitFor()
  // Không ai nhận: tiến trình cảnh báo thật chuyển người dự phòng theo thời hạn đã đặt.
  if (!secure) {
    const ops = await newPage()
    await ops.goto(baseUrl + '/admin')
    await ops.getByRole('button', { name: 'Ca trực & Đầu số' }).first().click()
    await ops.fill('#roster-form [name=backupEscalateSec]', '15')
    await ops.getByRole('button', { name: 'Lưu cấu hình ca trực' }).click()
    await ops.getByText('Đã cập nhật lịch trực và Voice Brandname').waitFor()
    assert.equal(await ops.locator('#alarm').isVisible(), false)
    await desk.bringToFront()
    await emergency(10)
    await alarm.getByText(/đã chuyển BS\. .*mô phỏng/).waitFor({ timeout: 22000 })
    await desk.setViewportSize({ width: 390, height: 844 })
    assert(await desk.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.SHOTS) await desk.screenshot({ path: 'test-results/alarm-mobile.png' })
  }
  assert.deepEqual(errors, [])
  console.log('Browser smoke test passed')
} finally {
  await browser?.close()
  server.kill()
  await rm(dir, { recursive: true, force: true, maxRetries: 4 })
}

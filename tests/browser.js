import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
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
    CARELOOP_NURSE_PASSWORD: password,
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
    channel: process.env.BROWSER_CHANNEL || 'msedge',
    headless: true,
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e)
  })
  await page.goto(line.split(' ')[1])
  const click = (t) => page.getByRole('button', { name: t, exact: true }).first().click()
  const check = (t) => page.getByText(t, { exact: true }).first().waitFor()
  if (secure) {
    const login = async (role) => {
      await page.selectOption('#login select', role)
      await page.fill('#login input', password)
      await click('Đăng nhập')
      await check('Tổng quan ca trực')
    }
    await login('doctor')
    await click('Phác đồ C4')
    await page.locator('[data-do=editproto]').first().waitFor()
    await page.locator('button.profile').click()
    await click('Đăng xuất')
    await login('nurse')
  }
  await check('Tổng quan ca trực')
  await page.evaluate(() => document.fonts.ready)
  async function snapshot(w, h) {
    await page.setViewportSize({ width: w, height: h })
    if (process.env.SHOTS) await page.screenshot({ path: 'test-results/' + w + '.png' })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await snapshot(1440, 960)
  await snapshot(390, 844)
  await snapshot(1280, 800)
  await click('Mô phỏng cuộc gọi')
  await click('Bắt đầu cuộc gọi')
  await click('1954')
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/call.png' })
  await click('Chiều mang dép thấy hơi chật.')
  await click('Chân bác sưng lên.')
  await page.locator('dialog [data-do=focus]').click()
  await click('Tiếp nhận ca')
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
  await click('Đóng')
  await click('Thu gọn hoặc mở menu')
  await click('Lịch sử gọi')
  await click('Trang sau')
  await check('2 / 5')
  await click('Thu gọn hoặc mở menu')
  await click('Vận hành')
  await check('Vận hành hệ thống')
  await click('Đóng')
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
  await click('Lịch gọi S1')
  await check('Lịch gọi định kỳ & Gọi nhắc S1')
  await click('Kho D1–D3 & Khóa')
  await check('Kho ghi âm mã hóa D3 & Kho khóa C3 (AES-256-GCM · ổ đĩa máy chủ)')
  await click('Phác đồ C4')
  await check('Bộ câu hỏi & Ngưỡng cảnh báo lâm sàng có phiên bản (C4)')
  await click('Hệ sinh thái VNPT')
  await check('Cấu hình tích hợp')
  await check('Dịch vụ và dữ liệu sử dụng')
  await click('Đồng bộ lịch hẹn từ VNPT HIS')
  await check('Chưa cấu hình HIS. Không thay đổi hồ sơ.')
  await click('Đọc và đối chiếu đơn')
  await click('Xác nhận đúng hồ sơ')
  await click('Đo kiểm & 27 khối')
  await check('Ma trận 27 thành phần chức năng (4 khối chạy MVP)')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))

  // Kiểm tra Luồng 2 · Điện thoại Người bệnh (/patient) giao diện chữ lớn cho người cao tuổi
  const baseUrl = line.split(' ')[1]
  await page.goto(baseUrl + '/patient')
  await check('GỌI KHẨN CẤP NGAY (PHÍM 5)')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await click('Nhận cuộc gọi hỏi thăm ngay')
  await check('PHÍM 5 · BÁO KHẨN CẤP NGAY')
  await click('PHÍM 5 · BÁO KHẨN CẤP NGAY')
  await check('Đã chuyển thông tin sang phòng khám')
  assert.deepEqual(errors, [])
  console.log('Browser smoke test passed')
} finally {
  await browser?.close()
  server.kill()
  await rm(dir, { recursive: true, force: true, maxRetries: 4 })
}

// Chạy bảy tình huống mất liên lạc trên trình duyệt thật, với micro giả lập bằng máy phát âm.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
import { wav } from '../web/voice-client.js'

const dir = await mkdtemp(join(tmpdir(), 'careloop-calls-'))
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
    CARELOOP_DB: join(dir, 'calls.db'),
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
    args: ['--autoplay-policy=no-user-gesture-required'],
  })
  const errors = []
  const watchErrors = (page) => page.on('pageerror', (e) => errors.push(e.message))

  // Rút ngắn các mốc qua đúng màn hình cấu hình của quản trị viên.
  const staff = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const ops = await staff.newPage()
  watchErrors(ops)
  await ops.goto(baseUrl + '/admin')
  await ops.getByRole('button', { name: 'Ca trực & Đầu số' }).first().click()
  for (const [key, value] of Object.entries({
    silenceAskSec: 5,
    silenceUrgentSec: 3,
    silenceConfirmSec: 4,
    offlineSec: 8,
    callbackUrgentSec: 5,
    callbackDelaySec: 30,
  }))
    await ops.fill(`#roster-form [name=${key}]`, String(value))
  await shot(ops, 'calls-settings')
  await ops.getByRole('button', { name: 'Lưu cấu hình ca trực' }).click()
  await ops.getByText('Đã cập nhật lịch trực và Voice Brandname').waitFor()
  await ops.close()

  const openDoctor = async () => {
    const page = await staff.newPage()
    watchErrors(page)
    page.setDefaultTimeout(12000)
    await page.goto(baseUrl + '/doctor')
    await page.locator('[data-tt=home][data-i="0"]').waitFor()
    return page
  }
  const [doctor, board] = await Promise.all([openDoctor(), openDoctor()])

  // Mỗi người bệnh dùng một máy riêng. VNPT được thay bằng câu chép lời định sẵn.
  const patient = async (person) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    watchErrors(page)
    page.setDefaultTimeout(12000)
    await page.addInitScript(() => {
      window.micError = null
      navigator.mediaDevices.getUserMedia = async () => {
        if (window.micError) throw new DOMException('x', window.micError)
        const ctx = new AudioContext()
        const tone = ctx.createOscillator()
        const gain = ctx.createGain()
        const out = ctx.createMediaStreamDestination()
        gain.gain.value = 0
        tone.connect(gain).connect(out)
        tone.start()
        window.speak = async (ms = 900) => {
          gain.gain.value = 0.4
          await new Promise((r) => setTimeout(r, ms))
          gain.gain.value = 0
        }
        window.unplug = () => {
          const [track] = out.stream.getTracks()
          track.stop()
          track.dispatchEvent(new Event('ended'))
        }
        return out.stream
      }
    })
    let transcript = ''
    await page.route('**/api/state?*', async (route) => {
      const res = await route.fetch()
      const body = await res.json()
      await route.fulfill({
        response: res,
        json: { ...body, voice: { ...body.voice, stt: true, tts: true } },
      })
    })
    await page.route('**/api/voice/stt?*', (route) => route.fulfill({ json: { transcript } }))
    await page.route('**/api/voice/tts', (route) =>
      route.fulfill({ contentType: 'audio/wav', body: Buffer.from(wav(new Float32Array(4800))) }),
    )
    await page.route('**/api/voice/filler', (route) => route.fulfill({ json: { text: '' } }))
    await page.goto(`${baseUrl}/patient?person=${person}`)
    const act = (name, n = 0) => page.locator(`[data-act=${name}]`).nth(n).click()
    return {
      page,
      context,
      act,
      async talk(text) {
        transcript = text
        await page
          .getByText(/Đến lượt bác nói|Cháu đang nghe/)
          .first()
          .waitFor()
        await page.evaluate(() => window.speak())
      },
      async start() {
        await act('start')
        await act('choice')
        await page.locator('[data-act=handsfree]').waitFor()
      },
    }
  }
  const CHECK = 'Bác ơi, bác còn nghe cháu nói không ạ?'

  // 1. Kịch bản demo: báo đau ngực rồi im lặng hẳn.
  const demo = async () => {
    const a = await patient(9)
    await a.start()
    await a.act('handsfree')
    await a.talk('Bác đang thấy đau ngực, khó thở quá cháu ơi')
    await doctor
      .locator('#alarm')
      .getByText(/Đau ngực, khó thở/)
      .waitFor()
    assert.equal(await doctor.locator('.alarm-lost').count(), 0)
    await a.page.getByText('Cháu vẫn đang giữ máy với bác').waitFor()
    await shot(a.page, 'calls-hold')
    await a.page.getByText(CHECK).waitFor()
    await shot(a.page, 'calls-check')
    await doctor.locator('.alarm-lost').waitFor()
    await shot(doctor, 'calls-alarm')
    await doctor.locator('#alarm b').first().waitFor()
    await a.page.getByText('Phòng khám đang gọi cho bác!').waitFor()
    await doctor
      .locator('#alarm')
      .getByText(/Đang gọi lại, 1\/3 lần/)
      .waitFor()
    await doctor.locator('#alarm [data-do=take]').click()
    const panel = doctor.locator('.contact-panel.lost')
    await panel.waitFor()
    for (const text of [
      'Mất phản hồi, chưa rõ nguyên nhân',
      'Khẩn cấp',
      /Lời cuối của người bệnh: “Bác đang thấy đau ngực, khó thở quá cháu ơi”/,
      'Micro hoạt động',
      /im lặng sau khi AI hỏi lại/,
    ])
      await panel.getByText(text).first().waitFor()
    await doctor.evaluate(() =>
      document.querySelector('.contact-panel').scrollIntoView({ block: 'center' }),
    )
    await shot(doctor, 'calls-contact')
    await panel.locator('summary').click()
    await panel.getByText(/AI hỏi: “Bác ơi/).waitFor()
    await doctor.evaluate(() =>
      document.querySelector('.contact-panel').scrollIntoView({ block: 'center' }),
    )
    await shot(doctor, 'calls-panel')
    await shot(a.page, 'calls-ring')
    await a.act('pickup')
    await a.act('choice')
    await doctor
      .locator('.contact-panel')
      .getByText('Đã liên lạc lại được với người bệnh')
      .waitFor()
    await a.context.close()
  }

  // 2. Câu nói dở rồi ngừng: hỏi ngay, nói tiếp thì ghép thành một câu.
  const cut = async () => {
    const b = await patient(12)
    await b.start()
    await b.act('handsfree')
    await b.talk('Dạo này bác ăn uống kém và')
    await b.page.getByText(CHECK).waitFor({ timeout: 4000 })
    await b.talk('hơi mệt trong người')
    await b.page.getByText(/Bác vừa nói · Dạo này bác ăn uống kém và hơi mệt trong người/).waitFor()
    // Rút micro giữa cuộc gọi: báo lỗi thiết bị, cuộc gọi vẫn tiếp tục bằng nút bấm.
    await b.page.evaluate(() => window.unplug())
    await b.page.getByText('Lỗi thiết bị').waitFor()
    await b.page.locator('[data-act=choice]').first().waitFor()
    await shot(b.page, 'calls-mic')
    // Gác máy chủ động thì không gọi lại.
    await b.act('hangup')
    await b.page.getByText('Bác đã gác máy.').waitFor()
    await b.context.close()
  }

  // 3. Không cấp quyền micro.
  const denied = async () => {
    const c = await patient(14)
    await c.start()
    await c.page.evaluate(() => (window.micError = 'NotAllowedError'))
    await c.act('handsfree')
    await c.page
      .getByText(/Micro chưa được cấp quyền/)
      .first()
      .waitFor()
    await c.act('hangup')
    await c.context.close()
  }

  // 4. Im lặng trong cuộc gọi thường: hỏi hai lần rồi dừng và xếp gọi lại.
  const silent = async () => {
    const d = await patient(15)
    await d.start()
    await d.act('handsfree')
    await d.page.getByText(CHECK).waitFor()
    await d.act('here')
    assert.equal(await d.page.getByText(CHECK).count(), 0)
    await d.page.getByText('Cuộc gọi bị gián đoạn').waitFor({ timeout: 25000 })
    await shot(d.page, 'calls-dropped')
    await board
      .locator('.callback-queue')
      .getByText(/im lặng sau khi AI hỏi lại/)
      .first()
      .waitFor()
    await d.context.close()
  }

  // 5. Mất mạng khi đang nói: câu khẩn được gửi bù khi có mạng lại.
  const offline = async () => {
    const e = await patient(18)
    await e.start()
    await e.context.setOffline(true)
    await e.page.getByText('Mất kết nối Internet').waitFor()
    await e.page.locator('.extra-tools summary').click()
    await e.page.fill('#reply-input', 'Bác đau tức ngực, khó thở')
    await e.page.locator('#patient-reply button').click()
    await shot(e.page, 'calls-offline')
    await board
      .locator('.callback-queue')
      .getByText(/mất kết nối Internet/)
      .waitFor({ timeout: 20000 })
    await board.evaluate(() =>
      document.querySelector('.callback-queue').scrollIntoView({ block: 'center' }),
    )
    await shot(board, 'calls-queue')
    await e.context.setOffline(false)
    await e.page.getByText(/Đã gửi lời bác tới bác sĩ/).waitFor()
    await e.page.getByText('Cháu vẫn đang giữ máy với bác').waitFor()
    const code = (await e.page.locator('.live-tracker span').textContent()).split(' · ')[0]

    // 6. Gác máy khi đang có ca khẩn: ca vẫn chờ bác sĩ.
    await e.act('reset')
    await e.page.locator('.greeting-box').waitFor()
    await board.fill('#query', code)
    await board.locator('.case-id').filter({ hasText: code }).waitFor()
    const ended = board.locator('.contact-panel')
    await ended.getByText('Cuộc gọi đã kết thúc').waitFor()
    await ended.locator('summary').click()
    await ended.getByText(/chủ động gác máy. Ca khẩn vẫn mở/).waitFor()
    await ended.getByText(/Lời gửi muộn do mất mạng/).waitFor()
    await board.setViewportSize({ width: 390, height: 844 })
    if (!(await ended.isVisible())) await board.locator('#rows').getByText('Lê Văn Long').click()
    await ended.waitFor()
    await board.evaluate(() =>
      document.querySelector('.contact-panel').scrollIntoView({ block: 'center' }),
    )
    assert(await board.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await shot(board, 'calls-mobile')
  }
  // 7. Mạng đứt đúng lúc gửi tín hiệu hỏi lại: gửi lại khi có mạng, hai bên cùng trạng thái.
  const flicker = async () => {
    const f = await patient(20)
    const seen = []
    let cutOnce = false
    await f.page.route('**/api/calls/*/signal', async (route) => {
      const { kind, resent } = route.request().postDataJSON()
      if (kind === 'ask' && !cutOnce) {
        cutOnce = true
        await f.context.setOffline(true)
        setTimeout(() => f.context.setOffline(false), 3000)
        return route.abort('internetdisconnected')
      }
      const res = await route.fetch().catch(() => null)
      if (!res) return route.abort('internetdisconnected')
      const out = await res.json()
      seen.push({ kind, resent: Boolean(resent), status: out.status })
      await route.fulfill({ response: res, json: out })
    })
    await f.start()
    await f.act('handsfree')
    await f.page.getByText('Cuộc gọi bị gián đoạn').waitFor({ timeout: 30000 })
    assert.deepEqual(
      seen.find((x) => x.kind === 'ask'),
      { kind: 'ask', resent: true, status: 'asking' },
    )
    assert.equal(seen.at(-1).status, 'lost')
    await f.context.close()
  }
  await Promise.all([demo(), cut(), denied(), silent(), offline(), flicker()])
  assert.deepEqual(errors, [])
  console.log('Call monitor UI test passed')
} finally {
  await browser?.close()
  server.kill()
  await rm(dir, { recursive: true, force: true, maxRetries: 4 })
}

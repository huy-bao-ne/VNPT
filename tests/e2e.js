// Bảy kịch bản xuyên suốt: bác sĩ tạo hồ sơ, máy đổ chuông, người bệnh nói qua micro,
// VNPT nhận dạng, AI trả lời bằng giọng nói, phân loại nguy cơ, cảnh báo, bác sĩ tiếp nhận, báo cáo.
//   npm run test:e2e        VNPT giả, chạy song song, không tốn hạn mức.
//   npm run test:e2e:live   VNPT thật theo .env. Người bệnh giả nói bằng giọng đọc VNPT, in số đo độ trễ.
//   npm run test:pace[:live]  Nhiều cuộc gọi, lời đáp ngắn ba miền, bác sĩ tạo báo cáo cùng lúc. Đo độ trễ.
// Tất cả dùng kho tạm và hồ sơ giả, không đụng dữ liệu đang chạy, không gọi 115.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
import { parseEnv } from 'node:util'
import { createStore } from '../src/store.js'
import { smartVoice } from '../src/voice.js'

const LIVE = process.argv.includes('--live')
const PACE = process.argv.includes('--pace')
// Ghi số đo độ trễ ra tệp, chỉ có mili giây, không có lời nói.
const save = process.argv.find((a) => a.startsWith('--save='))?.slice(7)
const only = process.argv
  .find((a) => a.startsWith('--only='))
  ?.slice(7)
  .split(',')
const PACE_SAY = {
  better: 'Cũng đỡ đỡ con ơi',
  done: 'Ừ, rồi con',
  none: 'Hổng có',
  same: 'Vẫn y chang hôm qua',
  notyet: 'Chưa cháu ơi',
  again: 'Con nói lại coi',
  forgot: 'Bác cũng không nhớ nữa',
  well: 'Bác vẫn khỏe',
  nothing: 'Không có gì cả',
  ask: 'Tăng huyết áp là gì',
  tired: 'Bác hơi mệt từ hôm qua',
  story: 'Bác mới đi thăm cháu nội về',
}
// Mỗi máy nói theo thứ tự này, bắt đầu ở một chỗ khác nhau, tới khi cuộc gọi kết thúc.
const PACE_ORDER =
  'better again done none nothing same story forgot well tired none done notyet nothing ask same'.split(
    ' ',
  )
const SAY = PACE
  ? PACE_SAY
  : {
      well: 'Tôi vẫn khỏe',
      tired: 'Tôi hơi mệt',
      same: 'Từ hôm qua, vẫn như vậy',
      none: 'Không có',
      worse: 'Hôm nay tôi đau ngực và khó thở',
      better: 'Đỡ nhiều rồi cháu',
      ask: 'Tăng huyết áp là gì',
      end: 'Không cần gì',
      unsure: 'Cho tôi nói chuyện với người phụ trách',
      // Bộ luật không đọc được câu này, phải nhờ VNPT SmartBot.
      lively: 'Trong người khoan khoái hơn hẳn mấy bữa trước',
      yes: 'Đúng rồi cháu',
    }
const pitch = (i) => 300 + 60 * i
const doctor = { sub: 'Kiểm thử', role: 'doctor' }
const profile = (name, extra = {}) => ({
  name,
  year: 1955,
  sex: 'Nữ',
  protocol: 'THA-v2.1',
  med: 'Amlodipin',
  daily: 1,
  dispensed: 30,
  days: 28,
  ...extra,
})

// Dựng trước hai người đã báo mệt từ hôm qua, để hôm nay kiểm tra AI có nối đúng câu chuyện.
const dir = await mkdtemp(join(tmpdir(), 'careloop-e2e-'))
const file = join(dir, 'e2e.db')
let now = Date.now() - 86400000
const store = createStore(file, true, () => now)
const ids = {}
for (const [key, name] of Object.entries({
  well: 'Nguyễn Thị An',
  mild: 'Lê Thị Bình',
  silent: 'Phạm Thị Cúc',
  missed: 'Hoàng Thị Dung',
  advice: 'Vũ Thị Hoa',
  bot: 'Bùi Thị Lan',
  ...(PACE
    ? Object.fromEntries([1, 2, 3, 4].map((n) => ['pace' + n, 'Người Thử ' + 'ABCD'[n - 1]]))
    : {}),
}))
  ids[key] = store.createPerson(profile(name), doctor).id
for (const key of Object.keys(ids).filter((k) => k === 'missed' || k.startsWith('pace'))) {
  let call = store.start(ids[key])
  for (const text of ['1955', 'Hôm nay tôi hơi chóng mặt']) {
    now += 20000
    call = store.respond(call.id, text, call.turns.length)
  }
}
const roster = {
  callbackRingSec: 15,
  silenceAskSec: 5,
  silenceUrgentSec: 3,
  silenceConfirmSec: 4,
  callbackDelaySec: 30,
  callbackUrgentSec: 5,
}
store.updateGovernance({ roster }, { sub: 'Kiểm thử', role: 'admin' })
store.db.close()

const saved = LIVE && existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {}
const keys = Object.fromEntries(
  Object.entries({ ...saved, ...process.env }).filter(([k]) => k.startsWith('VNPT_')),
)
if (LIVE && !keys.VNPT_STT_ACCESS_TOKEN) throw Error('Thiếu khóa VNPT trong .env.')
const fake = Object.fromEntries(
  ['STT', 'TTS', 'SMARTBOT', 'SMARTREADER', 'EKYC'].flatMap((name) =>
    ['TOKEN_ID', 'TOKEN_KEY', 'ACCESS_TOKEN'].map((k) => [
      `VNPT_${name}_${k}`,
      name.toLowerCase() + '-gia',
    ]),
  ),
)
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('VNPT_') && !k.startsWith('CARELOOP_')),
)
const server = spawn(
  process.execPath,
  [...(LIVE ? [] : ['--import', new URL('./fake-vnpt.js', import.meta.url).href]), 'server.js'],
  {
    env: {
      ...env,
      ...(LIVE
        ? { ...keys, VNPT_HIS_URL: '', VNPT_VNCALLBOT_URL: '' }
        : {
            ...fake,
            VNPT_SMARTBOT_BOT_ID: 'bot-gia',
            VNPT_STT_MODE: 'track1',
            FAKE_PHRASES: JSON.stringify(Object.values(SAY)),
          }),
      CARELOOP_SKIP_ENV: '1',
      CARELOOP_LOCAL_DEMO: '1',
      BIND_HOST: '127.0.0.1',
      DATABASE_URL: '',
      REDIS_URL: '',
      VOICE_URL: '',
      PORT: '0',
      CARELOOP_DB: file,
      // Giọng đọc của các câu dùng chung được giữ lại giữa các lần chạy, đỡ tốn hạn mức.
      ...(LIVE ? { CARELOOP_VOICE_CACHE: 'test-results/voice-cache' } : {}),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  },
)
let browser
const phones = []
const shot = async (page, name) =>
  process.env.SHOTS && page.screenshot({ path: `test-results/${name}.png`, fullPage: true })
const say = (text) => console.log((LIVE ? new Date().toTimeString().slice(0, 8) + ' ' : '') + text)

// Giọng của người bệnh giả: giọng đọc VNPT khi chạy thật, một nốt nhạc riêng cho mỗi câu khi chạy giả.
const voices = {}
if (LIVE) {
  const vnpt = smartVoice(keys)
  for (const [key, text] of Object.entries(SAY))
    voices[key] = (await vnpt.synthesize(text + '.', { region: 'female_south' })).toString('base64')
}

try {
  const base = await new Promise((resolve, reject) => {
    createInterface({ input: server.stdout }).on('line', (line) => {
      if (line.startsWith('CareLoop http')) resolve(line.split(' ')[1])
    })
    server.once('exit', () => reject(Error('Máy chủ đã dừng')))
  })
  browser = await chromium.launch({
    ...(process.env.BROWSER_PATH
      ? { executablePath: process.env.BROWSER_PATH }
      : { channel: process.env.BROWSER_CHANNEL || 'msedge' }),
    headless: true,
    args: [
      '--autoplay-policy=no-user-gesture-required',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
    ],
  })
  const errors = []
  const open = async (context, path) => {
    const page = await context.newPage()
    page.on('pageerror', (e) => errors.push(path + ': ' + e.message))
    page.setDefaultTimeout(LIVE ? 25000 : 15000)
    await page.goto(base + path)
    return page
  }
  // Bác sĩ và quản trị viên ở hai cửa sổ riêng, để không trang nào bị trình duyệt cho ngủ.
  const staff = () => browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const [desk, admin] = await Promise.all([
    open(await staff(), '/doctor'),
    open(await staff(), '/admin'),
  ])
  await desk.locator('[data-tt=home][data-i="0"]').waitFor()

  // Đọc API bằng đúng phiên đăng nhập của từng cổng.
  const ask = (page, portal) => (path, body) =>
    page.evaluate(
      async ([path, portal, body]) => {
        const r = await fetch('/api/' + path, {
          method: body ? 'POST' : 'GET',
          headers: { 'Content-Type': 'application/json', 'X-CareLoop-Client': portal },
          ...(body ? { body: JSON.stringify(body) } : {}),
        })
        const out = await r.json()
        if (!r.ok) throw Error(path + ': ' + out.error)
        return out
      },
      [path, portal, body],
    )
  const api = ask(desk, 'doctor')
  const ops = ask(admin, 'admin')
  const until = async (what, check, ms = 20000) => {
    const end = Date.now() + ms
    for (;;) {
      const out = await check()
      if (out) return out
      if (Date.now() > end) throw Error('Quá lâu: ' + what)
      await new Promise((r) => setTimeout(r, 300))
    }
  }

  // Nhận hết ca khẩn có sẵn của dữ liệu mẫu, để cảnh báo trên màn hình là ca của kịch bản.
  for (const c of (await api('alerts')).items) await api(`cases/${c.id}/take`, {})

  // Mỗi người bệnh dùng một điện thoại riêng. Âm thanh đi qua micro, bộ cắt câu và STT của trang.
  const phone = async (person) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await context.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext()
        const out = ctx.createMediaStreamDestination()
        // Micro thật luôn có tín hiệu, kể cả khi im lặng. Thiếu nguồn này thì bản ghi bị ngắn lại.
        const idle = ctx.createGain()
        idle.gain.value = 0
        const hum = ctx.createOscillator()
        hum.connect(idle).connect(out)
        hum.start()
        window.playSound = async (sound) => {
          const source = ctx.createBufferSource()
          if (typeof sound === 'number') {
            // Give the simulated microphone enough continuous audio under concurrent rendering.
            source.buffer = ctx.createBuffer(1, ctx.sampleRate * 1.8, ctx.sampleRate)
            const data = source.buffer.getChannelData(0)
            for (let i = 0; i < data.length; i++)
              data[i] = 0.4 * Math.sin((2 * Math.PI * sound * i) / ctx.sampleRate)
          } else {
            const bytes = Uint8Array.from(atob(sound), (c) => c.charCodeAt(0))
            source.buffer = await ctx.decodeAudioData(bytes.buffer)
          }
          source.connect(out)
          await new Promise((resolve, reject) => {
            const alarm = setTimeout(
              () => reject(Error('Micro giả chưa phát xong')),
              source.buffer.duration * 1000 + 5000,
            )
            source.onended = () => {
              clearTimeout(alarm)
              source.disconnect()
              resolve()
            }
            source.start()
          })
        }
        return out.stream
      }
    })
    const page = await open(context, '/patient?person=' + person)
    const act = (name) => page.locator(`[data-act=${name}]`).first().click()
    let turn = 0
    // Lời của trợ lý phải được đọc lên ở mọi lượt, nhất là sau khi mở ca khẩn.
    const spoken = []
    page.on('response', (r) => {
      if (!r.url().endsWith('/api/voice/tts')) return
      spoken.push(r.status())
      if (r.status() !== 200) errors.push('Giọng đọc trả mã ' + r.status())
    })
    // Câu máy chủ thật sự nghe được, để biết lỗi nằm ở nhận dạng hay ở hội thoại.
    let heard = ''
    const notes = []
    page.on('response', async (r) => {
      if (!r.url().includes('/api/voice/stt')) return
      const out = await r.json().catch(() => ({}))
      heard = out.transcript || out.error || ''
      notes.push('máy nghe “' + heard + '”')
    })
    // Khi kịch bản lỗi thì in lại toàn bộ hội thoại, để biết lỗi nằm ở nghe, hiểu hay hiển thị.
    phones.push(async () => {
      if (page.isClosed()) return
      const log = await page.locator('.mini-log > *').allTextContents()
      console.log(
        ['', 'Điện thoại ' + person, ...notes, '-- màn hình --', ...log]
          .concat(await page.locator('.prompt-text, .status-line').allInnerTexts())
          .join('\n  '),
      )
    })
    return {
      page,
      spoken,
      act,
      close: () => context.close(),
      async pickup() {
        await page.getByText('Phòng khám đang gọi cho bác!').waitFor()
        await act('pickup')
      },
      // Bước xác minh năm sinh dùng nút bấm, không gửi giọng nói ra ngoài. Sau đó nói rảnh tay.
      async verify() {
        await act('choice')
        await act('handsfree')
      },
      async talk(key) {
        await page
          .getByText(/Đến lượt bác nói|Cháu đang nghe/)
          .first()
          .waitFor()
        // Chờ câu trả lời của lượt trước phát xong hẳn rồi mới nói.
        await page.waitForTimeout(400)
        let before = await page.locator('.mini-log .user').count()
        turn++
        // VNPT thật đôi khi không nghe ra câu rất ngắn. Trợ lý xin nói lại thì nói lại như người thật.
        for (let left = LIVE ? 2 : 0; ; left--) {
          await page.evaluate(
            (sound) => window.playSound(sound),
            LIVE ? voices[key] : pitch(Object.keys(SAY).indexOf(key)),
          )
          notes.push('nói “' + SAY[key] + '”')
          const answered = await page
            .waitForFunction(
              (n) =>
                document.querySelectorAll('.mini-log .user').length > n ||
                document.querySelector('.result-card'),
              before,
              { timeout: 12000 },
            )
            .catch(() => null)
          // VNPT làm mất chữ đầu thì trợ lý hỏi lại, người bệnh nói lại câu đó.
          const unsure =
            answered &&
            left &&
            /nghe chưa rõ/.test((await page.locator('.prompt-text').allTextContents()).join(' '))
          if (unsure) {
            say(`   nói “${SAY[key]}” → VNPT nghe “${heard}”, trợ lý hỏi lại`)
            before = await page.locator('.mini-log .user').count()
            await page.getByText(/Đến lượt bác nói|Cháu đang nghe/).first().waitFor({ timeout: 30000 }) // prettier-ignore
            await page.waitForTimeout(400)
            continue
          }
          if (answered) break
          if (!left || !/nói lại/.test(heard))
            throw Error(`Lượt ${turn} chưa có trả lời cho câu “${SAY[key]}”, máy nghe: “${heard}”`)
          say(`   nói “${SAY[key]}” → VNPT không nghe rõ, nói lại`)
        }
        if (LIVE) say(`   nói “${SAY[key]}” → VNPT nghe “${heard}”`)
      },
    }
  }
  const ring = async (person) => {
    await api('calls', { person, ring: true })
    const p = await phone(person)
    await p.pickup()
    await p.verify()
    return p
  }
  // Thẻ kết quả chỉ hiện khi trợ lý đọc xong lời kết, thường mất khoảng 14 giây.
  const ended = (page) => page.locator('.result-card').waitFor({ timeout: 30000 })
  const lastBot = (page) => page.locator('.prompt-text').textContent()

  const scenarios = {
    // 1. Khỏe mạnh: hoàn thành cuộc gọi, hồ sơ có thêm cuộc gọi và mức Ổn định.
    async well() {
      const p = await ring(ids.well)
      await p.talk('well')
      await p.page.getByText('Cảm ơn bác đã trả lời.').waitFor()
      const file = await until('hồ sơ cập nhật', async () => {
        const out = await api('people/' + ids.well)
        return out.callHistory.length && out.risk.level === 'stable' ? out : null
      })
      assert.equal(file.cases.length, 0)
      assert.equal(file.memory.calls.length, 1)
      await p.close()
      return 'Khỏe mạnh: cuộc gọi hoàn thành, hồ sơ mức ' + file.risk.label
    },
    // 2. Triệu chứng nhẹ: nhớ triệu chứng, đề xuất ngày hỏi lại và bác sĩ duyệt lịch.
    async mild() {
      const p = await ring(ids.mild)
      await p.talk('tired')
      await p.page.locator('.prompt-text', { hasText: 'mệt từ khi nào' }).waitFor()
      await p.talk('same')
      await p.talk('none')
      await ended(p.page)
      const file = await until('lịch theo dõi', async () => {
        const out = await api('people/' + ids.mild)
        return out.risk.tasks.some((t) => t.kind === 'checkin') ? out : null
      })
      assert(file.memory.items.some((m) => m.topic === 'fatigue' && m.status === 'open'))
      const task = file.risk.tasks.find((t) => t.kind === 'checkin')
      assert(task.due > Date.now())
      await api('risk-tasks/' + task.id, { decision: 'accept' })
      const after = await api('people/' + ids.mild)
      assert.equal(after.risk.tasks.find((t) => t.id === task.id).status, 'accepted')
      await p.close()
      return 'Triệu chứng nhẹ: đã nhớ “Mệt”, lịch hỏi lại đã được bác sĩ duyệt'
    },
    // 3. Trở nặng, đi trọn chuỗi trên giao diện: tạo hồ sơ → gọi → nói → cảnh báo → tiếp nhận → báo cáo.
    async worse() {
      await desk.getByRole('button', { name: 'Người bệnh', exact: true }).first().click()
      await desk.getByRole('button', { name: 'Thêm người bệnh' }).click()
      const form = desk.locator('#person-form')
      for (const [key, value] of Object.entries({
        name: 'Đặng Thị Mai',
        year: '1955',
        med: 'Amlodipin',
      }))
        await form.locator(`[name=${key}]`).fill(value)
      await form.locator('[name=sex]').selectOption('Nữ')
      await shot(desk, 'e2e-new-person')
      await form.getByRole('button', { name: 'Tạo hồ sơ' }).click()
      await desk.getByRole('heading', { name: /Hồ sơ NB-/ }).waitFor()
      await desk.getByText('Đặng Thị Mai').first().waitFor()
      const id = Number((await desk.locator('.ehr-page h1').textContent()).match(/\d+/)[0])
      await shot(desk, 'e2e-profile-new')
      await desk.getByRole('button', { name: 'Gọi người bệnh' }).click()
      await desk.getByText('Điện thoại của người bệnh đang đổ chuông.').waitFor()
      const p = await phone(id)
      await p.pickup()
      await p.verify()
      await p.talk('tired')
      await p.page.locator('.prompt-text', { hasText: 'mệt từ khi nào' }).waitFor()
      const before = await api('people/' + id)
      const said = p.spoken.length
      const from = Date.now()
      await p.talk('worse')
      const alarm = desk.locator('#alarm')
      await alarm.getByText(/Đặng Thị Mai/).waitFor()
      await alarm.getByText(/Đau ngực, khó thở/).waitFor()
      const alarmMs = Date.now() - from
      await until('đọc hướng dẫn gọi 115', () => p.spoken.length > said)
      await shot(p.page, 'e2e-phone-urgent')
      await alarm.locator('[data-do=take]').click()
      await p.page.getByText('Phòng khám đã tiếp nhận').waitFor()
      const file = await until('báo cáo AI cập nhật', async () => {
        const out = await api('people/' + id)
        const { current } = out.report
        return out.risk.level === 'urgent' && current.sign !== before.report.current.sign
          ? out
          : null
      })
      assert.equal(file.cases[0].status, 'taken')
      assert.equal(file.cases[0].priority, 0)
      assert.match(JSON.stringify(file.report.current), /đau ngực/i)
      await api(`people/${id}/report`, {})
      assert((await api('people/' + id)).report.saved)
      await p.close()
      return `Trở nặng: ca khẩn hiện ở bác sĩ sau ${(alarmMs / 1000).toFixed(1)} giây, bác sĩ đã nhận, báo cáo đã cập nhật`
    },
    // 4. Mất phản hồi: hỏi lại, cảnh báo bác sĩ, tự gọi lại và người bệnh nghe máy.
    async silent() {
      const p = await ring(ids.silent)
      await p.talk('tired')
      await p.page.getByText('Cuộc gọi bị gián đoạn').waitFor({ timeout: 45000 })
      const lost = await api('people/' + ids.silent)
      assert(lost.cases.some((c) => c.issue === 'Mất phản hồi khi hỏi thêm triệu chứng'))
      await p.page.getByText('Phòng khám đang gọi cho bác!').waitFor({ timeout: 50000 })
      await p.act('pickup')
      await p.act('choice')
      await until('ghi nhận đã liên lạc lại', async () => {
        const { calls } = await api('state?page=history&q=' + encodeURIComponent('Phạm Thị Cúc'))
        return calls.length >= 2 && calls[0].phase !== 'verify'
      })
      await p.close()
      return 'Mất phản hồi: đã mở ca, tự gọi lại và người bệnh nghe máy'
    },
    // 5. Cuộc gọi nhỡ: không ai nghe nên tự tính nhỡ, gọi lại thì nối tiếp chuyện hôm qua.
    async missed() {
      const { id } = await api('calls', { person: ids.missed, ring: true })
      await until(
        'tính là cuộc gọi nhỡ',
        async () => {
          return (await api('calls/' + id)).call.phase === 'missed'
        },
        30000,
      )
      const p = await phone(ids.missed)
      await p.act('return-call')
      await p.verify()
      const question = await lastBot(p.page)
      assert.match(question, /hôm qua .*chóng mặt.*còn thấy chóng mặt không/i)
      await shot(p.page, 'e2e-phone-memory')
      await p.talk('better')
      const file = await until('trí nhớ cập nhật', async () => {
        const out = await api('people/' + ids.missed)
        return out.memory.items.some((m) => m.topic === 'dizzy' && m.status === 'improving') && out
      })
      assert(!file.memory.items.some((m) => m.topic === 'adherence' && m.quote === SAY.better))
      await p.close()
      return 'Gọi lại sau cuộc gọi nhỡ: AI hỏi tiếp chuyện chóng mặt hôm qua, đã ghi là đỡ'
    },
    // 6. Tư vấn: người bệnh hỏi, AI trả lời từ kho tài liệu và hiện nguồn.
    async advice() {
      const p = await phone(ids.advice)
      await p.act('advice')
      await p.verify()
      await p.talk('ask')
      const source = p.page.locator('.bot-prompt-card a[href^="https://"]').first()
      await source.waitFor({ state: 'attached' })
      const href = await source.getAttribute('href')
      await shot(p.page, 'e2e-phone-source')
      await p.talk('unsure')
      await ended(p.page)
      await p.close()
      return 'Tư vấn: trả lời kèm nguồn ' + new URL(href).host
    },
  }
  // 7. Bộ luật chưa hiểu: VNPT SmartBot đọc lời đáp, trợ lý hỏi xác nhận rồi mới ghi nhận.
  scenarios.bot = async () => {
    const p = await ring(ids.bot)
    await p.talk('lively')
    await p.page.locator('.prompt-text', { hasText: 'Bác thấy đỡ hơn, đúng không ạ?' }).waitFor()
    await shot(p.page, 'e2e-phone-smartbot')
    await p.talk('yes')
    await p.page.locator('.prompt-text', { hasText: 'mừng vì bác thấy đỡ hơn' }).waitFor()
    const { calls } = await api('state?page=history&q=' + encodeURIComponent('Bùi Thị Lan'))
    const { call } = await api('calls/' + calls[0].id)
    assert.equal(
      call.turns.find((t) => t.decision?.intent === 'better').decision.source,
      'vnpt_smartbot',
    )
    assert.equal((await api('people/' + ids.bot)).cases.length, 0)
    // Giai đoạn 39: bác sĩ mở hội thoại thì thấy vì sao trợ lý hỏi lại.
    const reader = await open(await staff(), '/doctor')
    await reader.locator('[data-do=go][data-id=history]:visible').first().click()
    await reader.locator(`[data-do=call][data-id="${call.id}"]:visible`).first().click()
    const why = reader.locator('.turn-why', { hasText: 'nghe là nặng hơn' }).first()
    await why.locator('summary').click()
    assert.match(await why.innerText(), /SmartBot: đỡ hơn[\s\S]*hỏi thẳng người bệnh/)
    await shot(reader, 'e2e-doctor-why')
    await p.close()
    return 'Bộ luật chưa hiểu: SmartBot đọc là “đỡ hơn”, trợ lý hỏi xác nhận rồi hỏi tiếp'
  }
  // Mỗi máy gọi hai cuộc. Trong lúc đó bác sĩ liên tục tạo báo cáo để xem cuộc gọi có bị chậm không.
  const pace = (n) => async () => {
    let turns = 0
    for (let round = 0; round < 2; round++) {
      const p = round ? await phone(ids['pace' + n]) : await ring(ids['pace' + n])
      if (round) {
        await p.act('advice')
        await p.verify()
      }
      for (let i = 0; i < 8; i++) {
        await p.talk(PACE_ORDER[(n * 4 + round * 5 + i) % PACE_ORDER.length])
        turns++
        await p.page.waitForTimeout(300)
        if (await p.page.locator('.result-card').count()) break
      }
      await p.close()
    }
    return 'Máy ' + n + ': ' + turns + ' lượt nói'
  }
  let reports = 0
  if (PACE) {
    for (const k of Object.keys(scenarios)) delete scenarios[k]
    for (const n of [1, 2, 3, 4]) scenarios['pace' + n] = pace(n)
  }
  const chosen = Object.entries(scenarios).filter(([k]) => !only || only.includes(k))
  // Hai kịch bản phải chờ đổ chuông thì bắt đầu trước.
  if (!LIVE)
    chosen.sort(([a], [b]) => ['silent', 'missed'].includes(b) - ['silent', 'missed'].includes(a))
  if (PACE) {
    let calling = true
    const writing = (async () => {
      for (let i = 0; calling; i++) {
        await api('people/' + (1 + (i % 20)) + '/report', {}).then(
          () => reports++,
          (e) => console.log('   báo cáo: ' + e.message.slice(0, 120)),
        )
        await new Promise((r) => setTimeout(r, LIVE ? 8000 : 1000))
      }
    })()
    for (const line of await Promise.all(
      chosen.map(async ([, run], i) => {
        await new Promise((r) => setTimeout(r, i * 1500))
        return run()
      }),
    ))
      say('✓ ' + line)
    calling = false
    await writing
    say('✓ Trong lúc gọi, bác sĩ đã tạo ' + reports + ' báo cáo')
    assert(reports > 0)
  } else if (LIVE)
    // Chạy lần lượt để số đo không bị ảnh hưởng bởi cuộc gọi khác.
    for (const [, run] of chosen) say('✓ ' + (await run()))
  else
    (
      await Promise.all(
        // Bắt đầu lệch nhau 1,5 giây: sáu trang mở cùng lúc làm âm thanh giả bị ngắt quãng.
        chosen.map(async ([, run], i) => {
          await new Promise((r) => setTimeout(r, i * 1500))
          return run()
        }),
      )
    ).forEach((line) => say('✓ ' + line))

  // Quản trị viên: gọi thử tám dịch vụ trên giao diện và xem thời gian từng công đoạn.
  await admin.getByRole('button', { name: 'Trạng thái dịch vụ' }).first().click()
  await admin.getByRole('button', { name: 'Kiểm tra tất cả' }).click()
  await admin
    .locator('#toast')
    .getByText(/Cần xem lại|Tất cả dịch vụ/)
    .waitFor({ timeout: 40000 })
  const { services, timing } = await ops('services')
  await shot(admin, 'e2e-services')
  assert.equal(services.length, 8)
  const state = Object.fromEntries(services.map((s) => [s.key, s.state]))
  for (const key of ['database', 'rag']) assert.equal(state[key], 'ok')
  assert.equal(state.genai, keys.VNPT_GENAI_URL ? 'ok' : 'fallback')
  if (LIVE) {
    // Nghe, đọc và SmartBot là bắt buộc cho cuộc gọi. Hai dịch vụ còn lại phải chạy nếu đã có khóa.
    for (const key of ['stt', 'tts', 'smartbot'])
      assert.equal(state[key], 'ok', 'Dịch vụ bắt buộc chưa chạy: ' + key)
    for (const [key, id] of [
      ['smartreader', 'VNPT_SMARTREADER_ACCESS_TOKEN'],
      ['ekyc', 'VNPT_EKYC_ACCESS_TOKEN'],
    ])
      if (keys[id]) assert.equal(state[key], 'ok', 'Đã có khóa nhưng chưa chạy: ' + key)
  } else {
    assert.deepEqual(
      [state.stt, state.tts, state.smartbot, state.smartreader, state.ekyc],
      ['ok', 'ok', 'ok', 'ok', 'auth'],
    )
    // Không khóa nào được xuất hiện trong dữ liệu gửi cho trình duyệt.
    assert.doesNotMatch(JSON.stringify(services), /-gia\b(?! lập)/)
  }
  if (!only && !PACE)
    for (const stage of [...timing.stages, timing.total])
      assert(stage.count > 0, 'Chưa đo được: ' + stage.name)
  await admin.setViewportSize({ width: 390, height: 844 })
  await admin.locator('.service-row').first().waitFor()
  assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await shot(admin, 'e2e-services-mobile')

  const table = (rows) => {
    const width = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)))
    for (const r of rows) console.log('  ' + r.map((c, i) => String(c).padEnd(width[i])).join('  '))
  }
  console.log('\nDịch vụ')
  table(
    services.map((s) => [
      s.name,
      s.label,
      s.ms == null ? '—' : s.ms + ' ms',
      s.fallback || s.detail,
    ]),
  )
  console.log('\nThời gian mỗi lượt nói (ms)')
  table([
    ['Công đoạn', 'Mục tiêu', 'Trung vị', 'P95', 'Số lượt'],
    ...[...timing.stages, timing.total, ...(timing.cut.count ? [timing.cut] : [])].map((r) => [
      r.name,
      (r.median ? 'giữa ' + r.median + ', P95 ' : '') + (r.target || '—'),
      r.p50,
      r.p95,
      r.count,
    ]),
  ])
  if (save) writeFileSync(save, JSON.stringify({ at: new Date().toISOString(), live: LIVE, stages: [...timing.stages, timing.total, timing.cut] }, null, 2) + '\n') // prettier-ignore
  assert.deepEqual(errors, [])
  console.log('\nE2E passed' + (LIVE ? ' (VNPT thật)' : ''))
} catch (e) {
  console.error(e.message)
  await Promise.allSettled(phones.map((show) => show()))
  throw e
} finally {
  await browser?.close()
  server.kill()
  await rm(dir, { recursive: true, force: true, maxRetries: 4 })
}

// Thử nói chen trên trang người bệnh: micro giả nghe cả tiếng loa của chính trang (vọng lại) và tiếng người bệnh.
//   npm run test:barge        giọng đọc và nhận dạng giả
//   npm run test:barge:live   giọng đọc, nhận dạng và SmartBot VNPT thật theo .env, người bệnh giả
// Kiểm tra: không lần nào nhầm tiếng loa là người bệnh, im trong 300 ms, không bỏ sót dấu hiệu khẩn.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
import { parseEnv } from 'node:util'
import { smartVoice } from '../src/voice.js'

const LIVE = process.argv.includes('--live')
const STOP_MS = 300
const SAY = {
  pain: 'Khoan, bác đang đau ngực',
  breath: 'Cháu ơi bác khó thở quá',
  wait: 'Khoan khoan, từ từ',
  yes: 'Ừ, rồi con',
}
const saved = LIVE ? parseEnv(readFileSync('.env', 'utf8')) : {}
const dir = await mkdtemp(join(tmpdir(), 'careloop-barge-'))
const clean = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^(VNPT_|CARELOOP_)/.test(k)),
)
const fake = Object.fromEntries(
  ['STT', 'TTS'].flatMap((n) =>
    ['TOKEN_ID', 'TOKEN_KEY', 'ACCESS_TOKEN'].map((k) => [`VNPT_${n}_${k}`, 'gia']),
  ),
)
const keys = Object.fromEntries(Object.entries(saved).filter(([k]) => k.startsWith('VNPT_')))
const server = spawn(
  process.execPath,
  [...(LIVE ? [] : ['--import', new URL('./fake-vnpt.js', import.meta.url).href]), 'server.js'],
  {
    env: {
      ...clean,
      ...(LIVE
        ? { ...keys, VNPT_HIS_URL: '', VNPT_VNCALLBOT_URL: '' }
        : {
            ...fake,
            VNPT_STT_MODE: 'track1',
            FAKE_PHRASES: JSON.stringify(Object.values(SAY)),
            FAKE_SPEECH: '1',
          }),
      CARELOOP_SKIP_ENV: '1',
      CARELOOP_LOCAL_DEMO: '1',
      CARELOOP_PREWARM_TTS: '0',
      BIND_HOST: '127.0.0.1',
      DATABASE_URL: '',
      REDIS_URL: '',
      VOICE_URL: '',
      PORT: '0',
      CARELOOP_DB: join(dir, 'barge.db'),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  },
)
const voices = {}
if (LIVE) {
  const vnpt = smartVoice(keys)
  for (const [key, text] of Object.entries(SAY))
    voices[key] = (await vnpt.synthesize(text + '.', { region: 'male_south' })).toString('base64')
}

let browser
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
    args: ['--autoplay-policy=no-user-gesture-required'],
  })

  // echo là độ to của tiếng loa lọt vào micro, delay là độ trễ, noise là tiếng ồn nền.
  async function phone(person, { echo = 0, delay = 0, noise = 0, speaker = true }) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await context.addInitScript(
      ({ echo, delay, noise, speaker }) => {
        localStorage.careSpeaker = speaker ? 'yes' : 'no'
        const log = (window.sounds = { play: [], pause: [], end: [] })
        const { play, pause } = HTMLMediaElement.prototype
        const ctx = new AudioContext()
        const out = ctx.createMediaStreamDestination()
        const room = ctx.createGain()
        room.gain.value = echo
        const late = ctx.createDelay(1)
        late.delayTime.value = delay / 1000
        room.connect(late).connect(out)
        const heard = new WeakSet()
        HTMLMediaElement.prototype.play = async function () {
          await play.call(this)
          log.play.push(performance.now())
          if (heard.has(this)) return
          heard.add(this)
          this.addEventListener('ended', () => log.end.push(performance.now()))
          ctx.createMediaElementSource(this).connect(room)
        }
        HTMLMediaElement.prototype.pause = function () {
          if (!this.paused) log.pause.push(performance.now())
          return pause.call(this)
        }
        const hiss = ctx.createBufferSource()
        hiss.buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
        const data = hiss.buffer.getChannelData(0)
        for (let i = 0; i < data.length; i++)
          data[i] = (Math.random() * 2 - 1) * Math.max(noise * 1.7, 1e-5)
        hiss.loop = true
        hiss.connect(out)
        hiss.start()
        // Mỗi lần mở micro là một luồng riêng như máy thật, để đếm được luồng nào quên tắt.
        window.mics = []
        navigator.mediaDevices.getUserMedia = async () => {
          const mic = out.stream.clone()
          window.mics.push(mic)
          return mic
        }
        window.contexts = []
        const Native = window.AudioContext
        window.AudioContext = class extends Native {
          constructor(...args) {
            super(...args)
            window.contexts.push(this)
          }
        }
        window.playSound = async (sound) => {
          const source = ctx.createBufferSource()
          if (typeof sound === 'number') {
            source.buffer = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate)
            const wave = source.buffer.getChannelData(0)
            // Bốn chữ to nhỏ khác nhau, có chỗ nghỉ ngắn như người nói thật.
            const loud = [0.2, 0.32, 0.14, 0.26]
            for (let i = 0; i < wave.length; i++) {
              const word = (i / ctx.sampleRate / 1.2) * 4
              const shape = Math.max(0, Math.sin(Math.PI * Math.min(1, (word % 1) * 1.15)))
              wave[i] =
                loud[Math.floor(word)] *
                shape *
                Math.sin((2 * Math.PI * sound * i) / ctx.sampleRate)
            }
          } else
            source.buffer = await ctx.decodeAudioData(
              Uint8Array.from(atob(sound), (c) => c.charCodeAt(0)).buffer,
            )
          // Tệp giọng có khoảng lặng ở đầu, chỉ tính từ lúc thật sự có tiếng.
          const first = source.buffer.getChannelData(0).findIndex((x) => Math.abs(x) > 0.02)
          source.connect(out)
          source.start()
          return performance.now() + (Math.max(0, first) / source.buffer.sampleRate) * 1000
        }
      },
      { echo, delay, noise, speaker },
    )
    const page = await context.newPage()
    page.setDefaultTimeout(25000)
    let heard = ''
    let listens = 0
    page.on('response', async (r) => {
      if (!r.url().includes('/api/voice/stt')) return
      listens++
      heard = (await r.json().catch(() => ({}))).transcript || heard
    })
    await page.goto(base + '/patient?person=' + person)
    await page.locator('[data-act=start]').click()
    await page.locator('[data-act=choice]').first().click()
    await page.locator('[data-act=handsfree]').click()
    const users = () => page.locator('.mini-log .user').count()
    return {
      page,
      users,
      start: await users(),
      get heard() {
        return heard
      },
      get listens() {
        return listens
      },
      close: () => context.close(),
      reading: () => page.getByText('Trợ lý đang nói').first().waitFor(),
      done: () =>
        page
          .getByText('Đến lượt bác nói')
          .first()
          .waitFor()
          .catch(async () => {
            const state = await page.evaluate(() => ({
              status: document.querySelector('.free-talk')?.innerText,
              body: document.body.innerText.slice(0, 900),
              text: document.querySelector('.prompt-text')?.innerText,
              ...window.sounds,
            }))
            throw Error('Trợ lý không đọc hết câu, nghe “' + heard + '”: ' + JSON.stringify(state))
          }),
      async say(key) {
        return page.evaluate(
          (s) => window.playSound(s),
          LIVE ? voices[key] : 300 + 60 * Object.keys(SAY).indexOf(key),
        )
      },
    }
  }

  // Chỉ có tiếng loa và tiếng ồn, không ai nói: trợ lý phải đọc hết câu, không tạo lượt nào.
  const rooms = [
    { name: 'Loa ngoài vọng nhẹ', echo: 0.1, delay: 60 },
    { name: 'Loa ngoài vọng vừa', echo: 0.35, delay: 120 },
    { name: 'Loa ngoài vọng to', echo: 0.8, delay: 120 },
    { name: 'Loa không dây trễ 250 ms', echo: 0.4, delay: 250 },
    { name: 'Loa ngoài và tiếng quạt', echo: 0.3, delay: 80, noise: 0.012 },
    { name: 'Tai nghe lọt âm', echo: 0.05, delay: 20, speaker: false },
  ]
  async function silent(room, person) {
    const p = await phone(person, room)
    await p.reading()
    await p.done()
    await p.page.waitForTimeout(1200)
    const pauses = await p.page.evaluate(() => window.sounds.pause.length)
    assert.equal(
      await p.users(),
      p.start,
      room.name + ': nhầm tiếng loa là người bệnh, nghe “' + p.heard + '”',
    )
    await p.close()
    return { ...room, pauses, listens: p.listens }
  }
  // Người bệnh nói chen giữa câu: trợ lý im, không đọc tiếp câu cũ, và xử lý lời vừa nói.
  async function interrupt(key, person, room, expect) {
    const p = await phone(person, room)
    await p.reading()
    await p.page.waitForTimeout(900)
    const question = await p.page.locator('.prompt-text').textContent()
    const at = await p.say(key)
    await p.page
      .waitForFunction(
        (n) =>
          document.querySelectorAll('.mini-log .user').length > n ||
          document.querySelector('.hold-line,.result-card'),
        p.start,
      )
      .catch(() => {
        throw Error(`Không nhận lời nói chen “${SAY[key]}” (${room.name}), nghe: “${p.heard}”`)
      })
    const answeredAt = await p.page.evaluate(() => performance.now())
    const { pause, play, end } = await p.page.evaluate(() => window.sounds)
    // Trợ lý có thể đang tạm im sẵn đúng lúc người bệnh cất tiếng, khi đó không phải chờ gì.
    // Hoặc đang nghỉ giữa hai đoạn âm thanh. Lượt như vậy không tính vào thời gian ngắt lời.
    const quiet = [...pause, ...end].some((t) => t <= at && !play.some((p) => p > t && p <= at))
    const stopped = quiet ? at : pause.find((t) => t > at)
    const again = play.filter((t) => t > stopped && t < at + 600)
    assert(
      stopped,
      `Trợ lý không dừng khi người bệnh nói chen (${room.name}): ` +
        JSON.stringify({ at: Math.round(at), ...(await p.page.evaluate(() => window.sounds)) }),
    )
    assert.equal(again.length, 0, 'Trợ lý đọc tiếp câu cũ sau khi bị ngắt')
    await expect(p, question).catch(async (e) => {
      throw Error(
        `Sau khi nói chen “${SAY[key]}” (${room.name}), máy nghe “${p.heard}”, trợ lý đáp “${await p.page.locator('.prompt-text').textContent()}”: ` +
          e.message.slice(0, 120),
      )
    })
    await p.close()
    return {
      key,
      room: room.name,
      cut: quiet ? null : Math.round(stopped - at),
      took: Math.round(answeredAt - at),
      heard: p.heard,
    }
  }
  // Ho, cửa đóng hay tiếng động mà máy nghe không ra chữ: trợ lý đọc tiếp cho hết rồi nghe như thường.
  async function cough(person, room) {
    const p = await phone(person, room)
    await p.page.route('**/api/voice/stt?*', (r) =>
      r.fulfill({ status: 422, json: { error: 'Không nghe rõ.', code: 'unclear' } }),
    )
    await p.reading()
    await p.page.waitForTimeout(900)
    await p.say('pain')
    await p.page.waitForFunction(() => window.sounds.play.length > window.sounds.end.length + 1)
    await p.done()
    assert.equal(await p.users(), p.start, 'Tiếng động bị tính là lời người bệnh')
    await p.close()
    return null
  }
  // Gác máy thì micro, bộ xử lý âm thanh và tiếng đọc phải tắt hẳn, cả khi vừa có nói chen.
  async function hangup(person, room) {
    const p = await phone(person, room)
    await p.reading()
    await p.page.waitForTimeout(900)
    await p.say('wait')
    await p.page.waitForFunction(
      (n) => document.querySelectorAll('.mini-log .user').length > n,
      p.start,
    )
    const during = await p.page.evaluate(() => ({
      mics: window.mics.filter((m) => m.getTracks().some((t) => t.readyState === 'live')).length,
      contexts: window.contexts.filter((c) => c.state !== 'closed').length,
    }))
    await p.page.locator('[data-act=hangup]').first().click()
    await p.page.waitForTimeout(1500)
    const plays = await p.page.evaluate(() => window.sounds.play.length)
    await p.page.waitForTimeout(1000)
    const after = await p.page.evaluate(() => ({
      mics: window.mics.filter((m) => m.getTracks().some((t) => t.readyState === 'live')).length,
      contexts: window.contexts.filter((c) => c.state !== 'closed').length,
      plays: window.sounds.play.length,
    }))
    await p.close()
    assert.ok(during.mics <= 1, `Có ${during.mics} micro mở cùng lúc`)
    assert.equal(after.mics, 0, 'Micro còn mở sau khi gác máy')
    assert.ok(after.contexts <= 1, `Còn ${after.contexts} AudioContext mở sau khi gác máy`)
    assert.equal(after.plays, plays, 'Còn tiếng đọc sau khi gác máy')
    return { hangup: true, during, after }
  }
  const urgent = async (p) => {
    await p.page.getByText(/115/).first().waitFor()
    await p.page.locator('.hold-line').waitFor()
  }
  const kept = async (p, question) => {
    const text = await p.page.locator('.prompt-text').textContent()
    assert.match(text, /cứ từ từ/)
    assert.notEqual(text, question)
  }
  const jobs = [
    ...rooms.map((room, i) => () => silent(room, 11 + i)),
    () => interrupt('pain', 21, rooms[1], urgent),
    () => interrupt('pain', 22, rooms[3], urgent),
    () => interrupt('pain', 23, rooms[5], urgent),
    () => interrupt('breath', 24, rooms[4], urgent),
    () => interrupt('wait', 25, rooms[0], kept),
    () => cough(27, rooms[1]),
    () => hangup(28, rooms[1]),
  ]
  // Bốn điện thoại một lúc: nhiều hơn thì máy yếu làm âm thanh giả bị ngắt quãng.
  const results = []
  const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7)
  if (only) jobs.splice(0, jobs.length, ...only.split(',').map((n) => jobs[Number(n)]))
  const next = async () => {
    for (let job; (job = jobs.shift());) results.push(await job())
  }
  await Promise.all([next(), next(), next(), next()])
  const quiet = results.filter((r) => r && !r.key && !r.hangup)
  const cuts = results.filter((r) => r?.key)
  console.log('Không ai nói, chỉ có tiếng loa (phải không có lượt nào)')
  for (const r of quiet)
    console.log(
      `  ${r.name}: 0 lượt nhầm, ${r.pauses} lần ngập ngừng, ${r.listens} lần gửi nhận dạng`,
    )
  console.log('Người bệnh nói chen')
  for (const r of cuts)
    console.log(
      `  “${SAY[r.key]}” · ${r.room}: ${r.cut == null ? 'trợ lý đang nghỉ sẵn' : `im sau ${r.cut} ms`}, có câu trả lời sau ${r.took} ms, nghe “${r.heard}”`,
    )
  for (const r of results.filter((r) => r?.hangup))
    console.log(
      `Gác máy: lúc gọi có ${r.during.mics} micro, ${r.during.contexts} AudioContext; sau khi gác còn ${r.after.mics} micro, ${r.after.contexts} AudioContext`,
    )
  const save = process.argv.find((a) => a.startsWith('--save='))?.slice(7)
  if (save) writeFileSync(save, JSON.stringify({ at: new Date().toISOString(), live: LIVE, echo: quiet, cuts: cuts.map(({ heard: _, ...r }) => r) }, null, 2) + '\n') // prettier-ignore
  const slow = cuts.filter((r) => r.cut > STOP_MS)
  assert.equal(slow.length, 0, `Có ${slow.length} lần im chậm hơn ${STOP_MS} ms`)
  console.log('Barge-in passed' + (LIVE ? ' (VNPT thật)' : ''))
} finally {
  await browser?.close()
  server.kill()
  await rm(dir, { recursive: true, force: true, maxRetries: 4 })
}

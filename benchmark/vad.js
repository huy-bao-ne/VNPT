// So cách nhận ra tiếng người cũ (chỉ đo độ to) với cách mới (độ to và độ rung của giọng), không cần mạng.
//   node benchmark/vad.js [thư mục chứa tệp WAV]
// Tiếng người là giọng máy VNPT, tiếng ồn và tiếng động là giả lập. Chưa thay được bản thu người thật.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { noiseFloor } from '../web/barge-in.js'
import { speechGate, voicedness } from '../web/vad.js'

const RATE = 16000
const STEP = RATE / 20
const TAIL = 171 // khoảng 10 ms mới nhất, như trang gọi đo ở 48 kHz
const WINDOW = 683 // 2048 mẫu ở 48 kHz
const dir = process.argv[2] || 'test-results/voice-cache'
const files = existsSync(dir)
  ? readdirSync(dir)
      .filter((f) => f.endsWith('.wav'))
      .sort()
      .slice(0, 60)
      .map((f) => join(dir, f))
  : []
if (files.length < 10) files.push('datasets/voice-check.wav', 'datasets/voice-lead.wav')

function load(path) {
  const b = readFileSync(path)
  const at = b.indexOf('fmt ')
  const channels = b.readUInt16LE(at + 10)
  const rate = b.readUInt32LE(at + 12)
  const from = b.indexOf('data') + 8
  const n = Math.floor((b.length - from) / 2 / channels)
  const out = new Float32Array(Math.floor((n * RATE) / rate))
  for (let i = 0; i < out.length; i++)
    out[i] = b.readInt16LE(from + Math.floor((i * rate) / RATE) * 2 * channels) / 32768
  // Mọi giọng đưa về cùng độ to, để “nói nhỏ” có nghĩa như nhau.
  let sum = 0
  for (const x of out) sum += x * x
  const gain = 0.08 / (Math.sqrt(sum / out.length) || 1)
  return out.map((x) => x * gain)
}
function random(seed) {
  let r = seed * 9301 + 7
  return () => (r = (r * 1103515245 + 12345) % 2147483648) / 1073741824 - 1
}
function room(length, noise, seed) {
  const rand = random(seed)
  let low = 0
  return Float32Array.from({ length }, (_, i) => {
    low = low * 0.96 + rand() * 0.28
    if (noise === 'quiet') return rand() * 0.001
    if (noise === 'fan') return low * 0.008
    return low * 0.006 * (0.5 + Math.abs(Math.sin(i / RATE)))
  })
}
// Tiếng động không phải lời nói.
const KNOCKS = {
  'gõ bàn': (t, rand) => (t % 0.7 < 0.06 ? Math.exp(-(t % 0.7) * 60) * rand() * 0.6 : 0),
  'đặt ly': (t, rand) => (t < 0.12 ? Math.exp(-t * 40) * (Math.sin(t * 15000) + rand()) * 0.4 : 0),
  'kéo ghế': (t, rand) => (t < 0.3 ? rand() * 0.06 : 0),
  'vỉ thuốc sột soạt': (t, rand) => (Math.sin(t * 40) > 0.3 && t < 1.5 ? rand() * 0.05 : 0),
}
const loudOnly = () => ({
  push: ({ rms, floor }) => rms > Math.max(0.018, Math.min(0.06, floor * 2.2)),
})
// Chạy đúng vòng lặp của trang gọi: 50 ms một lần, hai lần liền mới coi là bắt đầu nói.
function listen(wave, make) {
  const gate = make(),
    noise = noiseFloor()
  const marks = []
  let run = 0,
    start = null,
    last = null,
    gap = 0
  for (let end = WINDOW; end <= wave.length; end += STEP) {
    const buf = wave.subarray(end - WINDOW, end)
    let sum = 0
    for (let i = WINDOW - TAIL; i < WINDOW; i++) sum += buf[i] * buf[i]
    const rms = Math.sqrt(sum / TAIL)
    const t = (end / RATE) * 1000
    const floor = noise.push(t, rms)
    const on = gate.push({ t, rms, floor, tone: rms > 0.006 ? voicedness(buf, RATE) : null })
    marks.push(on)
    run = on ? run + 1 : 0
    if (run >= 2 && start === null) start = t
    if (on && start !== null) {
      if (last !== null) gap = Math.max(gap, t - last)
      last = t
    }
  }
  return { start, last, gap }
}
const LEVELS = { 'nói thường': 1, 'nói nhỏ': 0.3, 'nói rất nhỏ': 0.16 }
const GATES = { cu: loudOnly, moi: speechGate }
const voices = files.map(load)
const LEAD = RATE
const out = { at: new Date().toISOString(), voices: voices.length, speech: [], noise: [] }
const pct = (n, of) => Math.round((n / of) * 1000) / 10
for (const [level, gain] of Object.entries(LEVELS))
  for (const noise of ['quiet', 'fan', 'tv']) {
    const row = { level, noise }
    for (const [key, make] of Object.entries(GATES)) {
      let heard = 0,
        cut = 0
      const late = []
      voices.forEach((v, i) => {
        const wave = room(v.length + LEAD * 3, noise, i + 1)
        for (let k = 0; k < v.length; k++) wave[LEAD + k] += v[k] * gain
        const r = listen(wave, make)
        const ends = ((LEAD + v.length) / RATE) * 1000
        if (r.start === null) return
        heard++
        // Khoảng lặng trong câu dài hơn mức chờ thì câu bị gửi đi khi chưa nói xong.
        if (r.gap > 950 || ends - r.last > 1200) cut++
        late.push(r.start - 1000)
      })
      late.sort((a, b) => a - b)
      row[key] = { heard: pct(heard, voices.length), cut: pct(cut, voices.length), startMs: Math.round(late[late.length >> 1] ?? 0) } // prettier-ignore
    }
    out.speech.push(row)
  }
for (const [name, sound] of Object.entries(KNOCKS)) {
  const row = { name }
  for (const [key, make] of Object.entries(GATES)) {
    let wrong = 0
    for (let i = 0; i < 40; i++) {
      const wave = room(RATE * 4, ['quiet', 'fan'][i % 2], i + 1)
      const rand = random(i + 99)
      for (let k = 0; k < RATE * 2; k++) wave[LEAD + k + i * 37] += sound(k / RATE, rand)
      if (listen(wave, make).start !== null) wrong++
    }
    row[key] = pct(wrong, 40)
  }
  out.noise.push(row)
}
console.table(out.speech.map(({ level, noise, cu, moi }) => ({ level, noise, 'nghe được cũ': cu.heard, 'nghe được mới': moi.heard, 'cắt câu cũ': cu.cut, 'cắt câu mới': moi.cut, 'bắt đầu cũ': cu.startMs, 'bắt đầu mới': moi.startMs }))) // prettier-ignore
console.table(out.noise.map((r) => ({ 'tiếng động': r.name, 'nhận nhầm cũ %': r.cu, 'nhận nhầm mới %': r.moi }))) // prettier-ignore
writeFileSync(new URL('./results/vad.json', import.meta.url), JSON.stringify(out, null, 1) + '\n')

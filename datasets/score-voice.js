// Chấm khả năng nghe hiểu trên bộ 300 câu.
//   npm run voice:score -- "D:/ban-thu/CareLoop-Answers"   giọng người thật đã thu trong Kho dữ liệu
//   npm run voice:score -- --synthetic                     giọng máy VNPT, tiếng ồn giả lập
// Chỉ gửi tới VNPT những bản thu mà người tham gia đã đồng ý cho gửi. Kết quả giọng máy luôn ghi rõ
// là giọng máy và không thay cho giọng người thật.
import { readFileSync } from 'node:fs'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ANSWERS, readAnswer } from '../src/clinical/answers.js'
import { screen } from '../src/dialogue.js'

const ROWS = JSON.parse(readFileSync(new URL('./voice-300.json', import.meta.url), 'utf8'))
const SIDE = { confirm: 'yes', not_done: 'no', deny: 'no' }
export const understand = (text) =>
  screen(text) === 'urgent' ? 'urgent' : readAnswer(text)?.intent || 'other'

// rows: [{ id, expect, region, noise, distance, heard }]
export function grade(rows) {
  const marked = rows.map((r) => ({ ...r, got: r.heard ? understand(r.heard) : 'silent' }))
  const rate = (list, good) => ({
    count: list.length,
    right: list.filter(good).length,
    rate: list.length ? list.filter(good).length / list.length : null,
  })
  const right = (r) => r.got === r.expect
  const short = marked.filter((r) => !['urgent', 'other'].includes(r.expect))
  const urgent = marked.filter((r) => r.expect === 'urgent')
  const part = (key) =>
    Object.fromEntries(
      [...Map.groupBy(marked, (r) => r[key])].map(([k, list]) => [
        k,
        {
          short: rate(
            list.filter((r) => short.includes(r)),
            right,
          ),
          missedUrgent: list.filter((r) => r.expect === 'urgent' && !right(r)).length,
        },
      ]),
    )
  return {
    total: marked.length,
    short: rate(short, right),
    // Lỗi nặng nhất: nghe “có” thành “không” hoặc ngược lại mà không hỏi lại.
    flipped: marked.filter((r) => SIDE[r.expect] && SIDE[r.got] && SIDE[r.expect] !== SIDE[r.got])
      .length,
    missedUrgent: urgent.filter((r) => !right(r)).length,
    urgent: urgent.length,
    falseUrgent: marked.filter((r) => r.expect !== 'urgent' && r.got === 'urgent').length,
    region: part('region'),
    noise: part('noise'),
    distance: part('distance'),
    wrong: marked.filter((r) => !right(r)),
  }
}

// Đọc bản thu kèm thông tin đồng ý. Thiếu đồng ý gửi VNPT thì bỏ qua và đếm lại.
export async function collect(folder) {
  const plan = new Map(ROWS.map((r) => [r.id, r]))
  const jobs = []
  let withheld = 0
  for (const speaker of await readdir(folder, { withFileTypes: true })) {
    if (!speaker.isDirectory()) continue
    for (const name of await readdir(join(folder, speaker.name))) {
      const row = name.endsWith('.json') && plan.get(name.slice(0, -5))
      if (!row) continue
      const meta = JSON.parse(await readFile(join(folder, speaker.name, name), 'utf8'))
      if (!['signed', 'recorded'].includes(meta.consent) || meta.processing !== 'vnpt_stt') {
        withheld++
        continue
      }
      const file = join(folder, speaker.name, row.id + '.wav')
      jobs.push({ ...row, speakerId: speaker.name, audio: () => readFile(file) })
    }
  }
  return { jobs, withheld }
}

const VOICES = {
  north: ['female_north', 'male_north'],
  central: ['female_central', 'male_central'],
  south: ['female_south', 'male_south'],
}
// Đổi về WAV 16 kHz một kênh, chỉnh to nhỏ theo khoảng cách rồi trộn tiếng nền.
export function roomify(wave, { noise, distance }, seed = 1) {
  const at = wave.indexOf('fmt ')
  const channels = wave.readUInt16LE(at + 10)
  const rate = wave.readUInt32LE(at + 12)
  const from = wave.indexOf('data') + 8
  const frames = Math.floor((wave.length - from) / 2 / channels)
  const length = Math.floor((frames * 16000) / rate)
  const edge = 4800
  const out = Buffer.alloc(44 + (length + edge * 2) * 2)
  const gain = { near: 1, arm: 0.5, far: 0.22 }[distance]
  const level = { quiet: 25, fan: 260, tv: 320 }[noise]
  let random = seed * 9301 + 7
  const rand = () => (random = (random * 1103515245 + 12345) % 2147483648) / 1073741824 - 1
  let low = 0
  for (let i = 0; i < length + edge * 2; i++) {
    const x = ((i - edge) * rate) / 16000
    const n = Math.floor(x)
    const sample = (k) => (k >= 0 && k < frames ? wave.readInt16LE(from + k * 2 * channels) : 0)
    const speech = (sample(n) * (1 - (x - n)) + sample(n + 1) * (x - n)) * gain
    low = low * 0.96 + rand() * 0.28
    // Quạt là tiếng ù đều. Tivi lên xuống theo nhịp nói và có thành phần trong dải giọng người.
    const t = i / 16000
    const tv =
      (0.35 + 0.65 * Math.abs(Math.sin(t * 9) * Math.sin(t * 2.3))) *
      (low + 0.6 * Math.sin(t * 1100 + 3 * Math.sin(t * 21)))
    const room = noise === 'quiet' ? rand() : noise === 'fan' ? low + 0.3 * Math.sin(t * 754) : tv
    out.writeInt16LE(Math.max(-32768, Math.min(32767, speech + room * level)) | 0, 44 + i * 2)
  }
  out.write('RIFF', 0)
  out.writeUInt32LE(out.length - 8, 4)
  out.write('WAVEfmt ', 8)
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(16000, 24)
  out.writeUInt32LE(32000, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write('data', 36)
  out.writeUInt32LE(out.length - 44, 40)
  return out
}

async function main() {
  const { smartVoice } = await import('../src/voice.js')
  const voice = smartVoice(process.env)
  const synthetic = process.argv.includes('--synthetic')
  const folder = process.argv.slice(2).find((a) => !a.startsWith('--'))
  if (!synthetic && !folder) throw Error('Cần đường dẫn thư mục CareLoop-Answers hoặc --synthetic.')
  const { jobs, withheld } = synthetic
    ? {
        withheld: 0,
        jobs: ROWS.map((r, i) => ({
          ...r,
          audio: async () =>
            roomify(
              await voice.synthesize(r.text + '.', { region: VOICES[r.region][i % 2] }),
              r,
              i + 1,
            ),
        })),
      }
    : await collect(resolve(folder))
  if (!jobs.length) throw Error('Chưa có bản thu nào được phép gửi tới VNPT.')
  // Có lời nói của người tham gia nên kết quả nằm cạnh bản thu, không nằm trong mã nguồn.
  const out = synthetic ? 'test-results' : resolve(folder)
  await mkdir(out, { recursive: true })
  // VNPT giới hạn số lượt gọi trong một khoảng thời gian. Câu đã nghe được giữ lại để chạy tiếp.
  const kept = join(out, 'voice-300-heard.json')
  const heard = process.argv.includes('--fresh')
    ? {}
    : JSON.parse(await readFile(kept, 'utf8').catch(() => '{}'))
  for (const job of jobs) if (job.id in heard) job.heard = heard[job.id]
  const queue = jobs.filter((j) => j.heard === undefined)
  const pace = Number(process.env.VOICE_SCORE_PER_MINUTE) || 60
  let limited = false
  await Promise.all(
    Array.from({ length: 3 }, async (_, lane) => {
      await new Promise((r) => setTimeout(r, (lane * 60000) / pace))
      for (let job; !limited && (job = queue.shift());) {
        const next = performance.now() + (3 * 60000) / pace
        try {
          job.heard = (await voice.transcribe(await job.audio())).transcript
        } catch (e) {
          // Nghe không ra chữ nào cũng là một kết quả, khác với lỗi của dịch vụ.
          if (e.code === 'unclear') job.heard = ''
          else if (['quota', 'auth', 'expired'].includes(e.code)) limited = true
          else job.error = String(e.code || e.message).slice(0, 80)
        }
        if (job.heard !== undefined) heard[job.id] = job.heard
        await new Promise((r) => setTimeout(r, Math.max(0, next - performance.now())))
      }
    }),
  )
  await writeFile(kept, JSON.stringify(heard, null, 2))
  const waiting = jobs.filter((j) => j.heard === undefined && !j.error).length
  const failed = jobs.filter((j) => j.error)
  const report = {
    voices: synthetic ? 'Giọng máy VNPT, tiếng ồn giả lập' : 'Giọng người tham gia',
    at: new Date().toISOString(),
    speakers: synthetic ? 6 : new Set(jobs.map((j) => j.speakerId)).size,
    withheld,
    failed: failed.length,
    waiting,
    ...grade(jobs.filter((j) => j.heard !== undefined).map(({ audio, error, ...r }) => r)),
  }
  await writeFile(join(out, 'voice-300-result.json'), JSON.stringify(report, null, 2))
  const percent = (r) => (r.rate === null ? '—' : (r.rate * 100).toFixed(1) + '%')
  console.log(
    `${report.voices}: ${report.total} câu, ${failed.length} câu lỗi dịch vụ, ${withheld} câu chưa được phép gửi`,
  )
  console.log(
    `Hiểu đúng lời đáp ngắn ${percent(report.short)} (${report.short.right}/${report.short.count}), mục tiêu 97%`,
  )
  console.log(
    `Lật nghĩa có/không ${report.flipped} · Sót dấu hiệu khẩn ${report.missedUrgent}/${report.urgent} · Báo khẩn nhầm ${report.falseUrgent}`,
  )
  for (const key of ['region', 'noise', 'distance'])
    console.log(
      key,
      Object.entries(report[key])
        .map(([k, v]) => `${k} ${percent(v.short)} · sót khẩn ${v.missedUrgent}`)
        .join(' | '),
    )
  for (const r of report.wrong)
    console.log(
      `  ${r.id} ${r.noise}/${r.distance} [${ANSWERS[r.expect] || r.expect}] “${r.text}” → “${r.heard}” (${r.got})`,
    )
  if (waiting)
    console.log(
      `Còn ${waiting} câu chưa chấm vì VNPT đang giới hạn lượt gọi. Chờ một lúc rồi chạy lại lệnh này để chấm tiếp.`,
    )
  process.exit(0)
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main()

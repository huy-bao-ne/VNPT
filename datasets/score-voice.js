// Chấm khả năng nghe hiểu bằng bản thu hoặc giọng máy.
//   npm run voice:score -- "D:/ban-thu/CareLoop-Answers"   giọng người thật đã thu trong Kho dữ liệu
//   npm run voice:score -- --synthetic                     giọng máy VNPT, tiếng ồn giả lập
//   thêm --set=field, --set=improve hoặc --set=old để giọng máy đọc bộ câu khác
// Kết quả ghi vào careloop-quality.json hoặc careloop-quality-<bộ>.json, tải lên ở Đánh giá chất lượng AI trong cổng quản trị viên.
// Chỉ gửi tới VNPT những bản thu mà người tham gia đã đồng ý cho gửi. Kết quả giọng máy luôn ghi rõ
// là giọng máy và không thay cho giọng người thật.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ANSWERS } from '../src/clinical/answers.js'
import { CAUSES, grade, summarize } from '../src/quality/grade.js'
import { SETS, caseById } from './quality-sets.js'

export { understand } from '../src/quality/grade.js'
// rows: [{ id, expect, region, noise, distance, text, heard }]
export const scoreRows = (rows) => rows.map((r) => ({ ...r, ...grade(r, r.heard) }))

// Đọc bản thu kèm thông tin đồng ý. Thiếu đồng ý gửi VNPT thì bỏ qua và đếm lại.
export async function collect(folder, find = caseById) {
  const jobs = []
  let withheld = 0
  for (const speaker of await readdir(folder, { withFileTypes: true })) {
    if (!speaker.isDirectory()) continue
    for (const name of await readdir(join(folder, speaker.name))) {
      const row = name.endsWith('.json') && find(name.slice(0, -5))
      if (!row) continue
      const meta = JSON.parse(await readFile(join(folder, speaker.name, name), 'utf8'))
      if (!['signed', 'recorded'].includes(meta.consent) || meta.processing !== 'vnpt_stt') {
        withheld++
        continue
      }
      const file = join(folder, speaker.name, row.id + '.wav')
      jobs.push({
        ...row,
        key: speaker.name + '/' + row.id,
        speakerId: speaker.name,
        ageGroup: meta.ageGroup,
        device: meta.device,
        manner: meta.manner,
        audio: () => readFile(file),
      })
    }
  }
  return { jobs, withheld }
}

const VOICES = {
  north: ['female_north', 'male_north'],
  central: ['female_central', 'male_central'],
  south: ['female_south', 'male_south'],
}
// Mẫu âm thanh của một tệp WAV, đọc theo giây.
const reader = (wave) => {
  const at = wave.indexOf('fmt ')
  const channels = wave.readUInt16LE(at + 10)
  const rate = wave.readUInt32LE(at + 12)
  const from = wave.indexOf('data') + 8
  const frames = Math.floor((wave.length - from) / 2 / channels)
  return (t) => {
    const n = Math.floor(t * rate) % frames
    return n < 0 ? 0 : wave.readInt16LE(from + n * 2 * channels)
  }
}
// Đổi về WAV 16 kHz một kênh, chỉnh to nhỏ theo khoảng cách rồi trộn tiếng nền.
// other: giọng của người đang nói xen ngang, chỉ dùng khi noise là “talker”.
export function roomify(wave, { noise, distance }, seed = 1, other = null) {
  const at = wave.indexOf('fmt ')
  const channels = wave.readUInt16LE(at + 10)
  const rate = wave.readUInt32LE(at + 12)
  const from = wave.indexOf('data') + 8
  const frames = Math.floor((wave.length - from) / 2 / channels)
  const length = Math.floor((frames * 16000) / rate)
  const edge = 4800
  const out = Buffer.alloc(44 + (length + edge * 2) * 2)
  const gain = { near: 1, arm: 0.5, far: 0.22 }[distance]
  const level = { quiet: 25, fan: 260, tv: 320, road: 420, talker: 25 }[noise]
  const chatter = noise === 'talker' && other ? reader(other) : null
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
    // Xe chạy qua: tiếng máy trầm to dần rồi nhỏ dần, khoảng ba giây một lượt xe.
    const road = (0.3 + 0.7 * Math.sin((t * Math.PI) / 3) ** 2) * (1.6 * low + 0.5 * Math.sin(t * 530) + 0.3 * Math.sin(t * 1070)) // prettier-ignore
    const room = { quiet: rand, fan: () => low + 0.3 * Math.sin(t * 754), tv: () => tv, road: () => road, talker: rand }[noise]() // prettier-ignore
    const beside = chatter ? chatter(t) * 0.3 : 0
    out.writeInt16LE(Math.max(-32768, Math.min(32767, speech + room * level + beside)) | 0, 44 + i * 2) // prettier-ignore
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
  const set = process.argv.find((a) => a.startsWith('--set='))?.slice(6) || 'test'
  if (!SETS[set]) throw Error('Bộ câu phải là ' + Object.keys(SETS).join(', ') + '.')
  const NOISE = ['quiet', 'fan', 'tv']
  const FAR = ['near', 'arm', 'far']
  const folder = process.argv.slice(2).find((a) => !a.startsWith('--'))
  if (!synthetic && !folder) throw Error('Cần đường dẫn thư mục CareLoop-Answers hoặc --synthetic.')
  const { jobs, withheld } = synthetic
    ? {
        withheld: 0,
        jobs: SETS[set].rows.map((row, i) => {
          const r = { noise: NOISE[i % 3], distance: FAR[Math.floor(i / 3) % 3], ...row }
          return {
            ...r,
            key: r.id,
            speakerId: VOICES[r.region][i % 2],
            audio: async () =>
              roomify(
                await voice.synthesize(r.text + '.', { region: VOICES[r.region][i % 2] }),
                r,
                i + 1,
              ),
          }
        }),
      }
    : await collect(resolve(folder))
  if (!jobs.length) throw Error('Chưa có bản thu nào được phép gửi tới VNPT.')
  // Có lời nói của người tham gia nên kết quả nằm cạnh bản thu, không nằm trong mã nguồn.
  const out = synthetic ? 'test-results' : resolve(folder)
  await mkdir(out, { recursive: true })
  // VNPT giới hạn số lượt gọi trong một khoảng thời gian. Câu đã nghe được giữ lại để chạy tiếp.
  const kept = join(out, `voice-${synthetic ? set : 'people'}-heard.json`)
  const heard = process.argv.includes('--fresh')
    ? {}
    : JSON.parse(await readFile(kept, 'utf8').catch(() => '{}'))
  for (const job of jobs) if (job.key in heard) job.heard = heard[job.key]
  const queue = jobs.filter((j) => j.heard === undefined)
  const pace = Number(process.env.VOICE_SCORE_PER_MINUTE) || 60
  let limited = false
  await Promise.all(
    Array.from({ length: 3 }, async (_, lane) => {
      await new Promise((r) => setTimeout(r, (lane * 60000) / pace))
      for (let job; !limited && (job = queue.shift());) {
        const next = performance.now() + (3 * 60000) / pace
        try {
          const audio = await job.audio()
          const from = performance.now()
          job.heard = (await voice.transcribe(audio)).transcript
          job.ms = Math.round(performance.now() - from)
        } catch (e) {
          // Nghe không ra chữ nào cũng là một kết quả, khác với lỗi của dịch vụ.
          if (e.code === 'unclear') job.heard = ''
          else if (['quota', 'auth', 'expired'].includes(e.code)) limited = true
          else job.error = String(e.code || e.message).slice(0, 80)
        }
        if (job.heard !== undefined) heard[job.key] = job.heard
        await new Promise((r) => setTimeout(r, Math.max(0, next - performance.now())))
      }
    }),
  )
  await writeFile(kept, JSON.stringify(heard, null, 2))
  const waiting = jobs.filter((j) => j.heard === undefined && !j.error).length
  const failed = jobs.filter((j) => j.error)
  const scored = scoreRows(jobs.filter((j) => j.heard !== undefined))
  const voices = synthetic ? 'Giọng máy VNPT, tiếng ồn giả lập' : 'Giọng người tham gia'
  const report = summarize(scored)
  // Một tệp cho mỗi bộ câu, để bộ độc lập không bị trộn với bộ đã dùng khi sửa luật.
  for (const [name, rows] of Map.groupBy(scored, (r) => r.set || set)) {
    const file = join(
      out,
      name === 'test' ? 'careloop-quality.json' : `careloop-quality-${name}.json`,
    )
    await writeFile(
      file,
      JSON.stringify(
        {
          format: 'careloop-quality/1',
          set: name,
          source: synthetic ? 'synthetic' : 'people',
          at: new Date().toISOString(),
          rows: rows.map((r) => ({
            id: r.id,
            speakerId: r.speakerId,
            ...(r.ageGroup ? { ageGroup: r.ageGroup } : {}),
            ...(r.device ? { device: r.device } : {}),
            noise: r.noise,
            distance: r.distance,
            ...(r.manner ? { manner: r.manner } : {}),
            heard: r.heard,
            got: r.got,
            risk: r.risk,
          })),
        },
        null,
        1,
      ),
    )
    console.log('Đã ghi ' + file)
  }
  const share = (x) => (x === null ? '—' : (x * 100).toFixed(1) + '%')
  const percent = (r) => (r.rate === null ? '—' : (r.rate * 100).toFixed(1) + '%')
  console.log(
    `${voices}: ${report.total} câu, ${failed.length} câu lỗi dịch vụ, ${withheld} câu chưa được phép gửi`,
  )
  console.log(
    `Hiểu đúng lời đáp ngắn ${percent(report.short)} (${report.short.right}/${report.short.count}), mục tiêu 97%`,
  )
  console.log(
    `Lật nghĩa có/không ${report.flipped} · Sót dấu hiệu khẩn ${report.missedUrgent}/${report.urgent} · Báo khẩn nhầm ${report.falseUrgent}`,
  )
  const times = jobs.flatMap((j) => j.ms ?? []).sort((a, b) => a - b)
  const at = (q) => times[Math.floor((times.length - 1) * q)]
  console.log(
    `Nghe đúng chữ: WER ${share(report.hearing.wer)}, CER ${share(report.hearing.cer)} · Hiểu đúng ý ${percent(report.all)} · Nhận ra câu khẩn ${report.urgent - report.missedUrgent}/${report.urgent}` +
      (times.length ? ` · Độ trễ Speech to Text trung vị ${at(0.5)} ms, P95 ${at(0.95)} ms` : ''),
  )
  for (const [k, v] of Object.entries(report.region))
    console.log(`  ${k}: ${v.hearing.count} câu, WER ${share(v.hearing.wer)}, CER ${share(v.hearing.cer)}, hiểu đúng ${percent(v.all)}, nhận khẩn ${v.urgent - v.missedUrgent}/${v.urgent}`) // prettier-ignore
  for (const key of ['region', 'ageGroup', 'device', 'noise', 'distance', 'manner'].filter(
    (k) => Object.keys(report[k]).length,
  ))
    console.log(
      key,
      Object.entries(report[key])
        .map(([k, v]) => `${k} ${percent(v.short)} · sót khẩn ${v.missedUrgent}`)
        .join(' | '),
    )
  console.log(
    'nguyên nhân',
    Object.entries(report.causes)
      .map(([k, n]) => `${CAUSES[k]} ${n}`)
      .join(' | '),
  )
  // Câu sai của bộ độc lập chỉ hiện trên trang đánh giá, để không ai vô tình sửa luật theo nó.
  for (const r of scored.filter((r) => !r.right && !SETS[r.set || set].independent))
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

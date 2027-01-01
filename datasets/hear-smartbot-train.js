// Cho giọng máy VNPT đọc câu gốc rồi để VNPT Speech to Text nghe lại, lấy lỗi nghe thật làm câu huấn luyện.
//   node --env-file=.env datasets/hear-smartbot-train.js [--context]
// Câu đã nghe được giữ lại. Bị giới hạn lượt gọi thì chạy lại để nghe tiếp. Chỉ có câu tự viết.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { smartVoice } from '../src/voice.js'
import { roomify } from './score-voice.js'
import { CORES as WIDE } from './smartbot-train-cores.js'
import { CORES as CONTEXT } from './smartbot-context-cores.js'

// --context: câu của giai đoạn 16.5.
const context = process.argv.includes('--context')
const CORES = context ? CONTEXT : WIDE
const file = new URL(
  context ? './smartbot-context-heard.json' : './smartbot-train-heard.json',
  import.meta.url,
)
const heard = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).heard : {}
const voice = smartVoice(process.env)
const jobs = Object.values(CORES)
  .flatMap((v) =>
    Object.entries(v).flatMap(([region, list]) => list.map((text) => ({ region, text }))),
  ) // prettier-ignore
  .map((r, i) => ({
    ...r,
    noise: ['quiet', 'fan', 'tv'][i % 3],
    distance: ['near', 'arm', 'far'][Math.floor(i / 3) % 3],
    who: ['female_', 'male_'][i % 2] + r.region,
    seed: i + 1,
  }))
const queue = jobs.filter((r) => heard[r.text] === undefined)
const gap = (3 * 60000) / (Number(process.env.VOICE_SCORE_PER_MINUTE) || 60)
const save = () =>
  writeFileSync(
    file,
    JSON.stringify(
      {
        at: new Date().toISOString(),
        source: 'Giọng máy VNPT, tiếng ồn giả lập, VNPT Speech to Text',
        heard,
      },
      null,
      1,
    ) + '\n',
  )
let failed = 0
let stopped = ''
await Promise.all(
  [0, 1, 2].map(async (lane) => {
    await new Promise((r) => setTimeout(r, (lane * gap) / 3))
    for (let job; !stopped && (job = queue.shift());) {
      const next = performance.now() + gap
      try {
        const wave = roomify(await voice.synthesize(job.text + '.', { region: job.who }), job, job.seed) // prettier-ignore
        heard[job.text] = (await voice.transcribe(wave)).transcript
      } catch (e) {
        if (e.code === 'unclear') heard[job.text] = ''
        else if (['quota', 'auth', 'expired'].includes(e.code)) stopped = e.code
        else failed++
      }
      if (Object.keys(heard).length % 20 === 0) save()
      await new Promise((r) => setTimeout(r, Math.max(0, next - performance.now())))
    }
  }),
)
save()
console.log(`Đã nghe ${Object.keys(heard).length}/${jobs.length} câu, lỗi ${failed}${stopped ? ', dừng vì ' + stopped : ''}`) // prettier-ignore
process.exit(0)

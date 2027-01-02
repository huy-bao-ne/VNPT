// Bộ chấm giai đoạn 35: cùng tên thuốc nhưng giọng khác giới, câu khác, tiếng ồn khác với
// medication-heard.json (bộ đã mở ra để sửa lỗi). Chỉ xem tổng số, không mở từng câu.
//   node --env-file=.env datasets/hear-medicines-2.js
// Giọng máy VNPT, không thay được giọng người thật.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { smartVoice } from '../src/voice.js'
import { roomify } from './score-voice.js'

const file = new URL('./medication-heard-2.json', import.meta.url)
const first = JSON.parse(readFileSync(new URL('./medication-heard.json', import.meta.url), 'utf8'))
const rows = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).rows : []
const FRAMES = { north: 'Hộp thuốc của bác ghi tên {x} cháu nhé', central: 'Sáng ni tui uống {x} rồi đó o', south: 'Dì đang dùng thuốc {x} nghen' } // prettier-ignore
const regions = Object.keys(FRAMES)
const queue = first.rows
  .filter((_, i) => i % 2 === 0)
  .map(({ name }, i) => ({ name, i, region: regions[(i + 1) % 3] }))
  .filter((r) => !rows.some((x) => x.name === r.name))
const voice = smartVoice(process.env)
const gap = (3 * 60000) / (Number(process.env.VOICE_SCORE_PER_MINUTE) || 60)
const save = () =>
  writeFileSync(
    file,
    JSON.stringify({ source: 'Giọng máy VNPT, tiếng ồn giả lập, VNPT Speech to Text', at: new Date().toISOString().slice(0, 10), rows }, null, 1) + '\n', // prettier-ignore
  )
let failed = 0
let stopped = ''
await Promise.all(
  [0, 1, 2].map(async (lane) => {
    await new Promise((r) => setTimeout(r, (lane * gap) / 3))
    for (let job; !stopped && (job = queue.shift());) {
      const next = performance.now() + gap
      const text = FRAMES[job.region].replace('{x}', job.name)
      const room = { noise: ['tv', 'quiet', 'fan'][job.i % 3], distance: ['arm', 'near'][job.i % 2] } // prettier-ignore
      try {
        const wave = roomify(await voice.synthesize(text + '.', { region: ['male_', 'female_'][job.i % 2] + job.region }), room, job.i + 501) // prettier-ignore
        rows.push({ name: job.name, region: job.region, heard: (await voice.transcribe(wave)).transcript }) // prettier-ignore
      } catch (e) {
        if (e.code === 'unclear') rows.push({ name: job.name, region: job.region, heard: '' })
        else if (['quota', 'auth', 'expired'].includes(e.code)) stopped = e.code
        else failed++
      }
      if (rows.length % 20 === 0) save()
      await new Promise((r) => setTimeout(r, Math.max(0, next - performance.now())))
    }
  }),
)
save()
console.log(`Đã nghe ${rows.length} tên, lỗi ${failed}${stopped ? ', dừng vì ' + stopped : ''}`)
process.exit(0)

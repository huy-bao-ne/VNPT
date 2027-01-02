// Lỗi nghe thật của VNPT Speech to Text trên tên thuốc: giọng máy VNPT đọc, VNPT Speech to Text nghe lại.
//   node --env-file=.env datasets/hear-medicines.js
// Đây là giọng tổng hợp, không thay được 300 bản ghi âm người thật. Chỉ có câu tự viết.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { smartVoice } from '../src/voice.js'
import { NAME_PAIRS } from './lasa-pairs.js'
import { roomify } from './score-voice.js'

const file = new URL('./medication-heard.json', import.meta.url)
const rows = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).rows : []
const catalogue = JSON.parse(
  readFileSync(new URL('./medicines.json', import.meta.url), 'utf8'),
).rows
const chronic = ['amlodipin', 'metformin', 'valsartan', 'perindopril', 'losartan', 'gliclazid', 'furosemid', 'bisoprolol', 'spironolacton', 'empagliflozin', 'atorvastatin', 'tiotropium', 'budesonid'] // prettier-ignore
const names = [
  ...chronic.flatMap((a) => catalogue.filter((r) => r.active === a).map((r) => r.name)),
  ...NAME_PAIRS.filter((p) => !p.sources.includes('fda')).flatMap((p) => [p.a.name, p.b.name]),
  ...catalogue.filter((r, i) => r.generic && i % 3 === 0).map((r) => r.name),
]
const FRAMES = { north: 'Bác uống thuốc {x} lúc sáng cháu ạ', central: 'Tui có uống viên {x} con nờ', south: 'Hồi trưa tui uống {x} nè con' } // prettier-ignore
const regions = Object.keys(FRAMES)
const known = new Set(rows.map((r) => r.name))
const queue = [...new Set(names)]
  .slice(0, 240)
  .map((name, i) => ({ name, region: regions[i % 3], i })) // prettier-ignore
  .filter((r) => !known.has(r.name))
const voice = smartVoice(process.env)
const gap = (3 * 60000) / (Number(process.env.VOICE_SCORE_PER_MINUTE) || 60)
const save = () =>
  writeFileSync(
    file,
    '{\n "source": "Giọng máy VNPT, tiếng ồn giả lập, VNPT Speech to Text",\n "at": "' +
      new Date().toISOString().slice(0, 10) +
      '",\n "rows": [\n  ' + // prettier-ignore
      rows.map((r) => JSON.stringify(r)).join(',\n  ') +
      '\n ]\n}\n',
  )
let failed = 0
let stopped = ''
await Promise.all(
  [0, 1, 2].map(async (lane) => {
    await new Promise((r) => setTimeout(r, (lane * gap) / 3))
    for (let job; !stopped && (job = queue.shift());) {
      const next = performance.now() + gap
      const text = FRAMES[job.region].replace('{x}', job.name)
      const room = { noise: ['quiet', 'fan', 'tv'][job.i % 3], distance: ['near', 'arm'][job.i % 2] } // prettier-ignore
      try {
        const wave = roomify(await voice.synthesize(text + '.', { region: ['female_', 'male_'][job.i % 2] + job.region }), room, job.i + 1) // prettier-ignore
        rows.push({ name: job.name, region: job.region, text, heard: (await voice.transcribe(wave)).transcript }) // prettier-ignore
      } catch (e) {
        if (e.code === 'unclear') rows.push({ name: job.name, region: job.region, text, heard: '' })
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

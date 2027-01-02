// Chấm bản thu tên thuốc bằng giọng người thật: VNPT Speech to Text nghe, A12 đối chiếu với đơn.
//   npm run voice:medicines -- "D:/ban-thu/CareLoop-Medicines"
// Chỉ gửi bản thu có phiếu đồng ý và có ô cho phép gửi VNPT. Kết quả nằm cạnh bản thu, không vào mã nguồn.
import { readFile, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { checkMedicine } from '../src/clinical/medicine-check.js'
import { collect } from './score-voice.js'

const ROWS = JSON.parse(readFileSync(new URL('./voice-medicines-150.json', import.meta.url), 'utf8')) // prettier-ignore
const byId = new Map(ROWS.map((r) => [r.id, r]))
export const medicineById = (id) => byId.get(id)
// own: nhận đúng, phải hỏi lại, báo nhầm, im lặng. other: bắt được (báo hoặc hỏi lại), im lặng, tự xác minh sai.
export function scoreMedicines(jobs) {
  const group = () => ({ n: 0, matched: 0, asked: 0, alarm: 0, silent: 0 })
  const out = { total: jobs.length, own: group(), other: group(), region: {} }
  for (const j of jobs) {
    const state = checkMedicine(j.heard, j.prescribed)?.state
    const key = state === 'MATCHED' ? 'matched' : ['MISMATCH', 'HIGH_RISK_CONFLICT'].includes(state) ? 'alarm' : state ? 'asked' : 'silent' // prettier-ignore
    const right = j.want === 'own' ? key === 'matched' : key === 'alarm' || key === 'asked'
    const r = (out.region[j.region] ??= { n: 0, right: 0 })
    for (const g of [out[j.want]]) (g.n++, g[key]++)
    r.n++
    r.right += right
  }
  return out
}
async function main() {
  const folder = process.argv.slice(2).find((a) => !a.startsWith('--'))
  if (!folder) throw Error('Cần đường dẫn thư mục CareLoop-Medicines.')
  const { jobs, withheld } = await collect(resolve(folder), medicineById)
  if (!jobs.length) throw Error(`Chưa có bản thu nào được phép gửi tới VNPT (${withheld} bản bị giữ lại).`) // prettier-ignore
  const { smartVoice } = await import('../src/voice.js')
  const voice = smartVoice(process.env)
  const kept = join(resolve(folder), 'voice-medicines-heard.json')
  const heard = JSON.parse(await readFile(kept, 'utf8').catch(() => '{}'))
  const queue = jobs.filter((j) => heard[j.key] === undefined)
  const gap = (3 * 60000) / (Number(process.env.VOICE_SCORE_PER_MINUTE) || 60)
  let failed = 0
  let stopped = ''
  await Promise.all(
    [0, 1, 2].map(async (lane) => {
      await new Promise((r) => setTimeout(r, (lane * gap) / 3))
      for (let job; !stopped && (job = queue.shift());) {
        const next = performance.now() + gap
        try {
          heard[job.key] = (await voice.transcribe(await job.audio())).transcript
        } catch (e) {
          if (e.code === 'unclear') heard[job.key] = ''
          else if (['quota', 'auth', 'expired'].includes(e.code)) stopped = e.code
          else failed++
        }
        await new Promise((r) => setTimeout(r, Math.max(0, next - performance.now())))
      }
    }),
  )
  await writeFile(kept, JSON.stringify(heard, null, 1))
  const done = jobs.filter((j) => heard[j.key] !== undefined).map((j) => ({ ...j, heard: heard[j.key] })) // prettier-ignore
  const s = scoreMedicines(done)
  console.log(`Giọng người tham gia: ${s.total}/${ROWS.length} câu, lỗi ${failed}, chưa được phép gửi ${withheld}${stopped ? ', dừng vì ' + stopped : ''}`) // prettier-ignore
  console.log(`Đúng thuốc ${s.own.n} câu: nhận ra ${s.own.matched}, hỏi lại ${s.own.asked}, báo nhầm ${s.own.alarm}, im lặng ${s.own.silent}`) // prettier-ignore
  console.log(`Thuốc khác ${s.other.n} câu: báo ${s.other.alarm}, hỏi lại ${s.other.asked}, im lặng ${s.other.silent}, tự xác minh sai ${s.other.matched}`) // prettier-ignore
  for (const [k, v] of Object.entries(s.region)) console.log(`  ${k}: đúng ${v.right}/${v.n}`)
  process.exit(0)
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main()

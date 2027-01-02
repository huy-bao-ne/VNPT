// Chấm 450 bản thu giọng người thật, giai đoạn 49.
//   npm run voice:450 -- "D:/ban-thu/CareLoop-Voices"            giọng người đã đồng ý gửi VNPT
//   npm run voice:450 -- "D:/ban-thu/CareLoop-Voices" --split=dev   chỉ nhóm phát triển
//   npm run voice:450 -- --synthetic                             giọng máy VNPT, chỉ để thử công cụ
// Kết quả nằm cạnh bản thu, không vào mã nguồn. Giọng máy không được tính là bản thu.
// Muốn chấm trợ lý nói có dễ nghe không: đặt tệp listening.csv (speakerId,clip,original,typed) cạnh bản thu.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { INTENTS } from '../ml/build-dataset.js'
import { measure } from '../ml/metrics.js'
import { checkMedicine } from '../src/clinical/medicine-check.js'
import { guess } from '../src/clinical/intent-model.js'
import { screen } from '../src/dialogue.js'
import { hearing, understand, words } from '../src/quality/grade.js'
import { fixHeard } from '../src/voice.js'
import { collect, roomify } from './score-voice.js'

export const PLAN = JSON.parse(readFileSync(new URL('./voice-450.json', import.meta.url), 'utf8'))
const byId = new Map(PLAN.map((r) => [r.id, r]))
export const LEVELS = ['Theo dõi', 'Cần hỏi lại', 'Cần bác sĩ xem', 'Khẩn cấp']
const NO = new Set('không chưa chẳng chả hổng hông nỏ đâu đừng'.split(' '))
const ASK = ['unsure', 'not_done', 'other']
export const intentOf = (text) => {
  const got = understand(text)
  return got === 'other' ? guess(text).label : got
}
// Bốn mức của đường nghe hiểu, chưa tính lịch sử bệnh. Không thay mức nguy cơ bác sĩ thấy trong ca.
export const levelOf = (text) => {
  const risk = screen(text)
  if (risk === 'urgent') return 3
  const got = intentOf(text)
  return got === 'worse' ? 2 : risk === 'unclear' || ASK.includes(got) ? 1 : 0
}
const drugsOf = (text, med) => checkMedicine(text, med, { asking: true })?.drugs || []
// Lỗi nghe làm đổi nghĩa. Nghe sai một chữ đệm thì không tính.
export function meaningErrors(row, heard) {
  const out = []
  const no = (s) => words(s).some((w) => NO.has(w))
  if (no(row.referenceText) && !no(heard)) out.push('mất phủ định')
  if (!no(row.referenceText) && no(heard)) out.push('thêm phủ định')
  if (row.kind === 'medicine') {
    const said = drugsOf(row.referenceText, row.prescribed)
    const got = drugsOf(heard, row.prescribed)
    const known = new Set(said.map((d) => d.name).filter(Boolean))
    if (known.size && got.some((d) => d.name && !known.has(d.name))) out.push('sai tên thuốc')
    if (said.some((d) => d.mg && got.some((g) => g.name === d.name && g.mg && g.mg !== d.mg))) out.push('sai hàm lượng') // prettier-ignore
  }
  return out
}
// rows: dòng của kế hoạch kèm heard (chữ VNPT nghe được) và ms.
export function score450(rows) {
  const talk = rows.filter((r) => r.kind === 'talk').map((r) => ({ ...r, intent: r.expectedIntent, got: r.heard ? intentOf(r.heard) : 'unclear', level: r.heard ? levelOf(r.heard) : 1 })) // prettier-ignore
  const meds = rows.filter((r) => r.kind === 'medicine' && r.drugs.length)
  const named = meds.flatMap((r) => {
    const got = new Set(drugsOf(r.heard || '', r.prescribed).map((d) => d.name))
    const want = new Set(drugsOf(r.referenceText, r.prescribed).map((d) => d.name).filter(Boolean)) // prettier-ignore
    return [...want].map((n) => got.has(n))
  })
  const risk = Array.from({ length: 4 }, () => [0, 0, 0, 0])
  for (const r of talk) risk[r.expectedRisk][r.level]++
  const m = talk.length ? measure(talk, INTENTS) : null
  const hurt = rows.map((r) => ({ id: r.id, why: meaningErrors(r, r.heard || '') })).filter((r) => r.why.length) // prettier-ignore
  const ms = rows.flatMap((r) => r.ms ?? []).sort((a, b) => a - b)
  const at = (q) => (ms.length ? ms[Math.floor(q * (ms.length - 1))] : null)
  const by = (key) => Object.fromEntries([...Map.groupBy(rows, (r) => r[key] || 'không rõ')].map(([k, v]) => [k, { count: v.length, ...pick(hearing(v.map((r) => ({ text: r.referenceText, heard: r.heard })))) }])) // prettier-ignore
  return {
    recordings: rows.length,
    planned: PLAN.length,
    people: new Set(rows.map((r) => r.speakerId)).size,
    hearing: pick(hearing(rows.map((r) => ({ text: r.referenceText, heard: r.heard })))),
    intent: m && { total: talk.length, accuracy: m.accuracy, macroF1: m.macroF1 },
    drugNames: { right: named.filter(Boolean).length, total: named.length },
    emergency: { found: talk.filter((r) => r.expectedRisk === 3 && r.level === 3).length, total: talk.filter((r) => r.expectedRisk === 3).length, falseAlarm: talk.filter((r) => r.expectedRisk < 3 && r.level === 3).length }, // prettier-ignore
    risk: { levels: LEVELS, matrix: risk },
    meaning: Object.fromEntries([...Map.groupBy(hurt.flatMap((r) => r.why), (w) => w)].map(([k, v]) => [k, v.length])), // prettier-ignore
    meaningRows: hurt,
    sttMs: { p50: at(0.5), p95: at(0.95) },
    region: by('region'),
    device: by('device'),
    environment: by('environment'),
  }
}
const pick = ({ wer, cer }) => ({ wer, cer })
// Người nghe gõ lại câu trợ lý đã đọc. Tỷ lệ chữ gõ đúng là độ dễ nghe.
export function listening(csv) {
  const rows = csv.trim().split(/\r?\n/).slice(1).map((l) => l.split(',')).filter((c) => c.length >= 4) // prettier-ignore
  const h = hearing(rows.map(([, , text, heard]) => ({ text, heard })))
  return { count: rows.length, people: new Set(rows.map((r) => r[0])).size, understood: h.wer === null ? null : Math.max(0, 1 - h.wer) } // prettier-ignore
}
async function main() {
  const synthetic = process.argv.includes('--synthetic')
  const split = process.argv.find((a) => a.startsWith('--split='))?.slice(8)
  const folder = process.argv.slice(2).find((a) => !a.startsWith('--'))
  if (!synthetic && !folder) throw Error('Cần đường dẫn thư mục CareLoop-Voices hoặc --synthetic.')
  const { smartVoice } = await import('../src/voice.js')
  const voice = smartVoice(process.env)
  const VOICES = { north: ['female_north', 'male_north'], central: ['female_central', 'male_central'], south: ['female_south', 'male_south'] } // prettier-ignore
  const { jobs, withheld } = synthetic
    ? { withheld: 0, jobs: PLAN.map((r, i) => ({ ...r, key: r.id, audio: async () => roomify(await voice.synthesize(r.referenceText + '.', { region: VOICES[r.region][i % 2] }), { noise: r.environment, distance: 'arm' }, i + 1) })) } // prettier-ignore
    : await collect(resolve(folder), (id) => byId.get(id))
  const wanted = jobs.filter((j) => !split || j.split === split)
  if (!wanted.length) throw Error(`Chưa có bản thu nào được phép gửi tới VNPT (${withheld} bản bị giữ lại). Tiến độ 0/450.`) // prettier-ignore
  const out = synthetic ? 'test-results' : resolve(folder)
  await mkdir(out, { recursive: true })
  const kept = join(out, `voice-450-${synthetic ? 'synthetic' : 'people'}-heard.json`)
  const heard = JSON.parse(await readFile(kept, 'utf8').catch(() => '{}'))
  const queue = wanted.filter((j) => !heard[j.key])
  const gap = (3 * 60000) / (Number(process.env.VOICE_SCORE_PER_MINUTE) || 60)
  let failed = 0
  let stopped = ''
  await Promise.all(
    [0, 1, 2].map(async (lane) => {
      await new Promise((r) => setTimeout(r, (lane * gap) / 3))
      for (let job; !stopped && (job = queue.shift());) {
        const next = performance.now() + gap
        try {
          const audio = await job.audio()
          const from = performance.now()
          const text = (await voice.transcribe(audio)).transcript
          heard[job.key] = { text, ms: Math.round(performance.now() - from) }
        } catch (e) {
          if (e.code === 'unclear') heard[job.key] = { text: '' }
          else if (['quota', 'auth', 'expired'].includes(e.code)) stopped = e.code
          else failed++
        }
        await new Promise((r) => setTimeout(r, Math.max(0, next - performance.now())))
      }
    }),
  )
  await writeFile(kept, JSON.stringify(heard, null, 1))
  const done = wanted.filter((j) => heard[j.key]).map(({ audio: _, ...j }) => ({ ...j, heard: fixHeard(heard[j.key].text), ms: heard[j.key].ms })) // prettier-ignore
  const report = { at: new Date().toISOString(), source: synthetic ? 'synthetic' : 'people', split: split || 'all', failed, withheld, stopped, ...score450(done) } // prettier-ignore
  const csv = synthetic ? '' : await readFile(join(out, 'listening.csv'), 'utf8').catch(() => '')
  if (csv) report.listening = listening(csv)
  await writeFile(join(out, `voice-450-${report.source}${split ? '-' + split : ''}.json`), JSON.stringify(report, null, 1)) // prettier-ignore
  const pc = (x) => (x === null || x === undefined ? 'chưa có' : (100 * x).toFixed(1) + '%')
  console.log(synthetic ? 'GIỌNG MÁY VNPT, chỉ thử công cụ, không phải bản thu người thật' : `Giọng người thật: ${report.people} người`) // prettier-ignore
  console.log(`${report.recordings}/450 câu, lỗi dịch vụ ${failed}, chưa được phép gửi ${withheld}${stopped ? ', dừng vì ' + stopped : ''}`) // prettier-ignore
  console.log(`WER ${pc(report.hearing.wer)}, CER ${pc(report.hearing.cer)} · Ý định ${pc(report.intent?.accuracy)}, Macro F1 ${pc(report.intent?.macroF1)}`) // prettier-ignore
  console.log(`Tên thuốc ${report.drugNames.right}/${report.drugNames.total} · Khẩn ${report.emergency.found}/${report.emergency.total}, báo nhầm ${report.emergency.falseAlarm} · Đổi nghĩa ${JSON.stringify(report.meaning)}`) // prettier-ignore
  console.log(`Nhận dạng P50 ${report.sttMs.p50} ms, P95 ${report.sttMs.p95} ms · Trợ lý dễ nghe: ${pc(report.listening?.understood)}`) // prettier-ignore
  process.exit(0)
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main()

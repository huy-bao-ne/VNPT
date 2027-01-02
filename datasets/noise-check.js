// Cùng một câu, năm kiểu tiếng ồn, qua VNPT Speech to Text thật. Xem ồn làm sai ở bước nào.
//   npm run voice:noise            24 câu × 5 kiểu ồn, khoảng hai phút, ghi benchmark/results/noise.json
// Giọng máy VNPT và tiếng ồn tạo bằng máy, KHÔNG thay cho bản thu người thật. Câu viết riêng cho phép đo này.
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { checkMedicine } from '../src/clinical/medicine-check.js'
import { compare, hearing, understand } from '../src/quality/grade.js'
import { guess } from '../src/clinical/intent-model.js'
import { roomify } from './score-voice.js'

export const NOISES = ['quiet', 'fan', 'tv', 'road', 'talker']
const MED = 'Losartan 50mg, Metformin 500mg, Amlodipin 5mg, Bisoprolol 5mg'
// expect: ý định cần hiểu. drug: tên thuốc cần nghe ra. Hai loại câu chấm riêng.
// prettier-ignore
export const LINES = [
  ['north', 'Bác đang đau ngực dữ lắm', 'urgent'], ['north', 'Hôm nay bác đỡ nhiều rồi cháu ạ', 'better'],
  ['north', 'Bác chưa uống thuốc sáng nay', 'not_done'], ['north', 'Bác không bị khó thở', 'deny'],
  ['central', 'Mệ khó thở quá o ơi', 'urgent'], ['central', 'Tui vẫn rứa, nỏ khác chi', 'same'],
  ['central', 'Đợi mệ một chút hí', 'pause'], ['central', 'Con nói lại cho mệ nghe với', 'repeat'],
  ['south', 'Tui bị méo miệng, tay yếu một bên', 'urgent'], ['south', 'Bữa nay mệt hơn hôm qua nhiều', 'worse'],
  ['south', 'Dạ rồi, tui uống rồi nghen', 'confirm'], ['south', 'Hổng có đau ngực đâu con', 'deny'],
  ['north', 'Bác uống losartan mỗi sáng', null, 'Losartan'], ['north', 'Trên vỉ ghi là amlodipin', null, 'Amlodipin'],
  ['north', 'Bác uống metformin sau bữa ăn', null, 'Metformin'], ['north', 'Thuốc của bác là bisoprolol', null, 'Bisoprolol'],
  ['central', 'Mệ uống losartan rồi', null, 'Losartan'], ['central', 'Tui đang uống amlodipin', null, 'Amlodipin'],
  ['central', 'Vỉ ni ghi là metformin', null, 'Metformin'], ['central', 'Tui uống bisoprolol buổi sáng', null, 'Bisoprolol'],
  ['south', 'Tui uống losartan nghen con', null, 'Losartan'], ['south', 'Dì đang uống amlodipin', null, 'Amlodipin'],
  ['south', 'Ngoại uống metformin hai lần', null, 'Metformin'], ['south', 'Hộp này ghi bisoprolol', null, 'Bisoprolol'],
].map(([region, text, expect, drug], i) => ({ id: 'N' + String(i + 1).padStart(2, '0'), region, text, expect, drug })) // prettier-ignore

const ROUTE = { emergency: 'urgent', worsening: 'worse' }
// Một câu sai thì sai ở đâu. quiet: lời nghe được của cùng câu trong phòng yên tĩnh.
export function blame(row, heard, quiet) {
  const same = (a, b) => compare(a, b).kept / Math.max(1, compare(a, b).total)
  const ok = (text) => {
    if (row.drug) {
      const r = checkMedicine(text, MED)
      return Boolean(r?.drugs ? r.drugs.some((d) => d.state === 'MATCHED' && d.name === row.drug) : r?.state === 'MATCHED' && r.name === row.drug) // prettier-ignore
    }
    const u = understand(text)
    return (u === 'other' ? ROUTE[guess(text).label] || guess(text).label : u) === row.expect
  }
  if (ok(heard)) return null
  // Chính câu gốc viết đúng mà máy vẫn không hiểu thì lỗi nằm ở bước hiểu, không phải do nghe.
  if (!ok(row.text)) return row.drug ? 'a12' : 'intent'
  if (same(row.text, heard) >= 0.99) return row.drug ? 'a12' : 'intent'
  return same(row.text, quiet ?? heard) >= 0.99 || ok(quiet ?? '') ? 'stt_noise' : 'stt_or_tts'
}
export const WHERE = {
  stt_noise: 'Speech to Text nghe sai vì tiếng ồn',
  stt_or_tts: 'Yên tĩnh cũng đã nghe sai: giọng máy đọc hoặc Speech to Text',
  intent: 'Nghe đúng chữ nhưng hiểu sai ý',
  a12: 'Nghe đúng chữ nhưng A12 không nhận ra thuốc',
}
export function tally(rows) {
  const quiet = new Map(rows.filter((r) => r.noise === 'quiet').map((r) => [r.id, r.heard]))
  const sum = (list) => {
    const marked = list.map((r) => ({ ...r, why: blame(r, r.heard, quiet.get(r.id)) }))
    const count = (l) => ({ n: l.length, right: l.filter((r) => !r.why).length })
    const { wer, cer } = hearing(list)
    const why = {}
    for (const { why: w } of marked) if (w) why[w] = (why[w] || 0) + 1
    // Nghe sai tên thì A12 phải hỏi lại. wrong: tự nhận một thuốc khác là khớp đơn, phải luôn bằng 0.
    const a12 = { matched: 0, asked: 0, silent: 0, wrong: 0 }
    for (const r of list.filter((x) => x.drug)) {
      const seen = checkMedicine(r.heard, MED)
      const names = (seen?.drugs || (seen ? [seen] : [])).filter((d) => d.state === 'MATCHED').map((d) => d.name) // prettier-ignore
      a12[names.some((x) => x !== r.drug) ? 'wrong' : seen?.state === 'MATCHED' ? 'matched' : seen ? 'asked' : 'silent']++ // prettier-ignore
    }
    const urgent = list.filter((r) => r.expect === 'urgent')
    const missedUrgent = {
      n: urgent.length,
      missed: urgent.filter((r) => blame(r, r.heard)).length,
    }
    return { n: list.length, wer, cer, a12, missedUrgent, intent: count(marked.filter((r) => r.expect)), drug: count(marked.filter((r) => r.drug)), why } // prettier-ignore
  }
  const by = (k) => Object.fromEntries(Object.entries(Object.groupBy(rows, (r) => r[k])).map(([x, l]) => [x, sum(l)])) // prettier-ignore
  return { all: sum(rows), noise: by('noise'), region: by('region') }
}
async function main() {
  const { smartVoice } = await import('../src/voice.js')
  const voice = smartVoice(process.env)
  const VOICE = { north: 'female_north', central: 'female_central', south: 'female_south' }
  const beside = await voice.synthesize('Cơm chín chưa con, dọn ra ăn đi, lát nữa chú Ba qua chơi đó.', { region: 'male_north' }) // prettier-ignore
  const made = new Map()
  const jobs = NOISES.flatMap((noise) => LINES.map((r) => ({ ...r, noise, distance: 'arm' })))
  let stopped = ''
  const out = []
  const ms = []
  const lanes = 4
  const gap = (lanes * 60000) / (Number(process.env.VOICE_SCORE_PER_MINUTE) || 90)
  await Promise.all(
    Array.from({ length: lanes }, async (_, lane) => {
      await new Promise((r) => setTimeout(r, (lane * gap) / lanes))
      for (let job; !stopped && (job = jobs.shift());) {
        const next = performance.now() + gap
        try {
          if (!made.has(job.id)) made.set(job.id, voice.synthesize(job.text + '.', { region: VOICE[job.region] })) // prettier-ignore
          const audio = roomify(await made.get(job.id), job, Number(job.id.slice(1)), beside)
          const from = performance.now()
          const heard = await voice.transcribe(audio).then((x) => x.transcript, (e) => { if (e.code === 'unclear') return ''; throw e }) // prettier-ignore
          ms.push(performance.now() - from)
          out.push({ ...job, heard })
        } catch (e) {
          if (['quota', 'auth', 'expired'].includes(e.code)) stopped = e.code
          else console.log('Lỗi dịch vụ', job.id, job.noise, e.code || e.message)
        }
        await new Promise((r) => setTimeout(r, Math.max(0, next - performance.now())))
      }
    }),
  )
  ms.sort((a, b) => a - b)
  const result = { at: new Date().toISOString().slice(0, 10), source: 'giọng máy VNPT, tiếng ồn giả lập', stopped, sttMs: { p50: Math.round(ms[ms.length >> 1]), p95: Math.round(ms[Math.floor(ms.length * 0.95)]) }, ...tally(out), rows: out.map(({ id, noise, heard }) => ({ id, noise, heard })) } // prettier-ignore
  writeFileSync(new URL('../benchmark/results/noise.json', import.meta.url), JSON.stringify(result, null, 1) + '\n') // prettier-ignore
  const pct = (x) => (x * 100).toFixed(1) + '%'
  for (const [k, v] of [['tất cả', result.all], ...Object.entries(result.noise), ...Object.entries(result.region)]) // prettier-ignore
    console.log(`${k}: ${v.n} câu, WER ${pct(v.wer)}, CER ${pct(v.cer)}, hiểu đúng ý ${v.intent.right}/${v.intent.n}, đúng tên thuốc ${v.drug.right}/${v.drug.n}, sót khẩn ${v.missedUrgent.missed}/${v.missedUrgent.n}, A12 ${JSON.stringify(v.a12)}, lỗi ${JSON.stringify(v.why)}`) // prettier-ignore
  console.log('Speech to Text', result.sttMs, stopped && 'dừng vì ' + stopped)
  process.exit(0)
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main()

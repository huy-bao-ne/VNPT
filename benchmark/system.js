// Chấm cả đường hiểu lời nói của một lượt gọi, trước và sau khi có bộ phân loại trên máy chủ.
//   node benchmark/system.js   →  results/system.json
// Nhãn SmartBot là kết quả VNPT thật đã lưu. Không gọi dịch vụ nào, không in câu nào.
import { performance } from 'node:perf_hooks'
import { SMARTBOT_LABELS } from '../ml/build-dataset.js'
import { measure } from '../ml/metrics.js'
import { chat } from '../src/assistant.js'
import { guess } from '../src/clinical/intent-model.js'
import { understand } from '../src/quality/grade.js'
import { firstTurn } from './compare.js'
import { holdout600 } from './holdout-600.js'
import { newSamples } from './smartbot-new.js'
import { INTENTS, holdoutSamples, inputOfText, readResult, samples, writeResult } from './lib.js'

const saved = new Map(
  ['smartbot', 'smartbot-600', 'smartbot-218'].flatMap((m) =>
    readResult(m).rows.map((r) => [r.input, r]),
  ),
)
const labelOf = (intent) =>
  intent === 'check_emergency' ? 'other' : SMARTBOT_LABELS[intent] || 'other'
const live = {
  configured: true,
  hasBotId: true,
  converse: async ({ text }) => {
    const row = saved.get(inputOfText(text))
    if (!row) throw Error('Chưa đo SmartBot cho câu này. Chạy node --env-file=.env benchmark/smartbot-600.js')
    return { intent: row.raw || null }
  },
} // prettier-ignore
const down = { ...live, converse: async () => { throw Error('VNPT không kết nối được') } } // prettier-ignore
let unmeasured = 0
const strict = { ...live, converse: (x) => live.converse(x).catch((e) => (unmeasured++, Promise.reject(e))) } // prettier-ignore

async function system(row, bot) {
  const first = understand(row.answer)
  if (first !== 'other') return first
  const call = { phase: 'ask', turns: [{ by: 'bot', text: row.question || 'Hôm nay bác thấy thế nào ạ?' }] } // prettier-ignore
  const decision = await chat(call, { name: '', med: '' }, row.answer, null, null, null, bot, null)
  return labelOf(decision?.intent)
}
const SETS = {
  'mới 218, câu chữ': newSamples(218),
  'g30, câu chữ': holdout600(),
  'thực địa, giọng máy qua VNPT': samples().filter((r) => r.set === 'field_stt' && r.answer),
  'độc lập 300, câu chữ': holdoutSamples().filter((r) => r.set === 'holdout'),
  'độc lập 300, giọng máy qua VNPT': holdoutSamples().filter((r) => r.set === 'holdout_stt'),
}
const out = { at: new Date().toISOString().slice(0, 10), sets: {} }
for (const [name, rows] of Object.entries(SETS)) {
  const ways = {
    rules: (r) => understand(r.answer),
    smartbot: (r) => saved.get(inputOfText(r.answer))?.got || 'unclear',
    model: (r) => guess(r.answer).label,
    system: (r) => system(r, strict),
    vnptDown: (r) => system(r, down),
  }
  out.sets[name] = {}
  for (const [way, run] of Object.entries(ways)) {
    const got = []
    const ms = []
    for (const r of rows) {
      const from = performance.now()
      got.push({ ...r, got: await run(r) })
      ms.push(performance.now() - from)
    }
    ms.sort((a, b) => a - b)
    const { accuracy, macroF1, byLabel, matrix, missedUrgent, falseUrgent, flips, region } = measure(got, INTENTS) // prettier-ignore
    const wrong = got.filter((r) => r.got !== r.intent).map((r) => [r.id, r.intent, r.got])
    out.sets[name][way] = { total: rows.length, accuracy, macroF1, missedUrgent, falseUrgent, flips, region, byLabel, matrix, wrong, ms: [0.5, 0.95, 0.99].map((q) => Math.round(ms[Math.floor(q * (ms.length - 1))] * 100) / 100) } // prettier-ignore
    console.log(name, '|', way, '|', (100 * accuracy).toFixed(1), (100 * macroF1).toFixed(1), '| sót khẩn', `${missedUrgent.count}/${missedUrgent.of}`, '| nhầm khẩn', `${falseUrgent.count}/${falseUrgent.of}`, '| lật nghĩa', flips, '| ms', out.sets[name][way].ms.join(' ')) // prettier-ignore
  }
}
if (unmeasured) throw Error(`${unmeasured} câu chưa có nhãn SmartBot thật, không ghi kết quả.`)
// Sau đúng một lượt nói, chạy trên kho thật: mở ca khẩn ngay, hay ca ưu tiên kèm câu hỏi lại.
const first = await firstTurn(SETS['độc lập 300, giọng máy qua VNPT'], readResult('smartbot'))
out.firstTurn = first
console.log('Lượt đầu, 218 câu giọng máy:', JSON.stringify(first))
writeResult('system', out)

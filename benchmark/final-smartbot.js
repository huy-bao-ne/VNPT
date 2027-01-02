// Gửi câu của bộ 1.000 tình huống tới VNPT SmartBot thật, chỉ đọc nhãn, không in câu nào.
//   node --env-file=.env benchmark/final-smartbot.js   →  results/smartbot-final.json
import { final1000 } from '../datasets/final-1000.js'
import { createVnptSmartBot } from '../src/vnpt/smartbot.js'
import { cleanSamples, measureAll, options } from './lib.js'
import { SUPPORTED, callSmartBot } from './smartbot.js'

// Câu về thuốc do A12 và bộ luật chấm, không cần SmartBot nên không gửi.
export const finalRows = () =>
  final1000()
    .filter((r) => r.kind !== 'medicine')
    .flatMap((r) => [...(r.lines || [r.text]), r.then].filter(Boolean).map((answer, i) => ({ set: 'final', id: `${r.id}/${i}`, question: '', answer, intent: r.accept?.[0] || 'other', region: r.region }))) // prettier-ignore
if (import.meta.main) {
  const bot = createVnptSmartBot(process.env)
  if (!bot.configured || !bot.hasBotId) {
    console.error('Chưa đủ khóa VNPT_SMARTBOT_* trong .env, chưa đo câu nào.')
    process.exit(2)
  }
  const rows = finalRows()
  const { state } = await measureAll({
    method: 'smartbot-final',
    call: callSmartBot(bot),
    supported: SUPPORTED,
    note: 'Câu chữ, chỉ gửi lời đáp',
    inputOf: (r) => [r.answer],
    rows: [...rows, ...cleanSamples(rows)],
    parallel: 4,
    ...options(),
  })
  if (state !== 'done') process.exitCode = 3
}

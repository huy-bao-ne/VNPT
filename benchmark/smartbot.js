// Đo VNPT SmartBot thật: npm run benchmark:smartbot [-- --limit=20] [-- --fresh]
// SmartBot chỉ nhận lời đáp, không có chỗ gửi câu hỏi trước đó.
import { SMARTBOT_LABELS } from '../ml/build-dataset.js'
import { botIntent } from '../src/assistant.js'
import { createVnptSmartBot } from '../src/vnpt/smartbot.js'
import { botSamples, measureAll, options } from './lib.js'

// fallback là SmartBot báo không hiểu, nên tính là không có kết quả chứ không phải nhãn other.
export const labelOf = (intent) => {
  const key = botIntent(intent)
  return !key || key === 'fallback' ? null : SMARTBOT_LABELS[key] || 'other'
}
export const SUPPORTED = [...new Set([...Object.values(SMARTBOT_LABELS), 'other'])]
export const callSmartBot =
  (bot) =>
  async ({ answer }) => {
    const { intent } = await bot.converse({ text: answer, timeoutMs: 10000 })
    return { got: labelOf(intent), raw: intent || '' }
  }
if (import.meta.main) {
  const bot = createVnptSmartBot(process.env)
  if (!bot.configured || !bot.hasBotId) {
    console.error('Chưa đủ khóa VNPT_SMARTBOT_* trong .env, chưa đo câu nào.')
    process.exit(2)
  }
  const { state } = await measureAll({
    method: 'smartbot',
    call: callSmartBot(bot),
    supported: SUPPORTED,
    note: 'Chỉ gửi lời đáp, không kèm câu hỏi',
    inputOf: (r) => [r.answer],
    rows: botSamples(),
    parallel: 2,
    ...options(),
  })
  if (state !== 'done') process.exitCode = 3
}

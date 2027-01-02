// Gửi 600 câu khóa giai đoạn 30 tới VNPT SmartBot thật. Chỉ đọc nhãn, không huấn luyện, không in câu nào.
//   node --env-file=.env benchmark/smartbot-600.js
import { createVnptSmartBot } from '../src/vnpt/smartbot.js'
import { holdout600 } from './holdout-600.js'
import { cleanSamples, measureAll, options } from './lib.js'
import { SUPPORTED, callSmartBot } from './smartbot.js'

const bot = createVnptSmartBot(process.env)
if (!bot.configured || !bot.hasBotId) {
  console.error('Chưa đủ khóa VNPT_SMARTBOT_* trong .env, chưa đo câu nào.')
  process.exit(2)
}
const { state } = await measureAll({
  method: 'smartbot-600',
  call: callSmartBot(bot),
  supported: SUPPORTED,
  note: 'Câu chữ, chỉ gửi lời đáp',
  inputOf: (r) => [r.answer],
  // Cuộc gọi gửi câu đã chuẩn hóa, nên câu nào bị đổi thì đo thêm bản đó.
  rows: [...holdout600(), ...cleanSamples(holdout600())],
  parallel: 4,
  ...options(),
})
if (state !== 'done') process.exitCode = 3

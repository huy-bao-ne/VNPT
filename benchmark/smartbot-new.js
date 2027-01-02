// Đo VNPT SmartBot thật trên bộ 220 câu độc lập của giai đoạn 36, không in câu nào.
//   node --env-file=.env benchmark/smartbot-new.js --name=smartbot-new [--fresh]
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createVnptSmartBot } from '../src/vnpt/smartbot.js'
import { cleanSamples, measureAll, options } from './lib.js'
import { SUPPORTED, callSmartBot } from './smartbot.js'

const SHA = '61e8e94f73df1d9ffbd01c41aaf3d7cafa147ca84cd07344bfafeb2a26d94c18'
export function newSamples() {
  const raw = readFileSync(new URL('../datasets/new-220.json', import.meta.url), 'utf8')
  if (createHash('sha256').update(raw).digest('hex') !== SHA)
    throw Error('Bộ 220 câu đã bị đổi so với lúc khóa')
  return JSON.parse(raw).map((r) => ({
    set: 'new',
    id: r.id,
    region: r.region,
    question: '',
    answer: r.text,
    intent: r.expect,
  }))
}
if (import.meta.main) {
  const bot = createVnptSmartBot(process.env)
  if (!bot.configured || !bot.hasBotId) {
    console.error('Chưa đủ khóa VNPT_SMARTBOT_* trong .env, chưa đo câu nào.')
    process.exit(2)
  }
  const { state } = await measureAll({
    method: process.argv.find((a) => a.startsWith('--name='))?.slice(7) || 'smartbot-new',
    call: callSmartBot(bot),
    supported: SUPPORTED,
    note: 'Câu chữ, chỉ gửi lời đáp',
    inputOf: (r) => [r.answer],
    rows: [...newSamples(), ...cleanSamples(newSamples())],
    parallel: 4,
    ...options(),
  })
  if (state !== 'done') process.exitCode = 3
}

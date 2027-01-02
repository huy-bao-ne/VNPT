// Đo VNPT SmartBot thật trên các bộ độc lập viết sau khi huấn luyện, không in câu nào.
//   node --env-file=.env benchmark/smartbot-new.js --name=smartbot-new [--fresh]   220 câu, giai đoạn 36
//   node --env-file=.env benchmark/smartbot-new.js --name=smartbot-218 --set=218   218 câu, giai đoạn 42
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createVnptSmartBot } from '../src/vnpt/smartbot.js'
import { cleanSamples, measureAll, options } from './lib.js'
import { SUPPORTED, callSmartBot } from './smartbot.js'

const SHA = {
  220: '61e8e94f73df1d9ffbd01c41aaf3d7cafa147ca84cd07344bfafeb2a26d94c18',
  218: '4e525d949a32038e5e70780a8c44b0143ceb4062da278ab33bf4b237d453fb44',
}
export function newSamples(which = 220) {
  const raw = readFileSync(new URL(`../datasets/new-${which}.json`, import.meta.url), 'utf8')
  if (createHash('sha256').update(raw).digest('hex') !== SHA[which])
    throw Error(`Bộ ${which} câu đã bị đổi so với lúc khóa`)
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
  const which = Number(process.argv.find((a) => a.startsWith('--set='))?.slice(6) || 220)
  const rows = newSamples(which)
  const { state } = await measureAll({
    method: process.argv.find((a) => a.startsWith('--name='))?.slice(7) || 'smartbot-new',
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

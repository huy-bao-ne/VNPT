// Canh VNPT SmartBot: gửi 39 câu đã có đáp án, so với mốc sau lần huấn luyện gần nhất.
// Phát hiện bot bị đổi, xuống cấp hoặc hết hạn mà không ai báo. Khoảng 20 giây, 39 lượt gọi.
//   npm run monitor:smartbot            kiểm tra, mã thoát 1 khi suy giảm
//   npm run monitor:smartbot -- --set   đặt mốc mới, chỉ dùng sau khi huấn luyện và đã đo đủ bộ
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { SMARTBOT_LABELS } from '../ml/build-dataset.js'
import { createVnptSmartBot } from '../src/vnpt/smartbot.js'
import { freshSamples } from './lib.js'

const FILE = new URL('./results/canary.json', import.meta.url)
// Câu thuộc bộ đã mở (fresh-192), không dùng bộ khóa và không có lời người bệnh thật.
export const canarySamples = () =>
  freshSamples().filter((r) => r.set === 'fresh').filter((_, i) => i % 5 === 0) // prettier-ignore
export function judge(got, base, rows) {
  const right = (labels) => rows.filter((r, i) => (SMARTBOT_LABELS[labels[i]] || 'other') === r.intent).length // prettier-ignore
  const now = right(got)
  const before = base ? right(base) : null
  const changed = base ? got.filter((x, i) => x !== base[i]).length : 0
  const missed = rows.filter((r, i) => r.intent === 'urgent' && SMARTBOT_LABELS[got[i]] !== 'urgent' && base && SMARTBOT_LABELS[base[i]] === 'urgent').length // prettier-ignore
  // Sót thêm một câu khẩn, hoặc mất từ 10% số câu đúng, là suy giảm. Nhãn đổi nhiều thì nhắc xem lại.
  const status = !base ? 'set' : missed || before - now >= rows.length * 0.1 ? 'worse' : changed >= rows.length * 0.2 ? 'changed' : 'ok' // prettier-ignore
  return { total: rows.length, right: now, before, changed, missedUrgent: missed, status }
}
if (import.meta.main) {
  const bot = createVnptSmartBot(process.env)
  if (!bot.configured || !bot.hasBotId) {
    console.error('Chưa đủ khóa VNPT_SMARTBOT_* trong .env, chưa kiểm tra.')
    process.exit(2)
  }
  const rows = canarySamples()
  const got = Array(rows.length)
  let failed = 0
  await Promise.all(
    [0, 1, 2].map(async (k) => {
      for (let i = k; i < rows.length; i += 3)
        try {
          got[i] = (await bot.converse({ text: rows[i].answer, timeoutMs: 10000 })).intent || ''
        } catch {
          failed++
        }
    }),
  )
  // Mất kết nối thì không kết luận là bot kém đi, và không ghi đè kết quả cũ.
  if (failed) {
    console.error(`${failed}/${rows.length} câu không gọi được VNPT, chưa kết luận.`)
    process.exit(3)
  }
  const old = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : null
  const fresh = process.argv.includes('--set') || !old
  const base = fresh ? got : old.base
  const out = judge(got, fresh ? null : base, rows)
  writeFileSync(FILE, JSON.stringify({ at: Date.now(), ...out, base }, null, 1) + '\n')
  console.log(`${out.status}: đúng ${out.right}/${out.total}${fresh ? ', đã đặt mốc' : `, mốc ${out.before}, đổi nhãn ${out.changed}, sót khẩn thêm ${out.missedUrgent}`}`) // prettier-ignore
  process.exit(out.status === 'worse' ? 1 : 0)
}

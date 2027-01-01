// Chạy E2E nhiều lần liên tiếp, dừng ở lần lỗi đầu tiên và in lại nhật ký của lần đó.
//   npm run test:e2e:repeat                    10 lần đủ sáu kịch bản
//   npm run test:e2e:repeat -- 5 --only=mild   5 lần một kịch bản
//   npm run test:e2e:repeat -- --save          ghi kết quả cho trang Đánh giá chất lượng AI
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const of = Number(args.find((a) => /^\d+$/.test(a))) || 10
const save = args.includes('--save')
const rest = args.filter((a) => a !== '--save' && !/^\d+$/.test(a))
const run = () =>
  new Promise((resolve) => {
    let log = ''
    const child = spawn(process.execPath, ['tests/e2e.js', ...rest])
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (log += d))
    child.once('close', (code) => resolve({ ok: code === 0 && log.includes('E2E passed'), log }))
  })
let passed = 0
while (passed < of) {
  const from = performance.now()
  const { ok, log } = await run()
  console.log(
    `Lần ${passed + 1}/${of}: ${ok ? 'đạt' : 'LỖI'}, ${Math.round((performance.now() - from) / 1000)} giây`,
  )
  if (!ok) {
    console.log(log.split('\n').slice(-140).join('\n'))
    break
  }
  passed++
}
console.log(`\n${passed}/${of} lần liên tiếp không lỗi`)
if (save && !rest.length) {
  const file = new URL('../datasets/quality-runs.json', import.meta.url)
  const data = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...data, e2e: { passed, of, at: Date.now() } }) + '\n')
}
process.exitCode = passed === of ? 0 : 1

import { createInterface } from 'node:readline/promises'
import { trial } from '../src/vnpt/phone-trial.js'
import { createVnptEcosystem } from '../src/vnpt/ecosystem.js'
const { config } = createVnptEcosystem(process.env)
console.log(
  'Cấu hình HIS:',
  config.his ? 'đủ trường, chưa kiểm chứng' : 'thiếu URL hoặc khóa',
  '· Chiến dịch:',
  config.vnCallbot ? 'đủ trường, chưa kiểm chứng' : 'chưa cấu hình',
)
const live = process.argv.includes('--dial')
try {
  const status = await trial(process.env, async ({ host, masked, scenario, caller }) => {
    console.log('Đích', masked, '· Cổng', host, '· Đầu số', caller, '· Kịch bản', scenario)
    if (!live) return false
    if (!process.stdin.isTTY) throw Error('Cần xác nhận trực tiếp tại terminal.')
    const ui = createInterface({ input: process.stdin, output: process.stdout })
    try {
      return (
        (
          await ui.question('Chỉ gọi một số đã đồng ý, có thể mất phí. Nhập GOI 1 SO để tiếp tục: ')
        ).trim() === 'GOI 1 SO'
      )
    } finally {
      ui.close()
    }
  })
  console.log(live ? status : 'Chỉ xem trước. Chưa gửi yêu cầu.')
} catch (err) {
  console.error(err.message)
  process.exitCode = 1
}

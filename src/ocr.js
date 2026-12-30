import { fork } from 'node:child_process'
import { fault } from './voice.js'

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
export function recognizePrescription(png) {
  if (
    png.length < 33 ||
    !png.subarray(0, 8).equals(signature) ||
    png.toString('ascii', 12, 16) !== 'IHDR'
  )
    throw fault(415, 'Cần ảnh PNG. Hãy chọn lại ảnh.')
  const width = png.readUInt32BE(16),
    height = png.readUInt32BE(20)
  if (width < 100 || height < 100 || width > 2200 || height > 2200 || width * height > 4000000)
    throw fault(422, 'Kích thước ảnh không phù hợp. Hãy cắt ảnh sát phần đơn.')
  return new Promise((resolve, reject) => {
    const proc = fork(new URL('./ocr-child.js', import.meta.url), [], {
      serialization: 'advanced',
      windowsHide: true,
      execArgv: ['--max-old-space-size=256'],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: {
        SystemRoot: process.env.SystemRoot || '',
        TEMP: process.env.TEMP || '',
        TMP: process.env.TMP || '',
      },
    })
    let finished = false
    const timer = setTimeout(() => finish(null, 504), 30000)
    function finish(value, status = 422) {
      if (finished) return
      finished = true
      clearTimeout(timer)
      if (proc.exitCode === null && !proc.killed) proc.kill()
      if (value?.text) resolve({ ...value, engine: 'Tesseract · vie' })
      else
        reject(
          fault(
            status,
            status === 504
              ? 'Đọc ảnh quá 30 giây. Dùng ảnh nhỏ hơn hoặc nhập tay.'
              : 'Không đọc được chữ. Chọn ảnh rõ hơn hoặc nhập văn bản thủ công.',
          ),
        )
    }
    proc.once('message', (value) => finish(value))
    proc.once('exit', () => finish(null))
    proc.once('error', () => finish(null, 503))
    proc.send(png, (err) => {
      if (err) finish(null, 503)
    })
  })
}

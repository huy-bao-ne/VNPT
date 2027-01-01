import { Worker } from 'node:worker_threads'
let busy = false
export async function demo(n) {
  if (!Number.isInteger(n) || n < 1 || n > 12)
    throw Object.assign(Error('Chọn tình huống 1–12'), { status: 400 })
  if (busy) throw Object.assign(Error('Đang chạy demo, thử lại sau.'), { status: 409 })
  const w = new Worker(new URL('./demo-run.js', import.meta.url), {
    workerData: { clinicalDemo: n },
    env: {},
  })
  busy = true
  let timer
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error('Demo quá hạn')), 20000)
      w.once('message', resolve)
      w.once('error', reject)
      w.once('exit', () => reject(Error('Demo đã dừng')))
    })
  } finally {
    clearTimeout(timer)
    busy = false
    await w.terminate()
  }
}

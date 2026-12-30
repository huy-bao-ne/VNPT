// Hàng đợi worker SQLite (1 luồng ghi + 2 luồng đọc):
// Các tác vụ khẩn (mở ca ưu tiên 0, tiếp nhận ca) luôn nhảy lên trước hàng đợi ghi thường,
// không bao giờ bị chặn bởi truy vấn tìm kiếm hoặc phân trang trên cổng điều dưỡng.
import { Worker } from 'node:worker_threads'
import { fault } from './voice.js'

async function pool(path, writer, n) {
  const idle = [],
    urgent = [],
    normal = []
  const stats = { busy: 0, waiting: 0, rejected: 0, workers: n }
  function schedule() {
    while (idle.length && (urgent.length || normal.length)) {
      const worker = idle.pop()
      const job = urgent.shift() || normal.shift()
      stats.busy++
      stats.waiting--
      worker.once('message', ({ value, error, status }) => {
        stats.busy--
        idle.push(worker)
        if (error) job.reject(fault(status, error))
        else job.resolve(value)
        schedule()
      })
      worker.postMessage({ method: job.method, args: job.args })
    }
  }
  for (let i = 0; i < n; i++) {
    const worker = new Worker(new URL('./db-worker.js', import.meta.url), {
      workerData: { path, writer },
      env: {},
    })
    await new Promise((resolve, reject) => {
      worker.once('message', resolve)
      worker.once('error', reject)
    })
    worker.on('exit', () => process.exit(1))
    idle.push(worker)
  }
  function submit(method, args, priority = false) {
    if (stats.waiting >= (priority ? 256 : 192)) {
      stats.rejected++
      return Promise.reject(fault(503, 'Hàng đợi đang đầy. Vui lòng thử lại.'))
    }
    return new Promise((resolve, reject) => {
      const queue = priority ? urgent : normal
      queue.push({ resolve, reject, method, args })
      stats.waiting++
      schedule()
    })
  }
  return { submit, stats }
}
export async function database(path) {
  const w = await pool(path, true, 1),
    r = await pool(path, false, 2)
  return { write: w.submit, read: r.submit, stats: { read: r.stats, write: w.stats } }
}

// Hàng đợi worker SQLite (1 luồng ghi + 2 luồng đọc):
// Các tác vụ khẩn (mở ca ưu tiên 0, tiếp nhận ca) luôn nhảy lên trước hàng đợi ghi thường,
// không bao giờ bị chặn bởi truy vấn tìm kiếm hoặc phân trang trên cổng bệnh viện.
import { Worker } from 'node:worker_threads'
import { fault } from './voice.js'

async function pool(path, writer, n, url) {
  const idle = [],
    urgent = [],
    normal = []
  const stats = { busy: 0, waiting: 0, rejected: 0, workers: n }
  function schedule() {
    while (idle.length && (urgent.length || normal.length)) {
      const job = urgent.shift() || normal.shift()
      if (Date.now() > job.deadline) {
        stats.rejected++
        stats.waiting--
        job.reject(fault(503, 'Hết thời gian xếp hàng.'))
        continue
      }
      const worker = idle.pop()
      stats.busy++
      stats.waiting--
      worker.once('message', ({ value, steps, error, status }) => {
        stats.busy--
        idle.push(worker)
        if (error) job.reject(fault(status, error))
        else {
          if (steps) job.onSteps?.(steps)
          job.resolve(value)
        }
        schedule()
      })
      worker.postMessage({ method: job.method, args: job.args })
    }
  }
  for (let i = 0; i < n; i++) {
    const worker = new Worker(new URL('./db-worker.js', import.meta.url), {
      workerData: { path, writer, url },
      env: {},
    })
    await new Promise((resolve, reject) => {
      worker.once('message', resolve)
      worker.once('error', reject)
    })
    worker.on('exit', () => process.exit(1))
    idle.push(worker)
  }
  // onSteps nhận vết các Agent chạy trong giao dịch, ngay trước khi kết quả được trả về.
  function submit(method, args, priority = false, onSteps = null) {
    if (stats.waiting >= (priority ? 1280 : 1024)) {
      stats.rejected++
      return Promise.reject(fault(503, 'Hàng đợi đang đầy. Vui lòng thử lại.'))
    }
    return new Promise((resolve, reject) => {
      const queue = priority ? urgent : normal
      queue.push({ resolve, reject, method, args, onSteps, deadline: Date.now() + 8000 })
      stats.waiting++
      schedule()
    })
  }
  return { submit, stats }
}
export async function database(path, url) {
  const w = await pool(path, true, 1, url),
    r = await pool(path, false, 2, url)
  return {
    write: w.submit,
    read: r.submit,
    stats: { read: r.stats, write: w.stats, backend: url ? 'postgres' : 'sqlite' },
  }
}

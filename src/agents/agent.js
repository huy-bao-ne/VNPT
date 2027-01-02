// Khuôn chung cho mọi Agent: khai báo, đo thời gian và cách chạy tiếp khi một Agent lỗi.
// Agent chỉ bọc các hàm nghiệp vụ đã có. Vết ghi lại chỉ gồm nhãn soạn sẵn và con số,
// không bao giờ gồm lời nói, tên, thuốc hay số đo của người bệnh.
const REQUIRED =
  'key code name version task when input output tools timeoutMs fallback access idle run report'.split(' ') // prettier-ignore

export function defineAgent(spec) {
  for (const field of REQUIRED)
    if (spec[field] === undefined) throw Error(`Agent ${spec.key} thiếu ${field}`)
  return spec
}
// Đồng hồ dùng chung cho luồng máy chủ và luồng cơ sở dữ liệu, tính bằng mili giây.
export const stamp = () => Number(process.hrtime.bigint()) / 1e6
const round = (ms) => Math.round(ms * 100) / 100

// Loại lỗi, ví dụ TypeError. Không ghi lời báo lỗi vì có thể lẫn lời người bệnh.
const causeOf = (e) =>
  String(e?.code || e?.name || 'Error')
    .replace(/\W/g, '')
    .slice(0, 40)

export function describeStep(agent, from, out, { failure, cause, report = agent.report } = {}) {
  const base = { key: agent.key, from, ms: round(stamp() - from) }
  if (failure)
    return { ...base, status: 'fallback', mode: 'fallback', reason: failure, ...(cause ? { cause } : {}), decision: agent.fallback, basis: [] } // prettier-ignore
  try {
    const told = report(out)
    return told && { ...base, status: 'done', mode: 'local', basis: [], ...told }
  } catch {
    return { ...base, status: 'done', mode: 'local', decision: 'Đã chạy', basis: [] }
  }
}

// Vết của các bước chạy liền mạch. Agent có recover thì lỗi được thay bằng phương án dự phòng.
// Agent không có recover (mở ca, đọc hồ sơ) phải báo lỗi ra ngoài, không được im lặng bỏ qua.
export function createTrace(listen = {}) {
  let steps = []
  let broken = false
  return {
    run(agent, input, { work = () => agent.run(input), report } = {}) {
      const from = stamp()
      listen.start?.(agent.key)
      broken = false
      let out, failure, cause
      try {
        out = work()
        if (broken) failure = 'error'
      } catch (e) {
        if (!agent.recover) throw e
        console.error(`Agent ${agent.code} lỗi, dùng phương án dự phòng:`, e.message)
        failure = 'error'
        cause = causeOf(e)
        out = agent.recover(input)
      }
      const step = describeStep(agent, from, out, { failure, cause, report })
      if (step) {
        if (steps.length < 64) steps.push(step)
        listen.end?.(step)
      }
      return out
    },
    // Nơi gọi đã tự xử lý lỗi bên trong bước đang chạy.
    failed: () => void (broken = true),
    take() {
      const out = steps
      steps = []
      return out
    },
  }
}

// Bước phải chờ: quá thời gian hoặc lỗi thì chuyển sang phương án dự phòng.
// Agent không có phương án dự phòng thì chờ tới khi xong, vì cắt ngang sẽ làm hỏng cả lượt.
export async function runAgent(agent, input, deps, listen = {}) {
  const from = stamp()
  listen.start?.(agent.key)
  let timer, out, failure, cause
  try {
    const limit = new Promise((_, reject) => {
      if (!agent.recover) return
      timer = setTimeout(
        () => reject(Object.assign(Error('Quá thời gian'), { code: 'timeout' })),
        agent.timeoutMs,
      )
    })
    out = await Promise.race([(async () => agent.run(input, deps))(), limit])
    if (agent.accept) out = agent.accept(out)
  } catch (e) {
    if (!agent.recover) throw e
    failure = e.code === 'timeout' ? 'timeout' : 'error'
    cause = causeOf(e)
    out = await agent.recover(input)
  } finally {
    clearTimeout(timer)
  }
  const step = describeStep(agent, from, out, {
    failure,
    cause,
    report: (value) => agent.report(value, deps),
  })
  if (step) listen.end?.(step)
  return out
}

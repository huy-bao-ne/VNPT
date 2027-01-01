// Hàng chờ ghi: chỉ bỏ một dòng khi cơ sở dữ liệu đã xác nhận đúng phiên bản đó.
// Ghi lỗi thì giữ lại và thử với khoảng chờ tăng dần. Hết số lần thì ngừng tự thử,
// đợi có dữ liệu mới hoặc người quản trị bấm thử lại. Dữ liệu chờ chỉ nằm trong bộ nhớ.
export function createOutbox(
  save,
  {
    now = Date.now,
    limit = 5000,
    batch = 200,
    tries = 8,
    base = 2000,
    longest = 60000,
    changed = () => {},
  } = {},
) {
  const waiting = new Map()
  let failures = 0
  let since = null
  let nextAt = 0
  let lost = 0
  let running = null

  function put(row) {
    row.rev = (row.rev || 0) + 1
    waiting.set(row.id, row)
    if (waiting.size > limit) {
      waiting.delete(waiting.keys().next().value)
      lost++
    }
    // Đã ngừng tự thử thì dữ liệu mới cho thêm một lần thử sau khoảng chờ dài nhất.
    if (failures >= tries && nextAt === Infinity) nextAt = now() + longest
  }
  async function send() {
    const rows = [...waiting.values()]
    for (let i = 0; i < rows.length; i += batch) {
      // Bản chụp, vì lượt nói có thể còn thêm bước trong lúc chờ ghi.
      const sent = structuredClone(rows.slice(i, i + batch))
      await save(sent)
      for (const { id, rev } of sent) if (waiting.get(id)?.rev === rev) waiting.delete(id)
    }
  }
  // Trả về true khi không còn gì phải ghi lại. Không ném lỗi.
  function flush({ force = false } = {}) {
    if (running) return running
    if (!waiting.size) return Promise.resolve(true)
    if (!force && now() < nextAt) return Promise.resolve(false)
    running = send()
      .then(() => {
        failures = nextAt = 0
        const again = since !== null
        since = null
        if (again) changed(state())
        return true
      })
      .catch((e) => {
        failures++
        since ??= now()
        nextAt =
          failures >= tries ? Infinity : now() + Math.min(longest, base * 2 ** (failures - 1))
        changed(state())
        console.error(`Chưa lưu được vết Agent, còn ${waiting.size} lượt chờ:`, e.message)
        return false
      })
      .finally(() => (running = null))
    return running
  }
  const state = () => ({
    ok: !failures && !lost,
    waiting: waiting.size,
    failures,
    since,
    retryAt: failures && nextAt !== Infinity ? nextAt : null,
    lost,
  })
  return {
    put,
    flush,
    rows: () => [...waiting.values()],
    state,
  }
}

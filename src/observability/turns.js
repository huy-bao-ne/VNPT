// Thời gian từng công đoạn của mỗi lượt trong cuộc gọi.
// Chỉ lưu mã cuộc gọi, số lượt và mili giây, không lưu lời nói hay tên người bệnh.
import { percentiles } from './metrics.js'

export const TARGETS = { stt: 800, rag: 150, ai: 1000, tts: 800, total: 3000 }
export const FIELDS = ['pause', 'stt', 'ai', 'rag', 'db', 'tts', 'total']
const STAGES = {
  pause: 'Chờ chắc chắn người bệnh đã nói xong',
  stt: 'Nhận diện giọng nói',
  ai: 'AI xử lý hội thoại',
  rag: 'Tra cứu RAG',
  db: 'Lưu và phân loại nguy cơ',
  tts: 'Tạo giọng đọc',
  play: 'Truyền và bắt đầu phát',
}

// Máy chủ và trình duyệt đo hai nửa của cùng một lượt, nên gom theo mã cuộc gọi và số lượt.
export function turnClock(save) {
  const open = new Map()
  const known = new Set()
  function note(callId, turn, values) {
    if (!Number.isSafeInteger(callId) || !Number.isSafeInteger(turn) || turn < 1) return
    const key = callId + ':' + turn
    const row = open.get(key) || { callId, turn, at: Date.now() }
    for (const [name, value] of Object.entries(values))
      row[name] ??= typeof value === 'number' ? Math.round(value * 10) / 10 : value
    open.set(key, row)
    known.add(key)
    if (known.size > 2000) known.delete(known.values().next().value)
  }
  // Trình duyệt chỉ được bổ sung cho lượt mà máy chủ vừa xử lý.
  function heard({ callId, turn, pauseMs, totalMs }) {
    const sane = (ms) => Number.isFinite(ms) && ms >= 0 && ms <= 60000
    if (known.has(callId + ':' + turn) && sane(pauseMs) && sane(totalMs) && totalMs >= pauseMs)
      note(callId, turn, { pause: pauseMs, total: totalMs })
  }
  async function flush() {
    const rows = [...open.values()]
    open.clear()
    if (rows.length) await save(rows)
  }
  return { note, heard, flush }
}

export function summarizeTurns(rows) {
  const turns = rows.map((row) => {
    const parts = Object.keys(STAGES)
      .filter((k) => k !== 'play' && row[k] != null)
      .map((k) => [k, row[k]])
    if (row.total != null)
      parts.push([
        'play',
        Math.round(Math.max(0, row.total - parts.reduce((sum, [, ms]) => sum + ms, 0))),
      ])
    const slowest = parts.reduce((a, b) => (b[1] > a[1] ? b : a), ['', -1])[0]
    return { ...row, play: parts.find(([k]) => k === 'play')?.[1] ?? null, slowest }
  })
  const measure = (key, name) => {
    const { count, p50, p95 } = percentiles(turns.map((t) => t[key]).filter((ms) => ms != null))
    const target = TARGETS[key] ?? null
    return { key, name, target, count, p50, p95, ok: !target || !count ? null : p95 < target }
  }
  const spoken = turns.filter((t) => t.total != null)
  const late = spoken.filter((t) => t.total >= TARGETS.total)
  const blame = {}
  for (const t of late) blame[t.slowest] = (blame[t.slowest] || 0) + 1
  return {
    stages: Object.entries(STAGES).map(([key, name]) => measure(key, name)),
    total: measure('total', 'Từ lúc nói xong tới lúc nghe trả lời'),
    late: {
      count: late.length,
      of: spoken.length,
      causes: Object.entries(blame)
        .sort((a, b) => b[1] - a[1])
        .map(([key, count]) => ({ key, name: STAGES[key], count })),
    },
    slowest: [...spoken]
      .sort((a, b) => b.total - a.total)
      .slice(0, 8)
      .map((t) => ({ ...t, slowestName: STAGES[t.slowest] })),
  }
}

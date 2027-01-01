import { classifyRisk } from './clinical/risk.js'
import { readRiskInputs } from './clinical/risk-data.js'
import { startOfDay } from './clinical/report.js'

const day = 86400000,
  offset = 7 * 3600000
export function periods(now, unit) {
  const today = startOfDay(now),
    local = new Date(today + offset)
  const monday = today - ((local.getUTCDay() + 6) % 7) * day
  return Array.from({ length: unit === 'month' ? 6 : unit === 'week' ? 8 : 7 }, (_, i) => {
    if (unit === 'month')
      return Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 5 + i, 1) - offset
    return unit === 'week' ? monday - (7 - i) * 7 * day : today - (6 - i) * day
  })
}

// Kết quả và nguồn gọi là hai chiều khác nhau. Chỉ tính một lần cho mỗi lượt gọi lại.
export function hospital(all, board, now, unit) {
  const starts = periods(now, unit)
  const inputs = readRiskInputs(all, null, now, Math.ceil((now - starts[0]) / day) + 1)
  const owners = new Map()
  for (const c of all(`SELECT c.person, COALESCE((SELECT note FROM events WHERE caseId=c.id AND action IN ('assign','refer') ORDER BY id DESC LIMIT 1),(SELECT actor FROM audit_log WHERE target='CA-' || c.id AND action='take_case' ORDER BY id DESC LIMIT 1)) AS owner
 FROM cases c WHERE c.status='taken' ORDER BY c.taken,c.id`)) {
    if (c.owner) owners.set(c.person, c.owner)
  }
  const counts = new Map()
  for (const c of all(
    `SELECT person,phase,CASE WHEN parent IS NOT NULL OR turns LIKE '%"missedId":%' OR turns LIKE '%"callback":%' THEN 1 ELSE 0 END AS recalled, count(*) AS n
 FROM calls WHERE created>=? AND created<=? GROUP BY person,phase,recalled`,
    starts[0],
    now,
  )) {
    const a = counts.get(c.person) ?? [0, 0, 0, 0, 0]
    const k =
      c.phase === 'pending'
        ? 4
        : ['done', 'case', 'confirmed'].includes(c.phase)
          ? 0
          : ['missed', 'failed', 'dropped', 'ended'].includes(c.phase)
            ? 1
            : 2
    a[k] += Number(c.n)
    if (Number(c.recalled)) a[3] += Number(c.n)
    counts.set(c.person, a)
  }
  const order = new Map(board.queue.map((r, i) => [r.personId, i]))
  const rows = Array.from(board.people.values(), (r) => {
    const id = r.personId,
      input = inputs.get(id)
    return {
      id,
      name: r.name,
      condition: r.condition || 'Chưa ghi nhận',
      owner: owners.get(id) || 'Chưa phân công',
      level: r.level,
      reason: r.factors[0]?.text || '',
      caseId: r.openCase,
      order: order.get(id) ?? null,
      calls: counts.get(id) ?? [0, 0, 0, 0, 0],
      history: starts.map((_, i) =>
        i === starts.length - 1 ||
        (!input.calls.length && !input.cases.length && !input.readings.length)
          ? r.level
          : classifyRisk({ ...input, now: starts[i + 1] - 1 }).level,
      ),
    }
  })
  return { starts, unit, rows }
}

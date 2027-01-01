export const doctors = (all) =>
  all(
    "SELECT value FROM clinical_config WHERE key IN ('primaryDoctor','backupDoctor') ORDER BY key DESC",
  )
    .map((x) => x.value)
    .filter(Boolean)
export function recordWork({ all, expect, event, id, now, work }) {
  if (!work) return
  const { kind, value } = work
  expect(['assign', 'refer', 'review_due', 'result'].includes(kind), 'Thao tác không hợp lệ.')
  if (kind === 'review_due') {
    expect(
      Number.isSafeInteger(value) && value > now && value < now + 366 * 86400000,
      'Chọn thời điểm trong 365 ngày tới.',
    )
    event(id, now, kind, new Date(value).toISOString())
  } else if (kind !== 'result') {
    expect(doctors(all).includes(value), 'Người nhận không thuộc ca trực.')
    event(id, now, kind, value)
  }
}
export function journal(all, id) {
  return [
    ...all(
      "SELECT e.at,e.caseId,e.note,'Ghi chú' AS kind FROM events e JOIN cases c ON c.id=e.caseId WHERE c.person=? AND e.action IN ('support','manual','confirm') ORDER BY e.id DESC LIMIT 100",
      id,
    ),
    ...all(
      "SELECT l.at,l.text AS note,'Dùng thuốc' AS kind FROM memory_log l JOIN patient_memory m ON m.id=l.memory WHERE l.person=? AND m.topic='adherence' ORDER BY l.id DESC LIMIT 100",
      id,
    ),
  ]
}

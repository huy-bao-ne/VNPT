const day = 86400000,
  zone = 25200000
const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) + '% (' + a + '/' + b + ')' : '—')
const labels = {
  unknown: 'Chưa đủ dữ liệu',
  stable: 'Ổn định',
  act: 'Cần can thiệp',
  watch: 'Theo dõi',
  urgent: 'Khẩn cấp',
}
export function analytics(all, risk, start, end, now) {
  const from = Number(start),
    until = Number(end)
  if (
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(until) ||
    from < 0 ||
    until <= from ||
    until - from > 366 * day
  )
    throw Object.assign(Error('Khoảng ngày không hợp lệ (tối đa 366 ngày).'), { status: 400 })
  const range = [from, until]
  const calls = all(
    `SELECT c.person,c.created,c.phase,CASE WHEN parent IS NOT NULL OR turns LIKE '%"missedId":%' OR turns LIKE '%"callback":%' THEN 1 ELSE 0 END AS again,w.started,w.seen,w.status FROM calls c LEFT JOIN call_watch w ON w.callId=c.id WHERE c.created>=? AND c.created<?`,
    ...range,
  )
  const cases = all(
    `SELECT c.person,c.status,c.created,c.taken,c.closed,(SELECT actor FROM audit_log WHERE target='CA-' || c.id AND action='take_case' ORDER BY id DESC LIMIT 1) AS taker,(SELECT note FROM events WHERE caseId=c.id AND action IN ('assign','refer') ORDER BY id DESC LIMIT 1) AS assigned FROM cases c WHERE c.created>=? AND c.created<?`,
    ...range,
  )
  const cohort = new Set([...calls, ...cases].map((x) => x.person))
  const people = [...risk.people.values()].filter((p) => cohort.has(p.personId))
  const changed = all(
    'SELECT DISTINCT person FROM risk_log WHERE at>=? AND at<? AND before_level IS NOT NULL AND before_level<>after_level',
    ...range,
  ).filter((r) => cohort.has(r.person)).length
  const meds = all(
    "SELECT l.person,l.status FROM memory_log l JOIN patient_memory m ON m.id=l.memory WHERE m.topic='adherence' AND l.at>=? AND l.at<? AND l.status IN ('resolved','open')",
    ...range,
  ).filter((r) => cohort.has(r.person))
  const group = (rows, key) => Array.from(Map.groupBy(rows, key), ([name, a]) => [name, a.length])
  const staff = new Map()
  function bucket(name) {
    if (!staff.has(name)) staff.set(name, { received: 0, closed: 0, waiting: 0, sum: 0 })
    return staff.get(name)
  }
  for (const c of cases) {
    const a = bucket(c.taker || 'Chưa phân công')
    if (c.taken) {
      a.received++
      a.sum += c.taken - c.created
    }
    const b = bucket(c.assigned || c.taker || 'Chưa phân công')
    if (c.closed) b.closed++
    else b.waiting++
  }
  const done = calls.filter((c) => ['done', 'case', 'confirmed'].includes(c.phase)).length
  const durations = calls.filter((c) => c.status === 'ended' && c.seen > c.started)
  const mean = durations.length
    ? Math.round(durations.reduce((a, c) => a + c.seen - c.started, 0) / durations.length / 1000) +
      ' giây (' +
      durations.length +
      ' mẫu)'
    : 'Chưa có mẫu'
  const n = calls.length
  return [
    [
      'Nhóm có cuộc gọi hoặc ca mới',
      [
        ['Người bệnh', people.length],
        ['Đổi mức trong kỳ', pct(changed, people.length)],
        [
          'Cần theo dõi hoặc can thiệp hiện tại',
          pct(people.filter((x) => x.rank >= 1).length, people.length),
        ],
        [
          'Tuân thủ theo ghi nhận dùng thuốc',
          pct(meds.filter((x) => x.status === 'resolved').length, meds.length),
        ],
      ],
    ],
    [
      'Bệnh nền hiện tại',
      group(people, (x) => x.condition || 'Chưa rõ').sort((a, b) => b[1] - a[1]),
    ],
    ['Nguy cơ hiện tại', group(people, (x) => labels[x.level])],
    [
      'Liên lạc',
      [
        ['Tổng cuộc gọi', n],
        [
          'Nghe máy ước tính (trừ nhỡ và đang xác minh)',
          pct(calls.filter((c) => !['missed', 'verify'].includes(c.phase)).length, n),
        ],
        ['Hoàn thành', pct(done, n)],
        ['Gọi lại', pct(calls.filter((c) => Number(c.again)).length, n)],
        ['Thời gian giám sát TB đến tín hiệu cuối', mean],
      ],
    ],
    [
      'Giờ bắt đầu · Việt Nam',
      group(calls, (c) => new Date(c.created + zone).toISOString().slice(11, 13) + 'h').sort(),
    ],
    [
      'Theo ngày',
      group(calls, (c) => new Date(c.created + zone).toISOString().slice(0, 10)).sort(),
    ],
    [
      'Ca mở trong kỳ · theo nhân viên',
      [
        ['Nhân viên', 'Nhận', 'Đã đóng', 'Tồn', 'Phản hồi TB (phút)'],
        ...Array.from(staff, ([k, s]) => [
          k,
          s.received,
          s.closed,
          s.waiting,
          s.received ? (s.sum / s.received / 60000).toFixed(1) : '—',
        ]),
      ],
    ],
  ]
}

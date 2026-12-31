import { RISK_WINDOW_DAYS } from './risk.js'

// Gom dữ liệu để phân loại trong vài truy vấn, tránh hỏi riêng từng hồ sơ.
// Bỏ trống ids để lấy tất cả. Trang bác sĩ và bộ xử lý tự động dùng chung hàm này.
// `back` là số ngày cần tính lại mức trong quá khứ.
export function readRiskInputs(all, ids = null, now = Date.now(), back = 7) {
  if (ids && !ids.length) return new Map()
  const since = now - (RISK_WINDOW_DAYS + back) * 86400000
  const mine = (column) => (ids ? ` AND ${column} IN (${ids.map(Number).join(',')})` : '')
  const limits = new Map(
    all('SELECT * FROM clinical_protocols').map((p) => [
      p.code,
      {
        cusumH: p.cusumH,
        safeSys: [p.safeSysMin, p.safeSysMax],
        alertSys: [p.alertSysMin, p.alertSysMax],
        urgentSys: [p.urgentSysMin, p.urgentSysMax],
      },
    ]),
  )
  const inputs = new Map(
    all('SELECT id,name,condition,protocol,followTier FROM people WHERE 1=1' + mine('id')).map(
      (person) => [
        person.id,
        {
          person,
          calls: [],
          cases: [],
          readings: [],
          limits: limits.get(person.protocol || 'THA-v2.1'),
          now,
        },
      ],
    ),
  )
  const share = (key, rows) => {
    for (const row of rows) inputs.get(row.person)?.[key].push(row)
  }
  share(
    'calls',
    all(
      `SELECT recent.id,recent.person,recent.created,recent.phase,recent.parent,recent.turns,
        l.caseId FROM (
        SELECT id,person,created,phase,parent,turns,
          row_number() OVER (PARTITION BY person ORDER BY id DESC) AS nth
        FROM calls WHERE created>?${mine('person')}) recent
       LEFT JOIN case_calls l ON l.callId=recent.id WHERE nth<=${back > 7 ? 200 : 40}`,
      since,
    ).map((c) => ({ ...c, turns: JSON.parse(c.turns) })),
  )
  share(
    'cases',
    all(
      `SELECT id,person,callId,issue,priority,quote,status,created,closed FROM cases
       WHERE (status!='closed' OR created>? OR closed>?)${mine('person')} ORDER BY id`,
      since,
      since,
    ),
  )
  share(
    'readings',
    all(
      `SELECT r.id,r.person,r.at,r.sys,r.dia FROM readings r
       LEFT JOIN baseline_resets b ON b.person=r.person
       WHERE r.id>COALESCE(b.after_id,0)${mine('r.person')} ORDER BY r.person,r.at,r.id`,
    ),
  )
  return inputs
}

import { normalize } from '../dialogue.js'
import { problemsOf } from './risk.js'

const minute = 60000
const URGENT_MS = 90000
export const caseCode = (id) => 'CA-' + String(id).padStart(4, '0')

// Yêu cầu hành chính trùng tên là cùng một việc. Tên chung như “Cần kiểm tra lời kể” thì không.
const SAME_BY_NAME = [
  'de nghi goi lai',
  'ho tro tai kham',
  'nhac lich hen',
  'can tu van chuyen mon',
  'yeu cau ho tro khan',
  'can xac minh thuoc',
]

// Nơi duy nhất ghi ca vào kho, dùng chung cho cuộc gọi, thiết bị đo và bộ xử lý nguy cơ.
// Mỗi vấn đề của một người chỉ có một ca đang mở. Dấu hiệu khẩn khác vẫn là ca mới.
export function caseWriter(db) {
  const run = (sql, ...args) => db.prepare(sql).run(...args).lastInsertRowid
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)

  const event = (id, at, action, note) =>
    run('INSERT INTO events(caseId,at,action,note) VALUES(?,?,?,?)', id, at, action, note)
  // refId là mã số của ca hoặc cuộc gọi, để trống khi việc không gắn với ca nào.
  const enqueue = (at, topic, refId, payload) =>
    run(
      "INSERT INTO outbox(at,topic,refId,payload,status) VALUES(?,?,?,?, 'pending')",
      at,
      topic,
      refId,
      JSON.stringify(payload),
    )

  function alertUrgent(id, now, { person, callId, issue, relative }) {
    const p = one('SELECT relative,relativeName FROM people WHERE id=?', person)
    event(id, now, 'alert', 'Báo người trực (mô phỏng)')
    if (relative && p?.relative) event(id, now, 'relative', 'Báo người thân đã đăng ký (mô phỏng)')
    enqueue(now, 'case.urgent', id, {
      callId,
      issue,
      consentRelative: Boolean(relative && p?.relative),
      relativeName: p?.relativeName || '',
    })
  }

  function open({ person, callId = null, now, issue, quote, priority, detail = '', source }) {
    const id = run(
      `INSERT INTO cases(person,callId,created,deadline,issue,quote,priority,detail) VALUES(?,?,?,?,?,?,?,?)`,
      person,
      callId,
      now,
      now + [URGENT_MS, 120 * minute, 24 * 60 * minute][priority],
      issue,
      quote,
      priority,
      detail,
    )
    event(
      id,
      now,
      'open',
      source || (callId ? 'Mở ca từ cuộc gọi #' + callId : 'Mở ca từ nhật ký theo dõi'),
    )
    if (priority === 0) alertUrgent(id, now, { person, callId, issue, relative: true })
    else enqueue(now, 'case.opened', id, { callId, issue, priority })
    return id
  }

  // Ca đang mở cho cùng vấn đề, hoặc undefined.
  function findOpen({ person, callId, issue }) {
    const rows = all(
      "SELECT * FROM cases WHERE person=? AND status!='closed' ORDER BY priority,id DESC",
      person,
    )
    const direct = callId && rows.find((c) => c.callId === callId)
    if (direct) return direct
    const keys = problemsOf(issue)
    const name = normalize(issue)
    return rows.find(
      (c) =>
        problemsOf(c.issue).some((k) => keys.includes(k)) ||
        (SAME_BY_NAME.includes(name) && normalize(c.issue) === name),
    )
  }

  // Chuyển ca lên mức khẩn, hoặc báo lại khi người bệnh tiếp tục kêu cứu.
  // Đồng hồ chờ tiếp nhận tính lại từ đầu qua sự kiện “raise”.
  function raise(c, now, note, { callId = c.callId, issue = c.issue } = {}) {
    run(
      "UPDATE cases SET priority=0,issue=?,status='new',taken=NULL,deadline=? WHERE id=?",
      issue,
      now + URGENT_MS,
      c.id,
    )
    event(c.id, now, 'raise', note)
    alertUrgent(c.id, now, { person: c.person, callId, issue, relative: c.priority !== 0 })
  }

  // Mở ca mới, hoặc ghi thêm vào ca đang mở của đúng vấn đề đó.
  // urgentAgain: người bệnh tự báo khẩn lần nữa thì phải có người tiếp nhận lại.
  function report(data) {
    const { person, callId = null, now, issue, quote, priority, detail = '', urgentAgain } = data
    const c = findOpen(data)
    if (!c) return { id: open(data), created: true }
    if (callId && c.callId !== callId) {
      if (c.callId)
        run('INSERT OR IGNORE INTO case_calls(callId,caseId) VALUES(?,?)', c.callId, c.id)
      run('UPDATE cases SET callId=? WHERE id=?', callId, c.id)
    }
    run(
      'UPDATE cases SET quote=?,detail=? WHERE id=?',
      quote,
      [...new Set([detail, c.detail].filter(Boolean))].join(' · ').slice(0, 1500),
      c.id,
    )
    const from = callId ? 'cuộc gọi #' + callId : 'số đo mới'
    const note = `Báo lại từ ${from}, không mở ca trùng: ${issue} · “${quote}”`
    if (priority === 0 && c.priority !== 0) raise(c, now, note, { callId, issue })
    else if (priority === 0 && c.status === 'taken' && urgentAgain)
      raise(c, now, note, { callId, issue: c.issue })
    else event(c.id, now, 'repeat', note)
    return { id: c.id, created: false }
  }

  return { event, enqueue, open, raise, report, findOpen }
}

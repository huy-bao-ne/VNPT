import { active } from './phases.js'
import { caseCode, caseWriter } from './cases.js'
import { classifyRisk, problemsOf, RISK_VERSION } from './risk.js'
import { readRiskInputs } from './risk-data.js'

const DAY = 86400000
const VN = 7 * 3600000
// Cuộc gọi đang nói thì chờ kết thúc. Quá mốc này coi như cuộc gọi đã bỏ dở.
const TALKING = 30 * 60000
const RECHECK = 10 * 60000
const FINISHED = ['done', 'confirmed', 'case', 'pending']

// 9 giờ sáng hôm sau, giờ Việt Nam.
export const nextMorning = (now) => (Math.floor((now + VN) / DAY) + 1) * DAY - VN + 9 * 3600000

// Biến mức nguy cơ thành hành động. Chạy lại nhiều lần vẫn cho cùng kết quả, vì chỉ mở ca
// khi vấn đề chưa có ca nào. Không có nhánh nào tự đóng ca.
export function riskActions(db) {
  const run = (sql, ...args) => db.prepare(sql).run(...args).lastInsertRowid
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const cases = caseWriter(db)

  const openTask = (person, kind) =>
    one(
      "SELECT * FROM risk_tasks WHERE person=? AND kind=? AND status IN ('open','proposed','accepted')",
      person,
      kind,
    )
  const endTask = (task, status, now, actor = 'Hệ thống') =>
    run('UPDATE risk_tasks SET status=?,decided=?,actor=? WHERE id=?', status, now, actor, task.id)
  function addTask(person, kind, status, reason, now, due = null) {
    if (openTask(person, kind)) return false
    run(
      'INSERT INTO risk_tasks(person,kind,status,due,reason,created) VALUES(?,?,?,?,?,?)',
      person,
      kind,
      status,
      due,
      reason,
      now,
    )
    return true
  }

  // Những lý do cần người xử lý mà chưa có ca nào nhận.
  function uncovered(r, input) {
    const known = input.cases
    const linked = new Map()
    if (known.length)
      for (const row of all(
        `SELECT caseId,problem FROM case_problems WHERE caseId IN (${known.map((c) => Number(c.id)).join(',')})`,
      ))
        linked.set(row.caseId, [...(linked.get(row.caseId) || []), row.problem])
    const need = r.rank === 3 ? 3 : 2
    return r.factors
      .filter((f) => f.level >= need)
      .filter(
        (f) =>
          !known.some((c) => {
            if (need === 3 && c.priority !== 0) return false
            const about =
              c.id === f.caseId ||
              linked.get(c.id)?.includes(f.key) ||
              problemsOf(c.issue).includes(f.key)
            // Ca đã đóng chỉ tính là xong với dấu hiệu có từ trước lúc đóng.
            return about && (c.status !== 'closed' || c.closed >= f.at)
          }),
      )
  }

  function ensureCase(r, input, now) {
    const gaps = uncovered(r, input)
    const person = input.person.id
    const open = input.cases
      .filter((c) => c.status !== 'closed')
      .sort((a, b) => a.priority - b.priority || b.id - a.id)
    if (!gaps.length) {
      const held = r.factors.find((f) => f.level === r.rank && open.some((c) => c.id === f.caseId))
      const id = held?.caseId ?? open[0]?.id ?? null
      const own = open.find((c) => c.id === id)
      const raised =
        own &&
        one("SELECT 1 AS x FROM events WHERE caseId=? AND action='raise' AND at=?", own.id, now)
      return { id, kind: own?.created === now ? 'opened' : raised ? 'raised' : 'kept' }
    }
    const urgent = r.rank === 3
    const main = gaps[0]
    const detail =
      'Tự động tạo từ phân loại nguy cơ · Lý do: ' + r.factors.map((f) => f.text).join('; ')
    const issue = [...new Set(gaps.map((f) => f.issue || f.text.split(':')[0]))]
      .slice(0, 2)
      .join(', ')
    const same = open.find((c) => c.id === main.caseId)
    let id, kind
    if (urgent && same) {
      id = same.id
      kind = 'raised'
      cases.raise(same, now, 'Phân loại nguy cơ chuyển ca lên mức khẩn: ' + main.text)
    } else {
      const call = input.calls.find((c) => c.id === main.callId)
      const taken = call && (call.caseId || one('SELECT 1 AS x FROM cases WHERE callId=?', call.id))
      const out = cases.report({
        person,
        callId: call && !taken ? call.id : null,
        now,
        issue,
        quote: main.quote || main.text,
        priority: urgent ? 0 : 1,
        detail,
        source: 'Hệ thống mở ca từ phân loại nguy cơ: ' + r.label,
      })
      id = out.id
      kind = out.created ? 'opened' : 'kept'
    }
    for (const f of gaps)
      run('INSERT OR IGNORE INTO case_problems(caseId,problem) VALUES(?,?)', id, f.key)
    return { id, kind }
  }

  // Khép các việc không còn cần, chạy cả khi mức không đổi.
  function tidyTasks(r, input, now) {
    const person = input.person.id
    const collect = openTask(person, 'collect')
    if (collect && r.rank !== null) endTask(collect, 'done', now)
    const checkin = openTask(person, 'checkin')
    if (!checkin) return
    const talked = input.calls.some(
      (c) => c.created > checkin.created && FINISHED.includes(c.phase),
    )
    if (talked) endTask(checkin, 'done', now)
    else if (checkin.status === 'proposed' && r.level !== 'watch')
      endTask(checkin, 'withdrawn', now)
  }
  // Vẫn ở mức theo dõi nhưng có dấu hiệu mới sau lần đề xuất trước.
  function newConcern(r, person) {
    if (r.level !== 'watch' || openTask(person, 'checkin')) return false
    const last = one(
      "SELECT max(created) AS at FROM risk_tasks WHERE person=? AND kind='checkin'",
      person,
    )
    return r.factors.some((f) => f.at > (last?.at || 0))
  }

  // Trả về mô tả hành động và mã ca nếu có.
  function act(r, input, prev, now) {
    const person = input.person.id
    const reason = r.factors[0].text
    const left = input.cases.filter((c) => c.status !== 'closed')
    const keep = left.length
      ? `. Giữ ${left.map((c) => caseCode(c.id)).join(', ')} mở cho bác sĩ hoàn tất`
      : ''

    if (r.rank === null) {
      addTask(person, 'collect', 'open', reason, now)
      return { action: 'collect', note: 'Đưa vào danh sách cần thu thập thêm thông tin' + keep }
    }
    if (r.level === 'stable') return { action: 'keep', note: 'Giữ nguyên lịch gọi định kỳ' + keep }
    if (r.level === 'watch') {
      const again = openTask(person, 'checkin')
      if (!again) addTask(person, 'checkin', 'proposed', reason, now, nextMorning(now))
      return {
        action: 'propose',
        note:
          (again ? 'Giữ đề xuất gọi hỏi thăm đã có' : 'Đề xuất lịch gọi hỏi thăm bổ sung') + keep,
      }
    }
    const { id, kind } = ensureCase(r, input, now)
    const at = id ? caseCode(id) : ''
    const rising = prev && (prev.rank === null || prev.rank < r.rank)
    if (r.level === 'act' && id && (kind === 'opened' || rising))
      cases.enqueue(now, 'risk.act', id, { person, reason })
    return {
      action: { opened: 'open_case', raised: 'raise_case', kept: 'keep_case' }[kind],
      caseId: id,
      note:
        r.level === 'urgent'
          ? {
              opened: `Mở ca khẩn ${at}, báo người trực`,
              raised: `Chuyển ${at} lên mức khẩn, báo người trực`,
              kept: `Đã có ca khẩn ${at}, không mở ca trùng`,
            }[kind]
          : kind === 'opened'
            ? `Mở ca ${at}, báo bác sĩ`
            : `Đã có ca ${at}, không mở ca trùng${rising ? ', báo bác sĩ' : ''}`,
    }
  }

  // Đánh giá lại một nhóm người và thực hiện hành động khi mức đổi hoặc có vấn đề chưa ai nhận.
  function assess(ids, now, source) {
    if (!ids.length) return 0
    const states = new Map(
      all(`SELECT * FROM risk_state WHERE person IN (${ids.map(Number).join(',')})`).map((s) => [
        s.person,
        s,
      ]),
    )
    let changed = 0
    for (const [person, input] of readRiskInputs(all, ids, now)) {
      const r = classifyRisk(input)
      const prev = states.get(person)
      const talking = input.calls.some(
        (c) => active.includes(c.phase) && c.phase !== 'verify' && c.created > now - TALKING,
      )
      if (talking && r.rank !== 3) {
        // Dời lượt kiểm tra để không chắn chỗ của người khác, cuộc gọi kết thúc sẽ tính lại ngay.
        if (prev) run('UPDATE risk_state SET checked=? WHERE person=?', now, person)
        continue
      }
      tidyTasks(r, input, now)
      const same = prev && prev.level === r.level
      if (same && !(r.rank >= 2 && uncovered(r, input).length) && !newConcern(r, person)) {
        run('UPDATE risk_state SET checked=? WHERE person=?', now, person)
        continue
      }
      const done = act(r, input, prev, now)
      run(
        `INSERT INTO risk_state(person,level,rank,since,checked) VALUES(?,?,?,?,?)
         ON CONFLICT(person) DO UPDATE SET level=excluded.level,rank=excluded.rank,
         since=CASE WHEN risk_state.level=excluded.level THEN risk_state.since ELSE excluded.since END,
         checked=excluded.checked`,
        person,
        r.level,
        r.rank,
        now,
        now,
      )
      run(
        `INSERT INTO risk_log(person,at,before_level,after_level,action,caseId,note,reason,source,version)
         VALUES(?,?,?,?,?,?,?,?,?,?)`,
        person,
        now,
        prev?.level || null,
        r.level,
        done.action,
        done.caseId || null,
        done.note,
        r.factors[0].text,
        source,
        RISK_VERSION,
      )
      changed++
    }
    return changed
  }

  // Người chưa có mức, rồi người lâu chưa xem lại vì mức còn đổi theo thời gian.
  function due(now, limit = 50) {
    const fresh = all(
      `SELECT p.id FROM people p LEFT JOIN risk_state s ON s.person=p.id
       WHERE s.person IS NULL AND p.mode!='erased' ORDER BY p.id LIMIT ${limit}`,
    ).map((r) => r.id)
    if (fresh.length) return fresh
    return all(
      `SELECT person FROM risk_state WHERE checked=0 OR (checked<? AND level!='unknown') ORDER BY checked LIMIT ${limit}`,
      now - RECHECK,
    ).map((r) => r.person)
  }

  function decide(id, decision, now, actor) {
    const task = one('SELECT * FROM risk_tasks WHERE id=?', id)
    if (!task || task.kind !== 'checkin' || task.status !== 'proposed') return null
    const accepted = decision === 'accept'
    endTask(task, accepted ? 'accepted' : 'dismissed', now, actor.sub)
    const state = one('SELECT level FROM risk_state WHERE person=?', task.person)
    run(
      `INSERT INTO risk_log(person,at,before_level,after_level,action,note,reason,source,version)
       VALUES(?,?,?,?,?,?,?,?,?)`,
      task.person,
      now,
      state?.level || null,
      state?.level || 'unknown',
      accepted ? 'accept' : 'dismiss',
      accepted
        ? `${actor.sub} duyệt lịch gọi hỏi thăm bổ sung`
        : `${actor.sub} bỏ qua đề xuất gọi hỏi thăm`,
      task.reason,
      'bác sĩ',
      RISK_VERSION,
    )
    return { ...task, status: accepted ? 'accepted' : 'dismissed' }
  }

  return { assess, due, decide }
}

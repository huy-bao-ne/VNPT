// Kho kết quả đối chiếu thuốc. Lời người bệnh, gợi ý của máy và kết luận của nhân viên y tế nằm ở
// ba chỗ riêng. Kết luận của người không bao giờ ghi đè gợi ý của máy, và ngược lại.
import { lasaSource } from './medicine-check.js'
import { REASONS } from './medicine-flow.js'
import { medicineLedger, needsReview } from './medicine-ledger.js'

export const MEDICINE_TABLES = `
    -- Đối chiếu tên thuốc (A12): cột máy gợi ý và cột người xác minh tách riêng
    CREATE TABLE IF NOT EXISTS medication_checks(
      id INTEGER PRIMARY KEY,person INTEGER NOT NULL,callId INTEGER NOT NULL,caseId INTEGER,at INTEGER NOT NULL,updated INTEGER NOT NULL,
      prescribed TEXT NOT NULL,quotes TEXT NOT NULL,state TEXT NOT NULL,reason TEXT NOT NULL,heard TEXT,
      suggested TEXT,suggestedActive TEXT,score REAL,candidates TEXT NOT NULL,lasa TEXT,asked INTEGER NOT NULL,
      status TEXT NOT NULL,owner TEXT,ownerRole TEXT,taken INTEGER,sentTo TEXT,
      verdict TEXT,verifiedName TEXT,verdictNote TEXT,verifiedBy TEXT,verifiedRole TEXT,verifiedAt INTEGER
    );
    CREATE INDEX IF NOT EXISTS medication_check_call ON medication_checks(callId,id DESC);
    CREATE INDEX IF NOT EXISTS medication_check_list ON medication_checks(status,id DESC);
    CREATE INDEX IF NOT EXISTS medication_check_person ON medication_checks(person);
    CREATE TABLE IF NOT EXISTS medication_check_log(
      id INTEGER PRIMARY KEY,checkId INTEGER NOT NULL,person INTEGER NOT NULL,at INTEGER NOT NULL,actor TEXT NOT NULL,role TEXT,action TEXT NOT NULL,note TEXT
    );
    CREATE INDEX IF NOT EXISTS medication_check_log_check ON medication_check_log(checkId,id);
`
export const VERDICTS = {
  correct: 'Đúng thuốc trong đơn',
  misheard: 'Máy nghe nhầm tên',
  different: 'Đang dùng thuốc khác đơn',
  allowed: 'Thuốc khác, bác sĩ đã biết',
  unknown: 'Chưa xác định được',
}
export const SEND_TO = { doctor: 'Bác sĩ', pharmacist: 'Dược sĩ' }
const RANK = { HIGH_RISK_CONFLICT: 4, MISMATCH: 3, AMBIGUOUS: 2, UNVERIFIED: 1, MATCHED: 0 }

export function medicineStore(db) {
  const run = (sql, ...args) => db.prepare(sql).run(...args).lastInsertRowid
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const log = (c, at, actor, action, note = '') =>
    run(
      'INSERT INTO medication_check_log(checkId,person,at,actor,role,action,note) VALUES(?,?,?,?,?,?,?)',
      c.id,
      c.person,
      at,
      actor.sub,
      actor.role,
      action,
      note, // prettier-ignore
    )
  const AI = { sub: 'A12', role: 'system' }

  // Ghi một lượt. continues: lượt này trả lời câu hỏi tên thuốc trước đó, nên ghi tiếp vào cùng dòng.
  function record({ person, callId, text, turn, now, check, asked, continues }) {
    const last = one('SELECT * FROM medication_checks WHERE callId=? ORDER BY id DESC LIMIT 1', callId) // prettier-ignore
    // A12 lỗi liên tiếp trong một cuộc gọi là một việc, không tạo thêm dòng chờ.
    const failing = check.reason === 'check_failed' && last?.reason === 'check_failed' && last.status === 'open' // prettier-ignore
    const old = (continues || failing) && last
    const quotes = old ? JSON.parse(old.quotes) : []
    // Đọc nhiều thuốc trong một câu thì giữ đủ các tên nghe được, không chỉ tên đáng lo nhất.
    const extra = { ...(check.drugs ? { drugs: check.drugs } : {}), ...(check.strength ? { strength: check.strength } : {}) } // prettier-ignore
    quotes.push({ turn, text, state: check.state, reason: check.reason, at: now, ...extra })
    // Đã từng nghe ra tên khác đơn thì giữ trạng thái nặng hơn, không để lần đọc sau che mất.
    const conflict = old && RANK[old.state] >= 3 && RANK[check.state] < RANK[old.state]
    // Lượt này khớp đơn nhưng thuốc nói ở lượt trước còn vướng thì cả dòng vẫn chờ người kiểm tra.
    const left = check.state === 'MATCHED' && medicineLedger([{ quotes, reason: check.reason }]).medications.filter(needsReview) // prettier-ignore
    const worst = left?.length ? left.sort((a, b) => RANK[b.verification] - RANK[a.verification])[0] : null // prettier-ignore
    const shown = worst
      ? { ...check, state: worst.verification, reason: worst.verification === 'MATCHED' ? 'stopped' : worst.reason || check.reason } // prettier-ignore
      : check
    const top = conflict ? null : shown
    const open = check.state !== 'MATCHED' || conflict || Boolean(worst)
    if (old) {
      run(
        `UPDATE medication_checks SET updated=?,quotes=?,asked=?,status=?${top ? ',state=?,reason=?,heard=?,suggested=?,suggestedActive=?,score=?,candidates=?,lasa=?' : ''} WHERE id=?`, // prettier-ignore
        ...[now, JSON.stringify(quotes), asked, open ? 'open' : 'noted'],
        ...(top ? [shown.state, shown.reason, check.heard, check.suggested?.name ?? null, check.suggested?.active ?? null, check.suggested?.score ?? null, JSON.stringify(check.candidates), check.lasa ?? null] : []), // prettier-ignore
        old.id,
      )
      log(old, now, AI, 'heard', check.state)
      return { id: old.id, waiting: Boolean(worst), reason: shown.reason }
    }
    const id = run(
      `INSERT INTO medication_checks(person,callId,at,updated,prescribed,quotes,state,reason,heard,suggested,suggestedActive,score,candidates,lasa,asked,status)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      person.id,
      callId,
      now,
      now,
      person.med,
      JSON.stringify(quotes),
      shown.state,
      shown.reason, // prettier-ignore
      check.heard,
      check.suggested?.name ?? null,
      check.suggested?.active ?? null,
      check.suggested?.score ?? null, // prettier-ignore
      JSON.stringify(check.candidates),
      check.lasa ?? null,
      asked,
      open ? 'open' : 'noted', // prettier-ignore
    )
    log({ id, person: person.id }, now, AI, 'heard', check.state)
    return { id, waiting: Boolean(worst), reason: shown.reason }
  }
  // Máy chuyển cho người: gắn ca (nếu có) và ghi vào lịch sử vì sao chuyển, chuyển lúc nào.
  function handOff(id, caseId, now, reason) {
    const c = one('SELECT * FROM medication_checks WHERE id=?', id)
    if (caseId) run('UPDATE medication_checks SET caseId=? WHERE id=?', caseId, id)
    const note = [REASONS[reason] || reason, caseId ? 'Ca #' + caseId : 'Chờ trong danh sách cần kiểm tra'].join(' · ') // prettier-ignore
    // Cùng lý do, cùng ca thì chỉ báo một lần.
    if (!one("SELECT 1 FROM medication_check_log WHERE checkId=? AND action='handoff' AND note=?", id, note)) log(c, now, AI, 'handoff', note) // prettier-ignore
  }

  function act(id, data, now, actor) {
    const c = one('SELECT * FROM medication_checks WHERE id=?', id)
    const fail = (message, status) => { throw Object.assign(Error(message), { status }) } // prettier-ignore
    if (!c) fail('Không tìm thấy lần đối chiếu thuốc.', 404)
    const note = typeof data.note === 'string' ? data.note.trim().slice(0, 500) : ''
    if (data.action === 'take') {
      if (c.status !== 'open') fail('Việc này đã có người nhận.', 409)
      run("UPDATE medication_checks SET status='taken',owner=?,ownerRole=?,taken=?,updated=? WHERE id=?", actor.sub, actor.role, now, now, id) // prettier-ignore
      log(c, now, actor, 'take')
    } else if (data.action === 'note') {
      if (note.length < 3) fail('Nhập nội dung ghi chú.', 422)
      run('UPDATE medication_checks SET updated=? WHERE id=?', now, id)
      log(c, now, actor, 'note', note)
    } else if (data.action === 'send') {
      if (!Object.hasOwn(SEND_TO, data.to)) fail('Chọn chuyển bác sĩ hoặc dược sĩ.', 422)
      if (c.status === 'verified') fail('Việc này đã xác minh xong.', 409)
      run("UPDATE medication_checks SET sentTo=?,status='open',owner=NULL,ownerRole=NULL,taken=NULL,updated=? WHERE id=?", data.to, now, id) // prettier-ignore
      log(c, now, actor, 'send', [SEND_TO[data.to], note].filter(Boolean).join(': '))
    } else if (data.action === 'verify') {
      // Như các nhận định khác của AI: điều dưỡng nhận việc và ghi chú, bác sĩ kết luận.
      if (actor.role !== 'doctor')
        fail('Chỉ bác sĩ được ghi kết luận. Hãy ghi chú rồi chuyển bác sĩ.', 403)
      if (!Object.hasOwn(VERDICTS, data.verdict)) fail('Chọn kết quả xác minh.', 422)
      if (note.length < 3) fail('Ghi cách đã xác minh, ví dụ: gọi lại và đọc nhãn hộp.', 422)
      const name = typeof data.name === 'string' ? data.name.trim().slice(0, 80) : ''
      run("UPDATE medication_checks SET status='verified',verdict=?,verifiedName=?,verdictNote=?,verifiedBy=?,verifiedRole=?,verifiedAt=?,owner=COALESCE(owner,?),ownerRole=COALESCE(ownerRole,?),updated=? WHERE id=?", data.verdict, name || null, note, actor.sub, actor.role, now, actor.sub, actor.role, now, id) // prettier-ignore
      log(c, now, actor, 'verify', [VERDICTS[data.verdict], name, note].filter(Boolean).join(' · '))
    } else fail('Thao tác không hợp lệ.', 422)
    return { id, caseId: c.caseId, person: c.person }
  }
  // Lượt ngay trước có nhắc thuốc không, để hiểu lời sửa và lời kể thêm.
  function prior(callId, turn) {
    const c = one('SELECT quotes FROM medication_checks WHERE callId=? ORDER BY id DESC LIMIT 1', callId) // prettier-ignore
    const q = c && JSON.parse(c.quotes).at(-1)
    return q?.turn === turn ? { state: q.state } : null
  }
  return { record, handOff, act, prior }
}

// Phần chỉ đọc cho màn hình An toàn dùng thuốc.
export function medicineViews(db) {
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const shape = (c) => ({
    id: c.id,
    person: c.person,
    code: 'NB-' + String(c.person).padStart(4, '0'),
    name: c.name,
    callId: c.callId,
    caseId: c.caseId,
    at: c.at,
    updated: c.updated,
    prescribed: c.prescribed,
    quotes: JSON.parse(c.quotes),
    asked: c.asked,
    status: c.status,
    owner: c.owner,
    sentTo: c.sentTo,
    ai: {
      state: c.state,
      reason: REASONS[c.reason] || c.reason,
      heard: c.heard,
      name: c.suggested,
      active: c.suggestedActive,
      score: c.score,
      candidates: JSON.parse(c.candidates),
      lasa: c.lasa ? lasaSource(c.lasa) : null,
    },
    staff: c.verdict
      ? { verdict: c.verdict, label: VERDICTS[c.verdict], name: c.verifiedName, note: c.verdictNote, by: c.verifiedBy, role: c.verifiedRole, at: c.verifiedAt } // prettier-ignore
      : null,
  })
  // Mọi thuốc nghe được trong cả cuộc gọi, không chỉ trong dòng này.
  const ledger = (callId) => medicineLedger(all('SELECT quotes,reason FROM medication_checks WHERE callId=? ORDER BY id', callId).map((r) => ({ reason: r.reason, quotes: JSON.parse(r.quotes) }))) // prettier-ignore
  const FROM =
    'SELECT m.*,p.name,p.pseudoId FROM medication_checks m JOIN people p ON p.id=m.person'
  return {
    medicationChecks() {
      const rows = all(FROM + " WHERE m.status!='noted' ORDER BY m.id DESC LIMIT 200").map(shape)
      const order = { open: 0, taken: 1, verified: 2 }
      rows.sort((a, b) => order[a.status] - order[b.status] || RANK[b.ai.state] - RANK[a.ai.state] || b.id - a.id) // prettier-ignore
      const count = Object.fromEntries(all('SELECT state,count(*) n FROM medication_checks GROUP BY state').map((r) => [r.state, Number(r.n)])) // prettier-ignore
      // Tên hay bị nghe nhầm: chỉ tính khi nhân viên y tế đã kết luận là nghe nhầm.
      const misheard = all("SELECT prescribed,heard,count(*) n FROM medication_checks WHERE verdict='misheard' GROUP BY prescribed,heard ORDER BY n DESC,prescribed LIMIT 20").map((r) => ({ ...r, n: Number(r.n) })) // prettier-ignore
      const unclear = all("SELECT prescribed,count(*) n FROM medication_checks WHERE state IN ('AMBIGUOUS','UNVERIFIED') GROUP BY prescribed ORDER BY n DESC,prescribed LIMIT 10").map((r) => ({ ...r, n: Number(r.n) })) // prettier-ignore
      return { rows, count, misheard, unclear }
    },
    medicationCheck(id) {
      const c = one(FROM + ' WHERE m.id=?', id)
      if (!c) return null
      return {
        ...shape(c),
        ...ledger(c.callId),
        log: all('SELECT at,actor,role,action,note FROM medication_check_log WHERE checkId=? ORDER BY id', id), // prettier-ignore
        turns: JSON.parse(one('SELECT turns FROM calls WHERE id=?', c.callId)?.turns || '[]').map((t) => ({ by: t.by, text: t.text, at: t.at })), // prettier-ignore
        clips: all('SELECT clipId,turnIndex,expiresAt FROM d3_clips WHERE callId=? ORDER BY turnIndex', c.callId), // prettier-ignore
      }
    },
  }
}

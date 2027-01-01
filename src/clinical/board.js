// Trí nhớ dùng chung của các Agent về một người bệnh, gom về chín mục từ dữ liệu đã lưu.
// Không có bản sao riêng: mỗi mục đọc thẳng từ nơi ghi, nên các Agent không thể nhớ khác nhau.
// Có lời kể và tên thuốc nên chỉ dùng trên máy chủ và màn hình bác sĩ, không đưa vào vết Agent.
import { describeMention, isActive } from './subject.js'
import { RISK_LEVELS } from './risk.js'
import { active } from './phases.js'

const DAY = 86400000
const STALE = 14 * DAY
const labelOf = (level) => RISK_LEVELS.find((l) => l.key === level)?.label || 'Chưa phân loại'

export function readBoard({ one, all }, person, now = Date.now()) {
  const facts = all(
    "SELECT kind,text,status,at,updated,callId,turn FROM patient_memory WHERE person=? AND active=1 AND kind<>'address' ORDER BY updated DESC,id DESC",
    person.id,
  )
  const call = one('SELECT id,phase,turns FROM calls WHERE person=? ORDER BY id DESC LIMIT 1', person.id) // prettier-ignore
  const turns = call ? JSON.parse(call.turns) : []
  const live = Boolean(call && active.includes(call.phase))
  const fact = (f) => ({ text: f.text, status: f.status, at: f.updated, callId: f.callId, turn: f.turn }) // prettier-ignore
  const symptoms = facts.filter((f) => f.kind === 'symptom')
  const level = one('SELECT level,since FROM risk_state WHERE person=?', person.id)
  const disease = one('SELECT disease FROM clinical_protocols WHERE code=?', person.protocol)?.disease // prettier-ignore

  const unconfirmed = []
  const last = turns.at(-1)
  if (live && last?.probe) unconfirmed.push({ text: 'Có dấu hiệu nguy hiểm ngay lúc này hay không', callId: call.id, turn: turns.length }) // prettier-ignore
  else if (live && last?.check) unconfirmed.push({ text: 'Ý của câu vừa nói, AI mới đoán', callId: call.id, turn: turns.length }) // prettier-ignore
  turns.forEach((t, i) => {
    const m = t.context?.[0]
    // Nói về chuyện cũ, về người khác hoặc giả định thì ghi lại để bác sĩ hỏi, không tính là đang bị.
    if (m?.danger && !isActive(m)) unconfirmed.push({ text: describeMention(m), callId: call.id, turn: i + 1 }) // prettier-ignore
  })
  for (const f of symptoms)
    if (f.status === 'open' && now - f.updated > STALE) unconfirmed.push({ ...fact(f), text: `${f.text}: chưa hỏi lại hơn 14 ngày` }) // prettier-ignore

  const cases = all(
    "SELECT id,issue,priority,created,status FROM cases WHERE person=? AND status<>'closed' ORDER BY priority,id DESC",
    person.id,
  )
  const ring = one("SELECT due,urgent FROM callbacks WHERE person=? AND status IN ('queued','ringing')", person.id) // prettier-ignore
  return {
    patient: { age: new Date(now).getFullYear() - person.year, sex: person.sex },
    conditions: [...new Set([person.condition, disease].filter(Boolean))],
    medicines: [
      { text: person.med, daily: person.daily },
      ...facts.filter((f) => f.kind === 'medicine').map(fact),
    ],
    current: symptoms.filter((f) => f.status !== 'resolved').map(fact),
    history: symptoms.filter((f) => f.status === 'resolved').map(fact),
    risk: {
      level: level?.level ?? null,
      label: labelOf(level?.level),
      since: level?.since ?? null,
    },
    asked: turns
      .map((t, i) => ({
        text: t.by === 'bot' && i && t.text.includes('?') ? t.recall || t.text : '',
        callId: call?.id,
        turn: i + 1,
      })) // prettier-ignore
      .filter((t) => t.text),
    unconfirmed,
    pending: [
      ...cases.map((c) => ({ text: c.issue, caseId: c.id, priority: c.priority, at: c.created, taken: c.status !== 'new' })), // prettier-ignore
      ...(ring ? [{ text: ring.urgent ? 'Gọi lại gấp' : 'Gọi lại theo lịch', at: ring.due }] : []),
    ],
  }
}
// Trí nhớ chung ở dạng dữ liệu cho mọi Agent và hệ thống ngoài. Cũng đọc thẳng từ nơi ghi, không lưu bản
// sao, nên khởi động lại máy chủ hay hai Agent đọc cùng lúc đều thấy một kết quả.
// version tăng mỗi khi có điều được ghi, sửa hoặc thêm lượt nói, để nơi đọc biết bản mình giữ đã cũ.
export function sharedMemory(db, person, now = Date.now()) {
  const { one, all } = db
  const b = readBoard(db, person, now)
  const call = one('SELECT id,phase,turns,created FROM calls WHERE person=? ORDER BY id DESC LIMIT 1', person.id) // prettier-ignore
  const turns = call ? JSON.parse(call.turns) : []
  const live = Boolean(call && active.includes(call.phase))
  // Cuộc gọi lại sau khi mất kết nối vẫn thuộc cùng một cuộc trò chuyện.
  const origin = turns[0]?.callback && one('SELECT callId FROM callbacks WHERE id=?', turns[0].callback)?.callId // prettier-ignore
  const count = (sql) => one('SELECT count(*) AS n FROM ' + sql, person.id).n
  const changes =
    count('memory_log WHERE person=?') +
    count('risk_log WHERE person=?') +
    count('events WHERE caseId IN (SELECT id FROM cases WHERE person=?)')
  const calls = count('calls WHERE person=?')
  const facts = all(
    "SELECT kind,topic,text,status,source,callId,turn,at,updated,actor FROM patient_memory WHERE person=? AND active=1 AND kind<>'address' ORDER BY updated DESC,id DESC",
    person.id,
  )
  // Lượt nói mà máy chưa chắc mình hiểu đúng thì điều rút ra từ đó cũng chưa phải sự thật.
  const spoken = new Map(call ? [[call.id, turns]] : [])
  const doubted = (callId, turn) => {
    if (!callId) return false
    if (!spoken.has(callId)) {
      const row = one('SELECT turns FROM calls WHERE id=? AND person=?', callId, person.id)
      spoken.set(callId, row ? JSON.parse(row.turns) : [])
    }
    return Boolean(spoken.get(callId)[turn - 1]?.frame?.needsConfirmation)
  }
  const expiresAt = (f) => (f.status === 'open' ? f.updated + STALE : null)
  const sure = (f) => Boolean(f.actor) || !doubted(f.callId, f.turn)
  const known = facts.map((f) => ({ ...f, expiresAt: expiresAt(f) }))
  const isOld = (f) => f.expiresAt !== null && f.expiresAt < now
  const unsure = known.filter((f) => !sure(f) && !isOld(f)).map((f) => ({ text: f.text, callId: f.callId, turn: f.turn, at: f.updated })) // prettier-ignore
  const said = (x) => x.callId + ':' + x.turn
  const listed = new Set([...b.unconfirmed, ...unsure].map(said))
  turns.forEach((t, i) => {
    const mark = { text: 'Lời kể cần hỏi lại', callId: call.id, turn: i + 1, at: t.at }
    if (t.frame?.needsConfirmation && !listed.has(said(mark))) unsure.push(mark)
  })
  const last = turns.at(-1)
  const asking = live && last?.by === 'bot' && last.text.includes('?') ? [{ text: last.recall || last.text, turn: turns.length }] : [] // prettier-ignore
  return {
    patientId: person.id,
    sessionId: call ? 'call-' + call.id : null,
    conversationId: call ? 'call-' + (origin || call.id) : null,
    medicalHistory: b.conditions,
    medications: b.medicines,
    currentSymptoms: b.current,
    previousSymptoms: b.history,
    riskLevel: b.risk.level,
    riskHistory: all(
      'SELECT at,before_level AS "from",after_level AS "to",action FROM risk_log WHERE person=? ORDER BY id DESC LIMIT 20',
      person.id,
    ),
    // Chỉ điều người bệnh nói rõ hoặc nhân viên y tế đã ghi. Lời đoán nằm ở uncertainFacts.
    confirmedFacts: known.filter((f) => sure(f) && !isOld(f)),
    uncertainFacts: [...b.unconfirmed, ...unsure],
    pendingQuestions: asking,
    completedQuestions: b.asked.filter((q) => !asking.length || q.turn !== turns.length),
    pendingActions: b.pending,
    lastInteraction: turns.length ? turns.at(-1).at || call.created : null,
    version: calls * 1000 + turns.length + changes + 1,
  }
}
// Chỉ số đếm, dùng được trong vết.
export const sizeOf = (b) => ({
  current: b.current.length,
  unconfirmed: b.unconfirmed.length,
  pending: b.pending.length,
  urgent: b.pending.some((p) => p.priority === 0),
})

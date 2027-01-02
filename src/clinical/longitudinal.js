// A derived, clinician-only view. No second database or retained copy of transcripts.
const periods = [1, 3, 7, 14, 30]
export function historyWindow({ all }, person, now, days) {
  if (!periods.includes(days))
    throw Object.assign(Error('Chọn 1, 3, 7, 14 hoặc 30 ngày.'), { status: 400 })
  const from = now - days * 86400000
  const query = (sql) => all(sql, person.id, from, now)
  const calls = query(
    'SELECT id,created,turns FROM calls WHERE person=? AND created BETWEEN ? AND ? ORDER BY created DESC,id DESC LIMIT 101',
  )
  const events = query(
    'SELECT e.at,e.caseId,e.action,e.note FROM events e JOIN cases c ON c.id=e.caseId WHERE c.person=? AND e.at BETWEEN ? AND ? ORDER BY e.at DESC,e.id DESC LIMIT 201',
  )
  const changes = query(
    'SELECT memory,at,action,status,text,callId,turn,actor FROM memory_log WHERE person=? AND at BETWEEN ? AND ? ORDER BY at DESC,id DESC LIMIT 201',
  )
  const observations = [],
    questions = []
  for (const c of calls.slice(0, 100)) {
    const turns = JSON.parse(c.turns)
    const verified = turns.findIndex((t) => t.verified === true)
    if (verified < 0) continue
    for (let i = verified + 1; i < turns.length; i++) {
      const t = turns[i],
        f = t.frame
      const source = { callId: c.id, turn: i + 1, at: t.at ?? c.created }
      if (source.at < from || source.at > now) continue
      if (f)
        observations.push({
          ...source,
          subject: f.subject,
          provider: 'caller',
          onset: f.duration,
          time: f.time,
          progression: f.progression,
          symptoms: f.symptoms,
          denied: f.denied,
          polarity: f.polarity,
          needsConfirmation: f.needsConfirmation,
          confidence:
            f.needsConfirmation || t.guess || f.hypothetical || f.polarity === 'corrected'
              ? 0
              : null,
        })
      if (t.by === 'bot' && t.text.includes('?')) {
        const response = turns[i + 1]
        questions.push({
          ...source,
          topic: t.topic || t.plan?.now?.kind || null,
          question: t.recall || t.text,
          responded: response?.by === 'user',
          needsReview:
            !response ||
            Boolean(
              response.guess ||
              response.frame?.needsConfirmation ||
              ['repeat', 'pause', 'unsure', 'unclear'].includes(response.answer),
            ),
        })
      }
    }
  }
  return {
    from,
    until: now,
    days,
    observations,
    questions,
    handoffs: events.slice(0, 200),
    changes: changes
      .slice(0, 200)
      .map(({ actor, ...entry }) => ({
        ...entry,
        provider: actor ? 'staff' : 'caller',
        confidence: actor ? 1 : null,
      })),
    truncated: calls.length > 100 || events.length > 200 || changes.length > 200,
  }
}

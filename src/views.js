import { normalize } from './dialogue.js'
import { analyzeReadings, estimateMedication } from './cusum.js'
import { buildSummary, verifySummary } from './summary.js'

export function createViews(db) {
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const count = (sql, ...args) => one('SELECT count(*) n FROM ' + sql, ...args).n
  const revision = () => one('SELECT v FROM changes WHERE id=1').v
  let history,
    expires = 0

  function metrics() {
    const now = Date.now(),
      day = 86400000
    if (expires < now) {
      history = Array.from({ length: 10 }, (_, i) => {
        const t = now - ((10 - i) * day) / 2
        const taken = count('cases WHERE taken<=?', t),
          closed = count('cases WHERE closed<=?', t)
        return [
          count('calls WHERE created>? AND created<=?', t - day, t),
          count('cases WHERE created<=?', t) - taken,
          taken - closed,
          count('cases WHERE closed>? AND closed<=?', t - day, t),
        ]
      })
      expires = now + 60000
    }
    return [
      ...history,
      [
        count('calls WHERE created>?', now - day),
        count("cases WHERE status='new'"),
        count("cases WHERE status='taken'"),
        count('cases WHERE closed>?', now - day),
      ],
    ]
  }

  const getPerson = (id) => one('SELECT * FROM people WHERE id=?', id)
  function attachSummary(item) {
    if (!item?.callId) return item
    const rawCall = one('SELECT id,phase,parent,turns FROM calls WHERE id=?', item.callId)
    if (!rawCall) return item
    const parsed = { ...rawCall, turns: JSON.parse(rawCall.turns) }
    const summary = buildSummary(parsed, item)
    return { ...item, summary, summaryVerified: verifySummary(parsed, summary).valid }
  }

  function timeline(id) {
    const item = one('SELECT * FROM cases WHERE id=?', id)
    if (!item) throw Object.assign(Error('Không tìm thấy ca'), { status: 404 })
    const enriched = attachSummary(item)
    return {
      item: enriched,
      person: getPerson(item.person),
      events: all('SELECT * FROM events WHERE caseId=? ORDER BY id DESC LIMIT 100', id),
    }
  }

  function profile(id, offset = 0) {
    const person = getPerson(id)
    if (!person) throw Object.assign(Error('Không tìm thấy hồ sơ'), { status: 404 })
    const series = all('SELECT at,sys,dia,callId FROM readings WHERE person=? ORDER BY at,id', id)
    const lastAnswered =
      one(
        "SELECT max(id) m FROM calls WHERE person=? AND phase NOT IN ('missed','verify','ended')",
        id,
      )?.m || 0
    const missedStreak = count("calls WHERE person=? AND id>? AND phase='missed'", id, lastAnswered)
    return {
      person,
      vitals: analyzeReadings(series),
      readings: series.slice(-28),
      medication: estimateMedication(person),
      missedStreak,
      cases: all(
        'SELECT * FROM cases WHERE person=? ORDER BY id DESC LIMIT 20 OFFSET ?',
        id,
        offset,
      ),
      total: count('cases WHERE person=?', id),
    }
  }

  function snapshot(params = {}) {
    const page = params.page,
      filter = params.filter || 'open',
      q = normalize((params.q || '').slice(0, 80))
    const table = page === 'history' ? 'calls' : page === 'people' ? 'people' : 'cases'
    const args = [],
      where = []
    let order = 'id DESC',
      fields = '*'
    if (table === 'cases') {
      if (['new', 'taken', 'closed'].includes(filter)) {
        where.push('status=?')
        args.push(filter)
      } else where.push("status!='closed'")
      if (['0', '1', '2'].includes(params.level)) {
        where.push('priority=?')
        args.push(+params.level)
      }
      order = filter === 'closed' ? 'closed DESC,id DESC' : 'priority,created DESC,id DESC'
    } else if (table === 'calls') fields = 'id,person,created,phase,parent'
    else {
      order = 'id'
      fields =
        "*,(SELECT count(*) FROM cases WHERE person=people.id AND status!='closed') AS opened"
    }
    if (q) {
      if (table === 'people') {
        where.push('instr(lookup,?)>0')
        args.push(q)
      } else {
        const id = Number(q.replace(/^(ca-|#)/, ''))
        if (Number.isSafeInteger(id) && id > 0) {
          where.push('id=?')
          args.push(id)
        } else {
          const cond = 'person IN (SELECT id FROM people WHERE instr(lookup,?)>0)'
          args.push(q)
          if (table === 'cases') {
            where.push('(' + cond + ' OR instr(fold(issue),?)>0)')
            args.push(q)
          } else where.push(cond)
        }
      }
    }
    const from = table + (where.length ? ' WHERE ' + where.join(' AND ') : '')
    const total = count(from, ...args),
      limit = 20
    const current = Math.min(
      Math.max(1, parseInt(params.index) || 1),
      Math.max(1, Math.ceil(total / limit)),
    )
    const list = all(
      'SELECT ' + fields + ' FROM ' + from + ' ORDER BY ' + order + ' LIMIT ? OFFSET ?',
      ...args,
      limit,
      (current - 1) * limit,
    )
    const cases = table === 'cases' ? list.map(attachSummary) : [],
      calls = table === 'calls' ? list : []
    const roster = table === 'people' ? list : all('SELECT * FROM people ORDER BY id LIMIT 20')
    const people = new Map(roster.map((p) => [p.id, p]))
    for (const c of [...cases, ...calls])
      if (!people.has(c.person)) people.set(c.person, getPerson(c.person))
    const values = metrics()
    return {
      now: Date.now(),
      revision: revision(),
      values,
      people: [...people.values()],
      catalog: roster.map((p) => p.id),
      cases,
      calls,
      events: all('SELECT * FROM events ORDER BY id DESC LIMIT 15'),
      total,
      current,
      limit,
    }
  }

  db.function('fold', { deterministic: true }, normalize)
  function state(params) {
    db.exec('BEGIN')
    try {
      return snapshot(params)
    } finally {
      db.exec('COMMIT')
    }
  }
  return { state, revision, timeline, profile }
}

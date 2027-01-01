import { normalize } from '../dialogue.js'
import { summarizeDailyCalls } from '../medications.js'
import { buildScheduleView } from './scheduler.js'

const limit = 30
const keys = ['activeNow', 'waitingHuman', 'needToCall', 'missed', 'completed']
const slots = (ids) => ids.map(() => '?').join(',')
const activePhases = "('verify','ask','clarify','follow','count','callback')"

function bucketOf(it, now) {
  if (it.activeCallId) return 'activeNow'
  if (it.openCase) return 'waitingHuman'
  if (it.missedStreak || it.lastPhase === 'failed') return 'missed'
  if (!it.lastCallId || it.dueAt <= now || it.lowMed) return 'needToCall'
  return 'completed'
}

export function scheduleReader(db, all, revision) {
  let cached
  function snapshot(fn) {
    db.exec('BEGIN')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  // Only scheduling metadata goes into the short-lived worker cache.
  // Campaigns must re-read the selected people, even if no revision changed.
  function roster(ids = null) {
    if (ids && !ids.length) return { items: [] }
    const now = Date.now()
    const rev = ids ? null : revision()
    if (!ids && cached?.rev === rev && now < cached.expires) return cached.result
    const args = ids || []
    const people = all(
      `SELECT p.id,p.name,p.pseudoId,p.condition,p.protocol,p.mode,p.followTier,
      p.dispensed,p.elapsedDays,p.med,p.daily,p.days,
      (SELECT max(id) FROM calls WHERE person=p.id AND phase IN ${activePhases}) AS ongoing
      FROM people p WHERE p.mode!='erased' ${ids ? 'AND p.id IN (' + slots(ids) + ')' : ''} ORDER BY p.id`,
      ...args,
    )
    const latest = all(
      `SELECT c.id,c.person,c.created,c.phase,
      (SELECT count(*) FROM calls m WHERE m.person=c.person AND m.phase='missed' AND m.id>COALESCE(
      (SELECT max(a.id) FROM calls a WHERE a.person=c.person AND a.phase NOT IN ('missed','verify','ended')),0)) AS streak
      FROM people p JOIN calls c ON c.id=(SELECT max(id) FROM calls WHERE person=p.id)
      ${ids ? 'WHERE p.id IN (' + slots(ids) + ')' : ''}`,
      ...args,
    )
    const cases = all(
      `SELECT id,person,priority,status,issue FROM cases WHERE status!='closed'
      ${ids ? 'AND person IN (' + slots(ids) + ')' : ''} ORDER BY priority,id DESC`,
      ...args,
    )
    const open = new Map()
    for (const c of cases) if (!open.has(c.person)) open.set(c.person, c)
    const tasks = all(
      `SELECT person,kind,due FROM risk_tasks WHERE (kind='collect' AND status='open'
      OR kind='checkin' AND status='accepted') ${ids ? 'AND person IN (' + slots(ids) + ')' : ''}`,
      ...args,
    )
    const result = buildScheduleView(people, latest, cases, now, tasks)
    const peopleById = new Map(people.map((p) => [p.id, p]))
    for (const it of result.items) {
      it.activeCallId = peopleById.get(it.personId).ongoing || null
      it.openCase = open.get(it.personId) || null
      it.bucket = bucketOf(it, now)
      it.eligible =
        !it.activeCallId && !it.openCase && it.state !== 'case_opened' && it.lastPhase !== 'failed'
    }
    if (!ids) {
      const searches = new Map(
        result.items.map((it) => [
          it.personId,
          normalize(it.name + ' nb-' + String(it.personId).padStart(4, '0') + ' ' + it.pseudoId),
        ]),
      )
      cached = { rev, expires: now + 2500, result, searches, queries: new Map() }
    }
    return result
  }

  function pageDetails(items, pickedId) {
    if (!items.length) return []
    const ids = items.map((it) => it.personId)
    const stats = new Map(
      all(
        `SELECT person,count(*) AS total,
       sum(CASE WHEN phase IN ('missed','failed') THEN 1 ELSE 0 END) AS missed,
       sum(CASE WHEN phase NOT IN ('missed','failed','verify') THEN 1 ELSE 0 END) AS answered
       FROM calls WHERE person IN (${slots(ids)}) GROUP BY person`,
        ...ids,
      ).map((r) => [r.person, r]),
    )
    const caseIds = items.flatMap((it) => (it.openCase ? [it.openCase.id] : []))
    const cases = new Map(
      caseIds.length
        ? all(
            `SELECT id,issue,priority,status,quote FROM cases
      WHERE id IN (${slots(caseIds)})`,
            ...caseIds,
          ).map((r) => [r.id, r])
        : [],
    )
    return items.map((it) => {
      const st = stats.get(it.personId)
      let recentCalls = []
      if (it.personId === pickedId) {
        const calls = all(
          'SELECT id,created,phase,parent,turns FROM calls WHERE person=? ORDER BY id DESC LIMIT 10',
          it.personId,
        )
        const callIds = calls.map((c) => c.id)
        const links = callIds.length
          ? all(
              `SELECT id,callId,issue,priority,status FROM cases WHERE callId IN (${slots(callIds)})
               UNION ALL SELECT c.id,l.callId,c.issue,c.priority,c.status FROM case_calls l
               JOIN cases c ON c.id=l.caseId WHERE l.callId IN (${slots(callIds)})`,
              ...callIds,
              ...callIds,
            )
          : []
        const person = all('SELECT name,med,condition FROM people WHERE id=?', it.personId)[0]
        recentCalls = summarizeDailyCalls(calls, new Map(links.map((r) => [r.callId, r])), person)
      }
      return {
        ...it,
        totalCalls: st?.total || 0,
        answeredCalls: st?.answered || 0,
        missedTotal: st?.missed || 0,
        openCase: cases.get(it.openCase?.id) || null,
        recentCalls,
      }
    })
  }

  function schedule(index = 0, options = {}) {
    return snapshot(() => {
      const { items, summary } = roster()
      const q = normalize(String(options.q || '').slice(0, 80)).replace(/\s+/g, ' ')
      const bucket = keys.includes(options.bucket) ? options.bucket : ''
      const key = JSON.stringify([bucket, q])
      let selection = cached.queries.get(key)
      if (!selection) {
        const counts = Object.fromEntries(keys.map((k) => [k, 0]))
        const filtered = []
        let matched = 0
        for (const it of items) {
          if (q && String(it.personId) !== q && !cached.searches.get(it.personId).includes(q))
            continue
          counts[it.bucket]++
          matched++
          if (!bucket || bucket === it.bucket) filtered.push(it)
        }
        if (bucket === 'waitingHuman')
          filtered.sort(
            (a, b) => a.openCase.priority - b.openCase.priority || a.openCase.id - b.openCase.id,
          )
        selection = { counts, filtered, matched }
        if (cached.queries.size >= 8) cached.queries.delete(cached.queries.keys().next().value)
        cached.queries.set(key, selection)
      }
      const { counts, filtered, matched } = selection
      const callBuckets = Object.fromEntries(keys.map((k) => [k, { count: counts[k], items: [] }]))
      const total = filtered.length
      const current = Math.min(
        Math.max(1, parseInt(index) || 1),
        Math.max(1, Math.ceil(total / limit)),
      )
      const slice = index ? filtered.slice((current - 1) * limit, current * limit) : filtered
      const pickedId =
        (slice.find((it) => it.personId === Number(options.personId)) || slice[0])?.personId ?? null
      const rows = pageDetails(slice, pickedId)
      for (const row of rows) callBuckets[row.bucket].items.push(row)
      return {
        summary,
        items: rows,
        callBuckets,
        bucket,
        pickedId,
        total,
        current,
        limit,
        matched,
        notifications: all('SELECT * FROM notifications ORDER BY id DESC LIMIT 12'),
      }
    })
  }
  return {
    schedule,
    scheduledPerson: (id) => snapshot(() => roster([id]).items[0]),
    campaignPeople: (ids) => snapshot(() => roster(ids).items),
  }
}

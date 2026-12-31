// Tổng hợp cho bác sĩ: mọi con số do máy chủ đếm từ lời kể và số đo gốc, mỗi nhận định kèm nguồn.
// Không có chẩn đoán, không gợi ý đổi thuốc. GenAI chỉ được nối các nhận định có sẵn thành câu.
import { createHash } from 'node:crypto'
import { analyzeReadings } from '../cusum.js'
import { factsIn } from './memory.js'
import { RISK_LEVELS, RISK_SYMPTOMS, classifyRisk } from './risk.js'
import { readRiskInputs } from './risk-data.js'

const DAY = 86400000
const VN = 7 * 3600000
// Chênh lệch trung bình từ mức này trở lên mới gọi là tăng hoặc giảm. Mốc bản nháp.
export const BP_SHIFT = 5
const BP_MIN = 3
const MAX_ITEMS = 8
export const startOfDay = (at) => Math.floor((at + VN) / DAY) * DAY - VN
const up = (s) => s[0].toUpperCase() + s.slice(1)
const low = (s) => s[0].toLowerCase() + s.slice(1)
const short = (at) => new Date(at + VN).toISOString().slice(5, 10).split('-').reverse().join('/')
const caseCode = (id) => 'CA-' + String(id).padStart(4, '0')
const TALKED = new Set(['done', 'confirmed', 'case', 'pending'])
const LIVE = new Set(['verify', 'ask', 'clarify', 'follow', 'count', 'callback'])
const WORST = ['open', 'improving', 'resolved']
const known = (id) => RISK_SYMPTOMS.find((s) => s.id === id)
const bpText = (r) => `${r.sys}/${r.dia} mmHg`

// Người bệnh đã qua bước xác minh thì mới tính là trò chuyện được.
function outcome(call, now) {
  if (call.turns.some((t) => t.verified) || TALKED.has(call.phase)) return 'ok'
  if (LIVE.has(call.phase) && now - call.created < 1800000) return 'live'
  return call.phase === 'missed' ? 'missed' : call.phase === 'failed' ? 'failed' : 'cut'
}

// Điều người bệnh kể trong từng cuộc gọi. Ưu tiên trí nhớ của AI vì đã hiểu theo câu vừa hỏi và
// đã qua tay bác sĩ. Cuộc gọi cũ chưa có trí nhớ thì đọc lại lời kể bằng cùng bộ quy tắc.
function reportedIn(calls, logs, remembered, person) {
  const byCall = Map.groupBy(logs, (l) => l.callId)
  const out = []
  for (const call of calls) {
    if (call.outcome !== 'ok') continue
    const told = new Map()
    const add = (f) => {
      const old = told.get(f.topic)
      if (!old || WORST.indexOf(f.status) < WORST.indexOf(old.status))
        told.set(f.topic, { ...f, callId: call.id })
    }
    if (remembered.has(call.id))
      for (const l of byCall.get(call.id) || []) {
        // Bác sĩ đã bỏ khỏi trí nhớ nghĩa là AI hiểu sai, nên không đếm nữa.
        if (l.active) add(l)
      }
    else
      call.turns.forEach((t, i) => {
        const hidden = t.by !== 'user' || t.verified !== undefined || t.text.startsWith('[Đã ẩn')
        if (hidden || /^\d{4}$/.test(t.text.trim())) return
        for (const f of factsIn(t.text, person))
          if (!f.onlyKnown) add({ ...f, quote: t.text, turn: i + 1, at: t.at || call.created })
      })
    out.push(...told.values())
  }
  return out.sort((a, b) => a.at - b.at || a.callId - b.callId)
}
const turnRef = (f) => ({ type: 'turn', callId: f.callId, turn: f.turn, quote: f.quote, at: f.at })
const callRef = (c) => ({ type: 'call', callId: c.id, at: c.created, outcome: c.outcome })
const readingRef = (r) => ({
  type: 'reading',
  readingId: r.id,
  sys: r.sys,
  dia: r.dia,
  at: r.at,
  source: r.source,
  callId: r.callId || null,
})
const average = (rows) =>
  rows.length
    ? {
        n: rows.length,
        sys: Math.round(rows.reduce((n, r) => n + r.sys, 0) / rows.length),
        dia: Math.round(rows.reduce((n, r) => n + r.dia, 0) / rows.length),
      }
    : null
// Lý do trong bảng nguy cơ dẫn về lượt thoại, ca hoặc cuộc gọi đã gây ra nó.
function factorRefs(f, calls, readings) {
  const call = calls.find((c) => c.id === f.callId)
  const turn = call ? call.turns.findIndex((t) => t.by === 'user' && t.text === f.quote) : -1
  if (turn >= 0)
    return [{ type: 'turn', callId: call.id, turn: turn + 1, quote: f.quote, at: f.at }]
  if (f.key === 'vitals') return readings.filter((r) => r.at === f.at).map(readingRef)
  if (f.caseId) return [{ type: 'case', caseId: f.caseId, quote: f.quote || '', at: f.at }]
  return call ? [callRef(call)] : []
}

export function readReport(all, id, now = Date.now()) {
  const input = readRiskInputs(all, [id], now, 30).get(id)
  if (!input) return null
  const person = all('SELECT id,condition,med,daily,days FROM people WHERE id=?', id)[0]
  const today = startOfDay(now)
  const from = { week: today - 6 * DAY, month: today - 29 * DAY }
  const since = today - 59 * DAY
  const calls = all(
    'SELECT id,created,phase,parent,turns FROM calls WHERE person=? AND created>=? AND created<=? ORDER BY id',
    id,
    since,
    now,
  ).map((c) => {
    const call = { ...c, turns: JSON.parse(c.turns) }
    return { ...call, outcome: outcome(call, now) }
  })
  const readings = all(
    'SELECT id,at,sys,dia,source,callId FROM readings WHERE person=? AND at>=? AND at<=? AND sys IS NOT NULL AND dia IS NOT NULL ORDER BY at,id',
    id,
    since,
    now,
  ).map((r) => ({ ...r, outside: analyzeReadings([r], input.limits).status !== 'normal' }))
  const logs = all(
    `SELECT l.at,l.status,l.text,l.quote,l.callId,l.turn,m.kind,m.topic,m.active FROM memory_log l
     JOIN patient_memory m ON m.id=l.memory WHERE l.person=? AND l.callId IS NOT NULL AND l.at>=? ORDER BY l.id`,
    id,
    since,
  )
  const remembered = new Set(
    all('SELECT callId FROM call_summaries WHERE person=? AND at>=?', id, since).map(
      (r) => r.callId,
    ),
  )
  const facts = reportedIn(calls, logs, remembered, person)
  const within = (list, a, b = now + 1, key = 'at') => list.filter((x) => x[key] >= a && x[key] < b)
  const about = (list, topic, status = 'open') =>
    list.filter((f) => f.topic === topic && f.status === status)

  // 1. Số liệu theo 7 ngày, 7 ngày trước đó và 30 ngày.
  const span = (a, b) => {
    const talk = within(calls, a, b, 'created').filter((c) => c.outcome !== 'live')
    return {
      calls: talk,
      ok: talk.filter((c) => c.outcome === 'ok'),
      facts: within(facts, a, b),
      readings: within(readings, a, b),
    }
  }
  const week = span(from.week)
  const before = span(from.week - 7 * DAY, from.week)
  const month = span(from.month)
  const earlier = span(from.month - 30 * DAY, from.month)

  const risks = Array.from({ length: 31 }, (_, i) => {
    const at = i === 30 ? now : today - (29 - i) * DAY - 1
    return { at, ...classifyRisk({ ...input, now: at }) }
  })
  const current = risks[30]
  const past = (days) => risks.slice(30 - days, 30).find((r) => r.rank !== null) || null
  const turnOf = (old) =>
    !old || current.rank === null
      ? null
      : current.rank > old.rank
        ? 'up'
        : current.rank < old.rank
          ? 'down'
          : 'same'
  const risk = {
    level: current.level,
    label: current.label,
    rank: current.rank,
    week: turnOf(past(7)),
    weekFrom: past(7)?.label || null,
    month: turnOf(past(30)),
    monthFrom: past(30)?.label || null,
  }

  const bp = { week: average(week.readings), before: average(before.readings) }
  bp.month = average(month.readings)
  bp.earlier = average(earlier.readings)
  const shiftOf = (a, b) =>
    a && b && a.n >= BP_MIN && b.n >= BP_MIN
      ? {
          by: a.sys - b.sys,
          to: Math.abs(a.sys - b.sys) < BP_SHIFT ? 'same' : a.sys > b.sys ? 'up' : 'down',
        }
      : null
  const shift = { week: shiftOf(bp.week, bp.before), month: shiftOf(bp.month, bp.earlier) }

  const topics = new Map()
  for (const f of month.facts)
    if (f.kind === 'symptom') topics.set(f.topic, topics.get(f.topic) || nameOf(f))
  const symptoms = [...topics]
    .map(([topic, name]) => ({
      topic,
      name,
      week: about(week.facts, topic),
      before: about(before.facts, topic),
      month: about(month.facts, topic),
      last: month.facts.findLast((f) => f.topic === topic),
    }))
    .filter((s) => s.month.length)
    .sort((a, b) => b.week.length - a.week.length || b.month.length - a.month.length)

  const refs = (list) => list.map(turnRef)
  const rows = [
    {
      key: 'calls',
      label: 'Cuộc gọi thành công',
      week: ratio(week),
      before: ratio(before),
      month: ratio(month),
      refs: week.calls.map(callRef),
      monthRefs: month.calls.map(callRef),
    },
    ...symptoms.slice(0, 5).map((s) => ({
      key: 'symptom:' + s.topic,
      label: 'Lần báo ' + low(s.name),
      week: String(s.week.length),
      before: before.ok.length ? String(s.before.length) : '—',
      month: String(s.month.length),
      refs: refs(s.week),
      monthRefs: refs(s.month),
    })),
    ...[
      ['missed', 'Lần báo quên uống thuốc', 'open'],
      ['took', 'Lần báo đã uống thuốc', 'resolved'],
    ].map(([key, label, status]) => ({
      key,
      label,
      week: String(about(week.facts, 'adherence', status).length),
      before: before.ok.length ? String(about(before.facts, 'adherence', status).length) : '—',
      month: String(about(month.facts, 'adherence', status).length),
      refs: refs(about(week.facts, 'adherence', status)),
      monthRefs: refs(about(month.facts, 'adherence', status)),
    })),
    {
      key: 'bp',
      label: 'Huyết áp trung bình ghi nhận',
      week: bp.week ? bpText(bp.week) : 'Chưa có số đo',
      before: bp.before ? bpText(bp.before) : '—',
      month: bp.month ? bpText(bp.month) : 'Chưa có số đo',
      trend: shift.week?.to || null,
      monthTrend: shift.month?.to || null,
      refs: week.readings.map(readingRef),
      monthRefs: month.readings.map(readingRef),
    },
  ]
  const adherence = {
    week: doses(week),
    month: doses(month),
  }

  // 2. Nội dung bác sĩ cần xem xét. `phrase` đứng sau “người bệnh”, `clause` là một vế đủ chủ ngữ.
  // `hint` là bản không có con số và không có chữ do người khác gõ, chỉ bản này được gửi tới GenAI.
  const items = []
  const add = (item) => items.length < MAX_ITEMS && item.refs.length && items.push(item)
  for (const c of input.cases.filter((x) => x.priority === 0 && x.status !== 'closed')) {
    const call = calls.find((x) => x.id === c.callId)
    const turn = call ? call.turns.findIndex((t) => t.by === 'user' && t.text === c.quote) : -1
    add({
      id: 'case:' + c.id,
      tone: 'urgent',
      text: `Ca khẩn ${caseCode(c.id)} đang mở: ${c.issue}.`,
      clause: `có ca khẩn ${caseCode(c.id)} đang mở`,
      hint: 'có ca khẩn đang mở',
      refs: [
        ...(turn >= 0
          ? [turnRef({ callId: call.id, turn: turn + 1, quote: c.quote, at: c.created })]
          : []),
        { type: 'case', caseId: c.id, quote: c.quote || '', at: c.created },
      ],
    })
  }
  for (const s of symptoms) {
    const n = s.week.length
    const name = low(s.name)
    const since = s.last.status === 'open' ? '' : s.last.status === 'improving' ? 'đã đỡ' : 'đã hết'
    if (n) {
      if (n === 1 && s.last.status === 'resolved') continue
      const tail = since ? `, lần gần nhất (${short(s.last.at)}) báo ${since}` : ''
      add({
        id: 'symptom:' + s.topic,
        tone: s.topic.startsWith('danger:') ? 'urgent' : n > 1 ? 'warn' : 'watch',
        text:
          (n > 1
            ? `${s.name} được báo trong ${n} cuộc gọi`
            : `${s.name} được báo ngày ${short(s.week[0].at)}`) +
          tail +
          '.',
        phrase:
          (n > 1 ? `báo ${name} trong ${n} cuộc gọi` : `báo ${name} một lần`) +
          (since ? `, lần gần nhất báo ${since}` : ''),
        hint: `báo ${known(s.topic) ? name : 'một triệu chứng'} (số lần)`,
        refs: refs(since ? [...s.week, s.last] : s.week),
      })
    } else if (s.last.status === 'open')
      add({
        id: 'symptom:' + s.topic,
        tone: 'watch',
        text: `${s.name} báo từ ${short(s.last.at)}, chưa có lần hỏi lại nào ghi nhận đã đỡ.`,
        phrase: `từng báo ${name} ngày ${short(s.last.at)} và chưa được ghi nhận là đã đỡ`,
        hint: `từng báo ${known(s.topic) ? name : 'một triệu chứng'}, chưa rõ đã đỡ`,
        refs: refs([s.last]),
      })
  }
  const missedDoses = about(week.facts, 'adherence')
  if (missedDoses.length) {
    const answers = adherence.week.took + adherence.week.missed
    add({
      id: 'adherence',
      tone: missedDoses.length > 1 ? 'warn' : 'watch',
      text: `Việc dùng thuốc theo đơn: báo quên uống ${missedDoses.length} lần trong ${answers} lần có trả lời về thuốc.`,
      phrase: `báo quên uống thuốc ${missedDoses.length} lần`,
      hint: 'báo quên uống thuốc (số lần)',
      refs: refs(missedDoses),
    })
  }
  const supply = month.facts.findLast((f) => f.topic === 'supply')
  if (supply?.status === 'open')
    add({
      id: 'supply',
      tone: 'watch',
      text: `Thuốc sắp hết theo lời người bệnh: ${low(supply.text)}.`,
      phrase: 'báo thuốc sắp hết',
      hint: 'báo thuốc sắp hết',
      refs: refs([supply]),
    })
  const high = week.readings.filter((r) => r.outside)
  if (high.length || shift.week?.to === 'up') {
    const top = week.readings.reduce((a, r) => (r.sys > a.sys ? r : a))
    const move =
      shift.week?.to === 'up'
        ? `trung bình ${bpText(bp.week)}, cao hơn 7 ngày trước đó ${shift.week.by} mmHg tâm thu`
        : ''
    const out = high.length
      ? `${high.length} trong ${week.readings.length} lần đo ngoài ngưỡng phác đồ, cao nhất ${bpText(top)}`
      : `cao nhất ${bpText(top)}`
    add({
      id: 'bp',
      tone: high.length ? 'warn' : 'watch',
      text: `Diễn biến huyết áp trong tuần: ${[move, out].filter(Boolean).join('; ')}.`,
      clause: move ? `huyết áp ${move}` : `huyết áp có ${out}`,
      hint: 'huyết áp trong tuần (kết quả so sánh)',
      refs: week.readings.map(readingRef),
    })
  }
  let streak = 0
  for (const c of month.calls.toReversed()) {
    if (c.outcome === 'ok') break
    if (c.outcome === 'missed') streak++
  }
  if (streak >= 2)
    add({
      id: 'contact',
      tone: 'watch',
      text: `Không nghe máy ${streak} lần liên tiếp, chưa có thông tin mới từ người bệnh.`,
      phrase: `không nghe máy ${streak} lần liên tiếp`,
      hint: 'không nghe máy (số lần) liên tiếp',
      refs: month.calls
        .filter((c) => c.outcome === 'missed')
        .slice(-streak)
        .map(callRef),
    })
  // Lý do nguy cơ mà các mục trên chưa nói tới, ví dụ gọi lại vẫn chưa được hỗ trợ.
  for (const f of current.factors.filter((x) => ['pending', 'unclear'].includes(x.key)))
    if (!items.some((x) => x.id === f.key))
      add({
        id: f.key,
        tone: 'warn',
        text: f.text + '.',
        clause:
          f.key === 'pending'
            ? 'người bệnh cho biết vẫn chưa được hỗ trợ'
            : 'có lời kể cần làm rõ thời điểm',
        hint:
          f.key === 'pending'
            ? 'người bệnh cho biết vẫn chưa được hỗ trợ'
            : 'có lời kể cần làm rõ thời điểm',
        refs: factorRefs(f, calls, readings),
      })

  // 3. Dòng thời gian 30 ngày.
  const opened = new Set([
    ...input.cases.map((c) => c.callId),
    ...input.calls.filter((c) => c.caseId).map((c) => c.id),
  ])
  const timeline = []
  const event = (at, kind, tone, text, list) =>
    timeline.push({ id: kind + ':' + at + ':' + timeline.length, at, kind, tone, text, refs: list })
  for (const c of month.calls) {
    const told = month.facts.filter((f) => f.callId === c.id && f.kind !== 'vital')
    if (c.outcome !== 'ok')
      event(
        c.created,
        'contact',
        'calm',
        { missed: 'Không nghe máy', failed: 'Chưa xác minh được người nghe' }[c.outcome] ||
          'Cuộc gọi dừng trước khi xác minh',
        [callRef(c)],
      )
    else if (!told.length)
      event(
        c.created,
        'call',
        'calm',
        opened.has(c.id) ? 'Trò chuyện được' : 'Trò chuyện được, không ghi nhận vấn đề mới',
        [callRef(c)],
      )
    for (const f of told) event(f.at, f.kind, toneOf(f), sayFact(f, facts), [turnRef(f)])
  }
  for (const list of Map.groupBy(month.readings, (r) => startOfDay(r.at)).values()) {
    const top = list.reduce((a, r) => (r.sys > a.sys ? r : a))
    event(
      top.at,
      'bp',
      list.some((r) => r.outside) ? 'warn' : 'calm',
      list.length > 1
        ? `Đo huyết áp ${list.length} lần, cao nhất ${bpText(top)}`
        : `Ghi nhận huyết áp ${bpText(top)}`,
      list.map(readingRef),
    )
  }
  for (const c of input.cases) {
    const ref = [{ type: 'case', caseId: c.id, quote: c.quote || '', at: c.created }]
    if (c.created >= from.month && c.created <= now)
      event(
        c.created,
        'case',
        c.priority === 0 ? 'urgent' : 'calm',
        `Mở ca ${caseCode(c.id)}: ${c.issue}`,
        ref,
      )
    if (c.status === 'closed' && c.closed >= from.month && c.closed <= now)
      event(c.closed, 'case', 'good', `Đóng ca ${caseCode(c.id)}: ${c.issue}`, ref)
  }
  risks.forEach((r, i) => {
    const old = risks[i - 1]
    if (!old || r.rank === null || old.rank === null || r.rank === old.rank) return
    const rose = r.rank > old.rank
    event(
      r.at,
      'risk',
      rose && r.rank >= 2 ? 'warn' : 'calm',
      `Mức nguy cơ ${rose ? 'tăng' : 'giảm'}: ${old.label} → ${r.label}`,
      r.factors
        .filter((f) => f.level === r.rank)
        .flatMap((f) => factorRefs(f, calls, readings))
        .slice(0, 4),
    )
  })
  timeline.sort((a, b) => a.at - b.at)
  // Đáng chú ý: điều người bệnh báo, số đo cao nhất trong tuần, lần báo đã đỡ.
  const peak =
    (shift.week?.to === 'up' || high.length) && Math.max(...week.readings.map((r) => r.sys))
  const notable = timeline
    .filter(
      (e) =>
        e.at >= from.week &&
        (['symptom', 'medicine'].includes(e.kind)
          ? e.tone !== 'calm'
          : e.kind === 'bp' && (e.tone !== 'calm' || e.refs.some((r) => r.sys === peak))),
    )
    .slice(-8)

  const chart = Array.from({ length: 30 }, (_, i) => {
    const at = from.month + i * DAY
    const own = within(month.facts, at, at + DAY)
    const dose = (status) => about(own, 'adherence', status).length
    const r = risks[i + 1]
    return {
      at,
      bp: average(within(month.readings, at, at + DAY)),
      risk: r.level,
      riskLabel: r.label,
      dose: dose('open') ? 'missed' : dose('resolved') ? 'took' : null,
      symptoms: [
        ...new Set(own.filter((f) => f.kind === 'symptom' && f.status === 'open').map(nameOf)),
      ],
    }
  })

  const base = [
    week.calls.length
      ? {
          id: 'calls',
          phrase: `trò chuyện được ${week.ok.length} trong ${week.calls.length} cuộc gọi`,
          hint: 'trò chuyện được (số lần) cuộc gọi',
          refs: week.calls.map(callRef),
        }
      : { id: 'calls', phrase: 'chưa có cuộc gọi nào', hint: 'chưa có cuộc gọi nào', refs: [] },
    {
      id: 'risk',
      clause:
        current.rank === null
          ? 'chưa đủ dữ liệu để xếp mức nguy cơ'
          : `mức nguy cơ là ${current.label}` +
            ({ up: ', tăng so với 7 ngày trước', down: ', giảm so với 7 ngày trước' }[risk.week] ||
              ''),
      hint: 'mức nguy cơ (mức hiện tại)',
      refs: current.factors
        .filter((f) => f.level === current.rank)
        .flatMap((f) => factorRefs(f, calls, readings))
        .slice(0, 6),
    },
  ]
  for (const item of items)
    item.sign = hash([item.text, item.refs.map((r) => [r.callId, r.turn, r.readingId, r.caseId])])
  const data = {
    at: now,
    from: from.week,
    talks: week.ok.length,
    risk,
    rows,
    adherence,
    items,
    base,
    notable,
  }
  return {
    ...data,
    // Chỉ đổi khi nội dung đổi, nên mở lại hồ sơ không sinh bản báo cáo mới.
    sign: hash([
      rows.map((r) => [r.key, r.week, r.month]),
      items.map((x) => x.sign),
      base.map((x) => x.phrase || x.clause),
    ]),
    timeline,
    chart,
    summary: composeTemplate(data),
  }
}
const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24)
const ratio = (s) => (s.calls.length ? `${s.ok.length}/${s.calls.length}` : 'Chưa gọi')
function nameOf(f) {
  return f.topic === 'worse' ? 'Khó chịu hơn trước' : up(f.text)
}
function doses(s) {
  const count = (status) =>
    s.facts.filter((f) => f.topic === 'adherence' && f.status === status).length
  const took = count('resolved')
  const missed = count('open')
  return { took, missed, silent: s.ok.length - took - missed }
}
function toneOf(f) {
  if (f.topic.startsWith('danger:') && f.status === 'open') return 'urgent'
  if (f.topic === 'adherence') return f.status === 'open' ? 'warn' : 'calm'
  if (['improving', 'resolved'].includes(f.status) && f.kind === 'symptom') return 'good'
  return f.status === 'open' && ['symptom', 'medicine'].includes(f.kind) ? 'warn' : 'calm'
}
function sayFact(f, facts) {
  const name = nameOf(f)
  if (f.kind === 'symptom') {
    if (f.status === 'improving') return `${name}: người bệnh báo đã đỡ`
    if (f.status === 'resolved') return `${name}: người bệnh báo đã hết`
    const again = facts.some(
      (x) => x.topic === f.topic && x.status === 'open' && x.at < f.at && x.at > f.at - 7 * DAY,
    )
    return `${again ? 'Tiếp tục báo' : 'Người bệnh báo'} ${low(name)}`
  }
  if (f.topic === 'adherence')
    return f.status === 'open'
      ? 'Người bệnh báo quên uống thuốc'
      : 'Người bệnh báo đã uống thuốc theo đơn'
  if (f.kind === 'instruction') return `Trả lời câu bác sĩ dặn: ${f.text}`
  return name
}

// ---- Viết thành câu ----
// Đoạn tổng hợp là danh sách mảnh chữ và mảnh nhận định { id, text }. Bấm vào nhận định là tới nguồn.
const factText = (f) => f.phrase || f.clause
function usable(data) {
  const edits = data.edits || {}
  return [...data.base, ...data.items].filter((f) => !edits[f.id])
}
export function composeTemplate(data) {
  const facts = usable(data)
  const token = (f) => ({ id: f.id, text: factText(f) })
  const list = (group) =>
    group.flatMap((f, i) => [...(i ? [i === group.length - 1 ? ' và ' : '; '] : []), token(f)])
  const calls = facts.find((f) => f.id === 'calls')
  const risk = facts.find((f) => f.id === 'risk')
  const said = facts.filter((f) => f.phrase && f !== calls)
  const rest = facts.filter((f) => f.clause && f !== risk)
  const out = ['Trong 7 ngày qua, hệ thống ', token(calls), '. ']
  if (said.length) out.push('Người bệnh ', ...list(said), '. ')
  if (rest.length) out.push('Ngoài ra, ', ...list(rest), '. ')
  // Chưa trò chuyện được thì không có thông tin, không được nói là không có vấn đề.
  if (!data.items.length && data.talks)
    out.push('Các cuộc gọi không ghi nhận nội dung cần xem xét. ')
  out.push('Hiện tại, ', token(risk), '.')
  return out
}
// Những chữ GenAI được phép viết quanh các nhận định. Không có chữ số, chữ phủ định, chữ chỉ
// nguyên nhân, tên bệnh hay động từ điều trị, nên câu nối không thể thêm hoặc đảo ý một nhận định.
const LINKING = new Set(
  `trong tuần qua vừa người bệnh ghi nhận đồng thời bên cạnh đó ngoài ra cùng với và các những
   nội dung bác sĩ xem xét đáng chú ý nổi bật tình hình hiện tại hiện theo lời kể về việc diễn biến
   hệ thống cũng còn phần là được thấy ở ghi thêm tổng quan chung gần đây cần`.split(/\s+/),
)
export function fillDraft(draft, facts) {
  if (typeof draft !== 'string' || draft.length > 900) return null
  const parts = draft
    .normalize('NFC')
    .trim()
    .split(/\{(f\d+)\}/)
  const used = []
  const out = []
  for (const [i, part] of parts.entries()) {
    if (i % 2) {
      const fact = facts[Number(part.slice(1)) - 1]
      if (!fact || used.includes(fact)) return null
      used.push(fact)
      out.push({ id: fact.id, text: factText(fact) })
      continue
    }
    if (/[^\p{L}\s,.;:]/u.test(part)) return null
    const words = part.toLowerCase().match(/\p{L}+/gu) || []
    if (!words.every((w) => LINKING.has(w))) return null
    if (part) out.push(part)
  }
  return used.length === facts.length ? out : null
}
export async function writeSummary(data, generate) {
  const local = { mode: 'template', summary: composeTemplate(data) }
  if (!generate) return local
  const facts = usable(data)
  try {
    const draft = await generate({
      schemaName: 'patient_summary',
      maxTokens: 400,
      timeout: 8000,
      schema: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
        additionalProperties: false,
      },
      messages: [
        {
          role: 'system',
          content:
            'Viết đoạn tổng hợp 2 đến 4 câu tiếng Việt cho bác sĩ bằng cách nối các nhận định có sẵn. ' +
            'Chèn mỗi nhận định đúng một lần bằng mã trong ngoặc nhọn, ví dụ {f1}, và dùng đủ mọi mã. ' +
            'Không tự viết con số, nguyên nhân, chẩn đoán, tên thuốc hay lời khuyên. ' +
            'Ngoài các mã chỉ dùng những từ sau: ' +
            [...LINKING].join(' ') +
            '. Trả JSON có trường text.',
        },
        {
          role: 'user',
          content: JSON.stringify(facts.map((f, i) => ({ ma: `f${i + 1}`, y: f.hint }))),
        },
      ],
    })
    const summary = fillDraft(draft?.text, facts)
    return summary ? { mode: 'vnpt', summary } : local
  } catch {
    return local
  }
}

// ---- Báo cáo đầu ngày ----
const REASONS = {
  danger: 'Dấu hiệu khẩn',
  vitals: 'Huyết áp ngoài ngưỡng',
  contact: 'Không nghe máy',
  pending: 'Báo chưa được hỗ trợ',
  unclear: 'Lời kể cần làm rõ',
  many: 'Nhiều dấu hiệu cùng lúc',
}
const reasonKey = (f) => (f.key?.startsWith('danger') ? 'danger' : f.key)
// Nhận danh sách mức nguy cơ đã tính sẵn, trả về ai cần xem trước và vì sao.
export function buildBriefing(all, people, now = Date.now()) {
  const today = startOfDay(now)
  const urgent = people.filter((r) => r.rank >= 2)
  const groups = new Map()
  for (const r of urgent)
    for (const key of new Set(r.factors.filter((f) => f.level >= 1).map(reasonKey))) {
      const label = REASONS[key] || known(key)?.label
      if (label) groups.set(key, { key, label, people: (groups.get(key)?.people || 0) + 1 })
    }
  const seen = new Map(
    all(
      "SELECT person,max(reviewed) AS at FROM patient_reports WHERE status='confirmed' AND reviewed>=? GROUP BY person",
      today,
    ).map((r) => [r.person, r.at]),
  )
  const items = urgent.map((r) => ({
    personId: r.personId,
    level: r.level,
    label: r.label,
    direction: r.direction,
    openCase: r.openCase,
    reasons: r.factors
      .filter((f) => f.level >= 1)
      .slice(0, 3)
      .map((f) => f.text),
    reviewed: seen.get(r.personId) || null,
  }))
  const night = all(
    `SELECT count(*) AS calls,count(CASE WHEN phase='missed' THEN 1 END) AS missed FROM calls WHERE created>=? AND created<=?`,
    now - DAY,
    now,
  )[0]
  return {
    day: today,
    at: now,
    total: items.length,
    urgent: urgent.filter((r) => r.rank === 3).length,
    rising: urgent.filter((r) => r.direction === 'up').length,
    waiting: items.filter((r) => !r.reviewed).length,
    unknown: people.filter((r) => r.rank === null).length,
    all: people.length,
    calls: night.calls,
    missed: night.missed,
    reasons: [...groups.values()].sort(
      (a, b) => b.people - a.people || a.label.localeCompare(b.label, 'vi'),
    ),
    // Chưa xem đứng trước, giữ thứ tự ưu tiên của bảng nguy cơ.
    items: [...items.filter((r) => !r.reviewed), ...items.filter((r) => r.reviewed)],
  }
}

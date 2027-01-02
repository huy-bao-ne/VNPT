import { historyWindow } from './clinical/longitudinal.js'
import { analytics } from './analytics.js'
import { doctors, journal } from './case-work.js'
import { hospital } from './hospital.js'
import { readBoard, sharedMemory } from './clinical/board.js'
import { readMemory } from './clinical/memory.js'
import { readStyle } from './clinical/talk-style.js'
import { wellnessView } from './clinical/wellness.js'
import {
  describeMedication,
  summarizeDailyCalls,
  buildAiAssessment,
  buildLongitudinalHistory,
} from './medications.js'
import { PROFILES_60 } from '../datasets/profiles-60.js'
// Lớp truy vấn chỉ đọc (R1 Views): cung cấp dữ liệu phân trang bảng ca, hồ sơ tách kho D1/D2,
// lịch gọi S1, phác đồ C4, kho ghi âm mã hóa D3 và thống kê tích hợp hệ sinh thái VNPT.
import { normalize } from './dialogue.js'
import { analyzeReadings, estimateMedication } from './cusum.js'
import { buildSummary, verifySummary } from './summary.js'
import { scheduleReader } from './clinical/schedule-reader.js'
import { RISK_LEVELS, classifyRisk, directionOf, riskCriteria, riskTrend } from './clinical/risk.js'
import { readRiskInputs } from './clinical/risk-data.js'
import {
  MONITOR_SETTINGS,
  REASONS,
  lastWords,
  micLabel,
  monitorSettings,
} from './clinical/call-monitor.js'
import { lookup } from './knowledge.js'
import { summarizeTurns } from './observability/turns.js'
import { buildBriefing, readReport, startOfDay } from './clinical/report.js'

// Những việc ghi kèm số đo, đơn thuốc hoặc lý do đóng ca trong nhật ký kiểm toán.
import { POLICY } from './security/retention.js'
import { medicineViews } from './clinical/medicine-store.js'

const RETENTION = POLICY.map(({ sql, ...rule }) => rule)
const CLINICAL_AUDITS = new Set([
  'close_case',
  'ingest_vitals',
  'wellness_create',
  'wellness_correct',
  'wellness_request',
  'offline_prescription_confirm',
  'vnpt_smartreader_sync',
])
const HIDDEN_DETAIL = 'Nội dung lâm sàng chỉ hiển thị cho bác sĩ.'

export function createViews(db, clock = Date.now) {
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

  const caseFields = `cases.*,
    (SELECT note FROM events WHERE caseId=cases.id AND action='review_due' ORDER BY id DESC LIMIT 1) AS "reviewAt",
    COALESCE((SELECT note FROM events WHERE caseId=cases.id AND action IN ('assign','refer') ORDER BY id DESC LIMIT 1),
    (SELECT actor FROM audit_log WHERE target='CA-' || cases.id AND action='take_case' ORDER BY id DESC LIMIT 1)) AS owner,
    (SELECT action FROM events WHERE caseId=cases.id AND action IN ('manual','confirm') ORDER BY id DESC LIMIT 1) AS resolution`

  function attachSummary(item) {
    if (!item?.callId) return item
    const rawCall = one('SELECT id,phase,parent,turns FROM calls WHERE id=?', item.callId)
    if (!rawCall) return item
    const parsed = { ...rawCall, turns: JSON.parse(rawCall.turns) }
    const summary = buildSummary(parsed, item)
    const clip = one(
      'SELECT c.clipId,c.origin,c.algorithm,c.encryptedBytes,k.destroyedAt FROM d3_clips c LEFT JOIN d3_keys k ON k.clipId=c.clipId WHERE c.caseId=? ORDER BY c.createdAt DESC LIMIT 1',
      item.id,
    )
    return {
      ...item,
      summary,
      summaryVerified: verifySummary(parsed, summary).valid,
      audioClip: clip || null,
    }
  }

  function timeline(id) {
    const item = one(`SELECT ${caseFields} FROM cases WHERE id=?`, id)
    if (!item) throw Object.assign(Error('Không tìm thấy ca'), { status: 404 })
    const enriched = attachSummary(item)
    return {
      item: enriched,
      contact: contact(item),
      person: getPerson(item.person),
      events: all('SELECT * FROM events WHERE caseId=? ORDER BY id DESC LIMIT 100', id),
      notifications: all(
        'SELECT * FROM notifications WHERE caseId=? ORDER BY id DESC LIMIT 20',
        id,
      ),
    }
  }

  function openPerson(id) {
    const person = getPerson(id)
    if (!person) throw Object.assign(Error('Không tìm thấy hồ sơ'), { status: 404 })
    if (person.mode === 'erased')
      throw Object.assign(Error('Hồ sơ này đã xóa theo yêu cầu của người bệnh.'), { status: 410 })
    return person
  }

  function profile(id, offset = 0) {
    const person = openPerson(id)
    const d1 = one('SELECT * FROM d1_identity WHERE id=?', id)
    const d2 = person.pseudoId
      ? one('SELECT * FROM d2_clinical WHERE pseudoId=?', person.pseudoId)
      : null
    const proto = one(
      'SELECT * FROM clinical_protocols WHERE code=?',
      person.protocol || 'THA-v2.1',
    )
    const customLimits = proto
      ? {
          cusumH: proto.cusumH,
          safeSys: [proto.safeSysMin, proto.safeSysMax],
          alertSys: [proto.alertSysMin, proto.alertSysMax],
          urgentSys: [proto.urgentSysMin, proto.urgentSysMax],
        }
      : {}
    const series = all(
      'SELECT id,at,sys,dia,pulse,weight,source,callId FROM readings WHERE person=? ORDER BY at,id',
      id,
    )
    const visitNow = clock()
    const week = 7 * 86400000
    const visitWeeks = Array.from({ length: 4 }, (_, i) => ({
      from: visitNow - (4 - i) * week,
      to: visitNow - (3 - i) * week,
      readings: 0,
      sys: 0,
      dia: 0,
      calls: 0,
      missed: 0,
      opened: 0,
      urgent: 0,
    }))
    for (const r of series) {
      if (r.at > visitNow || r.at <= visitNow - 4 * week || r.sys == null || r.dia == null) continue
      const w = visitWeeks[3 - Math.floor((visitNow - r.at) / week)]
      w.readings++
      w.sys += Number(r.sys)
      w.dia += Number(r.dia)
    }
    for (const w of visitWeeks) {
      if (w.readings) {
        w.sys = Math.round(w.sys / w.readings)
        w.dia = Math.round(w.dia / w.readings)
      }
      const activity = one(
        `SELECT count(*) AS calls,count(CASE WHEN phase='missed' THEN 1 END) AS missed FROM calls WHERE person=? AND created>? AND created<=?`,
        id,
        w.from,
        w.to,
      )
      const issues = one(
        `SELECT count(*) AS opened,count(CASE WHEN priority=0 THEN 1 END) AS urgent FROM cases WHERE person=? AND created>? AND created<=?`,
        id,
        w.from,
        w.to,
      )
      Object.assign(w, activity, issues)
    }
    const resetAfter = one('SELECT after_id FROM baseline_resets WHERE person=?', id)?.after_id || 0
    const lastAnswered =
      one(
        "SELECT max(id) m FROM calls WHERE person=? AND phase NOT IN ('missed','verify','ended')",
        id,
      )?.m || 0
    const missedStreak = count("calls WHERE person=? AND id>? AND phase='missed'", id, lastAnswered)
    const recentCalls = all(
      'SELECT id,created,phase,parent,turns FROM calls WHERE person=? ORDER BY id DESC LIMIT 14',
      id,
    )
    const personCases = all(
      'SELECT * FROM cases WHERE person=? ORDER BY id DESC LIMIT 20 OFFSET ?',
      id,
      offset,
    )
    const casesByCallId = new Map(
      all(
        `SELECT id,callId,issue,priority,status FROM cases WHERE person=? AND callId IS NOT NULL
         UNION ALL SELECT c.id,l.callId,c.issue,c.priority,c.status FROM case_calls l
         JOIN cases c ON c.id=l.caseId WHERE c.person=?`,
        id,
        id,
      ).map((row) => [row.callId, row]),
    )
    // Lịch sử khám 12 tháng là dữ liệu dựng cho hồ sơ mẫu, hồ sơ bác sĩ tự thêm thì để trống.
    const sample = PROFILES_60.find((x) => x.id === person.id && x.name === person.name)
    const icd10 = sample?.icd10 || null
    const enrichedPerson = { ...person, icd10 }
    const vitals = analyzeReadings(
      series.filter((r) => r.id > resetAfter),
      customLimits,
    )
    const medication = estimateMedication(person)
    const medicationDetail = describeMedication(person)
    const callHistory = summarizeDailyCalls(recentCalls, casesByCallId, person)
    const latestOpenCase = personCases.find((c) => c.status !== 'closed') || personCases[0] || null
    const history12m = sample
      ? buildLongitudinalHistory({
          person: enrichedPerson,
          medicationDetail,
          cases: personCases,
          vitals,
        })
      : null
    return {
      person: enrichedPerson,
      journal: journal(all, id),
      visitWeeks,
      separatedStores: { d1, d2 },
      wellness: wellnessView(db, id, proto?.cusumH),
      protocol: proto ? { ...proto, questions: JSON.parse(proto.questions) } : null,
      vitals,
      readings: series.slice(-28),
      medication,
      medicationDetail,
      callHistory,
      history12m,
      aiAssessment: buildAiAssessment({
        person: enrichedPerson,
        vitals,
        medication,
        callHistory,
        currentCase: latestOpenCase,
      }),
      risk: personRisk(enrichedPerson),
      memory: { ...readMemory(all, id), style: readStyle(all, id) },
      board: readBoard({ one, all }, person, clock()),
      report: report(id),
      missedStreak,
      cases: personCases,
      total: count('cases WHERE person=?', id),
    }
  }

  const reportRow = (r) => r && { ...r, data: JSON.parse(r.data) }
  // Số liệu luôn tính mới. `saved` là bản gần nhất bác sĩ có thể xác nhận, `history` là các bản cũ.
  function report(id) {
    const current = readReport(all, id, clock())
    return {
      current,
      saved:
        reportRow(
          one('SELECT * FROM patient_reports WHERE person=? ORDER BY id DESC LIMIT 1', id),
        ) || null,
      history: all(
        'SELECT id,at,mode,status,actor,reviewed,note FROM patient_reports WHERE person=? ORDER BY id DESC LIMIT 30',
        id,
      ),
      log: all('SELECT * FROM report_log WHERE person=? ORDER BY id DESC LIMIT 60', id),
    }
  }
  function reportDraft(id) {
    const current = readReport(all, id, clock())
    if (!current) throw Object.assign(Error('Không tìm thấy hồ sơ'), { status: 404 })
    const last = one(
      'SELECT id,sign FROM patient_reports WHERE person=? ORDER BY id DESC LIMIT 1',
      id,
    )
    return { ...current, savedId: last?.sign === current.sign ? last.id : null }
  }
  function reportVersion(person, id) {
    const row = reportRow(one('SELECT * FROM patient_reports WHERE id=? AND person=?', id, person))
    if (!row) throw Object.assign(Error('Không tìm thấy báo cáo'), { status: 404 })
    return { ...row, log: all('SELECT * FROM report_log WHERE report=? ORDER BY id DESC', id) }
  }
  // Ai cần xem trước hôm nay, xếp theo đúng thứ tự của bảng nguy cơ.
  function briefing(limit = 0, risk = riskBoard()) {
    const list = [...risk.queue, ...[...risk.people.values()].filter((r) => !(r.rank >= 2))]
    const out = buildBriefing(all, list, clock())
    const morning = one('SELECT at,data FROM daily_briefings WHERE day=?', out.day)
    const count = (r) => r && { at: r.at, total: JSON.parse(r.data).total }
    const items = limit ? out.items.slice(0, limit) : out.items
    const names = new Map(list.map((r) => [r.personId, r.name]))
    return {
      ...out,
      items: items.map((r) => ({ ...r, name: names.get(r.personId) })),
      morning: count(morning) || null,
      yesterday:
        count(
          one('SELECT at,data FROM daily_briefings WHERE day<? ORDER BY day DESC LIMIT 1', out.day),
        ) || null,
    }
  }
  function briefingSaved() {
    return Boolean(one('SELECT day FROM daily_briefings WHERE day=?', startOfDay(clock())))
  }
  function briefingHistory() {
    const names = new Map(all('SELECT id,name FROM people').map((p) => [p.id, p.name]))
    return all('SELECT data FROM daily_briefings ORDER BY day DESC LIMIT 14').map((r) => {
      const b = JSON.parse(r.data)
      return { ...b, items: b.items.map((x) => ({ ...x, name: names.get(x.personId) })) }
    })
  }

  // Người có cuộc gọi, ca hoặc số đo mới kể từ lần tính trước. Mốc lùi lại một đoạn vì
  // PostgreSQL có thể ghi xong mã nhỏ sau mã lớn.
  function riskMarks() {
    return {
      call: one('SELECT max(id) AS n FROM calls').n || 0,
      event: one('SELECT max(id) AS n FROM events').n || 0,
      reading: one('SELECT max(id) AS n FROM readings').n || 0,
      setup: JSON.stringify([
        all('SELECT * FROM clinical_protocols ORDER BY code'),
        all('SELECT person,after_id FROM baseline_resets ORDER BY person'),
        // Nhận đơn thuốc mới có thể đổi bệnh nền trong hồ sơ.
        one("SELECT max(id) AS n FROM vnpt_logs WHERE action='ocr_prescription'").n,
        // Người vừa được xóa theo yêu cầu phải rời bảng ngay nên tính lại từ đầu.
        count("people WHERE mode='erased'"),
      ]),
    }
  }
  function riskTouched(marks) {
    return all(
      `SELECT person FROM calls WHERE id>? OR created>?
       UNION SELECT c.person FROM events e JOIN cases c ON c.id=e.caseId WHERE e.id>?
       UNION SELECT person FROM readings WHERE id>?`,
      marks.call - 50,
      clock() - 1800000,
      marks.event - 50,
      marks.reading - 50,
    ).map((r) => r.person)
  }

  let board
  function riskBoard() {
    const rev = revision()
    const fresh = board && board.expires > clock()
    if (fresh && board.rev === rev) return board
    // Chỉ tính lại người vừa thay đổi. Mỗi 5 phút tính lại tất cả vì mức còn đổi theo thời gian.
    const marks = riskMarks()
    const touched = fresh && board.marks.setup === marks.setup ? riskTouched(board.marks) : null
    const people = touched ? board.people : new Map()
    for (const [id, input] of touched?.length === 0 ? [] : readRiskInputs(all, touched, clock())) {
      const today = classifyRisk(input)
      const before = classifyRisk({ ...input, now: input.now - 86400000 })
      people.set(id, {
        personId: id,
        name: input.person.name,
        condition: input.person.condition,
        ...today,
        direction: directionOf(today.rank, before.rank),
      })
    }
    const list = [...people.values()]
    const counts = Object.fromEntries(
      [...RISK_LEVELS.map((l) => l.key), 'unknown'].map((key) => [
        key,
        list.filter((r) => r.level === key).length,
      ]),
    )
    board = {
      rev,
      marks,
      expires: touched ? board.expires : clock() + 300000,
      people,
      counts,
      rising: list.filter((r) => r.direction === 'up' && r.rank >= 1).length,
      // Người cần can thiệp mà chưa có ca đứng trước, vì chưa ai được phân công.
      queue: list
        .filter((r) => r.rank >= 2)
        .sort(
          (a, b) =>
            b.rank - a.rank ||
            Number(Boolean(a.openCase)) - Number(Boolean(b.openCase)) ||
            Number(b.direction === 'up') - Number(a.direction === 'up') ||
            b.factors.length - a.factors.length ||
            a.personId - b.personId,
        ),
    }
    return board
  }
  function personRisk(person) {
    const input = readRiskInputs(all, [person.id], clock()).get(person.id)
    const reference = person.icd10 ? lookup(person.icd10).source : null
    return {
      ...classifyRisk(input),
      trend: riskTrend(input),
      reference: reference || null,
      history: riskHistory(person.id),
      tasks: all(
        "SELECT id,kind,status,due,reason FROM risk_tasks WHERE person=? AND status IN ('open','proposed','accepted')",
        person.id,
      ),
    }
  }
  // Mức đã đổi, hệ thống đã làm gì, rồi bác sĩ xử lý ca ra sao, xếp chung theo thời gian.
  function riskHistory(id) {
    return all(
      `SELECT at,action,note,caseId,before_level,after_level,reason,source FROM risk_log WHERE person=?
       UNION ALL
       SELECT e.at,e.action,e.note,e.caseId,NULL,NULL,NULL,NULL FROM events e JOIN cases c ON c.id=e.caseId
       WHERE c.person=? AND (e.action LIKE 'call\\_%' ESCAPE '\\' OR e.action IN ('raise','repeat','ack','take','backup','dispatch_115','manual','confirm','response_timeout'))
       ORDER BY at DESC LIMIT 30`,
      id,
      id,
    ).map((r) => ({
      ...r,
      before_level: undefined,
      after_level: undefined,
      from: r.before_level,
      to: r.after_level,
    }))
  }
  const callbackOf = (where, ...args) => {
    const c = one(
      `SELECT id,status,attempts,due,updated,urgent,ring FROM callbacks WHERE ${where} ORDER BY id DESC LIMIT 1`,
      ...args,
    )
    return c ? { ...c, max: settings().callbackMax } : null
  }
  const settings = () => monitorSettings(all('SELECT key,value FROM clinical_config'))
  // Tình trạng liên lạc gần nhất với người bệnh của một ca. Ca không có cuộc gọi được giám sát thì để trống.
  function contact(c) {
    const watches = all('SELECT * FROM call_watch WHERE caseId=? ORDER BY callId DESC', c.id)
    if (!watches.length) return null
    const w = watches[0]
    const lost = watches.find((x) => x.lost)
    const from = lost || w
    const call = one('SELECT turns FROM calls WHERE id=?', from.callId)
    return {
      callId: w.callId,
      status: w.status,
      lostAt: lost?.lost || null,
      reason: lost ? REASONS[lost.reason] || REASONS.offline : null,
      words: from.words || lastWords(JSON.parse(call.turns)) || c.quote,
      mic: micLabel(w.mic),
      micOk: ['on', 'unused'].includes(w.mic),
      seen: w.seen,
      callback: callbackOf('caseId=?', c.id),
      history: all(
        `SELECT at,action,note FROM events WHERE caseId=? AND (action LIKE 'call\\_%' ESCAPE '\\'
         OR action IN ('open','alert','raise','repeat','backup','ack','take','manual','confirm'))
         ORDER BY id DESC LIMIT 30`,
        c.id,
      ),
    }
  }
  // Hàng đợi gọi lại sau khi cuộc gọi bị gián đoạn.
  function callbackQueue() {
    const open = "status IN ('queued','ringing')"
    return {
      total: count('callbacks WHERE ' + open),
      items: all(
        `SELECT b.id,b.person,b.caseId,b.reason,b.urgent,b.status,b.attempts,b.due,p.name
         FROM callbacks b JOIN people p ON p.id=b.person WHERE b.${open}
         ORDER BY b.urgent DESC,b.due LIMIT 4`,
      ).map((c) => ({ ...c, reason: REASONS[c.reason] })),
    }
  }

  // Ca khẩn chưa ai tiếp nhận, kèm mốc sẽ chuyển người trực dự phòng.
  function alerts() {
    const cfg = Object.fromEntries(
      all(
        "SELECT key,value FROM clinical_config WHERE key IN ('backupEscalateSec','backupDoctor')",
      ).map((r) => [r.key, r.value]),
    )
    const wait = (Number(cfg.backupEscalateSec) || 45) * 1000
    const last = (action) =>
      `(SELECT max(at) FROM events e WHERE e.caseId=c.id AND e.action='${action}')`
    return {
      now: Date.now(),
      backupDoctor: cfg.backupDoctor || 'người trực dự phòng',
      total: count("cases WHERE priority=0 AND status='new'"),
      items: all(
        `SELECT c.id,c.person,c.issue,c.created,p.name,${last('raise')} AS raised,
         ${last('backup')} AS backup,${last('ack')} AS ack
         FROM cases c JOIN people p ON p.id=c.person WHERE c.priority=0 AND c.status='new'
         ORDER BY (SELECT count(*) FROM call_watch w WHERE w.caseId=c.id AND w.status='lost') DESC,
         c.deadline,c.id LIMIT 5`,
      ).map(({ raised, ...c }) => {
        const since = raised || c.created
        const w = one(
          "SELECT lost,reason FROM call_watch WHERE caseId=? AND status='lost' ORDER BY callId DESC LIMIT 1",
          c.id,
        )
        return {
          ...c,
          lostAt: w?.lost || null,
          lostWhy: w ? REASONS[w.reason] : null,
          callback: w ? callbackOf('caseId=?', c.id) : null,
          since,
          backupAt: since + wait,
          backup: c.backup >= since,
          ack: c.ack >= since,
        }
      }),
      // Mất liên lạc trong 10 phút qua ở mọi ca còn mở, kể cả ca bác sĩ đã nhận.
      lost: all(
        `SELECT w.callId,w.caseId,w.lost,w.reason,p.name FROM call_watch w
         JOIN people p ON p.id=w.person JOIN cases c ON c.id=w.caseId
         WHERE w.status='lost' AND w.lost>? AND c.status!='closed' ORDER BY w.lost DESC LIMIT 5`,
        Date.now() - 600000,
      ).map((w) => ({ ...w, reason: REASONS[w.reason] })),
    }
  }
  // Việc hệ thống đã làm và đề xuất đang chờ bác sĩ trên trang tổng quan.
  function riskWork() {
    const tasks = (kind, status) => count('risk_tasks WHERE kind=? AND status=?', kind, status)
    return {
      proposed: tasks('checkin', 'proposed'),
      planned: tasks('checkin', 'accepted'),
      collect: tasks('collect', 'open'),
      callbacks: callbackQueue(),
      proposals: all(
        `SELECT t.id,t.person,t.due,t.reason,p.name FROM risk_tasks t JOIN people p ON p.id=t.person
         WHERE t.kind='checkin' AND t.status='proposed' ORDER BY t.due,t.id LIMIT 3`,
      ),
      log: all(
        `SELECT l.id,l.person,l.at,l.after_level AS level,l.note,l.caseId,p.name FROM risk_log l
         JOIN people p ON p.id=l.person WHERE l.source!='ghi nhận lần đầu' OR l.after_level NOT IN ('unknown','stable')
         ORDER BY l.id DESC LIMIT 5`,
      ),
    }
  }

  function governance() {
    const protocols = all('SELECT * FROM clinical_protocols ORDER BY code').map((r) => ({
      ...r,
      questions: JSON.parse(r.questions || '[]'),
    }))
    const roster = Object.fromEntries(
      all('SELECT key,value FROM clinical_config').map((r) => [r.key, r.value]),
    )
    const values = settings()
    const monitor = Object.entries(MONITOR_SETTINGS).map(([key, [, min, max, label]]) => ({
      key,
      label,
      min,
      max,
      value: values[key],
    }))
    return { protocols, roster, monitor, risk: riskCriteria() }
  }

  function vault() {
    const clips = all(
      `SELECT c.*, k.destroyedAt
       FROM d3_clips c
       LEFT JOIN d3_keys k ON k.clipId=c.clipId
       ORDER BY c.createdAt DESC, c.clipId DESC
       LIMIT 30`,
    )
    // Trang này dành cho quản trị viên nên giữ dấu vết ai làm gì, ẩn nội dung lâm sàng.
    const audits = all('SELECT * FROM audit_log ORDER BY id DESC LIMIT 35').map((a) =>
      CLINICAL_AUDITS.has(a.action) ? { ...a, detail: HIDDEN_DETAIL } : a,
    )
    const outboxStats = {
      pending: count("outbox WHERE status='pending'"),
      dispatched: count("outbox WHERE status='dispatched'"),
    }
    const storeCounts = {
      d1Records: count('d1_identity'),
      d2Records: count('d2_clinical'),
      d3Clips: count('d3_clips'),
      d3ActiveKeys: count('d3_keys WHERE destroyedAt IS NULL'),
      d3ShreddedKeys: count('d3_keys WHERE destroyedAt IS NOT NULL'),
      notifications: count('notifications'),
      audits: count('audit_log'),
    }
    return { clips, audits, outboxStats, storeCounts, retention: RETENTION }
  }

  function vnptOverview() {
    const brandRow = one("SELECT value FROM clinical_config WHERE key='voiceBrandname'")
    const facilityRow = one("SELECT value FROM clinical_config WHERE key='facilityName'")
    const logs = all('SELECT * FROM vnpt_logs ORDER BY id DESC LIMIT 30').map((l) =>
      l.action === 'ocr_prescription' ? { ...l, detail: HIDDEN_DETAIL } : l,
    )
    const counts = {
      hisSyncs: count("vnpt_logs WHERE service='VNPT HIS'"),
      smartReaderScans: count("vnpt_logs WHERE action='ocr_prescription'"),
      vnCallbotRuns: count("vnpt_logs WHERE service='VNPT vnCallbot'"),
      d3Clips: count('d3_clips'),
      profiles: count('d2_clinical'),
    }
    const recentCases = all(
      'SELECT id,person,issue,priority,status,created FROM cases WHERE callId IS NOT NULL ORDER BY id DESC LIMIT 8',
    ).map((c) => ({ ...c, personName: getPerson(c.person)?.name || '' }))
    return {
      voiceBrandname: brandRow?.value || 'BV_NGOAITRU',
      facilityName: facilityRow?.value || 'Phòng khám Ngoại trú',
      logs,
      counts,
      recentCases,
    }
  }

  // Gói giám sát cho quản trị viên: chỉ số tổng hợp, không có tên, lời kể hay mã ca của người bệnh.
  function systemState() {
    const full = snapshot({ page: 'home' })
    const { humanHandoff, ...operations } = full.operations
    const { aiReview, ...triage } = full.triage
    return {
      now: full.now,
      revision: full.revision,
      values: full.values,
      urgent: { total: full.urgent.total, waiting: full.urgent.waiting },
      triage: { ...triage, aiReview: { pending: aiReview.pending } },
      operations,
      risk: { counts: full.risk.counts, rising: full.risk.rising },
      voiceBrandname: full.voiceBrandname,
      systemEvents: all(
        `SELECT id,at,actor,action,detail FROM audit_log WHERE action IN
         ('staff_boost','update_oncall_roster','approve_protocol_c4','crypto_shred_c3',
          'auto_shred_expired_c3','live_health_check','pull_appointments','dispatch_campaign')
         ORDER BY id DESC LIMIT 6`,
      ),
      current: 1,
    }
  }

  const trends = new Map()
  function dashboard(risk, unit) {
    const now = clock()
    const cached = trends.get(unit)
    if (cached?.risk === risk && startOfDay(cached.at) === startOfDay(now)) return cached.value
    // Phần tổng hợp phụ không được chặn hàng đợi ca trực.
    try {
      const value = hospital(all, risk, now, unit)
      trends.set(unit, { at: now, risk, value })
      return value
    } catch {
      console.warn('Không tổng hợp được thống kê bệnh viện.')
      return null
    }
  }

  function snapshot(params = {}) {
    const page = params.page,
      filter = params.filter || 'open',
      q = normalize((params.q || '').slice(0, 80))
    // Điện thoại chỉ cần hồ sơ mẫu và phiên đang hoạt động của người đang chọn.
    if (page === 'phone') {
      const people = all("SELECT id,name,year FROM people WHERE mode!='erased' ORDER BY id")
      const person = people.find((p) => p.id === Number(params.person)) || people[0]
      const calls = person
        ? all(
            "SELECT id,person,created,phase,parent,(SELECT max(b.id) FROM callbacks b WHERE b.ring=calls.id) AS callback FROM calls WHERE person=? AND phase IN ('verify','ask','clarify','follow','count','callback') ORDER BY id DESC LIMIT 1",
            person.id,
          )
        : []
      const latest =
        person &&
        one('SELECT id,phase FROM calls WHERE person=? ORDER BY id DESC LIMIT 1', person.id)
      const sample =
        params.agenda === true &&
        person &&
        PROFILES_60.find((p) => p.id === person.id && p.name === person.name)
      return {
        agenda: sample
          ? {
              person: sample.id,
              med: sample.med,
              schedule: describeMedication(sample).dosageText,
              days: sample.days,
              calls: all(
                'SELECT created,phase FROM calls WHERE person=? ORDER BY id DESC LIMIT 10',
                person.id,
              ),
            }
          : undefined,
        people,
        calls,
        missedId: latest?.phase === 'missed' ? latest.id : null,
        monitor: settings(),
        revision: revision(),
        voiceBrandname: one("SELECT value FROM clinical_config WHERE key='voiceBrandname'")?.value,
      }
    }
    // Trang lịch sử không hiển thị nguy cơ nên bỏ qua bước tính.
    const risk = page === 'history' ? null : riskBoard()
    if (page === 'analytics')
      return { groups: analytics(all, risk, params.from, params.until, clock()) }
    const table = page === 'history' ? 'calls' : page === 'people' ? 'people' : 'cases'
    const args = [],
      where = []
    let order = 'id DESC',
      fields = '*'
    if (table === 'cases') {
      fields = caseFields
      if (['new', 'taken', 'closed'].includes(filter)) {
        where.push('status=?')
        args.push(filter)
      } else where.push("status!='closed'")
      if (['0', '1', '2'].includes(params.level)) {
        where.push('priority=?')
        args.push(+params.level)
      } else if (params.level === 'clinical') {
        where.push('priority IN (0,1)')
      }
      order =
        filter === 'closed'
          ? 'closed DESC,id DESC'
          : "priority,CASE WHEN status='new' THEN 0 ELSE 1 END,deadline,id"
    } else if (table === 'calls') fields = 'id,person,created,phase,parent'
    else {
      order = 'id'
      fields =
        "*,(SELECT count(*) FROM cases WHERE person=people.id AND status!='closed') AS opened"
      if (risk && Object.hasOwn(risk.counts, params.risk || '')) {
        const ids = [...risk.people.values()].filter((r) => r.level === params.risk)
        where.push('id IN (' + (ids.map((r) => Number(r.personId)).join(',') || '0') + ')')
      }
    }
    if (
      params.period === '24h' &&
      (table === 'calls' || (table === 'cases' && filter === 'closed'))
    ) {
      where.push(table === 'calls' ? 'created>?' : 'closed>?')
      args.push(Date.now() - 86400000)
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
    if (table === 'people') where.push("mode!='erased'")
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
    const roster =
      table === 'people'
        ? list
        : all("SELECT * FROM people WHERE mode!='erased' ORDER BY id LIMIT 20")
    const peopleMap = new Map(roster.map((p) => [p.id, p]))
    for (const c of [...cases, ...calls])
      if (!peopleMap.has(c.person)) peopleMap.set(c.person, getPerson(c.person))
    // Toàn ca trực, độc lập với bộ lọc, từ khóa và phân trang của hàng đợi.
    const urgent =
      one(`SELECT count(*) AS total, count(CASE WHEN status='new' THEN 1 END) AS waiting
      FROM cases WHERE priority=0 AND status!='closed'`)
    if (urgent.total)
      urgent.first = one(`SELECT id FROM cases WHERE priority=0 AND status!='closed'
      ORDER BY CASE WHEN status='new' THEN 0 ELSE 1 END,deadline,id LIMIT 1`).id
    const now = Date.now()
    urgent.queue = urgent.waiting
      ? all(`SELECT c.id,c.deadline,
      (SELECT max(at) FROM events e WHERE e.caseId=c.id AND e.action='backup') AS backup
      FROM cases c WHERE priority=0 AND status='new' ORDER BY deadline,id LIMIT 5`)
      : []
    const since = now - 86400000
    const outcomes = one(
      `SELECT count(*) AS total,
      count(CASE WHEN resolution='confirm' THEN 1 END) AS confirmed,
      count(CASE WHEN resolution='manual' THEN 1 END) AS manual
      FROM (SELECT (SELECT action FROM events e WHERE e.caseId=c.id AND e.action IN ('manual','confirm')
        ORDER BY e.id DESC LIMIT 1) AS resolution FROM cases c
        WHERE c.closed>? AND c.closed<=? AND c.status='closed') results`,
      since,
      now,
    )
    // Include only alerts whose full 90-second response window has elapsed.
    const response = one(
      `SELECT count(*) AS total,
      count(CASE WHEN taken>=created AND taken<=created+90000 THEN 1 END) AS timely
      FROM cases WHERE priority=0 AND created>? AND created<=?`,
      since,
      now - 90000,
    )
    // Ca mở từ cuộc gọi AI mà bác sĩ chưa kiểm định nhận định.
    const awaitingReview = `c.status!='closed' AND c.callId IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM events e WHERE e.caseId=c.id AND e.action='ai_review')`
    const triage = {
      outcomes,
      response,
      aiHandled: count("calls WHERE phase IN ('done','confirmed')"),
      clinicalOpen: count("cases WHERE status!='closed' AND priority IN (0,1)"),
      urgentOpen: count("cases WHERE status!='closed' AND priority=0"),
      symptomOpen: count("cases WHERE status!='closed' AND priority=1"),
      routineOpen: count("cases WHERE status!='closed' AND priority=2"),
      aiReview: {
        pending: count('cases c WHERE ' + awaitingReview),
        queue: all(
          `SELECT c.id,c.issue,c.quote,c.priority,
          (SELECT name FROM people WHERE people.id=c.person) AS name
          FROM cases c WHERE ${awaitingReview} ORDER BY c.priority,c.deadline,c.id LIMIT 4`,
        ),
      },
    }
    const callbackPhase =
      '(SELECT cl.phase FROM calls cl WHERE cl.parent=c.id ORDER BY cl.id DESC LIMIT 1)'
    const handoffFilter = `c.status!='closed' AND (
      c.issue IN ('Đề nghị gọi lại','Cần tư vấn chuyên môn','Hỗ trợ tái khám')
      OR COALESCE(c.detail,'') LIKE '%chưa được hỗ trợ%'
      OR ${callbackPhase} IN ('pending','missed','failed','case','ended','dropped'))`
    const handoffRows = all(
      `SELECT c.id,c.person,c.issue,c.quote,c.priority,c.status,c.created,c.detail,
        ${callbackPhase} AS callPhase FROM cases c WHERE ${handoffFilter}
       ORDER BY c.priority,c.deadline,c.id LIMIT 8`,
    )
    const extraStaff =
      Number(one("SELECT value FROM clinical_config WHERE key='extraStaffOnDuty'")?.value) || 0
    const lastStaffBoostAt =
      Number(one("SELECT value FROM clinical_config WHERE key='lastStaffBoostAt'")?.value) || null
    const lastStaffBoostBy =
      one("SELECT value FROM clinical_config WHERE key='lastStaffBoostBy'")?.value || null
    const shiftCapacity = 5 + extraStaff * 4
    const values = metrics()
    const currentOpenDemand =
      count("cases WHERE status='new'") + count("cases WHERE status='taken'")
    const aiCallBreakdown = {
      stable: count("calls WHERE phase IN ('done','confirmed')"),
      missed: count("calls WHERE phase IN ('missed','failed')"),
      symptom: count('cases WHERE priority IN (1,2) AND callId IS NOT NULL'),
      urgent: count('cases WHERE priority=0 AND callId IS NOT NULL'),
    }
    aiCallBreakdown.total =
      aiCallBreakdown.stable +
      aiCallBreakdown.missed +
      aiCallBreakdown.symptom +
      aiCallBreakdown.urgent
    // Chuỗi tải 8 điểm gần nhất (bệnh nhân cần nhân viên y tế hỗ trợ theo từng khung giờ)
    const loadSeries = values.slice(-8).map((row, idx, arr) => {
      const hoursBack = (arr.length - 1 - idx) * 3
      const ts = new Date(now - hoursBack * 3600000)
      const label =
        idx === arr.length - 1 ? 'Hiện tại' : `${String(ts.getHours()).padStart(2, '0')}h`
      const demand =
        idx === arr.length - 1 ? currentOpenDemand : Math.max(1, (row[1] || 0) + (row[2] || 0))
      return { label, demand, calls: row[0] || 0, threshold: shiftCapacity }
    })
    const operations = {
      overdueCases: count("cases WHERE status='new' AND deadline<?", now),
      activeCalls: count(
        "calls WHERE phase IN ('verify','ask','clarify','follow','count','callback')",
      ),
      outboxPending: count("outbox WHERE status='pending'"),
      currentDemand: currentOpenDemand,
      shiftCapacity,
      extraStaffOnDuty: extraStaff,
      totalStaffOnDuty: 1 + extraStaff,
      lastStaffBoostAt,
      lastStaffBoostBy,
      aiCallBreakdown,
      loadSeries,
      humanHandoffTotal: count('cases c WHERE ' + handoffFilter),
      humanHandoff: handoffRows.map((row) => ({
        caseId: row.id,
        personId: row.person,
        personName: getPerson(row.person)?.name || 'Người bệnh #' + row.person,
        issue: row.issue,
        quote: row.quote,
        priority: row.priority,
        status: row.status,
        created: row.created,
        reason:
          row.callPhase === 'pending'
            ? 'Người bệnh báo chưa được hỗ trợ'
            : ['missed', 'failed', 'case', 'ended', 'dropped'].includes(row.callPhase)
              ? 'Gọi lại chưa xác nhận được kết quả'
              : row.issue === 'Cần tư vấn chuyên môn'
                ? 'Hỏi vượt quyền AI (đổi liều / chẩn đoán) — cần bác sĩ tư vấn'
                : row.issue === 'Đề nghị gọi lại'
                  ? 'Bệnh nhân chủ động yêu cầu nói chuyện trực tiếp với phòng khám'
                  : row.detail?.includes('chưa được hỗ trợ')
                    ? 'Sau khi AI gọi lại, bác báo vẫn cần nhân viên hỗ trợ thêm'
                    : 'Cần nhân viên y tế trao đổi trực tiếp hỗ trợ lịch/hồ sơ',
      })),
    }
    const brandRow = one("SELECT value FROM clinical_config WHERE key='voiceBrandname'")
    return {
      now,
      revision: revision(),
      values,
      urgent,
      triage,
      operations,
      risk: risk && {
        counts: risk.counts,
        rising: risk.rising,
        queue: risk.queue.slice(0, 4),
        queueTotal: risk.queue.length,
        work: riskWork(),
      },
      staff: page === 'home' || page === 'cases' ? doctors(all) : undefined,
      dashboard:
        page === 'home' && ['day', 'week', 'month'].includes(params.dashboard)
          ? dashboard(risk, params.dashboard)
          : undefined,
      briefing: page === 'home' ? briefing(6, risk) : undefined,
      voiceBrandname: brandRow?.value || 'BV_NGOAITRU',
      people: [...peopleMap.values()].map((p) => {
        const r = risk?.people.get(p.id)
        return r
          ? {
              ...p,
              risk: {
                level: r.level,
                label: r.label,
                direction: r.direction,
                reason: r.factors[0].text,
              },
            }
          : p
      }),
      catalog: roster.map((p) => p.id),
      cases,
      calls,
      events: all('SELECT * FROM events ORDER BY id DESC LIMIT 15'),
      total,
      current,
      limit,
    }
  }

  db.function?.('fold', { deterministic: true }, normalize)
  function state(params) {
    db.exec('BEGIN')
    try {
      return params?.page === 'ops' ? systemState() : snapshot(params)
    } finally {
      db.exec('COMMIT')
    }
  }
  // Thời gian các lượt nói trong 7 ngày. Không có tên hay lời kể nên quản trị viên xem được.
  const turnTimings = () =>
    summarizeTurns(
      all(
        'SELECT * FROM turn_timing WHERE at>? ORDER BY at DESC LIMIT 5000',
        Date.now() - 7 * 86400000,
      ),
    )
  const fieldTrials = () =>
    all('SELECT data FROM field_trials ORDER BY at DESC,id').map((r) => JSON.parse(r.data))
  // Các cuộc gọi của một hồ sơ mẫu trong lúc thử nghiệm. Chỉ trả số đếm và mili giây, bỏ hết lời nói.
  const trialCalls = (person, from, to) =>
    all(
      'SELECT id,phase,turns FROM calls WHERE person=? AND created>=? AND created<=? ORDER BY id DESC LIMIT 10',
      person,
      from,
      to,
    ).map((c) => {
      const turns = JSON.parse(c.turns)
      const said = turns.filter((t) => t.by === 'user' && t.verified === undefined)
      const timing = all('SELECT total,cut FROM turn_timing WHERE callId=? ORDER BY turn', c.id)
      const ms = (key) => timing.map((t) => t[key]).filter((x) => x != null)
      return {
        id: c.id,
        phase: c.phase,
        ring: Boolean(turns[0]?.ring),
        advice: Boolean(turns[0]?.advice),
        spoken: said.length,
        interrupted: said.filter((t) => t.interrupted).length,
        totals: ms('total'),
        cuts: ms('cut'),
      }
    })
  const qualityRuns = () =>
    all('SELECT data FROM quality_runs ORDER BY at DESC,id').map((r) => JSON.parse(r.data))
  // Các lượt gần đây để tính số liệu, và trọn một phiên để xem lại. Không chọn thì lấy phiên mới nhất.
  const agentRow = ({ data, ...row }) => ({ ...row, ...JSON.parse(data) })
  function agentRuns(session) {
    const rows = all('SELECT * FROM agent_runs ORDER BY at DESC,seq DESC LIMIT 1500').map(agentRow)
    const find = (id) =>
      all('SELECT * FROM agent_runs WHERE session=? ORDER BY seq LIMIT 200', id).map(agentRow)
    const wanted = typeof session === 'string' ? find(session) : []
    const runs = wanted.length || !rows.length ? wanted : find(rows[0].session)
    return { rows, chosen: { session: runs[0]?.session ?? null, runs } }
  }
  const modelChecks = () =>
    all('SELECT * FROM model_checks ORDER BY at DESC,id LIMIT 5000').map(
      ({ id, at, label, data }) => ({ id, at, label, ...JSON.parse(data) }),
    )
  return {
    ...scheduleReader(db, all, revision),
    ...medicineViews(db),
    state,
    alerts,
    reportDraft,
    reportVersion,
    briefing,
    briefingSaved,
    briefingHistory,
    revision,
    timeline,
    profile,
    sharedMemory: (id, days) => {
      const p = openPerson(id)
      const at = clock()
      const data = sharedMemory({ one, all }, p, at)
      if (days !== undefined) data.window = historyWindow({ all }, p, at, days)
      return data
    },
    governance,
    vault,
    vnptOverview,
    turnTimings,
    qualityRuns,
    modelChecks,
    agentRuns,
    fieldTrials,
    trialCalls,
  }
}

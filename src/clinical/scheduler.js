import { estimateMedication } from '../cusum.js'

// S1 Lịch gọi & điều phối chiến dịch: Tính nhịp gọi theo nhóm nguy cơ (2 cuộc/tuần hoặc 1 cuộc/tuần),
// xếp hàng đợi gọi nhắc S1 (15 phút, 30 phút, 60 phút + SMS) và ước tính bài toán đơn vị (Mục 2.3 & 3.3).

export function buildScheduleView(people, calls, cases, now = Date.now(), tasks = []) {
  // Lịch hỏi thăm bổ sung bác sĩ đã duyệt, và người cần gọi để có đủ dữ liệu.
  const extraByPerson = new Map(tasks.map((t) => [t.person, t]))
  const latestCallByPerson = new Map()
  const missedCountByPerson = new Map()

  for (const c of calls) {
    if (!latestCallByPerson.has(c.person)) latestCallByPerson.set(c.person, c)
  }

  // Tính chuỗi gọi nhỡ liên tiếp gần nhất của từng người
  const grouped = new Map()
  for (const c of calls) {
    let arr = grouped.get(c.person)
    if (!arr) {
      arr = []
      grouped.set(c.person, arr)
    }
    arr.push(c)
  }
  for (const [pid, list] of grouped) {
    // list đang sắp xếp id giảm dần (mới nhất trước)
    let streak = 0
    for (const c of list) {
      if (c.phase === 'missed') streak++
      else if (!['verify', 'ended'].includes(c.phase)) break
    }
    missedCountByPerson.set(pid, list[0]?.streak ?? streak)
  }

  const missedCases = new Set(
    cases
      .filter((c) => c.status !== 'closed' && c.issue === 'Không liên lạc được nhiều lần')
      .map((c) => c.person),
  )
  const openPriorityByPerson = new Map()
  for (const cs of cases) {
    if (cs.status !== 'closed') {
      const prev = openPriorityByPerson.get(cs.person)
      if (prev === undefined || cs.priority < prev) openPriorityByPerson.set(cs.person, cs.priority)
    }
  }

  const items = people.map((p) => {
    const last = latestCallByPerson.get(p.id)
    const streak = missedCountByPerson.get(p.id) || 0
    const openPrio = openPriorityByPerson.get(p.id)
    const med = estimateMedication(p)
    const closeFollow =
      p.followTier === 'close' || openPrio !== undefined || Boolean(med?.lowBeforeVisit)
    const cadenceLabel = closeFollow ? '2 cuộc / tuần' : '1 cuộc / tuần'

    let nextAction = 'Gọi định kỳ theo lịch'
    let dueAt = last ? last.created + (closeFollow ? 3.5 : 7) * 86400000 : now
    let state = 'scheduled'

    if (missedCases.has(p.id)) {
      dueAt = now
      state = 'case_opened'
      nextAction = 'Bác sĩ kiểm tra ca mất liên lạc'
    } else if (streak === 1) {
      const mins = openPrio !== undefined && openPrio <= 1 ? 30 : 15
      dueAt = (last?.created || now) + mins * 60000
      nextAction = `Gọi nhắc lần 2 sau ${mins} phút`
      state = 'retry'
    } else if (streak === 2) {
      dueAt = (last?.created || now) + 60 * 60000
      nextAction =
        openPrio !== undefined && openPrio <= 1
          ? 'Kiểm tra thông báo người thân và lịch gọi lại'
          : 'Gọi nhắc lần 3 sau 60 phút + gửi SMS'
      state = 'retry'
    } else if (streak === 3) {
      dueAt = (last?.created || now) + 12 * 3600000
      nextAction = 'Chờ gọi lại sau 12 giờ · Kiểm tra nhật ký thông báo'
      state = 'escalating'
    } else if (streak >= 4) {
      dueAt = now
      nextAction = 'Đã đủ 4 lần nhỡ · Kiểm tra ca trước khi gọi tiếp'
      state = 'case_opened'
    } else if (med?.lowBeforeVisit) {
      dueAt = Math.min(dueAt, now + 2 * 3600000)
      nextAction = `Ưu tiên hỏi đếm thuốc ${p.med} (còn ~${med.estimatedLeft} viên)`
      state = 'due_soon'
    }
    const extra = extraByPerson.get(p.id)
    if (extra && state === 'scheduled') {
      if (extra.kind === 'collect') nextAction = 'Gọi để thu thập thêm thông tin'
      else if (extra.due < dueAt) {
        dueAt = extra.due
        nextAction = 'Gọi hỏi thăm bổ sung · Bác sĩ đã duyệt'
      }
    }

    return {
      personId: p.id,
      pseudoId: p.pseudoId,
      name: p.name,
      condition: p.condition,
      protocol: p.protocol,
      mode: p.mode || 'basic',
      followTier: closeFollow ? 'close' : 'stable',
      cadenceLabel,
      missedStreak: streak,
      reminderStage: missedCases.has(p.id) ? 4 : Math.min(4, streak),
      lowMed: Boolean(med?.lowBeforeVisit),
      estimatedPillsLeft: med?.estimatedLeft ?? null,
      lastCallId: last?.id ?? null,
      lastCallAt: last?.created || null,
      lastPhase: last?.phase || null,
      dueAt,
      state,
      nextAction,
    }
  })

  items.sort((a, b) => {
    const rank = { retry: 0, escalating: 1, due_soon: 2, scheduled: 3, case_opened: 4 }
    return rank[a.state] - rank[b.state] || a.dueAt - b.dueAt || a.personId - b.personId
  })

  const closeCount = items.filter((x) => x.followTier === 'close').length
  const stableCount = items.length - closeCount
  const weeklyCalls = closeCount * 2 + stableCount
  const manualHoursWeek = Number(((weeklyCalls * 6) / 60).toFixed(1))
  const careloopHoursWeek = Number(((weeklyCalls * 0.15 * 8) / 60).toFixed(1))
  const monthlyVarCostVnd = closeCount * 70200 + stableCount * 22950

  return {
    summary: {
      totalPatients: items.length,
      closeFollowCount: closeCount,
      stableCount,
      retryQueueCount: items.filter((x) => x.state === 'retry' || x.state === 'escalating').length,
      lowMedCount: items.filter((x) => x.lowMed).length,
      extendedDeviceCount: items.filter((x) => x.mode === 'extended').length,
      weeklyCalls,
      manualHoursWeek,
      careloopHoursWeek,
      hoursSavedPct: weeklyCalls ? 80 : 0,
      monthlyVarCostVnd,
    },
    items,
  }
}

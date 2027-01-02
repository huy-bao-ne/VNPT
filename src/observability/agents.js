// Ghi vết các Agent của từng lượt nói cho trang Giám sát Multi-Agent.
// Chỉ lưu mã phiên ngẫu nhiên, thời gian, trạng thái và nhãn soạn sẵn. Không lưu mã cuộc gọi, mã người bệnh,
// lời nói, tên thuốc hay số đo. Việc ghi vết hỏng thì cuộc gọi vẫn chạy.
import { randomUUID } from 'node:crypto'
import { createTrace, describeStep, runAgent, stamp } from '../agents/agent.js'
import { describeAgents } from '../agents/registry.js'
import { active } from '../clinical/phases.js'
import { healthOf } from '../quality/health.js'
import { normalizeSpeech } from '../clinical/speech-normalizer.js'
import { redact } from '../safety.js'
import { percentiles } from './metrics.js'
import { createOutbox } from './outbox.js'

export const KINDS = {
  start: 'Mở phiên',
  turn: 'Lượt nói',
  signal: 'Tín hiệu cuộc gọi',
  end: 'Kết thúc phiên',
}
const PHASE = {
  verify: 'Đang xác minh người nghe',
  done: 'Kết thúc, không có vấn đề',
  confirmed: 'Người bệnh xác nhận đã được hỗ trợ',
  pending: 'Chưa được hỗ trợ, giữ ca mở',
  failed: 'Không xác minh được, kết thúc',
  ended: 'Cuộc gọi đã kết thúc',
  missed: 'Không nghe máy',
}
export const outcomeOf = ({ phase, priority }) =>
  phase === 'case'
    ? priority === 0
      ? 'Mở ca khẩn'
      : 'Chuyển bác sĩ'
    : PHASE[phase] || 'Hỏi tiếp người bệnh'
const round = (ms) => Math.round(ms * 100) / 100
const QUIET = 30 * 60000
// Đầu vào của lượt, mô tả bằng con số. Lời nói và thông tin cá nhân không bao giờ đi vào vết.
export function inputOf(text, person) {
  const hidden = (redact(text, person || {}).match(/\[(?:SDT|DIA_CHI|TEN|[A-Z_]{3,})\]/g) || [])
    .length
  const cleaned = normalizeSpeech(text).changes.length
  return [
    `Lời đáp ${text.trim().split(/\s+/).length} chữ`,
    hidden ? `đã che ${hidden} thông tin cá nhân` : 'không có thông tin cá nhân',
    ...(cleaned ? [`đã sửa ${cleaned} chỗ nghe sai`] : []),
  ]
}
// Agent đầu tiên phát hiện cảnh báo trong lượt. A0 chỉ tổng hợp nên không tính.
export const alarmOf = (steps) =>
  [...steps]
    .sort((a, b) => a.from - b.from)
    .find((s) => s.status === 'alert' && s.key !== 'orchestrator')?.key ?? null

export function createAgentMonitor({ read, write, now = Date.now, retry }) {
  const sessions = new Map()
  const outbox = createOutbox((rows) => write('saveAgentRuns', [rows]), {
    now,
    // Mất hẳn kết nối thì trang không tải lại được, nên cảnh báo đi theo dòng trực tiếp.
    changed: (sync) => emit({ type: 'sync', sync }),
    ...retry,
  })
  const listeners = new Set()
  const safe = (work) => {
    try {
      return work()
    } catch (e) {
      console.error('Chưa ghi được vết Agent:', e.message)
    }
  }
  // Gửi sau khi xong việc đang làm, để màn hình giám sát không chen vào đường trả lời.
  function emit(event) {
    if (listeners.size) setImmediate(() => listeners.forEach((send) => safe(() => send(event))))
  }
  function sessionOf(callId) {
    const at = now()
    for (const [id, s] of sessions) if (s.seen < at - QUIET) sessions.delete(id)
    const s = sessions.get(callId) || { id: randomUUID(), runs: 0 }
    s.seen = at
    sessions.set(callId, s)
    return s
  }

  function begin(callId, turn, kind = 'turn') {
    const from = stamp()
    const session = sessionOf(callId)
    const run = { id: randomUUID(), session: session.id, seq: ++session.runs, turn, kind, at: now(), steps: [], ms: 0 } // prettier-ignore
    const { id, session: sid } = run
    const start = (key) => emit({ type: 'start', session: sid, run: id, turn, kind, key })
    const keep = (step) =>
      safe(() => {
        const row = { ...step, from: round(Math.max(0, step.from - from)) }
        run.steps.push(row)
        emit({ type: 'step', session: sid, run: id, turn, kind, step: row })
        // Bước chạy sau khi lượt đã xong, như phiếu tóm tắt và mô hình đối chiếu.
        if (run.outcome) outbox.put(run)
      })
    const listen = { start, end: keep }
    const trace = createTrace(listen)
    return {
      start,
      run: trace.run,
      ask: (agent, input, deps) => runAgent(agent, input, deps, listen),
      add(agent, since, out, { deps, report } = {}) {
        const step = describeStep(agent, since, out, {
          report: report || ((value) => agent.report(value, deps)),
        })
        if (step) keep(step)
      },
      // Các bước chạy trong luồng cơ sở dữ liệu, gửi kèm kết quả của giao dịch.
      absorb: (steps) => steps.forEach(keep),
      // Mô hình đối chiếu không phải Agent: chỉ ghi có cùng nhãn với bộ luật hay không.
      shadow(check) {
        if (!check) return
        for (const [key, m] of Object.entries(check.models))
          keep({
            key,
            from: stamp() - m.ms,
            ms: round(m.ms),
            status: 'done',
            mode: 'shadow',
            tool: m.version,
            decision:
              m.intent === check.rule.intent ? 'Cùng nhãn với bộ luật' : 'Khác nhãn bộ luật',
            basis: ['Chỉ để đối chiếu, không đổi câu trả lời'],
          })
      },
      // Giao dịch hỏng thì người gọi nhận lỗi. Lỗi do yêu cầu cũ hoặc sai thì không phải của Agent.
      fail(e) {
        if (e.status >= 400 && e.status < 500) return
        run.outcome = 'Lỗi, chưa lưu được lượt này'
        keep({ key: 'followup', from: stamp(), ms: 0, status: 'error', mode: 'local', decision: 'Chưa lưu được lượt này, đã báo lỗi cho trang gọi', basis: [] }) // prettier-ignore
      },
      // Ghi sau khi người bệnh đã nhận câu trả lời.
      saw: (text, person) => safe(() => void (run.input = inputOf(text, person))),
      finish(result) {
        safe(() => {
          run.alarm = alarmOf(run.steps)
          run.ms = round(stamp() - from)
          run.urgent = result.priority === 0
          run.open = active.includes(result.phase)
          run.outcome = outcomeOf(result)
          outbox.put(run)
          emit({ type: 'finish', session: sid, run: id })
        })
      },
    }
  }

  // Lượt chưa ghi được vẫn hiện trên trang, lấy từ bộ nhớ.
  async function page(wanted) {
    await outbox.flush()
    const { rows: stored, chosen } = await read('agentRuns', [wanted])
    const unsaved = outbox.rows()
    const rows = mergeRuns(stored, unsaved).sort((a, b) => b.at - a.at || b.seq - a.seq)
    const session =
      wanted && unsaved.some((r) => r.session === wanted)
        ? wanted
        : chosen.session === wanted || !unsaved.length
          ? chosen.session
          : rows[0].session
    const same = (r) => r.session === session
    const runs = mergeRuns(chosen.session === session ? chosen.runs : rows, unsaved)
      .filter(same)
      .sort((a, b) => a.seq - b.seq)
    return {
      agents: withStats(describeAgents(), rows),
      sessions: listSessions(rows),
      session,
      runs,
      sync: outbox.state(),
      health: healthOf(rows, now()),
    }
  }
  return {
    begin,
    flush: outbox.flush,
    sync: outbox.state,
    page,
    listen(send) {
      listeners.add(send)
      return () => listeners.delete(send)
    },
  }
}

const mergeRuns = (stored, unsaved) => [
  ...new Map([...stored, ...unsaved].map((r) => [r.id, r])).values(),
]
// Số liệu từng Agent trong các lượt gần đây.
export function withStats(agents, rows) {
  const steps = Map.groupBy(
    rows.flatMap((r) => r.steps),
    (s) => s.key,
  )
  return agents.map((a) => {
    const own = steps.get(a.key) || []
    const { count, p50, p95 } = percentiles(own.map((s) => s.ms))
    return {
      ...a,
      stats: {
        count,
        p50,
        p95,
        fallback: own.filter((s) => s.mode === 'fallback').length,
        late: own.filter((s) => s.ms > a.timeoutMs).length,
      },
    }
  })
}
export function listSessions(rows, limit = 30) {
  return [...Map.groupBy(rows, (r) => r.session)].slice(0, limit).map(([id, runs]) => ({
    id,
    // Hàng mới nhất đứng đầu.
    last: runs[0].at,
    at: runs.at(-1).at,
    turns: new Set(runs.filter((r) => r.kind === 'turn').map((r) => r.turn)).size,
    open: runs[0].open,
    urgent: runs.some((r) => r.urgent),
    alarm: runs.findLast((r) => r.alarm)?.alarm ?? null,
    conflicts: runs.reduce((n, r) => n + r.steps.reduce((m, s) => m + (s.conflicts?.length || 0), 0), 0), // prettier-ignore
    fallback: runs.some((r) => r.steps.some((s) => s.mode === 'fallback')),
    outcome: runs[0].outcome,
  }))
}

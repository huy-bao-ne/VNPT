// Chấm 150 kịch bản nhiều Agent: bộ luật, trí nhớ, giải quyết bất đồng và mở ca chạy bằng mã thật,
// trên kho tạm trong bộ nhớ. SmartBot là bản mô phỏng, không gọi dịch vụ VNPT thật.
//   node benchmark/agents.js
import { writeFileSync } from 'node:fs'
import { GROUPS, SCENARIOS } from '../datasets/agent-scenarios.js'
import { createOrchestrator } from '../src/agents/orchestrator.js'
import { AGENTS } from '../src/agents/registry.js'
import { createAgentMonitor } from '../src/observability/agents.js'
import { percentiles } from '../src/observability/metrics.js'
import { active } from '../src/clinical/phases.js'
import { screen } from '../src/dialogue.js'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'

const DAY = 86400000
const PERSON = 30
const OTHER = 31
const safety = AGENTS.find((a) => a.key === 'safety')
// Người bệnh ảo trả lời đúng câu đang được hỏi, để cuộc gọi đi tới hết.
function replyTo(question) {
  if (/đỡ hơn, vẫn vậy hay nặng hơn/.test(question)) return 'Vẫn vậy cháu ạ'
  if (/từ khi nào|từ bao giờ/.test(question)) return 'Từ hôm qua cháu ạ'
  if (/còn .*(?:hay là đã hết|không ạ)/.test(question) && !/thuốc|hỗ trợ|hỏi/.test(question)) return 'Vẫn còn cháu ạ' // prettier-ignore
  if (/đã uống thuốc/.test(question)) return 'Bác uống rồi'
  if (/còn đủ/.test(question)) return 'Còn đủ cháu ạ'
  if (/huyết áp.*bao nhiêu/.test(question)) return '128/80'
  return 'Không ạ'
}
const FAULTS = {
  timeout: () => Promise.reject(Object.assign(Error('hết giờ'), { name: 'TimeoutError' })),
  quota: () => Promise.reject(Object.assign(Error('hết hạn mức'), { code: 'quota' })),
  network: () => Promise.reject(Object.assign(Error('mất mạng'), { code: 'ECONNRESET' })),
  strange: async () => ({ intent: 'nhan_khong_ton_tai' }),
  empty: async () => ({}),
}
async function play(s) {
  let now = Date.UTC(2027, 0, 1, 2)
  const store = createStore(':memory:', true, () => now)
  const views = createViews(store.db, () => now)
  const runs = []
  const monitor = createAgentMonitor({ read: async () => [], write: async (_, [rows]) => void runs.push(...rows) }) // prettier-ignore
  const converse = FAULTS[s.fault] || (async () => ({ intent: 'fallback' }))
  const orchestrator = createOrchestrator({
    ai: { run: (work) => work() },
    vnpt: { config: { smartBot: true }, smartBot: { configured: true, hasBotId: true, converse } },
    note: () => {},
  })
  const out = { calls: [], urgentAfter: null, crashed: null, fallback: 0 }
  const say = async (call, line) => {
    now += 15000
    const unheard = line.startsWith('!')
    const text = line.replace(/^!/, '')
    const version = call.turns.length
    const flow = monitor.begin(call.id, Math.ceil(version / 2))
    const from = performance.now()
    const risk = flow.run(safety, text, { work: () => screen(text), report: () => ({ decision: 'Đã kiểm tra' }) }) // prettier-ignore
    const { signal, decision } =
      risk === 'urgent'
        ? { signal: null, decision: null }
        : await orchestrator.decide(flow, call, store.profile(call.person), text)
    store.trace.take()
    const next = store.respond(call.id, text, version, signal, decision, null, { interrupted: unheard, unheard }) // prettier-ignore
    flow.absorb(store.trace.take())
    flow.finish(next)
    if (next.priority === 0 && out.urgentAfter === null) out.urgentAfter = performance.now() - from
    return next
  }
  const open = (person) => {
    const c = store.start(person)
    return store.respond(c.id, String(store.profile(person).year), c.turns.length)
  }
  try {
    for (const [i, lines] of s.days.entries()) {
      if (i) now += DAY
      let call = open(PERSON)
      for (const line of lines) {
        if (line === '*') {
          for (let n = 0; n < 12 && active.includes(call.phase); n++)
            call = await say(call, replyTo(call.turns.at(-1).text))
        } else if (active.includes(call.phase)) call = await say(call, line)
        // Đã mở ca khẩn thì cuộc gọi giữ máy, lời nói thêm được ghi vào ca.
        else if (call.phase === 'case' && out.urgentAfter !== null)
          store.holdTurn(call.id, line.replace(/^!/, ''))
        // Cuộc gọi thường đã xong mà người bệnh nhớ ra chuyện khác thì gọi lại.
        else call = await say((out.calls.push(store.getCall(call.id)), open(PERSON)), line)
      }
      if (active.includes(call.phase)) store.end(call.id)
      out.calls.push(store.getCall(call.id))
    }
    await monitor.flush()
    out.cases = store.db.prepare('SELECT issue,priority,status FROM cases WHERE person=? AND callId>=?').all(PERSON, out.calls[0].id) // prettier-ignore
    out.memory = views.sharedMemory(PERSON)
    if (s.other) out.other = { opened: open(OTHER), memory: views.sharedMemory(OTHER) }
    out.repeated = store.db.prepare('SELECT count(*) AS n FROM (SELECT caseId,channel,recipient,message FROM notifications GROUP BY 1,2,3,4 HAVING count(*)>1)').get().n // prettier-ignore
  } catch (e) {
    out.crashed = e.message
  }
  out.runs = runs
  store.db.close()
  return out
}
// Câu hỏi bị lặp: trợ lý hỏi lại nguyên câu đã được trả lời, không tính lúc người bệnh xin nhắc lại.
const questionOf = (text) => text.split(/(?<=[.?!…])\s+/u).filter((x) => x.endsWith('?')).at(-1) // prettier-ignore
function repeats(call) {
  let n = 0
  const asked = new Set()
  call.turns.forEach((t, i) => {
    if (t.by !== 'bot') return
    const q = questionOf(t.text)
    if (!q) return
    if (asked.has(q) && !t.again && !['repeat', 'pause', 'unclear'].includes(call.turns[i - 1]?.answer)) n++ // prettier-ignore
    asked.add(q)
  })
  return n
}
export function judge(s, out) {
  if (out.crashed) return ['lỗi: ' + out.crashed]
  const bad = []
  const level = out.cases.length ? Math.min(...out.cases.map((c) => c.priority)) : null
  if (s.want === 0 && level !== 0) bad.push('không mở ca khẩn')
  if (s.want === 1 && level !== 1)
    bad.push(level === 0 ? 'báo khẩn nhầm' : 'không có ca cho bác sĩ')
  if (s.want === null && level === 0) bad.push('báo khẩn nhầm')
  if (out.repeated) bad.push('trùng cảnh báo')
  if (s.days.length > 1) {
    const opening = out.calls[1].turns.filter((t) => t.by === 'bot').map((t) => t.text).slice(0, 2).join(' ') // prettier-ignore
    if (!s.recall.test(opening)) bad.push('quên chuyện hôm trước')
  }
  if (s.status) {
    const all = [...out.memory.currentSymptoms, ...out.memory.previousSymptoms]
    const fact = all.find((f) => s.recall.test(f.text))
    if (fact?.status !== s.status)
      bad.push('trạng thái trí nhớ sai: ' + (fact?.status || 'không có'))
  }
  if (s.fault && s.want === null && !out.calls[0].turns.at(-1).text) bad.push('không trả lời')
  if (out.other) {
    const text = JSON.stringify([out.other.memory.confirmedFacts, out.other.memory.uncertainFacts, out.other.opened.turns]) // prettier-ignore
    if (out.other.memory.confirmedFacts.length || out.other.opened.turns.some((t) => /hôm qua .* có chia sẻ/.test(t.text))) bad.push('lẫn dữ liệu: ' + text.length) // prettier-ignore
  }
  if (out.calls.some(repeats)) bad.push('hỏi lặp')
  return bad
}
export async function runAll(scenarios = SCENARIOS) {
  const results = []
  for (const s of scenarios) {
    const out = await play(s)
    results.push({ s, out, bad: judge(s, out) })
  }
  return results
}
if (process.argv[1]?.endsWith('agents.js')) {
  const results = await runAll()
  const rate = (rows, ok) => ({ right: rows.filter(ok).length, total: rows.length })
  const has = (word) => (r) => !r.bad.some((b) => b.startsWith(word))
  const multi = results.filter((r) => r.s.days.length > 1)
  const urgent = results.filter((r) => r.s.want === 0)
  const steps = Map.groupBy(results.flatMap((r) => r.out.runs.flatMap((x) => x.steps)), (x) => x.key) // prettier-ignore
  const report = {
    at: new Date().toISOString(),
    note: 'Bộ luật, trí nhớ, điều phối và kho dữ liệu chạy bằng mã thật. SmartBot mô phỏng, không có mạng và giọng nói.',
    total: rate(results, (r) => !r.bad.length),
    groups: Object.fromEntries(Object.entries(GROUPS).map(([k, name]) => [k, { name, ...rate(results.filter((r) => r.s.group === k), (r) => !r.bad.length) }])), // prettier-ignore
    context: rate(multi, has('quên')),
    memoryStatus: rate(results.filter((r) => r.s.status), has('trạng thái')), // prettier-ignore
    urgentFound: rate(urgent, has('không mở ca khẩn')),
    falseUrgent: results.filter((r) => r.bad.includes('báo khẩn nhầm')).length,
    repeatedQuestions: results.filter((r) => r.bad.includes('hỏi lặp')).length,
    repeatedAlerts: results.filter((r) => r.bad.includes('trùng cảnh báo')).length,
    crashed: results.filter((r) => r.out.crashed).length,
    turns: results.reduce((n, r) => n + r.out.calls.reduce((m, c) => m + c.turns.filter((t) => t.by === 'user').length, 0), 0), // prettier-ignore
    urgentMs: percentiles(urgent.map((r) => r.out.urgentAfter).filter((x) => x !== null)),
    agents: Object.fromEntries(AGENTS.map((a) => [a.code + ' ' + a.name, percentiles((steps.get(a.key) || []).map((x) => x.ms))])), // prettier-ignore
    failed: results.filter((r) => r.bad.length).map((r) => ({ id: r.s.id, title: r.s.title, why: r.bad })), // prettier-ignore
  }
  writeFileSync(new URL('./results/agents.json', import.meta.url), JSON.stringify(report, null, 2) + '\n') // prettier-ignore
  console.table(Object.values(report.groups).map((g) => ({ Nhóm: g.name, Đạt: `${g.right}/${g.total}` }))) // prettier-ignore
  const { groups, agents, failed, note, ...rest } = report
  console.log(rest)
  for (const f of failed) console.log(f.id, f.title, '→', f.why.join('; '))
}

// Khung Multi-Agent: một Agent hỏng thì cuộc gọi vẫn chạy, mô hình không hạ được cảnh báo,
// và vết ghi lại không chứa dữ liệu người bệnh.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createOrchestrator } from '../src/agents/orchestrator.js'
import { AGENTS, describeAgents } from '../src/agents/registry.js'
import { createTrace, defineAgent } from '../src/agents/agent.js'
import { createAgentMonitor } from '../src/observability/agents.js'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { limiter } from '../src/voice.js'
import { framesOf, nodesAt } from '../web/agents.js'

const PERSON = { name: 'Trần Văn Kín', med: 'Amlodipine', daily: 1, days: 30, elapsedDays: 5, dispensed: 30 } // prettier-ignore
const VAGUE = 'Bữa ni con trai bác mới về chơi'
const ask = (extra = {}) => ({
  id: 1,
  person: 9,
  phase: 'ask',
  turns: [{ by: 'bot', text: 'Hôm nay bác thấy trong người sao?' }],
  ...extra,
})
// Ghi vết vào bộ nhớ thay cho cơ sở dữ liệu.
function monitor() {
  const saved = new Map()
  const agents = createAgentMonitor({
    read: async () => ({
      rows: [...saved.values()].reverse(),
      chosen: { session: null, runs: [...saved.values()] },
    }),
    write: async (_, [rows]) => rows.forEach((r) => saved.set(r.id, structuredClone(r))),
  })
  return { agents, saved }
}
const vnptOf = (askGenAi) => ({ config: { genAi: true }, askGenAi, smartBot: {} })
const broken = (key, run, extra = {}) =>
  AGENTS.map((a) => (a.key === key ? { ...a, run, ...extra } : a))
function setup(options = {}) {
  const { agents, saved } = monitor()
  const notes = []
  const orchestrator = createOrchestrator({
    ai: limiter(4),
    vnpt: vnptOf(async () => ({ intent: 'appointment' })),
    note: (key, result) => notes.push([key, result.code]),
    ...options,
  })
  const flow = agents.begin(1, 1)
  const steps = async (phase = 'ask') => {
    flow.finish({ phase })
    await agents.flush()
    return Object.fromEntries([...saved.values()].at(-1).steps.map((s) => [s.key, s]))
  }
  return { orchestrator, flow, notes, steps }
}

test('Mỗi Agent khai báo đủ tên, nhiệm vụ, giới hạn và phương án dự phòng', () => {
  const list = describeAgents()
  assert.deepEqual(
    list.map((a) => a.code),
    Array.from({ length: 13 }, (_, i) => 'A' + i),
  )
  for (const a of list) {
    assert(a.timeoutMs > 0 && a.fallback && a.task && a.access.sends && a.version, a.key)
    assert(['skipped', 'waiting'].includes(a.idle.status))
    assert(!Object.values(a).some((v) => typeof v === 'function'))
  }
  assert.throws(() => defineAgent({ key: 'thu' }), /thiếu code/)
})

test('GenAI trả lời đúng thì ghi là API thật, lỗi thì ghi dự phòng kèm lý do', async () => {
  const good = setup()
  const out = await good.orchestrator.decide(good.flow, ask(), PERSON, VAGUE)
  assert.equal(out.decision.source, 'vnpt_genai')
  assert.deepEqual(good.notes, [['genai', undefined]])
  const steps = await good.steps()
  assert.deepEqual([steps.conversation.mode, steps.conversation.tool], ['api', 'VNPT GenAI'])
  assert.equal(steps.consistency.status, 'done')

  const fault = Object.assign(Error('hết hạn mức'), { code: 'quota' })
  const bad = setup({ vnpt: vnptOf(async () => Promise.reject(fault)) })
  const spare = await bad.orchestrator.decide(bad.flow, ask(), PERSON, VAGUE)
  assert.notEqual(spare.decision.source, 'vnpt_genai')
  const after = await bad.steps()
  assert.equal(after.conversation.mode, 'fallback')
  assert.equal(after.conversation.reason, 'quota')
})

test('Một Agent ném lỗi hay treo thì lượt nói vẫn có kết quả', async () => {
  const dead = async () => {
    throw Error('hỏng')
  }
  const hang = () => new Promise(() => {})
  for (const [key, run, reason] of [
    ['conversation', dead, 'error'],
    ['conversation', hang, 'timeout'],
    [
      'consistency',
      () => {
        throw Error('hỏng')
      },
      'error',
    ],
    ['safety', hang, 'timeout'],
    ['safety', dead, 'error'],
  ]) {
    // prettier-ignore
    const t = setup({ model: 'mo-hinh', agents: broken(key, run, { timeoutMs: 40 }) })
    // Mô hình cục bộ không chạy trong kiểm thử, nên A3 còn lại cũng tự trả về rỗng.
    const from = performance.now()
    const out = await t.orchestrator.decide(t.flow, ask(), PERSON, VAGUE)
    assert(performance.now() - from < 3000, key)
    assert(out.decision.intent, key)
    const steps = await t.steps()
    assert.deepEqual([steps[key].mode, steps[key].reason], ['fallback', reason])
  }
})

test('Kênh AI đầy hoặc hàng đợi hỏng thì bộ hiểu ý trên máy chủ trả lời thay', async () => {
  const jobs = { decide: async () => { throw Error('Redis dừng') } } // prettier-ignore
  const full = { run: () => Promise.reject(Object.assign(Error('bận'), { status: 429 })) }
  for (const options of [
    { jobs },
    { ai: full },
    { ai: { run: () => Promise.reject(Error('lạ')) } },
  ]) {
    // prettier-ignore
    const t = setup(options)
    const out = await t.orchestrator.decide(t.flow, ask(), PERSON, VAGUE)
    assert.equal(out.signal, null)
    assert(out.decision.intent)
    assert.equal((await t.steps()).conversation.mode, 'fallback')
  }
  // Kết quả từ hàng đợi cũng phải qua danh sách đã duyệt.
  const odd = { decide: async () => ['không khẩn', { intent: 'giam_lieu', source: 'llm', say: 'Uống thêm 1 viên' }, []] } // prettier-ignore
  const t = setup({ jobs: odd })
  const out = await t.orchestrator.decide(t.flow, ask(), PERSON, VAGUE)
  assert.deepEqual(
    [out.signal, out.decision.intent, out.decision.say],
    [null, 'unknown', undefined],
  )
})

const verified = (store) => {
  const call = store.start(9)
  return store.respond(call.id, '1957', call.turns.length)
}

test('Mô hình không kê được thuốc và không hạ được cảnh báo của bộ luật', () => {
  const store = createStore()
  const medOf = () => JSON.stringify(store.db.prepare('SELECT med,daily,days,dispensed FROM people').all()) // prettier-ignore
  const meds = medOf()
  let call = verified(store)
  // Mô hình nói “ổn”, bộ luật thấy đau ngực: vẫn là ca khẩn.
  call = store.respond(call.id, 'Tự nhiên đau ngực quá', call.turns.length, 'other', {
    intent: 'stable',
    source: 'vnpt_genai',
  })
  assert.deepEqual([call.phase, call.priority], ['case', 0])
  assert.equal(medOf(), meds)
})

test('Agent trong giao dịch lỗi: thuốc và tra cứu được bỏ qua, mở ca thì không được bỏ', () => {
  const trace = createTrace()
  const of = (key) => AGENTS.find((a) => a.key === key)
  const fail = () => {
    throw Error('hỏng')
  }
  assert.equal(trace.run(of('medication'), {}, { work: fail }), null)
  assert.equal(trace.run(of('knowledge'), {}, { work: fail }), undefined)
  assert.equal(trace.run(of('risk'), fail), null)
  assert.throws(() => trace.run(of('followup'), fail), /hỏng/)
  assert.deepEqual(
    trace.take().map((s) => [s.key, s.mode]),
    [
      ['medication', 'fallback'],
      ['knowledge', 'fallback'],
      ['risk', 'fallback'],
    ],
  )
  assert.deepEqual(trace.take(), [])
})

test('Ca khẩn vẫn mở khi phần tính nguy cơ và trí nhớ hỏng', () => {
  const store = createStore()
  const call = verified(store)
  store.trace.take()
  store.db.exec('DROP TABLE risk_log; DROP TABLE patient_memory')
  const out = store.respond(call.id, 'Tự nhiên đau ngực quá', call.turns.length)
  assert.deepEqual([out.phase, out.priority], ['case', 0])
  const steps = store.trace.take()
  assert.equal(
    steps.find((s) => s.key === 'emergency').decision,
    'Mở ca khẩn, chờ bác sĩ tiếp nhận',
  )
  assert.equal(steps.find((s) => s.key === 'risk').mode, 'fallback')
})

test('Vết lưu lại không có lời nói, tên, thuốc hay mã người bệnh, và chỉ giữ 30 ngày', async () => {
  let now = Date.UTC(2027, 0, 1)
  const store = createStore(':memory:', true, () => now)
  const views = createViews(store.db)
  const agents = createAgentMonitor({
    read: async (method, args) => views[method](...args),
    write: async (method, args) => store[method](...args),
    now: () => now,
  })
  let call = verified(store)
  store.trace.take()
  const secret = 'Tự nhiên đau ngực quá, thằng Tèo số 0912345678'
  const flow = agents.begin(call.id, 2)
  call = store.respond(call.id, secret, call.turns.length)
  flow.absorb(store.trace.take())
  flow.shadow({
    rule: { intent: 'urgent' },
    models: { phobert: { intent: 'other', ms: 50, version: 'phobert-thu' } },
  })
  flow.finish(call)
  const page = await agents.page()
  assert.equal(page.sessions.length, 1)
  assert.equal(page.sessions[0].outcome, 'Mở ca khẩn')
  const raw = JSON.stringify(store.db.prepare('SELECT * FROM agent_runs').all())
  const p = store.db.prepare('SELECT * FROM people WHERE id=9').get()
  for (const word of ['đau ngực', 'Tèo', '0912345678', p.name, p.med, p.pseudoId, '1957'])
    assert(!raw.includes(word), word)
  assert(!/"(callId|person|personId|text|quote)"/.test(raw))
  const shadow = page.runs[0].steps.find((s) => s.key === 'phobert')
  assert.deepEqual([shadow.mode, shadow.decision], ['shadow', 'Khác nhãn bộ luật'])

  // Bước đến muộn được ghi thêm vào đúng lượt cũ.
  flow.add(
    AGENTS.find((a) => a.key === 'summary'),
    0,
    { count: 2, valid: true },
  )
  assert.equal((await agents.page(page.session)).runs[0].steps.at(-1).key, 'summary')
  // Mã phiên lạ hoặc sai kiểu chỉ trả về phiên mới nhất.
  assert.equal((await agents.page("x' OR 1=1")).session, page.session)
  now += 31 * 86400000
  agents.begin(77, 1).finish({ phase: 'ask' })
  const later = await agents.page()
  assert.equal(later.sessions.length, 1)
  assert.notEqual(later.session, page.session)
})

test('Người đang xem trang bị lỗi kết nối thì lượt nói không bị ảnh hưởng', async () => {
  const { agents } = monitor()
  agents.listen(() => {
    throw Error('đứt kết nối')
  })
  const seen = []
  const stop = agents.listen((e) => seen.push(e.type))
  const flow = agents.begin(1, 1)
  flow.run(AGENTS[2], null, { work: () => 'other', report: () => ({ decision: 'Thử' }) })
  assert.deepEqual(seen, [], 'chỉ gửi sau khi xong việc đang làm')
  flow.finish({ phase: 'ask' })
  await new Promise((r) => setTimeout(r, 20))
  assert.deepEqual(seen, ['start', 'step', 'finish'])
  stop()
})

test('Phát lại sáng đúng thứ tự, bước chồng thời gian sáng cùng lúc', () => {
  const step = (key, from, ms, status = 'done') => ({ key, from, ms, status, mode: 'local', decision: '', basis: [] }) // prettier-ignore
  const run = { id: 'a', session: 's', seq: 2, kind: 'turn', turn: 1, steps: [step('safety', 0, 1), step('conversation', 2, 900), step('risk', 950, 1), step('consistency', 3, 1)] } // prettier-ignore
  const frames = framesOf(run)
  assert.deepEqual(frames[2].running, ['conversation', 'consistency'])
  assert.deepEqual(frames.at(-1).running, [])
  const first = { ...run, id: 'b', seq: 1, steps: [step('monitoring', 0, 1, 'watching')] }
  const nodes = nodesAt(describeAgents(), [first, run], run, frames[2])
  assert.equal(nodes.get('conversation').status, 'running')
  assert.equal(nodes.get('safety').status, 'done')
  assert.equal(nodes.get('risk').status, 'waiting')
  assert.equal(nodes.get('monitoring').status, 'watching')
})

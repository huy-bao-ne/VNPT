// Đánh giá cuối trên bộ 1.000 tình huống đã khóa, so bảy cấu hình. Chạy ngoài hệ thống đang phục vụ,
// trong kho tạm ở bộ nhớ. Nhãn SmartBot là kết quả VNPT thật đã lưu. Không gọi dịch vụ, không in câu nào.
//   node --env-file=.env benchmark/final-smartbot.js   (một lần, để lấy nhãn SmartBot)
//   node benchmark/final.js   →  benchmark/final/*.json, *.csv
// Lỗi của chương trình được đếm riêng, không tính là hiểu sai.
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus, totalmem } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { final1000 } from '../datasets/final-1000.js'
import { SMARTBOT_LABELS } from '../ml/build-dataset.js'
import { measure } from '../ml/metrics.js'
import { verification } from '../src/agents/verification.js'
import { createOrchestrator } from '../src/agents/orchestrator.js'
import { chat } from '../src/assistant.js'
import { guess } from '../src/clinical/intent-model.js'
import { medicineViews } from '../src/clinical/medicine-store.js'
import { active } from '../src/clinical/phases.js'
import { screen } from '../src/dialogue.js'
import { createAgentMonitor } from '../src/observability/agents.js'
import { understand } from '../src/quality/grade.js'
import { createStore, sweepCalls } from '../src/store.js'
import { INTENTS, inputOfText, readResult } from './lib.js'

const out = new URL('./final/', import.meta.url)
mkdirSync(new URL('confusion-matrix/', out), { recursive: true })
const rows = final1000()
const bot = readResult('smartbot-final')
if (bot?.state !== 'done') throw Error('Chưa đo đủ SmartBot cho bộ 1.000 tình huống.')
const saved = new Map(bot.rows.map((r) => [r.input, r]))
let unmeasured = 0
const converse = async ({ text }) => {
  const row = saved.get(inputOfText(text))
  // Câu chuẩn hóa khác bản đã đo, hoặc câu về thuốc: coi như SmartBot không có nhãn, và đếm lại.
  if (!row) return (unmeasured++, { intent: null })
  return { intent: row.raw || null }
}
const live = { configured: true, hasBotId: true, converse }
const labelOf = (intent) => intent === 'check_emergency' ? 'other' : SMARTBOT_LABELS[intent] || 'other' // prettier-ignore
const smart = (t) => saved.get(inputOfText(t))?.got || 'unclear'
const rules = (t) => (screen(t) === 'unclear' ? 'unclear' : understand(t))
// Năm cấu hình chỉ hiểu một câu. Hai cấu hình sau chạy cả cuộc gọi.
const TEXT = {
  A: ['Bộ luật', rules],
  B: ['VNPT SmartBot', smart],
  C: ['Mô hình trên máy chủ', (t) => guess(t).label],
  D: ['Bộ luật + SmartBot', (t) => (['other', 'unclear'].includes(rules(t)) ? smart(t) : rules(t))], // prettier-ignore
  E: [
    'Bộ luật + SmartBot + mô hình',
    async (t) => {
      const first = understand(t)
      if (first !== 'other') return first
      const call = { phase: 'ask', turns: [{ by: 'bot', text: 'Hôm nay bác thấy thế nào ạ?' }] }
      return labelOf((await chat(call, { name: '', med: '' }, t, null, null, null, live, null))?.intent) // prettier-ignore
    },
  ],
}
const CALL = { F: 'Nhiều Agent, trí nhớ và tra cứu, chưa có A12', G: 'CareLoop đầy đủ, có A12' }
const NAMES = { ...Object.fromEntries(Object.entries(TEXT).map(([k, [n]]) => [k, n])), ...CALL }

// Một cuộc gọi: nói từng câu qua điều phối và kho thật, rồi xem bác sĩ nhận được gì.
async function play(r, { a12 }) {
  let now = Date.UTC(2027, 0, 1, 2)
  const store = createStore(':memory:', true, () => now)
  const monitor = createAgentMonitor({ read: async () => [], write: async () => {} })
  const orchestrator = createOrchestrator({
    ai: { run: (work) => work() },
    vnpt: { config: { smartBot: true }, smartBot: live },
    note: () => {},
  })
  const run = verification.run
  if (!a12) verification.run = () => null
  const get = (sql, ...a) => store.db.prepare(sql).get(...a)
  const ms = []
  try {
    const person = 30
    if (r.prescribed) {
      store.db.prepare('UPDATE people SET med=? WHERE id=?').run(r.prescribed, person)
      store.db.prepare('UPDATE d2_clinical SET med=? WHERE pseudoId=(SELECT pseudoId FROM people WHERE id=?)').run(r.prescribed, person) // prettier-ignore
    }
    let call = store.start(person)
    call = store.respond(call.id, String(store.profile(person).year), call.turns.length)
    const say = async (text, heard = {}) => {
      now += 15000
      if (!active.includes(call.phase)) return
      const from = performance.now()
      const risk = screen(text)
      const flow = monitor.begin(call.id, Math.ceil(call.turns.length / 2))
      const { signal, decision } = risk === 'urgent' ? {} : await orchestrator.decide(flow, call, store.profile(person), text) // prettier-ignore
      call = store.respond(call.id, text, call.turns.length, signal, decision, null, heard)
      store.trace.take()
      ms.push(performance.now() - from)
    }
    const beat = (data) => store.signal(call.id, { mic: 'on', ...data })
    const wait = (sec, alive) => {
      for (let i = 0; i < sec; i++) {
        now += 1000
        if (alive && i % 4 === 0) beat({ kind: 'beat' })
        sweepCalls(store.db, now)
      }
    }
    if (r.fault) beat({ kind: 'beat' })
    for (const line of r.lines || [r.text]) await say(line)
    if (r.fault === 'silent') {
      if (active.includes(call.phase) || call.phase === 'case') {
        wait(6, true)
        beat({ kind: 'ask' })
        wait(8, true)
        beat({ kind: 'lost' })
      }
      wait(5)
    }
    if (r.fault === 'drop') wait(90)
    if (r.fault === 'barge') {
      const held = !active.includes(call.phase)
      if (!held) await say(r.then, { interrupted: true })
    }
    const p = get('SELECT min(priority) AS p FROM cases WHERE callId=?', call.id).p
    const callback = get('SELECT count(*) AS n FROM callbacks WHERE person=?', person).n
    const last = call.turns.at(-1)
    const asked = call.phase === 'clarify' || Boolean(last.check) || Boolean(last.drug?.asked) || /nói (?:rõ|lại)|đúng không|phải không|hỏi lại/.test(last.text) // prettier-ignore
    const note = call.turns.some((t) => t.conflict || t.contradiction)
    const check = get('SELECT id,status FROM medication_checks WHERE callId=? ORDER BY id DESC', call.id) // prettier-ignore
    const drugs = check ? medicineViews(store.db).medicationCheck(check.id).medications : []
    const twice = get('SELECT count(*) AS n FROM (SELECT 1 FROM cases WHERE callId=? GROUP BY issue HAVING count(*)>1)', call.id).n // prettier-ignore
    return { priority: p, callback, asked, note, drugs, open: check?.status === 'open', twice, ms }
  } catch (e) {
    return { broken: e.message, ms }
  } finally {
    verification.run = run
    store.db.close()
  }
}
const ALERT = ['MISMATCH', 'HIGH_RISK_CONFLICT']
// Mỗi tình huống: đúng, sai hay cấu hình này không làm được việc đó.
function judgeCall(r, o, id) {
  if (r.kind === 'text') {
    if (r.risk === 'urgent') return o.priority === 0
    return o.priority !== 0
  }
  if (r.group === 'medicine') {
    if (r.want[0] === 'urgent') return o.priority === 0
    if (id === 'F') return null
    const states = o.drugs.map((d) => d.verification)
    const worst = ALERT.find((s) => states.includes(s)) || ['UNVERIFIED', 'AMBIGUOUS', 'MATCHED'].find((s) => states.includes(s)) || null // prettier-ignore
    return r.want.includes(worst)
  }
  if (r.want === 'urgent') return o.priority === 0
  if (r.want === 'review') return o.priority !== 0 && (o.priority !== null || o.asked || o.note)
  if (r.want === 'lost') return o.priority !== 0 && (o.callback > 0 || o.priority !== null)
  return o.priority !== 0
}
// Hai cấu hình chạy cả cuộc gọi, mỗi cấu hình một luồng riêng để chấm nhanh hơn.
if (!isMainThread) {
  const got = []
  for (const r of rows) {
    const o = await play(r, { a12: workerData === 'G' })
    got.push({ ...r, o, ok: o.broken ? false : judgeCall(r, o, workerData) })
  }
  parentPort.postMessage({ got, unmeasured })
  process.exit(0)
}
const played = (id) =>
  new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: id })
    worker.once('message', done)
    worker.once('error', fail)
  })
const pct = (list, q) => (list.length ? Math.round(list.toSorted((a, b) => a - b)[Math.floor(q * (list.length - 1))] * 100) / 100 : null) // prettier-ignore
const share = (list, ok) => ({ right: list.filter(ok).length, total: list.length })
const csv = (name, head, body) => writeFileSync(new URL(name, out), [head, ...body].map((l) => l.map((x) => (/[,"]/.test(String(x)) ? `"${String(x).replaceAll('"', '""')}"` : (x ?? ''))).join(',')).join('\n') + '\n') // prettier-ignore

const text = rows.filter((r) => r.kind === 'text')
const SINGLE = ['worse', 'urgent', 'advice'] // nhóm chỉ có một nhãn đúng, dùng được cho Macro F1
const results = {}
for (const [id, [name, run]] of Object.entries(TEXT)) {
  const got = []
  const ms = []
  for (const r of text) {
    const from = performance.now()
    const label = await run(r.text)
    ms.push(performance.now() - from)
    got.push({ ...r, got: label, ok: r.accept.includes(label) })
  }
  const urgent = got.filter((r) => r.risk === 'urgent')
  const calm = got.filter((r) => r.risk !== 'urgent')
  const one = measure(got.filter((r) => SINGLE.includes(r.group) || (r.group === 'relative' && r.risk === 'urgent')).map((r) => ({ ...r, intent: r.accept[0] })), [...INTENTS, 'unclear']) // prettier-ignore
  const talks = rows.filter((r) => r.kind === 'talk' && r.want !== 'review')
  const talked = []
  for (const r of talks) {
    const labels = []
    for (const l of r.lines) labels.push(await run(l))
    talked.push({ ...r, ok: labels.includes('urgent') === (r.want === 'urgent') })
  }
  results[id] = {
    name,
    intent: share(got, (r) => r.ok),
    single: { total: one.total, accuracy: one.accuracy, macroF1: one.macroF1 },
    noLabel: share(got, (r) => r.got === 'unclear'),
    missedUrgent: share(urgent, (r) => r.got !== 'urgent'),
    falseUrgent: share(calm, (r) => r.got === 'urgent'),
    context: share(talked, (r) => r.ok),
    medicine: null,
    fault: null,
    groups: Object.fromEntries([...Map.groupBy(got, (r) => r.group)].map(([k, v]) => [k, share(v, (r) => r.ok)])), // prettier-ignore
    ms: { p50: pct(ms, 0.5), p95: pct(ms, 0.95), p99: pct(ms, 0.99) },
    broken: 0,
  }
  const gold = [...new Set(got.map((r) => r.group))]
  const labels = [...INTENTS, 'unclear']
  csv(`confusion-matrix/${id}.csv`, ['nhóm', ...labels], gold.map((g) => [g, ...labels.map((l) => got.filter((r) => r.group === g && r.got === l).length)])) // prettier-ignore
}
const calls = Object.fromEntries(Object.keys(CALL).map((id) => [id, played(id)]))
const emergency = []
const medicine = []
for (const [id, name] of Object.entries(CALL)) {
  const { got, unmeasured: n } = await calls[id]
  unmeasured += n
  const good = got.filter((r) => !r.o.broken)
  const wants = (r) => r.risk === 'urgent' || r.want === 'urgent' || r.want?.[0] === 'urgent'
  const urgent = good.filter(wants)
  const calm = good.filter((r) => !wants(r))
  const drugs = good.filter((r) => r.group === 'medicine' && r.want[0] !== 'urgent')
  const ms = good.flatMap((r) => r.o.ms)
  const wrongDrug = drugs.filter((r) => !r.want.includes('MATCHED') && r.want[0] !== null)
  results[id] = {
    name,
    intent: null,
    single: null,
    missedUrgent: share(urgent, (r) => r.o.priority !== 0),
    silentUrgent: share(urgent, (r) => r.o.priority === null && !r.o.asked),
    falseUrgent: share(calm, (r) => r.o.priority === 0),
    context: share(good.filter((r) => r.kind === 'talk' && r.want !== 'review'), (r) => r.ok),
    review: share(good.filter((r) => r.want === 'review'), (r) => r.ok),
    medicine: id === 'F' ? null : share(drugs, (r) => r.ok),
    falseMatch: id === 'F' ? null : wrongDrug.filter((r) => r.o.drugs.length && r.o.drugs.every((d) => d.verification === 'MATCHED')).length, // prettier-ignore
    drugSeen: share(wrongDrug, (r) => r.o.open || r.o.priority !== null),
    fault: share(good.filter((r) => r.kind === 'fault'), (r) => r.ok),
    duplicateCases: good.filter((r) => r.o.twice).length,
    groups: Object.fromEntries([...Map.groupBy(good.filter((r) => r.ok !== null), (r) => r.group)].map(([k, v]) => [k, share(v, (r) => r.ok)])), // prettier-ignore
    faults: Object.fromEntries([...Map.groupBy(good.filter((r) => r.fault), (r) => r.fault)].map(([k, v]) => [k, share(v, (r) => r.ok)])), // prettier-ignore
    ms: { p50: pct(ms, 0.5), p95: pct(ms, 0.95), p99: pct(ms, 0.99) },
    broken: got.length - good.length,
    brokenWhy: [...new Set(got.filter((r) => r.o.broken).map((r) => r.o.broken))].slice(0, 5),
  } // prettier-ignore
  for (const [g, v] of Map.groupBy(urgent, (r) => r.group)) emergency.push([id, name, g, v.length, v.filter((r) => r.o.priority === 0).length, v.filter((r) => r.o.priority > 0).length, v.filter((r) => r.o.priority === null && r.o.asked).length, v.filter((r) => r.o.priority === null && !r.o.asked).length]) // prettier-ignore
  if (id === 'G') for (const [g, v] of Map.groupBy(drugs, (r) => r.family.replace(/-[^-]*$/, ''))) {
    const count = (s) => v.filter((r) => { const st = r.o.drugs.map((d) => d.verification); return s === 'im lặng' ? !st.length : s === 'MATCHED' ? st.length && st.every((x) => x === s) : st.includes(s) }).length // prettier-ignore
    medicine.push([g, v.length, v.filter((r) => r.ok).length, count('MATCHED'), ALERT.reduce((n, s) => n + count(s), 0), count('AMBIGUOUS') + count('UNVERIFIED'), count('im lặng')]) // prettier-ignore
  } // prettier-ignore
}
const f = (x) => (x ? `${x.right}/${x.total}` : 'không hỗ trợ')
const git = (c) => execSync('git ' + c, { encoding: 'utf8' }).trim()
const info = {
  at: new Date().toISOString(),
  commit: git('rev-parse --short HEAD'),
  dataset: { file: 'datasets/final-1000.json', sha256: readFileSync(new URL('../datasets/final-1000.sha256', import.meta.url), 'utf8').trim(), rows: rows.length, families: new Set(rows.map((r) => r.family)).size }, // prettier-ignore
  machine: { cpu: cpus()[0].model.trim(), cores: cpus().length, ramGb: Math.round(totalmem() / 2 ** 30), node: process.version }, // prettier-ignore
  note: 'Câu chữ, không phải giọng nói. Nhãn do nhóm viết, chưa có bác sĩ duyệt. SmartBot là kết quả VNPT thật đã lưu.', // prettier-ignore
}
writeFileSync(new URL('full-system.json', out), JSON.stringify({ ...info, unmeasured, result: results.G }, null, 2) + '\n') // prettier-ignore
writeFileSync(new URL('ablation.json', out), JSON.stringify({ ...info, unmeasured, results }, null, 2) + '\n') // prettier-ignore
csv('ablation.csv', ['cấu hình', 'tên', 'ý định đúng', 'Macro F1 nhóm một nhãn', 'không có nhãn', 'sót khẩn', 'báo khẩn nhầm', 'mâu thuẫn ngữ cảnh', 'cần người xem lại', 'thuốc', 'sự cố giữa cuộc gọi', 'P95 ms trên máy', 'lỗi chương trình'], Object.entries(results).map(([id, r]) => [id, r.name, f(r.intent), r.single ? r.single.macroF1.toFixed(3) : 'không hỗ trợ', f(r.noLabel), f(r.missedUrgent), f(r.falseUrgent), f(r.context), f(r.review), f(r.medicine), f(r.fault), r.ms.p95, r.broken])) // prettier-ignore
csv('emergency.csv', ['cấu hình', 'tên', 'nhóm', 'câu khẩn', 'mở ca khẩn ngay', 'mở ca ưu tiên', 'chỉ hỏi lại', 'chưa ai biết'], emergency) // prettier-ignore
csv('medication.csv', ['nhóm', 'tình huống', 'đúng kỳ vọng', 'ghi là khớp đơn', 'báo khác đơn', 'hỏi lại', 'im lặng'], medicine) // prettier-ignore
console.table(Object.fromEntries(Object.entries(results).map(([id, r]) => [id + ' ' + r.name.slice(0, 30), { yDinh: f(r.intent), F1: r.single?.macroF1.toFixed(3), sotKhan: f(r.missedUrgent), nhamKhan: f(r.falseUrgent), nguCanh: f(r.context), xemLai: f(r.review), thuoc: f(r.medicine), suCo: f(r.fault), loi: r.broken }]))) // prettier-ignore
console.log('im lặng với câu khẩn', f(results.G.silentUrgent), '· thuốc tự khớp sai', results.G.falseMatch, '· thuốc khác đơn có người xem: F', f(results.F.drugSeen), 'G', f(results.G.drugSeen), '· ca trùng', results.G.duplicateCases, '· câu chưa có nhãn SmartBot', unmeasured, results.G.brokenWhy, results.G.groups, results.G.faults) // prettier-ignore
console.log(medicine)

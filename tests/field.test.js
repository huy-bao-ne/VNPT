import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildField } from '../datasets/field-300.js'
import { SETS } from '../datasets/quality-sets.js'
import { CODES, RATINGS, TASKS, buildReport, completed, createField } from '../src/quality/field.js'
import { createQuality } from '../src/quality/index.js'
import { grade, summarize } from '../src/quality/grade.js'
import { gradeAll } from '../src/quality/replay.js'
import { active } from '../src/clinical/phases.js'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { renderFieldPage } from '../web/field.js'

const key = (s) =>
  s
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\d ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
const load = (f) => JSON.parse(readFileSync(new URL('../datasets/' + f, import.meta.url), 'utf8'))

test('Bộ thực địa: 30 người, mỗi người 10 câu, không trùng câu nào đã có', () => {
  const { rows } = SETS.field
  assert.deepEqual(rows, buildField())
  const size = (k) => [...Map.groupBy(rows, (r) => r[k]).values()].map((v) => v.length)
  assert.deepEqual(size('region'), [100, 100, 100])
  assert.deepEqual([...new Set(rows.map((r) => r.speakerId))].sort(), [...CODES].sort())
  assert(size('speakerId').every((n) => n === 10))
  const known = new Set(
    [
      ...['improve', 'old', 'test'].flatMap((set) => SETS[set].rows.map((r) => r.text)),
      ...Object.values(load('short-answers.json')).flat(),
      ...load('sentences-450.json').map((r) => r.text),
    ].map(key),
  )
  assert.deepEqual(
    rows.filter((r) => known.has(key(r.text))).map((r) => r.id),
    [],
  )
  assert.equal(new Set(rows.map((r) => key(r.text))).size, 300)
  // Câu trong kiểm thử chủ thể đã dùng để sửa luật nên không được nằm trong bộ này.
  const used = new Set(
    readFileSync(new URL('./subject.test.js', import.meta.url), 'utf8')
      .split(/[\n']/)
      .map(key),
  )
  assert.deepEqual(
    rows.filter((r) => used.has(key(r.text))).map((r) => r.id),
    [],
  )
})

// Điểm lần đầu khi chưa ai sửa luật theo bộ này. Chỉ chặn việc tụt xuống, không coi là đạt mục tiêu.
test('Bộ thực địa trên câu chữ không kém hơn lần chấm đầu', () => {
  const { rows } = SETS.field
  const marks = gradeAll(rows.map((row) => ({ row })))
  const s = summarize(rows.map((r, i) => ({ ...r, ...marks[i] })))
  assert(s.short.rate >= 0.89, String(s.short.rate))
  assert(s.flipped <= 1 && s.missedUrgent <= 1 && s.falseUrgent <= 2)
})

test('Chấm được cả việc báo khẩn nhầm người', () => {
  const row = { text: 'Vợ tôi đang khó thở quá', expect: 'urgent', who: 'self' }
  assert.equal(grade(row).wrongWho, true)
  assert.equal(grade({ ...row, who: 'other' }).wrongWho, undefined)
})

test('Chỉ tính cuộc gọi đi hết kịch bản là hoàn thành', () => {
  for (const [call, want] of [
    [{ phase: 'done' }, true],
    [{ phase: 'case' }, true],
    [{ phase: 'ended', advice: true, spoken: 1 }, true],
    [{ phase: 'ended', advice: true, spoken: 0 }, false],
    [{ phase: 'ended', ring: true, spoken: 3 }, false],
    [{ phase: 'missed', ring: true, spoken: 0 }, false],
    [{ phase: 'dropped', spoken: 2 }, false],
    [undefined, null],
  ])
    assert.equal(completed(call), want, JSON.stringify(call))
})

const ACTOR = { sub: 'Quản trị viên', role: 'admin' }
const START = { code: 'B01', ageGroup: '70-79', device: 'phone', noise: 'quiet', consent: 'signed' }
function setup(t) {
  const store = createStore(':memory:', true)
  t.after(() => store.db.close())
  const views = createViews(store.db)
  const read = async (name, args) => views[name](...args)
  const write = async (name, args) => store[name](...args)
  const quality = createQuality({ read, write })
  const field = createField({
    read,
    write,
    quality,
    ring: async (person) => store.start(person, null, null, false, true),
  })
  const last = () => store.getCall(store.db.prepare('SELECT max(id) id FROM calls').get().id)
  const say = (text, heard) => {
    const c = last()
    return store.respond(c.id, text, c.turns.length, null, null, null, heard)
  }
  const hangup = () => active.includes(last().phase) && store.end(last().id)
  return { store, field, quality, last, say, hangup }
}
const fails = (status) => (e) => e.status === status

test('Một phiên trọn vẹn: máy tự gọi, gọi tư vấn, ngắt lời, chấm điểm rồi rút đồng ý', async (t) => {
  const { store, field, quality, last, say, hangup } = setup(t)
  await assert.rejects(field.create({ ...START, person: 1, consent: '' }, ACTOR), fails(400))
  await assert.rejects(field.create({ ...START, person: 9999 }, ACTOR), fails(400))
  const { id } = await field.create({ ...START, person: 1, name: 'Tên thật' }, ACTOR)
  await assert.rejects(field.create({ ...START, person: 2 }, ACTOR), fails(409))
  await assert.rejects(field.finish(id, { task: 'auto', result: 'self' }, ACTOR), fails(409))

  // Việc 1: máy chủ tự đổ chuông.
  await field.start(id, { task: 'auto' }, ACTOR)
  assert.equal(last().turns[0].ring, true)
  const year = String(store.profile(1).year)
  say(year)
  await assert.rejects(field.finish(id, { task: 'auto', result: 'self' }, ACTOR), fails(409))
  for (let i = 0; i < 12 && active.includes(last().phase); i++) say('Bác khỏe, không sao cả')
  assert(['done', 'case'].includes(last().phase))
  store.recordTimings([
    { callId: last().id, turn: 3, at: Date.now(), total: 900 },
    { callId: last().id, turn: 5, at: Date.now(), total: 1500 },
  ])
  const first = await field.finish(id, { task: 'auto', result: 'self' }, ACTOR)
  assert.deepEqual(first.tasks.auto.call.totals, [900, 1500])

  // Việc 2 và 3: người tham gia tự gọi.
  await field.start(id, { task: 'advice' }, ACTOR)
  store.start(1, null, null, true)
  say(year)
  say('Tăng huyết áp nên ăn gì')
  hangup()
  await field.finish(id, { task: 'advice', result: 'help' }, ACTOR)
  await assert.rejects(field.rate(id, {}, ACTOR), fails(409))
  await field.start(id, { task: 'barge' }, ACTOR)
  store.start(1, null, null, true)
  say(year)
  say('Khoan, cho tôi hỏi đã', { interrupted: true })
  hangup()
  const third = await field.finish(id, { task: 'barge', result: 'self' }, ACTOR)
  assert.equal(third.tasks.barge.call.interrupted, 1)

  await assert.rejects(field.rate(id, { hear: 5 }, ACTOR), fails(400))
  const marks = Object.fromEntries(RATINGS.map((k, i) => [k, i ? 4 : 3]))
  await field.rate(id, marks, ACTOR)

  // Bản thu của cùng người đó, và của một người khác.
  const rows = ['B01', 'B02'].map((speakerId) => {
    const row = SETS.field.rows.find((r) => r.speakerId === speakerId)
    return { id: row.id, speakerId, heard: row.text, ageGroup: '70-79', device: 'laptop' }
  })
  const upload = { format: 'careloop-quality/1', set: 'field', source: 'people', rows }
  await quality.upload(upload, ACTOR)
  // Giọng máy không được lẫn vào báo cáo người thật.
  await quality.upload({ ...upload, source: 'synthetic' }, ACTOR)

  const { report, trials } = await field.page()
  assert.deepEqual(report.calls, { right: 3, count: 3, rate: 1 })
  assert.deepEqual([report.latency.count, report.latency.p50, report.latency.p95], [2, 900, 1500])
  assert.equal(report.barged.right, 1)
  assert.equal(report.tasks.advice.self.right, 0)
  assert.equal(report.ratings.hear.mean, 3)
  assert.equal(report.ratings.easy.good.rate, 1)
  assert.equal(report.voice.total, 2)
  assert.equal(report.voice.region.north.all.count, 2)
  assert.equal(report.voice.ageGroup['70-79'].all.count, 2)
  assert.equal(report.voice.device.laptop.all.count, 2)
  const kept = JSON.stringify(trials)
  for (const secret of ['Tên thật', year, 'Khoan', 'huyết áp', store.profile(1).name])
    assert(!kept.includes(secret), 'Phiên không được lưu: ' + secret)

  await field.withdraw(id, ACTOR)
  const after = await field.page()
  assert.equal(after.trials.length, 0)
  assert.equal(after.report.voice.total, 1, 'Câu của người đã rút phải biến mất khỏi báo cáo')
})

test('Hai màn hình cùng sửa một phiên thì bản cũ không đè bản mới', async (t) => {
  const { store, field } = setup(t)
  const trial = await field.create({ ...START, person: 1 }, ACTOR)
  await field.start(trial.id, { task: 'advice' }, ACTOR)
  assert.throws(
    () => store.saveFieldTrial({ ...trial, version: 2 }, ACTOR, 'Bản cũ'),
    (e) => e.status === 409,
  )
})

test('Chưa có dữ liệu thì báo cáo nói rõ, không hiện số nào', () => {
  const report = buildReport([], [])
  assert.equal(report.voice, null)
  assert.equal(report.calls.rate, null)
  const helpers = {
    esc: String,
    icon: () => '',
    btn: (a, t) => `<button>${t}</button>`,
    when: String,
  }
  const html = renderFieldPage({ codes: CODES, trials: [], report }, helpers)
  assert.match(html, /Đã thu giọng <b>0\/30 người/)
  assert.match(html, /Chưa có dữ liệu/)
  assert.match(html, /chưa thay thế đánh giá lâm sàng của chuyên gia y tế/)
  assert(!/\d%<\/b>|NaN|undefined|\d giây/.test(html))
  assert.equal(TASKS.length, 3)
})

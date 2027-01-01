// Lịch sử Agent khi cơ sở dữ liệu mất kết nối rồi hoạt động lại.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createAgentMonitor } from '../src/observability/agents.js'
import { createOutbox } from '../src/observability/outbox.js'
import { turnClock } from '../src/observability/turns.js'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { AGENTS } from '../src/agents/registry.js'
import { renderAgentsPage } from '../web/agents.js'

const down = () => {
  throw Error('mất kết nối')
}
// Kho thật, có công tắc ngắt kết nối và đồng hồ tự chỉnh.
function setup(retry) {
  const t = { now: Date.UTC(2027, 0, 1), up: true, tries: 0 }
  const store = createStore(':memory:', true, () => t.now)
  const views = createViews(store.db)
  t.store = store
  t.agents = createAgentMonitor({
    now: () => t.now,
    retry,
    read: async (method, args) => views[method](...args),
    write: async (method, args) => {
      t.tries++
      return t.up ? store[method](...args) : down()
    },
  })
  t.turn = (call, n) => {
    const flow = t.agents.begin(call, n)
    flow.add(AGENTS[2], 0, 'other', { report: () => ({ decision: 'Thử' }) })
    flow.finish({ phase: 'ask' })
    return flow
  }
  t.saved = () => store.db.prepare('SELECT * FROM agent_runs ORDER BY seq').all()
  return t
}

test('Database lỗi rồi phục hồi: cả lượt 1 và lượt 2 đều còn trong lịch sử', async () => {
  const t = setup()
  t.up = false
  t.turn(1, 1)
  assert.equal(await t.agents.flush(), false)
  assert.equal(t.saved().length, 0)
  const broken = await t.agents.page()
  // Trong lúc chờ, lượt vẫn xem được và trang báo chưa đồng bộ.
  assert.deepEqual([broken.runs.length, broken.sync.ok, broken.sync.waiting], [1, false, 1])

  t.up = true
  t.now += 2000
  t.turn(1, 2)
  assert.equal(await t.agents.flush(), true)
  assert.deepEqual(
    t.saved().map((r) => JSON.parse(r.data).turn),
    [1, 2],
  )
  const fine = await t.agents.page()
  assert.deepEqual([fine.runs.length, fine.sync.ok, fine.sync.waiting], [2, true, 0])
})

test('Thử lại có khoảng chờ tăng dần, hết số lần thì ngừng, bấm thử lại thì chạy ngay', async () => {
  const t = setup({ tries: 4 })
  t.up = false
  t.turn(1, 1)
  const at = []
  for (let second = 0; second < 300; second++) {
    const before = t.tries
    await t.agents.flush()
    if (t.tries > before) at.push(second)
    t.now += 1000
  }
  assert.deepEqual(at, [0, 2, 6, 14])
  assert.equal(t.agents.sync().retryAt, null)
  t.up = true
  await t.agents.flush()
  assert.equal(t.saved().length, 0, 'đã ngừng tự thử')
  assert.equal(await t.agents.flush({ force: true }), true)
  assert.equal(t.saved().length, 1)

  // Đã ngừng mà có lượt mới thì tự thử thêm một lần sau khoảng chờ dài nhất.
  t.up = false
  t.turn(1, 2)
  for (let i = 0; i < 40; i++, t.now += 1000) await t.agents.flush()
  assert.equal(t.agents.sync().retryAt, null)
  t.up = true
  t.turn(1, 3)
  await t.agents.flush()
  assert.equal(t.saved().length, 1)
  t.now += 60000
  assert.equal(await t.agents.flush(), true)
  assert.equal(t.saved().length, 3)
})

test('Lượt có thêm bước trong lúc đang ghi thì bản mới hơn vẫn được ghi sau', async () => {
  const sent = []
  let release
  const box = createOutbox(async (rows) => {
    sent.push(rows)
    await new Promise((done) => (release = done))
  })
  const row = { id: 'a', steps: ['một'] }
  box.put(row)
  const first = box.flush()
  row.steps.push('hai')
  box.put(row)
  // Hai lần ghi không chạy chồng nhau.
  assert.equal(box.flush(), first)
  release()
  await first
  assert.deepEqual([sent.length, sent[0][0].steps], [1, ['một']])
  assert.equal(box.state().waiting, 1)
  const second = box.flush()
  release()
  await second
  assert.deepEqual(sent[1][0].steps, ['một', 'hai'])
  assert.equal(box.state().waiting, 0)
})

test('Ghi lỗi giữa chừng không đưa bản cũ đè lên bản mới, kho cũng từ chối bản cũ', async () => {
  const t = setup()
  const flow = t.turn(1, 1)
  t.up = false
  const failing = t.agents.flush()
  flow.add(AGENTS[3], 0, { count: 1, valid: true })
  await failing
  t.up = true
  await t.agents.flush({ force: true })
  const row = t.saved()[0]
  const data = JSON.parse(row.data)
  assert.equal(data.steps.length, 2)
  // Lần ghi cũ đến muộn.
  t.store.saveAgentRuns([{ ...row, data: undefined, ...data, rev: data.rev - 1, steps: [] }])
  assert.equal(JSON.parse(t.saved()[0].data).steps.length, 2)
})

test('Hàng chờ có giới hạn và báo số lượt đã bỏ, ghi theo từng nhóm', async () => {
  let up = false
  const groups = []
  const box = createOutbox(async (rows) => (up ? groups.push(rows.length) : down()), { limit: 5, batch: 2 }) // prettier-ignore
  for (let i = 0; i < 7; i++) box.put({ id: String(i) })
  await box.flush()
  assert.deepEqual([box.state().waiting, box.state().lost], [5, 2])
  up = true
  await box.flush({ force: true })
  assert.deepEqual(groups, [2, 2, 1])
  // Mất thật thì vẫn phải báo, kể cả khi đã hết hàng chờ.
  assert.equal(box.state().ok, false)
})

test('Nhóm sau hỏng thì nhóm đã ghi xong không bị ghi lại', async () => {
  const seen = []
  let calls = 0
  const box = createOutbox(
    async (rows) => {
      if (++calls === 2) down()
      seen.push(...rows.map((r) => r.id))
    },
    { batch: 2 },
  )
  for (const id of ['a', 'b', 'c']) box.put({ id })
  await box.flush()
  await box.flush({ force: true })
  assert.deepEqual(seen, ['a', 'b', 'c'])
})

test('Số đo thời gian cũng được giữ khi ghi lỗi', async () => {
  let up = false
  const saved = []
  const clock = turnClock(async (rows) => (up ? saved.push(...rows) : down()))
  clock.note(1, 1, { ai: 10 })
  const failing = clock.flush()
  clock.note(1, 1, { db: 5 })
  await assert.rejects(failing)
  up = true
  await clock.flush()
  assert.deepEqual([saved.length, saved[0].ai, saved[0].db], [1, 10, 5])
})

test('Cảnh báo đi theo dòng trực tiếp lúc mất kết nối và lúc có lại', async () => {
  const t = setup()
  const seen = []
  t.agents.listen((e) => e.type === 'sync' && seen.push(e.sync))
  const settle = () => new Promise((done) => setImmediate(done))
  t.turn(1, 1)
  await t.agents.flush()
  await settle()
  assert.equal(seen.length, 0, 'bình thường thì không báo gì')
  t.up = false
  t.turn(1, 2)
  await t.agents.flush()
  await settle()
  assert.deepEqual([seen[0].ok, seen[0].waiting], [false, 1])
  t.up = true
  await t.agents.flush({ force: true })
  await settle()
  assert.deepEqual([seen.length, seen[1].ok, seen[1].waiting], [2, true, 0])
})

test('Trang báo chưa đồng bộ, và không báo gì khi đã đủ', async () => {
  const t = setup()
  t.up = false
  t.turn(1, 1)
  const helpers = { esc: String, icon: () => '', btn: (a, text) => `<button>${text}</button>`, time: () => '08:00' } // prettier-ignore
  const draw = async () =>
    renderAgentsPage({ ...(await t.agents.page()), shadow: { state: 'off' } }, helpers)
  const html = await draw()
  assert.match(html, /role="alert"[\s\S]*Lịch sử Agent chưa đồng bộ[\s\S]*1 lượt[\s\S]*Thử lưu lại/)
  t.up = true
  await t.agents.flush({ force: true })
  assert.doesNotMatch(await draw(), /chưa đồng bộ/)
})

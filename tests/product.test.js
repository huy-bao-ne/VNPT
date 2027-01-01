import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { runDemo } from '../src/demo-run.js'
test('12 tình huống SQLite riêng, không thay đổi kho chính', async (t) => {
  const { db } = createStore()
  t.after(() => db.close())
  const read = () => db.prepare('SELECT v FROM changes').get().v
  const before = read()
  for (let i = 1; i <= 12; i++) assert.equal((await runDemo(i)).ok, true, 'demo ' + i)
  assert.equal(read(), before)
})
test('Một người nhận, chuyển bác sĩ theo ca trực, lưu hẹn và chặn cập nhật khi đã đóng', (t) => {
  const s = createStore(),
    v = createViews(s.db),
    a = { role: 'doctor', sub: 'BS mẫu' }
  t.after(() => s.db.close())
  const d = v.state({ page: 'home' })
  const id = d.cases.find((c) => c.status === 'new').id
  s.take(id, a)
  assert.throws(() => s.take(id, a), { status: 409 })
  assert.throws(() => s.addCaseNote(id, 'Thử', a, { kind: 'assign', value: 'Ngoài ca trực' }))
  s.addCaseNote(id, 'Chuyển xử lý', a, { kind: 'refer', value: d.staff[1] })
  assert.equal(v.timeline(id).item.owner, d.staff[1])
  const value = Date.now() + 3600000
  s.addCaseNote(id, 'Theo dõi', a, { kind: 'review_due', value })
  assert.equal(Date.parse(v.timeline(id).item.reviewAt), value)
  s.close(id, 'Hoàn tất hỗ trợ theo kịch bản kiểm thử.', a)
  assert.throws(() => s.addCaseNote(id, 'Thử', a, { kind: 'result' }), { status: 409 })
})
test('Tách pending, lọc phân tích, không trả hội thoại hoặc tên bệnh nhân', (t) => {
  const { db } = createStore(),
    v = createViews(db)
  t.after(() => db.close())
  db.prepare("INSERT INTO calls(person,created,phase,turns) VALUES(60,?,'pending','[]')").run(
    Date.now() - 1,
  )
  const d = v.state({ page: 'home', dashboard: 'day' })
  assert.deepEqual(d.dashboard.rows.find((p) => p.id === 60).calls, [0, 0, 0, 0, 1])
  const params = { page: 'analytics', from: Date.now() - 86400000, until: Date.now() + 100 }
  const a = v.state(params)
  assert(a.groups[3][1][0][1] > 0)
  assert(!JSON.stringify(a).includes('Nguyễn Thị Lan'))
  assert.throws(() => v.state({ ...params, from: 0 }))
  assert.equal(v.state({ page: 'phone', person: 1 }).agenda, undefined)
})

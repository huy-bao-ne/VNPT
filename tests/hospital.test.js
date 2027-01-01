import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { periods } from '../src/hospital.js'
const now = Date.parse('2027-01-01T00:01:00+07:00')
test('Mốc giờ Việt Nam, thứ hai và năm mới', () => {
  for (const [unit, n, last] of [
    ['day', 7, '2027-01-01'],
    ['week', 8, '2026-12-28'],
    ['month', 6, '2027-01-01'],
  ]) {
    const a = periods(now, unit)
    assert.equal(a.length, n)
    assert.equal(a.at(-1), Date.parse(last + 'T00:00:00+07:00'))
  }
})
test('Tổng quan dùng toàn bộ hồ sơ, giữ đúng mức, thứ tự ưu tiên và phạm vi cổng', (t) => {
  const { db } = createStore()
  t.after(() => db.close())
  const v = createViews(db)
  for (const page of ['ops', 'phone', 'people', 'history'])
    assert.equal(v.state({ page, dashboard: 'day' }).dashboard, undefined)
  const d = v.state({ page: 'home', dashboard: 'day', q: 'zzzz' })
  assert.equal(d.total, 0)
  const rows = d.dashboard.rows
  assert.equal(rows.length, db.prepare('SELECT count(*) n FROM people').get().n)
  for (const [k, n] of Object.entries(d.risk.counts))
    assert.equal(rows.filter((p) => p.history.at(-1) === k).length, n)
  assert.deepEqual(
    rows
      .filter((p) => p.order !== null)
      .sort((a, b) => a.order - b.order)
      .slice(0, 4)
      .map((p) => p.id),
    d.risk.queue.map((r) => r.personId),
  )
  assert(rows.some((p) => p.owner === 'Bác sĩ trực'))
  assert(!JSON.stringify(rows).includes('"turns"'))
})
test('Lượt gọi lại có thể thành công, thất bại hoặc đang gọi, loại cuộc ngoài kỳ', (t) => {
  const { db } = createStore(':memory:', true, () => now)
  t.after(() => db.close())
  const insert = db.prepare('INSERT INTO calls(person,created,phase,turns) VALUES(60,?,?,?)')
  insert.run(now, 'done', '[{"missedId":2}]')
  insert.run(now, 'missed', '[{"callback":3}]')
  insert.run(now, 'verify', '[]')
  insert.run(periods(now, 'day')[0] - 1, 'done', '[]')
  const v = createViews(db, () => now)
  const calls = (dashboard) =>
    v.state({ page: 'home', dashboard }).dashboard.rows.find((p) => p.id === 60).calls
  assert.deepEqual(calls('day'), [1, 1, 1, 2, 0])
  assert.deepEqual(calls('month'), [2, 1, 1, 2, 0])
})

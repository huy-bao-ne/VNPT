import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
test('Đính chính chủ thể giữ dấu vết gốc trong cửa sổ đúng người', (t) => {
  let now = Date.now()
  const s = createStore(':memory:', true, () => now)
  t.after(() => s.db.close())
  const v = createViews(s.db, () => now)
  function say(text) {
    let c = s.start(9)
    c = s.respond(c.id, String(s.profile(9).year), 1)
    return s.respond(c.id, text, c.turns.length)
  }
  const c = say('Bác bị chóng mặt từ sáng')
  now += 2 * 86400000
  const d = say('Không phải bác chóng mặt, vợ bác mới chóng mặt.')
  const r = v.sharedMemory(9, 3)
  assert.ok(!r.confirmedFacts.some((f) => f.topic === 'dizzy'))
  assert.ok(r.window.changes.some((x) => x.callId === d.id && x.action === 'correct_subject'))
  assert.ok(r.window.observations.some((o) => o.callId === c.id))
  assert.ok(!v.sharedMemory(9, 1).window.observations.some((o) => o.callId === c.id))
  assert.ok(!v.sharedMemory(10, 30).window.changes.some((o) => o.callId === d.id))
  assert.throws(() => v.sharedMemory(9, 2), { status: 400 })
  assert.equal(s.getCall(c.id).turns.at(-2).text, 'Bác bị chóng mặt từ sáng')
})

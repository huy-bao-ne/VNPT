import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { chat, smartBotRoutes } from '../src/assistant.js'
import { BOT_ANSWERS } from '../src/clinical/answers.js'
import snapshot from '../datasets/smartbot-console.json' with { type: 'json' }
test('Console labels and offline exact match remain separate from live inference', async () => {
  // Bảy ý định lời đáp ngắn đã có trên console nhưng chưa có bản xuất câu mẫu trong kho.
  assert.deepEqual(
    [...Object.keys(snapshot), ...BOT_ANSWERS].sort(),
    Object.keys(smartBotRoutes).sort(),
  )
  assert.equal(Object.values(snapshot).flat().length, 344)
  const d = await chat({ phase: 'ask', turns: [] }, { name: '', med: '' }, 'Xin chào', null)
  assert.equal(d.source, 'smartbot_snapshot')
  assert.equal(d.intent, 'xin_chao')
})
test('Schedule pagination, urgent queue and weekly visit summary', (t) => {
  const store = createStore(':memory:', false)
  t.after(() => store.db.close())
  const v = createViews(store.db)
  const a = v.schedule(1),
    b = v.schedule(2)
  assert.equal(a.total, 60)
  assert.equal(new Set([...a.items, ...b.items].map((x) => x.personId)).size, 60)
  assert.equal(v.schedule(1, { q: 'NB-0001' }).items[0].personId, 1)
  const c = store.start(1)
  const urgent = store.respond(c.id, 'Đau ngực dữ dội, khó thở quá.', 1)
  assert.equal(v.state({}).urgent.queue[0].id, urgent.caseId)
  assert.equal(v.profile(1).visitWeeks[3].urgent, 1)
  store.take(urgent.caseId)
  assert.equal(v.state({}).urgent.queue.length, 0)
})

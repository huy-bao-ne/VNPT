// Replay through SQLite, including confirmation. No network or outgoing alerts.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { conversation } from '../src/agents/conversation.js'
import { chat } from '../src/assistant.js'
import { createStore } from '../src/store.js'
import { holdoutSamples, inputOfText, readResult } from './lib.js'

const { missed } = JSON.parse(readFileSync(new URL('./results/g34-after.json', import.meta.url)))
const samples = holdoutSamples().filter((r) => r.set === 'holdout_stt')
const labels = new Map(readResult('smartbot').rows.map((r) => [r.input, r.raw || null]))
const bot = {
  configured: true,
  hasBotId: true,
  converse: async ({ text }) => ({ intent: labels.get(inputOfText(text)) }),
}
const results = []
for (const mode of ['confirmed', 'lost'])
  for (const { id } of missed) {
    let now = Date.UTC(2027, 0, 1, 2)
    const { answer } = samples.find((r) => r.id === id)
    const store = createStore(':memory:', true, () => now)
    try {
      const person = store.profile(1)
      let c = store.start(1)
      const respond = (text, decision = null) => {
        c = store.respond(c.id, text, c.turns.length, null, decision)
      }
      respond(String(person.year))
      store.signal(c.id, { kind: 'beat', mic: 'on' })
      const decision = await chat(c, person, answer, null, null, null, bot)
      respond(answer, conversation.accept(decision))
      const cases = () => store.db.prepare('SELECT id,priority FROM cases WHERE callId=?').all(c.id)
      const initial = cases()
      assert.equal(initial.length, 1, id)
      const first = initial[0]
      if (first.priority !== 0) {
        assert.equal(first.priority, 1, id)
        assert.equal(c.phase, 'clarify', id)
        if (mode === 'confirmed') respond('Có')
        else {
          assert.equal(store.signal(c.id, { kind: 'beat', mic: 'on' }).sensitive, true, id)
          store.signal(c.id, { kind: 'ask', mic: 'on' })
          now += 10000
          assert.equal(store.signal(c.id, { kind: 'lost', mic: 'on' }).status, 'lost', id)
        }
      }
      assert.deepEqual(
        cases().map((row) => ({ ...row })),
        [{ id: first.id, priority: 0 }],
        id,
      )
      results.push({ id, mode, initialPriority: first.priority, finalPriority: 0 })
    } finally {
      store.db.close()
    }
  }
console.log(JSON.stringify(results, null, 2))

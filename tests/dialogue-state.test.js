import test from 'node:test'
import assert from 'node:assert/strict'
import { pendingPlan, dialogueState } from '../src/agents/dialogue-state.js'
test('Bỏ câu thường đã trả lời, giữ lại câu nguy hiểm và ý đang chờ', () => {
  const q = (topic) => ({
    by: 'bot',
    text: 'Còn không ạ?',
    plan: { now: { topic, kind: 'symptom' } },
  })
  const call = {
    phase: 'ask',
    turns: [
      q('dizzy'),
      { by: 'user', answer: 'deny' },
      q('fatigue'),
      { by: 'user', answer: 'repeat', interrupted: true },
      q('fatigue'),
    ],
  }
  const state = dialogueState(call)
  assert.deepEqual(state.answeredSlots, ['dizzy'])
  assert.equal(state.previousTopic, 'dizzy')
  assert.equal(state.interruptionCount, 1)
  assert.deepEqual(state.unresolvedIssues, ['fatigue'])
  const items = ['dizzy', 'fatigue', 'danger:other'].map((topic) => ({ kind: 'symptom', topic }))
  assert.deepEqual(pendingPlan(call, { items }).items, items.slice(1))
  assert.equal(dialogueState({ ...call, phase: 'verify' }).pendingQuestion, null)
})

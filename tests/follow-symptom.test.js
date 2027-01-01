import test from 'node:test'
import assert from 'node:assert/strict'
import { plainAnswer, sideReply, questionKind } from '../src/clinical/answers.js'

test('Hỏi triệu chứng tự do giữ nguyên lời đáp khi chưa có mục trong kế hoạch', () => {
  for (const plan of [undefined, { now: null }]) {
    const call = {
      phase: 'follow',
      turns: [{ text: 'Bác khó chịu ở đâu ạ?', memory: { field: 'symptom' }, plan }],
    }
    const answer = { intent: 'same' }
    assert.equal(questionKind(call), 'free')
    assert.equal(plainAnswer(call, answer, 'Vẫn vậy con ơi'), 'Vẫn vậy con ơi')
    assert.doesNotThrow(() => sideReply(call, answer))
  }
})

test('Hỏi lại triệu chứng đã có tên vẫn hiểu lời phủ định', () => {
  const call = { phase: 'ask', turns: [{ plan: { now: { kind: 'symptom', text: 'Ho' } } }] }
  assert.equal(plainAnswer(call, { intent: 'deny' }, 'Hết rồi'), 'Không')
})

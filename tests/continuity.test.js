import test from 'node:test'
import assert from 'node:assert/strict'
import { contactState } from '../src/clinical/continuity.js'
import { urgentContinuation } from '../src/agents/safety.js'
import { screen } from '../src/dialogue.js'
test('Câu ngắt giữa hai lượt chỉ được nối trong cùng lời kể', () => {
  const call = {
    phase: 'ask',
    turns: [
      { by: 'user', text: 'Tôi đang đau…' },
      { by: 'bot', text: 'Bác nói tiếp ạ' },
    ],
  }
  assert.equal(urgentContinuation(call, 'ngực quá'), true)
  assert.equal(urgentContinuation(call, 'bụng'), false)
  assert.equal(urgentContinuation({ ...call, phase: 'verify' }, 'ngực'), false)
  assert.equal(screen('Tay trái bác giơ hông lên'), 'urgent')
  assert.notEqual(screen('Tôi không bị đau ngực'), 'urgent')
})
test('Phân biệt sự cố kỹ thuật, chờ và mất phản hồi mà không chẩn đoán', () => {
  for (const reason of ['offline', 'mic', 'hangup'])
    assert.equal(contactState({ status: 'lost', reason }, true), reason)
  assert.equal(contactState({ status: 'asking' }, false), 'confirming')
  assert.equal(contactState({ status: 'lost' }, false), 'unanswered')
  assert.equal(contactState({ status: 'lost' }, true), 'lost_after_alert')
})

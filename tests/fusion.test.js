import assert from 'node:assert/strict'
import test from 'node:test'
import { chat, KNOWN_INTENTS } from '../src/assistant.js'
import { cleanFusion, conversation } from '../src/agents/conversation.js'
import { HOW, fuse } from '../src/clinical/fusion.js'

const vote = (intent, score = 0.9) => ({ intent, score })
const pick = (bot, v) => {
  const { intent, fusion } = fuse(bot, v)
  return [intent, fusion.how]
}
test('Hai nguồn đồng ý, trái ý, thiếu một bên và không bên nào hiểu', () => {
  assert.deepEqual(pick('same', vote('same')), ['same', 'agree'])
  assert.deepEqual(pick('confirm', vote('not_done')), ['not_done', 'model'])
  assert.deepEqual(pick('confirm', vote('not_done', 0.4)), ['confirm', 'bot'])
  assert.deepEqual(pick('fallback', vote('same', 0.4)), ['same', 'only_model'])
  assert.deepEqual(pick('appointment', vote('deny')), ['appointment', 'only_bot'])
  assert.deepEqual(pick('better', vote(null)), ['better', 'bot'])
  assert.deepEqual(pick('unknown', vote(null)), [null, 'none'])
})
test('Mọi cặp nhãn: một bên nghi nguy hiểm thì không bao giờ bị bên kia hạ xuống', () => {
  const urgent = ['emergency', 'unresponsive']
  for (const label of KNOWN_INTENTS)
    for (const danger of urgent)
      for (const score of [0.1, 0.5, 0.99]) {
        assert(urgent.includes(fuse(danger, vote(label, score)).intent), `${danger}/${label}`)
        assert(urgent.includes(fuse(label, vote(danger, score)).intent), `${label}/${danger}`)
      }
  for (const label of KNOWN_INTENTS)
    if (!urgent.includes(label))
      assert.equal(fuse('check_emergency', vote(label)).intent, 'check_emergency')
})
test('SmartBot báo nặng hơn thì mô hình không được đổi thành nhẹ hơn', () => {
  for (const label of KNOWN_INTENTS)
    if (!['emergency', 'unresponsive', 'check_emergency'].includes(label))
      assert.equal(fuse('worsening', vote(label, 0.99)).intent, 'worsening', label)
})
test('Một bên nghe là đỡ, một bên nghe là nặng: hỏi người bệnh, chưa ghi bên nào', async () => {
  const said = 'Trong người khoan khoái hơn hẳn mấy bữa trước'
  const call = { phase: 'ask', turns: [{ by: 'bot', text: 'Hôm nay bác thấy thế nào ạ?' }] }
  const bot = { configured: true, hasBotId: true, converse: async () => ({ intent: 'better' }) }
  const d = await chat(call, { name: '', med: '' }, said, null, fetch, null, bot)
  assert.deepEqual([d.intent, d.fusion.how], ['better', 'opposite'])
})
test('Câu khẩn theo luật không đi qua bước kết hợp, SmartBot nói “ổn” cũng không đổi được', async () => {
  let asked = 0
  const bot = { configured: true, hasBotId: true, converse: async () => (asked++, { intent: 'stable' }) } // prettier-ignore
  const call = { phase: 'ask', turns: [{ by: 'bot', text: 'Hôm nay bác thấy thế nào ạ?' }] }
  const out = await chat(call, { name: '', med: '' }, 'Tôi đang khó thở quá', null, null, null, bot, null) // prettier-ignore
  assert.equal(out, null)
  assert.equal(asked, 0)
})
test('Vết giải thích chỉ có nhãn và con số, không lọt lời nói', () => {
  const dirty = {
    how: 'model',
    bot: 'Bác Lan đau ngực',
    model: 'not_done',
    score: 7,
    text: 'Bác Lan',
  }
  assert.deepEqual(cleanFusion(dirty), { how: 'model', bot: null, model: 'not_done', score: 1 })
  assert.equal(cleanFusion({ how: 'lạ' }), null)
  const kept = conversation.accept({ intent: 'not_done', source: 'local_model', fusion: dirty })
  assert(!JSON.stringify(kept).includes('Lan'))
  assert(conversation.report(kept, {}).basis.includes(HOW.model))
})

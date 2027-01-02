import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import test from 'node:test'
import { conversation } from '../src/agents/conversation.js'
import { chat } from '../src/assistant.js'
import { botAnswer } from '../src/clinical/answers.js'
import { guess, localIntent, soundsUrgent } from '../src/clinical/intent-model.js'
import { screen } from '../src/dialogue.js'
import { holdout600 } from '../benchmark/holdout-600.js'
import { trainingRows } from '../ml/train-intent.js'
import { clean } from '../ml/text.js'

const call = { phase: 'ask', turns: [{ by: 'bot', text: 'Hôm nay bác thấy thế nào ạ?' }] }
const p = { name: '', med: '' }
const ask = (text, bot = null, at = call) => chat(at, p, text, null, null, null, bot)
const bot = (intent) => ({ configured: true, hasBotId: true, converse: async () => ({ intent }) })
const ODD = 'Coi bộ người tui khá lên dần'

test('VNPT không có nhãn hoặc không kết nối được thì bộ phân loại trên máy chủ đoán thay', async () => {
  assert.equal(localIntent(ODD), 'better')
  for (const b of [
    null,
    bot(null),
    bot('fallback'),
    { ...bot(), converse: async () => assert.fail() },
  ]) {
    const { fusion, ...out } = await ask(ODD, b)
    assert.deepEqual(out, { intent: 'better', source: 'local_model' })
    if (fusion) assert.deepEqual([fusion.how, fusion.model], ['only_model', 'better'])
  }
  // Giai đoạn 38: trái ý thì mô hình đủ chắc mới được theo, còn “nặng hơn” luôn giữ của SmartBot.
  assert.equal((await ask(ODD, bot('same'))).fusion.how, 'model')
  assert.equal((await ask(ODD, bot('worsening'))).intent, 'worsening')
})
test('Nhãn đoán phải được người bệnh xác nhận trước khi ghi là đỡ', async () => {
  const decision = conversation.accept(await ask(ODD))
  assert.equal(decision.source, 'local_model')
  const answer = botAnswer(call, decision, ODD)
  assert.deepEqual([answer.intent, answer.check], ['better', true])
})
test('Lời đáp một hai chữ và câu chưa chắc thì không đoán', () => {
  for (const line of ['Còn đủ', 'Có', '', 'Mưa', 'xyz abc qwe']) assert.equal(localIntent(line), null, line) // prettier-ignore
})
test('Bộ phân loại chỉ nâng cảnh báo khi luật đã nghi, câu đã hồi phục thì vẫn hỏi lại', () => {
  for (const line of [
    'Tay tôi nó cử động được rồi',
    'Tui thở được rồi con',
    'Hết chảy máu mũi rồi',
    'Chân nó bước được rồi con ơi',
  ]) {
    // prettier-ignore
    assert.equal(soundsUrgent(line), false, line)
    assert.notEqual(screen(line), 'urgent', line)
  }
  assert.equal(screen('Tôi mệt quá thích cô nở nổi'), 'urgent')
  // Luật đã báo khẩn thì mô hình không gỡ được, dù nó đoán gì.
  assert.equal(screen('Bác đau ngực dữ dội'), 'urgent')
})
test('Câu huấn luyện không có câu nào của bộ 600 câu khóa và các bộ kiểm thử khác', () => {
  const { known, anchors, spoken } = trainingRows()
  const mine = new Set([...known, ...anchors, ...spoken].map((r) => clean(r.text)))
  const read = (f) => JSON.parse(readFileSync(new URL('../datasets/' + f, import.meta.url), 'utf8'))
  const tests = [...holdout600().map((r) => r.answer), ...['holdout-300', 'field-300', 'urgent-150', 'context-120', 'fresh-192'].flatMap((f) => read(f + '.json').map((r) => r.text))] // prettier-ignore
  // Lời đáp rất ngắn như “uống rồi” có thể trùng tự nhiên, chỉ xét câu từ bốn chữ.
  const same = tests.map(clean).filter((t) => t.split(' ').length > 3 && mine.has(t))
  assert.equal(same.length, 0, `${same.length} câu trùng`)
})
test('Mô hình nhỏ và nhanh, không làm chậm cuộc gọi', () => {
  assert(statSync(new URL('../ml/model/intent.json', import.meta.url)).size < 3e6)
  guess('làm nóng')
  const from = performance.now()
  for (let i = 0; i < 500; i++) guess(ODD + ' ' + i)
  assert((performance.now() - from) / 500 < 5)
})

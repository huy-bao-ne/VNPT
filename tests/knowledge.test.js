import test from 'node:test'
import assert from 'node:assert/strict'
import { lookup, generateAnswer } from '../src/knowledge.js'
import { createStore } from '../src/store.js'
import catalog from '../datasets/vn-diseases-vimedical.json' with { type: 'json' }
import facts from '../datasets/medical-evidence.json' with { type: 'json' }

test('Mã ICD và tài liệu có thể truy vết, không ép ghép nguồn còn thiếu', () => {
  assert.equal(catalog.length, 40)
  assert.equal(catalog.flatMap((x) => x.sampleSymptoms).length, 120)
  const keys = facts.flatMap((x) => x[0].split(' '))
  assert.equal(new Set(keys).size, keys.length)
  for (const d of catalog) {
    const r = lookup(d.icd10)
    if (d.icd10 === 'I67.8') {
      assert.equal(r.status, 'missing')
      continue
    }
    assert.equal(r.source.code, d.icd10)
    assert.match(r.source.url, /^https:\/\/www\.(who\.int|nhs\.uk|cdc\.gov)\//)
    const byName = lookup(d.diseaseVi)
    if (d.icd10 === 'I20.9') assert.equal(byName.status, 'urgent')
    else assert.equal(byName.source.code, d.icd10)
  }
})
test('Tên không dấu, viết tắt, cụm lồng nhau và hai bệnh khác nhau', () => {
  for (const [q, code] of [
    ['cao huyet ap', 'I10'],
    ['COPD', 'J44.9'],
    ['Bệnh gút', 'M10.9'],
    ['Tiền tiểu đường', 'R73.0'],
    ['bàn chân tiểu đường', 'E11.5'],
    ['tiểu đường', 'E11.9'],
  ])
    assert.equal(lookup(q).source.code, code)
  assert.equal(lookup('hen suyễn và tiểu đường').status, 'ambiguous')
  assert.equal(lookup('xyzxyz').status, 'missing')
})
test('Không chẩn đoán, không kê đơn, không đưa triệu chứng thành tên bệnh', () => {
  for (const q of [
    'Tôi khát nhiều và đi tiểu thường xuyên',
    'Tiểu đường uống thuốc gì?',
    'Tôi có phải bị suy tim?',
    'Tăng huyết áp và đau ngực khó thở',
    'Bác cần đổi liều thuốc huyết áp',
  ])
    assert.equal(lookup(q).source, undefined)
  assert.equal(lookup('đau ngực và khó thở').status, 'urgent')
  assert.equal(lookup('Tôi khát nhiều và đi tiểu thường xuyên').status, 'clarify')
})
test('GenAI chỉ chọn đoạn nguồn, không nhận câu gốc và không thể chèn lời mới', async () => {
  const q = 'Tiểu đường có triệu chứng gì? mã riêng ABCXYZ'
  const local = lookup(q)
  let sent = ''
  const live = await generateAnswer(q, async (payload) => {
    sent = JSON.stringify(payload)
    return { order: [1, 0] }
  })
  assert.ok(!sent.includes('ABCXYZ'))
  assert.equal(live.mode, 'vnpt_extract')
  assert.ok(live.answer.startsWith(local.answer))
  for (const fn of [
    () => ({ order: [1, 100] }),
    () => ({ text: 'tự tăng liều' }),
    () => {
      throw Error('timeout')
    },
  ])
    assert.equal((await generateAnswer(q, fn)).answer, local.answer)
  assert.equal((await generateAnswer('đau ngực', () => assert.fail())).status, 'urgent')
})
test('Cuộc gọi giữ chủ đề, ưu tiên khẩn, không lẫn chủ đề giữa các phiên', (t) => {
  const s = createStore(':memory:', false)
  t.after(() => s.db.close())
  const send = (c, q) => s.respond(c.id, q, c.turns.length)
  const ready = () => send(s.start(1, null, null, true), '1954')
  const a = send(ready(), 'Tiểu đường là gì?')
  assert.equal(a.turns.at(-1).source.code, 'E11.9')
  const b = send(a, 'Bệnh này có triệu chứng gì?')
  assert.match(b.turns.at(-1).text, /Khát nhiều/)
  assert.equal(send(b, 'Tôi đau ngực khó thở').priority, 0)
  assert.equal(send(ready(), 'Bệnh này có triệu chứng gì?').turns.at(-1).source, undefined)
})
test('Không đồng nhất các típ bệnh và giữ đúng mục trong danh mục', () => {
  assert.equal(lookup('Tiểu đường tuýp 1').status, 'missing')
  assert.equal(lookup('Tiểu đường tuýp 2').source.id, 'VN-ICD-016')
  assert.equal(lookup('Tiền tiểu đường và tiểu đường').status, 'ambiguous')
  assert.equal(lookup('Tôi có bị tiểu đường không').status, 'restricted')
})

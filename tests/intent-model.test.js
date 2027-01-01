import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { predict, train } from '../ml/baseline.js'
import { INTENTS, TOO_CLOSE, buildDataset, tests } from '../ml/build-dataset.js'
import { decide } from '../ml/decide.js'
import { evalSets } from '../ml/eval-sets.js'
import { readPredictions } from '../ml/evaluate.js'
import { buildIntentTest } from '../ml/intent-test.js'
import { measure } from '../ml/metrics.js'
import { ruleIntent } from '../src/quality/rules.js'
import { clean, similarTo } from '../ml/text.js'

const file = (name) => readFileSync(new URL('../ml/' + name, import.meta.url), 'utf8')
const load = (name) => JSON.parse(file('corpus/' + name))
const MEDICINE = 'Dạ, sáng nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ?'
const SYMPTOM = 'Hôm nay bác còn thấy chóng mặt không ạ?'

test('Bộ kiểm tra mới đã khóa: đổi câu nào cũng phải cố ý', () => {
  const rows = buildIntentTest()
  assert.deepEqual(load('intent-test.json'), rows)
  assert.equal(rows.length, 330)
  const groups = Map.groupBy(rows, (r) => r.region + r.intent)
  assert.equal(groups.size, 33)
  assert([...groups.values()].every((l) => l.length === 10))
  assert.equal(new Set(rows.map((r) => clean(r.answer))).size, 330)
  // Mã này chỉ được đổi khi chuyển câu đã lộ sang dữ liệu huấn luyện và viết câu thay.
  const mark = createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 16)
  assert.equal(mark, '4d4410ebf287599b')
})

test('Dữ liệu huấn luyện tạo lại được, đủ câu và không dính bộ kiểm tra', () => {
  const rows = load('intent-train.json')
  assert.deepEqual(buildDataset().data, rows)
  assert(rows.length >= 3000 && rows.length <= 5000, String(rows.length))
  assert(rows.every((r) => INTENTS.includes(r.intent) && r.answer))
  const held = Object.values(tests()).flatMap((l) => l.map((r) => r.answer || r.text))
  const exact = new Set(held.map(clean))
  const near = similarTo(held)
  assert.deepEqual(
    rows.filter((r) => exact.has(clean(r.answer))),
    [],
  )
  assert.deepEqual(
    rows.filter((r) => clean(r.answer).length > 8 && near(r.answer).score >= TOO_CLOSE),
    [],
  )
  for (const split of ['train', 'dev'])
    assert.equal(
      new Set(rows.filter((r) => r.split === split).map((r) => r.intent)).size,
      11,
      split,
    )
})

test('Câu dò không gần giống câu huấn luyện, và bộ chấm khớp dữ liệu mới nhất', () => {
  const rows = load('intent-train.json').filter((r) => r.source !== 'by-question')
  const near = similarTo(rows.filter((r) => r.split === 'train').map((r) => r.answer))
  const close = rows.filter(
    (r) => r.split === 'dev' && clean(r.answer).length > 8 && near(r.answer).score >= TOO_CLOSE,
  )
  assert.deepEqual(close, [])
  assert.deepEqual(load('eval-sets.json'), evalSets())
})

test('Cùng chữ “không” nhưng đổi nghĩa theo câu hỏi, ở cả bộ luật và mô hình cơ sở', () => {
  const rows = load('intent-train.json').filter((r) => r.split === 'train')
  const model = train(rows, INTENTS, { epochs: 8 })
  const guess = (question, answer) => {
    const p = predict({ question, answer }, model)
    assert(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-9)
    return INTENTS[p.indexOf(Math.max(...p))]
  }
  for (const read of [guess, (question, answer) => ruleIntent({ question, answer }).intent]) {
    assert.equal(read(MEDICINE, 'Không'), 'not_done')
    assert.equal(read(SYMPTOM, 'Không'), 'deny')
  }
})

test('Mô hình không bao giờ hạ mức cảnh báo của bộ luật', () => {
  for (const intent of INTENTS)
    for (const p of [0.2, 0.6, 1]) {
      const model = { intent, p, urgent: intent === 'urgent' ? p : 0 }
      assert.equal(decide({ intent: 'urgent', risk: 'urgent' }, model).action, 'alert')
      assert.equal(decide({ intent: 'other', risk: 'ask' }, model).action, 'ask')
    }
  // Chỉ mô hình nghi khẩn: hỏi xác nhận, không tự báo động và không bỏ qua.
  assert.deepEqual(decide({ intent: 'other', risk: 'none' }, { intent: 'urgent', p: 0.9, urgent: 0.9 }), { action: 'ask', intent: 'urgent' }) // prettier-ignore
  // Trái nghĩa nhau thì hỏi lại.
  assert.equal(decide({ intent: 'confirm', risk: 'none' }, { intent: 'not_done', p: 0.9, urgent: 0 }).action, 'ask') // prettier-ignore
  assert.equal(decide({ intent: 'other', risk: 'none' }, { intent: 'better', p: 0.3, urgent: 0 }).action, 'ask') // prettier-ignore
})

test('Chỉ số tính đúng trên ví dụ nhỏ', () => {
  const rows = [
    { intent: 'confirm', got: 'confirm', region: 'north' },
    { intent: 'confirm', got: 'not_done', region: 'north' },
    { intent: 'not_done', got: 'not_done', region: 'south' },
    { intent: 'urgent', got: 'other', region: 'south' },
  ]
  const m = measure(rows, INTENTS)
  assert.equal(m.accuracy, 0.5)
  assert.equal(m.flips, 1)
  assert.deepEqual(m.missedUrgent, { count: 1, of: 1 })
  assert.deepEqual(m.falseUrgent, { count: 0, of: 3 })
  assert.equal(m.byLabel.not_done.precision, 0.5)
  assert.equal(m.byLabel.not_done.recall, 1)
  // F1: confirm 2/3, not_done 2/3, urgent 0.
  assert(Math.abs(m.macroF1 - 4 / 9) < 1e-12)
  assert.deepEqual(m.region, { north: 0.5, south: 0.5 })
})

test('Tệp dự đoán từ Kaggle: đọc đúng thứ tự nhãn, sai định dạng thì từ chối', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'careloop-ml-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const save = (data) => {
    const path = join(dir, 'x.json')
    writeFileSync(path, JSON.stringify(data))
    return path
  }
  const labels = INTENTS.toReversed()
  const p = labels.map((k) => (k === 'confirm' ? 1 : 0))
  const good = { model: 'Thử', labels, latency: {}, rows: [{ set: 'dev', id: '1', p }] }
  assert.equal(readPredictions(save(good)).probs.get('dev/1')[INTENTS.indexOf('confirm')], 1)
  assert.throws(() => readPredictions(save({ ...good, labels: labels.slice(1) })), /bộ nhãn/)
  assert.throws(() => readPredictions(save({ ...good, rows: [{ set: 'dev', id: '1', p: p.map(() => 1) }] })), /xác suất/) // prettier-ignore
  // Nhãn trong script Python phải trùng với nhãn ở đây.
  const python = file('train_transformer.py')
    .match(/LABELS = "([^"]+)"/)[1]
    .split(' ')
  assert.deepEqual(python, INTENTS)
})

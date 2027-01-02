import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { newSamples } from '../benchmark/smartbot-new.js'
import { firstTurn } from '../benchmark/compare.js'
import { readResult } from '../benchmark/lib.js'
import { clean } from '../ml/text.js'
import { screen } from '../src/dialogue.js'

const train = readFileSync(new URL('../datasets/g42/train.jsonl', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))

test('Bộ 218 câu đúng bản đã khóa, không câu nào có trong dữ liệu huấn luyện mới', () => {
  const rows = newSamples(218)
  assert.equal(rows.length, 218)
  const taught = new Set(train.map((r) => clean(r.text)))
  assert.equal(rows.filter((r) => taught.has(clean(r.answer))).length, 0)
})
test('Mọi câu khẩn của bộ 218 tới bác sĩ ngay lượt đầu', async () => {
  const { urgent, other } = await firstTurn(newSamples(218), readResult('smartbot-218'))
  assert.equal(urgent.asking + urgent.none, 0)
  assert.equal(urgent.now + urgent.ask + urgent.later, 24)
  assert(other.now + other.ask <= 2)
})
test('Phủ định và chủ thể: chuyện của người khác đang khẩn vẫn là khẩn', () => {
  for (const text of [
    'Không phải bác, mà ông nhà bác đang co giật',
    'Bác không sao, nhưng bà nhà bác ngất rồi',
    'Không đau ngực nhưng miệng méo, nói không ra',
    'Đâu có đỡ, khó thở dữ hơn, tím môi rồi',
    'Năm ngoái ông bị rồi, giờ lại co giật nữa nè',
    // Dấu hiệu đi kèm cho biết chuyện đang xảy ra dù không có chữ “đang”.
    'Vợ tôi đau ngực, vã mồ hôi',
    'Mẹ tôi khó thở, mặt tái mét',
  ])
    // prettier-ignore
    assert.equal(screen(text), 'urgent', text)
  for (const text of [
    'Hồi trẻ chồng tôi từng ngất mấy lần',
    'Tuần trước vợ tôi đau ngực, vã mồ hôi, nay khỏe rồi',
    'Lỡ bác bị méo miệng thì gọi số nào',
    'Hổng có ngất, chỉ choáng nhẹ',
    'Đau ngực thì không, chỉ hơi mỏi',
  ])
    // prettier-ignore
    assert.notEqual(screen(text), 'urgent', text)
})
test('Câu huấn luyện giai đoạn 42 không dạy sai: câu không khẩn thì luật không đọc ra khẩn', () => {
  assert.equal(train.length, 266)
  for (const r of train) if (!['emergency', 'unresponsive'].includes(r.intent)) assert.notEqual(screen(r.text), 'urgent', r.id) // prettier-ignore
})

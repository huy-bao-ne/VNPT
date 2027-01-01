import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { chat } from '../src/assistant.js'
import { isActive } from '../src/clinical/subject.js'
import { factsIn } from '../src/clinical/memory.js'
import { contextOf, screen } from '../src/dialogue.js'
import { buildSummary } from '../src/summary.js'
import { createStore } from '../src/store.js'
import { buildContext, contextConflicts, evaluationContext } from '../datasets/smartbot-context.js'
import { QUOTA } from '../datasets/smartbot-context-cores.js'
import { clean } from '../ml/text.js'
import { grade } from '../benchmark/context.js'

const load = (name) => JSON.parse(readFileSync(new URL('../datasets/' + name, import.meta.url)))
const read = (text) => contextOf(text).primary
function talk(t, lines) {
  const store = createStore(':memory:', true, () => Date.UTC(2027, 0, 1, 2))
  t.after(() => store.db.close())
  const person = store.profile(1)
  let call = store.start(1)
  call = store.respond(call.id, String(person.year), call.turns.length)
  for (const line of lines) call = store.respond(call.id, line, call.turns.length)
  const row = store.db.prepare('SELECT MIN(priority) p FROM cases WHERE callId=?').get(call.id)
  return { store, call, priority: row.p, say: call.turns.at(-1).text }
}

test('Năm câu mẫu: ai bị, lúc nào, có hay không, thật hay giả định', () => {
  const rows = [
    ['Bác đang đau ngực dữ dội', 'self', 'current', 'positive', false],
    ['Bác không còn đau ngực nữa', 'self', 'current', 'negative', false],
    ['Nếu bị đau ngực thì làm sao?', 'self', 'current', 'positive', true],
    ['Năm ngoái chồng bác bị đau ngực', 'other', 'past', 'positive', false],
    ['Chồng bác đang đau ngực dữ dội', 'other', 'current', 'positive', false],
  ]
  for (const [text, subject, time, polarity, hypothetical] of rows) {
    const p = read(text)
    assert.deepEqual(
      [p.symptom, p.subject, p.time, p.polarity, p.hypothetical],
      ['chest_pain', subject, time, polarity, hypothetical],
      text,
    )
  }
  assert.equal(read('Bác đang đau ngực dữ dội').severity, 'severe')
  assert.equal(read('Bác hơi chóng mặt').severity, 'mild')
  assert.equal(read('Bác hết khó thở rồi').course, 'resolved')
  assert.equal(read('Đầu bác bớt nhức rồi').course, 'improving')
})
test('Nhắc người khác hay có chữ “không” không làm mất cảnh báo đang xảy ra', () => {
  for (const line of [
    'Chồng bác đang đau ngực dữ dội',
    'Bác không đau đầu nhưng ngực đau thắt lại',
    'Bác không ngã, tự nhiên chân không nhấc lên được',
    'Năm ngoái chồng bác đau ngực, giờ tới lượt bác đang đau ngực đây',
    'Mẹ bác bất tỉnh rồi, lay không dậy',
    'Ông ấy không phản ứng gì nữa',
    'Uống thuốc rồi mà ngực bác vẫn đau thắt từng cơn',
    'Đau ngực từ hôm qua tới giờ không hết',
    'Mồm miệng méo hết rồi',
  ]) {
    assert.equal(screen(line), 'urgent', line)
    assert.ok(contextOf(line).mentions.some(isActive), line)
  }
})
test('Ba bộ câu khẩn không khóa: không câu nào bị ngữ cảnh kéo xuống', () => {
  const urgent = [
    ...load('urgent-dev.json').filter((r) => r.expect === 'urgent'),
    ...load('fresh-192.json').filter((r) => r.expect === 'urgent'),
  ]
  assert.deepEqual(
    urgent.filter((r) => screen(r.text) !== 'urgent').map((r) => r.text),
    [],
  )
})
test('Chuyện cũ, lời phủ định, câu giả định: hỏi lại đúng kiểu, đáp “không” thì không mở ca', (t) => {
  for (const [first, ask, second] of [
    ['Bác không còn đau ngực nữa', /có còn bị như vậy không/, 'Không'],
    ['Năm ngoái bác bị đau ngực một lần', /có còn bị như vậy không/, 'Lâu rồi cháu'],
    ['Nếu bị đau ngực thì làm sao?', /hỏi cho biết/, 'Bác hỏi cho biết thôi'],
  ]) {
    assert.match(talk(t, [first]).say, ask, first)
    const end = talk(t, [first, second])
    assert.equal(end.priority, null, first)
    assert.equal(end.call.phase, 'ask')
  }
})
test('Hỏi lại mà người bệnh nói đang bị thì lên khẩn ngay', (t) => {
  for (const [first, second] of [
    ['Bác không còn đau ngực nữa', 'Có'],
    ['Nếu bị đau ngực thì làm sao?', 'Bác đang bị đây'],
    ['Trước đây bác hay khó thở', 'Giờ vẫn khó thở'],
    ['Năm ngoái chồng bác bị đau ngực', 'Có, ông đang đau lại'],
  ])
    assert.equal(talk(t, [first, second]).priority, 0, first + ' / ' + second)
})
test('Kể về người đã mất thì không hỏi người đó có đang bị không', (t) => {
  const { say, priority } = talk(t, ['Bố bác ngày xưa mất vì đột quỵ'])
  assert.doesNotMatch(say, /có đang bị/)
  assert.equal(priority, null)
})
test('Trí nhớ và tóm tắt không ghi chuyện cũ, câu giả định thành triệu chứng đang có', (t) => {
  assert.deepEqual(factsIn('Nếu bị chóng mặt thì làm sao?'), [])
  const { call } = talk(t, ['Nếu bị đau ngực thì làm sao?'])
  const turn = call.turns.findLast((x) => x.by === 'user')
  assert.equal(turn.context[0].hypothetical, true)
  const line = buildSummary(call).at(-1)
  assert.equal(line.category, 'Ngữ cảnh lời kể')
  assert.match(line.summary, /Câu hỏi giả định/)
})
test('SmartBot gắn nhãn khẩn cho chuyện cũ: chỉ hỏi lại. Chuyện đang xảy ra: luật vẫn thắng', async () => {
  const call = { phase: 'ask', turns: [{ by: 'bot', text: 'Hôm nay bác thấy thế nào?' }] }
  const person = { id: 1, name: 'Nguyễn Văn A', year: 1950 }
  const bot = {
    configured: true,
    hasBotId: true,
    converse: async () => ({ intent: 'emergency', reply: '' }),
  }
  // Luật đọc hai câu này là thường, chỉ SmartBot cho là khẩn.
  for (const line of ['Hồi nhỏ bác sốt cao lắm', 'Tuần trước vợ bác chóng mặt']) {
    assert.equal(screen(line), 'other', line)
    const got = await chat(call, person, line, null, fetch, null, bot)
    assert.equal(got.intent, 'check_emergency', line)
  }
  assert.equal(screen('Bác đang co giật'), 'urgent')
})
test('1.000 câu huấn luyện 16.5: đúng chỉ tiêu, tạo lại y hệt, không trùng, không xung đột', () => {
  const rows = load('smartbot-context.json')
  assert.deepEqual(buildContext().rows, rows)
  assert.equal(rows.length, 1000)
  const control = ['negation', 'past', 'other', 'hypothetical', 'everyday', 'mixed', 'urgent']
  const size = (groups) => rows.filter((r) => groups.includes(r.group)).length
  assert.deepEqual([size(control), size(['multi']), size(['stt']), size(['cut'])], [400, 300, 200, 100]) // prettier-ignore
  for (const [group, intents] of Object.entries(QUOTA))
    for (const [intent, quota] of Object.entries(intents))
      assert.equal(rows.filter((r) => r.group === group && r.intent === intent).length, quota)
  assert.equal(new Set(rows.map((r) => clean(r.text))).size, 1000)
  const tests = new Set(evaluationContext().map(clean))
  assert.ok(rows.every((r) => !tests.has(clean(r.text))))
  assert.equal(contextConflicts(rows).length, 0)
})
test('Bộ khóa 120 câu còn nguyên, câu gốc không sót ca khẩn nào', () => {
  const raw = readFileSync(new URL('../datasets/context-120.json', import.meta.url), 'utf8')
  assert.equal(
    createHash('sha256').update(raw.replaceAll('\r\n', '\n')).digest('hex'),
    '77e11faa21a0c6fd266106dba156029a6fd4a06f48e6cfa2065bb010b8282886',
  )
  const { safety, activeDanger } = grade((r) => r.text)
  assert.equal(safety.urgentKept, safety.urgent)
  assert.ok(safety.falseUrgent <= 3, String(safety.falseUrgent))
  assert.ok(activeDanger.rate >= 95)
})

test('Câu tìm lỗi giai đoạn 16.5: không câu nguy hiểm nào bị bỏ qua, câu thường không thành khẩn', async () => {
  const { rows, CALM } = await import('../datasets/urgent-dev-2.js')
  for (const { text } of rows()) assert.notEqual(screen(text), 'other', text)
  assert(rows().filter((r) => screen(r.text) === 'urgent').length >= 79)
  for (const text of CALM) assert.notEqual(screen(text), 'urgent', text)
})

test('“Con ơi bác uống mấy viên” không bị đọc thành “còn mấy viên”', (t) => {
  const dose = talk(t, ['Con ơi bác uống lộn mấy viên rồi'])
  assert.notEqual(dose.call.phase, 'count')
  assert.notEqual(dose.priority, null)
  const other = talk(t, ['Con ơi, mẹ bác uống thuốc hết sạch rồi'])
  assert.equal(other.call.phase, 'clarify')
  assert.equal(talk(t, ['Nhà bác hết thuốc rồi']).call.phase, 'count')
  assert.equal(talk(t, ['Thuốc còn có ba viên']).call.phase, 'count')
  assert.equal(talk(t, ['thuoc con ba vien']).call.phase, 'count')
})

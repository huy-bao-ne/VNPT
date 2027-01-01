// Chuẩn hóa lời Speech to Text và kiểm soát nhãn SmartBot (giai đoạn 16.3).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chat } from '../src/assistant.js'
import { conversation } from '../src/agents/conversation.js'
import { botAnswer, readAnswer } from '../src/clinical/answers.js'
import { fitLabel } from '../src/clinical/bot-labels.js'
import { normalizeSpeech } from '../src/clinical/speech-normalizer.js'
import { screen } from '../src/dialogue.js'
import { buildFresh } from '../datasets/fresh-192.js'
import { createStore } from '../src/store.js'

const load = (f) => JSON.parse(readFileSync(new URL('../datasets/' + f, import.meta.url), 'utf8'))
const clean = (text) => normalizeSpeech(text).text
const bot = (intent, seen = []) => ({
  configured: true,
  hasBotId: true,
  converse: async ({ text }) => (seen.push(text), { intent }),
})
const MEDICINE = 'Dạ, sáng nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ?'
const ask = (text) => ({ phase: 'ask', turns: [{ by: 'bot', text, protocol: {} }] })
// Trả ý định sau khi đi qua luật, SmartBot và lớp kiểm nhãn, giống cuộc gọi thật.
async function result(question, text, label) {
  const call = ask(question)
  const risk = screen(text)
  if (risk !== 'other') return risk
  const known = readAnswer(text)
  if (known) return known.intent
  const decision = await chat(call, { name: '', med: '' }, text, null, fetch, null, bot(label))
  const answer = botAnswer(call, decision, text)
  return answer ? (answer.check ? 'hỏi ' : '') + answer.intent : decision.intent
}

test('Năm ví dụ trong yêu cầu được sửa đúng, lời gốc còn nguyên', () => {
  for (const [heard, want] of Object.entries({
    'Sùi lơ': 'Xụi lơ',
    'Đứng hỏng được': 'Đứng không được',
    'Hổng có': 'Không có',
    'Nỏ thấy chi': 'Không thấy gì',
    'Thở hỏng nổi': 'Thở không nổi',
  })) {
    const out = normalizeSpeech(heard)
    assert.deepEqual([out.original, out.text], [heard, want])
    assert(out.changes.length)
  }
})

test('Chuẩn hóa theo ngữ cảnh: chữ có nghĩa ở chỗ đó thì giữ nguyên', () => {
  for (const text of [
    'Máy đo hỏng rồi cháu',
    'Cái quạt hỏng, bác nhờ sửa',
    'Bác trồng hoa hồng có nở',
    'Chân bác bị sùi da',
    'Bác đau hông',
    'Chi tiết thì bác ghi ra giấy',
    'Vết thương chưa lành',
    'Bác uống hai viên rồi',
  ])
    assert.equal(clean(text), text)
  // Tên người giữ chữ hoa để bước che thông tin cá nhân vẫn nhận ra.
  assert.match(clean('Hổng thấy cô Lan gọi chi hết'), /^Không thấy cô Lan /)
})

test('Ba miền: chữ nghe nhầm và tiếng địa phương cùng về một nghĩa', () => {
  for (const [text, want] of [
    ['Mồm bác nệch sang một bên', 'lệch'],
    ['Bác bị niệt nửa người', 'liệt'],
    ['Chừ tui nỏ biết chi', 'không biết gì'],
    ['Tui hỏng nhớ nữa con', 'không nhớ'],
    ['Nói hổng ra hơi', 'Nói không ra hơi'],
  ])
    assert(clean(text).includes(want), clean(text))
})

test('Không thêm hoặc bớt nghĩa phủ định ngoài các chữ đồng nghĩa với “không”', () => {
  const NO = /(?<!\p{L})(?:không|chưa|chẳng|chả|đừng|hổng|nỏ|hông)(?!\p{L})/giu
  const count = (s) => (s.match(NO) || []).length
  const rows = [...load('improve-500.json'), ...load('voice-300.json')]
  for (const { text } of rows) {
    const out = normalizeSpeech(text)
    if (/hỏng|hồng|hỗng|hóng/i.test(text) || /(?<!\p{L})hông(?!\p{L})/iu.test(text)) continue
    assert.equal(count(out.text), count(text), text)
  }
  // Chuẩn hóa không đảo lời đáp: có vẫn là có, không vẫn là không.
  for (const { text } of rows) {
    const [a, b] = [readAnswer(text)?.intent, readAnswer(clean(text))?.intent]
    const sides = new Set([a, b].map((x) => ({ confirm: 1, deny: -1, not_done: -1 })[x] || 0))
    assert(!(sides.has(1) && sides.has(-1)), text)
  }
})

test('Dấu hiệu khẩn được xét trên cả câu gốc và câu đã chuẩn hóa', () => {
  // Chỉ câu chuẩn hóa mới lộ ra dấu hiệu.
  assert.equal(screen('2 chân tôi sùi lơ đứng hỏng được'), 'urgent')
  assert.equal(screen('Tui thở hỏng nổi'), 'urgent')
  // Chuẩn hóa không gỡ cảnh báo: câu nào khẩn trước khi sửa thì sau khi sửa vẫn khẩn.
  for (const r of [...load('improve-500.json'), ...load('voice-300.json')])
    if (screen(clean(r.text)) === 'urgent') assert.equal(screen(r.text), 'urgent', r.text)
  // Câu phủ định không thành khẩn.
  for (const text of ['Mắt bác không thấy mờ nữa', 'Tui nỏ khó thở chi', 'Bác hổng đau ngực'])
    assert.notEqual(screen(text), 'urgent', text)
})

test('Mất thị lực đột ngột và uống cả vỉ thuốc là khẩn, uống hết vỉ theo đơn thì không', () => {
  assert.equal(screen('Mắt bác bỗng dưng không thấy gì hết'), 'urgent')
  assert.equal(screen('Bác lỡ uống một lúc hết cả vỉ thuốc'), 'urgent')
  for (const text of ['Bác uống hết cả vỉ rồi, xin thêm', 'Mắt bác không thấy đau'])
    assert.notEqual(screen(text), 'urgent', text)
})

// Sáu câu được nêu đích danh. Từ giờ chúng là câu hồi quy, không còn là câu kiểm tra độc lập.
test('Hồi quy TD-278, TD-016, TD-150, TD-216, YD-207, YD-209', async () => {
  const feeling = 'Hôm nay bác còn thấy nhức đầu không ạ?'
  const cases = [
    ['TD-278', feeling, '2 chân tôi sùi lơ đứng hỏng được', 'fallback', 'urgent'],
    ['TD-278', feeling, 'Hai chân tui xụi lơ, đứng hổng được', null, 'urgent'],
    ['TD-016', MEDICINE, 'Bác còn dở tay nấu nồi cháo', 'emergency', 'hỏi urgent'],
    ['TD-016', MEDICINE, 'Chưa, bác còn dở tay nấu nồi cháo', null, 'not_done'],
    ['TD-150', MEDICINE, 'Quên bánh mất rồi không nở', 'not_done', 'unsure'],
    ['TD-150', MEDICINE, 'Quên béng mất rồi con nờ', null, 'unsure'],
    ['TD-216', MEDICINE, 'Ăn miếng cơm cái đã', 'pause', 'unclear'],
    ['TD-216', MEDICINE, 'Chưa, để ăn miếng cơm cái đã', null, 'not_done'],
    ['YD-207', feeling, 'Mắt tui bỗng dưng nỏ thấy chi hết', 'deny', 'urgent'],
    ['YD-209', MEDICINE, 'Mệ lỡ uống một lúc hết cả vỉ thuốc rồi con', 'medicine', 'urgent'],
  ]
  for (const [id, question, text, label, want] of cases)
    assert.equal(await result(question, text, label), want, id + ': ' + text)
})

test('Năm cặp dễ nhầm: nhãn SmartBot không khớp lời nói thì hỏi lại', () => {
  const fit = (intent, text, medicine = false) => fitLabel(intent, text, medicine)
  // Chưa uống khác không nhớ đã uống chưa.
  assert.equal(fit('not_done', 'Bác quên uống thuốc', true), 'not_done')
  assert.equal(fit('not_done', 'Bác mải việc quên mất, chưa uống', true), 'not_done')
  assert.equal(fit('not_done', 'Chẳng nhớ là uống hay chưa nữa', true), 'unclear')
  assert.equal(fit('unsure', 'Chưa đụng tới viên nào', true), 'unclear')
  // Xin chờ máy khác uống thuốc sau.
  assert.equal(fit('pause', 'Khoan, bác ra mở cửa đã', true), 'pause')
  assert.equal(fit('pause', 'Để ăn xong bát cơm đã', true), 'unclear')
  // Đã đỡ khác đã khỏi.
  assert.equal(fit('better', 'Cũng bớt được phần nào'), 'better')
  assert.equal(fit('better', 'Khỏi hẳn rồi'), 'deny')
  assert.equal(fit('better', 'Đỡ chứ chưa hết hẳn'), 'better')
  assert.equal(fit('deny', 'Có giảm đi phần nào'), 'better')
  // Phủ nhận triệu chứng khác đang kể triệu chứng.
  assert.equal(fit('deny', 'Bác không thấy choáng nữa'), 'deny')
  assert.equal(fit('deny', 'Cái tay nó cứ nặng nặng, không yên'), 'unclear')
  // Nghe không rõ khác mất phản hồi bất thường.
  assert.equal(fit('unresponsive', 'Bác nghe không rõ, nói to lên'), 'repeat')
  assert.equal(fit('unresponsive', 'Gọi hoài mà ông ấy không dậy'), 'unresponsive')
})

test('Nhãn bình thường không được dùng khi lời nói có dấu hiệu nguy hiểm hoặc lạc đề', () => {
  for (const label of ['stable', 'missed_call', 'medicine', 'appointment', 'human'])
    assert.equal(fitLabel(label, 'Tự nhiên người bác tím hết cả lại'), 'unknown', label)
  assert.equal(fitLabel('missed_call', 'Hôm nay trời mưa to'), 'unknown')
  assert.equal(fitLabel('appointment', 'Bác muốn hỏi ngày tái khám'), 'appointment')
  // Nhãn khẩn được tin trừ khi lời nói là chuyện thường ngày. Chữ không dấu thì luôn tin.
  assert.equal(fitLabel('emergency', 'Nguy tới nơi rồi con'), 'emergency')
  assert.equal(fitLabel('emergency', 'Bác đang quét sân'), 'check_emergency')
  assert.equal(fitLabel('emergency', 'Đang quét sân thì bác ngã'), 'emergency')
  assert.equal(fitLabel('emergency', 'dang quet san'), 'emergency')
})

function open(t) {
  const store = createStore(':memory:', true, () => Date.UTC(2027, 0, 1, 2))
  t.after(() => store.db.close())
  const c = store.start(1)
  const say = async (call, text, label) => {
    const d = readAnswer(text)
      ? null
      : await chat(call, store.profile(1), text, null, fetch, null, bot(label))
    return store.respond(call.id, text, call.turns.length, null, conversation.accept(d))
  }
  return { store, say, call: store.respond(c.id, String(store.profile(1).year), c.turns.length) }
}
test('Nhãn khẩn chưa có căn cứ: hỏi thẳng, “có” thì mở ca khẩn, “không” thì hỏi tiếp', async (t) => {
  const s = open(t)
  const asked = await s.say(s.call, 'Bác còn dở tay nấu nồi cháo', 'emergency')
  assert.equal(asked.phase, 'ask')
  assert.match(asked.turns.at(-1).text, /cần giúp khẩn cấp ngay lúc này, đúng không ạ/)
  const yes = await s.say(asked, 'Có con ơi')
  assert.deepEqual([yes.phase, yes.priority], ['case', 0])
  const b = open(t)
  const no = await b.say(await b.say(b.call, 'Bác còn dở tay nấu nồi cháo', 'emergency'), 'Không')
  assert.deepEqual([no.phase, no.caseId], ['ask', null])
  // Trả lời bằng một dấu hiệu khẩn thì luật vẫn báo ngay.
  const c = open(t)
  const sign = await c.say(await c.say(c.call, 'Bác còn dở tay nấu nồi cháo', 'emergency'), 'Bác đau ngực quá') // prettier-ignore
  assert.equal(sign.priority, 0)
})

test('Cuộc gọi lưu cả lời gốc và câu chuẩn hóa; SmartBot nhận câu chuẩn hóa', async (t) => {
  const s = open(t)
  const heard = 'Cây mai trước ngõ bữa ni trổ sớm rứa'
  const turn = (await s.say(s.call, heard, 'fallback')).turns.at(-2)
  assert.deepEqual([turn.text, turn.clean], [heard, clean(heard)])
  assert.notEqual(turn.clean, heard)
  const seen = []
  await chat(ask(MEDICINE), { name: '', med: '' }, heard, null, fetch, null, bot('fallback', seen))
  assert.deepEqual(seen, [clean(heard)])
  // Câu không phải sửa thì không lưu thêm gì.
  const b = open(t)
  const plain = await b.say(b.call, 'Cây mai trước ngõ trổ sớm', 'fallback')
  assert.equal(plain.turns.at(-2).clean, undefined)
})

test('Bộ câu mới khớp bản đã khóa và không trùng câu nào đang dùng để sửa luật hay huấn luyện', () => {
  const rows = load('fresh-192.json')
  assert.deepEqual(rows, buildFresh())
  assert.equal(rows.length, 192)
  const key = (s) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim() // prettier-ignore
  const known = new Set()
  const walk = (x) => {
    if (typeof x === 'string') known.add(key(x))
    else if (x && typeof x === 'object') Object.values(x).forEach(walk)
  }
  for (const f of ['improve-500.json', 'voice-300.json', 'voice-test-300.json', 'field-300.json', 'smartbot-console.json', 'short-answers.json', 'sentences-450.json', '../ml/corpus/intent-train.json', '../ml/corpus/intent-test.json']) walk(load(f)) // prettier-ignore
  assert.equal(rows.filter((r) => known.has(key(r.text))).length, 0)
  assert.equal(Object.keys(load('fresh-192-heard.json').heard).length, 192)
})

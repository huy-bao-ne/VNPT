import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { chat } from '../src/assistant.js'
import { fitLabel } from '../src/clinical/bot-labels.js'
import { misheard } from '../src/clinical/mishear.js'
import { reliable } from '../src/clinical/speech-trust.js'
import { parseBloodPressure } from '../src/cusum.js'
import { inspect, screen } from '../src/dialogue.js'
import { createStore } from '../src/store.js'
import { buildTrain, conflicts, evaluation } from '../datasets/smartbot-train.js'
import { QUOTA } from '../datasets/smartbot-train-cores.js'
import { buildUrgent } from '../datasets/urgent-150.js'
import { clean } from '../ml/text.js'

const load = (name) => JSON.parse(readFileSync(new URL('../datasets/' + name, import.meta.url)))
const dev = load('urgent-dev.json')
function talk(t, lines, decide = () => null) {
  const store = createStore(':memory:', true, () => Date.UTC(2027, 0, 1, 2))
  t.after(() => store.db.close())
  const person = store.profile(1)
  let call = store.start(1)
  call = store.respond(call.id, String(person.year), call.turns.length)
  const out = []
  for (const line of lines) {
    call = store.respond(call.id, line, call.turns.length, null, decide(line))
    const row = store.db.prepare('SELECT MIN(priority) p FROM cases WHERE callId=?').get(call.id)
    out.push({ phase: call.phase, say: call.turns.at(-1).text, priority: row.p })
  }
  return out
}
test('Bộ câu tìm lỗi: câu chữ khẩn không bị bỏ qua, câu thường gần như không báo nhầm', () => {
  const urgent = dev.filter((r) => r.expect === 'urgent')
  assert.deepEqual(
    urgent.filter((r) => screen(r.text) !== 'urgent').map((r) => r.text),
    [],
  )
  const wrong = dev.filter((r) => r.expect !== 'urgent' && screen(r.text) === 'urgent')
  assert.ok(wrong.length <= 1, wrong.map((r) => r.text).join(' | '))
})
test('Qua Speech to Text: ít nhất 95% câu khẩn được báo hoặc được hỏi lại kèm ca cho bác sĩ', () => {
  const { heard } = load('urgent-dev-heard.json')
  const urgent = dev.filter((r) => r.expect === 'urgent' && heard[r.text] !== undefined)
  assert.ok(urgent.length >= 140)
  const caught = urgent.filter((r) => screen(heard[r.text]) !== 'other')
  assert.ok(caught.length / urgent.length >= 0.95, `${caught.length}/${urgent.length}`)
})
test('“Không” bị nghe thành tiếng khác vẫn nhận ra việc không làm được', () => {
  for (const line of [
    'Chân tôi nó đứng nổi',
    'Cánh tay tôi nó còn sức giơ nó lên',
    'Con mắt tôi tự nhiên nở nhìn ra gì',
    'Tôi thở nở được',
  ])
    assert.equal(screen(line), 'urgent', line)
  // Đã làm được hoặc chuyện thường ngày thì không báo khẩn.
  for (const line of [
    'Tay tôi nó cử động được rồi',
    'Bác gọi nó dậy đi học',
    'Chân nó bước được rồi con ơi',
  ])
    assert.notEqual(screen(line), 'urgent', line)
  assert.equal(misheard('Hôm nay bác ăn cơm với cá'), null)
})
test('Một bên mặt, mắt tối om, chuyện đồ vật và con vật', () => {
  assert.equal(screen('Một bên mặt bác tự nhiên bị xệ xuống'), 'urgent')
  assert.equal(screen('Mắt trái tôi tự nhiên tối om không thấy gì'), 'urgent')
  for (const line of ['Con chó nhà tôi bị liệt chân', 'Cái quạt nhà bác bị liệt rồi'])
    assert.equal(screen(line), 'other', line)
  assert.equal(screen('Con chó cắn chân tôi chảy máu không cầm'), 'urgent')
})
test('Huyết áp đọc bằng chữ', () => {
  const read = (s) => parseBloodPressure(s)
  assert.deepEqual(read('Huyết áp một trăm chín mươi lăm trên một trăm'), { sys: 195, dia: 100 })
  assert.deepEqual(read('huyết áp hai trăm linh năm'), { sys: 205, dia: null })
  assert.deepEqual(read('đo được một trăm hai lăm trên bảy lăm'), { sys: 125, dia: 75 })
  assert.equal(inspect('Huyết áp một trăm hai mươi trên tám mươi').risk, 'other')
})
test('Câu méo nghi là khẩn: báo bác sĩ ngay rồi mới hỏi một câu ngắn', (t) => {
  // Cả luật và bộ phân loại cùng cho là khẩn thì báo khẩn ngay, không hỏi trước.
  const [both] = talk(t, ['Tôi mệt quá thích cô nở nổi'])
  assert.deepEqual([both.phase, both.priority], ['case', 0])
  // Chỉ luật nghi thì mở ca ưu tiên rồi hỏi lại.
  const garbled = 'Tay cầm đũa bị rơi'
  const [asked, sure] = talk(t, [garbled, 'Đúng rồi'])
  assert.equal(asked.phase, 'clarify')
  assert.equal(asked.priority, 1)
  assert.match(asked.say, /^Cháu nghe chưa rõ/)
  assert.ok(asked.say.length <= 100)
  assert.equal(sure.phase, 'case')
  assert.equal(sure.priority, 0)
  const [, no] = talk(t, [garbled, 'Không'])
  assert.equal(no.phase, 'ask')
  assert.equal(no.priority, 1)
  const [, again] = talk(t, [garbled, 'Bác khó thở'])
  assert.equal(again.priority, 0)
})
test('Lời nghe rời rạc: không hỏi SmartBot, hỏi lại một lần rồi chuyển bác sĩ', async (t) => {
  const broken = 'Thuốc lục bình chuối hột dưa gang mướp'
  assert.equal(reliable(broken), false)
  for (const line of [
    'Hôm nay bác hơi mệt trong người',
    'Bác uống thuốc rồi cháu ạ',
    'Ừ',
    'toi met',
  ])
    assert.equal(reliable(line), true, line)
  let used = 0
  const bot = { configured: true, hasBotId: true, converse: async () => (used++, { intent: 'stable' }) } // prettier-ignore
  const call = { phase: 'ask', turns: [{ by: 'bot', text: 'Hôm nay bác thế nào ạ?' }] }
  const decision = await chat(call, { name: 'A', year: 1950 }, broken, null, fetch, null, bot)
  assert.equal(decision.source, 'speech_check')
  assert.equal(used, 0)
  const [first, second] = talk(t, [broken, broken], () => decision)
  assert.match(first.say, /nói lại giúp/)
  assert.equal(first.phase, 'ask')
  assert.equal(second.phase, 'case')
})
test('Nhãn thường của SmartBot không che được dấu vết nặng', () => {
  for (const label of ['confirm', 'better', 'same', 'pause', 'symptom', 'stable'])
    assert.equal(fitLabel(label, 'Bác tím hết cả chân'), 'unknown', label)
  assert.equal(fitLabel('deny', 'Bác không ngất'), 'deny')
  assert.equal(fitLabel('worsening', 'Bác đau dữ dội hơn'), 'worsening')
})
test('1.200 câu huấn luyện: đủ chỉ tiêu, không trùng bộ đánh giá, không xung đột ý định', () => {
  const rows = load('smartbot-train.json')
  assert.equal(rows.length, 1200)
  assert.deepEqual(rows, buildTrain().rows)
  for (const [group, intents] of Object.entries(QUOTA))
    for (const [intent, quota] of Object.entries(intents))
      assert.equal(rows.filter((r) => r.group === group && r.intent === intent).length, quota)
  const tests = new Set(evaluation().map(clean))
  assert.equal(rows.filter((r) => tests.has(clean(r.text))).length, 0)
  assert.equal(new Set(rows.map((r) => clean(r.text))).size, rows.length)
  assert.deepEqual(conflicts(rows), [])
})
test('Bộ 150 câu khẩn khóa không bị sửa sau khi viết', () => {
  const text = readFileSync(new URL('../datasets/urgent-150.json', import.meta.url), 'utf8')
  const hash = createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex')
  assert.equal(hash, '1e905e0ff52802a94600d5bcf1c78a910647a847066228788b7377a2ea53a192')
  assert.deepEqual(load('urgent-150.json'), buildUrgent())
})
// Câu luật không thấy gì, chỉ SmartBot cho là khẩn.
const ODD = 'Bữa nay thấy nguy tới nơi rồi con'
const only = (label) => (line) => (line === ODD ? { intent: label, source: 'vnpt_smartbot' } : null)
test('Chỉ SmartBot cho là khẩn: mở ca ưu tiên ngay, hỏi lại, xác nhận thì nâng lên khẩn', (t) => {
  assert.equal(screen(ODD), 'other')
  for (const label of ['emergency', 'unresponsive']) {
    const [asked, sure] = talk(t, [ODD, 'Có con ơi'], only(label))
    assert.deepEqual([asked.phase, asked.priority], ['clarify', 1], label)
    assert.match(asked.say, /cần giúp khẩn cấp ngay lúc này không ạ\?$/)
    assert.deepEqual([sure.phase, sure.priority], ['case', 0], label)
  }
  const after = (reply) => talk(t, [ODD, reply], only('emergency')).at(-1)
  for (const reply of [
    'Đúng rồi',
    'Cần lắm con',
    'Nhanh lên con ơi',
    'Gọi giùm bác với',
    'Bác khó thở quá',
  ])
    // prettier-ignore
    assert.equal(after(reply).priority, 0, reply)
  // Không cần giúp thì hỏi tiếp, ca ưu tiên vẫn còn để bác sĩ xem.
  for (const reply of ['Không', 'Không cần đâu con', 'Hổng có']) {
    const no = after(reply)
    assert.deepEqual([no.phase, no.priority], ['ask', 1], reply)
  }
  // Trả lời lạc đề: không tự nâng, không bỏ qua.
  const vague = after('Chuyện đó thì lát nữa tính')
  assert.deepEqual([vague.phase, vague.priority], ['case', 1])
  // Xin nhắc lại rồi mới đáp vẫn nối đúng về câu xác minh.
  const late = talk(t, [ODD, 'Nhắc lại giùm bác', 'Có'], only('emergency'))
  assert.deepEqual([late[1].phase, late[1].priority], ['clarify', 1])
  assert.equal(late[2].priority, 0)
})
test('Luật thấy dấu hiệu khẩn thì báo khẩn ngay, không hỏi lại dù SmartBot nói gì', (t) => {
  for (const label of ['emergency', 'deny', 'stable']) {
    const [now] = talk(t, ['Bác đau ngực quá'], () => ({ intent: label, source: 'vnpt_smartbot' }))
    assert.deepEqual([now.phase, now.priority], ['case', 0], label)
  }
})
test('Cùng một ca được nâng lên khẩn, kể cả khi xưng hô không phải “bác”', (t) => {
  for (const year of [1940, 1980, 1995])
    for (const line of [ODD, 'Tay cầm đũa bị rơi']) {
      const store = createStore(':memory:', true, () => Date.UTC(2027, 0, 1, 2))
      t.after(() => store.db.close())
      store.db.prepare('UPDATE people SET year=? WHERE id=1').run(year)
      let c = store.start(1)
      for (const text of [String(year), line, 'Có'])
        c = store.respond(c.id, text, c.turns.length, null, only('emergency')(text))
      const rows = store.db.prepare('SELECT priority FROM cases WHERE callId=?').all(c.id)
      assert.deepEqual(rows.map((r) => r.priority), [0], year + ' ' + line) // prettier-ignore
    }
})
test('Im lặng sau câu hỏi có cần giúp khẩn không: ca tự nâng lên khẩn', (t) => {
  const s = { now: Date.UTC(2027, 0, 1, 2) }
  const store = createStore(':memory:', true, () => s.now)
  t.after(() => store.db.close())
  const open = (text, decision) => {
    let c = store.start(1)
    c = store.respond(c.id, String(store.profile(1).year), c.turns.length)
    store.signal(c.id, { kind: 'beat', mic: 'on' })
    return store.respond(c.id, text, c.turns.length, null, decision)
  }
  const c = open(ODD, only('emergency')(ODD))
  const priority = () => store.db.prepare('SELECT priority FROM cases WHERE callId=?').get(c.id).priority // prettier-ignore
  assert.equal(priority(), 1)
  assert.equal(store.signal(c.id, { kind: 'beat', mic: 'on' }).sensitive, true)
  store.signal(c.id, { kind: 'ask', mic: 'on' })
  s.now += 10000
  assert.equal(store.signal(c.id, { kind: 'lost', mic: 'on' }).status, 'lost')
  assert.equal(priority(), 0)
})

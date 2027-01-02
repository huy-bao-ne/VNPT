import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { scoreSituations } from '../benchmark/medication-500b.js'
import { verification } from '../src/agents/verification.js'
import { createTrace } from '../src/agents/agent.js'
import { checkMedicine } from '../src/clinical/medicine-check.js'
import { spokenNumber, strengthsIn } from '../src/clinical/medicine-context.js'
import { createStore } from '../src/store.js'
import { medicineTalk } from './medicine-talk.js'

const file = (f) => readFileSync(new URL('../datasets/' + f, import.meta.url), 'utf8')
const see = (text, med = 'Amlodipin 5mg', o) => {
  const r = checkMedicine(text, med, o)
  return r && [r.state, r.reason]
}
const setup = (t, med) => {
  const store = createStore(':memory:', true)
  t.after(() => store.db.close())
  const rows = () => store.db.prepare('SELECT * FROM medication_checks ORDER BY id').all()
  return { talk: medicineTalk(store, med), rows, caseOf: (id) => store.db.prepare('SELECT * FROM cases WHERE id=?').get(id) } // prettier-ignore
}
test('Đọc số và hàm lượng bằng lời', () => {
  const said = { 'hai phẩy năm': 2.5, mười: 10, 'hai mươi lăm': 25, 'một trăm sáu mươi': 160, 'tám trăm năm mươi': 850, 'một trăm lẻ năm': 105 } // prettier-ignore
  for (const [text, n] of Object.entries(said)) assert.equal(spokenNumber(text), n, text)
  assert.deepEqual(strengthsIn('uống 500 mg rồi').map((s) => s.mg), [500]) // prettier-ignore
  assert.deepEqual(strengthsIn('sáng năm giờ uống hai viên'), [])
})
test('Cùng thuốc khác hàm lượng: không tự xác minh. Số viên không phải hàm lượng', () => {
  assert.deepEqual(see('Bác uống am lô đi pin mười mi li gam'), ['AMBIGUOUS', 'strength_differs'])
  assert.equal(see('Bác uống am lô đi pin 5mg')[0], 'MATCHED')
  assert.equal(see('Bác uống hai viên am lô đi pin')[0], 'MATCHED')
})
test('Đọc nhiều thuốc: thuốc lạ vẫn lộ ra, đủ tên được giữ lại', () => {
  const r = checkMedicine('Bác uống am lô đi pin với ô mê pra zôn', 'Amlodipin 5mg')
  assert.equal(r.state, 'MISMATCH')
  assert.deepEqual(r.names.map((n) => n.name), ['Amlodipin', 'Omeprazol']) // prettier-ignore
  assert.equal(see('Bác uống am lô đi pin với ô mê pra zôn', 'Amlodipin 5mg, Omeprazol 20mg')[0], 'MATCHED') // prettier-ignore
})
test('Tự sửa tên: lấy tên nói sau, sửa về đúng đơn vẫn phải đọc lại hộp', () => {
  assert.deepEqual(see('Bác uống ni mô đi pin, à nhầm, am lô đi pin'), ['AMBIGUOUS', 'self_corrected']) // prettier-ignore
  assert.equal(see('Tui uống am lô đi pin à hổng phải, ô mê pra zôn đó')[0], 'MISMATCH')
})
test('Thuốc của người khác: không báo nhầm, nhưng đã uống thì không được bỏ qua', () => {
  assert.deepEqual(see('Vợ bác đang uống ô mê pra zôn'), ['UNVERIFIED', 'other_person'])
  for (const line of [
    'Bác uống nhầm ô mê pra zôn của bà nhà',
    'Vợ bác uống ô mê pra zôn, bác cũng uống một viên',
    'Con trai bác đưa ô mê pra zôn cho bác uống',
  ])
    // prettier-ignore
    assert.equal(see(line)[0], 'MISMATCH', line)
})
test('Chữ số trong tên và lời nghe lạ thì hỏi lại, đồ uống và chuyện thường thì im lặng', () => {
  assert.equal(see('Tui uống ri ca 3 lin', 'Pregabalin')[0], 'AMBIGUOUS')
  assert.equal(see('Bác uống a phô vát trái tim', 'Atorvastatin')[0], 'AMBIGUOUS')
  for (const line of [
    'Hôm qua bác đi đám nên quên uống',
    'Bác uống nước chanh',
    'Ăn uống kém lắm',
    'Uống đủ cả hai cữ',
  ])
    // prettier-ignore
    assert.equal(see(line), null, line)
})
test('Bộ khóa 500 tình huống: đúng bản đã khóa, không tự xác minh sai quá một câu đã biết', () => {
  const raw = file('medication-500b.json')
  assert.equal(createHash('sha256').update(raw).digest('hex'), '081ac087089be5369e4873bac0a0252155d2f7aed29c42da6cbb8adad811733e') // prettier-ignore
  const rows = JSON.parse(raw)
  assert.equal(new Set(rows.map((r) => r.text)).size, 500)
  const old = new Set([...JSON.parse(file('medication-500.json')), ...JSON.parse(file('medication-dev.json'))].map((r) => r.text)) // prettier-ignore
  assert.equal(rows.filter((r) => old.has(r.text)).length, 0)
  const out = scoreSituations(rows)
  assert(out.ok >= 470, String(out.ok))
  assert(out.falseMatch <= 1)
  assert.deepEqual(out.by.urgent, { n: 30, ok: 30 })
  assert.deepEqual(out.by.strength_differs, { n: 60, ok: 60 })
})
test('A12 bị lỗi: không im lặng, giữ lời để người kiểm tra, đang hỏi dở thì nói tiếp', () => {
  const trace = createTrace()
  const broken = (input) => trace.run(verification, input, { work: () => { throw Error('thử lỗi') } }) // prettier-ignore
  const next = { phase: 'ask', reply: 'Hôm nay bác thấy thế nào ạ?' }
  const out = broken({ text: 'Bác uống ni mô đi pin', med: 'Amlodipin', next })
  assert.deepEqual([out.check.state, out.check.reason, out.next], ['UNVERIFIED', 'check_failed', null]) // prettier-ignore
  assert.equal(broken({ text: 'Bác khỏe', med: 'Amlodipin', next }), null)
  const mid = broken({ text: 'am lô đi pin', med: 'Amlodipin', next, pending: { asked: 1, then: next } }) // prettier-ignore
  assert(mid.next.drugReport)
  assert.equal(mid.next.report.priority, 2)
  assert.match(mid.next.reply, /nhân viên y tế.*Hôm nay bác thấy thế nào/)
  assert(trace.take().every((s) => s.mode === 'fallback'))
})
test('Cả cuộc gọi: khác hàm lượng thì hỏi lại rồi chuyển người, lời gốc giữ nguyên', (t) => {
  const { talk, rows, caseOf } = setup(t, 'Amlodipin 5mg')
  const { turns } = talk(['Bác uống am lô đi pin mười mi li gam', 'Am lô đi pin mười mi li gam'])
  assert.match(turns[0].say, /tên thuốc và hàm lượng/)
  const [row] = rows()
  assert.equal(JSON.parse(row.quotes)[0].text, 'Bác uống am lô đi pin mười mi li gam')
  assert.equal(JSON.parse(row.quotes)[0].strength, 10)
  assert.equal(row.status, 'open')
  assert(caseOf(row.caseId))
  for (const x of turns) assert.doesNotMatch(x.say, /sai liều|đúng liều|uống sai|uống đúng/i)
})
test('Cả cuộc gọi: kể thuốc của người nhà thì ghi lại, không hỏi chen và không mở ca', (t) => {
  const { talk, rows } = setup(t, 'Amlodipin 5mg')
  const { turns } = talk(['Vợ bác đang uống ô mê pra zôn'])
  assert.equal(turns[0].asked, 0)
  const [row] = rows()
  assert.deepEqual([row.reason, row.status, row.caseId], ['other_person', 'open', null])
})

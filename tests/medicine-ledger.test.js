// Giai đoạn 47: A12 lỗi vẫn ghi nhận, sổ thuốc nhớ từng thuốc qua nhiều lượt, không tự xác minh sai.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { score } from '../benchmark/medication.js'
import { scoreSituations } from '../benchmark/medication-500b.js'
import { runHard } from '../benchmark/medication-hard.js'
import { scoreMulti } from '../benchmark/medication-multi.js'
import { createTrace } from '../src/agents/agent.js'
import { verification } from '../src/agents/verification.js'
import { medicineViews } from '../src/clinical/medicine-store.js'
import { createStore } from '../src/store.js'
import { medicineTalk } from './medicine-talk.js'

const read = (f) => JSON.parse(readFileSync(new URL('../datasets/' + f, import.meta.url), 'utf8'))
const MED = 'Amlodipin 5mg, Metformin 500mg'
const setup = (t) => {
  const store = createStore(':memory:', true)
  t.after(() => store.db.close())
  const views = medicineViews(store.db)
  const all = (sql, ...a) => store.db.prepare(sql).all(...a)
  const rows = (call) => all('SELECT * FROM medication_checks WHERE callId=? ORDER BY id', call.id)
  const talk = medicineTalk(store, MED)
  // Đọc lại từ cơ sở dữ liệu qua đúng hàm mà API dùng.
  const book = (lines) => {
    const out = talk(lines)
    const list = rows(out.call)
    return { ...(list[0] ? views.medicationCheck(list[0].id) : {}), ...out, rows: list }
  }
  return { store, all, talk, rows, book }
}
const brief = (list) => list.map((m) => [m.name, m.verification])

test('Ba bộ khóa 500, 500B và 300 câu nhiều thuốc: số câu tự xác minh sai đều bằng 0', () => {
  const sets = {
    'medication-500': score(read('medication-500.json')).kpi.falseMatch,
    'medication-500b': scoreSituations(read('medication-500b.json')).falseMatch,
    'medication-multi-300': scoreMulti(read('medication-multi-300.json')).falseMatch,
  }
  assert.deepEqual(sets, { 'medication-500': 0, 'medication-500b': 0, 'medication-multi-300': 0 })
})
test('200 tình huống khó: không tự xác minh sai, không mất thuốc, không đổi đơn', (t) => {
  t.mock.method(console, 'error', () => {})
  const { wrong, ...out } = runHard()
  assert.deepEqual([out.n, out.falseMatch, out.lost, out.changedOrder], [200, 0, 0, 0])
  assert.deepEqual(wrong.map((w) => w.id), []) // prettier-ignore
})
test('A12 lỗi: có bằng chứng về thuốc thì UNVERIFIED, chuyện khác thì bỏ qua', () => {
  const trace = createTrace()
  const next = { phase: 'ask', reply: 'Hôm nay bác thấy thế nào ạ?' }
  const pending = { asked: 1, then: next }
  const broken = (input) => trace.run(verification, { med: MED, next, ...input }, { work: () => { throw TypeError('Amlodipine của bác Ba') } }) // prettier-ignore
  const asked = [
    [{ text: 'Amlodipine', hint: 'name' }, false],
    [{ text: 'Amlodipine' }, false],
    [{ text: 'am lô đi pin' }, false],
    [{ text: 'Metformin 500', pending }, true],
    [{ text: 'Cái viên màu trắng', pending }, true],
    [{ text: 'Bác không nhớ nữa', pending }, true],
  ]
  for (const [input, replies] of asked) {
    const out = broken(input)
    assert.deepEqual([out.check.state, out.check.reason, out.check.handed], ['UNVERIFIED', 'check_failed', true], input.text) // prettier-ignore
    assert.equal(Boolean(out.next), replies, input.text)
    if (replies) assert.match(out.next.reply, /nhân viên y tế.*Hôm nay bác thấy thế nào/)
  }
  const wrong = broken({ text: 'Bác vừa uống nhầm' })
  assert.equal(wrong.next.report.priority, 1)
  for (const text of ['Hôm nay bác khỏe', 'Bác ăn cơm rồi', 'Cháu nói gì đó']) assert.equal(broken({ text }), null, text) // prettier-ignore
  // Vết có loại lỗi, không có lời báo lỗi vì trong đó có thể lẫn lời người bệnh.
  const steps = trace.take()
  assert(steps.every((s) => s.cause === 'TypeError' && s.mode === 'fallback'))
  assert.doesNotMatch(JSON.stringify(steps), /Amlodipine|bác Ba/)
})
test('A12 lỗi cả cuộc gọi: một dòng chờ, không khớp, cuộc gọi vẫn chạy, khẩn vẫn đi trước', (t) => {
  const { store, all, book } = setup(t)
  t.mock.method(console, 'error', () => {})
  t.mock.method(verification, 'run', () => { throw RangeError('thử lỗi') }) // prettier-ignore
  const out = book(['Bác uống Amlodipine', 'Uống thêm Metformin nữa'])
  assert.equal(out.turns.length, 2)
  assert.equal(out.rows.length, 1)
  assert.deepEqual([out.rows[0].state, out.rows[0].status], ['UNVERIFIED', 'open'])
  assert.deepEqual(out.quotes.map((q) => q.text), ['Bác uống Amlodipine', 'Uống thêm Metformin nữa']) // prettier-ignore
  assert.equal(out.log.filter((l) => l.action === 'handoff').length, 1)
  const urgent = book(['Bác vừa uống thuốc xong, giờ khó thở'])
  assert.equal(urgent.rows.length, 0)
  assert.equal(all('SELECT priority FROM cases WHERE id=?', urgent.turns[0].caseId)[0].priority, 0)
  assert(store)
})
test('Nhiều lượt: nhớ cả hai thuốc, mỗi thuốc có mã và lượt nói riêng', (t) => {
  const { book } = setup(t)
  const both = book(['Bác uống Amlodipine và một viên nữa.', 'Metformin.'])
  assert.match(both.turns[0].say, /còn một loại thuốc nữa/)
  assert.deepEqual(brief(both.medications), [['Amlodipin', 'MATCHED'], ['Metformin', 'MATCHED']]) // prettier-ignore
  assert.deepEqual([both.medications.map((m) => m.id), both.requiresReview], [['T1', 'T2'], false])
  assert(both.medications[1].updatedTurn > both.medications[0].updatedTurn)
  const extra = book(['Bác uống Amlodipine và một viên nữa.', 'Losartan'])
  assert.deepEqual(brief(extra.medications), [
    ['Amlodipin', 'MATCHED'],
    ['Losartan', 'MISMATCH'],
  ])
  assert.equal(extra.requiresReview, true)
})
test('Lượt sau khớp đơn không được che hàm lượng lệch ở lượt trước', (t) => {
  const { book } = setup(t)
  const out = book(['Bác uống amlodipin 10mg với một viên nữa', 'Metformin'])
  assert.deepEqual([out.rows[0].state, out.rows[0].reason, out.rows[0].status], ['AMBIGUOUS', 'strength_differs', 'open']) // prettier-ignore
  assert.equal(out.medications[0].mg, 10)
})
test('Sửa lời ở lượt sau: giữ tên trước và sau, chưa coi là khớp', (t) => {
  const { book } = setup(t)
  const out = book(['Bác uống amlodipin', 'À nhầm, losartan mới đúng'])
  assert.deepEqual(brief(out.medications), [['Losartan', 'MISMATCH']])
  const [h] = out.medications[0].history
  assert.deepEqual([h.kind, h.before.name, h.after.name], ['corrected', 'Amlodipin', 'Losartan'])
  const back = book(['Bác uống losartan', 'À nhầm, amlodipin'])
  assert.deepEqual(brief(back.medications), [['Amlodipin', 'UNVERIFIED']])
  assert.equal(back.rows[0].status, 'open')
})
test('Đang uống, đã ngừng, chưa uống và thuốc người nhà là bốn chuyện khác nhau', (t) => {
  const { book } = setup(t)
  const use = (lines) => book(lines).medications.map((m) => [m.name, m.use ?? null, m.owner])
  assert.deepEqual(use(['Bác ngưng amlodipin rồi, giờ uống metformin']), [['Amlodipin', 'stopped', 'self'], ['Metformin', null, 'self']]) // prettier-ignore
  assert.deepEqual(use(['Bác uống metformin, amlodipin thì chưa uống']), [['Metformin', null, 'self'], ['Amlodipin', 'not_yet', 'self']]) // prettier-ignore
  assert.deepEqual(use(['Bác uống amlodipin', 'Chồng bác uống amlodipin']), [['Amlodipin', null, 'self'], ['Amlodipin', null, 'other']]) // prettier-ignore
  assert.equal(use(['Bác vẫn uống amlodipin, không ngừng đâu'])[0][1], null)
})
test('Hai tên gần giống không bị gộp, đơn thuốc không đổi', (t) => {
  const { all, book } = setup(t)
  const out = book(['Bác uống amlodipin', 'Với nimodipin nữa'])
  assert.deepEqual(out.medications.map((m) => m.name), ['Amlodipin', 'Nimodipin']) // prettier-ignore
  assert.equal(all('SELECT med FROM people WHERE id=?', out.person)[0].med, MED)
})
// Giai đoạn 51: đang hỏi “Ý bác là có, đúng không ạ?” mà người bệnh vừa nói tên thuốc khác đơn.
test('Câu hỏi xác nhận không che mất tên thuốc khác đơn', (t) => {
  const { talk, rows, all } = setup(t)
  for (const line of [
    'Bác uống losartan',
    'Bác đang uống losartan',
    'Sáng nay bác uống losartan',
  ]) {
    const { call, turns } = talk([line])
    assert.equal(rows(call)[0]?.status, 'open', line)
    assert.match(rows(call)[0].state, /MISMATCH|CONFLICT/, line)
    assert.equal(turns[0].phase, 'ask')
  }
  // Xin chờ, xin nghe lại thì không có gì để đối chiếu.
  assert.equal(rows(talk(['Chờ bác chút']).call).length, 0)
  assert.equal(rows(talk(['Nói lại đi cháu']).call).length, 0)
  // Đau ngực vẫn đi trước, không chờ chuyện thuốc.
  const { call } = talk(['Bác uống losartan xong thấy đau ngực dữ dội, khó thở'])
  assert.equal(all('SELECT min(priority) AS p FROM cases WHERE callId=?', call.id)[0].p, 0)
})

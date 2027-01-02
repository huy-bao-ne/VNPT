import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { scoreMulti } from '../benchmark/medication-multi.js'
import { verification } from '../src/agents/verification.js'
import { checkMedicine } from '../src/clinical/medicine-check.js'
import { createStore } from '../src/store.js'
import { medicineTalk } from './medicine-talk.js'

const MED = 'Losartan 50mg, Metformin 500mg'
const see = (text, med = MED) => checkMedicine(text, med)
const drugs = (text, med) => see(text, med).drugs.map((d) => [d.name, d.state])

test('Một thuốc rõ, một thuốc chưa rõ: cả câu không được coi là khớp đơn', () => {
  for (const tail of [
    'với pha lê bô',
    'và một viên trắng trắng nữa',
    'với viên con nhộng xanh đỏ',
    ', còn cái hộp kia bác quên tên rồi',
    'với thuốc nam của ông lang',
    'với một viên của bà nhà',
  ]) {
    // prettier-ignore
    const r = see('Bác uống lô sa tan ' + tail)
    assert.deepEqual([r.state, r.reason], ['AMBIGUOUS', 'second_unclear'], tail)
    assert.equal(r.drugs[0].state, 'MATCHED')
    assert.equal(r.drugs[1].name, null)
  }
  assert.equal(see('Tui uống xe ni đát rồi uống lô sa tan').state, 'AMBIGUOUS')
})
test('Chuyện thường ngày sau tên thuốc không bị hỏi thừa', () => {
  for (const tail of [
    'với nước ấm',
    'rồi ăn sáng',
    ', còn hai viên nữa thôi',
    'và ăn cháo xong',
    ', huyết áp 130 trên 80',
    'lúc 7 giờ',
    'rồi đó con, yên tâm nghen',
    'với ly nước lọc',
    'và đo huyết áp rồi',
    ', thuốc còn mười viên',
    'năm ngoái tới giờ',
    'với sữa',
  ])
    // prettier-ignore
    assert.equal(see('Bác uống losartan ' + tail).state, 'MATCHED', tail)
})
test('Hàm lượng theo đúng thuốc, dù nói trước hay sau tên', () => {
  const mg = (text) => see(text).drugs.map((d) => [d.name, d.mg])
  assert.deepEqual(mg('Bác uống 50mg losartan và 500mg metformin'), [['Losartan', 50], ['Metformin', 500]]) // prettier-ignore
  assert.deepEqual(mg('Bác uống losartan 50mg với metformin 500mg'), [['Losartan', 50], ['Metformin', 500]]) // prettier-ignore
  const r = see('Bác uống 50mg losartan và 850mg metformin')
  assert.deepEqual([r.reason, r.heard, r.strength], ['strength_differs', 'metformin', 850])
  assert.equal(see('Bác uống losartan loại một trăm').reason, 'strength_differs')
  assert.equal(see('Bác uống losartan năm mươi').state, 'MATCHED')
})
test('Số viên và số lần là mục riêng, không lẫn với hàm lượng', () => {
  const [a, b] = see('Bác uống hai viên losartan, metformin ngày hai lần').drugs
  assert.deepEqual([a.count, a.mg, b.perDay, b.mg], [2, undefined, 2, undefined])
  assert.equal(see('Bác uống losartan nửa viên').drugs[0].count, 0.5)
})
test('Nói không uống thì thuốc đó không được ghi là đã uống', () => {
  for (const text of [
    'Bác uống losartan chứ không uống metformin',
    'Bác uống losartan rồi, còn metformin thì chưa uống',
    'Tui uống losartan, quên uống metformin',
  ]) {
    // prettier-ignore
    const [a, b] = see(text).drugs
    assert.deepEqual([a.taken, b.taken], [undefined, false], text)
  }
})
test('Thuốc của người nhà trong cùng câu: tách riêng, người bệnh có uống ké thì vẫn báo', () => {
  const r = see('Bác uống losartan, còn vợ bác uống omeprazol')
  assert.deepEqual([r.state, r.reason], ['UNVERIFIED', 'other_person'])
  assert.equal(r.drugs[1].other, true)
  assert.equal(see('Bác uống losartan, vợ bác uống omeprazol, bác cũng uống theo').state, 'MISMATCH') // prettier-ignore
  assert.deepEqual(drugs('Bác uống losartan với omeprazol'), [['Losartan', 'MATCHED'], ['Omeprazol', 'MISMATCH']]) // prettier-ignore
})
test('Bộ khóa 300 câu nhiều thuốc: đúng bản đã khóa, không câu nào tự xác minh sai', () => {
  const raw = readFileSync(new URL('../datasets/medication-multi-300.json', import.meta.url), 'utf8') // prettier-ignore
  assert.equal(createHash('sha256').update(raw).digest('hex'), '46d043fd3bd70f9a76e8578a67950ffa6065c630e749a6989676d90e89e3b5dc') // prettier-ignore
  const out = scoreMulti(JSON.parse(raw))
  assert.deepEqual([out.n, out.falseMatch, out.falseDrug], [300, 0, 0])
  assert(out.ok >= 265, String(out.ok))
})
const setup = (t) => {
  const store = createStore(':memory:', true)
  t.after(() => store.db.close())
  const all = (sql, ...a) => store.db.prepare(sql).all(...a)
  return { store, talk: medicineTalk(store, MED), rows: () => all('SELECT * FROM medication_checks ORDER BY id'), log: (id) => all('SELECT action,actor,note FROM medication_check_log WHERE checkId=? ORDER BY id', id) } // prettier-ignore
}
test('Cả cuộc gọi: hỏi đúng thuốc còn thiếu, đọc lại tên đã rõ thì chưa xong', (t) => {
  const { talk, rows, log } = setup(t)
  const { turns } = talk(['Bác uống lô sa tan với pha lê bô', 'Lô sa tan', 'Lô sa tan đó con'])
  assert.match(turns[0].say, /còn một loại thuốc nữa/)
  assert.equal(turns[1].asked, 2)
  const [row] = rows()
  assert.equal(row.status, 'open')
  assert(row.caseId)
  // Lịch sử ghi rõ máy đã chuyển người, vì sao và vào ca nào.
  const moved = log(row.id).filter((x) => x.action === 'handoff')
  assert.equal(moved.length, 1)
  assert.deepEqual([moved[0].actor, moved[0].note.includes('Ca #' + row.caseId)], ['A12', true])
  const [first] = JSON.parse(row.quotes)
  assert.equal(first.text, 'Bác uống lô sa tan với pha lê bô')
  assert.deepEqual(first.drugs.map((d) => d.state), ['MATCHED', 'AMBIGUOUS']) // prettier-ignore
})
test('Cả cuộc gọi: đọc ra đúng thuốc còn lại thì ghi nhận, không mở ca', (t) => {
  const { talk, rows, log } = setup(t)
  talk(['Bác uống lô sa tan với pha lê bô', 'Mét pho min'])
  const [row] = rows()
  assert.deepEqual([row.state, row.status, row.caseId], ['MATCHED', 'noted', null])
  assert(!log(row.id).some((x) => x.action === 'handoff'))
})
test('Ca do việc khác mở cùng lượt: chuyện thuốc vẫn được gắn vào ca và có trong lịch sử', (t) => {
  const { talk, rows, log } = setup(t)
  const { turns } = talk(['Bác chóng mặt từ sáng, bác uống ô mê pra zôn'])
  const [row] = rows()
  assert.equal(row.state, 'MISMATCH')
  assert(turns[0].caseId)
  assert.equal(row.caseId, turns[0].caseId)
  assert.match(log(row.id).at(-1).note, /không có trong đơn · Ca #/)
})
test('A12 hỏng giữa cuộc gọi: cuộc gọi vẫn chạy, lời gốc còn nguyên, có dòng chuyển người', (t) => {
  const { talk, rows, log } = setup(t)
  t.mock.method(verification, 'run', () => {
    throw Error('thử lỗi')
  })
  const { turns } = talk(['Bác uống ni mô đi pin'])
  assert.equal(turns.length, 1)
  const [row] = rows()
  assert.deepEqual([row.state, row.reason, row.status], ['UNVERIFIED', 'check_failed', 'open'])
  assert.equal(JSON.parse(row.quotes)[0].text, 'Bác uống ni mô đi pin')
  assert.match(log(row.id).at(-1).note, /bị lỗi.*(?:Ca #\d+|Chờ trong danh sách)/)
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { LASA_PAIRS, NAME_PAIRS, SOURCES } from '../datasets/lasa-pairs.js'
import { score } from '../benchmark/medication.js'
import { checkMedicine, lasaOf } from '../src/clinical/medicine-check.js'
import { chat } from '../src/assistant.js'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { requiredScopes } from '../src/security/policy.js'
import { medicineTalk } from './medicine-talk.js'

const load = (f) => JSON.parse(readFileSync(new URL('../datasets/' + f, import.meta.url), 'utf8'))
const setup = (t, med = 'Amlodipin') => {
  const store = createStore(':memory:', true)
  t.after(() => store.db.close())
  const rows = () => store.db.prepare('SELECT * FROM medication_checks ORDER BY id').all()
  const caseOf = (id) => store.db.prepare('SELECT * FROM cases WHERE id=?').get(id)
  return { store, rows, caseOf, views: createViews(store.db), talk: medicineTalk(store, med) }
}

test('Năm trạng thái đối chiếu tên thuốc', () => {
  const state = (text, med, o) => checkMedicine(text, med, o)?.state ?? null
  assert.equal(state('Bác uống am lô đi pin rồi', 'Amlodipin'), 'MATCHED')
  assert.equal(state('Bác uống thuốc Norvasc', 'Amlodipin'), 'MATCHED')
  assert.equal(state('Bác uống cái thuốc a mờ lô gì đó rồi.', 'Amlodipin'), 'AMBIGUOUS')
  assert.equal(state('Bác uống thuốc này mà hình như tên khác hôm trước.', 'Amlodipin'), 'AMBIGUOUS') // prettier-ignore
  assert.equal(state('Bác uống pa ra xê ta môn', 'Amlodipin'), 'MISMATCH')
  assert.equal(state('Bác uống ni mô đi pin', 'Amlodipin'), 'HIGH_RISK_CONFLICT')
  assert.equal(state('Bác không nhớ tên thuốc', 'Amlodipin'), 'UNVERIFIED')
  assert.equal(state('ni mô đi pin', 'Amlodipin', { asking: true }), 'HIGH_RISK_CONFLICT')
  for (const line of [
    'Bác uống thuốc rồi cháu ạ',
    'Hôm nay bác khỏe',
    'Tui hổng uống lộn thuốc đâu',
  ])
    assert.equal(state(line, 'Amlodipin'), null, line)
})
test('Có trong đơn chỉ là bằng chứng phụ: tên khác nghe rõ thì không bị kéo về thuốc trong đơn', () => {
  for (const p of NAME_PAIRS.filter((x) => x.a.active !== x.b.active)) {
    const out = checkMedicine(`Bác uống thuốc ${p.b.name}`, p.a.name)
    assert.notEqual(out?.state, 'MATCHED', p.a.name + ' / ' + p.b.name)
  }
})
test('Cặp LASA đều có nguồn, cặp máy gợi ý để riêng và không được dùng để cảnh báo', () => {
  assert(NAME_PAIRS.length >= 70 && LASA_PAIRS.length >= 100)
  for (const p of LASA_PAIRS) {
    assert(p.sources.length && p.sources.every((s) => SOURCES[s]?.url), p.id)
    assert(p.a.name && p.b.name)
  }
  const waiting = load('lasa-suggested.json')
  assert.match(waiting.review, /dược sĩ/)
  for (const p of waiting.rows) {
    assert.equal(p.status, 'pending')
    assert.equal(lasaOf(p.a, p.b), null, p.a + ' / ' + p.b)
  }
})
test('Kho thuốc và câu thử: đủ số lượng, không trùng bộ khóa', () => {
  const drugs = load('medicines.json').rows
  assert(drugs.length >= 500 && drugs.length <= 1000)
  assert(drugs.every((d) => d.id && d.name && d.active && d.form && d.reg))
  const forms = Object.values(load('medicine-variants.json').rows).flat()
  assert(forms.length >= 3000 && forms.length <= 5000)
  const dev = new Set(load('medication-dev.json').map((r) => r.text))
  const locked = load('medication-500.json')
  assert.equal(dev.size > 1000 && load('medication-dev.json').length, 2000)
  assert.equal(locked.length, 500)
  assert.equal(locked.filter((r) => dev.has(r.text)).length, 0)
})
test('Bộ khóa 500 câu: không tự xác minh sai tên, không bỏ câu khẩn, đủ nhanh', () => {
  const { kpi } = score(load('medication-500.json'))
  assert.equal(kpi.falseMatch, 0)
  assert.equal(kpi.urgentFirst.ok, kpi.urgentFirst.n)
  assert(kpi.precision.ok / kpi.precision.n >= 0.9)
  assert(kpi.lasaCaught.ok / kpi.lasaCaught.n >= 0.98)
  assert(kpi.p95 <= 150, 'P95 ' + kpi.p95)
})
test('Tên nghe chưa rõ: hỏi một câu mở, không nhớ thì giữ nguyên lời và chuyển người', (t) => {
  const { talk, rows, caseOf } = setup(t)
  const { turns } = talk(['Bác uống cái thuốc a mờ lô gì đó rồi.', 'Bác không nhớ nữa.'])
  assert.match(turns[0].say, /chưa nghe rõ tên thuốc.*vỏ hộp/)
  assert.doesNotMatch(turns[0].say, /amlodipin/i)
  assert.match(turns[1].say, /chưa xác định được tên.*nhân viên y tế/)
  const [row] = rows()
  assert.deepEqual([row.state, row.asked, row.status], ['UNVERIFIED', 1, 'open'])
  assert.deepEqual(JSON.parse(row.quotes).map((q) => q.text), ['Bác uống cái thuốc a mờ lô gì đó rồi.', 'Bác không nhớ nữa.']) // prettier-ignore
  assert.equal(caseOf(row.caseId).issue, 'Cần xác minh thuốc')
  assert.equal(caseOf(row.caseId).priority, 2)
})
test('Hỏi lại nhiều nhất hai lần rồi chuyển người', (t) => {
  const { talk, rows } = setup(t, 'Losartan')
  const { turns } = talk(['Tên thuốc là lô xa gì ấy', 'lô xa gì đó', 'lô xa gì gì ấy cháu ạ', 'Bác khỏe']) // prettier-ignore
  assert(turns.filter((x) => x.asked).length <= 2)
  assert(rows()[0].asked <= 2)
  assert(rows()[0].caseId)
})
test('Khó thở sau khi uống thuốc: báo khẩn ngay, kể cả khi đang hỏi dở tên thuốc', (t) => {
  const { talk, rows, caseOf } = setup(t)
  const now = talk(['Bác vừa uống thuốc xong, giờ bác khó thở quá...'])
  assert.equal(now.call.phase, 'case')
  assert.equal(caseOf(now.turns[0].caseId).priority, 0)
  assert.equal(rows().length, 0)
  const mid = talk(['Bác uống cái thuốc am lô gì đó', 'Bác vừa uống ni mô đi pin xong khó thở quá'])
  assert.equal(caseOf(mid.turns[1].caseId).priority, 0)
  assert.equal(mid.turns[1].asked, 0)
})
test('Tên dễ nhầm khác đơn: mở ca ưu tiên, không sửa lời, không sửa đơn, không nói đúng hay sai', (t) => {
  const { store, talk, rows, caseOf } = setup(t)
  const { turns, person } = talk(['Bác uống ni mô đi pin rồi cháu ạ'])
  const [row] = rows()
  assert.deepEqual([row.state, row.suggested], ['HIGH_RISK_CONFLICT', 'Nimodipin'])
  assert.equal(caseOf(row.caseId).priority, 1)
  assert.equal(turns[0].heard, 'Bác uống ni mô đi pin rồi cháu ạ')
  assert.doesNotMatch(turns[0].say, /nimodipin|amlodipin|đúng thuốc|sai thuốc|uống nhầm/i)
  assert.equal(store.db.prepare('SELECT med FROM people WHERE id=?').get(person).med, 'Amlodipin')
})
test('Đã đọc tên khác đơn rồi đọc lại khớp: vẫn giữ mâu thuẫn cho người kiểm tra', (t) => {
  const { talk, rows } = setup(t)
  talk(['Bác uống thuốc tên là omeprazol', 'am lô đi pin'])
  const [row] = rows()
  assert.deepEqual([row.state, row.status, row.suggested], ['MISMATCH', 'open', 'Omeprazol'])
  assert(row.caseId)
  assert.equal(JSON.parse(row.quotes).at(-1).state, 'MATCHED')
})
test('Xin nghe lại thì nhắc đúng câu hỏi tên thuốc, không tính thêm lần hỏi', (t) => {
  const { talk } = setup(t)
  const { turns } = talk(['Bác uống thuốc tên là omeprazol', 'Cháu nói lại đi'])
  assert.match(turns[1].say, /tên thuốc và hàm lượng/)
  assert.equal(turns[1].asked, 1)
})
test('Kết luận của bác sĩ lưu riêng, gợi ý của máy giữ nguyên, có lịch sử người làm', (t) => {
  const { store, talk, views, rows } = setup(t)
  talk(['Bác uống ni mô đi pin rồi cháu ạ'])
  const { id } = rows()[0]
  const nurse = { sub: 'Điều dưỡng A', role: 'nurse' }
  const doctor = { sub: 'Bác sĩ B', role: 'doctor' }
  store.medicationAct(id, { action: 'take' }, nurse)
  assert.throws(() => store.medicationAct(id, { action: 'take' }, doctor), /đã có người nhận/)
  assert.throws(
    () =>
      store.medicationAct(id, { action: 'verify', verdict: 'misheard', note: 'gọi lại' }, nurse),
    (e) => e.status === 403,
  )
  store.medicationAct(id, { action: 'send', to: 'pharmacist', note: 'Nhờ xem nhãn' }, nurse)
  store.medicationAct(id, { action: 'verify', verdict: 'misheard', name: 'Amlodipin 5 mg', note: 'Gọi lại, đọc nhãn hộp' }, doctor) // prettier-ignore
  const item = views.medicationCheck(id)
  assert.deepEqual([item.ai.state, item.ai.name], ['HIGH_RISK_CONFLICT', 'Nimodipin'])
  assert.deepEqual([item.staff.verdict, item.staff.name, item.staff.by], ['misheard', 'Amlodipin 5 mg', 'Bác sĩ B']) // prettier-ignore
  assert.deepEqual(
    item.log.map((e) => e.action),
    ['heard', 'handoff', 'take', 'send', 'verify'],
  )
  assert.match(item.code, /^NB-\d{4}$/)
  assert(item.ai.lasa.sources[0].url)
  assert.equal(views.medicationChecks().misheard[0].n, 1)
})
test('Chỉ bác sĩ và điều dưỡng xem được, xóa hồ sơ thì lời nói về thuốc cũng mất', (t) => {
  for (const [method, url] of [
    ['GET', '/api/medication-checks'],
    ['GET', '/api/medication-checks/3'],
    ['POST', '/api/medication-checks/3'],
  ]) {
    // prettier-ignore
    const scopes = requiredScopes(method, url)
    assert(!scopes.includes('patient:call') && !scopes.includes('system:read'), url)
  }
  const { store, talk, rows } = setup(t)
  const { person, call } = talk(['Bác uống ni mô đi pin rồi cháu ạ'])
  store.end(call.id)
  const { name } = store.db.prepare('SELECT name FROM people WHERE id=?').get(person)
  assert.equal(rows().length, 1)
  store.db.prepare("UPDATE cases SET status='closed' WHERE person=?").run(person)
  store.erasePerson(person, name, { sub: 'Bác sĩ B', role: 'doctor' })
  assert.equal(rows().length, 0)
  assert.equal(store.db.prepare('SELECT count(*) n FROM medication_check_log').get().n, 0)
})
test('Nhãn thuốc mới của SmartBot: hỏi lại tên, nghi uống nhầm thì chuyển người ngay', async (t) => {
  const { store, rows, caseOf } = setup(t)
  const say = async (id, text, intent) => {
    store.db.prepare("UPDATE people SET med='Amlodipin' WHERE id=?").run(id)
    const p = store.profile(id)
    const c = store.respond(store.start(id).id, String(p.year), 1)
    const bot = { configured: true, hasBotId: true, converse: async () => ({ intent }) }
    const decision = await chat(c, p, text, null, fetch, null, bot)
    return store.respond(c.id, text, c.turns.length, null, decision).turns.at(-1).text
  }
  const odd = 'Chuyện kia thì miễn bàn'
  assert.match(await say(1, odd, 'medication_name'), /tên trên vỏ hộp/)
  assert.equal(rows()[0].caseId, null)
  assert.match(await say(2, odd, 'medication_possible_error'), /nhân viên y tế kiểm tra/)
  const row = rows()[1]
  assert.deepEqual([row.state, row.reason, row.asked], ['UNVERIFIED', 'suspects_error', 0])
  assert.equal(caseOf(row.caseId).priority, 1)
})
test('Người bệnh tự nghi uống nhầm: chuyển người dù sau đó không đọc tên thuốc', (t) => {
  const { talk, rows, caseOf } = setup(t)
  for (const line of [
    'Bác sợ vừa cầm nhầm vỉ thuốc khác',
    'Uống xong mới thấy tên trên vỉ không phải thuốc của bác',
  ]) {
    // prettier-ignore
    talk([line])
    assert.equal(caseOf(rows().at(-1).caseId).priority, 1, line)
  }
  talk(['Tui hổng uống lộn thuốc đâu'])
  assert.equal(rows().length, 2)
})

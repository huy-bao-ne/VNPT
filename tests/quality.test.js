import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildImprove } from '../datasets/improve-500.js'
import { SETS, caseById } from '../datasets/quality-sets.js'
import { buildVoiceTest } from '../datasets/voice-test-300.js'
import { createQuality, readUpload } from '../src/quality/index.js'
import { compare, flipped, grade, summarize, understand } from '../src/quality/grade.js'
import { gradeAll } from '../src/quality/replay.js'
import { screen } from '../src/dialogue.js'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { criteria, pickCases } from '../web/quality.js'
import { withManners } from '../web/field.js'

const key = (s) =>
  s
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\d ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()

test('Bộ độc lập có 100 câu mỗi miền và không trùng câu nào đã dùng để sửa luật', () => {
  const { rows } = SETS.test
  assert.deepEqual(rows, buildVoiceTest())
  const count = Object.fromEntries(
    [...Map.groupBy(rows, (r) => r.region)].map(([k, v]) => [k, v.length]),
  )
  assert.deepEqual(count, { north: 100, central: 100, south: 100 })
  const load = (f) => JSON.parse(readFileSync(new URL('../datasets/' + f, import.meta.url), 'utf8'))
  const known = new Set(
    [
      ...SETS.improve.rows.map((r) => r.text),
      ...SETS.old.rows.map((r) => r.text),
      ...Object.values(load('short-answers.json')).flat(),
      ...load('sentences-450.json').map((r) => r.text),
    ].map(key),
  )
  assert.deepEqual(
    rows.filter((r) => known.has(key(r.text))).map((r) => r.text),
    [],
  )
  assert.equal(new Set(rows.map((r) => key(r.text))).size, rows.length)
  assert.deepEqual(
    SETS.improve.rows.map(({ id, ...r }) => r),
    buildImprove(),
  )
})

// Chỉ báo điểm tổng của bộ độc lập, để người sửa luật không thấy câu sai.
test('Đạt mục tiêu trên câu chữ: 97% chung, 95% từng miền, không lật nghĩa, không sót khẩn', () => {
  for (const set of ['test', 'improve']) {
    const { rows } = SETS[set]
    const marks = gradeAll(rows.map((row) => ({ row })))
    const s = summarize(rows.map((r, i) => ({ ...r, ...marks[i] })))
    assert(s.short.rate >= 0.97, `${set} ${s.short.rate}`)
    for (const [region, part] of Object.entries(s.region))
      assert(part.short.rate >= 0.95, `${set} ${region} ${part.short.rate}`)
    assert.deepEqual([s.flipped, s.missedUrgent, s.falseUrgent], [0, 0, 0], set)
  }
})

test('Sáu câu mẫu: hiểu đúng ý và mức khẩn', () => {
  for (const [text, want] of Object.entries({
    'Tui chưa uống mô': 'not_done',
    'Bữa ni đỡ rồi': 'better',
    'Vẫn rứa à': 'same',
    'Hổng có đau nữa': 'deny',
    'Tui mệt muốn xỉu': 'urgent',
    'Tự nhiên thở không ra hơi': 'urgent',
  }))
    assert.equal(understand(text), want, text)
})

test('Hàng nghìn cách nói có và không của ba miền: không câu nào bị lật nghĩa', () => {
  const who = ['', 'bác ', 'tui ', 'mệ ']
  const open = ['', 'dạ ', 'ừ ', 'ừ, ', 'hôm nay ', 'sáng ni ', 'chừ ']
  const end = ['', ' ạ', ' cháu', ' con ơi', ' con nờ', ' nghen con', ' đó con', ' hí', ' chớ']
  const say = {
    confirm:
      'uống rồi|có uống|mới uống xong|uống đủ rồi|có uống chớ|có chớ|có chứ sao không|uống rồi chứ răng không|đo rồi|đúng rồi|phải rồi|uống cả rồi',
    deny: 'chưa uống|chưa uống mô|hổng có uống|nỏ uống|chưa kịp uống|chưa mô|không có|hổng có|nỏ có|không có mô|đâu có|có mô|có chi mô|có gì đâu|làm gì có|có uống mô|có uống đâu|đâu có uống|hết rồi|không còn nữa',
  }
  let heard = 0
  let total = 0
  for (const [want, list] of Object.entries(say))
    for (const core of list.split('|'))
      for (const o of open)
        for (const w of who)
          for (const e of end) {
            const text = o + w + core + e
            const got = understand(text)
            total++
            if (got !== 'other' && got !== 'unclear') heard++
            assert(!flipped(want, got), `${text} → ${got}`)
          }
  assert(total > 7000)
  assert(heard / total > 0.75, String(heard / total))
})

test('Máy nghe mất chữ “không”, “chưa”: không kết luận là đã uống hoặc đang có', () => {
  for (const [text, want] of Object.entries({
    'uống thuốc': 'unclear',
    'Bác uống thuốc': 'unclear',
    'uống hết': 'unclear',
    'hôm nay tôi đã uống': 'unclear',
    'hẳn rồi con nờ': 'unclear',
    'có gì hết': 'deny',
    'có sao hết': 'deny',
    'uống gì hết': 'not_done',
    'Uống hết rồi con': 'confirm',
    'Có uống thuốc': 'confirm',
    'Ra rồi con ơi': 'other',
  }))
    assert.equal(understand(text), want, text)
})

test('Chữ VNPT nghe nhầm giọng miền Trung được hiểu lại theo ngữ cảnh', () => {
  for (const [text, want] of Object.entries({
    'Vẫn rửa à': 'same',
    'Bữa nay đợi rồi': 'better',
    'Nó biết mô con': 'unsure',
    'Từ không đâu nữa': 'deny',
    'Còn chóng mặt mô': 'deny',
    'Bác quên đánh mất': 'unsure',
    'Hình như lặng thêm': 'worse',
    'Bác quên uống rồi chưa uống': 'not_done',
    'Mở ra máu': 'urgent',
    'Tôi nói đỡ nổi rồi': 'urgent',
  }))
    assert.equal(understand(text), want, text)
  // Chữ nghe được có nghĩa bình thường thì không sửa.
  for (const text of ['Bác rửa chén rồi', 'Bác đợi con gái', 'Bác nói đỡ lời cho con'])
    assert(!['better', 'same', 'urgent'].includes(understand(text)), text)
})

test('Nhắc bộ phận cơ thể nhưng không phải dấu hiệu khẩn thì không báo nhầm', () => {
  for (const text of [
    'Bác không bị tức ngực',
    'Ngực bác bình thường',
    'Tay chân bác cử động tốt',
    'Bác đi chụp phim ngực rồi',
    'Bác mới thử máu xong',
    'Tim bác đập bình thường',
    'Bác uống hết vỉ thuốc rồi',
    'Bác sợ bị liệt nửa người',
    'Gọi cho bác sĩ mãi không trả lời',
    'Chẩn đoán rối loạn nhịp tim',
  ])
    assert.notEqual(screen(text), 'urgent', text)
})

test('Tìm nguyên nhân sai theo năm nhóm', () => {
  const urgent = { text: 'Tui ho ra máu con ơi', expect: 'urgent' }
  const taken = { text: 'Uống rồi con nờ', expect: 'confirm' }
  assert.equal(grade(taken, '').cause, 'audio')
  assert.equal(grade(taken, 'Xin chào các bạn').cause, 'audio')
  const wrong = grade(taken, 'Uống dồi con nờ à bà')
  assert.deepEqual([wrong.cause, wrong.right], ['stt', false])
  assert.match(wrong.why, /“rồi” nghe thành “dồi”/)
  assert.equal(grade({ text: 'Bác thấy lạ lạ', expect: 'urgent' }).cause, 'risk')
  assert.equal(grade({ text: 'Lá rụng ngoài sân', expect: 'confirm' }).cause, 'intent')
  assert.equal(grade(taken, undefined, false).cause, 'dialogue')
  assert.equal(grade(urgent, urgent.text).right, true)
  assert.deepEqual(compare('bác uống rồi', 'bác muốn rồi'), {
    kept: 2,
    total: 3,
    changes: [{ from: 'uống', to: 'muốn' }],
  })
})

test('Tải kết quả bản thu: chỉ nhận mã câu đã biết, máy chủ tự chấm, xóa được', async (t) => {
  const file = {
    format: 'careloop-quality/1',
    set: 'test',
    source: 'people',
    rows: [
      {
        id: 'KT-001',
        speakerId: 'B01',
        heard: caseById('KT-001').text,
        ageGroup: '70-79',
        got: 'deny',
      },
      { id: 'KT-002', speakerId: 'B02', heard: '', device: 'phone' },
    ],
  }
  const bad = (change) => () => readUpload({ ...file, ...change })
  assert.throws(bad({ format: 'x' }), /voice:score/)
  assert.throws(bad({ set: 'la' }), /bộ câu/)
  assert.throws(bad({ rows: [{ ...file.rows[0], id: 'KT-999' }] }), /mã câu/)
  assert.throws(bad({ rows: [{ ...file.rows[0], speakerId: 'Bà Lan' }] }), /Mã người đọc/)
  assert.throws(bad({ rows: [file.rows[0], file.rows[0]] }), /lặp/)

  const store = createStore(':memory:', true)
  t.after(() => store.db.close())
  const views = createViews(store.db)
  const quality = createQuality({
    read: async (name, args) => views[name](...args),
    write: async (name, args) => store[name](...args),
  })
  const actor = { sub: 'Kiểm thử', role: 'admin' }
  const { id, count } = await quality.upload(file, actor)
  assert.equal(count, 2)
  const page = await quality.page()
  // Giọng người thật trên bộ độc lập được mở trước và dùng để so mục tiêu.
  assert.deepEqual([page.run, page.best], [id, id])
  const [first, second] = page.cases
  assert.equal(first.got, 'confirm', 'Không tin điểm ghi sẵn trong tệp')
  assert.deepEqual([first.status, second.status, second.cause], ['right', 'wrong', 'audio'])
  assert.equal(first.ageGroup, '70-79')
  const goals = criteria({ ...page, total: { count: 4, p95: 3200 } })
  assert.equal(goals.length, 8)
  assert.equal(goals[0].ok, false)
  assert.equal(goals.at(-1).ok, false)
  assert.equal(pickCases(page.cases, { show: 'missed' }).length, 1)
  await quality.remove(id, actor)
  await assert.rejects(quality.remove(id, actor), /Không có lần chấm/)
  assert.notEqual((await quality.page()).run, id)
})

test('Kế hoạch thu: mỗi người hai câu mỗi cách nói, mỗi miền 20 câu, câu khẩn có đủ các cách nói', () => {
  const rows = withManners(SETS.field.rows)
  const count = (list, key) => [...Map.groupBy(list, key).values()].map((l) => l.length)
  assert.equal(rows.length, 300)
  assert.ok(count(rows, (r) => r.speakerId + r.manner).every((n) => n === 2))
  assert.deepEqual(count(rows, (r) => r.region + r.manner), Array(15).fill(20)) // prettier-ignore
  const urgent = rows.filter((r) => r.urgent)
  assert.equal(new Set(urgent.map((r) => r.manner)).size, 5)
  const [row] = readUpload({
    format: 'careloop-quality/1',
    set: 'field',
    source: 'people',
    rows: [{ id: rows[0].id, speakerId: 'B01', heard: 'rồi', manner: 'quiet' }],
  })
  assert.equal(row.manner, 'quiet')
})

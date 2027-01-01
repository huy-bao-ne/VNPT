// Bộ đo VNPT AI Benchmark: lưu tiến độ, chạy tiếp, không gọi lại câu đã xong, chấm công bằng.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  INTENTS,
  botSamples,
  cleanSamples,
  inputOfText,
  METHODS,
  SETS,
  measureAll,
  options,
  readResult,
  plainSamples,
  samples,
} from '../benchmark/lib.js'
import { callGenAi, messagesOf, schema } from '../benchmark/genai.js'
import { SUPPORTED, callSmartBot, labelOf } from '../benchmark/smartbot.js'
import {
  assisted,
  compareAll,
  csv,
  interval,
  firstTurn,
  livePath,
  markdown,
  scoreSet,
} from '../benchmark/compare.js'

const ROWS = [
  { set: 'intent', id: 'a', question: 'Q1', answer: 'Câu mẫu một', intent: 'confirm' },
  { set: 'intent', id: 'b', question: 'Q2', answer: 'Câu mẫu hai', intent: 'urgent' },
  { set: 'field', id: 'c', question: 'Q3', answer: 'Câu mẫu hai', intent: 'urgent' },
  { set: 'field_stt', id: 'd', question: 'Q3', answer: '', intent: 'other' },
  { set: 'field_stt', id: 'e', question: 'Q3', answer: 'Câu mẫu ba', intent: 'other' },
]
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'careloop-bench-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const folder = pathToFileURL(dir + '/')
  const asked = []
  const run = (call, extra = {}) =>
    measureAll({
      method: 'smartbot',
      rows: ROWS,
      folder,
      pause: 0,
      log: () => {},
      inputOf: (r) => [r.answer],
      call: async (r) => {
        asked.push(r.id)
        return call(r)
      },
      ...extra,
    })
  return { dir, folder, asked, run }
}
const fault = (code) => Object.assign(Error(code), { code })

test('Hết hạn mức thì dừng ngay, chạy lại chỉ đo phần còn thiếu', async (t) => {
  const { folder, asked, run } = setup(t)
  let left = 1
  const first = await run(async () => {
    if (!left--) throw fault('quota')
    return { got: 'confirm' }
  })
  assert.equal(first.state, 'quota')
  assert.deepEqual(asked, ['a', 'b'], 'không gọi thêm sau khi hết hạn mức')
  // Câu trống của Speech to Text và câu đã đo được giữ lại.
  assert.deepEqual(
    readResult('smartbot', folder).rows.map((r) => r.id),
    ['a', 'd'],
  )

  asked.length = 0
  const second = await run(async () => ({ got: 'urgent' }))
  assert.equal(second.state, 'done')
  // Câu c trùng lời với câu b nên dùng chung một lần gọi.
  assert.deepEqual(asked, ['b', 'e'])
  const { rows } = readResult('smartbot', folder)
  assert.deepEqual(
    rows.map((r) => r.id),
    ['a', 'b', 'c', 'd', 'e'],
  )
  const twin = rows.find((r) => r.id === 'c')
  assert.deepEqual([twin.got, twin.ms, twin.same], ['urgent', null, true])

  asked.length = 0
  await run(async () => ({ got: 'other' }))
  assert.deepEqual(asked, [], 'đã đủ thì không gọi lại')
  // Yêu cầu đo mới, đổi cách đo hoặc đổi câu thì không dùng kết quả cũ.
  await run(async () => ({ got: 'other' }), { note: 'bản khác' })
  assert.equal(asked.length, 3)
  asked.length = 0
  const edited = ROWS.map((r) => (r.id === 'e' ? { ...r, answer: 'Câu đã sửa' } : r))
  await run(async () => ({ got: 'other' }), { note: 'bản khác', rows: edited })
  assert.deepEqual(asked, ['e'])
})

test('Lỗi tạm thời được thử lại, lỗi hẳn được ghi riêng và đo lại ở lần sau', async (t) => {
  const { folder, asked, run } = setup(t)
  let n = 0
  await run(async (r) => {
    if (r.id === 'a' && ++n < 3) throw fault('timeout')
    if (r.id === 'e') throw Object.assign(Error('x'), { name: 'TimeoutError' })
    return { got: null }
  })
  const rows = readResult('smartbot', folder).rows
  assert.equal(rows.find((r) => r.id === 'a').status, 'none')
  assert.deepEqual(
    [rows.at(-1).status, rows.at(-1).code, rows.at(-1).got],
    ['error', 'timeout', 'unclear'],
  )
  assert.equal(readResult('smartbot', folder).state, 'errors')
  asked.length = 0
  await run(async () => ({ got: 'other' }))
  assert.deepEqual(asked, ['e'])
})

test('Giới hạn số câu mỗi lần chạy, và tham số sai bị từ chối', async (t) => {
  const { asked, run } = setup(t)
  assert.equal((await run(async () => ({ got: 'other' }), { limit: 1 })).state, 'partial')
  assert.equal(asked.length, 1)
  assert.deepEqual(options(['--limit=20', '--fresh']), { limit: 20, fresh: true })
  assert.throws(() => options(['--limit=abc']), /limit/)
})

test('SmartBot và GenAI chỉ cho ra nhãn đã duyệt, không có kết quả thì nói rõ', async () => {
  assert.deepEqual(
    [
      'emergency',
      'unresponsive',
      'worsening',
      'repeat',
      'appointment',
      'nhac_lai',
      'fallback',
      '',
      null,
    ].map(labelOf),
    ['urgent', 'urgent', 'worse', 'repeat', 'other', 'repeat', null, null, null],
  )
  // Console đã có đủ ý định cho cả 11 nhãn.
  assert.deepEqual(SUPPORTED.toSorted(), INTENTS.toSorted())
  const bot = { converse: async ({ text }) => ({ intent: text === 'x' ? 'dose' : null }) }
  assert.deepEqual(await callSmartBot(bot)({ answer: 'x' }), { got: 'other', raw: 'dose' })
  assert.equal((await callSmartBot(bot)({ answer: 'y' })).got, null)
  assert.equal((await callGenAi(async () => ({ intent: 'tăng liều' }))({ answer: 'x' })).got, null)
  assert.equal((await callGenAi(async () => ({ intent: 'worse' }))({ answer: 'x' })).got, 'worse')
  assert.deepEqual(schema.properties.intent.enum, INTENTS)
  // Lời dẫn không được để lộ câu của bộ kiểm tra, và số điện thoại phải được che.
  const sent = messagesOf({ question: 'Bác khỏe không?', answer: 'Gọi 0912345678 nghe' })
  assert.deepEqual(
    sent.map((m) => m.role),
    ['system', 'assistant', 'user'],
  )
  assert(!JSON.stringify(sent).includes('0912345678'))
  for (const r of samples())
    if (r.answer.length > 12) assert(!sent[0].content.includes(r.answer), r.set + '/' + r.id)
})

test('Chấm điểm tách nhãn không hỗ trợ, câu chưa đo không thành điểm 0', () => {
  const rows = ROWS.slice(0, 2)
  const result = {
    supported: ['urgent', 'other'],
    rows: [
      { set: 'intent', id: 'a', got: 'unclear', status: 'none', ms: 100 },
      { set: 'intent', id: 'b', got: 'urgent', status: 'ok', ms: 300 },
    ],
  }
  const s = scoreSet(rows, result)
  assert.deepEqual([s.accuracy, s.able.accuracy, s.unsupported, s.none], [0.5, 1, 1, 1])
  assert.deepEqual([s.latency.p50, s.missedUrgent.count], [100, 0])
  assert.deepEqual(scoreSet(rows, { ...result, rows: result.rows.slice(1) }), {
    missing: 1,
    total: 2,
  })
  const [low, high] = interval(50, 100)
  assert(Math.abs(low - 0.404) < 0.001 && Math.abs(high - 0.596) < 0.001)

  const all = compareAll((m) => (m === 'rules' ? { ...result, note: '', updated: 0 } : null), ROWS)
  const text = markdown(all)
  assert.match(text, /Chưa đủ số liệu:\*\* .*VNPT SmartBot, VNPT GenAI/)
  assert.match(text, /\| VNPT GenAI \| Chưa đo \| — /)
  assert.match(csv(all), /intent,VNPT GenAI,Chưa đo,,,/)
  assert(csv(all).trim().split('\n').every((l, _, list) => l.split(',').length === list[0].split(',').length)) // prettier-ignore
})

test('Hỏi thêm dịch vụ chỉ khi luật chưa hiểu, và không gỡ được cảnh báo khẩn', () => {
  const rules = [
    { intent: 'urgent', got: 'urgent', status: 'ok' },
    { intent: 'urgent', got: 'unclear', status: 'none' },
    { intent: 'better', got: 'other', status: 'ok' },
    { intent: 'other', got: 'unclear', status: 'blank' },
  ]
  const helper = ['better', 'urgent', 'worse', 'urgent'].map((got) => ({ got }))
  assert.deepEqual(assisted(rules, helper), {
    asked: 2, right: 2, unclear: 1, wrong: 1, missedUrgent: 0, falseUrgent: 0, total: 4,
  }) // prettier-ignore
  assert.equal(assisted(rules, null).missedUrgent, 1)
})

test('Đường gọi thật chỉ hỏi SmartBot khi luật không nhận ra gì', async () => {
  const mew = 'Con mèo nhà bên kêu suốt'
  const near = 'Nguy tới nơi rồi con'
  const rows = [
    { set: 'intent', id: 'a', question: '', answer: mew, intent: 'other' },
    { set: 'intent', id: 'b', question: '', answer: 'Tôi đau ngực quá', intent: 'urgent' },
    { set: 'intent', id: 'c', question: '', answer: near, intent: 'urgent' },
  ]
  const of = (text) => ({ set: 'intent', input: inputOfText(text), raw: 'emergency' })
  // Nhãn khẩn cho chuyện thường ngày thì hỏi lại, cho lời kêu thì mở ca ưu tiên và hỏi lại.
  const out = await livePath(rows, { rows: [of(mew), of(near)] })
  assert.deepEqual(
    [out.total, out.urgent, out.asked, out.checked, out.doubted, out.rescued, out.missed],
    [3, 2, 2, 1, 1, 0, 1],
  )
  // Sau một lượt nói, câu khẩn nào cũng đã có ca cho bác sĩ.
  const first = await firstTurn(rows, { rows: [of(mew), of(near)] })
  assert.deepEqual(first.urgent, { now: 1, ask: 1, later: 0, asking: 0, none: 0 })
  assert.deepEqual(first.other, { now: 0, ask: 0 })
  // Câu chưa đo thì báo lỗi, không lặng lẽ tính là không có nhãn.
  await assert.rejects(livePath(rows, { rows: [] }), /Chưa đo SmartBot/)
})

test('Câu chuẩn hóa chỉ được đo thêm khi khác câu gốc', () => {
  const rows = [
    { set: 'x', id: '1', answer: 'Hổng có' },
    { set: 'x', id: '2', answer: 'Không có' },
  ]
  assert.deepEqual(cleanSamples(rows), [{ set: 'x_clean', id: '1', answer: 'Không có' }])
})

test('Kết quả trong kho khớp bộ câu hiện tại và không chứa câu nói', () => {
  const list = samples()
  const plain = plainSamples()
  assert.equal(plain.length, 300)
  assert.deepEqual(
    Object.keys(SETS).map((k) => list.filter((r) => r.set === k).length),
    [330, 300, 300],
  )
  const ids = new Set([...list, ...plain, ...botSamples()].map((r) => r.set + '/' + r.id))
  const long = [
    ...new Set([...list, ...botSamples()].map((r) => r.answer).filter((x) => x.length > 12)),
  ]
  for (const method of Object.keys(METHODS)) {
    const result = readResult(method)
    if (!result) continue
    for (const r of result.rows) {
      assert(ids.has(r.set + '/' + r.id), method)
      assert(r.got === 'unclear' || INTENTS.includes(r.got), method)
      assert(Object.keys(r).every((k) => 'set id input got status raw ms same code'.split(' ').includes(k))) // prettier-ignore
    }
  }
  const root = new URL('../benchmark/', import.meta.url)
  for (const name of [
    'REPORT.md',
    'comparison.csv',
    ...readdirSync(new URL('results/', root)).map((f) => 'results/' + f),
  ]) {
    // prettier-ignore
    const text = readFileSync(new URL(name, root), 'utf8')
    assert(!long.some((x) => text.includes(x)), name)
  }
})

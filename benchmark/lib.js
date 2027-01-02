// Phần dùng chung của bộ đo: cùng câu, cùng câu hỏi kèm, cùng 11 nhãn, lưu tiến độ sau từng câu.
// Tệp kết quả chỉ có mã câu và nhãn, không có câu nói.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { INTENTS } from '../ml/build-dataset.js'
import { evalSets } from '../ml/eval-sets.js'
import { normalizeSpeech } from '../src/clinical/speech-normalizer.js'

export { INTENTS }
export const SETS = {
  intent: 'Kiểm tra ý định độc lập',
  field: 'Thực địa, câu chữ',
  field_stt: 'Thực địa, qua VNPT Speech to Text',
}
export const METHODS = {
  rules: 'Rule-based',
  smartbot: 'VNPT SmartBot',
  genai: 'VNPT GenAI',
  phobert: 'PhoBERT',
  xlmr: 'XLM-RoBERTa',
}
// Chỉ ba bộ này được gửi đi. Đây là câu tự viết cho kiểm thử, không lấy từ người bệnh.
export const samples = () => evalSets().filter((r) => Object.hasOwn(SETS, r.set))
// Câu thực địa bỏ câu hỏi đi kèm, để so công bằng với SmartBot vốn không nhận câu hỏi.
export const PLAIN = 'field_plain'
export const plainSamples = () => evalSets().filter((r) => r.set === PLAIN)

// Bộ câu mới giai đoạn 16.3, khóa trước khi sửa mã. Chỉ dùng cho bộ luật và SmartBot.
export const FRESH = {
  fresh: 'Câu mới 16.3, câu chữ',
  fresh_stt: 'Câu mới 16.3, qua VNPT Speech to Text',
}
const data = (name) => JSON.parse(readFileSync(new URL('../datasets/' + name, import.meta.url)))
export function freshSamples() {
  const rows = data('fresh-192.json').map(({ id, question, text, expect, region }) => ({ set: 'fresh', id, question, answer: text, intent: expect, region })) // prettier-ignore
  const { heard } = data('fresh-192-heard.json')
  return [...rows, ...rows.map((r) => ({ ...r, set: 'fresh_stt', answer: heard[r.id] || '' }))]
}
// Bộ câu khẩn giai đoạn 16.4, khóa trước khi sửa luật. Một nửa là câu khẩn, còn lại là câu dễ báo nhầm.
export const LOCKED = {
  urgent: 'Câu khẩn 16.4, câu chữ',
  urgent_stt: 'Câu khẩn 16.4, qua VNPT Speech to Text',
}
export function lockedSamples() {
  const rows = data('urgent-150.json').map(({ id, question, text, expect, region }) => ({ set: 'urgent', id, question, answer: text, intent: expect, region })) // prettier-ignore
  const { heard } = data('urgent-150-heard.json')
  return [...rows, ...rows.map((r) => ({ ...r, set: 'urgent_stt', answer: heard[r.id] || '' }))]
}
// Bộ ngữ cảnh giai đoạn 16.5, khóa trước khi sửa mã: phủ định, chuyện cũ, người khác, giả định.
// Đáp án chỉ có khẩn hay không khẩn, nên chỉ dùng để đếm sót và báo nhầm.
export const CONTEXT = {
  context: 'Ngữ cảnh 16.5, câu chữ',
  context_stt: 'Ngữ cảnh 16.5, qua VNPT Speech to Text',
}
export function contextSamples() {
  const rows = data('context-120.json').map(({ id, question, text, expect, region }) => ({ set: 'context', id, question, answer: text, intent: expect, region })) // prettier-ignore
  const { heard } = data('context-120-heard.json')
  return [...rows, ...rows.map((r) => ({ ...r, set: 'context_stt', answer: heard[r.id] || '' }))]
}
// Bộ đánh giá độc lập 300 câu, viết và khóa sau khi huấn luyện xong bản 2.754 câu. Câu VNPT chưa nghe
// vì hết hạn mức thì chưa có trong bộ qua Speech to Text, không tính là sai.
export const HOLDOUT = {
  holdout: 'Độc lập 300 câu, câu chữ',
  holdout_stt: 'Độc lập 300 câu, qua VNPT Speech to Text',
}
export function holdoutSamples() {
  const rows = data('holdout-300.json').map(({ id, question, text, expect, region }) => ({ set: 'holdout', id, question, answer: text, intent: expect, region })) // prettier-ignore
  const { heard } = data('holdout-300-heard.json')
  return [
    ...rows,
    ...rows
      .filter((r) => r.id in heard)
      .map((r) => ({ ...r, set: 'holdout_stt', answer: heard[r.id] })),
  ]
}
// SmartBot trong cuộc gọi nhận câu đã chuẩn hóa, nên các câu bị đổi phải được đo riêng.
export const CLEAN = '_clean'
export const cleanSamples = (rows) =>
  rows
    .map((r) => ({
      ...r,
      set: r.set + CLEAN,
      answer: normalizeSpeech(r.answer).text,
      raw: r.answer,
    }))
    .filter((r) => r.answer !== r.raw)
    .map(({ raw, ...r }) => r)
export const botSamples = () => {
  const rows = [
    ...samples(),
    ...freshSamples(),
    ...lockedSamples(),
    ...contextSamples(),
    ...holdoutSamples(),
  ]
  return [...rows, ...cleanSamples(rows)]
}

const here = new URL('./results/', import.meta.url)
const hash = (...parts) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 12)
export const inputOfText = (text) => hash(text)
export const fileOf = (method, folder = here) => new URL(method + '.json', folder)
export function readResult(method, folder = here) {
  const file = fileOf(method, folder)
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
}
export function writeResult(method, data, folder = here) {
  mkdirSync(folder, { recursive: true })
  const file = fileOf(method, folder)
  const temp = new URL(method + '.json.tmp', folder)
  // Ghi ra tệp tạm rồi đổi tên, để tắt máy giữa chừng không làm hỏng tiến độ.
  writeFileSync(temp, JSON.stringify(data, null, 1) + '\n')
  renameSync(temp, file)
}
// Dừng hẳn thay vì thử lại: gọi tiếp cũng hỏng, hoặc chỉ tốn thêm hạn mức.
const STOP = { quota: 'hết hạn mức', auth: 'khóa bị từ chối', expired: 'khóa hết hạn' }
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

// call nhận một câu, trả về { got, raw } với got là nhãn hoặc null khi dịch vụ không chọn được nhãn.
export async function measureAll({
  method,
  call,
  rows = samples(),
  supported = INTENTS,
  note = '',
  // Dịch vụ chỉ nhận lời đáp thì câu hỏi khác nhau vẫn là cùng một lần gọi.
  inputOf = (r) => [r.question, r.answer],
  parallel = 1,
  limit = Infinity,
  tries = 3,
  pause = 1000,
  fresh = false,
  folder,
  log = console.log,
}) {
  const before = fresh ? null : readResult(method, folder)
  // Câu đã xong được dùng lại khi nội dung gửi đi và cách đo không đổi. Câu lỗi được đo lại.
  const kept = new Map(
    (before?.note === note ? before.rows : [])
      .filter((r) => r.status !== 'error')
      .map((r) => [r.set + '/' + r.id, r]),
  )
  const keyed = rows.map((r) => ({ ...r, input: hash(...inputOf(r)) }))
  const done = new Map()
  const byInput = new Map()
  for (const r of keyed) {
    const old = kept.get(r.set + '/' + r.id)
    if (old?.input !== r.input) continue
    done.set(r, old)
    if (old.status !== 'blank') byInput.set(r.input, old)
  }
  const save = (state) => {
    const list = keyed.filter((r) => done.has(r)).map((r) => done.get(r))
    writeResult(method, { method, name: METHODS[method] || method, state, note, supported, total: rows.length, updated: new Date().toISOString(), rows: list }, folder) // prettier-ignore
  }
  const put = (r, result) => {
    done.set(r, { set: r.set, id: r.id, input: r.input, ...result })
    if (!['blank', 'error'].includes(result.status)) byInput.set(r.input, done.get(r))
    save('running')
  }
  const queue = []
  const asked = new Set()
  const twins = []
  for (const r of keyed) {
    if (done.has(r)) continue
    // Speech to Text không nghe ra chữ nào thì không phương pháp nào được đoán.
    if (!r.answer) put(r, { got: 'unclear', status: 'blank', ms: null })
    else if (byInput.has(r.input) || asked.has(r.input)) twins.push(r)
    else {
      asked.add(r.input)
      queue.push(r)
    }
  }
  log(
    `${METHODS[method] || method}: đã có ${done.size}/${rows.length} câu, cần đo ${queue.length} câu.`,
  )
  let stopped = null
  let used = 0
  async function one(r) {
    for (let i = 1; ; i++) {
      const from = performance.now()
      try {
        const { got, raw } = await call(r)
        const ms = Math.round((performance.now() - from) * 100) / 100
        if (got && !INTENTS.includes(got)) throw Error('Nhãn lạ: ' + got)
        return put(r, { got: got || 'unclear', status: got ? 'ok' : 'none', ...(raw ? { raw } : {}), ms }) // prettier-ignore
      } catch (e) {
        const code = e.code || (e.name === 'TimeoutError' ? 'timeout' : 'error')
        if (STOP[code]) return void (stopped ??= code)
        if (i >= tries) return put(r, { got: 'unclear', status: 'error', code: String(code), ms: null }) // prettier-ignore
        await wait(pause * 2 ** (i - 1))
      }
    }
  }
  const worker = async () => {
    while (!stopped && queue.length && used < limit) {
      used++
      await one(queue.shift())
      if (used % 50 === 0) log(`  ${done.size}/${rows.length}`)
    }
  }
  await Promise.all(Array.from({ length: parallel }, worker))
  // Câu trùng nội dung dùng lại kết quả, không gọi thêm và không tính vào độ trễ.
  for (const r of twins) {
    const same = byInput.get(r.input)
    if (same) done.set(r, { ...same, set: r.set, id: r.id, ms: null, same: true })
  }
  const errors = [...done.values()].filter((r) => r.status === 'error').length
  const state = stopped || (done.size < rows.length ? 'partial' : errors ? 'errors' : 'done')
  save(state)
  if (stopped) log(`Dừng vì ${STOP[stopped]}. Đã lưu ${done.size}/${rows.length} câu, chạy lại lệnh này để đo tiếp.`) // prettier-ignore
  else log(`Đã lưu ${done.size}/${rows.length} câu${errors ? `, ${errors} câu lỗi sẽ được đo lại ở lần chạy sau` : ''}.`) // prettier-ignore
  return { state, done: done.size, used, errors }
}
export function options(argv = process.argv.slice(2)) {
  const limit = argv.find((a) => a.startsWith('--limit='))
  const n = limit ? Number(limit.split('=')[1]) : Infinity
  if (!(n > 0)) throw Error('--limit phải là số lớn hơn 0.')
  return { limit: n, fresh: argv.includes('--fresh') }
}

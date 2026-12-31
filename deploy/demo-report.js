// Demo tổng hợp cho bác sĩ: một tháng gọi và đo của một người bệnh chạy qua đúng bộ hội thoại thật.
// Cuộc gọi hôm nay do người xem tự gọi để thấy báo cáo đổi theo. Dùng kho riêng.
import { mkdirSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { writeSummary } from '../src/clinical/report.js'
import { chat } from '../src/assistant.js'
import { openDemo } from './demo-memory.js'

const DAY = 86400000
export const REPORT_PATIENT = 12
const DOCTOR = { sub: 'Bác sĩ trực', role: 'doctor' }
const CALM = {
  symptom: 'Hết rồi cháu ạ.',
  dose: 'Bác uống rồi.',
  end: 'Không ạ.',
}
// Ngày tính từ hôm nay, số đo của máy đo tại nhà, và lời kể. `null` là không nghe máy.
export const MONTH = [
  [-27, [131, 80], CALM],
  [-24, [133, 82], CALM],
  [-20, [130, 81], CALM],
  [-17, [134, 82], null],
  [-13, [132, 81], CALM],
  [-11, [134, 83], CALM],
  [-9, [133, 82], CALM],
  [-7, [135, 84], CALM],
  [-6, [142, 88], CALM],
  [-5, null, null],
  [-4, [146, 91], { ...CALM, other: 'Hôm nay bác hơi chóng mặt.' }],
  [
    -3,
    [148, 92],
    {
      ...CALM,
      symptom: 'Đỡ rồi cháu.',
      dose: 'Hôm nay bác quên uống thuốc.',
    },
  ],
  [
    -2,
    [149, 94],
    {
      ...CALM,
      symptom: 'Bác vẫn còn chóng mặt.',
      dose: 'Sáng nay bác lại quên uống thuốc.',
    },
  ],
  [-1, [155, 95], null],
]
// Chọn câu trả lời theo điều trợ lý vừa hỏi.
export function answer(question, told) {
  if (/uống thuốc theo đơn/.test(question)) return told.dose
  if (/khó chịu gì khác|gì nữa không/.test(question)) return told.end
  if (/còn thấy .* không/.test(question)) return told.symptom
  if (told.other) return told.other
  if (/huyết áp.*bao nhiêu/.test(question)) return 'Bác chưa đo cháu ạ.'
  if (/còn đủ/.test(question)) return 'Còn đủ cháu ạ.'
  return 'Bác vẫn khỏe.'
}
export async function playDay(store, clock, person, told) {
  let call = store.start(person)
  if (!told) return store.noAnswer(call.id)
  // Như máy chủ thật: phân loại câu trả lời trước rồi mới ghi vào cuộc gọi.
  const say = async (text) => {
    clock.now += 20000
    const decision =
      call.phase === 'verify' ? null : await chat(call, store.profile(person), text, null)
    call = store.respond(call.id, text, call.turns.length, null, decision)
  }
  await say(String(store.profile(person).year))
  for (let i = 0; i < 8 && call.phase !== 'done' && call.phase !== 'case'; i++)
    await say(answer(call.turns.at(-1).text, told))
  return call
}
export async function saveNow(store, clock, person = REPORT_PATIENT) {
  const draft = createViews(store.db, () => clock.now).reportDraft(person)
  const { savedId, sign, timeline, chart, ...data } = draft
  if (savedId) return { id: savedId }
  const { mode, summary } = await writeSummary(data)
  return store.saveReport(person, { sign, mode, data: { ...data, summary } }, DOCTOR)
}
export async function prepareReport(path, now = Date.now()) {
  // 8 giờ sáng giờ Việt Nam của từng ngày.
  const morning = Math.floor((now + 7 * 3600000) / DAY) * DAY + 3600000
  const clock = { now }
  const store = createStore(path, true, () => clock.now)
  // Hồ sơ mẫu có sẵn số đo và cuộc gọi. Bỏ đi để một tháng này là toàn bộ câu chuyện.
  for (const table of ['readings', 'calls', 'cases'])
    store.db.prepare(`DELETE FROM ${table} WHERE person=?`).run(REPORT_PATIENT)
  const calls = []
  for (const [day, bp, told] of MONTH) {
    clock.now = morning + day * DAY
    if (bp) store.ingestDeviceReading({ person: REPORT_PATIENT, sys: bp[0], dia: bp[1] })
    clock.now += 1800000
    const call = await playDay(store, clock, REPORT_PATIENT, told)
    calls.push({ day, id: call.id, call: store.getCall(call.id) })
    // Tuần trước bác sĩ đã xem và xác nhận một bản, để hồ sơ có lịch sử báo cáo.
    if (day === -7) {
      clock.now += 3600000
      const { id } = await saveNow(store, clock)
      store.reviewReport(REPORT_PATIENT, { id, action: 'confirm' }, DOCTOR)
    }
  }
  // Danh sách ưu tiên của sáng hôm qua, để so với hôm nay.
  clock.now = morning - DAY - 7200000
  store.saveBriefing(createViews(store.db, () => clock.now).briefing())
  store.db.close()
  return calls
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = fileURLToPath(new URL('../data/demo-bao-cao.sqlite', import.meta.url))
  mkdirSync(dirname(path), { recursive: true })
  for (const end of ['', '-wal', '-shm']) rmSync(path + end, { force: true })
  const calls = await prepareReport(path)
  for (const { day, call } of calls.slice(-6))
    console.log(
      `\n— ${-day} ngày trước, cuộc gọi #${call.id}\n` +
        (call.phase === 'missed'
          ? 'Không nghe máy.'
          : call.turns
              .filter((t) => !t.text.startsWith('[Đã ẩn'))
              .map((t) => (t.by === 'bot' ? 'AI:   ' : 'Bác:  ') + t.text)
              .join('\n')),
    )
  const PORT = process.env.PORT || '3221'
  console.log(`
— Hôm nay
1. Bác sĩ mở báo cáo đầu ngày:  http://localhost:${PORT}/doctor
2. Gọi cho người bệnh:          http://localhost:${PORT}/patient?person=${REPORT_PATIENT}
Nhấn Ctrl+C để dừng.\n`)
  openDemo(path, PORT)
}

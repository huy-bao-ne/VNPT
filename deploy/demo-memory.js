// Demo trí nhớ AI: hai cuộc gọi của hôm kia và hôm qua chạy qua đúng bộ hội thoại thật,
// cuộc gọi thứ ba do người xem tự gọi trên trình duyệt. Dùng kho riêng, không đụng kho đang chạy.
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createStore } from '../src/store.js'

const DAY = 86400000
export const PATIENT = 9
export const INSTRUCTION = 'Bác có đo huyết áp trước khi ăn sáng không ạ?'
export const VISITS = [
  ['Hôm nay bác hơi chóng mặt, sáng nay bác quên uống thuốc.'],
  [
    'Đỡ nhiều rồi cháu.',
    'Bác uống rồi.',
    'Có, sáng nào bác cũng đo.',
    'Còn đủ cháu ạ.',
    'Không ạ.',
  ],
  ['Hết hẳn rồi cháu.', 'Bác uống rồi.', 'Có cháu ạ.', '128/80', 'Không ạ.'],
]

// Mỗi lượt trả lời cách nhau 20 giây. Trả về cuộc gọi sau khi trợ lý kết thúc.
export function playVisit(store, clock, person, lines) {
  let call = store.start(person)
  for (const text of [String(store.profile(person).year), ...lines]) {
    clock.now += 20000
    call = store.respond(call.id, text, call.turns.length)
  }
  return call
}
export function transcript(call) {
  return call.turns
    .filter((t) => !t.text.startsWith('[Đã ẩn'))
    .map((t) => (t.by === 'bot' ? 'AI:   ' : 'Bác:  ') + t.text)
    .join('\n')
}
// Dựng hai ngày đầu, để lại ngày thứ ba cho người xem.
export function prepareDemo(path, now = Date.now()) {
  // 8 giờ sáng của hôm kia và hôm qua, giờ Việt Nam.
  const morning = Math.floor((now + 7 * 3600000) / DAY) * DAY + 3600000
  const clock = { now: morning - 2 * DAY }
  const store = createStore(path, true, () => clock.now)
  const calls = []
  for (const [i, lines] of VISITS.slice(0, 2).entries()) {
    clock.now = morning - (2 - i) * DAY
    calls.push(playVisit(store, clock, PATIENT, lines))
    if (i === 0)
      store.editMemory(PATIENT, { action: 'add', kind: 'instruction', text: INSTRUCTION })
  }
  store.db.close()
  return calls
}

// Mở máy chủ trên kho của bản demo, tắt cùng lúc với lệnh này.
export function openDemo(path, PORT) {
  const server = spawn(process.execPath, ['server.js'], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: { ...process.env, PORT, CARELOOP_DB: path, DATABASE_URL: '', REDIS_URL: '' },
    stdio: 'inherit',
  })
  server.on('exit', (code) => process.exit(code ?? 0))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const path = root + 'data/demo-tri-nho.sqlite'
  mkdirSync(dirname(path), { recursive: true })
  for (const end of ['', '-wal', '-shm']) rmSync(path + end, { force: true })
  const calls = prepareDemo(path)
  calls.forEach((c, i) =>
    console.log(`\n— ${['Hôm kia', 'Hôm qua'][i]}, cuộc gọi #${c.id}\n${transcript(c)}`),
  )
  const PORT = process.env.PORT || '3220'
  console.log(`
— Hôm nay, đến lượt bạn gọi
Điện thoại của bác: http://localhost:${PORT}/patient?person=${PATIENT}
Màn hình bác sĩ:    http://localhost:${PORT}/doctor
Nhấn Ctrl+C để dừng.\n`)
  openDemo(path, PORT)
}

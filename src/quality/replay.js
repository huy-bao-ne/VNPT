// Chạy lại từng câu qua cuộc gọi thật của hệ thống trong một kho tạm trên bộ nhớ,
// để biết trợ lý có đáp đúng sau khi đã hiểu ý hay không. Không đụng dữ liệu đang chạy.
import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import { namesSymptom } from '../clinical/meaning.js'
import { createStore } from '../store.js'
import { fixHeard } from '../voice.js'
import { grade } from './grade.js'

const DAY = 86400000
// Mỗi câu dùng một hồ sơ giả mới để câu trước không ảnh hưởng câu sau.
const PROFILE = {
  year: 1955,
  sex: 'Nữ',
  protocol: 'THA-v2.1',
  med: 'Amlodipin',
  daily: 1,
  dispensed: 30,
  days: 28,
}
const ACTOR = { sub: 'Kiểm thử', role: 'doctor' }
// Câu trợ lý phải đáp khi hiểu đúng, theo câu đang hỏi.
const REPLY = {
  symptom: { deny: /đã hết chóng mặt/, better: /đã đỡ/, same: /bác sĩ theo dõi|vẫn vậy/ },
  medicine: { confirm: /cảm ơn bác/, not_done: /cháu ghi nhận ạ/, unsure: /đừng tự uống thêm/ },
}
// Tên chỉ được có chữ và không được trùng nên đánh số bằng chữ cái.
const letters = (n) =>
  n ? letters(Math.floor((n - 1) / 26)) + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[(n - 1) % 26] : ''
export function createReplay() {
  let count = 0
  let now = Date.parse('2026-01-05T08:00:00+07:00')
  const store = createStore(':memory:', true, () => now)
  const say = (c, text) => store.respond(c.id, text, c.turns.length)
  const begin = (id) => say(store.start(id), String(PROFILE.year))
  return {
    close: () => store.db.close(),
    // true: đáp đúng, false: đáp sai, undefined: câu kể tự do nên không chấm phần này.
    check(row, text) {
      if (!text || ['other', 'worse'].includes(row.expect)) return undefined
      const { id } = store.createPerson(
        { ...PROFILE, name: 'Người Thử ' + letters(++count) },
        ACTOR,
      )
      say(begin(id), 'Bác hơi chóng mặt.')
      now += DAY
      let call = begin(id)
      const kind = ['deny', 'better', 'same'].includes(row.expect) ? 'symptom' : 'medicine'
      if (kind === 'medicine') call = say(call, 'Đỡ rồi con')
      const out = say(call, text)
      const last = out.turns.at(-1)
      if (row.expect === 'urgent') return out.phase === 'case' && out.priority === 0
      if (row.expect === 'pause') return Boolean(last.waiting)
      if (row.expect === 'repeat') return /hỏi lại/.test(last.text)
      // Nhắc tới triệu chứng khác thì được hỏi thêm, miễn không ghi nhầm là đã hết chóng mặt.
      if (namesSymptom(text) && !/chóng mặt/i.test(text)) return !REPLY.symptom.deny.test(last.text)
      return REPLY[kind][row.expect].test(last.text)
    },
  }
}
export function gradeAll(rows) {
  const replay = createReplay()
  try {
    return rows.map(({ row, heard }) => {
      const plain = grade(row, heard)
      if (!plain.right) return plain
      return grade(row, heard, replay.check(row, heard === undefined ? row.text : fixHeard(heard)))
    })
  } finally {
    replay.close()
  }
}
if (!isMainThread && workerData?.quality) parentPort.postMessage(gradeAll(workerData.rows))

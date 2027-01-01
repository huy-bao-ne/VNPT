import { createStore } from './store.js'
import { generateAnswer } from './knowledge.js'
import { parentPort, workerData } from 'node:worker_threads'
export async function runDemo(i) {
  let now = Date.now()
  const s = createStore(':memory:', true, () => now)
  const id = i === 1 ? 20 : 9
  const p = s.profile(id),
    steps = ['Hồ sơ mẫu NB-' + id + ' · ' + p.name]
  const result = (ok, actual) => ({ ok: Boolean(ok), actual, steps })
  try {
    if (i === 9 || i === 12) {
      let fault = false
      const r = await generateAnswer(
        'Tiểu đường có triệu chứng gì?',
        i === 12
          ? async () => {
              fault = true
              throw Error('timeout')
            }
          : undefined,
      )
      steps.push(fault ? 'Đã tiêm lỗi timeout vào hàm sinh câu trả lời' : 'Tra cứu bằng kho cục bộ')
      return result(
        r.source && r.mode === 'local' && (i === 9 || fault),
        r.mode + ' · ' + r.source?.topic + ' · ' + r.answer,
      )
    }
    let c = s.start(id)
    const say = (t) => {
      now += 1000
      c = s.respond(c.id, t, c.turns.length)
      steps.push('Người bệnh · ' + t, 'CareLoop · ' + c.turns.at(-1).text)
    }
    const verify = () => {
      c = s.respond(c.id, String(p.year), c.turns.length)
      steps.push(c.turns.at(-1).text)
    }
    if (i === 3 || i === 4) {
      c = s.noAnswer(c.id)
      steps.push('Cuộc gọi #' + c.id + ' · ' + c.phase)
      if (i === 3) return result(c.phase === 'missed', c.phase)
      c = s.start(id, null, c.id)
      const required = c.phase === 'verify'
      verify()
      return result(required && c.phase === 'ask', 'Xác minh lại · ' + c.phase)
    }
    verify()
    const lines = {
      1: 'Bác vẫn khỏe.',
      2: 'Sáng nay bác quên uống thuốc.',
      5: 'Bác hơi chóng mặt.',
      6: 'Bác thấy nặng hơn hôm qua',
      10: 'Hôm nay bác hơi chóng mặt, sáng nay bác quên uống thuốc.',
    }
    say(lines[i] || 'Bác đang thấy đau ngực, khó thở quá cháu ơi...')
    if (i === 1 && c.phase !== 'done') say('Không cần gì')
    const level = () => s.db.prepare('SELECT level FROM risk_state WHERE person=?').get(id)?.level
    if (i === 1)
      return result(level() === 'stable' && c.phase === 'done', level() + ' · ' + c.phase)
    if (i === 2) {
      const row = s.db
        .prepare("SELECT text,status FROM patient_memory WHERE person=? AND topic='adherence'")
        .get(id)
      return result(row?.status === 'open', row?.text || c.phase)
    }
    if (i === 10) {
      now += 86400000
      c = s.start(id)
      verify()
      return result(/chóng mặt/i.test(c.turns.at(-1).text), c.turns.at(-1).text)
    }
    if (i === 5) return result(['watch', 'act'].includes(level()), level() + ' · ' + c.phase)
    const item = c.caseId && s.getCase(c.caseId)
    if (i === 6 || i === 7)
      return result(
        item && item.priority <= (i === 7 ? 0 : 1),
        (item?.issue || c.phase) + ' · ' + level(),
      )
    if (i === 8) {
      s.signal(c.id, { kind: 'beat', mic: 'on' })
      now += 6000
      steps.push(s.signal(c.id, { kind: 'ask', mic: 'on' }).status)
      now += 8000
      const state = s.signal(c.id, { kind: 'lost', mic: 'on' })
      return result(state.status === 'lost' && item?.priority === 0, state.status + ' · ' + level())
    }
    s.take(item.id)
    steps.push('Tiếp nhận · ' + s.getCase(item.id).status)
    s.close(item.id, 'Đã hỗ trợ và chuyển khám trong buổi thử.')
    const status = s.getCase(item.id).status
    return result(status === 'closed', status)
  } finally {
    s.db.close()
  }
}
if (workerData?.clinicalDemo) parentPort.postMessage(await runDemo(workerData.clinicalDemo))

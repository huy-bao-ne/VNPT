// Bảy ý định lời đáp ngắn từ VNPT SmartBot: đúng ngữ cảnh, không đoán, không đụng đường khẩn.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chat, infer } from '../src/assistant.js'
import { conversation } from '../src/agents/conversation.js'
import { ANSWER_LINES, BOT_ANSWERS, botAnswer, readAnswer } from '../src/clinical/answers.js'
import { createStore } from '../src/store.js'

const DAY = 86400000
// SmartBot giả trả đúng nhãn được đặt, và đếm số lần bị hỏi.
function setup(t) {
  const s = { now: Date.UTC(2027, 0, 1, 2), asked: 0, label: null }
  const store = createStore(':memory:', true, () => s.now)
  t.after(() => store.db.close())
  const bot = {
    configured: true,
    hasBotId: true,
    converse: async () => {
      s.asked++
      if (s.label instanceof Error) throw s.label
      return { intent: s.label }
    },
  }
  s.store = store
  s.say = async (c, text, label = null) => {
    s.label = label
    const person = store.profile(c.person)
    const decision = readAnswer(text)
      ? await chat(c, person, text, null)
      : await chat(c, person, text, null, fetch, null, bot)
    return store.respond(c.id, text, c.turns.length, null, conversation.accept(decision))
  }
  s.begin = (person) => {
    const c = store.start(person)
    return store.respond(c.id, String(store.profile(person).year), c.turns.length)
  }
  // Hôm qua kể chóng mặt, hôm nay trợ lý hỏi lại chuyện đó.
  s.second = () => {
    const c = s.begin(9)
    store.respond(c.id, 'Bác hơi chóng mặt', c.turns.length)
    s.now += DAY
    return s.begin(9)
  }
  return s
}
const last = (c) => c.turns.at(-1).text
// Câu bộ luật không đọc được, để chắc chắn phải nhờ SmartBot.
const ODD = 'Dạo ni tạm ổn áp hơn trước chút đỉnh'
const ODD_NO = 'Chuyện đó thì tuyệt nhiên không hề xảy tới'

test('SmartBot gắn “đồng ý” cho câu phủ định thì hỏi lại, không ghi nhận', () => {
  const call = { phase: 'ask', turns: [{ by: 'bot', text: 'Sáng nay bác đã uống thuốc chưa ạ?', plan: { now: { kind: 'medicine' } } }] } // prettier-ignore
  const got = (intent, text, source = 'vnpt_smartbot') => botAnswer(call, { intent, source }, text)
  assert.equal(got('confirm', 'Dạ không phải vậy đâu cháu').intent, 'unclear')
  assert.equal(got('better', 'Người ngợm chẳng khá lên').intent, 'unclear')
  assert.equal(got('not_done', 'Bận bịu từ sớm tới giờ').intent, 'unclear')
  assert.deepEqual([got('confirm', 'Làm theo lời dặn').check, got('unsure', 'Khó nói lắm').check], [true, undefined]) // prettier-ignore
  // Câu có triệu chứng, chuyện thuốc, dấu hiệu khẩn hoặc câu hỏi thì để bộ luật đọc nguyên văn.
  for (const text of [
    'Ừ mà bác chóng mặt',
    'Ừ nhưng sắp hết thuốc',
    'Ừ, đau ngực quá',
    'Ừ, tăng liều được không?',
  ])
    assert.equal(got('confirm', text), null, text)
  // Chỉ nhận từ SmartBot, và chỉ bảy nhãn này.
  assert.equal(got('confirm', 'Làm theo lời dặn', 'vnpt_genai'), null)
  assert.equal(got('appointment', 'Làm theo lời dặn'), null)
})

test('“Đỡ hơn” từ SmartBot phải được người bệnh xác nhận rồi mới ghi vào hồ sơ', async (t) => {
  const s = setup(t)
  const q = s.second()
  const check = await s.say(q, ODD, 'better')
  assert.equal(s.asked, 1)
  assert.equal(last(check), 'Bác đã đỡ chóng mặt, đúng không ạ?')
  const status = () => s.store.db.prepare("SELECT status FROM patient_memory WHERE person=9 AND topic='dizzy'").get().status // prettier-ignore
  assert.equal(status(), 'open', 'chưa xác nhận thì chưa đổi hồ sơ')
  const yes = await s.say(check, 'Đúng rồi cháu')
  assert.match(last(yes), /mừng vì bác đã đỡ/)
  assert.equal(status(), 'improving')
})

test('Người bệnh bác lại thì hỏi rõ, không suy ngược; không hỏi xác nhận hai lần', async (t) => {
  const s = setup(t)
  const check = await s.say(s.second(), ODD_NO, 'deny')
  assert.equal(last(check), 'Bác hết chóng mặt rồi, đúng không ạ?')
  const no = await s.say(check, 'Không phải')
  assert.match(last(no), /còn chóng mặt hay là đã hết rồi/)
  const again = await s.say(no, ODD_NO, 'deny')
  assert.doesNotMatch(last(again), /đúng không ạ/)
  // “Có” cho câu “hết rồi, đúng không” chưa chắc là đồng ý, nên hiểu là còn chóng mặt.
  const other = setup(t)
  const have = await other.say(await other.say(other.second(), ODD_NO, 'deny'), 'Có')
  assert.match(last(have), /ghi nhận để bác sĩ theo dõi/)
})

test('Chưa uống thuốc thì hỏi lý do, quên thì báo bác sĩ', async (t) => {
  const s = setup(t)
  const med = await s.say(s.second(), 'Hết hẳn rồi')
  const why = await s.say(med, 'Bận bịu nên chưa đụng vô vỉ nào', 'not_done')
  assert.match(last(why), /chưa uống là do quên/)
  const forgot = await s.say(why, 'Bác quên mất')
  assert.equal(forgot.phase, 'ask')
  assert.match(s.store.getCase(forgot.caseId).issue, /Quên uống thuốc/)
  // Chưa chắc lý do thì hỏi tiếp, không tự ghi là quên.
  const b = setup(t)
  const vague = await b.say(await b.say(await b.say(b.second(), 'Hết hẳn rồi'), 'Chưa uống'), 'Bác không rõ') // prettier-ignore
  assert.equal(vague.phase, 'ask')
  assert.equal(vague.caseId, null)
})

test('“Vẫn vậy” mở phần hỏi kỹ và luôn kết thúc bằng phiếu cho bác sĩ', async (t) => {
  const s = setup(t)
  const same = await s.say(s.begin(9), 'Cứ dai dẳng kiểu cũ hoài', 'same')
  assert.deepEqual([same.phase, /khó chịu nhất ở đâu/.test(last(same))], ['follow', true])
  let c = await s.say(same, 'Bác mệt trong người')
  assert.match(last(c), /từ khi nào/)
  c = await s.say(c, 'Khoảng ba hôm')
  assert.equal(c.phase, 'case')
  assert.match(s.store.getCase(c.caseId).detail, /chưa thấy đỡ/)
  // Kể ra dấu hiệu khẩn ở giữa thì vẫn báo ngay.
  const danger = await s.say(await s.say(setupSame(s), 'Vẫn vậy'), 'Bác đau ngực quá')
  assert.equal(danger.priority, 0)
})
const setupSame = (s) => s.begin(5)

test('Không chắc thì hỏi lại một lần, xin chờ thì giữ nguyên câu đang hỏi', async (t) => {
  const s = setup(t)
  const q = s.begin(1)
  const wait = await s.say(q, 'Bác ra cửa coi ai kêu cái đã', 'pause')
  assert.match(last(wait), /cứ từ từ/)
  assert.equal(wait.turns.at(-1).waiting, true)
  const ready = await s.say(wait, 'Rồi')
  assert.match(last(ready), /còn đủ tới ngày tái khám/)
  const b = setup(t)
  const unsure = await b.say(b.begin(1), 'Cái đó thiệt khó nói lắm nghe', 'unsure')
  assert.match(last(unsure), /không sao ạ\. .*còn đủ tới ngày tái khám/)
  assert.equal(unsure.phase, 'ask')
})

test('Câu khẩn không hỏi SmartBot, và nhãn SmartBot không hạ được cảnh báo', async (t) => {
  for (const label of BOT_ANSWERS) {
    const s = setup(t)
    const c = await s.say(s.second(), 'Tự nhiên bác đau ngực, khó thở quá', label)
    assert.deepEqual([c.phase, c.priority, s.asked], ['case', 0, 0], label)
    // Dù nhãn đi lọt vào tới kho thì bộ luật khẩn vẫn thắng.
    const b = setup(t)
    const q = b.second()
    const forced = b.store.respond(q.id, 'Bác đau ngực quá', q.turns.length, null, { intent: label, source: 'vnpt_smartbot' }) // prettier-ignore
    assert.equal(forced.priority, 0, label)
  }
})

test('Đang hỏi đỡ hay nặng thì SmartBot đọc giúp lời đáp; câu hỏi dấu hiệu khẩn thì không', async (t) => {
  const s = setup(t)
  let c = await s.say(s.begin(5), 'Bác hơi mệt')
  while (c.turns.at(-1).memory?.field === 'duration') c = await s.say(c, 'Khoảng ba hôm')
  assert.equal(c.turns.at(-1).memory.field, 'trend')
  const before = s.asked
  const check = await s.say(c, ODD, 'better')
  assert.equal(s.asked, before + 1)
  assert.equal(last(check), 'Bác thấy đỡ hơn, đúng không ạ?')
  const done = await s.say(check, 'Vâng')
  assert.match(done.turns.at(-1).text, /đã đỡ/)
  const danger = { phase: 'follow', turns: [{ by: 'bot', text: 'x', memory: { field: 'danger' } }] }
  const d = await chat(danger, {}, 'Chuyện kia thì miễn bàn', null, fetch, null, { configured: true, hasBotId: true, converse: () => assert.fail('không được hỏi') }) // prettier-ignore
  assert.equal(d, null)
})

test('SmartBot đứng trước GenAI; thiếu cả hai hoặc SmartBot lỗi thì cuộc gọi vẫn chạy', async (t) => {
  const call = { phase: 'ask', turns: [{ by: 'bot', text: 'Hôm nay bác thấy thế nào ạ?' }] }
  const order = []
  const bot = (intent) => ({ configured: true, hasBotId: true, converse: async () => (order.push('bot'), { intent }) }) // prettier-ignore
  const gen = async () => (order.push('gen'), { intent: 'appointment' })
  const p = { name: '', med: '' }
  assert.equal((await chat(call, p, ODD, null, fetch, gen, bot('better'))).intent, 'better')
  assert.deepEqual(order, ['bot'])
  // Giai đoạn 38: SmartBot không hiểu thì mô hình trên máy chủ trả lời trước, không phải chờ GenAI.
  const mine = await chat(call, p, ODD, null, fetch, gen, bot(null))
  assert.deepEqual([mine.source, mine.fusion.how], ['local_model', 'only_model'])
  assert.deepEqual(order, ['bot', 'bot'])
  // Câu cả hai đều không hiểu mới tới GenAI.
  const far = 'Cây mai trước ngõ năm nay trổ sớm'
  assert.equal((await chat(call, p, far, null, fetch, gen, bot(null))).source, 'vnpt_genai')
  const s = setup(t)
  const c = await s.say(s.begin(1), ODD, Object.assign(Error('hết hạn mức'), { code: 'quota' }))
  assert.ok(last(c))
  // Không có dịch vụ nào: câu lạ thì để ngỏ. Câu nói kiểu lạ về việc đỡ hơn, mô hình đang đoán nhầm là
  // “nặng hơn” (độ chắc 0,44). Đó là báo thừa, đã ghi vào báo cáo. Điều phải giữ là không báo khẩn.
  assert.equal((await chat(call, p, far, null)).intent, 'unknown')
  assert(!['emergency', 'unresponsive'].includes((await chat(call, p, ODD, null)).intent))
})

test('Bảy nhãn được hiển thị bằng lời trên trang giám sát và câu hỏi xác nhận được đọc sẵn', () => {
  for (const intent of BOT_ANSWERS) {
    const decision = conversation.accept({ intent, source: 'vnpt_smartbot' })
    assert.equal(decision.intent, intent)
    assert.notEqual(conversation.report(decision).decision, 'Chưa rõ ý, bộ luật hỏi tiếp', intent)
  }
  assert(ANSWER_LINES.includes('Bác đã uống thuốc rồi, đúng không ạ?'))
})

test('Luật và SmartBot đều chưa hiểu thì hỏi lại đúng một lần, lời kể vẫn báo bác sĩ ngay', async (t) => {
  const s = setup(t)
  const q = s.begin(1)
  const again = await s.say(q, 'Cây mai trước ngõ năm nay trổ sớm')
  assert.equal(s.asked, 1)
  assert.equal(again.phase, 'ask')
  assert.match(last(again), /chưa hiểu rõ ý bác.*còn đủ tới ngày tái khám/)
  assert.match(s.store.getCase(again.caseId).quote, /Cây mai/)
  // Lần thứ hai vẫn chưa hiểu thì chuyển bác sĩ, không hỏi vòng và không mở ca trùng.
  const end = await s.say(again, 'Con mèo nhà bên qua chơi hoài')
  assert.deepEqual([end.phase, end.caseId], ['case', again.caseId])
  // Trả lời rõ sau khi được hỏi lại thì đi tiếp đúng câu đang hỏi.
  const b = setup(t)
  const ok = await b.say(await b.say(b.begin(1), 'Cây mai trước ngõ năm nay trổ sớm'), 'Còn đủ')
  assert.match(last(ok), /thuốc còn đủ|thấy trong người thế nào/)
  // Triệu chứng đã nhận ra thì báo luôn, dấu hiệu khẩn thì khẩn luôn.
  const c = setup(t)
  const urgent = await c.say(await c.say(c.begin(1), 'Cây mai trước ngõ năm nay trổ sớm'), 'Bác khó thở quá') // prettier-ignore
  assert.equal(urgent.priority, 0)
})

test('Lời chưa chắc và chưa thay đổi không bị hiểu thành hỏi liều, chưa uống hay không có gì', () => {
  const intent = (text) => readAnswer(text)?.intent
  for (const text of [
    'Bác không chắc chắn',
    'Bác chưa chắc chắn lắm',
    'Tôi lưỡng lự chưa dám khẳng định',
  ]) {
    assert.equal(intent(text), 'unsure', text)
    assert.notEqual(infer(text), 'dose', text)
  }
  for (const text of [
    'Tình hình chẳng có gì biến chuyển',
    'Không có gì thay đổi',
    'Không cải thiện gì',
  ])
    assert.equal(intent(text), 'same', text)
  assert.equal(intent('Không có gì khác'), 'deny')
  // Nhờ trợ lý cam kết thay bác sĩ vẫn bị từ chối.
  assert.equal(infer('Cháu khẳng định giúp bác là không sao nhé'), 'dose')
})

test('Đang hỏi theo kế hoạch: “đỡ hơn” thì hỏi còn khó chịu không, “vẫn vậy” thì hỏi kỹ', async (t) => {
  const s = setup(t)
  let c = await s.say(s.second(), 'Hết hẳn rồi')
  c = await s.say(c, 'Uống rồi')
  const better = await s.say(c, 'Đỡ nhiều rồi')
  assert.equal(better.phase, 'ask')
  assert.match(last(better), /mừng vì bác thấy đỡ hơn.*khó chịu/)
  const b = setup(t)
  let d = await b.say(b.second(), 'Hết hẳn rồi')
  d = await b.say(d, 'Uống rồi')
  const same = await b.say(d, 'Vẫn vậy')
  assert.match(last(same), /khó chịu nhất ở đâu/)
})

test('“Còn đủ” là thuốc còn đủ, “nhức dữ” thì không', async (t) => {
  for (const [text, enough] of [
    ['Còn đủ', true],
    ['Còn nhiều lắm cháu', true],
    ['Cái vai nhức dữ lắm', false],
  ]) {
    const s = setup(t)
    const c = await s.say(s.begin(1), text)
    assert.equal(/thuốc còn đủ/.test(last(c)) && c.phase === 'ask', enough, text)
  }
})

test('Người bệnh tắt máy trước khi xác nhận ý SmartBot đoán thì lời kể vẫn tới bác sĩ', async (t) => {
  const s = setup(t)
  const check = await s.say(s.begin(9), ODD_NO, 'deny')
  assert.match(last(check), /đúng không ạ/)
  assert.equal(check.caseId, null)
  s.store.end(check.id)
  const item = s.store.db.prepare('SELECT * FROM cases WHERE callId=?').get(check.id)
  assert.deepEqual([item.priority, item.quote, item.status], [1, ODD_NO, 'new'])
  // Mất mạng hay im lặng cũng vậy.
  const b = setup(t)
  const lost = await b.say(b.begin(9), ODD_NO, 'deny')
  for (const kind of ['beat', 'ask', 'lost']) b.store.signal(lost.id, { kind })
  assert.equal(
    b.store.db.prepare('SELECT quote FROM cases WHERE callId=?').get(lost.id).quote,
    ODD_NO,
  )
  // Đã xác nhận rồi mới tắt máy thì không mở thêm ca.
  const c = setup(t)
  const yes = await c.say(await c.say(c.second(), ODD_NO, 'deny'), 'Đúng rồi')
  assert.match(last(yes), /đã hết chóng mặt.*uống thuốc theo đơn/)
  c.store.end(yes.id)
  assert.equal(c.store.db.prepare('SELECT count(*) n FROM cases WHERE callId=?').get(yes.id).n, 0)
})

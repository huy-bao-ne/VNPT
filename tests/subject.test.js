// Ai đang bị và có đang xảy ra không là hai câu hỏi riêng. Lỗi cũ: cứ nghe “con tôi”, “vợ tôi”
// là hạ mức, nên “Con tôi bảo tôi bị méo miệng” chỉ được hỏi lại chứ không báo khẩn.
import test from 'node:test'
import assert from 'node:assert/strict'
import { inspect, screen, urgentIssue } from '../src/dialogue.js'
import { factsIn } from '../src/clinical/memory.js'
import { createStore } from '../src/store.js'

const list = (s) => s.trim().split(/\s*\n\s*/)
const SELF = list(`
  Con tôi bảo tôi bị méo miệng
  Vợ tôi thấy tôi khó thở quá
  Hàng xóm vừa đỡ tôi dậy, tôi đau ngực
  Con tôi đi làm rồi, tôi đau ngực quá
  Con tôi đi làm rồi, đau ngực quá
  Chồng tôi không có nhà mà tôi khó thở
  Tôi đau ngực, con tôi đang gọi xe
  Con tui nói miệng tui lệch
  Bà nhà tôi nói tôi nói ngọng
  Mẹ đau ngực quá con ơi
  Ông khó thở quá cháu ơi
  Mệ tức ngực con ơi
  Tôi giống hàng xóm, cũng đau ngực
  Mẹ tôi mất vì tim, giờ tôi cũng đau ngực
  Bạn tôi chở tôi về vì tôi ho ra máu
  Con bác đang ở đây, bác khó thở
`)
const OTHER = {
  'Vợ tôi đang đau ngực dữ dội': 'vợ',
  'Chồng tôi khó thở quá cháu ơi': 'chồng',
  'Mẹ tôi bị méo miệng rồi': 'mẹ',
  'Bố tôi ngã không dậy được': 'bố',
  'Ông nhà tôi đang ho ra máu': 'ông nhà',
  'Bố cháu bất tỉnh': 'bố',
  'Bà ấy không thở được': 'bà',
  'Hàng xóm tôi đang ngất xỉu trước nhà': 'hàng xóm',
  'Ổng đau ngực dữ lắm con': 'ổng',
  'Nhà tôi khó thở, mặt tím tái': 'người nhà',
  'Tôi thấy vợ tôi khó thở quá': 'vợ',
  'Cháu nội bác uống nhầm cả vỉ thuốc': 'cháu nội',
}
const PAST = list(`
  Hàng xóm tôi hôm qua bị đột quỵ méo miệng
  Mẹ tôi năm ngoái bị liệt nửa người
  Chồng tôi ngày xưa ho ra máu
  Ông ấy mất vì khó thở
  Bố tôi trước đây hay đau ngực
  Bác nghe nói hàng xóm bị méo miệng
  Vợ tôi hết đau ngực rồi
  Chồng tôi không khó thở
  Chị tôi bị liệt từ nhỏ
`)

test('Nhắc tới người khác nhưng chính người bệnh đang bị: vẫn báo khẩn cho người bệnh', () => {
  for (const text of SELF) {
    const { risk, who } = inspect(text)
    assert.deepEqual([risk, who], ['urgent', undefined], text)
  }
})

test('Người khác đang nguy: báo khẩn và ghi rõ là ai. Chuyện đã qua thì không báo', () => {
  for (const [text, name] of Object.entries(OTHER)) {
    const { risk, who } = inspect(text)
    assert.deepEqual([risk, who], ['urgent', name], text)
    assert.match(urgentIssue(text), new RegExp('^Báo thay ' + name), text)
  }
  for (const text of PAST) assert.notEqual(screen(text), 'urgent', text)
})

function setup(t) {
  const store = createStore(':memory:', true)
  t.after(() => store.db.close())
  const caseOf = (call) => store.db.prepare('SELECT * FROM cases WHERE id=?').get(call.caseId)
  const talk = (id, ...said) => {
    let call = store.start(id)
    call = store.respond(call.id, String(store.profile(id).year), 1)
    for (const text of said) call = store.respond(call.id, text, call.turns.length)
    return call
  }
  return { store, caseOf, talk }
}

test('Chưa rõ người khác có đang bị không thì hỏi về đúng người đó', (t) => {
  const { caseOf, talk } = setup(t)
  const asked = talk(2, 'Vợ tôi đau bên ngực.')
  assert.equal(asked.phase, 'clarify')
  assert.match(asked.turns.at(-1).text, /vợ bác có đang bị như vậy/)
  const yes = caseOf(talk(3, 'Vợ tôi đau bên ngực.', 'Đúng rồi'))
  assert.deepEqual([yes.priority, yes.issue], [0, 'Báo thay vợ: xác nhận dấu hiệu khẩn'])
  // Nghe chưa rõ thì hỏi lại một lần, câu đáp sau đó vẫn nối về đúng người.
  const again = caseOf(talk(13, 'Vợ tôi đau bên ngực.', 'Hình như có', 'Ừ đúng rồi'))
  assert.deepEqual([again?.priority, again?.issue], [0, yes.issue])
  // Trả lời lửng lơ vẫn phải báo khẩn.
  for (const [i, maybe] of ['Nặng lắm cháu', 'Không đỡ chút nào'].entries()) {
    const c = caseOf(talk(10 + i, 'Vợ tôi đau bên ngực.', maybe))
    assert.deepEqual([c?.priority, c?.issue], [0, yes.issue], maybe)
  }
  for (const [i, no] of [
    'Không, hết rồi',
    'Không phải',
    'Đỡ rồi cháu',
    'Chuyện hôm qua thôi',
  ].entries())
    assert.equal(talk(4 + i, 'Vợ tôi đau bên ngực.', no).phase, 'ask', no)
})

test('Ca báo thay không lẫn vào hồ sơ, trí nhớ và ca của người bệnh', (t) => {
  const { store, caseOf, talk } = setup(t)
  const wife = caseOf(talk(2, 'Vợ tôi đang đau ngực dữ dội'))
  assert.equal(wife.issue, 'Báo thay vợ: đau tức ngực')
  assert.match(wife.detail, /không phải người bệnh trong hồ sơ/)
  assert.deepEqual(factsIn('Vợ tôi đang đau ngực dữ dội'), [])
  // Sau đó chính người bệnh đau ngực thì phải là một ca khác.
  const own = caseOf(talk(2, 'Tôi đau ngực quá'))
  assert.notEqual(own.id, wife.id)
  assert.equal(own.issue, 'Đau tức ngực')
  // Chưa xác minh thì người nói có thể là con, và “mẹ tôi” có thể chính là người bệnh.
  const call = store.start(5)
  const unknown = caseOf(store.respond(call.id, 'Mẹ tôi khó thở quá', 1))
  assert.equal(unknown.issue, 'Khó thở')
  assert.match(unknown.detail, /kể về mẹ, cần hỏi rõ là ai/)
})

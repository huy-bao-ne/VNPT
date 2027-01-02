import assert from 'node:assert/strict'
import test from 'node:test'
import { readStyle, talkStyle } from '../src/clinical/talk-style.js'
import { createStore } from '../src/store.js'

const H = 3600000
const at = (hour, day = 0) => Date.UTC(2027, 0, 1 + day) + (hour - 7) * H
const call = (created, answers, extra = {}) => ({
  created,
  turns: [{ by: 'user', verified: true }, ...answers.map((a) => ({ by: 'user', ...(a === 'cut' ? { interrupted: true } : { answer: a }) }))].slice(answers.length ? 0 : 1), // prettier-ignore
  ...extra,
})

test('Hay xin nghe lại thì đọc chậm hơn, hay xin chờ thì chờ lâu hơn', () => {
  const s = talkStyle([call(at(9), ['repeat', 'better', 'repeat', 'confirm']), call(at(9), ['pause', 'cut', 'same', 'confirm'])]) // prettier-ignore
  assert.deepEqual([s.speed, s.wait, s.replies], [0.9, true, 8])
  assert.match(s.why[0], /Xin nghe lại 2 trong 8/)
})
test('Ít dữ liệu hoặc chỉ một lần thì không đổi gì', () => {
  assert.deepEqual(talkStyle([]).why, [])
  assert.equal(talkStyle([call(at(9), ['repeat', 'repeat', 'same', 'same', 'same', 'same'])]).speed, null) // prettier-ignore
  assert.equal(talkStyle([call(at(9), ['repeat', 'same', 'same']), call(at(9), ['same', 'same', 'same'])]).speed, null) // prettier-ignore
})
test('Người chưa xác minh không làm đổi cách nói chuyện', () => {
  const wrong = { created: at(9), turns: [{ by: 'user', verified: false }, ...Array.from({ length: 8 }, () => ({ by: 'user', answer: 'repeat' }))] } // prettier-ignore
  assert.deepEqual(talkStyle([wrong, wrong, wrong]), talkStyle([]))
})
test('Gợi ý buổi gọi chỉ khi có buổi khác để so', () => {
  const ok = ['same', 'confirm']
  assert.equal(talkStyle([call(at(8), ok), call(at(8, 1), ok)]).part, null)
  const s = talkStyle([call(at(8), ok), call(at(9, 1), ok), call(at(18), []), call(at(19, 1), [])]) // prettier-ignore
  assert.equal(s.part, 'buổi sáng')
})
test('Cả cuộc gọi: chỉ gửi sau khi xác minh đúng người, không đổi câu hỏi và không chặn câu khẩn', (t) => {
  let now = at(9)
  const store = createStore(':memory:', true, () => now)
  t.after(() => store.db.close())
  const talk = (person, lines) => {
    const p = store.profile(person)
    let c = store.start(person)
    assert.equal(c.style, undefined)
    c = store.respond(c.id, String(p.year), c.turns.length)
    const first = c
    for (const line of lines) c = store.respond(c.id, line, c.turns.length)
    now += 24 * H
    return { first, last: c }
  }
  for (let i = 0; i < 2; i++) {
    const { last } = talk(1, ['Nói lại đi con', 'Con nói gì', 'Dạ bình thường'])
    store.db.prepare("UPDATE calls SET phase='done' WHERE id=?").run(last.id)
  }
  const mine = talk(1, ['Bác đau ngực dữ lắm, khó thở'])
  assert.deepEqual(mine.first.style, { speed: 0.9, wait: false })
  assert.equal(mine.last.priority, 0)
  assert.equal(mine.last.style, undefined)
  // Người khác không dùng chung cách nói chuyện.
  assert.deepEqual(talk(2, []).first.style, { speed: null, wait: false })
  assert.match(readStyle((q, ...a) => store.db.prepare(q).all(...a), 1).why[0], /Xin nghe lại/)
  assert.equal(readStyle((q, ...a) => store.db.prepare(q).all(...a), 2).why.length, 0)
})

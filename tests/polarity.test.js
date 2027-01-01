import { test } from 'node:test'
import assert from 'node:assert/strict'
import { YES_NO } from '../datasets/improve-yes-no.js'
import { flipped, understand } from '../src/quality/grade.js'
import { createStore } from '../src/store.js'
import { agree } from '../src/voice.js'

const check = (rows) => {
  for (const [text, want] of Object.entries(rows)) assert.equal(understand(text), want, text)
}

test('Câu có chữ trái với ý được hiểu đúng chiều', () => {
  check({
    'Bác đã uống đâu': 'not_done',
    'Tui đã uống mô': 'not_done',
    'Hổng có kịp uống': 'not_done',
    'Nào có uống': 'not_done',
    'Uống rồi chứ sao lại chưa': 'confirm',
    'Uống rồi chớ răng chưa': 'confirm',
    'Uống rồi không quên đâu': 'confirm',
    'Đã hết từ sáng rồi': 'deny',
    'Hết từ hồi sáng rồi': 'deny',
    'Đỡ gì mà đỡ': 'same',
    'Đã đỡ đâu con': 'same',
    'Có đỡ mô': 'same',
    'Chưa đỡ được tí nào': 'same',
    'Không còn nặng như hôm qua': 'better',
  })
})

test('Chưa chắc ý thì hỏi lại, không đoán', () => {
  for (const text of [
    'Có còn đâu',
    'Chắc uống rồi',
    'Không quên đâu',
    'Không bỏ bữa nào',
    'Từ tối qua rồi',
    'Không đỡ rồi',
    // “Đỡ nhiều rồi cháu” qua Speech to Text.
    'Nhiều rồi cháu',
    'Hơn nhiều rồi',
    // “Đã kịp uống mô con” qua Speech to Text.
    'Đã kịp uống mua con',
    'Đã kịp uống 1 con',
  ])
    assert.equal(understand(text), 'unclear', text)
})

test('Luật có và không nhường cho triệu chứng, chuyện thiếu thuốc và dấu hiệu khẩn', () => {
  check({
    'Bác mới uống xong thì thấy chóng mặt': 'other',
    'Không có thuốc uống': 'other',
    'Bác không còn thuốc uống': 'other',
    'Hết thuốc từ sáng rồi': 'other',
    'Bác uống hai viên rồi': 'other',
    'Uống nhầm rồi': 'other',
    'Không đỡ, đau ngực dữ lắm': 'urgent',
    'Uống rồi mà tức ngực quá': 'urgent',
    'Làm gì có chuyện đó, mẹ tôi ngất rồi': 'urgent',
  })
})

test('Thêm tiếng gọi và lời mở đầu của ba miền không làm đổi chiều câu trả lời', () => {
  const mood = ['better', 'same']
  const rows = Object.values(YES_NO).flatMap((g) =>
    Object.entries(g).flatMap(([expect, t]) => t.split('|').map((text) => ({ expect, text }))),
  )
  const wrong = []
  for (const { expect, text } of rows)
    for (const head of ['', 'Dạ, ', 'Dạ ', 'Ờ ', 'À, ', 'Ôi, ', 'Ừ, '])
      for (const tail of head ? ['', ' con ơi'] : ['', ' con ơi', ' cháu ạ', ' nghen', '.']) {
        const said = head + (head ? text[0].toLowerCase() + text.slice(1) : text) + tail
        // Hai cách viết: có dấu phẩy và không có, vì Speech to Text thường bỏ dấu phẩy.
        for (const line of [said, said.replaceAll(',', '')]) {
          const got = understand(line)
          if (
            flipped(expect, got) ||
            (mood.includes(expect) && mood.includes(got) && got !== expect) ||
            got === 'urgent'
          )
            wrong.push(`${line} → ${got}`)
        }
      }
  assert.deepEqual([...new Set(wrong)], [])
})

test('Hai lần nghe trái nghĩa nhau thì hỏi lại', () => {
  const lead = 'Dạ cháu ơi bác trả lời là '
  assert.equal(agree(lead + 'đã uống đâu', 'Đã uống rồi'), null)
  assert.equal(agree(lead + 'chưa đỡ được tí nào', 'Đỡ được tí rồi'), null)
})

// Chạy cả cuộc gọi: hôm trước chóng mặt, hôm nay được hỏi lại triệu chứng rồi hỏi thuốc.
function record(...answers) {
  let now = Date.parse('2026-12-28T08:00:00+07:00')
  const s = createStore(':memory:', true, () => now)
  const say = (c, text) => s.respond(c.id, text, c.turns.length, null, null, null, undefined)
  const begin = () => {
    const c = s.start(26)
    return say(c, String(s.profile(26).year))
  }
  say(begin(), 'Bác hơi chóng mặt.')
  now += 86400000
  let c = begin()
  for (const text of answers) c = say(c, text)
  const rows = s.db.prepare('SELECT text,status FROM memory_log WHERE at=? ORDER BY id').all(now)
  s.db.close()
  return rows.map((r) => `${r.text}: ${r.status}`).join('; ')
}
const every = (expect) => Object.values(YES_NO).flatMap((g) => g[expect].split('|'))

test('Cuộc gọi không ghi ngược đã uống thành chưa uống', () => {
  const took = /Đã uống thuốc/
  const missed = /(?:Chưa|Quên) uống thuốc/
  assert.match(record('Hổng có', 'Bác uống rồi'), took)
  assert.match(record('Hổng có', 'Bác chưa uống'), missed)
  const wrong = [
    ...every('confirm').filter((text) => missed.test(record('Hổng có', text))),
    ...every('not_done').filter((text) => took.test(record('Hổng có', text))),
  ]
  assert.deepEqual(wrong, [])
})

test('Cuộc gọi không ghi đã hết triệu chứng khi người bệnh nói chưa đỡ', () => {
  const over = /Chóng mặt: resolved/
  assert.match(record('Hổng có'), over)
  const wrong = every('same').filter((text) => over.test(record(text)))
  assert.deepEqual(wrong, [])
})

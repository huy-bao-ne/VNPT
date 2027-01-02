import test from 'node:test'
import assert from 'node:assert/strict'
import { readAnswer } from '../src/clinical/answers.js'
import { readFrame } from '../src/clinical/frame.js'
import { screen } from '../src/dialogue.js'
test('Các ý khác nhau không trở thành mâu thuẫn giữa hai người', () => {
  assert.notEqual(readFrame('Tôi không đau đầu nhưng vợ tôi đang đau đầu').polarity, 'conflicting')
  assert.equal(readAnswer('Ngoài phố ồn, bác không nghe rõ lời vừa rồi')?.intent, 'repeat')
  assert.equal(readAnswer('Dạ vâng, cho tôi tạm ngưng vài phút để lấy sổ')?.intent, 'pause')
  assert.equal(screen('Đợi tôi, tôi đang đau ngực dữ dội'), 'urgent')
})

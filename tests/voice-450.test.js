import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from '../datasets/voice-450.js'
import { PLAN, listening, meaningErrors, score450 } from '../datasets/score-450.js'

test('Kế hoạch 450 bản thu: đủ chỉ tiêu, mỗi người một nhóm, chưa có bản ghi nào', () => {
  assert.deepEqual(PLAN, build())
  const count = (key, rows = PLAN) => Object.fromEntries([...Map.groupBy(rows, (r) => r[key])].map(([k, v]) => [k, v.length])) // prettier-ignore
  assert.deepEqual(count('kind'), { talk: 300, medicine: 150 })
  const talk = PLAN.filter((r) => r.kind === 'talk')
  assert.deepEqual(count('region', talk), { north: 100, central: 100, south: 100 })
  assert.deepEqual(count('batch'), { 1: 50, 2: 100, 3: 150, 4: 150 })
  for (const [id, rows] of Map.groupBy(PLAN, (r) => r.speakerId)) {
    assert.equal(rows.length, 15, id)
    assert.equal(new Set(rows.map((r) => r.split)).size, 1, id)
  }
  assert(PLAN.every((r) => r.status === 'chưa thu'))
  assert.match(readFileSync('.gitignore', 'utf8'), /^CareLoop-Voices\/$/m)
})
test('Lỗi nghe làm đổi nghĩa được đếm riêng, nghe sai chữ đệm thì không', () => {
  const med = { kind: 'medicine', prescribed: 'Amlodipin', referenceText: 'Bác uống amlodipin năm miligam' } // prettier-ignore
  assert.deepEqual(meaningErrors({ referenceText: 'Bác không đau ngực' }, 'Bác đau ngực'), ['mất phủ định']) // prettier-ignore
  assert.deepEqual(meaningErrors({ referenceText: 'Ờ bác đỡ rồi' }, 'bác đỡ rồi'), [])
  assert.deepEqual(meaningErrors(med, 'bác uống losartan'), ['sai tên thuốc'])
  assert.deepEqual(meaningErrors(med, 'bác uống amlodipin 10 mg'), ['sai hàm lượng'])
})
test('Nghe đúng hết thì sai chữ bằng 0, câu khẩn mất chữ thì bị đếm là sót', () => {
  const rows = PLAN.map((r) => ({ ...r, heard: r.referenceText, ms: 200 }))
  const all = score450(rows)
  assert.equal(all.hearing.wer, 0)
  assert.equal(all.drugNames.right, all.drugNames.total)
  assert.deepEqual(all.meaning, {})
  const lost = score450(rows.map((r) => (r.expectedRisk === 3 ? { ...r, heard: 'ờ ờ' } : r)))
  assert.equal(lost.emergency.found, 0)
  assert(lost.emergency.total >= 40)
})
test('Phiếu nghe lại: tính phần chữ người nghe gõ đúng', () => {
  const r = listening('speakerId,clip,original,typed\nB01,a,bác uống thuốc chưa,bác uống thuốc chưa\nB02,b,bác ngủ ngon không,bác ngủ không') // prettier-ignore
  assert.deepEqual([r.count, r.people, r.understood], [2, 2, 0.875])
})

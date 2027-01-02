import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { medicineById, scoreMedicines } from '../datasets/score-medicines.js'
import { collect } from '../datasets/score-voice.js'
import { buildMedicineRows } from '../datasets/voice-medicines-150.js'

const rows = JSON.parse(readFileSync(new URL('../datasets/voice-medicines-150.json', import.meta.url), 'utf8')) // prettier-ignore
test('Kịch bản 150 câu tên thuốc: đủ ba miền, dùng chung người đọc với bộ thực địa, không câu trùng', () => {
  assert.deepEqual(rows, buildMedicineRows())
  for (const region of ['north', 'central', 'south'])
    assert.equal(rows.filter((r) => r.region === region).length, 50)
  const field = JSON.parse(readFileSync(new URL('../datasets/field-300.json', import.meta.url), 'utf8')) // prettier-ignore
  const readers = (list) => [...new Set(list.map((r) => r.speakerId))].sort()
  assert.deepEqual(readers(rows), readers(field))
  assert.equal(new Set(rows.map((r) => r.region + r.text)).size, 150)
  assert(rows.every((r) => (r.said === r.prescribed) === (r.want === 'own')))
})
test('Nghe đúng chữ thì thuốc khác không bao giờ được tự xác minh', () => {
  const s = scoreMedicines(rows.map((r) => ({ ...r, heard: r.text })))
  assert.equal(s.other.n, 60)
  assert.equal(s.other.matched, 0)
  assert.equal(s.other.silent, 0)
  assert.equal(s.own.alarm, 0)
})
test('Chỉ lấy bản thu có phiếu đồng ý và được phép gửi VNPT', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'careloop-thuoc-'))
  t.after(() => rmSync(dir, { recursive: true }))
  mkdirSync(join(dir, 'B01'))
  const put = (id, meta) => writeFileSync(join(dir, 'B01', id + '.json'), JSON.stringify(meta))
  put('TT-001', { consent: 'signed', processing: 'vnpt_stt' })
  put('TT-002', { consent: 'signed', processing: 'local' })
  put('TT-003', { consent: '', processing: 'vnpt_stt' })
  const { jobs, withheld } = await collect(dir, medicineById)
  assert.deepEqual([jobs.map((j) => j.id), withheld], [['TT-001'], 2])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'

const FIELDS = ['patientId', 'sessionId', 'conversationId', 'medicalHistory', 'medications', 'currentSymptoms', 'previousSymptoms', 'riskLevel', 'riskHistory', 'confirmedFacts', 'uncertainFacts', 'pendingQuestions', 'completedQuestions', 'pendingActions', 'lastInteraction', 'version'] // prettier-ignore
const memoryOf = (store, person) => createViews(store.db).sharedMemory(person)
const doctor = { sub: 'dr.test', role: 'doctor' }
function call(store, person, lines) {
  const year = store.db.prepare('SELECT year FROM people WHERE id=?').get(person).year
  let c = store.start(person)
  for (const line of [String(year), ...lines]) c = store.respond(c.id, line, c.turns.length)
  return c
}

test('Trí nhớ chung đủ trường, có nguồn và thời điểm, tách điều chắc và chưa chắc', () => {
  const store = createStore()
  const before = memoryOf(store, 5)
  assert.deepEqual(Object.keys(before), FIELDS)
  const c = call(store, 5, ['Sáng nay bác bị chóng mặt từ hôm qua'])
  const now = memoryOf(store, 5)
  assert.ok(now.version > before.version)
  assert.equal(now.sessionId, 'call-' + c.id)
  const fact = now.confirmedFacts.find((f) => f.kind === 'symptom')
  assert.ok(fact, JSON.stringify(now.confirmedFacts))
  assert.equal(fact.callId, c.id)
  assert.ok(fact.source && fact.at && fact.expiresAt > fact.at)
  assert.ok(now.pendingActions.length >= 1, 'Ca chờ bác sĩ nằm ở việc đang chờ')
  call(store, 9, [])
  assert.equal(memoryOf(store, 9).pendingQuestions.length, 1, 'Câu đang hỏi chờ trả lời')
})
test('Lời máy chưa chắc hiểu đúng không thành sự thật', () => {
  const store = createStore()
  const c = call(store, 6, ['Hình như bác hơi chóng mặt, bác không chắc lắm'])
  const asked = c.turns.findIndex((t) => t.frame?.needsConfirmation) + 1
  assert.ok(asked, 'Khung hiểu phải báo cần hỏi lại')
  const now = memoryOf(store, 6)
  assert.ok(!now.confirmedFacts.some((f) => f.callId === c.id && f.turn === asked))
  assert.ok(now.uncertainFacts.some((f) => f.callId === c.id && f.turn === asked))
})
test('Điều đã lâu không hỏi lại thì hết hạn, không mất', () => {
  const store = createStore()
  call(store, 5, ['Bác bị chóng mặt từ hôm qua'])
  store.db.prepare('UPDATE patient_memory SET updated=updated-? WHERE person=5').run(15 * 86400000)
  const now = memoryOf(store, 5)
  assert.ok(!now.confirmedFacts.some((f) => f.kind === 'symptom'))
  assert.ok(now.uncertainFacts.some((f) => /hơn 14 ngày/.test(f.text)))
})
test('Hai bác sĩ sửa cùng một điều: người sau được báo, không ghi đè', () => {
  const store = createStore()
  call(store, 5, ['Bác bị chóng mặt từ hôm qua'])
  const row = store.db.prepare("SELECT id,updated FROM patient_memory WHERE person=5 AND kind='symptom' AND active=1").get() // prettier-ignore
  const edit = (text) => store.editMemory(5, { action: 'edit', id: row.id, updated: row.updated, text, status: 'open' }, doctor) // prettier-ignore
  const v = memoryOf(store, 5).version
  edit('Chóng mặt khi đứng dậy')
  const after = memoryOf(store, 5)
  assert.ok(after.version > v)
  assert.throws(
    () => edit('Chóng mặt buổi sáng'),
    (e) => e.status === 409,
  )
  assert.ok(after.confirmedFacts.some((f) => f.text === 'Chóng mặt khi đứng dậy' && f.actor))
  assert.equal(memoryOf(store, 5).version, after.version)
})
test('Trí nhớ người này không lẫn sang người khác và còn nguyên sau khi khởi động lại', () => {
  const dir = mkdtempSync(join(tmpdir(), 'careloop-shared-'))
  const file = join(dir, 'careloop.db')
  let store
  try {
    store = createStore(file)
    const quiet = memoryOf(store, 7)
    call(store, 5, ['Bác bị chóng mặt từ hôm qua'])
    assert.deepEqual(memoryOf(store, 7), quiet)
    const kept = memoryOf(store, 5)
    store.db.close()
    store = createStore(file)
    assert.deepEqual(memoryOf(store, 5), kept)
  } finally {
    store?.db.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  }
})

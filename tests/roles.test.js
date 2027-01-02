import test from 'node:test'
import assert from 'node:assert/strict'
import { requiredScopes } from '../src/security/policy.js'
import { ROLE_SCOPES } from '../src/security/tokens.js'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { access } from '../src/security/access.js'

const allowed = (role, method, url) =>
  requiredScopes(method, url).some((s) => ROLE_SCOPES[role].includes(s))

test('Ba luồng bác sĩ, quản trị viên và người bệnh có quyền tách nhau', () => {
  const rows = [
    // phương thức, đường dẫn, bác sĩ, quản trị viên, người bệnh
    ['GET', '/api/state', 1, 1, 1],
    ['GET', '/api/people/1', 1, 0, 0],
    ['GET', '/api/schedule', 1, 0, 0],
    ['GET', '/api/calls/1', 1, 0, 1],
    ['GET', '/api/cases/1', 1, 0, 1],
    ['GET', '/api/audio/CLIP-1', 1, 0, 0],
    ['GET', '/api/prescriptions/image/1', 1, 0, 0],
    ['GET', '/api/status', 0, 1, 0],
    ['GET', '/api/vault', 0, 1, 0],
    ['GET', '/api/benchmark', 0, 1, 0],
    ['GET', '/metrics', 0, 1, 0],
    ['POST', '/api/knowledge', 1, 0, 1],
    ['POST', '/api/calls', 1, 0, 1],
    ['POST', '/api/calls/1/turn', 1, 0, 1],
    ['POST', '/api/cases/1/take', 1, 0, 0],
    ['POST', '/api/cases/1/dispatch-115', 1, 0, 0],
    ['POST', '/api/cases/1/ai-review', 1, 0, 0],
    ['POST', '/api/wellness', 1, 0, 0],
    ['POST', '/api/vnpt/smartreader/confirm', 1, 0, 0],
    ['POST', '/api/vnpt/vncallbot/dispatch', 1, 0, 0],
    ['GET', '/api/services', 0, 1, 0],
    ['POST', '/api/services/stt/test', 0, 1, 0],
    ['GET', '/api/quality', 0, 1, 0],
    ['GET', '/api/agents', 0, 1, 0],
    ['GET', '/api/agents/stream', 0, 1, 0],
    ['POST', '/api/agents/sync', 0, 1, 0],
    ['POST', '/api/quality', 0, 1, 0],
    ['POST', '/api/quality/00000000-0000-4000-8000-000000000000/remove', 0, 1, 0],
    ['GET', '/api/models', 1, 1, 0],
    ['POST', '/api/models/export', 1, 0, 0],
    ['POST', '/api/models/00000000-0000-4000-8000-000000000000/label', 1, 0, 0],
    ['POST', '/api/models/00000000-0000-4000-8000-000000000000/remove', 1, 0, 0],
    ['GET', '/api/field', 0, 1, 0],
    ['POST', '/api/field', 0, 1, 0],
    ...['start', 'finish', 'rate', 'withdraw'].map((step) => [
      'POST',
      '/api/field/00000000-0000-4000-8000-000000000000/' + step,
      0,
      1,
      0,
    ]),
    ['POST', '/api/people', 1, 0, 0],
    ['POST', '/api/vnpt/ekyc/verify', 0, 1, 0],
    ['POST', '/api/vnpt/his/pull', 0, 1, 0],
    ['POST', '/api/operations/boost-staff', 0, 1, 0],
    ['POST', '/api/audio/CLIP-1/shred', 0, 1, 0],
    ['POST', '/api/chua-khai-bao', 1, 0, 0],
    ['GET', '/api/chua-khai-bao', 1, 0, 0],
  ]
  for (const [method, url, ...expected] of rows)
    assert.deepEqual(
      ['doctor', 'admin', 'patient'].map((role) => Number(allowed(role, method, url))),
      expected,
      method + ' ' + url,
    )
  assert.equal(allowed('device_gateway', 'POST', '/api/devices/readings'), true)
})

test('Mỗi cổng giữ một phiên riêng trên cùng một trình duyệt', () => {
  const a = access({})
  const roles = ['doctor', 'nurse', 'admin', 'patient']
  const at = (portal, cookie, url) => ({ url, headers: { 'x-careloop-client': portal, cookie } })
  const cookie = roles
    .map((role) => a.setCookie(at(role), a.login({ role }, 'loopback').token).split(';')[0])
    .join('; ')
  for (const role of roles) assert.equal(a.authorize(at(role, cookie)).role, role)
  assert.throws(() => a.authorize(at('patient', cookie), 'cases:write'), { status: 403 })
  assert.throws(() => a.authorize(at('admin', cookie), 'cases:write'), { status: 403 })
  // Ảnh và liên kết tải tệp không gửi được header.
  assert.equal(a.authorize(at(undefined, cookie, '/api/prescriptions/image/1')).role, 'doctor')
  assert.equal(a.authorize(at(undefined, cookie, '/api/datasets?portal=admin')).role, 'admin')
  assert.equal(
    a.authorize(at(undefined, cookie, '/api/prescriptions/image/1?portal=nurse')).role,
    'nurse',
  )
  assert.throws(() => a.checkPortal(at('admin'), 'doctor'), { status: 403 })
  assert.match(a.setCookie(at('patient')), /^careloop_patient=;.*Max-Age=0$/)
})

test('Quản trị viên chỉ nhận số tổng hợp, không có tên hay lời kể của người bệnh', (t) => {
  const s = createStore()
  t.after(() => s.db.close())
  const v = createViews(s.db)
  const ops = v.state({ page: 'ops' })
  for (const key of ['people', 'cases', 'calls', 'events', 'catalog'])
    assert.equal(ops[key], undefined, key)
  assert.equal(ops.operations.humanHandoff, undefined)
  assert.deepEqual(Object.keys(ops.urgent), ['total', 'waiting'])
  assert.deepEqual(Object.keys(ops.triage.aiReview), ['pending'])
  s.requestStaffSupport({ addCount: 1, reason: 'Đông ca' })
  assert.equal(v.state({ page: 'ops' }).systemEvents[0].action, 'staff_boost')
  assert.equal(v.state({ page: 'ops' }).operations.shiftCapacity, 9)
  s.requestStaffSupport({ addCount: 0 })
  assert.equal(v.state({ page: 'ops' }).operations.shiftCapacity, 5)
  const text = JSON.stringify(v.state({ page: 'ops' }))
  const doctor = v.state({ page: 'home' })
  for (const p of doctor.people) assert(!text.includes(p.name), p.name)
  for (const c of doctor.cases) assert(!text.includes(c.quote), c.quote)

  // Lý do đóng ca là nội dung lâm sàng, nhật ký của quản trị viên chỉ ghi việc đã làm.
  const id = doctor.cases[0].id
  s.take(id)
  s.close(id, 'Đã chỉnh thuốc huyết áp tại quầy.')
  const row = v.vault().audits.find((a) => a.action === 'close_case')
  assert.doesNotMatch(row.detail, /huyết áp/)
  assert.equal(row.role, 'doctor')
})

test('Bác sĩ kiểm định nhận định AI: đồng ý, điều chỉnh và các trường hợp bị từ chối', (t) => {
  const s = createStore()
  t.after(() => s.db.close())
  const v = createViews(s.db)
  const { aiReview } = v.state({}).triage
  const [first, second] = aiReview.queue
  const sign = v.profile(v.timeline(first.id).item.person).aiAssessment.suspectedSign

  assert.throws(() => s.reviewAi(first.id, { verdict: 'khac', sign }), /đồng ý hoặc điều chỉnh/)
  assert.throws(() => s.reviewAi(first.id, { verdict: 'adjust', sign, note: 'ngắn' }), /8 ký tự/)
  assert.throws(() => s.reviewAi(first.id, { verdict: 'agree' }), /Thiếu nhận định/)
  assert.throws(() => s.reviewAi(99999, { verdict: 'agree', sign }), { status: 404 })

  const before = v.timeline(first.id).item
  s.reviewAi(first.id, { verdict: 'agree', sign })
  s.reviewAi(second.id, { verdict: 'adjust', sign, note: 'Nghĩ nhiều tới phù do thuốc.' })
  assert.equal(v.state({}).triage.aiReview.pending, aiReview.pending - 2)
  assert.match(v.timeline(first.id).events[0].note, /^Bác sĩ trực đồng ý/)
  const adjusted = v.timeline(second.id).events[0].note
  assert(adjusted.includes('phù do thuốc') && adjusted.includes(sign))
  // Kiểm định không thay việc tiếp nhận: trạng thái và mức ưu tiên giữ nguyên.
  const after = v.timeline(first.id).item
  assert.deepEqual([after.status, after.priority], [before.status, before.priority])

  if (before.status === 'new') s.take(first.id)
  s.close(first.id, 'Đã hỗ trợ xong tại quầy.')
  assert.throws(() => s.reviewAi(first.id, { verdict: 'agree', sign }), { status: 409 })
})

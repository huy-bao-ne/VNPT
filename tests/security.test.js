import test from 'node:test'
import assert from 'node:assert/strict'
import { requiredScopes } from '../src/security/policy.js'
import { ROLE_SCOPES } from '../src/security/tokens.js'
import { access } from '../src/security/access.js'
import { guardConsole, scrub } from '../src/security/log.js'
import { POLICY } from '../src/security/retention.js'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'

const day = 86400000
const can = (method, url) => requiredScopes(method, url).some((s) => ROLE_SCOPES.nurse.includes(s))

test('Điều dưỡng xem hồ sơ và hỗ trợ ca, không làm thay việc của bác sĩ', () => {
  for (const [method, url] of [
    ['GET', '/api/state'],
    ['GET', '/api/alerts'],
    ['GET', '/api/schedule'],
    ['GET', '/api/people/1'],
    ['GET', '/api/calls/1'],
    ['GET', '/api/cases/1'],
    ['POST', '/api/calls'],
    ['POST', '/api/cases/1/take'],
    ['POST', '/api/cases/1/ack'],
    ['POST', '/api/cases/1/note'],
    ['POST', '/api/cases/1/dispatch-115'],
  ])
    assert.equal(can(method, url), true, method + ' ' + url)
  for (const [method, url] of [
    ['POST', '/api/cases/1/close'],
    ['POST', '/api/cases/1/ai-review'],
    ['POST', '/api/people/1/report/review'],
    ['POST', '/api/people/1/memory'],
    ['POST', '/api/people/1/erase'],
    ['POST', '/api/prescriptions/confirm'],
    ['POST', '/api/governance'],
    ['GET', '/api/audio/CLIP-1'],
    ['GET', '/api/models'],
    ['GET', '/api/vault'],
    ['POST', '/api/chua-khai-bao'],
  ])
    assert.equal(can(method, url), false, method + ' ' + url)
  // Chỉ bác sĩ được xóa dữ liệu.
  for (const role of ['admin', 'patient', 'nurse'])
    assert(
      !requiredScopes('POST', '/api/people/1/erase').some((s) => ROLE_SCOPES[role].includes(s)),
    )
})

test('Điều dưỡng vào cổng bác sĩ, không vào được cổng quản trị', () => {
  const a = access({})
  const at = (portal) => ({ url: '/', headers: { 'x-careloop-client': portal } })
  a.checkPortal(at('doctor'), 'nurse')
  assert.throws(() => a.checkPortal(at('admin'), 'nurse'), { status: 403 })
  // Máy chủ thật: chưa đặt mật khẩu thì vai này không đăng nhập được.
  const real = access({ CARELOOP_SECURE: '1', CARELOOP_DOCTOR_PASSWORD: 'mat-khau-thu-nghiem' })
  assert.throws(() => real.login({ role: 'nurse', password: '' }, 'loopback'), { status: 401 })
})

test('Nhật ký máy chủ che lời nói, số điện thoại và khóa', () => {
  let error
  try {
    JSON.parse('{"text": bác đau ngực quá, số tôi 0912 345 678')
  } catch (e) {
    error = e
  }
  const key = 'abcd1234'.repeat(5)
  const samples = [
    scrub(error),
    scrub('Lỗi gọi 0912345678 và +84 912 345 678'),
    scrub('CCCD 079123456789'),
    scrub('Authorization: Bearer ' + key),
    scrub('token=' + key + ' eyJhbGciOi.eyJzdWIi.abc'),
    scrub('Câu “bác đau ngực quá” bị lỗi'),
  ]
  for (const line of samples) {
    assert.doesNotMatch(line, /đau ngực|0912|912 345|079123|abcd1234|eyJ/, line)
  }
  assert.equal(scrub('no such table: risk_state'), 'no such table: risk_state')
  assert.equal(scrub('CareLoop http://127.0.0.1:3210'), 'CareLoop http://127.0.0.1:3210')
  const out = []
  const fake = Object.fromEntries(
    ['log', 'info', 'warn', 'error', 'debug'].map((k) => [k, (...a) => out.push(a)]),
  )
  guardConsole(fake)
  fake.error('Lỗi:', new Error('gọi 0912345678'), 3)
  assert.deepEqual(out, [['Lỗi:', 'gọi [SDT]', 3]])
})

test('Nhật ký kiểm toán ghi ai mở hồ sơ nào, không sửa và không xóa sớm được', (t) => {
  const clock = { now: +new Date('2027-01-02T08:00:00+07:00') }
  const s = createStore(':memory:', true, () => clock.now)
  t.after(() => s.db.close())
  const nurse = { sub: 'Điều dưỡng trực', role: 'nurse' }
  const last = () => s.db.prepare('SELECT * FROM audit_log ORDER BY id DESC').get()
  s.recordAccess({ kind: 'people', id: 3 }, nurse)
  const row = last()
  assert.equal(row.action, 'view_record')
  assert.equal(row.role, 'nurse')
  assert.equal(row.target, s.profile(3).pseudoId)
  assert(!JSON.stringify(row).includes(s.profile(3).name))
  const c = s.start(3)
  s.recordAccess({ kind: 'calls', id: c.id }, nurse)
  assert.equal(last().target, s.profile(3).pseudoId)
  s.recordAccess({ kind: 'session', outcome: 'login_failed' }, { role: 'doctor' })
  assert.equal(last().action, 'login_failed')

  assert.throws(() => s.db.exec("UPDATE audit_log SET actor='ai khác'"), /chỉ được thêm/)
  assert.throws(() => s.db.exec('DELETE FROM audit_log'), /chưa hết hạn/)
  assert.throws(
    () => s.db.exec("UPDATE audit_log SET detail='[đã xóa]',actor='ai khác'"),
    /chỉ được/,
  )
  // Sau một năm thì được xóa, chỉ các dòng đã quá hạn.
  const before = s.db.prepare('SELECT count(*) n FROM audit_log').get().n
  clock.now += 366 * day
  s.recordAccess({ kind: 'people', id: 4 }, nurse)
  assert(s.applyRetention().audit >= before)
  const left = s.db
    .prepare('SELECT action FROM audit_log')
    .all()
    .map((r) => r.action)
  assert.deepEqual(left, ['view_record', 'retention'])
})

test('Quét hết hạn giữ hồ sơ, ca đang mở và thông báo của ca đang mở', (t) => {
  const clock = { now: +new Date('2027-01-02T08:00:00+07:00') }
  const s = createStore(':memory:', true, () => clock.now)
  t.after(() => s.db.close())
  const n = (sql) => s.db.prepare('SELECT count(*) n FROM ' + sql).get().n
  const urgent = (person) => {
    const c = s.start(person)
    s.respond(c.id, String(s.profile(person).year), 1)
    return s.respond(c.id, 'Bác đau tức ngực, khó thở', s.getCall(c.id).turns.length).caseId
  }
  const open = urgent(5)
  const shut = urgent(6)
  s.take(shut)
  s.close(shut, 'Đã liên hệ và xử lý xong.')
  const about = (id) => n('notifications WHERE caseId=' + id)
  assert(about(open) > 0 && about(shut) > 0)
  const calls = n('calls')
  clock.now += 200 * day
  s.applyRetention()
  assert(about(open) > 0)
  assert.equal(about(shut), 0)
  assert.equal(n('calls'), calls)
  assert.equal(s.getCase(open).status, 'new')
  for (const p of POLICY) assert(p.name && p.how && (p.days === null || p.days > 0), p.key)
})

test('Xóa theo yêu cầu: không còn tên, số điện thoại, lời nói hay ghi âm của người đó', (t) => {
  const clock = { now: +new Date('2027-01-02T08:00:00+07:00') }
  const s = createStore(':memory:', true, () => clock.now)
  t.after(() => s.db.close())
  const doctor = { sub: 'Bác sĩ trực', role: 'doctor' }
  const secret = 'Bác đau tức ngực kiểu rất riêng, khó thở'
  // Người số 12 không có ca mẫu nào đang mở.
  const c = s.start(12)
  s.respond(c.id, String(s.profile(12).year), 1)
  const { caseId } = s.respond(c.id, secret, s.getCall(c.id).turns.length)
  const p = s.profile(12)
  assert.throws(() => s.erasePerson(12, 'Người Khác', doctor), { status: 422 })
  assert.throws(() => s.erasePerson(12, p.name, doctor), { status: 409 })
  s.take(caseId)
  s.close(caseId, `Đã gọi cho ${p.name} và xử lý xong.`)
  // Bản cũ từng chép ghi chú tự do vào nhật ký kiểm toán.
  s.db
    .prepare(
      'INSERT INTO audit_log(at,actor,role,scope,action,target,detail) VALUES(?,?,?,?,?,?,?)',
    )
    .run(
      clock.now,
      'Bác sĩ trực',
      'doctor',
      'cases:write',
      'close_case',
      'CA-' + caseId,
      'Đã gọi bác Huy',
    )
  const other = JSON.stringify(s.profile(6))
  s.erasePerson(12, p.name.toUpperCase(), doctor)

  // Quét mọi bảng, không chỉ các bảng đã nhớ tới.
  const tables = s.db
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all()
    .map((r) => r.name)
  for (const table of tables) {
    const text = JSON.stringify(s.db.prepare(`SELECT * FROM "${table}"`).all())
    for (const x of ['kiểu rất riêng', 'bác Huy', p.name, p.phone, p.relPhone].filter(Boolean))
      assert(!text.includes(x), table + ' còn ' + x)
  }
  assert.equal(JSON.stringify(s.profile(6)), other)
  assert.equal(s.getCase(caseId).status, 'closed')
  assert.equal(
    s.db.prepare('SELECT action FROM audit_log ORDER BY id DESC').get().action,
    'erase_person',
  )
  const v = createViews(s.db, () => clock.now)
  assert.throws(() => v.profile(12), { status: 410 })
  assert.throws(() => s.start(12))
  assert.throws(() => s.erasePerson(12, 'Đã xóa theo yêu cầu', doctor), { status: 404 })
  for (const page of ['home', 'people', 'phone', 'cases', 'ops'])
    assert(!JSON.stringify(v.state({ page }).people || []).includes('Đã xóa theo yêu cầu'), page)
})

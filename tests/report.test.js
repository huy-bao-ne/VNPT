import test from 'node:test'
import assert from 'node:assert/strict'
import { rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { composeTemplate, fillDraft, writeSummary } from '../src/clinical/report.js'
import { requiredScopes } from '../src/security/policy.js'
import { REPORT_PATIENT as P, playDay, prepareReport, saveNow } from '../deploy/demo-report.js'

const DAY = 86400000
const doctor = { sub: 'BS. Kiểm thử', role: 'doctor' }
// 9 giờ sáng ngày 1/1/2027, giờ Việt Nam.
const NOW = Date.parse('2027-01-01T09:00:00+07:00')
async function setup(t) {
  const folder = mkdtempSync(join(tmpdir(), 'careloop-report-'))
  const path = join(folder, 'thu.sqlite')
  await prepareReport(path, NOW)
  const clock = { now: NOW }
  const s = createStore(path, true, () => clock.now)
  t.after(() => {
    s.db.close()
    rmSync(folder, { recursive: true, force: true })
  })
  const views = () => createViews(s.db, () => clock.now)
  return { s, clock, views, report: (id = P) => views().profile(id).report }
}
const row = (r, key) => r.rows.find((x) => x.key === key)
const words = (summary) => summary.map((p) => p.text || p).join('')

test('Số liệu 7 và 30 ngày đếm đúng từ cuộc gọi và số đo', async (t) => {
  const { report } = await setup(t)
  const r = report().current
  const cells = (key) => [row(r, key).week, row(r, key).before, row(r, key).month]
  assert.deepEqual(cells('calls'), ['4/6', '4/4', '11/14'])
  assert.deepEqual(cells('symptom:dizzy'), ['2', '0', '2'])
  assert.deepEqual(cells('missed'), ['2', '0', '2'])
  // (142+146+148+149+155)/5 = 148 và (88+91+92+94+95)/5 = 92.
  assert.deepEqual(cells('bp'), ['148/92 mmHg', '134/83 mmHg', '139/86 mmHg'])
  assert.equal(row(r, 'bp').trend, 'up')
  assert.deepEqual([r.risk.level, r.risk.week], ['act', 'up'])
  assert.deepEqual(r.adherence.week, { took: 1, missed: 2, silent: 1 })
  assert.deepEqual(
    r.items.map((i) => i.id),
    ['symptom:dizzy', 'adherence', 'bp'],
  )
  assert.equal(r.chart.length, 30)
  assert.equal(r.chart.at(-2).bp.sys, 155)
  assert.match(r.notable.map((e) => e.text).join('|'), /Tiếp tục báo chóng mặt.*155\/95 mmHg/)
})

test('Mọi nhận định đều có nguồn, và nguồn khớp nguyên văn dữ liệu gốc của đúng người bệnh', async (t) => {
  const { s, report } = await setup(t)
  const r = report().current
  const refs = [
    ...r.items.flatMap((i) => i.refs),
    ...r.rows.flatMap((x) => [...x.refs, ...x.monthRefs]),
    ...r.timeline.flatMap((e) => e.refs),
    ...r.base.flatMap((b) => b.refs),
  ]
  assert(r.items.every((i) => i.refs.length) && r.timeline.every((e) => e.refs.length))
  for (const ref of refs) {
    if (ref.type === 'turn') {
      const call = s.getCall(ref.callId)
      assert.equal(call.person, P)
      assert.equal(call.turns[ref.turn - 1].text, ref.quote)
      assert.equal(call.turns[ref.turn - 1].by, 'user')
    } else if (ref.type === 'reading') {
      const got = s.db.prepare('SELECT * FROM readings WHERE id=?').get(ref.readingId)
      assert.deepEqual([got.person, got.sys, got.dia, got.at], [P, ref.sys, ref.dia, ref.at])
    } else if (ref.type === 'case') assert.equal(s.getCase(ref.caseId).person, P)
    else assert.equal(s.getCall(ref.callId).person, P)
  }
})

test('Bản theo mẫu không có chẩn đoán, không gợi ý thuốc, mọi con số đều có trong số liệu', async (t) => {
  const { views } = await setup(t)
  for (let id = 1; id <= 20; id++) {
    const r = views().reportDraft(id)
    const text = [words(r.summary), ...r.items.map((i) => i.text)].join(' ')
    assert.doesNotMatch(
      text,
      /chẩn đoán|nghi ngờ|tăng liều|giảm liều|ngừng thuốc|đổi thuốc|đột quỵ|biến chứng/i,
    )
    assert(!/undefined|null|NaN/.test(JSON.stringify(r.summary)), 'hồ sơ ' + id)
  }
})

test('GenAI chỉ nối câu: thêm số, thêm ý, thiếu nhận định đều bị thay bằng bản theo mẫu', async (t) => {
  const { views } = await setup(t)
  const data = views().reportDraft(P)
  const n = data.base.length + data.items.length
  const codes = Array.from({ length: n }, (_, i) => `{f${i + 1}}`)
  const good = `Trong tuần qua, hệ thống ${codes[0]}. Đồng thời ghi nhận ${codes.slice(1).join(', ')}.`
  const via = (text) => writeSummary(data, async () => ({ text }))
  const ok = await via(good)
  assert.equal(ok.mode, 'vnpt')
  assert.match(words(ok.summary), /trò chuyện được 4 trong 6 cuộc gọi.*148\/92 mmHg/)
  for (const bad of [
    good + ' Huyết áp 180/110.',
    good + ' Người bệnh có nguy cơ đột quỵ.',
    good + ' Cần tăng liều.',
    good.replace('ghi nhận', 'không ghi nhận'),
    good.replace('{f3}', ''),
    good.replace('{f3}', '{f4}'),
    good.replace('{f3}', '{f99}'),
    good.replace('{f3}', '<b>{f3}</b>'),
    '',
    undefined,
  ]) {
    const out = await via(bad)
    assert.equal(out.mode, 'template', String(bad))
    assert.deepEqual(out.summary, composeTemplate(data))
  }
  // Dịch vụ lỗi, hết giờ hoặc chưa cấu hình thì vẫn có báo cáo.
  const broken = await writeSummary(data, async () => {
    throw Error('mất kết nối')
  })
  assert.equal(broken.mode, 'template')
  assert.equal((await writeSummary(data, async () => null)).mode, 'template')
  assert.equal((await writeSummary(data)).mode, 'template')
  assert.equal(
    fillDraft('{f1}', [
      { id: 'a', phrase: 'x' },
      { id: 'b', phrase: 'y' },
    ]),
    null,
  )

  // Gói gửi ra ngoài không có con số, tên, thuốc hay lời kể.
  let sent
  await writeSummary(data, async (args) => ((sent = args.messages[1].content), null))
  assert.doesNotMatch(sent.replace(/f\d+/g, ''), /\d|Huy|Metformin|cháu/)
})

test('Bác sĩ sửa, bỏ, khôi phục, xác nhận. Chữ cũ và người sửa được giữ lại', async (t) => {
  const { s, clock, report } = await setup(t)
  const { id } = await saveNow(s, clock)
  assert.deepEqual(await saveNow(s, clock), { id }, 'mở lại không sinh bản mới')
  const review = (data) => s.reviewReport(P, { id, ...data }, doctor)

  let out = review({
    action: 'edit',
    item: 'bp',
    text: 'Huyết áp tăng dần, đã hẹn đo lại.',
    revision: 0,
  })
  assert.equal(out.status, 'edited')
  let saved = report().saved
  assert.equal(saved.data.edits.bp.text, 'Huyết áp tăng dần, đã hẹn đo lại.')
  assert.equal(saved.data.items.find((i) => i.id === 'bp').text.includes('148/92'), true)
  assert.doesNotMatch(words(saved.data.summary), /148\/92/)

  // Màn hình cũ của bác sĩ khác không ghi đè được.
  assert.throws(() => review({ action: 'confirm', revision: 0 }), { status: 409 })
  assert.throws(() => review({ action: 'drop', item: 'adherence', revision: 1 }), /lý do/)
  assert.throws(
    () => review({ action: 'edit', item: 'la', text: 'Nội dung lạ', revision: 1 }),
    /nhận định/,
  )
  assert.throws(() => s.reviewReport(9, { id, action: 'confirm', revision: 1 }, doctor), {
    status: 404,
  })

  out = review({ action: 'drop', item: 'adherence', note: 'Người bệnh nhầm ngày', revision: 1 })
  out = review({ action: 'restore', item: 'bp', revision: out.revision })
  out = review({ action: 'confirm', revision: out.revision })
  saved = report().saved
  assert.deepEqual([saved.status, saved.actor, saved.reviewed], ['confirmed', doctor.sub, NOW])
  assert.doesNotMatch(words(saved.data.summary), /quên uống thuốc/)
  assert.match(words(saved.data.summary), /148\/92/)
  const log = report().log.filter((l) => l.report === id)
  assert.deepEqual(
    log.map((l) => l.action),
    ['confirm', 'restore', 'drop', 'edit'],
  )
  assert.match(log.at(-1).old_text, /148\/92/)
  assert.equal(log[2].note, 'Người bệnh nhầm ngày')
  // Nhật ký kiểm toán không chứa nội dung sức khỏe.
  const audits = s.db.prepare("SELECT * FROM audit_log WHERE action LIKE 'report_%'").all()
  assert(audits.length >= 5)
  assert.doesNotMatch(JSON.stringify(audits), /huyết áp|thuốc|Huy/i)
})

test('Cuộc gọi mới sinh bản mới, giữ quyết định của bác sĩ với nhận định không đổi nguồn', async (t) => {
  const { s, clock, report } = await setup(t)
  const first = await saveNow(s, clock)
  s.reviewReport(
    P,
    { id: first.id, action: 'drop', item: 'adherence', note: 'Đã gọi xác minh' },
    doctor,
  )
  s.reviewReport(
    P,
    { id: first.id, action: 'edit', item: 'symptom:dizzy', text: 'Chóng mặt tư thế', revision: 1 },
    doctor,
  )
  s.reviewReport(P, { id: first.id, action: 'confirm', revision: 2 }, doctor)
  await playDay(s, clock, P, {
    symptom: 'Bác vẫn còn chóng mặt.',
    dose: 'Bác uống rồi.',
    end: 'Không ạ.',
  })

  const { current, saved } = report()
  assert.notEqual(current.sign, saved.sign)
  assert.deepEqual([row(current, 'calls').week, row(current, 'symptom:dizzy').week], ['5/7', '3'])
  const second = await saveNow(s, clock)
  const now = report()
  assert.equal(now.saved.id, second.id)
  assert.equal(now.saved.status, 'draft')
  // Quên thuốc có đúng nguồn cũ nên vẫn bỏ. Câu chữ đổi theo số lần được hỏi thì phải xem lại.
  assert.equal(now.saved.data.edits['symptom:dizzy'], undefined)
  assert.equal(now.history.length, 3)
  assert.throws(() => s.reviewReport(P, { id: first.id, action: 'confirm', revision: 3 }, doctor), {
    status: 409,
  })
})

test('Bản nháp chưa ai xem được cập nhật tại chỗ, màn hình cũ không xác nhận nhầm', async (t) => {
  const { s, clock, report } = await setup(t)
  const { id } = await saveNow(s, clock)
  await playDay(s, clock, P, {
    symptom: 'Bác vẫn còn chóng mặt.',
    dose: 'Bác uống rồi.',
    end: 'Không ạ.',
  })
  assert.equal((await saveNow(s, clock)).id, id)
  assert.equal(report().history.length, 2)
  assert.throws(() => s.reviewReport(P, { id, action: 'confirm', revision: 0 }, doctor), {
    status: 409,
  })
  assert.equal(
    s.reviewReport(P, { id, action: 'confirm', revision: 1 }, doctor).status,
    'confirmed',
  )
})

test('Bác sĩ bỏ điều AI hiểu sai khỏi trí nhớ thì số liệu không đếm nữa', async (t) => {
  const { s, report } = await setup(t)
  const m = s.db
    .prepare("SELECT * FROM patient_memory WHERE person=? AND topic='dizzy' AND active=1")
    .get(P)
  s.editMemory(P, { action: 'remove', id: m.id, updated: m.updated }, doctor)
  const r = report().current
  assert.equal(row(r, 'symptom:dizzy'), undefined)
  assert(!r.items.some((i) => i.id === 'symptom:dizzy'))
})

test('Hồ sơ thiếu dữ liệu nói rõ là chưa đủ, không coi là ổn', async (t) => {
  const { views } = await setup(t)
  const v = views()
  const blank =
    v.briefing().all &&
    [...Array(60)]
      .map((_, i) => i + 1)
      .find((id) => {
        const r = v.reportDraft(id)
        return r.risk.rank === null && !r.items.length
      })
  const r = v.reportDraft(blank)
  assert.match(words(r.summary), /chưa đủ dữ liệu để xếp mức nguy cơ/)
  assert.doesNotMatch(words(r.summary), /ổn định|không ghi nhận/)
})

test('Báo cáo đầu ngày: đúng số người cần ưu tiên, lý do, và tiến độ đã xem', async (t) => {
  const { s, clock, views } = await setup(t)
  let b = views().briefing()
  const v = views()
  const need = [...Array(60)].map((_, i) => i + 1).filter((id) => v.reportDraft(id).risk.rank >= 2)
  assert.deepEqual(
    b.items.map((x) => x.personId).sort((x, y) => x - y),
    need,
  )
  assert.equal(b.total, need.length)
  assert(b.items.every((x) => x.reasons.length && x.name))
  assert(b.reasons.find((r) => r.key === 'dizzy').people >= 1)
  assert.equal(b.items[0].level, 'urgent')
  assert(b.yesterday)

  // Lưu một bản mỗi ngày, ghi lại lần nữa không thay bản đầu.
  assert.equal(views().briefingSaved(), false)
  s.saveBriefing(b)
  s.saveBriefing({ ...b, total: 999 })
  assert.equal(views().briefingSaved(), true)
  assert.equal(views().briefingHistory()[0].total, b.total)

  // Xác nhận báo cáo thì người đó xuống cuối và số chờ giảm đi.
  const { id } = await saveNow(s, clock)
  s.reviewReport(P, { id, action: 'confirm' }, doctor)
  const waiting = b.waiting
  b = views().briefing()
  assert.equal(b.waiting, waiting - 1)
  assert.equal(b.items.at(-1).personId, P)
  clock.now += DAY
  assert.equal(
    views()
      .briefing()
      .items.find((x) => x.personId === P).reviewed,
    null,
  )
})

test('Bác sĩ và điều dưỡng xem báo cáo, chỉ bác sĩ được tạo và kiểm định', async (t) => {
  for (const [method, url, ...scopes] of [
    ['GET', '/api/briefing', 'records:clinical', 'records:read'],
    ['GET', '/api/people/12/reports/3', 'records:clinical', 'records:read'],
    ['POST', '/api/people/12/report', 'records:clinical'],
    ['POST', '/api/people/12/report/review', 'clinical:review'],
  ])
    assert.deepEqual(requiredScopes(method, url), scopes)
  const { s, clock, views } = await setup(t)
  const { id } = await saveNow(s, clock)
  assert.throws(() => views().reportVersion(9, id), { status: 404 })
  assert.equal(views().state({ page: 'ops' }).briefing, undefined)
  assert.equal(views().state({ page: 'phone', person: P }).briefing, undefined)
})

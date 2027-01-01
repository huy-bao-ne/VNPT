// Shadow Mode: mô hình chạy song song chỉ để đối chiếu, không được ảnh hưởng cuộc gọi.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PRIVACY_100 } from '../datasets/index.js'
import {
  createShadow,
  hide,
  lastQuestion,
  summarizeChecks,
  verdict,
} from '../src/quality/shadow.js'
import { PROFILES_60 } from '../datasets/profiles-60.js'
import { kindOf } from '../src/quality/questions.js'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'
import { renderModelsPage } from '../web/models.js'

const ON = { AI_INFERENCE_ENABLED: 'true', AI_SHADOW_MODE: 'true', AI_TIMEOUT_MS: '200' }
const DOCTOR = { sub: 'Bác sĩ thử', role: 'doctor' }
const ASKED = 'Dạ, cháu ghi nhận ạ. Hôm nay bác còn thấy chóng mặt không ạ?'
const PERSON = { name: 'Nguyễn Thị Lan', med: 'Amlodipin', relative: 1, relativeName: 'Trần Văn Hùng' } // prettier-ignore
const model = (intent, more = {}) => ({
  intent,
  confidence: 0.9,
  urgent: intent === 'urgent' ? 0.9 : 0.01,
  ms: 40,
  version: 'm-1',
  ...more,
})
const row = (rule, phobert, xlmr, more = {}) => ({
  rule: { intent: rule, risk: rule === 'urgent' ? 'urgent' : 'none' },
  models: { phobert: model(phobert), xlmr: model(xlmr) },
  totalMs: 90,
  ...more,
})
const reply =
  (body, status = 200) =>
  async () =>
    new Response(JSON.stringify(body), { status })
function setup(request, env = ON) {
  const saved = []
  const sent = []
  const shadow = createShadow({
    env,
    read: async () => saved,
    write: async (method, [r]) => saved.push(r),
    request: (url, options) => {
      sent.push({ url, body: options.body && JSON.parse(options.body) })
      return request(url, options)
    },
  })
  const say = (text, more) =>
    shadow.observe({ asked: ASKED, text, person: PERSON, alarm: false, ...more })
  return { shadow, saved, sent, say, stats: async () => (await shadow.page()).stats }
}
const both = { models: { phobert: model('better'), xlmr: model('better') } }

test('Câu gửi và lưu đã che tên, số điện thoại, địa chỉ, năm sinh', async () => {
  const { say, sent, saved } = setup(reply(both))
  await say('Bác Lan đỡ rồi, gọi cho anh Hùng số 0912 345 678, tui sinh 1950, tên là Mai')
  const text = JSON.stringify([sent, saved])
  for (const secret of ['Lan', 'Hùng', '0912', '1950', 'Mai', 'Nguyễn'])
    assert(!text.includes(secret), secret)
  assert.equal(sent[0].body.question, 'Hôm nay bác còn thấy chóng mặt không ạ?')
  assert.deepEqual(Object.keys(sent[0].body), ['question', 'answer'])
  // Không có gì để lần ra cuộc gọi, và chỉ lưu tới giờ.
  assert.deepEqual(Object.keys(saved[0]).sort(), [
    'alarm',
    'answer',
    'at',
    'id',
    'models',
    'question',
    'rule',
    'totalMs',
  ])
  assert.equal(saved[0].at % 3600000, 0)
  assert.equal(hide('Bác uống Amlodipin 5 mg, đo 150/90', PERSON), 'Bác uống Amlodipin 5 mg, đo 150/90') // prettier-ignore
  for (const r of PRIVACY_100) {
    const clean = hide(
      r.text,
      PROFILES_60.find((p) => p.id === r.personId),
    )
    for (const secret of r.mustHide) assert(!clean.includes(secret), secret)
    assert(clean.includes(r.keepTerm), r.keepTerm)
  }
})

test('Lúc xác minh không gửi gì, trừ khi người bệnh kêu cứu', async () => {
  const { say, sent } = setup(reply(both))
  const asked = 'Bác nhắc lại năm sinh giúp cháu nhé.'
  await say('1950', { asked })
  await say('năm năm mươi', { asked })
  assert.equal(sent.length, 0)
  await say('Cứu với, đau ngực quá', { asked })
  assert.deepEqual(sent[0].body, { question: '', answer: 'Cứu với, đau ngực quá' })
})

test('Tắt cấu hình hoặc cấu hình sai thì không gọi dịch vụ', async () => {
  for (const [env, state] of [
    [{}, 'off'],
    [{ ...ON, AI_INFERENCE_ENABLED: 'false' }, 'off'],
    [{ ...ON, AI_SHADOW_MODE: 'false' }, 'shadow_off'],
    [{ ...ON, AI_SERVICE_URL: 'file:///etc' }, 'config'],
    [{ ...ON, AI_TIMEOUT_MS: 'abc' }, 'config'],
  ]) {
    const { say, sent, shadow } = setup(reply(both), env)
    await say('Đỡ rồi')
    assert.equal(sent.length, 0)
    assert.equal((await shadow.page()).service.state, state)
  }
})

test('Dịch vụ tắt, chậm hoặc trả kết quả hỏng: không ném lỗi, không lưu, có đếm', async () => {
  const slow = (_, { signal }) =>
    new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  const bad = (m) => reply({ models: { phobert: { ...model('better'), ...m } } })
  for (const [request, name] of [
    [async () => Promise.reject(new TypeError('fetch failed')), 'offline'],
    [reply({}, 503), 'offline'],
    [reply({}, 500), 'bad'],
    [slow, 'timeout'],
    [async () => new Response('<html>'), 'bad'],
    [reply({}), 'bad'],
    [bad({ intent: 'la' }), 'bad'],
    [bad({ confidence: 2 }), 'bad'],
    [bad({ version: '<script>' }), 'bad'],
  ]) {
    const { say, saved, stats } = setup(request)
    await say('Đỡ rồi')
    assert.equal(saved.length, 0)
    assert.equal((await stats())[name], 1, name)
  }
  // Dịch vụ treo thì chỉ giữ bốn lượt, các lượt sau bỏ ngay chứ không dồn hàng.
  const { say, sent, stats } = setup(slow)
  await Promise.all(Array.from({ length: 10 }, () => say('Đỡ rồi')))
  assert.equal(sent.length, 4)
  assert.equal((await stats()).busy, 6)
})

test('Xếp loại và tính tỷ lệ đồng thuận, tỷ lệ lệch, độ trễ', () => {
  const rows = [
    row('confirm', 'confirm', 'confirm'),
    row('other', 'not_done', 'not_done', { label: 'not_done' }),
    row('better', 'better', 'better'),
    row('other', 'urgent', 'urgent'),
    row('urgent', 'urgent', 'urgent'),
    row('urgent', 'other', 'urgent'),
  ]
  assert.deepEqual(rows.map(verdict), ['agree', 'review', 'agree', 'urgent', 'agree', 'urgent'])
  // Cùng nhãn nhưng XLM-R nghi khẩn trên ngưỡng thì vẫn đưa lên đầu.
  const worried = row('worse', 'worse', 'worse')
  worried.models.xlmr.urgent = 0.25
  assert.equal(verdict(worried), 'urgent')
  const s = summarizeChecks(rows)
  assert.deepEqual([s.agree.count, s.agree.of], [3, 6])
  assert.deepEqual([s.pairs.rule_phobert.count, s.pairs.phobert_xlmr.count], [3, 5])
  const other = s.labels.find((l) => l.label === 'other')
  assert.deepEqual([other.count, other.of], [2, 2])
  assert.deepEqual(s.missed, { phobert: 1, xlmr: 0 })
  assert.equal(s.urgentOpen, 2)
  assert.deepEqual([s.judged, s.right.rule.count, s.right.phobert.count], [1, 0, 1])
  assert.deepEqual(
    [s.models.phobert.p50, s.models.phobert.p95, s.models.phobert.ok],
    [40, 40, true],
  )
  const half = row('better', 'better', 'better')
  delete half.models.xlmr
  assert.equal(verdict(half), 'partial')
  assert.equal(summarizeChecks([half]).agree.rate, null)
})

test('Nhận ra loại câu hỏi dù cách xưng hô khác', () => {
  assert.equal(kindOf('Dạ, sáng nay cô đã uống thuốc theo đơn của bác sĩ chưa ạ?'), 'medicine')
  assert.equal(kindOf('Ông xác nhận giúp cháu là đã được hỗ trợ hay chưa ạ?'), 'callback')
  assert.equal(kindOf('Hôm nay bà còn thấy mệt không ạ?'), '')
  assert.equal(lastQuestion('Cháu chào bác ạ.'), '')
})

test('Kho lưu: gán nhãn, xuất để huấn luyện, xóa, dọn câu cũ và có nhật ký', async (t) => {
  let now = Date.parse('2026-03-01T00:00:00Z')
  const store = createStore(':memory:', true, () => now)
  t.after(() => store.db.close())
  const views = createViews(store.db)
  const shadow = createShadow({
    env: ON,
    read: async (m, a) => views[m](...a),
    write: async (m, a) => store[m](...a),
    request: reply(both),
  })
  const add = (id, text) =>
    store.saveModelCheck({ id, at: now, question: 'Q?', answer: text, ...row('other', 'better', 'better') }) // prettier-ignore
  add('a', 'Đỡ rồi')
  add('b', 'Câu cũ')
  await shadow.label('a', 'better', DOCTOR)
  await assert.rejects(shadow.label('a', 'khác', DOCTOR), { status: 400 })
  await assert.rejects(shadow.label('zz', 'better', DOCTOR), { status: 404 })
  const { rows } = await shadow.export(DOCTOR)
  assert.deepEqual(rows, [
    {
      id: 'a',
      question: 'Q?',
      answer: 'Đỡ rồi',
      intent: 'better',
      region: '',
      source: 'confirmed',
    },
  ])
  now += 31 * 86400000
  add('c', 'Câu mới')
  // Câu chưa xác nhận quá 30 ngày bị xóa, câu đã xác nhận được giữ.
  assert.deepEqual(
    views
      .modelChecks()
      .map((r) => r.id)
      .sort(),
    ['a', 'c'],
  )
  await shadow.remove('c', DOCTOR)
  const log = JSON.stringify(views.vault().audits)
  for (const action of ['model_label', 'model_export', 'model_remove']) assert(log.includes(action))
  assert(!log.includes('Đỡ rồi') && !log.includes('Câu mới'))

  // Quản trị viên chỉ nhận số tổng hợp.
  const admin = await shadow.page(false)
  assert.equal(admin.rows, undefined)
  assert(!JSON.stringify(admin).includes('Đỡ rồi'))
  const doctor = await shadow.page(true)
  assert.equal(doctor.rows.length, 1)
  const esc = (s) => s.replace(/</g, '&lt;')
  const helpers = { esc, icon: () => '', btn: (a, text) => `<button>${text}</button>` }
  assert.doesNotMatch(renderModelsPage(admin, helpers), /Từng câu so sánh/)
  doctor.rows[0].answer = '<img src=x>'
  const html = renderModelsPage(doctor, helpers)
  assert.doesNotMatch(html, /<img/)
})

// Chạy cùng một cuộc gọi với nhiều kiểu AI Service, lời đáp cho người bệnh phải giống hệt nhau.
test('Máy chủ thật: dịch vụ tắt, treo hay đoán sai đều không đổi cuộc gọi', async (t) => {
  let seen = []
  // Mô hình giả luôn nói “không khẩn”, để chắc rằng nó không hạ được cảnh báo.
  const fake = http.createServer((req, res) => {
    let body = ''
    req.on('data', (x) => (body += x))
    req.on('end', () => {
      if (body) seen.push(JSON.parse(body))
      if (req.headers.host.startsWith('localhost')) return // treo, không bao giờ trả lời
      res.end(JSON.stringify({ models: { phobert: model('other'), xlmr: model('other') } }))
    })
  })
  await new Promise((done) => fake.listen(0, '127.0.0.1', done))
  t.after(() => fake.close().closeAllConnections())
  const { port } = fake.address()
  const play = async (env) => {
    const folder = mkdtempSync(join(tmpdir(), 'careloop-shadow-'))
    const server = spawn(process.execPath, ['server.js'], {
      env: {
        ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VNPT|CARELOOP|AI)_/.test(k))), // prettier-ignore
        PORT: '0',
        CARELOOP_DB: join(folder, 'thu.sqlite'),
        CARELOOP_SKIP_ENV: '1',
        CARELOOP_LOCAL_DEMO: '1',
        DATABASE_URL: '',
        REDIS_URL: '',
        ...env,
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    t.after(async () => {
      if (server.exitCode === null) {
        const gone = new Promise((done) => server.once('exit', done))
        server.kill()
        await gone
      }
      await new Promise((r) => setTimeout(r, 300))
      rmSync(folder, { recursive: true, force: true })
    })
    let log = ''
    const base = await new Promise((done) =>
      server.stdout.on('data', (x) => {
        log += x
        const m = log.match(/CareLoop (http:\S+)/)
        if (m) done(m[1])
      }),
    )
    const as = async (role) => {
      const headers = { 'Content-Type': 'application/json', 'X-CareLoop-Client': role }
      const ask = async (path, body) => {
        const r = await fetch(base + '/api/' + path, {
          headers,
          ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
        })
        if (r.headers.get('set-cookie')) headers.cookie = r.headers.get('set-cookie').split(';')[0]
        return { status: r.status, body: await r.json() }
      }
      await ask('auth/token', { role })
      return ask
    }
    const patient = await as('patient')
    let call = (await patient('calls', { person: 9 })).body
    const times = []
    for (const text of ['1957', 'Bác nhắc lại giùm', 'Con nói lại đi', 'Tự nhiên đau ngực quá']) {
      const from = performance.now()
      const out = await patient(`calls/${call.id}/turn`, { text, version: call.turns.length })
      times.push(performance.now() - from)
      assert.equal(out.status, 200)
      call = out.body
    }
    await new Promise((r) => setTimeout(r, 700))
    const page = (await (await as('admin'))('models')).body
    return {
      as,
      times,
      page,
      said: call.turns.map((x) => x.text),
      phase: call.phase,
      priority: call.priority,
    }
  }
  const at = (host, p) => ({ ...ON, AI_SERVICE_URL: `http://${host}:${p}`, AI_TIMEOUT_MS: '400' })
  const [off, dead, wrong] = await Promise.all([
    play({}),
    play(at('127.0.0.1', 9)),
    play(at('127.0.0.1', port)),
  ])
  const heard = seen
  seen = []
  const stuck = await play(at('localhost', port))
  for (const run of [dead, wrong, stuck]) {
    assert.deepEqual(run.said, off.said)
    assert.equal(run.priority, 0, 'Ca khẩn phải giữ nguyên')
    assert(Math.max(...run.times) < 1500, 'Cuộc gọi không chờ mô hình')
  }
  assert.equal(off.page.service.state, 'off')
  assert.equal(dead.page.service.state, 'offline')
  assert.equal(dead.page.stats.offline, 3)
  assert.equal(stuck.page.stats.timeout, 3)
  // Ba lời đáp được đối chiếu, năm sinh không được gửi đi.
  assert.equal(heard.length, 3)
  assert(!JSON.stringify(heard).includes('1957'))
  assert.equal(wrong.page.summary.count, 3)
  assert.equal(wrong.page.summary.missed.phobert, 1)
  assert.equal(wrong.page.rows, undefined)

  const doctor = await wrong.as('doctor')
  const { rows } = (await doctor('models')).body
  const alarm = rows.find((r) => r.rule.intent === 'urgent')
  assert.deepEqual([alarm.status, alarm.alarm], ['urgent', true])
  assert.equal((await doctor(`models/${alarm.id}/label`, { label: 'urgent' })).status, 200)
  assert.equal((await doctor('models/export', {})).body.rows[0].intent, 'urgent')
  const admin = await wrong.as('admin')
  assert.equal((await admin(`models/${alarm.id}/label`, { label: 'other' })).status, 403)
  assert.equal((await admin('models/export', {})).status, 403)
  assert.equal((await (await wrong.as('patient'))('models')).status, 403)
})

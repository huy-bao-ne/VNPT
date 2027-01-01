import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore, sweepCalls } from '../src/store.js'
import { createViews } from '../src/views.js'
import { onlyPresence } from '../src/clinical/call-monitor.js'
import { createCallMonitor } from '../web/call-monitor.js'
import { isUnfinished } from '../web/voice-client.js'

const minute = 60000
function setup(t) {
  const clock = { now: Date.now() }
  const s = createStore(':memory:', true, () => clock.now)
  t.after(() => s.db.close())
  const all = (sql, ...args) => s.db.prepare(sql).all(...args)
  const open = (person, ...lines) => {
    let c = s.start(person)
    for (const text of [String(s.profile(person).year), ...lines])
      c = s.respond(c.id, text, c.turns.length)
    return c
  }
  // Để thời gian trôi, máy chủ rà soát mỗi giây như tiến trình cảnh báo. beat là trang gọi còn mở.
  const wait = (sec, beat) => {
    for (let i = 0; i < sec; i++) {
      clock.now += 1000
      if (beat && i % 4 === 0) s.signal(beat, { kind: 'beat' })
      sweepCalls(s.db, clock.now)
    }
  }
  return {
    s,
    clock,
    all,
    open,
    wait,
    view: createViews(s.db),
    log: (id) => all('SELECT kind,note FROM call_log WHERE callId=? ORDER BY id', id),
    callback: (person) => all('SELECT * FROM callbacks WHERE person=? ORDER BY id DESC', person)[0],
    ringing: (person) =>
      all("SELECT * FROM calls WHERE person=? AND phase='verify' ORDER BY id DESC", person)[0],
    sent: (id) => all('SELECT channel,recipient,message FROM notifications WHERE caseId=?', id),
  }
}
const DANGER = 'Bác đang thấy đau ngực, khó thở quá cháu ơi...'

test('Kịch bản demo: báo khẩn ngay, im lặng sau câu hỏi lại, báo bác sĩ và gọi lại', (t) => {
  const { s, view, open, wait, callback, ringing, sent, clock } = setup(t)
  const c = open(9, DANGER)
  // Ca khẩn có trước mọi bước đo im lặng.
  assert.equal(s.getCase(c.caseId).priority, 0)
  assert(view.alerts().items.some((x) => x.id === c.caseId))
  const raisedAt = s.getCase(c.caseId).created
  assert.equal(raisedAt, clock.now)

  assert.equal(s.signal(c.id, { kind: 'beat', mic: 'on' }).status, 'live')
  wait(6, c.id)
  assert.equal(s.signal(c.id, { kind: 'ask', mic: 'on' }).status, 'asking')
  assert.equal(callback(9), undefined)
  wait(8, c.id)
  assert.equal(s.signal(c.id, { kind: 'lost', mic: 'on' }).status, 'lost')
  const lostAt = clock.now

  const { item, contact } = view.timeline(c.caseId)
  assert.deepEqual([item.priority, item.status], [0, 'new'])
  assert.equal(contact.words, DANGER)
  assert.equal(contact.lostAt, lostAt)
  assert.equal(contact.mic, 'Micro hoạt động')
  assert.equal(contact.callback.status, 'queued')
  assert(contact.seen >= lostAt - 4000)
  for (const action of ['open', 'call_ask', 'call_lost'])
    assert(
      contact.history.some((h) => h.action === action),
      action,
    )
  assert(sent(c.caseId).some((n) => /mất phản hồi/.test(n.message)))
  // Không ở đâu được suy ra ngất từ im lặng.
  for (const h of contact.history)
    assert(!/ngất/.test(h.note.replace('không kết luận người bệnh ngất', '')), h.note)
  const alarm = view.alerts().items.find((x) => x.id === c.caseId)
  assert.equal(alarm.lostAt, lostAt)
  assert.match(alarm.lostWhy, /im lặng/)

  wait(11, c.id)
  assert.equal(callback(9).status, 'ringing')
  const again = ringing(9)
  s.signal(again.id, { kind: 'beat' })
  s.respond(again.id, String(s.profile(9).year), 1)
  assert.equal(callback(9).status, 'done')
  assert.equal(s.getCase(c.caseId).status, 'new')
  assert.equal(view.timeline(c.caseId).contact.callback.status, 'done')
})

test('Đang nói thì ngừng đột ngột: hỏi lại, lưu phần đã nghe, chưa mở ca khẩn', (t) => {
  const { s, view, open, log, all } = setup(t)
  const c = open(9)
  const before = all('SELECT count(*) n FROM cases WHERE person=9')[0].n
  s.signal(c.id, { kind: 'beat', mic: 'on' })
  assert.equal(
    s.signal(c.id, { kind: 'cut', mic: 'on', words: 'Hôm nay bác hơi mệt và' }).status,
    'asking',
  )
  assert.match(log(c.id).at(-1).note, /ngừng đột ngột/)
  assert.equal(s.isAsking(c.id), true)
  assert.equal(s.signal(c.id, { kind: 'heard' }).status, 'live')
  assert.equal(all('SELECT count(*) n FROM cases WHERE person=9')[0].n, before)
  assert.equal(view.alerts().lost.length, 0)
})

test('Im lặng ở cuộc gọi thường: hỏi trước rồi mới dừng, gọi lại sau, không báo khẩn', (t) => {
  const { s, open, wait, callback, view, ringing, all } = setup(t)
  const c = open(9)
  assert.equal(c.phase, 'ask')
  s.signal(c.id, { kind: 'beat', mic: 'on' })
  // Báo mất phản hồi khi chưa hỏi lại thì không có tác dụng.
  assert.equal(s.signal(c.id, { kind: 'lost' }).status, 'live')
  s.signal(c.id, { kind: 'ask' })
  wait(8, c.id)
  s.signal(c.id, { kind: 'ask' })
  wait(8, c.id)
  assert.equal(s.signal(c.id, { kind: 'lost' }).status, 'lost')
  assert.equal(s.getCall(c.id).phase, 'dropped')
  assert.equal(all("SELECT count(*) n FROM cases WHERE person=9 AND status!='closed'")[0].n, 0)
  assert.equal(callback(9).urgent, 0)
  assert.equal(view.state({ page: 'home' }).risk.work.callbacks.total, 1)
  wait(119)
  assert.equal(callback(9).status, 'queued')
  wait(2)
  assert.equal(callback(9).status, 'ringing')
  // Không ai nghe: thử lại tới hết số lần rồi mới nhờ bác sĩ.
  wait(32)
  assert.equal(ringing(9), undefined)
  assert.deepEqual([callback(9).status, callback(9).attempts], ['queued', 1])
  wait(2 * (15 * 60 + 35))
  assert.deepEqual([callback(9).status, callback(9).attempts], ['failed', 3])
  const row = s.getCase(callback(9).caseId)
  assert.deepEqual([row.priority, row.issue], [1, 'Không liên lạc được nhiều lần'])
})

test('Đang hỏi triệu chứng mà mất phản hồi thì chuyển bác sĩ xem', (t) => {
  const { s, open, wait } = setup(t)
  const c = open(9, 'Dạo này bác ăn uống kém.')
  assert.equal(c.phase, 'follow')
  s.signal(c.id, { kind: 'beat' })
  s.signal(c.id, { kind: 'ask' })
  wait(8, c.id)
  const out = s.signal(c.id, { kind: 'lost' })
  assert.equal(out.phase, 'case')
  const row = s.getCase(out.caseId)
  assert.equal(row.priority, 1)
  assert.match(row.quote, /ăn uống kém/)
})

test('Micro hỏng: báo lỗi thiết bị, không coi là người bệnh im lặng', (t) => {
  const { s, open, view, log, sent, wait } = setup(t)
  const c = open(9, DANGER)
  s.signal(c.id, { kind: 'beat', mic: 'on' })
  s.signal(c.id, { kind: 'beat', mic: 'denied' })
  s.signal(c.id, { kind: 'beat', mic: 'denied' })
  assert.equal(log(c.id).filter((x) => x.kind === 'mic').length, 1)
  assert.match(log(c.id).at(-1).note, /Lỗi thiết bị/)
  const { contact } = view.timeline(c.caseId)
  assert.deepEqual([contact.status, contact.micOk], ['live', false])
  assert(sent(c.caseId).some((n) => /không nghe được người bệnh/.test(n.message)))
  s.signal(c.id, { kind: 'ask', mic: 'denied' })
  wait(8, c.id)
  s.signal(c.id, { kind: 'lost', mic: 'denied' })
  assert.match(view.timeline(c.caseId).contact.reason, /micro không hoạt động/)
})

test('Mất mạng: máy chủ tự phát hiện, xếp gọi lại, có mạng lại chưa phải đã trả lời', (t) => {
  const { s, open, wait, view, callback } = setup(t)
  const c = open(9, DANGER)
  s.signal(c.id, { kind: 'beat', mic: 'on' })
  wait(15)
  assert.equal(view.timeline(c.caseId).contact.status, 'live')
  wait(1)
  const { contact } = view.timeline(c.caseId)
  assert.equal(contact.status, 'lost')
  assert.match(contact.reason, /mất kết nối/)
  assert.equal(callback(9).status, 'queued')
  s.signal(c.id, { kind: 'beat', mic: 'on' })
  assert.equal(view.timeline(c.caseId).contact.status, 'live')
  assert.equal(callback(9).status, 'queued')
  // Câu nói lúc mất mạng gửi bù sau.
  const out = s.signal(c.id, { kind: 'late', words: 'Bác vẫn còn khó thở' })
  assert.equal(out.caseId, c.caseId)
  assert.match(
    view
      .timeline(c.caseId)
      .events.map((e) => e.note)
      .join('\n'),
    /gửi muộn|Bác vẫn còn khó thở/,
  )
})

test('Lời khẩn gửi muộn sau khi cuộc gọi thường đã đóng vẫn thành ca khẩn', (t) => {
  const { s, open, wait } = setup(t)
  const c = open(9)
  s.signal(c.id, { kind: 'beat' })
  wait(17)
  assert.equal(s.getCall(c.id).phase, 'dropped')
  const out = s.signal(c.id, { kind: 'late', words: DANGER })
  assert.equal(out.priority, 0)
  const row = s.getCase(out.caseId)
  assert.deepEqual([row.priority, row.status, row.issue], [0, 'new', 'Đau ngực, khó thở'])
})

test('Người bệnh gác máy: ghi nhận kết thúc, giữ nguyên ca khẩn, không tự gọi lại', (t) => {
  const { s, open, wait, view, callback } = setup(t)
  const c = open(9, DANGER)
  s.signal(c.id, { kind: 'beat' })
  assert.equal(s.signal(c.id, { kind: 'hangup' }).status, 'ended')
  wait(60)
  const { item, contact } = view.timeline(c.caseId)
  assert.deepEqual([item.status, item.priority], ['new', 0])
  assert.equal(contact.status, 'ended')
  assert.match(contact.history.find((h) => h.action === 'call_hangup').note, /chủ động gác máy/)
  assert.equal(callback(9), undefined)
  assert.equal(view.alerts().total >= 1, true)
})

test('Giữ máy sau báo khẩn: lời nói thêm được ghi lại, không hạ ca, đóng ca thì ngừng gọi', (t) => {
  const { s, open, wait, callback, clock, view } = setup(t)
  const c = open(9, DANGER)
  s.signal(c.id, { kind: 'beat' })
  s.signal(c.id, { kind: 'ask' })
  wait(8, c.id)
  s.signal(c.id, { kind: 'lost' })
  const out = s.holdTurn(c.id, 'Bác thấy đỡ rồi, không sao đâu')
  assert.equal(out.priority, 0)
  assert.equal(s.getCase(c.caseId).status, 'new')
  assert.equal(callback(9).status, 'done')
  assert.equal(view.timeline(c.caseId).contact.status, 'live')

  s.signal(c.id, { kind: 'ask' })
  wait(8, c.id)
  s.signal(c.id, { kind: 'lost' })
  assert.equal(callback(9).status, 'queued')
  s.take(c.caseId, { sub: 'bs', role: 'doctor' })
  s.close(c.caseId, 'Đã gọi được người nhà', { sub: 'bs', role: 'doctor' })
  assert.equal(callback(9).status, 'cancelled')
  clock.now += minute
  wait(30)
  assert.equal(callback(9).status, 'cancelled')
  assert.throws(() => s.holdTurn(c.id, 'alo'), /đã kết thúc/)
})

test('Ngưỡng thời gian cấu hình được và bị giới hạn', (t) => {
  const { s, open, wait, view } = setup(t)
  const admin = { sub: 'qt', role: 'admin' }
  assert.throws(() => s.updateGovernance({ roster: { offlineSec: 2 } }, admin), /8 đến 60/)
  s.updateGovernance({ roster: { offlineSec: '30' } }, admin)
  assert.equal(view.governance().monitor.find((m) => m.key === 'offlineSec').value, 30)
  const c = open(9, DANGER)
  s.signal(c.id, { kind: 'beat' })
  wait(29)
  assert.equal(view.timeline(c.caseId).contact.status, 'live')
  wait(2)
  assert.equal(view.timeline(c.caseId).contact.status, 'lost')
})

test('Phân biệt câu xác nhận còn nghe và câu nói dở', () => {
  for (const x of ['Alo', 'Bác vẫn nghe đây cháu', 'Có, bác nghe rồi', 'Bác không nghe rõ'])
    assert(onlyPresence(x), x)
  for (const x of ['Bác đau ngực', 'Còn hai viên', 'Có, bác thấy mệt', 'Không'])
    assert(!onlyPresence(x), x)
  for (const x of ['Hôm nay bác hơi mệt và', 'Bác thấy đau bụng nhưng', 'Tự nhiên bác bị...'])
    assert(isUnfinished(x), x)
  for (const x of ['Có', 'Bác khỏe mà', 'Cứu bác với', 'Bác vẫn khỏe con', 'Không có'])
    assert(!isUnfinished(x), x)
})

test('Trang gọi: đếm im lặng, hỏi lại đúng số lần, chỉ gửi tín hiệu theo thứ tự', async () => {
  let time = 0,
    asks = 0,
    links = [],
    offline = false,
    status = 'live'
  const sent = []
  const limits = {
    silenceAskSec: 10,
    silenceUrgentSec: 5,
    silenceConfirmSec: 8,
    tapAskSec: 45,
  }
  const m = createCallMonitor({
    limits: () => limits,
    now: () => time,
    onAsk: () => asks++,
    onLink: (on) => links.push(on),
    send: async (id, data) => {
      if (offline) throw Object.assign(Error('mạng'), { offline: true })
      sent.push(data.kind)
      if (data.kind !== 'beat' && data.kind !== 'gap')
        status = { ask: 'asking', lost: 'lost' }[data.kind] || 'live'
      return { status, phase: 'ask', sensitive: false }
    },
  })
  const run = async (sec) => {
    for (let i = 0; i < sec * 2; i++) {
      time += 500
      m.tick()
      await new Promise(setImmediate)
    }
  }
  const events = () => sent.filter((k) => k !== 'beat')
  m.set({ handsFree: true, mic: 'on' })
  m.watch(1, false)
  await run(9)
  assert.equal(asks, 0)
  await run(1)
  assert.equal(asks, 1)
  // AI đang nói hoặc người bệnh đang nói thì không đếm im lặng.
  m.set({ speaking: true })
  await run(20)
  m.set({ speaking: false })
  await run(8)
  assert.equal(asks, 2)
  await run(8)
  assert.deepEqual(events(), ['ask', 'ask', 'lost'])
  assert(m.lost)
  m.activity()
  await run(1)
  assert.equal(events().at(-1), 'heard')
  assert(!m.lost)

  // Ca khẩn: hỏi sớm hơn và chỉ hỏi một lần.
  sent.length = asks = 0
  m.watch(1, true)
  await run(5)
  assert.equal(asks, 1)
  await run(8)
  assert.deepEqual(events(), ['ask', 'lost'])

  // Không dùng micro thì chờ lâu hơn vì chỉ biết qua thao tác chạm.
  sent.length = asks = 0
  m.set({ handsFree: false, mic: 'unused' })
  m.watch(2, false)
  await run(44)
  assert.equal(asks, 0)
  await run(1)
  assert.equal(asks, 1)

  // Mất mạng thì ngừng hỏi, có lại thì báo khoảng gián đoạn.
  offline = true
  await run(10)
  assert.deepEqual(links, [false])
  const before = asks
  await run(60)
  assert.equal(asks, before)
  offline = false
  await run(5)
  assert.deepEqual(links, [false, true])
  assert(sent.includes('gap'))
})

// Nối bộ theo dõi của trình duyệt với máy chủ thật qua mạng có thể mất gói theo từng chiều.
function linked(t, ...lines) {
  const ctx = setup(t)
  const { s, clock } = ctx
  const c = ctx.open(9, ...lines)
  const net = { drop: null, asks: 0, sent: [] }
  const m = createCallMonitor({
    limits: () => ({
      silenceAskSec: 10,
      silenceUrgentSec: 5,
      silenceConfirmSec: 8,
      tapAskSec: 45,
    }),
    now: () => clock.now,
    onAsk: () => net.asks++,
    send: async (id, data) => {
      const lost = net.drop?.(data)
      if (lost === 'request') throw Object.assign(Error('mạng'), { offline: true })
      net.sent.push(data.kind)
      const out = s.signal(id, data)
      if (lost === 'response') throw Object.assign(Error('mạng'), { offline: true })
      return out
    },
  })
  const run = async (sec, until = () => false) => {
    for (let i = 0; i < sec * 2 && !until(); i++) {
      clock.now += 500
      m.tick()
      if (i % 2) sweepCalls(s.db, clock.now)
      await new Promise(setImmediate)
    }
  }
  m.set({ handsFree: true, mic: 'on' })
  m.watch(c.id, lines.length > 0)
  const status = () =>
    s.db.prepare('SELECT status FROM call_watch WHERE callId=?').get(c.id)?.status
  return { ...ctx, c, m, net, run, status }
}

for (const side of ['request', 'response'])
  test(`Mạng chớp đúng lúc gửi câu hỏi lại, mất ${side === 'request' ? 'yêu cầu' : 'phản hồi'}: hai bên vẫn khớp`, async (t) => {
    const { m, net, run, status, view, c, log } = linked(t, DANGER)
    net.drop = (data) => (data.kind === 'ask' ? side : null)
    await run(20, () => net.asks === 1)
    // Mạng chỉ đứt 3 giây, chưa đủ để máy chủ coi là mất kết nối.
    net.drop = () => 'request'
    await run(3)
    assert.equal(m.lost, false)
    net.drop = null
    await run(6)
    assert.equal(status(), 'asking')
    assert.equal(log(c.id).filter((x) => x.kind === 'ask').length, 1)
    // Lúc đứt mạng giọng đọc có thể không phát được, nên hỏi lại thành tiếng khi có mạng.
    assert.equal(net.asks, 2)
    await run(20, () => m.lost)
    await run(2)
    assert.equal(m.lost, true)
    assert.equal(status(), 'lost')
    assert.equal(view.timeline(c.caseId).contact.callback.status, 'queued')
  })

test('Mất gói ở “mất phản hồi” và “đã phản hồi”: gửi lại một lần, không ghi trùng', async (t) => {
  const { m, net, run, status, callback, c, log } = linked(t, DANGER)
  const once = (kind) => {
    let used = false
    return (data) => (data.kind === kind && !used ? ((used = true), 'response') : null)
  }
  net.drop = once('lost')
  await run(20, () => m.lost)
  await run(6)
  assert.equal(status(), 'lost')
  assert.equal(log(c.id).filter((x) => x.kind === 'lost').length, 1)
  net.drop = once('heard')
  m.activity()
  await run(4.5)
  assert.equal(status(), 'live')
  assert.equal(callback(9).status, 'done')
  assert.equal(log(c.id).filter((x) => x.kind === 'back').length, 1)
})

test('Mất mạng lâu giữa lúc chờ trả lời: có mạng lại thì hỏi lại từ đầu, không báo lệch', async (t) => {
  const { m, net, run, status } = linked(t, DANGER)
  await run(20, () => status() === 'asking')
  net.drop = () => 'request'
  await run(25)
  assert.equal(status(), 'lost')
  net.drop = null
  await run(5)
  assert.equal(status(), 'asking')
  assert.equal(m.lost, false)
  await run(20, () => m.lost)
  await run(1)
  assert.equal(status(), 'lost')
})

test('Đang hỏi lại điều đáng lo mà cuộc gọi dừng thì vẫn có ca cho bác sĩ', (t) => {
  for (const stop of ['hangup', 'lost']) {
    const { s, all, open, wait } = setup(t)
    const c = open(9, 'Ngực bác nó sao sao ấy')
    assert.equal(c.phase, 'clarify')
    assert.equal(all('SELECT id FROM cases WHERE callId=?', c.id).length, 0)
    s.signal(c.id, { kind: 'beat' })
    if (stop === 'hangup') s.end(c.id)
    else {
      s.signal(c.id, { kind: 'ask', mic: 'on' })
      wait(8, c.id)
      s.signal(c.id, { kind: 'lost', mic: 'on' })
    }
    const found = all('SELECT priority,issue,quote FROM cases WHERE callId=?', c.id)
    assert.deepEqual(
      found.map((x) => [x.priority, x.issue]),
      [[1, 'Cần kiểm tra lời kể']],
      stop,
    )
    assert.match(found[0].quote, /Ngực bác/)
  }
})

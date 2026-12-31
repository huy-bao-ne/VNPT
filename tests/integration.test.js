import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chat, infer } from '../src/assistant.js'
import { createStore, people } from '../src/store.js'
import { createViews } from '../src/views.js'
import { smartVoice, validateWav, limiter } from '../src/voice.js'
import { wav } from '../web/voice-client.js'

const env = {
  VNPT_STT_TOKEN_ID: 'sid',
  VNPT_STT_TOKEN_KEY: 'skey',
  VNPT_STT_ACCESS_TOKEN: 'stoken',
  VNPT_TTS_TOKEN_ID: 'tid',
  VNPT_TTS_TOKEN_KEY: 'tkey',
  VNPT_TTS_ACCESS_TOKEN: 'Bearer ttoken',
}
const audio = Buffer.from(wav(new Float32Array(16000)))
const result = (object) => Response.json({ message: 'IDG-00000000', object })

test('PCM mono chuẩn 16 kHz và request STT v3 nhị phân', async () => {
  let sent
  const v = smartVoice(env, async (url, options) => {
    sent = { url, ...options }
    return result({ transcript: '  Bác vẫn khỏe. ' })
  })
  assert.deepEqual(await v.transcribe(audio), { transcript: 'Bác vẫn khỏe.' })
  assert.equal(sent.url, 'https://api.idg.vnpt.vn/stt-service/v3/standard')
  assert.equal(sent.headers.Authorization, 'Bearer stoken')
  assert.equal(sent.headers['Token-key'], 'skey')
  assert.equal(sent.headers['Token-id'], 'sid')
  assert.equal(sent.headers['save-log'], 'false')
  assert.equal(sent.headers['Content-Type'], 'audio/wav')
  // Một giây âm thanh cùng nửa giây lặng ở mỗi đầu.
  assert.equal(sent.body.length, 32044 + 32000)
  assert.throws(() => validateWav(Buffer.alloc(12)))
  const stereo = Buffer.from(audio)
  stereo.writeUInt16LE(2, 22)
  assert.throws(() => validateWav(stereo))
  assert.throws(() => validateWav(Buffer.alloc(1000000)))
})
test('TTS v2 gộp yêu cầu, cache âm thanh, không gửi token tới kho tệp', async () => {
  let requests = []
  const v = smartVoice(env, async (url, options) => {
    requests.push({ url: String(url), ...options })
    return typeof url === 'string'
      ? result({ code: 'success', playlist: [{ audio_link: 'https://idg-obs.vnpt.vn/file.wav' }] })
      : new Response(audio)
  })
  const text = 'Bác cần hỗ trợ gì ạ?'
  const [a, b] = await Promise.all([v.synthesize(text), v.synthesize(text)])
  assert.deepEqual(a, b)
  assert.deepEqual(await v.synthesize(text), audio)
  assert.equal(requests.length, 2)
  assert.equal(requests[0].url, 'https://api.idg.vnpt.vn/tts-service/v2/standard')
  assert.equal(requests[0].headers.Authorization, 'Bearer ttoken')
  assert.equal(JSON.parse(requests[0].body).text, text)
  assert.equal(JSON.parse(requests[0].body).region, 'female_north')
  assert.equal(requests[1].headers, undefined)
  assert.equal(requests[1].redirect, 'error')
  assert.doesNotMatch(JSON.stringify(v.info()), /stoken|ttoken|tkey|skey/)

  // Chấp nhận cả miền ic-smartvoice.vnpt.vn thực tế của VNPT TTS v2 và tách cache theo vùng miền + tốc độ
  const seenPayloads = []
  const v2 = smartVoice(env, async (url, options) => {
    if (typeof url === 'string') {
      seenPayloads.push(JSON.parse(options.body))
      return result({
        code: 'success',
        playlist: [{ audio_link: 'https://ic-smartvoice.vnpt.vn/voice-v2/sample.wav' }],
      })
    }
    return new Response(audio)
  })
  assert.deepEqual(
    await v2.synthesize('Xin chào bác.', { region: 'female_south', speed: 0.9 }),
    audio,
  )
  assert.deepEqual(
    await v2.synthesize('Xin chào bác.', { region: 'female_central', speed: 1.5 }),
    audio,
  )
  assert.equal(seenPayloads.length, 2)
  assert.equal(seenPayloads[0].region, 'female_south')
  assert.equal(seenPayloads[0].speed, 0.9)
  assert.equal(seenPayloads[1].region, 'female_central')
  assert.equal(seenPayloads[1].speed, 1.2)
  assert.equal(v2.info().voices.length, 6)
})
test('Thiếu token, lỗi upstream và URL audio ngoài miền được phép', async () => {
  await assert.rejects(smartVoice({}).synthesize('test'), { status: 503 })
  await assert.rejects(
    smartVoice(env, async () => new Response('', { status: 429 })).transcribe(audio),
    { status: 429 },
  )
  await assert.rejects(
    smartVoice(env, async () => new Response('', { status: 403 })).synthesize('test'),
    { status: 502 },
  )
  await assert.rejects(smartVoice(env, async () => result({ transcript: '' })).transcribe(audio), {
    status: 422,
  })
  let count = 0
  const v = smartVoice(env, async () => {
    count++
    return result({ code: 'success', playlist: [{ audio_link: 'https://example.org/file.wav' }] })
  })
  await assert.rejects(v.synthesize('test'), { status: 502 })
  assert.equal(count, 1)
})
test('Đầy kênh từ chối sớm, giải phóng sau yêu cầu cuối', async () => {
  const l = limiter(1)
  let finish
  const work = l.run(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await assert.rejects(
    l.run(() => 1),
    { status: 429 },
  )
  finish(1)
  await work
  assert.equal(l.stats.active, 0)
  assert.equal(l.stats.rejected, 1)
  assert.equal(await l.run(() => 2), 2)
})
test('AI cục bộ nhớ thời điểm rồi hỏi diễn biến trước khi mở ca', async (t) => {
  const db = createStore(':memory:', false)
  t.after(() => db.db.close())
  const c = db.start(1),
    call = db.respond(c.id, '1954', 1)
  const text = 'Dạo này bác ăn uống kém.'
  const d = await chat(call, people[0], text)
  assert.equal(d.intent, 'symptom')
  assert.equal(db.respond(c.id, text, 3, null, d).phase, 'follow')
  const reply = 'Từ sáng nay'
  const follow = db.respond(c.id, reply, 5)
  assert.equal(follow.phase, 'follow')
  assert.equal(follow.turns.at(-1).memory.field, 'trend')
  db.respond(c.id, 'Vẫn vậy', 7)
  const item = db.state().cases[0]
  assert.equal(item.quote, 'Vẫn vậy')
  assert(item.detail.includes(reply))
  assert(item.detail.includes(text))
  assert.equal(infer('Bác nghe không rõ lắm'), 'repeat')
  assert.equal(infer('Bác muốn gặp y tá'), 'human')
  assert.equal(infer('bác muốn đổi liều'), 'dose')
})
test('Mô hình chỉ chọn nhánh. Không đọc lời tự do, không hạ mức khẩn, không gửi năm sinh', async (t) => {
  const db = createStore(':memory:', false)
  t.after(() => db.db.close())
  const c = db.start(1),
    call = db.respond(c.id, '1954', 1)
  const answer = (value) => async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] })
  const request = answer({ intent: 'identity' })
  assert.equal(await chat(c, people[0], '1954', 'model', request), null)
  const d = await chat(call, people[0], 'ai vậy', 'model', request)
  assert.equal(d.source, 'llm')
  const bad = await chat(
    call,
    people[0],
    'cháu là ai',
    'model',
    answer({ intent: 'identity', text: 'untrusted' }),
  )
  assert.equal(bad.source, 'fallback')
  assert.equal(await chat(call, people[0], 'Khó thở', 'model', request), null)
  db.respond(c.id, 'Khó thở', 3, null, d)
  assert.equal(db.state().cases[0].priority, 0)
})
test('Phân trang, lọc, tổng số, phiên bản và nhật ký độc lập', (t) => {
  const s = createStore()
  t.after(() => s.db.close())
  const v = createViews(s.db)
  const a = v.state({ page: 'history' }),
    b = v.state({ page: 'history', index: '2' })
  assert.equal(a.calls.length, 20)
  assert.equal(a.total, 92)
  assert(b.calls[0].id < a.calls.at(-1).id)
  const page = v.state({ page: 'cases', q: 'tran van minh' })
  assert.equal(page.cases.length, 1)
  assert.equal(page.cases[0].person, 2)
  assert.equal(v.state({ page: 'people', q: 'nb-0002' }).total, 1)
  assert.equal(v.state({ filter: 'closed' }).cases.length, 20)
  const c = s.start(1)
  assert(v.revision() > a.revision)
  const id = s.respond(c.id, '5', 1).caseId
  assert.equal(v.timeline(id).events.length, 3)
  assert.equal(v.state({ level: '0' }).total, 2)
})

test('Ca khẩn không bị ẩn khi lọc, nhận đúng người và ghi hỗ trợ không đóng ca', (t) => {
  const s = createStore()
  t.after(() => s.db.close())
  const v = createViews(s.db)
  const actor = { sub: 'Bác sĩ trực', role: 'doctor' }
  const first = v.state({ level: '2' }).urgent.first
  assert(first)
  const call = s.start(1)
  const id = s.respond(call.id, '5', 1).caseId
  const urgentState = v.state({ page: 'cases', filter: 'closed', q: 'khong-khop' }).urgent
  assert.deepEqual(
    { total: urgentState.total, waiting: urgentState.waiting, first: urgentState.first },
    {
      total: 2,
      waiting: 2,
      first,
    },
  )
  assert.equal(urgentState.queue.length, 2)
  assert.equal(urgentState.queue[0].id, first)
  assert.throws(() => s.addCaseNote(id, 'Chưa nhận', actor))
  s.take(first, actor)
  assert.equal(v.state().cases[0].id, id)
  assert.equal(v.timeline(first).item.owner, actor.sub)
  assert.throws(() => s.addCaseNote(first, '   ', actor))
  s.addCaseNote(first, 'Đang xác minh', actor)
  assert.equal(v.timeline(first).events[0].action, 'support')
  assert.equal(v.timeline(first).item.status, 'taken')
  s.close(first, 'Đã chuyển giao cho bác sĩ', actor)
  assert.equal(v.timeline(first).item.resolution, 'manual')
  assert.throws(() => s.addCaseNote(first, 'Đã đóng', actor))
  assert.equal(v.state({ filter: 'closed', period: '24h' }).total, v.state().values.at(-1)[3])
  assert.equal(v.state({ page: 'history', period: '24h' }).total, v.state().values.at(-1)[0])
})
test('Điện thoại nhận cuộc gọi của hồ sơ ngoài trang đầu dù đã có 21 cuộc gọi mới', (t) => {
  const s = createStore()
  t.after(() => s.db.close())
  const v = createViews(s.db)
  const call = s.start(57)
  for (let i = 0; i < 21; i++) s.start(i + 1)
  const phone = v.state({ page: 'phone', person: '57' })
  assert.equal(phone.calls[0].id, call.id)
  assert.equal(phone.people.length, 60)
  assert(!('med' in phone.people[0]))
  s.end(call.id)
  assert.equal(v.state({ page: 'phone', person: 57 }).calls.length, 0)
})

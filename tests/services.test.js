import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  fixHeard,
  maxWav,
  padWav,
  shortAnswer,
  smartVoice,
  validateWav,
  withLead,
} from '../src/voice.js'
import { createVnptEcosystem } from '../src/vnpt/ecosystem.js'
import { createServiceMonitor, faultCode, serviceList } from '../src/observability/services.js'
import { summarizeTurns, turnClock } from '../src/observability/turns.js'
import { createStore } from '../src/store.js'
import { createViews } from '../src/views.js'

const SECRET = 'khoa-bi-mat-123'
const env = Object.fromEntries(
  ['STT', 'TTS', 'SMARTBOT', 'SMARTREADER', 'EKYC'].flatMap((name) =>
    ['TOKEN_ID', 'TOKEN_KEY', 'ACCESS_TOKEN'].map((k) => [`VNPT_${name}_${k}`, SECRET]),
  ),
)
const wav = readFileSync(new URL('../datasets/voice-check.wav', import.meta.url))
const reply = (status, body) => async () => new Response(body, { status })
const doctor = { sub: 'Thử', role: 'doctor' }
const input = {
  name: 'Lê Thị Thử',
  year: 1955,
  sex: 'Nữ',
  protocol: 'THA-v2.1',
  med: 'Amlodipin',
  daily: 1,
  dispensed: 30,
  days: 28,
}

test('Phân biệt khóa sai, khóa hết hạn, hết hạn mức và quá thời gian', async () => {
  for (const [request, code] of [
    [reply(401, '{"error":"invalid_token"}'), 'auth'],
    [reply(403, ''), 'auth'],
    [reply(401, 'Access token expired'), 'expired'],
    [reply(429, ''), 'quota'],
    [reply(400, 'Quota exceeded'), 'quota'],
    [reply(500, 'lỗi'), 'error'],
  ])
    await assert.rejects(smartVoice(env, request).synthesize('Xin chào'), (e) => {
      assert.equal(faultCode(e), code)
      return true
    })
  assert.equal(faultCode({ status: 504 }), 'timeout')
  assert.equal(faultCode({ code: 'ECONNREFUSED' }), 'error')
})

test('Kênh nhận dạng báo UNAVAILABLE thì chỉ thử lại đúng một lần', async () => {
  let calls = 0
  const good = JSON.stringify({
    message: 'IDG-00000000',
    object: { transcript: 'cháu ơi bác trả lời là tôi vẫn khỏe' },
  })
  const voice = smartVoice(env, async () =>
    ++calls <= 2
      ? new Response('UNAVAILABLE: io exception', { status: 400 })
      : new Response(good, { status: 200 }),
  )
  assert.equal((await voice.transcribe(wav)).transcript, 'Tôi vẫn khỏe')
  assert.equal(calls, 4, 'Hai cách nghe, mỗi cách thử lại một lần')
  calls = 0
  const dead = smartVoice(env, async () => {
    calls++
    return new Response('UNAVAILABLE', { status: 400 })
  })
  await assert.rejects(dead.transcribe(wav))
  assert.equal(calls, 4)
})

test('Thêm khoảng lặng hai đầu mà không vượt giới hạn, và sửa cụm VNPT hay nghe nhầm', () => {
  const padded = padWav(wav)
  validateWav(padded)
  assert.equal(padded.length, wav.length + 32000)
  assert(padded.subarray(44, 16044).every((x) => x === 0))
  assert.deepEqual(padded.subarray(16044, 16044 + wav.length - 44), wav.subarray(44))
  for (const size of [maxWav, maxWav - 2, maxWav - 100]) {
    const long = Buffer.alloc(size)
    wav.copy(long, 0, 0, 44)
    long.writeUInt32LE(size - 8, 4)
    long.writeUInt32LE(size - 44, 40)
    validateWav(padWav(long))
  }
  assert.equal(fixHeard('Tăng huyết app là gì'), 'Tăng huyết áp là gì')
  assert.equal(fixHeard('Tôi hơi mẹ'), 'Tôi hơi mệt')
  assert.equal(fixHeard('Tôi ở với mẹ'), 'Tôi ở với mẹ')
  assert.equal(fixHeard('Tôi thở 0 nổi'), 'Tôi thở không nổi')
  assert.equal(fixHeard('0 có'), 'Không có')
  assert.equal(fixHeard('Khoan bác đang đeo ngực'), 'Khoan bác đang đau ngực')
  assert.equal(fixHeard('Để bác đeo kính'), 'Để bác đeo kính')
  assert.equal(fixHeard('Chờ 1 chút'), 'Chờ một chút')
  for (const t of ['Còn 0 viên', 'Huyết áp 120 trên 80', 'Uống 1 viên', 'Đo được 6,0'])
    assert.equal(fixHeard(t), t)
})

test('Lời đáp ngắn được nghe hai cách cùng lúc rồi đối chiếu, trái nghĩa thì hỏi lại', async () => {
  const lead = 'Cháu ơi bác trả lời là '
  assert.equal(shortAnswer(lead + '0'), 'Không')
  assert.equal(shortAnswer(lead + 'có'), 'Có')
  assert.equal(shortAnswer(lead + '0 có'), 'Không có')
  // Không có lời sau câu dẫn, lời lạ hoặc mất câu dẫn đều phải hỏi lại, không được đoán.
  for (const text of [lead, lead + 'chùa', lead + 'ngưng thuốc', 'không', ''])
    assert.equal(shortAnswer(text), null)
  const short = wav.subarray(0, 44 + 32000)
  const one = Buffer.from(short)
  one.writeUInt32LE(one.length - 8, 4)
  one.writeUInt32LE(one.length - 44, 40)
  validateWav(padWav(withLead(one)))
  const setup = (answers) => {
    const sizes = []
    const voice = smartVoice(env, async (_, { body }) => {
      sizes.push(body.length)
      return Response.json({
        message: 'IDG-00000000',
        object: { transcript: answers[sizes.length - 1] },
      })
    })
    return { sizes, voice }
  }
  const hear = async (answers, clip = one) => {
    const x = setup(answers)
    return { ...(await x.voice.transcribe(clip)), calls: x.sizes.length }
  }
  const both = async (led, plain) => (await hear([led && lead + led, plain])).transcript
  // Lần nghe thường mất tiếng đầu câu thì lấy lần nghe kèm câu dẫn, và ngược lại.
  assert.equal(await both('chưa cháu ạ', 'Cháu ạ'), 'Chưa cháu ạ')
  assert.equal(await both('hải con', 'Chưa con ơi'), 'Chưa con ơi')
  assert.equal(await both('hải con', 'Hải quan'), 'Hải quan')
  // Một lần nghe ra dấu hiệu khẩn là đủ.
  assert.equal(await both('ho ra máu rồi con ơi', 'Ra rồi con ơi'), 'Ho ra máu rồi con ơi')
  assert.equal(await both('bác vẫn khỏe', 'Bác đau ngực'), 'Bác đau ngực')
  // “Chưa” với “rồi”, “có” với “không”, “đỡ” với “chưa đỡ”: không đoán bên nào đúng.
  for (const [led, plain] of [
    ['bác uống rồi', 'Bác chưa uống'],
    ['không có', 'Có'],
    ['thấy đỡ hơn', 'Chưa thấy đỡ hơn'],
  ])
    await assert.rejects(both(led, plain), { code: 'unclear' })
  // Mất câu dẫn thì không tin lần nghe đó.
  assert.deepEqual(await hear(['có', 'Tôi khỏe']), { transcript: 'Tôi khỏe', calls: 2 })
  // Chỉ có tiếng ồn: lần nghe thường rỗng nên lời lạ không được nhận.
  assert.equal(await both('0', ''), 'Không')
  await assert.rejects(both('chùa', ''), { code: 'unclear' })
  await assert.rejects(both('', ''), { code: 'unclear' })
  // Câu dài nghe thẳng, không ghép câu dẫn.
  const long = Buffer.concat([wav.subarray(0, 44), wav.subarray(44), wav.subarray(44)])
  long.writeUInt32LE(long.length - 8, 4)
  long.writeUInt32LE(long.length - 44, 40)
  assert(long.length > 44 + 32000 * 4)
  assert.deepEqual(await hear(['Tôi khỏe'], long), { transcript: 'Tôi khỏe', calls: 1 })
})

test('Trang trạng thái phân biệt chưa kiểm tra, thành công, lỗi và dự phòng, không lộ khóa', async () => {
  const setup = (keys, request) => {
    const vnpt = createVnptEcosystem(keys, request)
    const ping = async () => 1
    return createServiceMonitor(
      serviceList({ voice: smartVoice(keys, request), vnpt, jobs: null, read: ping, write: ping }),
    )
  }
  const states = async (rows) => Object.fromEntries((await rows).map((s) => [s.key, s.state]))
  const denied = setup(env, reply(401, SECRET))
  const before = await states(denied.list())
  assert.equal(before.stt, 'configured')
  assert.equal(before.database, 'configured')
  assert.equal(before.genai, 'fallback')
  const rows = await denied.checkAll()
  const after = await states(rows)
  for (const key of ['stt', 'tts', 'smartreader', 'ekyc']) assert.equal(after[key], 'auth', key)
  for (const key of ['database', 'rag']) assert.equal(after[key], 'ok', key)
  assert(rows.find((r) => r.key === 'stt').fallback)
  // Kể cả khi nhà cung cấp nhắc lại khóa trong câu báo lỗi, trang vẫn không được chứa khóa.
  assert.doesNotMatch(JSON.stringify(rows), new RegExp(SECRET))
  const empty = await states(setup({}, reply(500, '')).list())
  assert.equal(empty.stt, 'fallback')
  assert.equal(empty.ekyc, 'missing')
  assert.equal(denied.has('constructor'), false)
})

test('Trạng thái cập nhật theo cuộc gọi thật, câu nói không rõ không bị tính là dịch vụ hỏng', async () => {
  const monitor = createServiceMonitor({ stt: { name: 'STT', configured: () => true } })
  const state = async () => (await monitor.list())[0].state
  const fail = (e) =>
    assert.rejects(
      monitor.observe('stt', async () => {
        throw Object.assign(Error('x'), e)
      }),
    )
  await fail({ status: 400 })
  assert.equal(await state(), 'configured')
  await fail({ status: 504, code: 'timeout' })
  assert.equal(await state(), 'timeout')
  // Lấy bản đã lưu thì quá nhanh, chưa chứng tỏ dịch vụ đã chạy lại.
  await monitor.observe('stt', async () => 1)
  assert.equal(await state(), 'timeout')
  await fail({ status: 422, code: 'unclear' })
  assert.equal(await state(), 'ok')
})

test('Thời gian từng công đoạn được gom đúng lượt, tính trung vị, P95 và nguyên nhân chậm', async () => {
  const saved = []
  const clock = turnClock(async (rows) => saved.push(...rows))
  clock.heard({ callId: 1, turn: 3, pauseMs: 900, totalMs: 2000 })
  clock.note(1, 3, { stt: 200 })
  // Người bệnh nói tiếp nên câu được nhận dạng lại: chỉ tính lần cuối.
  clock.note(1, 3, { stt: 250, ai: 300 })
  clock.note(1, 3, { ai: 999 })
  clock.heard({ callId: 1, turn: 3, pauseMs: 900, totalMs: 100 })
  clock.heard({ callId: 1, turn: 3, pauseMs: 900, totalMs: 2000 })
  await clock.flush()
  assert.equal(saved.length, 1)
  assert.deepEqual(
    [saved[0].stt, saved[0].ai, saved[0].pause, saved[0].total],
    [250, 300, 900, 2000],
  )
  const rows = Array.from({ length: 20 }, (_, i) => ({
    callId: i + 1,
    turn: 3,
    pause: 900,
    stt: 200,
    ai: 100,
    tts: i > 17 ? 3000 : 500,
    total: i > 17 ? 4300 : 1800,
  }))
  const out = summarizeTurns(rows)
  const tts = out.stages.find((s) => s.key === 'tts')
  assert.deepEqual([tts.p50, tts.p95, tts.ok], [500, 3000, false])
  assert.equal(out.stages.find((s) => s.key === 'stt').ok, true)
  assert.equal(out.stages.find((s) => s.key === 'rag').ok, null)
  assert.deepEqual(out.late, {
    count: 2,
    of: 20,
    causes: [{ key: 'tts', name: 'Tạo giọng đọc câu đầu', count: 2 }],
  })
  assert.equal(out.slowest[0].slowestName, 'Tạo giọng đọc câu đầu')
})

test('Kho ghi thời gian theo hai nửa của cùng một lượt', () => {
  const store = createStore(':memory:')
  const at = Date.now()
  store.recordTimings([{ callId: 1, turn: 3, at, stt: 200 }])
  store.recordTimings([{ callId: 1, turn: 3, at, stt: 900, total: 1500 }])
  const { stages, total } = createViews(store.db).turnTimings()
  const stt = stages.find((s) => s.key === 'stt')
  assert.deepEqual([stt.count, stt.p50, total.count, total.p50], [1, 900, 1, 1500])
  assert.equal(stages.find((s) => s.key === 'ai').count, 0)
  store.db.close()
})

test('Bác sĩ tạo hồ sơ: kiểm tra dữ liệu, chặn trùng và không dựng sẵn tiền sử', () => {
  const store = createStore(':memory:')
  const views = createViews(store.db)
  for (const wrong of [
    { name: '' },
    { year: 1800 },
    { sex: '' },
    { protocol: 'KHONG-CO' },
    { daily: 0 },
    { days: '' },
  ])
    assert.throws(() => store.createPerson({ ...input, ...wrong }, doctor), { status: 422 })
  const { id } = store.createPerson(input, doctor)
  assert.throws(() => store.createPerson({ ...input, name: 'lê thị  thử' }, doctor), {
    status: 409,
  })
  const file = views.profile(id, 0)
  assert.equal(file.history12m, null)
  assert.equal(file.risk.level, 'unknown')
  assert.equal(file.cases.length + file.callHistory.length, 0)
  store.db.close()
})

test('Đổ chuông quá lâu thành cuộc gọi nhỡ, cuộc đang xác minh thì giữ nguyên', () => {
  let now = Date.now()
  const store = createStore(':memory:', true, () => now)
  const a = store.createPerson(input, doctor).id
  const b = store.createPerson({ ...input, name: 'Trần Văn Thử', sex: 'Nam' }, doctor).id
  const ringing = store.start(a, null, null, false, true)
  const answered = store.start(b)
  now += 10000
  assert.deepEqual(store.ringOut(), [])
  now += 25000
  assert.deepEqual(store.ringOut(), [ringing.id])
  assert.equal(store.getCall(ringing.id).phase, 'missed')
  assert.equal(store.getCall(answered.id).phase, 'verify')
  store.db.close()
})

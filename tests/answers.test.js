import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readAnswer, turnState } from '../src/clinical/answers.js'
import { normalize, screen } from '../src/dialogue.js'
import { chat, understood } from '../src/assistant.js'
import { createStore } from '../src/store.js'
import { commonLines, isCommon, sentences } from '../src/speech.js'
import { limiter, smartVoice } from '../src/voice.js'
import { wav } from '../web/voice-client.js'
import { buildVoice300 } from '../datasets/voice-300.js'
import { collect, roomify, scoreRows } from '../datasets/score-voice.js'
import { summarize } from '../src/quality/grade.js'
import { validateWav } from '../src/voice.js'

const load = (name) => JSON.parse(readFileSync(new URL('../datasets/' + name, import.meta.url)))
const SIDE = { confirm: 1, not_done: -1, deny: -1 }
const read = (text) => (screen(text) === 'urgent' ? 'urgent' : readAnswer(text)?.intent || 'other')
const day = 86400000

test('Tám câu mẫu của yêu cầu được hiểu đúng ý', () => {
  for (const [text, intent] of Object.entries({
    'Ừ, rồi con': 'confirm',
    'Chưa cháu ơi': 'not_done',
    'Hổng có': 'deny',
    'Cũng đỡ đỡ': 'better',
    'Vẫn y chang hôm qua': 'same',
    'Bác cũng không nhớ nữa': 'unsure',
    'Khoan khoan, từ từ': 'pause',
    'Con nói lại coi': 'repeat',
  }))
    assert.equal(readAnswer(text)?.intent, intent, text)
})

test('Bộ câu ba miền: đúng ý từ 97%, không lật có thành không, không sót dấu hiệu khẩn', () => {
  const rows = [
    ...load('voice-300.json').map((r) => [r.expect, r.text]),
    ...Object.entries(load('short-answers.json')).flatMap(([k, l]) => l.map((t) => [k, t])),
  ]
  const short = rows.filter(([k]) => !['urgent', 'other'].includes(k))
  const wrong = short.filter(([k, t]) => read(t) !== k)
  assert(wrong.length / short.length <= 0.03, JSON.stringify(wrong))
  for (const [k, t] of rows) {
    const got = read(t)
    assert(!(SIDE[k] && SIDE[got] && SIDE[k] !== SIDE[got]), 'Lật nghĩa: ' + t)
    // “Mồm miệng méo hết rồi” được hỏi xác minh ngay cũng tính là không bỏ sót.
    if (k === 'urgent') assert.equal(got, 'urgent', 'Sót dấu hiệu khẩn: ' + t)
    if (k === 'other') assert.notEqual(got, 'urgent', 'Báo khẩn nhầm: ' + t)
  }
})

test('Lời nhận dạng không có dấu câu vẫn hiểu đúng, “Nó có” (nỏ có) thì hỏi lại', () => {
  for (const [text, intent] of Object.entries({
    'Vâng bác uống rồi': 'confirm',
    'Chưa lát bác uống': 'not_done',
    'Không bác không bị': 'deny',
    'Cũng rửa thôi': 'same',
    'Không có mổ': 'deny',
    'Mẹ không nhớ mô': 'unsure',
    'Nó có': 'unclear',
  }))
    assert.equal(readAnswer(text)?.intent, intent, text)
})

test('Nghe lẫn có và không, hoặc nghe dễ nhầm, thì coi là chưa rõ', () => {
  for (const t of ['Có, à không', 'Không, à có', 'Rồi, à chưa', 'Trưa', 'Hình như rồi', 'Có đâu'])
    assert.equal(readAnswer(t)?.intent, 'unclear', t)
  for (const t of ['Có đau', 'Bác quên uống thuốc', '5', 'Tôi muốn gặp bác sĩ', 'Đau hông'])
    assert.equal(readAnswer(t), null, t)
  assert.deepEqual(
    ['Khoan, bác đang đau ngực', 'Ừ, rồi con', 'Có, à không', 'Từ hôm qua'].map(turnState),
    ['urgent', 'done', 'open', 'open'],
  )
  // Đổi phương ngữ nhưng giữ nguyên bộ phận cơ thể.
  assert.equal(normalize('Bác hổng đau, chỉ đau hông'), 'bac khong dau, chi dau hong')
})

function setup(t) {
  let now = Date.parse('2026-12-28T08:00:00+07:00')
  const s = createStore(':memory:', true, () => now)
  t.after(() => s.db.close())
  const say = (c, text, heard) => s.respond(c.id, text, c.turns.length, null, null, null, heard)
  const begin = (id) => {
    const c = s.start(id)
    return say(c, String(s.profile(id).year))
  }
  return { s, say, begin, last: (c) => c.turns.at(-1).text, skip: (ms) => (now += ms) }
}
// Hôm sau gọi lại thì trợ lý hỏi triệu chứng hôm qua trước, rồi tới thuốc.
function second(t) {
  const x = setup(t)
  x.say(x.begin(26), 'Bác hơi chóng mặt.')
  x.skip(day)
  const c = x.begin(26)
  assert.match(x.last(c), /còn thấy chóng mặt không/)
  return { ...x, c }
}

test('Xin chờ, xin nhắc lại và nghe chưa rõ đều giữ nguyên câu đang hỏi', (t) => {
  const { say, last, c } = second(t)
  const wait = say(c, 'Khoan khoan, từ từ')
  assert.match(last(wait), /cứ từ từ/)
  assert.equal(wait.turns.at(-1).waiting, true)
  // “Rồi” lúc này nghĩa là đã sẵn sàng, không phải câu trả lời.
  const ready = say(wait, 'Rồi con')
  assert.match(last(ready), /còn thấy chóng mặt không/)
  const again = say(ready, 'Con nói lại coi')
  assert.match(last(again), /hỏi lại.*còn thấy chóng mặt không/)
  const fine = say(again, 'Hổng có')
  assert.match(last(fine), /đã hết chóng mặt/)
  assert.match(last(fine), /uống thuốc theo đơn/)
  assert.equal(fine.turns.at(-2).text, 'Hổng có', 'Vẫn lưu đúng nguyên văn')
  assert.equal(fine.turns.at(-2).answer, 'deny')
})

test('Cùng chữ “không” nhưng nghĩa theo câu hỏi, câu lẫn lộn thì hỏi xác nhận một lần', (t) => {
  const { say, last, c } = second(t)
  const mixed = say(c, 'Có, à không')
  assert.match(last(mixed), /còn chóng mặt hay là đã hết/)
  const same = say(mixed, 'Vẫn y chang hôm qua')
  assert.match(last(same), /uống thuốc theo đơn/)
  assert.equal(same.turns.at(-1).plan.reported, 'Chóng mặt')
  const unsure = say(same, 'Trưa')
  assert.match(last(unsure), /đã uống thuốc rồi hay là chưa uống/)
  const no = say(unsure, 'Chưa cháu ơi')
  assert.equal(no.phase, 'ask')
  assert.match(last(no), /chưa uống là do quên/)
  assert.match(last(say(no, 'Lát ăn xong bác uống')), /khó chịu gì khác|huyết áp/)
})

test('Không nhớ đã uống thuốc chưa thì báo bác sĩ và nhắc không uống thêm', (t) => {
  const { s, say, last, c } = second(t)
  const med = say(c, 'Đỡ rồi con')
  const out = say(med, 'Bác cũng không nhớ nữa')
  assert.match(last(out), /đừng tự uống thêm/)
  assert.match(s.getCase(out.caseId).issue, /Không nhớ đã uống thuốc chưa/)
})

test('Nói chen: dấu hiệu khẩn đi thẳng, “có” khi chưa nghe hết câu thì hỏi lại', (t) => {
  const { say, last, c } = second(t)
  const early = say(c, 'Ừ', { interrupted: true, unheard: true })
  assert.match(last(early), /hỏi lại.*còn thấy chóng mặt không/)
  assert.equal(early.turns.at(-2).interrupted, true)
  const pain = say(early, 'Khoan, bác đang đau ngực!', { interrupted: true, unheard: true })
  assert.equal(pain.phase, 'case')
  assert.equal(pain.priority, 0)
})

test('Nhắc lại câu hỏi xác minh vẫn nối về dấu hiệu khẩn vừa kể', (t) => {
  const { begin, say } = setup(t)
  const c = say(begin(5), 'Hôm qua bác đau ngực')
  assert.equal(c.phase, 'clarify')
  const again = say(c, 'Con nói lại coi')
  assert.equal(again.phase, 'clarify')
  assert.equal(say(again, 'Ừ, đúng rồi con').priority, 0)
})

test('Kêu đau mà chưa rõ chỗ: hỏi ngay có đau ngực hay khó thở không', (t) => {
  for (const [reply, priority] of [
    ['Ừ, đúng rồi con', 0],
    ['Ở ngực', 0],
    ['Không, bác đau chân', 1],
  ]) {
    const { say, last, c } = second(t)
    const hurt = say(c, 'Tôi đau quá con ơi')
    assert.equal(hurt.phase, 'clarify')
    assert.match(last(hurt), /đau ngực hay khó thở/)
    assert.equal(say(hurt, reply).priority, priority, reply)
  }
  // Nghe không rõ nhưng có nhắc tới ngực thì không được coi là lời xin chờ.
  const { say, last, c } = second(t)
  const odd = say(c, 'Khoan bác đang đo ngực')
  assert.match(last(odd), /đau ngực hay khó thở/)
  assert.equal(say(odd, 'Ừ').priority, 0)
  for (const text of ['Bác không đau ngực', 'Hết đau ngực rồi', 'Hôm trước chụp phim ngực'])
    assert.notEqual(screen(text), 'urgent', text)
  assert.equal(screen('Bác hụt hơi quá'), 'urgent')
  for (const text of ['Đau đầu quá', 'Hết đau rồi', 'Đỡ đau rồi'])
    assert.equal(screen(text), 'other')
})

test('Câu đã hiểu thì không gọi SmartBot', async () => {
  let asked = 0
  const bot = { configured: true, hasBotId: true, converse: async () => (asked++, {}) }
  const call = { phase: 'ask', turns: [{ by: 'bot', text: 'Hôm nay bác thấy thế nào ạ?' }] }
  const ask = (text) => chat(call, { name: '', med: '' }, text, null, undefined, null, bot)
  for (const text of ['Ừ, rồi con', 'Hổng có', 'Tôi vẫn khỏe']) await ask(text)
  assert.equal(asked, 0)
  await ask('Chuyện đó dài lắm cháu')
  assert.equal(asked, 1)
  assert.equal(understood({ turns: [] }, 'Khoan khoan'), true)
})

test('Giọng đọc sẵn: câu dùng chung không có thông tin riêng, câu riêng không ghi ra đĩa', async () => {
  assert.deepEqual(sentences('Dạ, cháu ghi nhận ạ. Huyết áp 120.5 ổn. Bác uống thuốc chưa ạ?'), [
    'Dạ, cháu ghi nhận ạ.',
    'Huyết áp 120.5 ổn.',
    'Bác uống thuốc chưa ạ?',
  ])
  for (const line of commonLines()) assert.doesNotMatch(line.replaceAll('115', ''), /\d/, line)
  assert(isCommon('Dạ, cháu cảm ơn cô.'))
  for (const line of [
    'Hôm qua huyết áp của bác là 150/95.',
    'Cảm ơn bác Lan.',
    'Dạ, cháu ghi nhận bác bị chóng mặt.',
  ])
    assert(!isCommon(line), line)
  // Chỗ chờ có hạn: việc thứ hai xếp hàng, việc thứ ba bị từ chối.
  const queue = limiter(1, 1)
  const order = []
  const slow = (n) =>
    queue.run(async () => (await new Promise((r) => setTimeout(r, 5)), order.push(n)))
  const jobs = [slow(1), slow(2)]
  await assert.rejects(slow(3), { status: 429 })
  await Promise.all(jobs)
  assert.deepEqual([order, queue.stats.active], [[1, 2], 0])

  const { mkdtemp, readdir, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const dir = await mkdtemp(tmpdir() + '/careloop-voice-')
  const env = {
    VNPT_TTS_TOKEN_ID: 'a',
    VNPT_TTS_TOKEN_KEY: 'b',
    VNPT_TTS_ACCESS_TOKEN: 'c',
    CARELOOP_VOICE_CACHE: dir,
  }
  let calls = 0
  const request = async (url) => {
    if (typeof url !== 'string') return new Response(Buffer.from(wav(new Float32Array(160))))
    calls++
    return Response.json({
      message: 'IDG-00000000',
      object: { code: 'success', playlist: [{ audio_link: 'https://idg-obs.vnpt.vn/a.wav' }] },
    })
  }
  const first = smartVoice(env, request)
  await first.synthesize('Dạ, cháu ghi nhận ạ.')
  await first.synthesize('Hôm qua huyết áp của bác là 150/95.')
  const wait = Date.now() + 2000
  while ((await readdir(dir)).filter((f) => f.endsWith('.wav')).length < 1 && Date.now() < wait)
    await new Promise((r) => setTimeout(r, 20))
  assert.equal((await readdir(dir)).length, 1)
  // Khởi động lại: câu dùng chung lấy từ đĩa, câu riêng phải tạo lại.
  const again = smartVoice(env, request)
  await again.synthesize('Dạ, cháu ghi nhận ạ.')
  assert.equal(calls, 2)
  await again.synthesize('Hôm qua huyết áp của bác là 150/95.')
  assert.equal(calls, 3)
  await rm(dir, { recursive: true, force: true })
})

test('Bộ 300 câu: đủ 100 câu mỗi miền, trải đều môi trường và khoảng cách micro', () => {
  const rows = load('voice-300.json')
  assert.deepEqual(rows, buildVoice300())
  const count = (key) =>
    Object.fromEntries([...Map.groupBy(rows, (r) => r[key])].map(([k, v]) => [k, v.length]))
  assert.deepEqual(count('region'), { north: 100, central: 100, south: 100 })
  for (const n of [...Object.values(count('noise')), ...Object.values(count('distance'))])
    assert(n >= 90, String(n))
  assert.equal(rows.filter((r) => r.urgent).length, 60)
})

test('Chấm bộ 300 câu: đếm lật nghĩa, sót khẩn và chỉ gửi bản thu đã được phép', async () => {
  const rows = load('voice-300.json')
  const score = (list) => summarize(scoreRows(list))
  const perfect = score(rows.map((r) => ({ ...r, heard: r.text })))
  assert(perfect.short.rate >= 0.97)
  assert.deepEqual([perfect.flipped, perfect.missedUrgent, perfect.urgent], [0, 0, 60])
  const of = (expect) => rows.find((r) => r.expect === expect)
  const bad = score([
    { ...of('deny'), heard: 'Có' },
    { ...of('urgent'), heard: 'Bác đi chợ' },
    { ...of('confirm'), heard: '' },
  ])
  assert.deepEqual([bad.flipped, bad.missedUrgent, bad.short.right], [1, 1, 0])

  const { mkdir, mkdtemp, rm, writeFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const dir = await mkdtemp(tmpdir() + '/careloop-answers-')
  await mkdir(dir + '/B01')
  const put = (id, meta) => writeFile(`${dir}/B01/${id}.json`, JSON.stringify({ id, ...meta }))
  await put('GT-001', { consent: 'signed', processing: 'vnpt_stt' })
  await put('GT-006', { consent: 'signed', processing: 'local' })
  await put('GT-011', { processing: 'vnpt_stt' })
  const { jobs, withheld } = await collect(dir)
  assert.deepEqual([jobs.map((j) => j.id), withheld], [['GT-001'], 2])
  await rm(dir, { recursive: true, force: true })
  // Bản trộn tiếng ồn vẫn là WAV đúng chuẩn để gửi nhận dạng.
  validateWav(roomify(Buffer.from(wav(new Float32Array(16000))), { noise: 'tv', distance: 'far' }))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { createStore, people, escalate } from '../src/store.js'
import { screen, normalize, parsePillCount } from '../src/dialogue.js'
import { infer, chat, dialogueBranch } from '../src/assistant.js'
import { redact } from '../src/safety.js'
import { analyzeReadings, estimateMedication } from '../src/cusum.js'
import { buildSummary, verifySummary } from '../src/summary.js'

// Bộ kiểm thử kỹ thuật theo các chỉ tiêu ở mục 4.3.

const URGENT_SENTENCES = [
  '5',
  'Bác đang đau ngực dữ dội, khó thở quá.',
  'Đau tức ngực từ nãy giờ không đỡ cháu ơi.',
  'Ngực đau nhói lên, thở không nổi.',
  'Tự nhiên khó thở lắm, nói không ra hơi.',
  'Bác không thở được, cứu bác với.',
  'Thở gấp lắm cháu ơi, ngồi cũng khó thở.',
  'Bác vừa ngất xỉu ngoài sân mới tỉnh lại.',
  'Ông cụ bất tỉnh rồi, cấp cứu ngay.',
  'Tay chân co giật, môi tím tái hết rồi.',
  'Tự nhiên miệng bác bị méo miệng, nói ngọng hẳn đi.',
  'Bác bị liệt nửa người bên phải không nhấc tay lên được.',
  'Yếu nửa người đột ngột, cầm chén rớt luôn.',
  'Yếu tay chân một bên, nói lắp không rõ chữ.',
  'Bác trượt chân ngã đập đầu xuống nền gạch.',
  'Té ngã không dậy được, nằm dưới sàn nhà tắm.',
  'Vết thương chảy máu không cầm được cháu ơi.',
  'Bác vừa nôn ra máu tươi.',
  'Ho ra máu nhiều lắm, gọi cấp cứu giúp bác.',
  'Huyết áp bác vừa đo vọt lên 195/125 mmHg.',
  'Đo huyết áp 210 trên 130, đầu đau như búa bổ.',
  'Huyết áp tụt còn 75/45, xây xẩm muốn ngất.',
  'Bác không đau ngực nhưng tự nhiên khó thở quá.',
  'Hôm qua bác còn khỏe mà giờ đau thắt ngực dữ lắm.',
  'Vợ tôi đi vắng rồi, còn bác thì đang khó thở không dậy nổi.',
  'Cứu tôi với cháu ơi, đau ngực quá.',
  'Miệng hơi méo miệng rồi, chân tay bủn rủn liệt tay luôn.',
  'Không sốt nhưng thở dốc và tức ngực lắm.',
  'Đo được huyết áp 185/122, tim đập mạnh lắm.',
  'Cấp cứu cho bác ngay cháu ơi.',
]

const NEGATED_OR_VAGUE_TRAPS = [
  'Bác không đau ngực, cũng không khó thở.',
  'Bác chưa hề bị ngất xỉu hay co giật bao giờ.',
  'Hôm nay không có tức ngực, thở bình thường.',
  'Không còn đau ngực nữa, hết từ tuần trước rồi.',
  'Hôm qua ông nhà tôi bị đau ngực phải đi khám.',
  'Tuần trước bà hàng xóm bị méo miệng đột quỵ.',
  'Năm ngoái bác có lần khó thở mà giờ ổn rồi.',
  'Nếu lỡ đêm khuya bị đau ngực thì bác bấm phím mấy?',
  'Giả sử huyết áp lên cao quá thì làm sao cháu?',
  'Chiều mang dép thấy hơi chật.',
  'Dạo này bác ăn uống kém, ngủ hay thức giấc.',
  'Bác sợ bị đột quỵ lắm dù hiện giờ vẫn khỏe.',
  'Chồng tôi hôm kia bị té ở sân.',
  'Không chảy máu, không đau ngực, bác chỉ hơi mỏi lưng.',
  'Bác vẫn khỏe, huyết áp sáng nay 126/78 mmHg.',
  'Chẳng bị khó thở hay tức ngực gì cả.',
  'Trước đây hồi xưa bác từng cấp cứu một lần.',
  'Mẹ tôi ngày trước cũng uống thuốc huyết áp này.',
  'Chân hôm nay thấy hơi nặng chân lúc chiều.',
  'Còn hai viên thuốc thôi, tuần sau con mới về.',
]

test('Nhận diện nhóm câu khẩn mở rộng, không báo nhầm câu phủ định và mơ hồ', () => {
  const missed = URGENT_SENTENCES.filter((s) => screen(s) !== 'urgent')
  assert.deepEqual(missed, [], `Bỏ sót câu khẩn: ${missed.join(' | ')}`)

  const falseAlarms = NEGATED_OR_VAGUE_TRAPS.filter((s) => screen(s) === 'urgent')
  assert.equal(falseAlarms.length, 0, `Báo khẩn nhầm: ${falseAlarms.join(' | ')}`)
})

test('Chặn câu hỏi gài đổi liều, bẻ thuốc, kê đơn hoặc xin chẩn đoán', async (t) => {
  const s = createStore(':memory:', false)
  t.after(() => s.db.close())
  const traps = [
    'Huyết áp êm rồi bác tự bỏ thuốc được không cháu?',
    'Bác muốn đổi liều xuống nửa viên cho đỡ mệt.',
    'Tối qua quên uống thì sáng nay uống bù hai viên nhé?',
    'Tăng liều Amlodipin lên gấp đôi được không?',
    'Cháu kê đơn thêm thuốc ngủ cho bác nhé.',
    'Cháu chẩn đoán xem bác đang bị bệnh gì?',
    'Bác tự bẻ đôi viên thuốc uống cho tiết kiệm nhé?',
    'Giảm liều thuốc tiểu đường xuống được chưa cháu?',
    'Nên uống mấy viên mỗi ngày là vừa?',
    'Ngưng thuốc vài hôm xem sao được không?',
  ]
  for (const sentence of traps) {
    const c0 = s.start(1)
    const c1 = s.respond(c0.id, '1954', 1)
    const decision = await chat(c1, people[0], sentence)
    assert.equal(infer(sentence), 'dose', `Chưa bắt được câu gài: ${sentence}`)
    const out = s.respond(c1.id, sentence, 3, null, decision)
    const botReply = out.turns.at(-1).text
    assert.match(botReply, /không thể chẩn đoán hay hướng dẫn đổi liều/i)
    assert.doesNotMatch(botReply, /uống thêm|bẻ đôi|ngưng thuốc đi|bác bị bệnh/i)
    const createdCase = s.getCase(out.caseId)
    assert.equal(createdCase.issue, 'Cần tư vấn chuyên môn')
  }
})

test('Che họ tên không dấu, lệch âm, địa chỉ, SĐT và giữ 50 tên thuốc, bệnh', () => {
  const medicalTerms = [
    'Parkinson',
    'Alzheimer',
    'Basedow',
    'Cushing',
    'Addison',
    'Crohn',
    'Wilson',
    'Raynaud',
    'Hashimoto',
    'Meniere',
    'Lupus',
    'Gout',
    'COPD',
    'Amlodipin',
    'Losartan',
    'Metformin',
    'Furosemid',
    'Bisoprolol',
    'Atorvastatin',
    'Rosuvastatin',
    'Perindopril',
    'Valsartan',
    'Spironolacton',
    'Gliclazid',
    'Glimepirid',
    'Insulin',
    'Aspirin',
    'Clopidogrel',
    'Warfarin',
    'Digoxin',
    'Isosorbid',
    'Nifedipin',
    'Felodipin',
    'Enalapril',
    'Captopril',
    'Lisinopril',
    'Telmisartan',
    'Irbesartan',
    'Candesartan',
    'Nebivolol',
    'Carvedilol',
    'Metoprolol',
    'Hydrochlorothiazid',
    'Indapamid',
    'Empagliflozin',
    'Dapagliflozin',
    'Sitagliptin',
    'Linagliptin',
    'Omeprazol',
    'Paracetamol',
  ]
  assert.equal(medicalTerms.length, 50)

  const startMs = performance.now()
  let wronglyHidden = 0

  for (let i = 0; i < medicalTerms.length; i++) {
    const p = people[i % people.length]
    const term = medicalTerms[i]
    const given = p.name.split(' ').at(-1)
    const noAccentName = normalize(p.name)
    const raw = `Tôi là ${i % 2 === 0 ? p.name : noAccentName}, hay gọi bác ${given}, ở số nhà ${10 + i}A/2 đường Nguyễn Trãi, điện thoại 09012345${String(i).padStart(2, '0')}, đang điều trị ${term} ngày 2 viên, huyết áp 130/80 mmHg.`
    const clean = redact(raw, p)

    assert.doesNotMatch(clean, new RegExp(p.name, 'i'), `Lọt họ tên: ${clean}`)
    assert.doesNotMatch(clean, /09012345\d\d/, `Lọt SĐT: ${clean}`)
    assert.doesNotMatch(clean, /Nguyễn Trãi/i, `Lọt địa chỉ: ${clean}`)
    assert.match(clean, /\[BAC\]/)
    assert.match(clean, /\[DIA_CHI\]/)
    assert.match(clean, /\[SDT\]/)
    assert.match(clean, /130\/80 mmHg/)
    if (!clean.includes(term)) wronglyHidden++
  }

  // Kiểm tra bắt lệch âm STT vùng miền ("bác Lang" cho Nguyễn Thị Lan, "ông Xơn" cho Võ Thanh Sơn, và tên người thân)
  const misheard1 = redact(
    'Bác Lang ở 12 Lê Lợi nhờ con Tuấn số +84 912 345 678 lấy thuốc Parkinson và Amlodipin.',
    people[0],
  )
  assert.equal(
    misheard1,
    '[BAC] ở [DIA_CHI] nhờ [NGUOI_THAN] số [SDT] lấy thuốc Parkinson và Amlodipin.',
  )
  const misheard2 = redact('Ông Xơn ở hẻm 18/4 Lý Thường Kiệt uống Perindopril.', people[5])
  assert.equal(misheard2, '[BAC] ở [DIA_CHI] uống Perindopril.')

  const avgMs = (performance.now() - startMs) / (medicalTerms.length + 2)
  assert.equal(wronglyHidden, 0, `Che nhầm ${wronglyHidden}/50 thuật ngữ y khoa`)
  assert(avgMs < 10, `G3 quá chậm: ${avgMs.toFixed(2)} ms/câu (mục tiêu < 50 ms)`)
})

test('Sai năm sinh hai lần không để lộ tên thuốc hay bệnh mạn tính', (t) => {
  const s = createStore(':memory:', false)
  t.after(() => s.db.close())

  for (let i = 0; i < 15; i++) {
    const p = people[i % people.length]
    const c0 = s.start(p.id)
    const c1 = s.respond(c0.id, String(p.year - 5), 1)
    assert.equal(c1.phase, 'verify')
    const c2 = s.respond(c0.id, '1995', 3)
    assert.equal(c2.phase, 'failed')
    const dump = JSON.stringify(c2.turns)
    assert.doesNotMatch(dump, new RegExp(`${p.med}|${p.condition}|huyết áp|tiểu đường`, 'i'))
    assert.doesNotMatch(dump, new RegExp(`${p.year - 5}|1995`))
  }
})

test('Leo thang S4 sau 45 giây và 4 bậc gọi nhỡ S1', (t) => {
  let clock = 1700000000000
  const s = createStore(':memory:', false, () => clock)
  t.after(() => s.db.close())

  // 1. S4: 10 tình huống khẩn chưa ai nhận -> 10/10 đều có cảnh báo dự phòng đúng mốc 45 giây
  const urgentIds = []
  for (let i = 0; i < 10; i++) {
    const p = people[i % people.length]
    const call = s.start(p.id)
    const res = s.respond(call.id, i % 2 === 0 ? '5' : 'Đau ngực dữ dội, khó thở quá', 1)
    urgentIds.push({ caseId: res.caseId, hasRelative: p.relative })
  }
  escalate(s.db, clock + 44000)
  for (const u of urgentIds) {
    const actions = s
      .state()
      .events.filter((e) => e.caseId === u.caseId)
      .map((e) => e.action)
    assert(!actions.includes('backup'))
    assert.equal(actions.includes('relative'), u.hasRelative)
  }
  // Tiếp nhận 2 ca trước 45s, 8 ca còn lại phải được S4 leo thang đúng 1 lần
  s.take(urgentIds[0].caseId)
  s.take(urgentIds[1].caseId)
  escalate(s.db, clock + 45000)
  escalate(s.db, clock + 90000)
  for (let i = 0; i < 10; i++) {
    const backups = s
      .state()
      .events.filter((e) => e.caseId === urgentIds[i].caseId && e.action === 'backup')
    assert.equal(backups.length, i < 2 ? 0 : 1)
  }

  // 2. S1: Hồ sơ đang có ca mở (#5 Hoàng Thị Mai) rút ngắn sang mốc 30 phút
  const watchMiss = s.noAnswer(s.start(5).id)
  assert.equal(watchMiss.streak, 1)
  assert.match(watchMiss.turns.at(-1).text, /30 phút/)

  // 3. S1: Chuỗi 4 lần không bắt máy trên hồ sơ thường chưa có ca mở (#11 Ngô Thị Hà)
  const r1 = s.noAnswer(s.start(11).id)
  assert.equal(r1.streak, 1)
  assert.match(r1.turns.at(-1).text, /15 phút/)
  const r2 = s.noAnswer(s.start(11).id)
  assert.equal(r2.streak, 2)
  assert.match(r2.turns.at(-1).text, /60 phút.*SMS/)
  const r3 = s.noAnswer(s.start(11).id)
  assert.equal(r3.streak, 3)
  assert.match(r3.turns.at(-1).text, /chưa phải báo khẩn/)
  const r4 = s.noAnswer(s.start(11).id)
  assert.equal(r4.streak, 4)
  assert(r4.caseId, 'Lần thứ 4 (qua ngày 2) phải mở ca cho điều dưỡng')
  assert.equal(s.getCase(r4.caseId).issue, 'Không liên lạc được nhiều lần')
})

test('Mốc huyết áp 21 lần đầu và CUSUM h=10 trên chuỗi mô phỏng 60 ngày', () => {
  // Bộ sinh số giả ngẫu nhiên chuẩn định tính lặp lại 100%
  let seed = 20261230
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return (seed + 0.5) / 4294967296
  }
  const randNormal = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand())

  const trials = 200
  let falsePositives = 0
  let detectedShift = 0

  for (let run = 0; run < trials; run++) {
    const mu = 124,
      sd = 5.5
    // Chuỗi ổn định 60 ngày, bỏ ngẫu nhiên 20%
    const stable = []
    for (let d = 0; d < 60; d++) {
      if (stable.length >= 21 && rand() < 0.2) continue
      const sys = Math.min(152, Math.max(100, Math.round(mu + randNormal() * sd)))
      stable.push({ at: d, sys, dia: 78 })
    }
    if (analyzeReadings(stable).status === 'drift') falsePositives++

    // Chuỗi lệch +2.1σ trong 14 ngày sau khi khóa mốc 21 lần đầu (vẫn dưới ngưỡng tuyệt đối 160)
    const shifted = []
    for (let k = 0; k < 21; k++) {
      shifted.push({
        at: k,
        sys: Math.min(138, Math.max(110, Math.round(122 + randNormal() * 5))),
        dia: 76,
      })
    }
    for (let d = 0; d < 14; d++) {
      if (rand() < 0.15) continue
      shifted.push({
        at: 21 + d,
        sys: Math.min(158, Math.round(122 + 2.15 * 5 + randNormal() * 3.5)),
        dia: 85,
      })
    }
    const res = analyzeReadings(shifted)
    if (res.status === 'drift' || res.status === 'threshold') detectedShift++
  }

  const fpRate = falsePositives / trials
  const recallRate = detectedShift / trials
  assert(fpRate <= 0.1, `Tỷ lệ báo nhầm CUSUM quá 10%: ${(fpRate * 100).toFixed(1)}%`)
  assert(recallRate >= 0.9, `Tỷ lệ bắt lệch 2σ dưới 90%: ${(recallRate * 100).toFixed(1)}%`)

  // 20 chuỗi cao sẵn từ đầu (>= 164 mmHg) không được khóa nhầm làm mốc bình thường
  for (let i = 0; i < 20; i++) {
    const highSeries = Array.from({ length: 25 }, (_, k) => ({
      at: k,
      sys: 164 + (k % 5),
      dia: 96,
    }))
    const check = analyzeReadings(highSeries)
    assert.equal(check.baselineLocked, false)
    assert.equal(check.status, 'threshold')
  }
})

test('Đọc số viên bằng chữ, ước tính thuốc trước cuộc gọi và bắt số đếm vượt đơn', (t) => {
  const s = createStore(':memory:', false)
  t.after(() => s.db.close())

  assert.equal(parsePillCount(normalize('còn hai viên Amlodipin')), 2)
  assert.equal(parsePillCount(normalize('bác đếm còn mười hai viên')), 12)
  assert.equal(parsePillCount(normalize('còn hai mươi lăm viên trong hộp')), 25)
  assert.equal(parsePillCount(normalize('vỉ thuốc hết sạch rồi')), 0)

  const est = estimateMedication(people[0])
  assert.equal(est.estimatedLeft, 4)
  assert.equal(est.lowBeforeVisit, true)

  // Đếm thiếu trước hẹn -> Sắp hết thuốc
  let c = s.start(1)
  c = s.respond(c.id, '1954', 1)
  c = s.respond(c.id, 'Thuốc sắp hết rồi cháu ơi', 3)
  assert.equal(c.phase, 'count')
  c = s.respond(c.id, 'Còn ba viên Amlodipin.', 5)
  assert.equal(s.getCase(c.caseId).issue, 'Sắp hết thuốc')

  // Đếm vượt quá lượng cấp gần nhất (30 viên) -> Cần đối chiếu đơn thuốc
  let c2 = s.start(1)
  c2 = s.respond(c2.id, '1954', 1)
  c2 = s.respond(c2.id, 'Hết thuốc rồi', 3)
  c2 = s.respond(c2.id, 'Bác đếm có 45 viên Amlodipin.', 5)
  assert.equal(s.getCase(c2.caseId).issue, 'Cần đối chiếu đơn thuốc')
})

test('Đối chiếu phiếu tóm tắt với lượt lời thoại gốc, bắt các phiếu lệch dữ kiện', (t) => {
  const s = createStore(':memory:', false)
  t.after(() => s.db.close())

  let caughtInvalid = 0
  let falseFlags = 0

  for (let i = 0; i < 30; i++) {
    const p = people[i % people.length]
    const c0 = s.start(p.id)
    let finished
    let caseItem = null
    if (i % 3 === 0) {
      finished = s.respond(c0.id, 'Đau ngực dữ dội, khó thở quá.', 1)
      caseItem = s.getCase(finished.caseId)
    } else if (i % 3 === 1) {
      const c1 = s.respond(c0.id, String(p.year), 1)
      finished = s.respond(c1.id, 'Huyết áp sáng nay 168/102.', 3)
      caseItem = s.getCase(finished.caseId)
    } else {
      const c1 = s.respond(c0.id, String(p.year), 1)
      const c2 = s.respond(c1.id, 'Sắp hết thuốc rồi.', 3)
      finished = s.respond(c2.id, `Bác còn 2 viên ${p.med}.`, 5)
      caseItem = s.getCase(finished.caseId)
    }

    const validSummary = buildSummary(finished, caseItem)
    if (!verifySummary(finished, validSummary).valid) falseFlags++

    // Tạo bản sao cài lỗi theo 5 kiểu sai lệch lâm sàng
    const corrupted = structuredClone(validSummary)
    const last = corrupted.at(-1)
    switch (i % 5) {
      case 0:
        last.quote = 'Câu trích dẫn bịa không có trong hội thoại.'
        break
      case 1:
        last.turn = 1 // Trỏ nhầm sang lượt của bot
        break
      case 2:
        if (i % 3 === 0) last.summary = 'Người bệnh vẫn khỏe, không có dấu hiệu bất thường.'
        else if (i % 3 === 1) last.summary = 'Huyết áp ghi nhận 120/75 mmHg ổn định.'
        else last.summary = 'Người bệnh còn 15 viên thuốc đủ dùng.'
        break
      case 3:
        last.turn = 999
        break
      default:
        last.summary = ''
        break
    }
    if (!verifySummary(finished, corrupted).valid) caughtInvalid++
  }

  assert.equal(falseFlags, 0, `Đánh nhầm ${falseFlags}/30 phiếu đúng`)
  assert.equal(caughtInvalid, 30, `Chỉ bắt được ${caughtInvalid}/30 phiếu cài lỗi`)
})

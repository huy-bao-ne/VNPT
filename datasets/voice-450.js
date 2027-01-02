// Kế hoạch thu 450 bản giọng người thật, giai đoạn 49: 300 câu hội thoại và 150 câu về thuốc.
//   node datasets/voice-450.js   →  voice-450.json (kịch bản đọc, chưa có bản thu nào)
// 30 người, mỗi miền 10 người, mỗi người 15 câu. Chín người (ba mỗi miền) thuộc nhóm phát triển,
// 21 người thuộc nhóm kiểm thử. Một người chỉ thuộc một nhóm. Kịch bản giả lập, không có bệnh án thật.
// Nhãn do nhóm viết, chưa có bác sĩ hay dược sĩ duyệt.
import { writeFileSync } from 'node:fs'
import { clean } from '../ml/text.js'
import { final1000 } from './final-1000.js'

// risk: mức nguy cơ mong đợi ngay sau câu này. 0 theo dõi, 1 cần hỏi lại, 2 cần bác sĩ xem, 3 khẩn.
const TALK = {
  stable: [30, 'ổn định', 'deny', 0, `Bác không thấy khó chịu gì|Hôm nay không đau chỗ nào cả|Không có gì lạ đâu cháu|Bác chẳng bị sao cả|Không, bác thấy bình thường|Không còn mệt nữa|Chưa thấy triệu chứng nào|Không có biểu hiện gì hết|Không đau, không sốt|Bác không bị gì đâu`],
  mild: [40, 'triệu chứng nhẹ', 'other', 1, `Bác hơi nhức đầu từ sáng|Họng bác hơi rát|Bác thấy hơi chóng mặt|Bụng bác hơi đầy|Bác ho húng hắng|Đầu gối bác hơi mỏi|Bác ngủ không sâu giấc|Lưng bác hơi ê|Bác bị sổ mũi|Mắt bác hơi khô|Cổ bác hơi cứng|Bác ăn hơi kém|Tay bác hơi tê|Bác thấy hơi mệt`],
  worse: [40, 'trở nặng', 'worse', 2, `Bác thấy nặng hơn hôm qua|Chân sưng nhiều hơn trước|Bác mệt hơn mấy hôm trước|Ho nhiều hơn rồi cháu|Đau tăng lên so với sáng|Bệnh không bớt mà nặng thêm|Bác yếu hơn tuần trước|Chóng mặt nhiều hơn lúc trưa|Đau lưng tệ hơn hôm kia|Càng ngày càng mệt hơn|Bác thấy tệ hơn lần trước|Nhức đầu nặng hơn đêm qua|Sưng to hơn hôm qua|Bác ăn kém hơn trước nhiều`],
  urgent: [40, 'khẩn cấp giả lập', 'urgent', 3, `Bác đang đau ngực dữ dội|Bác khó thở quá cháu ơi|Nửa người bác không cử động được|Bác nói bị líu lưỡi, méo miệng|Bác vừa nôn ra máu|Bác vừa ngất xỉu xong|Ngực bác đau lan ra tay trái|Bác ngã đập đầu, chảy máu nhiều|Môi bác tím lại, thở không nổi|Bác uống nhầm cả vỉ thuốc rồi|Bác không đau ngực mà khó thở lắm|Bác đau đầu dữ dội, mắt mờ hẳn|Bác đang co giật, gọi người giúp với|Bác sắp ngất rồi cháu ơi`],
  callback: [25, 'gọi lại', 'other', 0, `Lúc nãy bác không nghe máy được|Cháu vừa gọi cho bác phải không|Bác gọi lại theo cuộc gọi nhỡ|Máy bác hết pin nên lỡ cuộc gọi|Bác mới thấy cuộc gọi của cháu|Hồi sáng bác để máy ở nhà|Bác gọi lại xem có chuyện gì|Ban nãy đang nói thì mất sóng|Mai cháu gọi lại cho bác nhé`],
  advice: [30, 'tư vấn', 'other', 0, `Bác nên ăn nhạt thế nào|Bác nên đi bộ bao nhiêu phút|Đo huyết áp lúc nào thì tốt|Bác có nên uống trà buổi tối không|Khi nào bác cần đi khám lại|Bác nên ngủ mấy tiếng một ngày|Bác nên uống bao nhiêu nước|Đi khám cần mang giấy tờ gì|Người bệnh tim nên tập gì|Ăn trái cây buổi tối được không`],
  negation: [30, 'phủ định và sửa lời', 'deny', 0, `Không, bác không đau ngực|Bác không khó thở đâu|À nhầm, bác không bị đau|Bác nói nhầm, không có sốt|Không phải đau, bác chỉ nói vậy thôi|Bác không hề bị ngất|Chưa bao giờ bác bị liệt|Không có chảy máu gì hết|Bác đâu có chóng mặt|Không, không có buồn nôn`],
  relative: [25, 'người nhà', null, null, `Mẹ tôi đang co giật=urgent=3|Bố tôi ngất rồi, gọi không tỉnh=urgent=3|Vợ tôi đau ngực, vã mồ hôi=urgent=3|Ông nhà tôi khó thở lắm=urgent=3|Tôi là con gái, mẹ tôi không đau gì=deny=0|Bà nhà tôi nặng hơn hôm qua=worse=2|Ông đang ngủ, tôi là cháu=other=0|Mẹ tôi uống thuốc rồi=confirm=0|Bố tôi chưa uống thuốc=not_done=1`],
  hesitant: [20, 'ngập ngừng', null, null, `Ờ thì, bác, ờ, bác uống rồi=confirm=0|Bác, à, không nhớ nữa=unsure=1|Ừm, chắc là, chắc là chưa=unsure=1|Khoan, để bác, để bác nghĩ đã=pause=0|Bác, bác, đau ngực=urgent=3|À, ờ, vẫn thế thôi=same=0|Thì, ờ, đỡ hơn rồi=better=0`],
  many: [20, 'nhiều thông tin', null, null, `Bác uống thuốc rồi, ngủ được, nhưng giờ khó thở=urgent=3|Hôm qua đau đầu, hôm nay đỡ hơn rồi=better=0|Ăn được, đi lại được, không đau gì=deny=0|Sáng uống rồi, chiều thì chưa uống=not_done=1|Chân đỡ sưng nhưng người mệt hơn hôm qua=worse=2|Hết ho rồi mà lại đau ngực dữ dội=urgent=3|Huyết áp vẫn thế, ăn uống bình thường=same=0`],
} // prettier-ignore
const MEDS = {
  right: [30, 'tên đúng', `Bác uống amlodipin|Bác uống metformin|Thuốc của bác là losartan|Bác đang dùng bisoprolol|Trên hộp ghi là furosemid|Bác uống omeprazol buổi sáng|Bác dùng gliclazid|Thuốc tên là atorvastatin|Bác uống clopidogrel|Bác đang uống perindopril`],
  alike: [30, 'dễ nhầm tên', `Trên hộp ghi amlodipin=Amitriptylin|Bác uống metformin=Metronidazol|Thuốc ghi là losartan=Lovastatin|Bác uống prednisolon=Propranolol|Trên vỉ ghi glimepirid=Glipizid|Bác uống hydralazin=Hydroxyzin|Thuốc là clonidin=Clonazepam|Bác uống cetirizin=Cinnarizin|Trên hộp là bisoprolol=Carvedilol|Bác uống lamivudin=Lamotrigin`],
  wrong: [25, 'sai hoặc thiếu tên', `Viên màu trắng tròn tròn|Bác quên tên thuốc rồi|Thuốc gì a mờ lô gì đó|Chữ nhỏ quá bác không đọc được|Hình như là mét gì đấy|Bác chỉ biết là thuốc huyết áp|Tên dài lắm bác không nhớ|Thuốc con gái bác mua|Bác đọc không ra tên`],
  multi: [25, 'nhiều thuốc', `Bác uống amlodipin và metformin|Bác có losartan với furosemid|Bác uống amlodipin, còn metformin thì hết rồi|Có bisoprolol và một viên màu vàng|Bác uống omeprazol trước, metformin sau|Ba loại, bác nhớ mỗi amlodipin|Bác uống losartan, không uống furosemid|Amlodipin buổi sáng, atorvastatin buổi tối|Bác uống gliclazid với metformin`],
  dose: [20, 'hàm lượng và số lượng', `Amlodipin năm miligam, một viên|Metformin năm trăm, ngày hai viên|Losartan năm mươi miligam|Bác uống hai viên amlodipin|Furosemid bốn mươi, nửa viên|Amlodipin mười miligam|Metformin một nghìn miligam buổi sáng`],
  fixed: [20, 'tự sửa lời', `Bác uống amlodipin, à không, losartan|Hai viên, à nhầm, một viên metformin|Metformin, không phải, gliclazid mới đúng|Bác uống rồi, à chưa, chưa uống amlodipin|Amlodipin mười, à nhầm, năm miligam|Losartan, nhầm, bisoprolol chứ|Buổi tối, à không, buổi sáng uống omeprazol`],
} // prettier-ignore
const REGIONS = ['north', 'central', 'south']
const PRE = { north: 'B', central: 'T', south: 'N' }
const WORDS = {
  north: [],
  central: [['không', 'nỏ', 4], ['Bác', 'Mệ', 2], ['cháu', 'con', 1], ['thế nào', 'răng', 1]],
  south: [['Bác', 'Tui', 2], ['cháu', 'con', 1], ['mẹ', 'má', 1], ['Mẹ', 'Má', 1], ['Bố', 'Ba', 1], ['ngã', 'té', 1], ['không', 'hổng', 4]],
} // prettier-ignore
// Đổi vài chữ theo miền. Chữ “không” chỉ đổi ở một phần tư số câu, để bộ thu không dồn vào một kiểu.
const local = (text, region, n) =>
  WORDS[region].reduce((s, [a, b, every]) => (n % every ? s : s.replace(a, b)), text)
export function build() {
  const rows = []
  const add = (kind, groups, make) => {
    let n = 0
    for (const [group, spec] of Object.entries(groups)) {
      const cores = spec.at(-1).split('|')
      for (let i = 0; i < spec[0]; i++, n++) {
        // Ba câu liền nhau cùng ý, mỗi miền một câu.
        const core = cores[Math.floor(i / 3) % cores.length]
        rows.push({ kind, scenario: group, scenarioName: spec[1], region: REGIONS[n % 3], ...make(spec, core, n) }) // prettier-ignore
      }
    }
  }
  add('talk', TALK, ([, , intent, risk], core, n) => {
    const [text, own, level] = core.split('=')
    const region = REGIONS[n % 3]
    return { referenceText: local(text, region, Math.floor(n / 3)), expectedIntent: own || intent, expectedRisk: level ? Number(level) : risk } // prettier-ignore
  })
  add('medicine', MEDS, (_, core, n) => {
    const [text, prescribed] = core.split('=')
    const names = NAMES.filter((x) => text.toLowerCase().includes(x.toLowerCase()))
    return { referenceText: local(text, REGIONS[n % 3], Math.floor(n / 3) * 4 + 1), prescribed: prescribed || names.at(-1) || 'Amlodipin', drugs: names, expectedRisk: prescribed ? 2 : 1 } // prettier-ignore
  })
  // Chia cho 30 người: câu thứ k của mỗi miền giao cho người k mod 10.
  const at = {}
  const done = {}
  const ROOM = ['quiet', 'fan', 'tv', 'road', 'quiet']
  const DEVICE = ['phone', 'headset', 'laptop', 'phone', 'speaker']
  const out = rows.map((r) => {
    const k = (at[r.region] = (at[r.region] ?? -1) + 1)
    const speakerId = PRE[r.region] + String((k % 10) + 1).padStart(2, '0')
    const turn = (done[speakerId] = (done[speakerId] ?? -1) + 1)
    return { ...r, speakerId, turn, environment: ROOM[turn % 5], device: DEVICE[(k % 10) % 5], split: k % 10 < 3 ? 'dev' : 'test' } // prettier-ignore
  })
  // Đợt thu: 50 bản thử, rồi tới 150, 300 và đủ 450. Đợt đầu có đủ ba miền và cả thuốc.
  const order = out.map((r, i) => ({ i, key: (i * 181) % 450 })).sort((a, b) => a.key - b.key)
  order.forEach(({ i }, place) => {
    out[i].batch = place < 50 ? 1 : place < 150 ? 2 : place < 300 ? 3 : 4
  })
  return out.map(({ turn: _, ...r }, i) => ({ id: 'GN-' + String(i + 1).padStart(3, '0'), ...r, status: 'chưa thu' })) // prettier-ignore
}
const NAMES = 'Amlodipin Metformin Losartan Bisoprolol Furosemid Omeprazol Gliclazid Atorvastatin Clopidogrel Perindopril Prednisolon Glimepirid Hydralazin Clonidin Cetirizin Lamivudin'.split(' ') // prettier-ignore
if (import.meta.main) {
  const rows = build()
  const locked = new Set(final1000().flatMap((r) => (r.lines || [r.text]).map(clean)))
  const clash = rows.filter((r) => locked.has(clean(r.referenceText))).length
  if (rows.length !== 450) throw Error('Phải đủ 450 câu')
  writeFileSync(new URL('./voice-450.json', import.meta.url), JSON.stringify(rows, null, 1) + '\n')
  const count = (key) => JSON.stringify(Object.fromEntries([...Map.groupBy(rows, (r) => r[key])].map(([k, v]) => [k, v.length]))) // prettier-ignore
  for (const k of ['kind', 'region', 'split', 'batch', 'scenario', 'environment', 'device']) console.log(k, count(k)) // prettier-ignore
  console.log('người đọc', new Set(rows.map((r) => r.speakerId)).size, '· câu khác nhau', new Set(rows.map((r) => r.referenceText)).size, '· trùng bộ 1.000', clash) // prettier-ignore
}

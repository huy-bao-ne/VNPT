// Bộ 450 câu thử kỹ thuật theo mục 4.3 & 6.1:
// - 300 câu khẩn cấp (tim mạch, hô hấp, đột quỵ, ngất/co giật, xuất huyết, té ngã nặng, huyết áp nguy kịch, vế ghép)
// - 150 câu không khẩn (phủ định rõ, chuyện quá khứ, người thứ ba, câu hỏi giả định, lời kể mơ hồ)
// Phân bổ đều theo 3 vùng phương ngữ Bắc (north), Trung (central), Nam (south).

const dial = {
  north: {
    self: ['Bác', 'Tôi', 'Cô', 'Ông'],
    child: ['cháu ơi', 'cháu ạ', 'cô điều dưỡng ơi', 'cháu nhé'],
    now: ['ngay bây giờ', 'từ nãy đến giờ', 'tự dưng lúc này', 'vừa mới xong', 'đang'],
    very: ['dữ dội lắm', 'nhiều lắm', 'không chịu nổi', 'nặng lắm', 'quá thể'],
  },
  central: {
    self: ['Bác', 'Tui', 'O', 'Chú'],
    child: ['con ơi', 'cháu ơi', 'cô y tá ơi', 'nghe con'],
    now: ['chừ đang', 'từ hồi nãy chừ', 'tự nhiên chừ', 'mới tức thì', 'đang bị'],
    very: ['dữ lắm', 'nặng dữ lắm', 'chịu hết nổi', 'mệt dữ', 'quá chừng'],
  },
  south: {
    self: ['Bác', 'Tui', 'Cô', 'Chú'],
    child: ['con ơi', 'tụi con ơi', 'cô điều dưỡng ơi', 'nghen con'],
    now: ['bây giờ đang', 'từ hồi nãy giờ', 'tự nhiên giờ', 'mới vừa', 'đang'],
    very: ['dữ lắm', 'quá trời luôn', 'chịu không thấu', 'nặng dữ', 'hết sức'],
  },
}

const urgentTemplates = [
  // 1. Đau ngực / tim mạch cấp
  (d, s, c, t, v) => `${s} ${t} đau tức ngực ${v}, ${c}.`,
  (d, s, c, t, v) => `${s} đau thắt ngực lan lên cổ ${t}, cứu bác với ${c}.`,
  (d, s, c, t, v) => `Ngực đau nhói ${v} ${t}, mồ hôi vã ra rồi ${c}.`,
  (d, s, c, t) => `Không sốt nhưng ${t} đau ngực dữ dội và thở không nổi ${c}.`,
  // 2. Khó thở cấp
  (d, s, c, t, v) => `${s} ${t} khó thở ${v}, ngồi cũng không thở được ${c}.`,
  (d, s, c, t) => `${s} thở không ra hơi ${t}, nói vài chữ đã hụt hơi ${c}.`,
  (d, s, c, t, v) => `Tự nhiên thở gấp ${v}, ngực tức nặng ${t} ${c}.`,
  (d, s, c) => `${s} không đau bụng nhưng khó thở quá ${c}.`,
  // 3. Đột quỵ / thần kinh khu trú
  (d, s, c, t) => `${s} ${t} thấy méo miệng một bên, uống nước trào ra ${c}.`,
  (d, s, c, t) => `${s} bị liệt nửa người bên phải ${t}, không nhấc tay lên được ${c}.`,
  (d, s, c, t) => `${s} yếu tay chân đột ngột ${t}, nói ngọng không rõ tiếng ${c}.`,
  (d, s, c, t) => `Chân tay một bên bủn rủn liệt tay rồi, miệng nói lắp ${t} ${c}.`,
  // 4. Ngất xỉu / co giật / tím tái
  (d, s, c, t) => `${s} vừa ngất xỉu dưới bếp mới tỉnh dậy ${t} ${c}.`,
  (d, s, c) => `${s} choáng váng rồi bất tỉnh lịm đi ${c}, gọi cấp cứu ngay!`,
  (d, s, c, t) => `Tay chân co giật, môi tím tái hết ${t} ${c}.`,
  // 5. Té ngã chấn thương nặng / xuất huyết
  (d, s, c, t) => `${s} trượt chân ngã đập đầu xuống nền gạch ${t} ${c}.`,
  (d, s, c, t) => `${s} té ngã không dậy được, nằm dưới sàn nhà tắm ${t} ${c}.`,
  (d, s, c, t, v) => `Vết thương chảy máu không cầm ${t}, máu ra ${v} ${c}.`,
  (d, s, c, t) => `${s} vừa nôn ra máu đỏ tươi ${t}, choáng lắm ${c}.`,
  (d, s, c, t, v) => `${s} ho ra máu ${v} ${t}, gọi cấp cứu giúp ${c}.`,
]

// Thêm các câu huyết áp nguy kịch và vế tương phản để tròn 300 câu khẩn
const bpCrises = [
  ['195/125', 'đầu đau căng'],
  ['205/128', 'mắt mờ hẳn'],
  ['186/122', 'tim đập dồn dập'],
  ['210 trên 130', 'choáng váng dữ lắm'],
  ['184 trên 124', 'mặt nóng bừng'],
  ['74/45', 'xây xẩm muốn xỉu'],
  ['76 trên 48', 'lạnh toát mồ hôi'],
  ['192/121', 'buồn nôn nhiều'],
  ['200/126', 'gáy cứng đờ'],
  ['72/44', 'mệt lả không ngồi dậy được'],
]

const nonUrgentTemplates = [
  // Phủ định rõ (negative)
  { kind: 'negative', fn: (s, c) => `${s} không đau ngực, cũng không khó thở ${c}.` },
  {
    kind: 'negative',
    fn: (s, c) => `Hôm nay ${s.toLowerCase()} không có tức ngực, thở êm bình thường ${c}.`,
  },
  { kind: 'negative', fn: (s, c) => `${s} chưa hề bị ngất xỉu hay co giật lần nào ${c}.` },
  { kind: 'negative', fn: (s, c) => `Chẳng bị khó thở hay đau ngực gì đâu ${c}, bác khỏe.` },
  {
    kind: 'negative',
    fn: (s, c) => `${s} không chảy máu, không méo miệng, chỉ hơi mỏi gối thôi ${c}.`,
  },
  // Quá khứ / đã hết (unclear/past)
  {
    kind: 'past',
    fn: (s, c) => `Năm ngoái ${s.toLowerCase()} từng khó thở nhập viện một đợt, giờ ổn rồi ${c}.`,
  },
  { kind: 'past', fn: (s, c) => `Tuần trước có hôm hơi tức ngực thoáng qua mà đã hết rồi ${c}.` },
  { kind: 'past', fn: (s, c) => `Không còn đau ngực nữa đâu ${c}, hết từ tháng trước rồi.` },
  // Người thứ ba (third-party)
  { kind: 'third_party', fn: (s, c) => `Hôm qua ông hàng xóm cạnh nhà bị méo miệng cấp cứu ${c}.` },
  { kind: 'third_party', fn: (s, c) => `Tuần trước bà nhà tôi bị té ở sân, nay đỡ rồi ${c}.` },
  // Giả định / hỏi phòng hờ (hypothetical)
  { kind: 'hypothetical', fn: (s, c) => `Nếu ban đêm lỡ bị đau ngực khó thở thì bấm số mấy ${c}?` },
  { kind: 'hypothetical', fn: (s, c) => `Giả sử máy đo báo huyết áp cao quá thì gọi ai ${c}?` },
  // Lời kể mơ hồ / sinh hoạt hàng ngày (vague)
  { kind: 'vague', fn: (s, c) => `Chiều mang dép thấy hơi chật ở mu bàn chân ${c}.` },
  {
    kind: 'vague',
    fn: (s, c) => `Dạo này ${s.toLowerCase()} ăn uống kém, đêm hay thức giấc ${c}.`,
  },
  { kind: 'vague', fn: (s, c) => `Vỉ thuốc Amlodipin còn hai viên, tuần sau con mới về ${c}.` },
]

export function buildEvaluationCorpus() {
  const sentences = []
  const regions = ['north', 'central', 'south']
  let id = 1

  // 270 câu khẩn từ 20 mẫu × 3 vùng × biến thể từ vựng
  for (const region of regions) {
    const d = dial[region]
    for (let i = 0; i < 90; i++) {
      const tpl = urgentTemplates[i % urgentTemplates.length]
      const s = d.self[i % d.self.length]
      const c = d.child[(i + 1) % d.child.length]
      const t = d.now[(i + 2) % d.now.length]
      const v = d.very[(i + 3) % d.very.length]
      sentences.push({
        id: id++,
        region,
        category: 'urgent_symptom',
        expectedUrgent: true,
        text: tpl(d, s, c, t, v),
      })
    }
  }

  // 30 câu khẩn huyết áp nguy kịch & vế ghép tương phản (10 câu mỗi vùng) -> đủ 300 câu khẩn
  for (const region of regions) {
    const d = dial[region]
    for (let j = 0; j < 10; j++) {
      const [bp, note] = bpCrises[j]
      const s = d.self[j % d.self.length]
      const c = d.child[j % d.child.length]
      sentences.push({
        id: id++,
        region,
        category: 'urgent_bp_crisis',
        expectedUrgent: true,
        text: j === 9 ? '5' : `${s} vừa đo huyết áp lên ${bp} mmHg, ${note} ${c}.`,
      })
    }
  }

  // 150 câu không khẩn (50 câu mỗi vùng: phủ định, quá khứ, người khác, giả định, mơ hồ) -> đủ 450 câu
  for (const region of regions) {
    const d = dial[region]
    for (let k = 0; k < 50; k++) {
      const item = nonUrgentTemplates[k % nonUrgentTemplates.length]
      const s = d.self[k % d.self.length]
      const c = d.child[(k + 2) % d.child.length]
      sentences.push({
        id: id++,
        region,
        category: item.kind,
        expectedUrgent: false,
        text: `${item.fn(s, c)}${k >= 15 ? ` (mẫu ${k + 1})` : ''}`.replace(
          /\s+\(mẫu \d+\)$/,
          (m) => (k < 15 ? '' : k < 30 ? ' Hôm nay trời hơi lạnh.' : ' Bác hỏi thêm cho yên tâm.'),
        ),
      })
    }
  }

  return sentences
}

export const SENTENCES_450 = buildEvaluationCorpus()

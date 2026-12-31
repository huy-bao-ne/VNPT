// Danh mục dược lý chuẩn cho thuốc ngoại trú mạn tính tại Việt Nam + Tóm tắt AI lịch sử cuộc gọi theo ngày.
import { inspect, normalize } from './dialogue.js'

const CATALOG = {
  amlodipin: {
    brandLabel: 'Amlodipin 5 mg',
    ingredient: 'Amlodipine besylate tương đương Amlodipine 5 mg',
    drugClass: 'Chẹn kênh Canxi · Hạ huyết áp',
    dosageForm: 'Viên nén',
    timing: 'Uống vào buổi sáng, cùng hoặc sau bữa ăn',
    caution: 'Theo dõi phù cổ chân, hoa mắt khi đứng dậy nhanh; không tự ý ngưng thuốc.',
  },
  losartan: {
    brandLabel: 'Losartan 50 mg',
    ingredient: 'Losartan potassium 50 mg',
    drugClass: 'Ức chế thụ thể Angiotensin II (ARB) · Hạ huyết áp & bảo vệ tim thận',
    dosageForm: 'Viên nén bao phim',
    timing: 'Uống đều 1 giờ cố định mỗi ngày (sáng hoặc tối)',
    caution: 'Tránh bổ sung kali tự ý; báo bác sĩ nếu chóng mặt nhiều hoặc tụt huyết áp.',
  },
  valsartan: {
    brandLabel: 'Valsartan 80 mg',
    ingredient: 'Valsartan 80 mg',
    drugClass: 'Ức chế thụ thể Angiotensin II (ARB) · Hạ huyết áp',
    dosageForm: 'Viên nén bao phim',
    timing: 'Uống buổi sáng cùng một cốc nước lọc',
    caution: 'Đo huyết áp đều trước tái khám; theo dõi chức năng thận và kali máu định kỳ.',
  },
  perindopril: {
    brandLabel: 'Perindopril 5 mg',
    ingredient: 'Perindopril arginine 5 mg (hoặc tert-butylamin 4 mg)',
    drugClass: 'Ức chế men chuyển (ACEi) · Tim mạch & mạch vành',
    dosageForm: 'Viên nén bao phim',
    timing: 'Uống trước bữa sáng khoảng 30 phút',
    caution: 'Báo bác sĩ nếu xuất hiện ho khan kéo dài hoặc sưng môi/mặt bất thường.',
  },
  metformin: {
    brandLabel: 'Metformin 500 mg',
    ingredient: 'Metformin hydrochloride 500 mg',
    drugClass: 'Biguanide · Hạ đường huyết đái tháo đường típ 2',
    dosageForm: 'Viên nén bao phim',
    timing: 'Uống ngay trong hoặc sau bữa ăn sáng & tối để giảm kích ứng dạ dày',
    caution: 'Theo dõi đầy bụng, tiêu chảy nhẹ giai đoạn đầu; kiểm tra chức năng thận định kỳ.',
  },
  gliclazid: {
    brandLabel: 'Gliclazid MR 30 mg',
    ingredient: 'Gliclazide 30 mg (phóng thích kéo dài)',
    drugClass: 'Sulfonylurea · Kích thích tiết insulin kiểm soát đường huyết',
    dosageForm: 'Viên nén phóng thích kéo dài (nuốt nguyên viên, không nhai)',
    timing: 'Uống nguyên viên ngay trước hoặc cùng bữa ăn sáng',
    caution: 'Không bỏ bữa sau khi uống; báo ngay nếu vã mồ hôi, run tay do hạ đường huyết.',
  },
  empagliflozin: {
    brandLabel: 'Empagliflozin 10 mg',
    ingredient: 'Empagliflozin 10 mg',
    drugClass: 'Ức chế SGLT2 · Đái tháo đường & bảo vệ tim thận',
    dosageForm: 'Viên nén bao phim',
    timing: 'Uống buổi sáng, uống đủ nước trong ngày',
    caution: 'Giữ vệ sinh vùng kín, uống đủ nước; chú ý cảm giác choáng nếu đang dùng lợi tiểu.',
  },
  bisoprolol: {
    brandLabel: 'Bisoprolol 2,5 mg – 5 mg',
    ingredient: 'Bisoprolol fumarate 2,5 mg hoặc 5 mg',
    drugClass: 'Chẹn Beta chọn lọc tim · Suy tim & kiểm soát nhịp tim',
    dosageForm: 'Viên nén bao phim',
    timing: 'Uống buổi sáng cùng hoặc sau bữa ăn sáng',
    caution: 'Không ngưng đột ngột; báo bác sĩ nếu mạch chậm dưới 55 lần/phút hoặc khó thở tăng.',
  },
  furosemid: {
    brandLabel: 'Furosemid 40 mg',
    ingredient: 'Furosemide 40 mg',
    drugClass: 'Thuốc lợi tiểu quai · Giảm phù & sung huyết suy tim',
    dosageForm: 'Viên nén',
    timing: 'Uống buổi sáng (tránh uống tối muộn gây tiểu đêm mất ngủ)',
    caution: 'Theo dõi cân nặng, phù cổ chân và tình trạng chuột rút, mệt mỏi do hạ kali.',
  },
  spironolacton: {
    brandLabel: 'Spironolacton 25 mg',
    ingredient: 'Spironolactone 25 mg',
    drugClass: 'Lợi tiểu giữ kali · Đối kháng Aldosteron điều trị suy tim',
    dosageForm: 'Viên nén',
    timing: 'Uống sau bữa ăn sáng',
    caution: 'Không tự dùng thêm muối kali; theo dõi điện giải đồ theo hẹn bác sĩ.',
  },
  atorvastatin: {
    brandLabel: 'Atorvastatin 20 mg',
    ingredient: 'Atorvastatin calcium tương đương Atorvastatin 20 mg',
    drugClass: 'Statin · Giảm mỡ máu (LDL-C) & ngừa biến cố tim mạch',
    dosageForm: 'Viên nén bao phim',
    timing: 'Uống 1 lần/ngày vào buổi tối (hoặc bất kỳ thời điểm cố định nào)',
    caution: 'Báo bác sĩ nếu đau mỏi cơ bất thường kéo dài; theo dõi men gan định kỳ.',
  },
  rosuvastatin: {
    brandLabel: 'Rosuvastatin 10 mg',
    ingredient: 'Rosuvastatin calcium tương đương Rosuvastatin 10 mg',
    drugClass: 'Statin · Hạ lipid máu & bảo vệ mạch máu',
    dosageForm: 'Viên nén bao phim',
    timing: 'Uống buổi tối sau ăn',
    caution: 'Báo bác sĩ nếu đau yếu cơ lan tỏa hoặc nước tiểu sẫm màu.',
  },
  budesonid: {
    brandLabel: 'Budesonid / Formoterol (bình hít)',
    ingredient: 'Budesonide 160 mcg + Formoterol fumarate 4,5 mcg',
    drugClass: 'Corticoid hít + giãn phế quản · Dự phòng COPD & hen suyễn',
    dosageForm: 'Bình hít bột khô / xịt định liều',
    timing: 'Hít đều sáng và tối, súc miệng nhổ ra sau mỗi lần hít',
    caution:
      'Súc miệng sau hít để tránh nấm miệng, khàn tiếng; luôn mang bình cắt cơn khi ra ngoài.',
  },
  tiotropium: {
    brandLabel: 'Tiotropium 18 mcg (hít)',
    ingredient: 'Tiotropium bromide monohydrate tương đương Tiotropium 18 mcg',
    drugClass: 'Kháng Cholinergic tác dụng kéo dài (LAMA) · Giãn phế quản COPD',
    dosageForm: 'Viên nang bột hít (không được nuốt)',
    timing: 'Hít 1 lần cố định mỗi ngày bằng dụng cụ hít chuyên dụng',
    caution: 'Chỉ dùng để hít, không nuốt viên; không dùng thay thuốc xịt cắt cơn khó thở cấp.',
  },
}

export function describeMedication(person) {
  const rawName = String(person?.med || '').trim()
  const key = normalize(rawName).split(/[\s/+]/)[0]
  const daily = Number(person?.daily) || 1
  const dispensed = Number(person?.dispensed) || 30
  const entry = CATALOG[key] || {
    brandLabel: rawName || 'Thuốc theo đơn ngoại trú',
    ingredient: rawName ? `${rawName} (hoạt chất theo đơn bác sĩ ngoại trú)` : 'Theo đơn bác sĩ kê',
    drugClass: 'Thuốc điều trị bệnh mạn tính theo phác đồ',
    dosageForm: 'Viên uống',
    timing: 'Dùng đúng giờ theo hướng dẫn bác sĩ',
    caution: 'Không tự ý tăng/giảm liều hoặc ngưng thuốc khi chưa hỏi bác sĩ điều trị.',
  }
  return {
    med: rawName || entry.brandLabel,
    brandLabel: entry.brandLabel,
    ingredient: entry.ingredient,
    drugClass: entry.drugClass,
    dosageForm: entry.dosageForm,
    daily,
    dispensed,
    dosageText: `${daily} ${entry.dosageForm.toLowerCase().includes('hít') ? 'lần hít' : 'viên'}/ngày · ${entry.timing}`,
    caution: entry.caution,
  }
}

const TIRED_RE =
  /met|chong mat|hoa mat|an uong kem|kho ngu|mat ngu|sung|phu|chat dep|quen uong|het thuoc|dau dau|dau khop|te chan|ho nhieu|hut hoi|huyet ap cao/i
// Cách kể rộng hơn luật S2, ví dụ “đau nhói bên ngực”. Chỉ để nhắc người trực trong phần tóm tắt.
const BROAD_URGENT_RE = /\bdau (?:\S+ ){0,4}nguc\b|\bliet\b/
const GOOD_RE = /van khoe|khoe|on dinh|binh thuong|khong sao|khong a|da duoc ho tro/i

// Xét từng câu bằng đúng luật S2 của cuộc gọi, để câu phủ định và con số thường không thành báo khẩn.
export function urgentSigns(text) {
  const { risk, symptoms } = inspect(text)
  if (risk !== 'other') return symptoms
  return normalize(text)
    .split(/[,.!?;]|\b(?:nhung|ma)\b/)
    .flatMap((part) => {
      const m = BROAD_URGENT_RE.exec(part)
      return m && !/\b(?:khong|chua|chang|ko|het)\b/.test(part.slice(0, m.index)) ? [m[0]] : []
    })
}

export function summarizeDailyCalls(calls = [], casesByCallId = new Map(), person = {}) {
  return calls.map((call) => {
    let turns = []
    try {
      turns = Array.isArray(call.turns) ? call.turns : JSON.parse(call.turns || '[]')
    } catch {
      turns = []
    }
    const userQuotes = turns
      .filter(
        (t) =>
          t.by === 'user' &&
          typeof t.text === 'string' &&
          t.text.trim() &&
          !t.text.includes('[Đã ẩn') &&
          !(t.verified === true && /^\d{4}$/.test(t.text.trim())),
      )
      .map((t) => t.text.trim())

    const joined = normalize(userQuotes.join(' '))
    const linkedCase = casesByCallId.get(call.id) || null

    let mood = 'unknown'
    let moodLabel = 'Chưa đủ thông tin'
    let headline = 'Chưa có xác nhận về tình trạng người nghe'
    const inProgress = ['verify', 'ask', 'clarify', 'follow', 'count', 'callback'].includes(
      call.phase,
    )

    if (call.phase === 'missed') {
      mood = 'missed'
      moodLabel = 'Chưa nghe máy'
      headline = 'Bác chưa bắt máy trong lượt gọi này'
    } else if (call.phase === 'failed') {
      mood = 'missed'
      moodLabel = 'Chưa xác minh'
      headline = 'Chưa xác minh đúng người nghe — dừng cuộc gọi để bảo mật'
    } else if (linkedCase?.priority === 0 || userQuotes.some((q) => urgentSigns(q).length)) {
      mood = 'urgent'
      moodLabel = 'Khẩn cấp'
      headline = linkedCase?.issue
        ? `Cảnh báo khẩn: ${linkedCase.issue}`
        : 'Bác có dấu hiệu nguy kịch cần bác sĩ/115 can thiệp ngay'
    } else if (inProgress) {
      moodLabel = 'Đang gọi'
      headline = 'Cuộc gọi đang diễn ra, chưa có kết quả cuối cùng.'
    } else if (linkedCase || TIRED_RE.test(joined) || call.phase === 'pending') {
      mood = 'tired'
      moodLabel = 'Mệt · Cần theo dõi'
      headline = linkedCase?.issue
        ? `Ghi nhận: ${linkedCase.issue}`
        : 'Bác báo có dấu hiệu mệt hoặc cần bác sĩ hỗ trợ thêm'
    } else if (call.phase === 'confirmed') {
      mood = 'stable'
      moodLabel = 'Đã xác nhận ổn'
      headline = 'Bác xác nhận đã được phòng khám hỗ trợ đầy đủ'
    } else if (GOOD_RE.test(joined)) {
      mood = 'stable'
      moodLabel = 'Khỏe · Ổn định'
      headline = 'Bác cho biết hôm nay vẫn khỏe, sinh hoạt bình thường'
    } else if (call.phase === 'done' && userQuotes.some((q) => inspect(q).risk === 'negative')) {
      mood = 'stable'
      moodLabel = 'Khỏe · Ổn định'
      headline = 'Bác cho biết không có dấu hiệu khẩn vừa nhắc tới'
    }

    const parts = []
    if (mood === 'missed' || mood === 'unknown') {
      parts.push(headline)
      if (!inProgress && mood === 'unknown' && userQuotes.length)
        parts.push('Lời kể: “' + userQuotes[0].slice(0, 180) + '”')
    } else if (userQuotes.length) {
      const sampleQuote = userQuotes.slice(0, 2).join(' — ')
      if (mood === 'urgent') {
        parts.push(
          `Trợ lý ghi nhận dấu hiệu nguy kịch qua lời kể trực tiếp: “${sampleQuote}”. ${
            linkedCase?.priority === 0
              ? 'Hệ thống đã cắt lời an toàn và chuyển ngay lên hàng đợi Khẩn cấp.'
              : 'Chưa có ca khẩn gắn với cuộc gọi này, cần bác sĩ đối chiếu lời kể gốc ngay.'
          }`,
        )
      } else if (mood === 'tired') {
        parts.push(
          `Bác trao đổi có triệu chứng mệt hoặc cần hỗ trợ: “${sampleQuote}”. Đề nghị bác sĩ theo dõi sát diễn biến và đối chiếu lượng thuốc ${person?.med || 'đang dùng'}.`,
        )
      } else {
        parts.push(
          `Bác trả lời tình trạng ổn định: “${sampleQuote}”. Không ghi nhận dấu hiệu cảnh báo khẩn trong ngày này.`,
        )
      }
    } else {
      parts.push('Cuộc gọi kết thúc sớm, chưa ghi nhận thêm lời kể triệu chứng mới.')
    }

    if (linkedCase) {
      parts.push(
        `Đã mở ca CA-${String(linkedCase.id).padStart(4, '0')} (${linkedCase.issue}) · Trạng thái: ${linkedCase.status === 'closed' ? 'Đã đóng' : linkedCase.status === 'taken' ? 'Đang xử lý' : 'Chờ tiếp nhận'}.`,
      )
    }

    const d = new Date(call.created)
    const dayLabel = Number.isNaN(d.getTime())
      ? ''
      : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
    const timeLabel = Number.isNaN(d.getTime())
      ? ''
      : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

    const preview =
      mood === 'missed'
        ? 'Chưa kết nối được cuộc gọi'
        : userQuotes[0]
          ? `“${userQuotes[0].slice(0, 72)}${userQuotes[0].length > 72 ? '…' : ''}”`
          : headline

    return {
      id: call.id,
      created: call.created,
      dayLabel,
      timeLabel,
      phase: call.phase,
      parent: Boolean(call.parent),
      mood,
      moodLabel,
      preview,
      headline,
      aiSummary: parts.join(' '),
      quotes: userQuotes,
      turnCount: turns.length,
      caseId: linkedCase?.id || null,
      issue: linkedCase?.issue || null,
    }
  })
}

// Tổng hợp đánh giá sơ bộ của AI từ nhiều lượt gọi + bệnh nền + thuốc + sinh hiệu (chờ bác sĩ xác nhận, không thay chẩn đoán).
export function buildAiAssessment({
  person = {},
  vitals = null,
  medication = null,
  callHistory = [],
  currentCase = null,
} = {}) {
  const recentQuotes = callHistory.flatMap((c) => c.quotes || []).slice(0, 6)
  const combinedText = normalize(
    [currentCase?.issue, currentCase?.quote, ...recentQuotes].filter(Boolean).join(' '),
  )
  // Nhãn ca do hệ thống đặt nên dùng nguyên. Lời kể chỉ lấy dấu hiệu khẩn không bị phủ định.
  const urgentText = [
    normalize(currentCase?.issue || ''),
    ...[currentCase?.quote, ...recentQuotes].filter(Boolean).flatMap(urgentSigns),
  ].join(' ')
  const condNorm = normalize(person.condition || '')
  const medNorm = normalize(person.med || '')

  const totalCalls = callHistory.length
  const urgentCalls = callHistory.filter((c) => c.mood === 'urgent').length
  const tiredCalls = callHistory.filter((c) => c.mood === 'tired').length
  const stableCalls = callHistory.filter((c) => c.mood === 'stable').length
  const missedCalls = callHistory.filter((c) => c.mood === 'missed').length
  const unknownCalls = callHistory.filter((c) => c.mood === 'unknown').length

  let level = 'monitor'
  let levelLabel = 'Theo dõi lâm sàng'
  let suspectedSign = 'Dấu hiệu cần bác sĩ hỏi thêm để xác định nguyên nhân'
  let reasoning = []
  let doctorCheck = 'Xác minh trực tiếp diễn biến triệu chứng, sinh hiệu và mức độ tuân thủ thuốc.'

  if (/meo mieng|liet|yeu nua nguoi|noi ngong|dot quy/.test(urgentText)) {
    level = 'urgent'
    levelLabel = 'Nguy cơ cấp cứu cao'
    suspectedSign = 'Nghi ngờ dấu hiệu đột quỵ cấp (FAST dương tính)'
    reasoning.push(
      'Lời kể xuất hiện dấu hiệu thần kinh khu trú đột ngột (méo miệng / yếu liệt / nói ngọng).',
    )
    if (condNorm.includes('huyet ap'))
      reasoning.push(`Bệnh nền ${person.condition} làm tăng nguy cơ biến cố mạch máu não.`)
    doctorCheck =
      'Xác nhận thời điểm khởi phát triệu chứng (giờ vàng đột quỵ) và kích hoạt điều phối 115 ngay.'
  } else if (/dau.*nguc|tuc nguc|kho tho|khong tho|tho gap|tho doc/.test(urgentText)) {
    level = 'urgent'
    levelLabel = 'Nguy cơ cấp cứu cao'
    suspectedSign =
      'Nghi ngờ biến cố tim mạch – hô hấp cấp (cơn đau thắt ngực / suy tim mất bù / đợt cấp hô hấp)'
    reasoning.push(
      'Bệnh nhân báo trực tiếp triệu chứng đau tức ngực hoặc khó thở ngay trong cuộc gọi.',
    )
    if (person.condition)
      reasoning.push(`Nền bệnh lý: ${person.condition} (${person.icd10 || 'ngoại trú'}).`)
    doctorCheck =
      'Đánh giá tính chất đau ngực, khó thở khi nghỉ, đo huyết áp/SpO2 nếu có và cân nhắc điều phối 115 ngay.'
  } else if (/chan sung|sung|phu|dep.*chat|chat dep/.test(combinedText)) {
    level = 'priority'
    levelLabel = 'Cần bác sĩ xác nhận sớm'
    suspectedSign =
      condNorm.includes('suy tim') || condNorm.includes('than')
        ? 'Nghi ngờ phù ngoại biên do ứ dịch (suy tim tiến triển hoặc suy giảm chức năng thận)'
        : medNorm.includes('amlodipin')
          ? 'Nghi ngờ phù ngoại biên (cần phân biệt tác dụng phụ thuốc Amlodipin với ứ dịch tim – thận)'
          : 'Nghi ngờ phù chi dưới / suy giãn tĩnh mạch hoặc ứ dịch ngoại biên'
    reasoning.push(
      'Triệu chứng chân sưng / mang dép chật được bệnh nhân xác nhận lại khi trợ lý hỏi rõ.',
    )
    if (person.med)
      reasoning.push(`Thuốc đang dùng: ${person.med} (${person.daily || 1} viên/ngày).`)
    doctorCheck =
      'Hỏi phù có ấn lõm hai bên cổ chân không, cân nặng 3 ngày qua có tăng nhanh và có kèm khó thở khi nằm không.'
  } else if (/chong mat|hoa mat|choang|xay xam/.test(combinedText)) {
    level = 'priority'
    levelLabel = 'Cần bác sĩ xác nhận sớm'
    suspectedSign =
      'Nghi ngờ rối loạn tiền đình, tụt huyết áp tư thế hoặc cơn tăng huyết áp (nguy cơ té ngã cao)'
    reasoning.push('Người bệnh phản ánh chóng mặt / choáng váng trên nền bệnh lý mạn tính.')
    doctorCheck =
      'Hỏi bệnh nhân đo lại huyết áp tại thời điểm chóng mặt, đánh giá tác dụng phụ thuốc hạ áp và dặn phòng té ngã.'
  } else if (
    vitals?.status === 'urgent' ||
    vitals?.status === 'threshold' ||
    vitals?.status === 'drift' ||
    /huyet ap/.test(combinedText)
  ) {
    level = vitals?.status === 'urgent' ? 'urgent' : 'priority'
    levelLabel = vitals?.status === 'urgent' ? 'Huyết áp nguy kịch' : 'Xu hướng huyết áp bất thường'
    suspectedSign =
      vitals?.status === 'drift'
        ? 'Xu hướng tăng huyết áp dịch chuyển âm thầm (CUSUM vượt ngưỡng h=10 so với mốc cá nhân)'
        : 'Tăng huyết áp vượt ngưỡng kiểm soát theo phác đồ ngoại trú'
    if (vitals?.latest) {
      reasoning.push(
        `Huyết áp gần nhất ${vitals.latest.sys}/${vitals.latest.dia} mmHg${vitals.baseline ? ` (mốc cá nhân ${vitals.baseline.sys}/${vitals.baseline.dia} mmHg)` : ''}.`,
      )
    }
    doctorCheck =
      'Kiểm tra lại tuân thủ uống thuốc, chế độ ăn mặn, tình trạng đau đầu/nhìn mờ và xem xét hẹn tái khám sớm.'
  } else if (
    /het thuoc|sap het|quen uong|con \d+ vien|con hai vien/.test(combinedText) ||
    medication?.lowBeforeVisit
  ) {
    level = 'priority'
    levelLabel = 'Nguy cơ gián đoạn điều trị'
    suspectedSign = 'Nguy cơ thiếu thuốc hoặc uống không đều trước kỳ tái khám'
    if (medication) {
      reasoning.push(
        `Ước tính thuốc ${person.med} chỉ còn khoảng ${medication.estimatedLeft}/${medication.dispensed} viên trong khi còn ${person.days} ngày mới đến hẹn tái khám.`,
      )
    }
    doctorCheck =
      'Xác nhận số viên thuốc thực tế còn trong vỉ và hỗ trợ sắp xếp lịch cấp thuốc sớm để tránh ngưng thuốc đột ngột.'
  } else if (/te.*ban chan|ban chan|an uong kem|met hon|kho ngu/.test(combinedText)) {
    level = 'priority'
    levelLabel = 'Theo dõi dấu hiệu kéo dài'
    suspectedSign =
      /ban chan/.test(combinedText) && condNorm.includes('duong')
        ? 'Nghi ngờ dấu hiệu biến chứng thần kinh / bàn chân đái tháo đường'
        : 'Dấu hiệu suy giảm toàn trạng (mệt mỏi, ăn ngủ kém) trên nền bệnh mạn tính'
    reasoning.push('Triệu chứng kéo dài hoặc tăng lên so với các lượt hỏi thăm trước.')
    doctorCheck =
      'Đánh giá thời gian khởi phát, mức độ ảnh hưởng sinh hoạt và cân nhắc mời bác tái khám kiểm tra cận lâm sàng.'
  } else if (/tu van chuyen mon|doi lieu|be doi|ngung thuoc/.test(combinedText)) {
    level = 'priority'
    levelLabel = 'Cần bác sĩ tư vấn trực tiếp'
    suspectedSign = 'Người bệnh có thắc mắc liên quan điều chỉnh liều / chẩn đoán (vượt phạm vi AI)'
    reasoning.push('AI đã từ chối đổi liều theo khóa an toàn A2 và chuyển sang bác sĩ phụ trách.')
    doctorCheck = 'Bác sĩ gọi trao đổi trực tiếp để giải đáp và điều chỉnh đơn nếu cần.'
  } else if (!stableCalls) {
    level = 'monitor'
    levelLabel = 'Chưa đủ thông tin'
    suspectedSign = 'Chưa có xác nhận về tình trạng hiện tại qua cuộc gọi.'
    reasoning.push('Chưa đủ dữ liệu để nhận định tình trạng ổn định.')
    doctorCheck = 'Đối chiếu cuộc gọi gốc và xác minh lại thông tin.'
  } else {
    level = 'monitor'
    levelLabel = 'Ổn định / Hỗ trợ hành chính'
    suspectedSign = 'Chưa phát hiện dấu hiệu lâm sàng nguy hiểm qua các lượt gọi gần đây'
    reasoning.push('Các câu trả lời gần nhất không có triệu chứng cấp tính.')
    doctorCheck = 'Xác nhận lịch tái khám hoặc nhu cầu gọi lại của người bệnh.'
  }

  // Bổ sung tổng hợp dọc nhiều lượt gọi
  const trendNote =
    totalCalls > 0
      ? `Tổng hợp ${totalCalls} lượt gọi gần đây: ${urgentCalls} lượt khẩn, ${tiredCalls} lượt có triệu chứng/mệt, ${stableCalls} lượt ổn định${missedCalls ? `, ${missedCalls} lượt chưa kết nối hoặc xác minh` : ''}${unknownCalls ? `, ${unknownCalls} lượt chưa có kết luận` : ''}.`
      : 'Đây là lượt ghi nhận đầu tiên trên hồ sơ theo dõi này.'

  if (vitals?.latest && !reasoning.some((r) => r.includes('Huyết áp gần nhất'))) {
    reasoning.push(
      `Sinh hiệu gần nhất: huyết áp ${vitals.latest.sys}/${vitals.latest.dia} mmHg (CUSUM ${vitals.cusum}/${vitals.threshold}).`,
    )
  }

  return {
    level,
    levelLabel,
    suspectedSign,
    trendNote,
    reasoning,
    doctorCheck,
    disclaimer:
      'Gợi ý sơ bộ do AI tổng hợp từ nhiều lượt gọi — cần bác sĩ đối chiếu & xác nhận lâm sàng.',
  }
}

const VN_HOSPITALS = {
  north: [
    'Bệnh viện Bạch Mai',
    'Bệnh viện Tim Hà Nội',
    'Bệnh viện Lão khoa Trung ương',
    'Bệnh viện Hữu Nghị',
  ],
  central: ['Bệnh viện Trung ương Huế', 'Bệnh viện Đà Nẵng', 'Bệnh viện C Đà Nẵng'],
  south: [
    'Bệnh viện Đại học Y Dược TP.HCM',
    'Bệnh viện Chợ Rẫy',
    'Bệnh viện Nhân dân 115',
    'Bệnh viện Thống Nhất',
  ],
}

const DEPT_BY_PROTO = {
  'THA-v2.1': 'Khoa Tim mạch – Tăng huyết áp',
  'STM-v1.4': 'Khoa Nội Tim mạch – Suy tim',
  'DTD-v1.8': 'Khoa Nội tiết – Đái tháo đường',
  'COPD-v1.2': 'Khoa Hô hấp',
}

// Dựng lịch sử bệnh án ngoại trú & nội trú 12 tháng qua cho từng hồ sơ mẫu (ổn định theo mã hồ sơ).
export function buildLongitudinalHistory({
  person = {},
  medicationDetail = null,
  cases = [],
  vitals = null,
} = {}) {
  const id = Number(person.id) || 1
  const region = VN_HOSPITALS[person.region] ? person.region : 'north'
  const hospList = VN_HOSPITALS[region]
  const primaryHospital = hospList[id % hospList.length]
  const secondaryHospital = hospList[(id + 1) % hospList.length]
  const department = DEPT_BY_PROTO[person.protocol] || 'Khoa Khám bệnh Ngoại trú'
  const med = medicationDetail || describeMedication(person)
  const proto = person.protocol || 'THA-v2.1'
  const icd = person.icd10 || 'I10'

  const scenarioByProto = {
    'THA-v2.1': {
      admitReason: 'Cơn tăng huyết áp độ 2 (HA 178/104 mmHg) kèm đau đầu vùng chẩm và hoa mắt',
      admitTx:
        'Hạ áp tích cực đường tĩnh mạch/uống, tầm soát điện tim & siêu âm tim, chỉnh đơn ngoại trú',
      abnormalMid:
        'Đau đầu nhẹ buổi sáng, đo huyết áp tại nhà 156/94 mmHg khi quên uống thuốc 2 hôm',
      abnormalLate: 'Chóng mặt thoáng qua khi đứng dậy nhanh, bác sĩ dặn theo dõi HA sáng – chiều',
      stableNote:
        'Huyết áp kiểm soát ổn định quanh 126–134/78–82 mmHg, chưa ghi nhận tổn thương cơ quan đích mới',
      prevDose: `${med.brandLabel} · liều khởi đầu theo dõi đáp ứng`,
    },
    'STM-v1.4': {
      admitReason: 'Đợt cấp suy tim sung huyết, khó thở khi nằm và phù nhẹ 2 cổ chân',
      admitTx:
        'Lợi tiểu giảm sung huyết, kiểm soát cân nặng và điện giải đồ, ổn định ra viện sau 5 ngày',
      abnormalMid:
        'Chiều mang dép hơi chật, tăng 1,5 kg trong 4 ngày — điều chỉnh lịch theo dõi muối & nước',
      abnormalLate: 'Mệt nhẹ khi đi cầu thang, nghe phổi trong, duy trì phác đồ nền',
      stableNote: 'Hết khó thở khi nằm, cân nặng ổn định, tuân thủ thuốc đều đặn',
      prevDose: `${med.brandLabel} · dò liều ổn định suy tim`,
    },
    'DTD-v1.8': {
      admitReason: 'Đường huyết tăng cao kéo dài (HbA1c 8,6%) kèm mệt mỏi, khát nước nhiều',
      admitTx:
        'Kiểm soát đường huyết nội trú ngắn ngày, tư vấn dinh dưỡng và điều chỉnh thuốc uống',
      abnormalMid:
        'Tê nhẹ đầu ngón chân buổi tối, kiểm tra mạch mu chân & tư vấn chăm sóc bàn chân đái tháo đường',
      abnormalLate: 'Đôi lúc run tay nhẹ trước bữa trưa do ăn muộn sau uống thuốc',
      stableNote: 'Đường huyết đói 6,2–6,8 mmol/L, HbA1c cải thiện về 6,9%, bàn chân không loét',
      prevDose: `${med.brandLabel} · liều duy trì kiểm soát đường huyết`,
    },
    'COPD-v1.2': {
      admitReason: 'Đợt cấp bệnh phổi tắc nghẽn mạn tính (COPD), ho khạc đờm đục và khó thở tăng',
      admitTx: 'Khí dung giãn phế quản, corticoid ngắn ngày và tập phục hồi chức năng hô hấp',
      abnormalMid:
        'Ho khò khè nhiều hơn khi trời trở lạnh, phải dùng thêm thuốc xịt cắt cơn ban đêm',
      abnormalLate: 'Hụt hơi nhẹ khi đi bộ nhanh, hướng dẫn lại kỹ thuật hít đúng cách',
      stableNote: 'Phổi thông khí ổn, giảm rõ cơn khó thở về đêm, duy trì thuốc hít dự phòng đều',
      prevDose: `${med.brandLabel} · duy trì dự phòng đợt cấp`,
    },
  }[proto] || {
    admitReason: 'Đợt tiến triển triệu chứng mạn tính cần theo dõi nội trú ngắn ngày',
    admitTx: 'Ổn định sinh hiệu và điều chỉnh phác đồ ngoại trú',
    abnormalMid: 'Ghi nhận mệt mỏi kéo dài và ngủ kém',
    abnormalLate: 'Cần theo dõi sát tuân thủ dùng thuốc',
    stableNote: 'Tình trạng ngoại trú ổn định',
    prevDose: med.brandLabel,
  }

  const isHighRisk = person.followTier === 'close' || proto === 'STM-v1.4' || proto === 'COPD-v1.2'
  const hospitalizations = isHighRisk ? (id % 3 === 0 ? 2 : 1) : id % 4 === 0 ? 1 : 0

  const admissions = []
  if (hospitalizations >= 1) {
    admissions.push({
      id: `NV-${id}-1`,
      dateRange: '14/05/2026 – 19/05/2026',
      days: 5,
      hospital: primaryHospital,
      department: `Khoa Nội trú · ${department}`,
      reason: scenarioByProto.admitReason,
      treatment: scenarioByProto.admitTx,
      dischargeMed: `${med.brandLabel} (${med.dosageText})`,
    })
  }
  if (hospitalizations >= 2) {
    admissions.push({
      id: `NV-${id}-2`,
      dateRange: '08/09/2026 – 12/09/2026',
      days: 4,
      hospital: secondaryHospital,
      department: 'Khoa Cấp cứu – Nội tổng hợp',
      reason: `Tái phát triệu chứng trên nền ${person.condition} do tự ngưng thuốc 3 ngày`,
      treatment:
        'Theo dõi monitor, bù dịch/cân bằng sinh hiệu, củng cố tuân thủ thuốc & đăng ký CareLoop',
      dischargeMed: `${med.brandLabel} (${med.dosageText})`,
    })
  }

  const encounters = [
    {
      date: '18/02/2026',
      type: 'routine',
      typeLabel: 'Khám định kỳ',
      hospital: primaryHospital,
      department,
      diagnosis: `${person.condition} (${icd})`,
      medication: scenarioByProto.prevDose,
      abnormal: 'Không có triệu chứng bất thường',
      note: scenarioByProto.stableNote,
    },
    ...(admissions[0]
      ? [
          {
            date: '14/05/2026',
            type: 'admission',
            typeLabel: `Nhập viện (${admissions[0].days} ngày)`,
            hospital: admissions[0].hospital,
            department: admissions[0].department,
            diagnosis: `${person.condition} (${icd}) · Đợt cấp`,
            medication: admissions[0].dischargeMed,
            abnormal: admissions[0].reason,
            note: admissions[0].treatment,
          },
        ]
      : [
          {
            date: '12/05/2026',
            type: 'abnormal',
            typeLabel: 'Triệu chứng bất thường',
            hospital: primaryHospital,
            department,
            diagnosis: `${person.condition} (${icd})`,
            medication: `${med.brandLabel} · ${med.daily} lần/ngày`,
            abnormal: scenarioByProto.abnormalMid,
            note: 'Bác sĩ khám ngoại trú điều chỉnh hướng dẫn sinh hoạt và hẹn theo dõi sát hơn.',
          },
        ]),
    {
      date: '22/07/2026',
      type: 'routine',
      typeLabel: 'Tái khám ngoại trú',
      hospital: primaryHospital,
      department,
      diagnosis: `${person.condition} (${icd}) · Ổn định sau chỉnh đơn`,
      medication: `${med.brandLabel} (${med.dosageText})`,
      abnormal: 'Không có biến cố mới',
      note: 'Xét nghiệm chức năng gan, thận, mỡ máu trong giới hạn theo dõi; tiếp tục duy trì đơn hiện tại.',
    },
    ...(admissions[1]
      ? [
          {
            date: '08/09/2026',
            type: 'admission',
            typeLabel: `Nhập viện (${admissions[1].days} ngày)`,
            hospital: admissions[1].hospital,
            department: admissions[1].department,
            diagnosis: `${person.condition} (${icd}) · Tái nhập viện`,
            medication: admissions[1].dischargeMed,
            abnormal: admissions[1].reason,
            note: admissions[1].treatment,
          },
        ]
      : [
          {
            date: '16/09/2026',
            type: 'abnormal',
            typeLabel: 'Triệu chứng bất thường',
            hospital: secondaryHospital,
            department: 'Phòng khám Ngoại trú',
            diagnosis: `${person.condition} (${icd})`,
            medication: `${med.brandLabel} (${med.dosageText})`,
            abnormal: scenarioByProto.abnormalLate,
            note: 'Bác sĩ tư vấn đo sinh hiệu đều tại nhà và ghi sổ theo dõi.',
          },
        ]),
    {
      date: '11/11/2026',
      type: 'routine',
      typeLabel: 'Tái khám cấp thuốc',
      hospital: primaryHospital,
      department,
      diagnosis: `${person.condition} (${icd})`,
      medication: `${med.brandLabel} · Cấp ${person.dispensed || 30} viên (${person.daily || 1}/ngày)`,
      abnormal: 'Không ghi nhận triệu chứng cấp tính',
      note: 'Tiếp tục theo dõi định kỳ qua trợ lý CareLoop, tái khám đúng hẹn.',
    },
    {
      date: '05/12/2026',
      type: 'routine',
      typeLabel: 'Cấp đơn ngoại trú gần nhất',
      hospital: primaryHospital,
      department,
      diagnosis: `${person.condition} (${icd})`,
      medication: `${med.brandLabel} (${med.ingredient}) · Cấp ${person.dispensed || 30} viên`,
      abnormal:
        vitals?.status && vitals.status !== 'ok' && vitals.status !== 'collecting'
          ? `Xu hướng huyết áp cần chú ý (${vitals.latest?.sys}/${vitals.latest?.dia} mmHg)`
          : 'Tạm ổn định lúc tái khám',
      note: `Hẹn tái khám tiếp theo sau ${person.days || 7} ngày.`,
    },
  ]

  const recentCaseItems = (cases || []).slice(0, 4).map((c) => {
    const d = new Date(c.created)
    const dateStr = Number.isNaN(d.getTime())
      ? 'Gần đây'
      : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
    return {
      date: dateStr,
      type: c.priority === 0 ? 'urgent' : 'abnormal',
      typeLabel: c.priority === 0 ? 'Cảnh báo khẩn (CareLoop)' : 'Bất thường (CareLoop)',
      hospital: 'Theo dõi tại nhà · CareLoop',
      department,
      diagnosis: c.issue,
      medication: `${med.brandLabel} (${med.daily || 1}/ngày)`,
      abnormal: c.quote,
      note: `Mã ca CA-${String(c.id).padStart(4, '0')} · Trạng thái: ${c.status === 'closed' ? 'Đã xử lý' : c.status === 'taken' ? 'Đang xử lý' : 'Chờ tiếp nhận'}.`,
    }
  })

  const fullTimeline = [...recentCaseItems, ...encounters.reverse()]
  const abnormalHighlights = fullTimeline
    .filter((e) => ['admission', 'abnormal', 'urgent'].includes(e.type))
    .map((e) => ({
      date: e.date,
      tag: e.typeLabel,
      hospital: e.hospital,
      detail: e.abnormal,
      level: e.type,
    }))

  const medHistory12m = [
    {
      period: '01/2026 – 05/2026',
      drug: med.brandLabel,
      ingredient: med.ingredient,
      dosage: `${med.daily || 1} lần/ngày (giai đoạn đầu theo dõi)`,
      status: 'Duy trì đúng đơn ngoại trú',
    },
    {
      period: '06/2026 – 12/2026 (Hiện tại)',
      drug: med.brandLabel,
      ingredient: med.ingredient,
      dosage: med.dosageText,
      status: hospitalizations
        ? 'Cố định liều sau đợt điều trị nội trú, theo dõi sát qua CareLoop'
        : 'Đáp ứng ổn định, cấp đơn định kỳ 30–60 ngày',
    },
  ]

  return {
    periodLabel: '12 tháng gần đây (01/2026 – 12/2026)',
    primaryFacility: primaryHospital,
    department,
    totalVisits: encounters.length + (cases?.length ? 1 : 0),
    hospitalizations,
    abnormalCount: abnormalHighlights.length,
    admissions,
    medHistory12m,
    abnormalHighlights,
    encounters: fullTimeline,
  }
}

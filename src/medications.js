// Danh mục dược lý chuẩn cho thuốc ngoại trú mạn tính tại Việt Nam + Tóm tắt AI lịch sử cuộc gọi theo ngày.
import { normalize } from './dialogue.js'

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
const URGENT_RE =
  /dau.*nguc|tuc nguc|kho tho|khong tho|meo mieng|liet|ngat|co giat|cap cuu|chay mau|non ra mau|ho ra mau|19\d|20\d|21\d|\b5\b/i
const GOOD_RE = /van khoe|khoe|on dinh|binh thuong|khong sao|khong a|da duoc ho tro/i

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

    let mood = 'stable'
    let moodLabel = 'Khỏe · Ổn định'
    let headline = 'Bác trả lời ổn định, chưa ghi nhận dấu hiệu bất thường'

    if (call.phase === 'missed') {
      mood = 'missed'
      moodLabel = 'Chưa nghe máy'
      headline = 'Bác chưa bắt máy trong lượt gọi này'
    } else if (call.phase === 'failed') {
      mood = 'missed'
      moodLabel = 'Chưa xác minh'
      headline = 'Chưa xác minh đúng người nghe — dừng cuộc gọi để bảo mật'
    } else if (linkedCase?.priority === 0 || URGENT_RE.test(joined)) {
      mood = 'urgent'
      moodLabel = 'Khẩn cấp'
      headline = linkedCase?.issue
        ? `Cảnh báo khẩn: ${linkedCase.issue}`
        : 'Bác có dấu hiệu nguy kịch cần bác sĩ/115 can thiệp ngay'
    } else if (linkedCase || TIRED_RE.test(joined) || call.phase === 'pending') {
      mood = 'tired'
      moodLabel = 'Mệt · Cần theo dõi'
      headline = linkedCase?.issue
        ? `Ghi nhận: ${linkedCase.issue}`
        : 'Bác báo có dấu hiệu mệt hoặc cần điều dưỡng hỗ trợ thêm'
    } else if (call.phase === 'confirmed') {
      mood = 'stable'
      moodLabel = 'Đã xác nhận ổn'
      headline = 'Bác xác nhận đã được phòng khám hỗ trợ đầy đủ'
    } else if (GOOD_RE.test(joined)) {
      mood = 'stable'
      moodLabel = 'Khỏe · Ổn định'
      headline = 'Bác cho biết hôm nay vẫn khỏe, sinh hoạt bình thường'
    }

    const parts = []
    if (mood === 'missed') {
      parts.push(
        `Ngày này hệ thống gọi nhưng chưa kết nối được với bác ${person?.name ? person.name.split(' ').at(-1) : ''}. Lịch gọi nhắc S1 tự động lên lượt gọi lại theo 4 bậc.`,
      )
    } else if (userQuotes.length) {
      const sampleQuote = userQuotes.slice(0, 2).join(' — ')
      if (mood === 'urgent') {
        parts.push(
          `Trợ lý ghi nhận dấu hiệu nguy kịch qua lời kể trực tiếp: “${sampleQuote}”. Hệ thống đã cắt lời an toàn và chuyển ngay lên hàng đợi Khẩn cấp.`,
        )
      } else if (mood === 'tired') {
        parts.push(
          `Bác trao đổi có triệu chứng mệt hoặc cần hỗ trợ: “${sampleQuote}”. Khuyến nghị điều dưỡng theo dõi sát diễn biến và đối chiếu lượng thuốc ${person?.med || 'đang dùng'}.`,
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

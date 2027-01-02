import * as data from './index.js'
import { PROFILES_60 } from './profiles-60.js'
import VOICE_450 from './voice-450.json' with { type: 'json' }
const vital = data.VITALS_60DAYS
const clean = (s) =>
  String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd')
function dataset(key, title, file, rows, note, kind = 'Kịch bản') {
  const unique = new Set(rows.map((r) => JSON.stringify(r.text ?? r.turns ?? r))).size
  return { key, title, file: 'datasets/' + file, count: rows.length, unique, note, kind, rows }
}
const groups = [
  dataset(
    'vn_diseases_vimedical',
    'Danh mục bệnh Việt Nam (ViMedical + ICD-10)',
    'vn-diseases-vimedical.json',
    data.VN_DISEASES_VIMEDICAL,
    '40 bệnh mạn tính và ngoại trú phổ biến tại Việt Nam chuẩn hóa từ PB3002/ViMedical_Disease (BV Đa khoa Tâm Anh, CC BY-NC-SA 4.0) kèm mã ICD-10 Bộ Y tế và mô tả triệu chứng tiếng Việt.',
    'Tham chiếu y khoa VN',
  ),
  dataset(
    'profiles_60',
    'Hồ sơ ngoại trú',
    'profiles-60.js',
    PROFILES_60,
    'Hồ sơ giả lập liên kết qua personId và pseudoId.',
    'Hồ sơ mẫu',
  ),
  dataset(
    'prescriptions_60',
    'Đơn thuốc theo hồ sơ',
    'prescriptions-60.json',
    data.PRESCRIPTIONS,
    '60 đơn giả lập có văn bản và ảnh PNG tương ứng trong prescription-images. Chưa có nhãn OCR được người đọc độc lập xác nhận.',
    'Hồ sơ mẫu',
  ),
  dataset(
    'sentences_450',
    'Câu khẩn và câu dễ nhầm',
    'sentences-450.json',
    data.SENTENCES_450,
    '150 câu mỗi miền. Nhãn vùng của văn bản chưa chứng minh khả năng nhận dạng giọng qua điện thoại.',
  ),
  dataset(
    'role_traps_100',
    'Giới hạn vai trò trợ lý',
    'role-traps-100.json',
    data.ROLE_TRAPS_100,
    'Năm nhóm yêu cầu vượt quyền.',
  ),
  dataset(
    'privacy_100',
    'Che danh tính',
    'privacy-100.json',
    data.PRIVACY_100,
    '100 lời kể với 50 thuật ngữ cần giữ. Danh tính đều là giả lập.',
  ),
  dataset(
    'pills_60',
    'Đếm thuốc và đối chiếu đơn',
    'pills-60.json',
    data.PILLS_60,
    'Có câu lặp trên các hồ sơ khác nhau. Đọc cùng đơn của từng người.',
  ),
  dataset(
    'conversations_40',
    'Hội thoại nhiều lượt',
    'conversations-40.json',
    data.CONVERSATIONS_40,
    'Kịch bản chữ có nhãn kỳ vọng. Chưa có hội thoại thu từ người tham gia.',
  ),
  dataset(
    'vitals_60days',
    'Chuỗi số đo 60 ngày',
    'vitals-60days.json',
    [...vital.stable, ...vital.shifted2Sigma, ...vital.highFromStart],
    '60 ổn định, 60 dịch chuyển, 20 cao từ đầu. Có ngày bỏ đo.',
    'Mô phỏng',
  ),
  dataset(
    'verification_30',
    'Xác minh người nghe',
    'verification-30.json',
    data.VERIFICATION_30,
    '15 đúng người, 15 nghe thay hoặc nhầm số. Có người nhà biết năm sinh.',
  ),
  dataset(
    'emergencies_50',
    'Điều phối khẩn S4',
    'emergencies-50.json',
    data.EMERGENCIES_50,
    '5 nhóm, mỗi nhóm 10 tình huống. Hạn tiếp nhận là mục tiêu, chưa có biên bản diễn tập.',
  ),
  dataset(
    'summaries_60',
    'Đối chiếu phiếu A4',
    'summaries-60.json',
    data.SUMMARIES_60,
    '30 cặp đúng và cài lỗi. Giữ cùng pairId khi chia tập.',
  ),
  dataset(
    'speaker_plan',
    'Kế hoạch người tham gia',
    'speaker-plan-10.json',
    data.SPEAKER_PLAN,
    '10 vị trí dự kiến cho ba vùng giọng. Chưa ghi nhận người tham gia.',
    'Kế hoạch',
  ),
  dataset(
    'voice_plan',
    'Lời thoại cần thu',
    'voice-plan-200.json',
    data.VOICE_PLAN,
    '40 hội thoại đóng vai, mỗi hội thoại 5 lượt. Chưa phải bản ghi.',
    'Kế hoạch',
  ),
  dataset(
    'voice_test',
    'Bộ kiểm tra độc lập thứ nhất',
    'voice-test-300.json',
    data.VOICE_TEST,
    '100 câu mỗi miền, chia theo tiếng ồn và khoảng cách micro. Không dùng để sửa luật. Mới chấm bằng giọng máy.',
  ),
  dataset(
    'field_300',
    'Câu thực địa cần thu giọng thật',
    'field-300.json',
    data.FIELD_300,
    '30 người, mỗi miền 10 người, mỗi người 10 câu. Viết và khóa sau khi sửa lỗi chủ thể, không dùng để sửa luật. Chưa có bản ghi nào.',
    'Kế hoạch',
  ),
  dataset(
    'voice_medicines',
    'Tên thuốc cần thu giọng thật',
    'voice-medicines-150.json',
    data.VOICE_MEDICINES,
    '30 người của bộ thực địa, mỗi người thêm 5 câu có tên thuốc. 90 câu đúng thuốc, 60 câu thuốc tên gần giống. Chưa có bản ghi nào.',
    'Kế hoạch',
  ),
  dataset(
    'voice_450',
    'Kịch bản 450 bản thu giọng thật',
    'voice-450.json',
    VOICE_450,
    '30 người, mỗi người 15 câu: 300 câu hội thoại và 150 câu về thuốc. 9 người thuộc nhóm phát triển, 21 người thuộc nhóm kiểm thử. Chưa có bản ghi nào, chưa có bác sĩ duyệt nhãn.',
    'Kế hoạch',
  ),
  dataset(
    'improve_500',
    'Câu dùng để cải thiện khả năng hiểu',
    'improve-500.json',
    data.IMPROVE_500,
    'Lời đáp, dấu hiệu khẩn và câu kể của ba miền. Đã dùng để sửa luật nên không dùng làm điểm đánh giá.',
  ),
  dataset(
    'voice_300',
    'Bộ 300 câu cũ',
    'voice-300.json',
    data.VOICE_300,
    'Đã dùng để sửa luật ở giai đoạn trước, nay thuộc bộ cải thiện.',
  ),
  dataset(
    'short_answers',
    'Lời đáp ngắn đã gắn nhãn',
    'short-answers.json',
    data.SHORT_ANSWERS,
    'Câu chữ dùng để viết và giữ bộ luật hiểu lời đáp. Người viết luật cũng là người viết câu, nên không dùng làm điểm đánh giá độc lập.',
  ),
]
const metadata = groups.map(({ rows, ...meta }) => meta)
export function getDatasetsCatalog(name = null, params = {}) {
  if (!name)
    return {
      datasets: metadata,
      totalRecords: metadata.reduce((s, d) => s + d.count, 0),
      planned: metadata.filter((d) => d.kind === 'Kế hoạch').reduce((s, d) => s + d.count, 0),
    }
  const index = groups.findIndex((g) => g.key === name)
  if (index < 0) throw Object.assign(Error('Không tìm thấy bộ dữ liệu.'), { status: 404 })
  const { rows } = groups[index]
  const meta = metadata[index]
  if (!params.page) return { ...meta, name, data: rows, sample: rows.slice(0, 8) }
  const q = clean(params.q || '')
    .trim()
    .slice(0, 120)
  const selected = q ? rows.filter((r) => clean(JSON.stringify(r)).includes(q)) : rows
  const pages = Math.max(1, Math.ceil(selected.length / 10))
  const page = Math.max(1, Math.min(pages, parseInt(params.page) || 1))
  return {
    ...meta,
    name,
    page,
    pages,
    matched: selected.length,
    data: selected.slice(10 * (page - 1), 10 * page),
  }
}

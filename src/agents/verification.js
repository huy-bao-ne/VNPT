import { medicineFailed, medicineTurn } from '../clinical/medicine-flow.js'
import { defineAgent } from './agent.js'

const DID = {
  MATCHED: 'Tên thuốc khớp đơn, đã ghi nhận',
  AMBIGUOUS: 'Chưa rõ tên thuốc, hỏi lại người bệnh',
  MISMATCH: 'Tên thuốc khác đơn, cần kiểm tra',
  HIGH_RISK_CONFLICT: 'Tên thuốc khác đơn và dễ nhầm, chuyển ưu tiên',
  UNVERIFIED: 'Chưa xác minh được tên thuốc, giữ nguyên lời',
}
// A12: đối chiếu tên thuốc người bệnh nói với đơn và danh mục dễ nhầm.
// Chạy sau luật khẩn. Trạng thái ở đây không phải mức nguy cơ của người bệnh.
export const verification = defineAgent({
  key: 'verification',
  code: 'A12',
  name: 'Medication Verification',
  version: '1.2.0',
  task: 'Đối chiếu tên thuốc nghe được với đơn và danh mục dễ nhầm, hỏi lại tối đa hai lần.',
  input: ['Lời nhận dạng nguyên văn', 'Thuốc trong đơn'],
  output: ['Một trong năm trạng thái đối chiếu', 'Câu hỏi lại hoặc yêu cầu kiểm tra'],
  tools: ['Từ điển phát âm', 'Danh mục LASA'],
  when: 'Người bệnh nhắc tên thuốc và không có dấu hiệu khẩn',
  timeoutMs: 150,
  fallback: 'Không đoán tên thuốc, giữ nguyên lời và chuyển người kiểm tra',
  access: {
    read: ['Đơn thuốc của người đang gọi', 'Danh mục thuốc'],
    write: ['Kết quả đối chiếu thuốc'],
    sends: 'Không gửi ra ngoài',
  },
  idle: { status: 'skipped', text: 'Lượt này không nhắc tên thuốc' },
  run: (input) => medicineTurn(input),
  recover: (input) => medicineFailed(input),
  // Vết không ghi tên thuốc, chỉ ghi trạng thái.
  report: (out) =>
    out && {
      tool: 'Từ điển phát âm và danh mục LASA',
      ...(out.check.handed ? { status: 'pending' } : {}),
      state: out.check.state,
      decision: DID[out.check.state],
      basis: out.check.lasa ? ['Cặp tên nằm trong danh mục LASA có nguồn'] : ['So với đơn đang dùng'], // prettier-ignore
    },
})

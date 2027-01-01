import { estimateMedication } from '../cusum.js'
import { defineAgent } from './agent.js'

// A6: chỉ đếm và ước tính, không đề nghị thuốc hay đổi liều.
export const medication = defineAgent({
  key: 'medication',
  code: 'A6',
  name: 'Medication',
  version: '1.0.0',
  task: 'Ước tính thuốc còn đủ tới ngày tái khám không và ghi nhận số viên người bệnh đếm.',
  input: ['Đơn đã cấp', 'Số viên người bệnh đếm'],
  output: ['Thuốc còn đủ hay sắp hết'],
  tools: ['Cơ sở dữ liệu', 'Luật tính thuốc'],
  when: 'Xác minh xong hoặc người bệnh đang đếm thuốc',
  timeoutMs: 50,
  fallback: 'Bỏ qua phần ước tính thuốc',
  access: {
    read: ['Đơn thuốc của người đang gọi'],
    write: [],
    sends: 'Không gửi ra ngoài',
  },
  idle: { status: 'skipped', text: 'Lượt này không liên quan tới thuốc' },
  run: (person) => estimateMedication(person),
  recover: () => null,
  report: (est) => ({
    tool: 'Cơ sở dữ liệu',
    decision: est?.lowBeforeVisit ? 'Thuốc có thể hết trước ngày khám' : 'Thuốc đủ tới ngày khám',
    basis: ['Tính từ đơn đã cấp và số ngày đã dùng'],
  }),
})
export const counted = (next) => ({
  tool: 'Luật tính thuốc',
  status: 'done',
  decision: next?.phase === 'case' ? 'Thuốc không đủ, chuyển bác sĩ' : 'Đã đối chiếu số viên',
  basis: ['Người bệnh tự đếm số viên'],
})

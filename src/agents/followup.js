import { defineAgent } from './agent.js'

// A10: ca ưu tiên, ca thường và lịch gọi lại. Ca khẩn do A11 mở. Mở ca là việc không được phép lỡ, nên không có phương án im lặng bỏ qua.
// Ghi ca lỗi thì cả lượt bị hủy và máy chủ báo lỗi cho trang gọi.
export const followup = defineAgent({
  key: 'followup',
  code: 'A10',
  name: 'Follow-up',
  version: '1.0.0',
  task: 'Mở ca ưu tiên hoặc ca thường cho bác sĩ và hẹn gọi lại.',
  input: ['Quyết định của bộ luật', 'Ca đang mở'],
  output: ['Ca mới hoặc ca được ghi thêm', 'Lịch gọi lại'],
  tools: ['Hàng đợi ca và lịch gọi'],
  when: 'A0 chọn chuyển bác sĩ hoặc cuộc gọi bị nhỡ',
  timeoutMs: 300,
  fallback: 'Hủy cả lượt và báo lỗi, không bỏ qua ca',
  access: {
    read: ['Ca đang mở của người đang gọi'],
    write: ['Ca xử lý', 'Hàng đợi cảnh báo'],
    sends: 'Cảnh báo mô phỏng cho người trực',
  },
  idle: { status: 'waiting', text: 'Chưa có việc cần chuyển' },
  run: (work) => work(),
  report: () => ({ tool: 'Hàng đợi ca và lịch gọi', decision: 'Đã cập nhật lịch' }),
})
export const reported =
  (priority) =>
  ({ created }) => ({
    tool: 'Hàng đợi ca và lịch gọi',
    status: 'pending',
    decision: created ? 'Mở ca, chờ bác sĩ xử lý' : 'Ghi thêm vào ca đang mở',
    basis: ['Xếp mức ' + (priority === 1 ? 'Ưu tiên' : 'Thường')],
  })
export const missed = () => ({
  tool: 'Hàng đợi ca và lịch gọi',
  status: 'pending',
  decision: 'Hẹn gọi lại theo số lần nhỡ',
})

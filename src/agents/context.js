import { defineAgent } from './agent.js'

// A1: hồ sơ tối thiểu của phiên và những điều cần hỏi tiếp từ các lần gọi trước.
export const context = defineAgent({
  key: 'context',
  code: 'A1',
  name: 'Context',
  version: '1.0.0',
  task: 'Nạp hồ sơ tối thiểu của phiên và chọn câu hỏi tiếp theo từ trí nhớ về người bệnh.',
  input: ['Cuộc gọi đang mở', 'Trí nhớ các lần gọi trước', 'Phác đồ'],
  output: ['Ngữ cảnh cho các Agent sau', 'Câu hỏi cần hỏi tiếp'],
  tools: ['Trí nhớ người bệnh'],
  timeoutMs: 1000,
  fallback: 'Hỏi theo câu hỏi chung, không dùng trí nhớ',
  access: {
    read: ['Hồ sơ của người đang gọi', 'Trí nhớ cuộc gọi'],
    write: ['Trí nhớ cuộc gọi'],
    sends: 'Không gửi ra ngoài',
  },
  idle: { status: 'skipped', text: 'Câu khẩn được xử lý ngay, không chờ đọc trí nhớ' },
  run: (load) => load(),
  report: () => ({ tool: 'Trí nhớ người bệnh', decision: 'Đã nạp ngữ cảnh cuộc gọi' }),
})
const tell = (decision, basis = []) => ({ tool: 'Trí nhớ người bệnh', decision, basis })
export const planned = (agenda) =>
  agenda
    ? tell('Hỏi tiếp chuyện lần trước', ['Có trí nhớ từ cuộc gọi trước'])
    : tell('Hỏi theo phác đồ', ['Chưa có điều cần hỏi tiếp'])
export const followed = (next) =>
  next?.priority === 0
    ? tell('Giữ quyết định báo khẩn, không hỏi thêm')
    : next
      ? tell('Hỏi câu tiếp theo trong danh sách')
      : tell('Giữ câu trả lời của bộ luật')
export const learned = () => tell('Đã cập nhật trí nhớ cuộc gọi')

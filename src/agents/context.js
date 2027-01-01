import { defineAgent } from './agent.js'

// A1: hồ sơ tối thiểu của phiên, trí nhớ dùng chung (src/clinical/board.js) và điều cần hỏi tiếp.
export const context = defineAgent({
  key: 'context',
  code: 'A1',
  name: 'Memory',
  version: '2.0.0',
  task: 'Giữ trí nhớ dùng chung cho mọi Agent và chọn câu hỏi tiếp theo từ các lần gọi trước.',
  input: ['Cuộc gọi đang mở', 'Trí nhớ các lần gọi trước', 'Phác đồ'],
  output: ['Trí nhớ chung chín mục', 'Câu hỏi cần hỏi tiếp'],
  tools: ['Trí nhớ người bệnh'],
  when: 'Mở phiên và sau mỗi lượt không khẩn',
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
// Chỉ nêu số mục, không nêu nội dung.
export const learned = (size) =>
  tell(
    'Đã cập nhật trí nhớ chung',
    size
      ? [
          `${size.current} triệu chứng đang theo dõi`,
          `${size.unconfirmed} điều chưa xác nhận`,
          `${size.pending} việc đang chờ`,
        ]
      : [],
  )

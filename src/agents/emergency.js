import { defineAgent } from './agent.js'

// A11: mở ca khẩn và báo người trực. Việc này không được phép lỡ nên không có phương án im lặng bỏ qua.
// Ghi ca lỗi thì cả lượt bị hủy và trang gọi hiện hướng dẫn gọi 115.
export const emergency = defineAgent({
  key: 'emergency',
  code: 'A11',
  name: 'Emergency',
  version: '1.0.0',
  task: 'Mở ca khẩn ngay, báo bác sĩ trực và người thân đã đăng ký, hướng dẫn gọi 115.',
  input: ['Quyết định báo khẩn của A0'],
  output: ['Ca khẩn', 'Cảnh báo cho người trực'],
  tools: ['Hàng đợi ca khẩn'],
  when: 'A0 chọn báo khẩn',
  timeoutMs: 300,
  fallback: 'Hủy cả lượt và báo lỗi, trang gọi hướng dẫn gọi 115',
  access: {
    read: ['Ca đang mở của người đang gọi', 'Người thân đã đồng ý nhận tin'],
    write: ['Ca khẩn', 'Hàng đợi cảnh báo'],
    sends: 'Cảnh báo mô phỏng cho người trực và người thân',
  },
  idle: { status: 'waiting', text: 'Không có tình huống khẩn' },
  run: (work) => work(),
  report: ({ created } = {}) => ({
    tool: 'Hàng đợi ca khẩn',
    status: 'pending',
    decision: created ? 'Mở ca khẩn, chờ bác sĩ tiếp nhận' : 'Báo khẩn lại trên ca đang mở',
    basis: ['Xếp mức Khẩn cấp'],
  }),
})

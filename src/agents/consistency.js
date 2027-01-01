import { backgroundCheck } from '../assistant.js'
import { defineAgent } from './agent.js'

// A5: chỉ ghi chú cho bác sĩ, không tự đổi câu trả lời hay mức cảnh báo.
export const consistency = defineAgent({
  key: 'consistency',
  code: 'A5',
  name: 'Consistency',
  version: '1.0.0',
  task: 'Tìm chỗ lời đáp trái với lượt trước hoặc với lượng thuốc đã cấp.',
  input: ['Lời đáp', 'Các lượt trước', 'Lượng thuốc đã cấp'],
  output: ['Ghi chú mâu thuẫn cho bác sĩ'],
  tools: ['Luật đối chiếu'],
  when: 'Đang hỏi thăm sức khỏe',
  timeoutMs: 50,
  fallback: 'Bỏ qua bước đối chiếu',
  access: {
    read: ['Lời thoại của cuộc gọi này', 'Lượng thuốc đã cấp'],
    write: ['Ghi chú trong ca'],
    sends: 'Không gửi ra ngoài',
  },
  idle: { status: 'skipped', text: 'Chỉ chạy khi đang hỏi thăm' },
  run: ({ call, person, text }) => backgroundCheck(call, person, text),
  recover: () => null,
  report: (note) => ({
    tool: 'Luật đối chiếu',
    status: note ? 'alert' : 'done',
    decision: note ? 'Có điểm mâu thuẫn, ghi chú cho bác sĩ' : 'Không thấy mâu thuẫn',
  }),
})

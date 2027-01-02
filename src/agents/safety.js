import { joinFragment } from '../clinical/continuity.js'
import { screen } from '../dialogue.js'
import { assess } from '../safety.js'
import { defineAgent } from './agent.js'

// A3: luật khẩn chạy trước mọi thứ. Mô hình chỉ được thêm cảnh báo, không được gỡ cảnh báo của luật.
export const safety = defineAgent({
  key: 'safety',
  code: 'A3',
  name: 'Safety',
  version: '1.0.0',
  task: 'Tìm dấu hiệu khẩn trong lời nói trước khi làm bất cứ việc gì khác.',
  input: ['Lời đáp của người bệnh'],
  output: ['Khẩn, cần hỏi rõ hoặc không có dấu hiệu'],
  tools: ['Luật dấu hiệu khẩn', 'Mô hình ngôn ngữ trên máy chủ'],
  when: 'Mọi lượt nói, chạy trước các Agent khác',
  timeoutMs: 2000,
  cutoff: true,
  fallback: 'Giữ kết quả của luật dấu hiệu khẩn',
  access: {
    read: ['Lời thoại của cuộc gọi này'],
    write: [],
    sends: 'Mô hình chạy trên máy chủ, chỉ nhận bản đã che',
  },
  idle: { status: 'skipped', text: 'Chạy ở mọi lượt nói' },
  // Phần mô hình. Phần luật là screen trong src/dialogue.js, máy chủ gọi trực tiếp để không thêm bước chờ nào.
  run: ({ call, person, text }, { safetyModel } = {}) => assess(call, person, text, safetyModel),
  recover: () => null,
  accept: (signal) => (['urgent', 'unclear', 'other'].includes(signal) ? signal : null),
  report(signal) {
    return {
      tool: 'Mô hình ngôn ngữ trên máy chủ',
      status: signal === 'urgent' ? 'alert' : 'done',
      decision:
        {
          urgent: 'Mô hình phát hiện nguy cơ, thêm cảnh báo',
          unclear: 'Mô hình chưa chắc, cần hỏi rõ',
        }[signal] || 'Mô hình không thấy thêm nguy cơ',
      basis: ['Mô hình chỉ được thêm cảnh báo, không được hạ'],
    }
  },
})
export const screened = (risk) => ({
  tool: 'Luật dấu hiệu khẩn',
  status: risk === 'urgent' ? 'alert' : 'done',
  decision:
    { urgent: 'Phát hiện nguy cơ, báo khẩn ngay', unclear: 'Có dấu hiệu cần hỏi rõ' }[risk] ||
    'Không có dấu hiệu khẩn',
  basis: [
    risk === 'urgent' ? 'Khớp luật dấu hiệu khẩn' : 'Đã so với luật dấu hiệu khẩn',
    'Xét cả câu gốc và câu đã chuẩn hóa',
  ],
})

export function urgentContinuation(call, text) {
  const joined = joinFragment(call, text)
  return Boolean(joined && screen(joined) === 'urgent')
}

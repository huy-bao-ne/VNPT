import { educationalTurn } from '../knowledge.js'
import { defineAgent } from './agent.js'

// A7: chỉ đọc đoạn có sẵn kèm nguồn, không tự soạn kiến thức y khoa.
export const knowledge = defineAgent({
  key: 'knowledge',
  code: 'A7',
  name: 'Knowledge',
  version: '1.0.0',
  task: 'Tra tài liệu y khoa có nguồn khi người bệnh hỏi về bệnh.',
  input: ['Câu hỏi của người bệnh'],
  output: ['Đoạn tài liệu kèm nguồn'],
  tools: ['Medical RAG'],
  when: 'Câu nói không có dấu hiệu khẩn và có thể là câu hỏi kiến thức',
  timeoutMs: 150,
  fallback: 'Không trả lời kiến thức, chuyển câu hỏi cho bác sĩ',
  access: {
    read: ['Kho tài liệu công khai'],
    write: [],
    sends: 'Không gửi ra ngoài',
  },
  idle: { status: 'skipped', text: 'Người bệnh không hỏi kiến thức' },
  run: ({ call, text }) => educationalTurn(call, text),
  // Không có câu trả lời thì bộ luật mở ca để bác sĩ kiểm tra lời kể.
  recover: () => undefined,
  report: (answer) => ({
    tool: 'Medical RAG',
    decision: answer?.source
      ? 'Trả lời bằng tài liệu có nguồn'
      : answer
        ? 'Chưa đủ tài liệu, hỏi lại cho rõ'
        : 'Không phải câu hỏi kiến thức',
    basis: answer?.source ? ['Nguồn: ' + answer.source.provider] : [],
  }),
})

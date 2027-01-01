import { buildSummary, verifySummary } from '../summary.js'
import { defineAgent } from './agent.js'

// A4: chạy sau khi cuộc gọi kết thúc, người bệnh không phải chờ.
export const summary = defineAgent({
  key: 'summary',
  code: 'A4',
  name: 'Report',
  version: '1.0.0',
  task: 'Lập phiếu tóm tắt cuộc gọi, mỗi dòng kèm câu gốc để bác sĩ đối chiếu.',
  input: ['Toàn bộ lượt nói của cuộc gọi'],
  output: ['Phiếu tóm tắt', 'Kết quả đối chiếu với câu gốc'],
  tools: ['Trích dẫn câu gốc'],
  when: 'Cuộc gọi vừa kết thúc',
  timeoutMs: 200,
  fallback: 'Bác sĩ đọc lời thoại gốc',
  access: {
    read: ['Lời thoại của cuộc gọi này'],
    write: [],
    sends: 'Không gửi ra ngoài',
  },
  idle: { status: 'waiting', text: 'Chờ cuộc gọi kết thúc' },
  run(call) {
    const lines = buildSummary(call)
    return { count: lines.length, valid: verifySummary(call, lines).valid }
  },
  recover: () => null,
  report: ({ count, valid }) => ({
    tool: 'Trích dẫn câu gốc',
    status: valid ? 'done' : 'alert',
    decision: valid ? 'Phiếu tóm tắt khớp lời gốc' : 'Phiếu có dòng chưa khớp lời gốc',
    basis: [`${count} dòng, mỗi dòng kèm câu gốc`],
  }),
})

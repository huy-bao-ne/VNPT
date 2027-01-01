import { RISK_LEVELS, RISK_VERSION } from '../clinical/risk.js'
import { defineAgent } from './agent.js'

// A8: tính lại mức nguy cơ từ dữ liệu đã lưu, chạy trong cùng giao dịch với cuộc gọi.
export const risk = defineAgent({
  key: 'risk',
  code: 'A8',
  name: 'Risk',
  version: RISK_VERSION,
  task: 'Tính lại mức nguy cơ bốn bậc khi cuộc gọi kết thúc hoặc vừa mở ca khẩn.',
  input: ['Lời kể, số đo, thuốc và lịch sử liên lạc'],
  output: ['Mức nguy cơ', 'Việc cần làm theo mức'],
  tools: ['Bộ phân loại nguy cơ'],
  when: 'Cuộc gọi kết thúc hoặc vừa mở ca khẩn',
  timeoutMs: 300,
  fallback: 'Giữ mức cũ, lượt rà soát sau tính lại',
  access: {
    read: ['Hồ sơ theo dõi của người đang gọi'],
    write: ['Mức nguy cơ', 'Nhật ký nguy cơ'],
    sends: 'Không gửi ra ngoài',
  },
  idle: { status: 'waiting', text: 'Tính lại khi cuộc gọi kết thúc' },
  run: (classify) => classify(),
  recover: () => null,
  report: (level) => ({
    tool: 'Bộ phân loại nguy cơ',
    status: ['urgent', 'act'].includes(level) ? 'alert' : 'done',
    decision: RISK_LEVELS.find((l) => l.key === level)?.label || 'Chưa đủ dữ liệu',
    basis: ['Tiêu chí ' + RISK_VERSION],
  }),
})

import { defineAgent } from './agent.js'

// A9: phần theo dõi thật nằm ở src/clinical/call-monitor.js và trang gọi của người bệnh.
export const monitoring = defineAgent({
  key: 'monitoring',
  code: 'A9',
  name: 'Monitoring',
  version: '1.0.0',
  task: 'Theo dõi im lặng, micro và kết nối trong lúc gọi.',
  input: ['Nhịp kết nối', 'Trạng thái micro', 'Thời gian im lặng'],
  output: ['Hỏi lại, báo mất liên lạc hoặc xếp gọi lại'],
  tools: ['Nhịp kết nối và micro'],
  when: 'Có tín hiệu từ trang gọi hoặc vừa trả lời xong một lượt',
  timeoutMs: 300,
  fallback: 'Tiến trình cảnh báo tự phát hiện khi mất nhịp kết nối',
  access: {
    read: ['Trạng thái cuộc gọi'],
    write: ['Nhật ký liên lạc', 'Hàng đợi gọi lại'],
    sends: 'Không gửi ra ngoài',
  },
  idle: { status: 'waiting', text: 'Chờ tín hiệu từ trang gọi' },
  run: (work) => work(),
  report: (open) => ({
    tool: 'Nhịp kết nối và micro',
    status: open ? 'watching' : 'done',
    decision: open ? 'Đang giám sát cuộc gọi' : 'Cuộc gọi không còn được giám sát',
  }),
})
const SIGNALS = {
  ask: ['watching', 'Hỏi lại vì người bệnh im lặng'],
  cut: ['watching', 'Người bệnh ngừng giữa câu'],
  heard: ['watching', 'Người bệnh đã phản hồi lại'],
  lost: ['alert', 'Mất liên lạc, xếp gọi lại'],
  gap: ['watching', 'Vừa có khoảng mất tín hiệu'],
  hangup: ['done', 'Người bệnh gác máy'],
  late: ['watching', 'Nhận lời nói gửi muộn'],
}
export const signalled = (kind) => () => {
  const [status, decision] = SIGNALS[kind] || ['watching', 'Nhận tín hiệu cuộc gọi']
  return { tool: 'Nhịp kết nối và micro', status, decision }
}

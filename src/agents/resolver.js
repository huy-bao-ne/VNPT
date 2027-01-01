// A0: gom đề xuất của các Agent trong một lượt và chọn theo thứ tự ưu tiên cố định.
// Khi các Agent trái ý nhau thì mức an toàn cao hơn thắng. Không Agent nào hạ được mức của Agent khác.
import { urgentIntent } from '../assistant.js'
import { EMERGENCY } from '../dialogue.js'
import { defineAgent } from './agent.js'

// Số nhỏ đứng trước. Câu chữ ở đây đều soạn sẵn nên dùng được trong vết.
export const PRIORITY = [
  ['danger', 'safety', 'Luật dấu hiệu khẩn'],
  ['confirmed', 'safety', 'Người bệnh xác nhận đang nguy hiểm'],
  ['assessed', 'safety', 'Bộ luật hội thoại xếp lời kể vào mức khẩn'],
  ['model', 'safety', 'Mô hình an toàn báo nguy cơ'],
  ['doubt', 'safety', 'Nghi nguy hiểm nhưng chưa rõ ngữ cảnh'],
  ['suspect', 'conversation', 'AI nghi khẩn, chưa có căn cứ trong lời nói'],
  ['reading', 'risk', 'Số đo vượt ngưỡng của phác đồ'],
  ['medicine', 'medication', 'Thuốc thiếu hoặc dùng chưa đúng'],
  ['symptom', 'safety', 'Lời kể có vấn đề sức khỏe'],
  ['human', 'conversation', 'Người bệnh muốn gặp bác sĩ'],
  ['memory', 'context', 'Còn điều cần hỏi từ các lần trước'],
  ['knowledge', 'knowledge', 'Câu hỏi có tài liệu trả lời'],
  ['talk', 'conversation', 'Hội thoại thông thường'],
].map(([rule, agent, label], i) => ({ rule, agent, label, rank: i + 1 }))
const ruleOf = (name) => PRIORITY.find((p) => p.rule === name)

const CALM = new Set(['stable', 'deny', 'better', 'confirm', 'same', 'xin_chao'])
const DO = {
  emergency: 'Báo khẩn và mở ca ngay',
  review: 'Mở ca cho bác sĩ, vẫn hỏi tiếp',
  case: 'Chuyển bác sĩ',
  ask: 'Hỏi tiếp người bệnh',
  end: 'Kết thúc cuộc gọi',
}

// seen: cách hiểu chung của câu nói. next: việc mà bộ luật hội thoại đã chọn.
export function resolve({
  verifying,
  seen = {},
  signal,
  decision,
  next,
  reading,
  supply,
  plan,
  hasSymptom,
  openUrgent,
  answering,
}) {
  const urgentCase = next.phase === 'case' && next.priority === 0
  const opened = Boolean(next.report || next.reported || (next.phase === 'case' && !urgentCase))
  const intent = decision?.intent
  const suspect = urgentIntent(intent) || intent === 'check_emergency'
  const rule = verifying
    ? 'talk'
    : seen.risk === 'urgent'
      ? 'danger'
      : signal === 'urgent'
        ? 'model'
        : urgentCase
          ? suspect && intent !== 'check_emergency'
            ? 'suspect'
            : answering
              ? 'confirmed'
              : 'assessed'
          : next.probe || (seen.risk === 'unclear' && opened)
            ? 'doubt'
            : suspect
              ? 'suspect'
              : reading && reading !== 'stable' && opened
                ? 'reading'
                : supply || (next.phase === 'count' && opened)
                  ? 'medicine'
                  : opened && intent === 'human'
                    ? 'human'
                    : opened
                      ? 'symptom'
                      : next.source
                        ? 'knowledge'
                        : plan
                          ? 'memory'
                          : 'talk'
  const chosen = ruleOf(rule)

  // Dấu hiệu khẩn đã được xác định thì việc cuối cùng bắt buộc là báo khẩn, dù nhánh nào xử lý câu này.
  const must = !verifying && (seen.risk === 'urgent' || signal === 'urgent') && !urgentCase
  const conflicts = []
  const clash = (between, kept, why) => conflicts.push({ between, kept, why })
  if (!verifying) {
    if (['danger', 'model', 'confirmed', 'assessed'].includes(rule) && CALM.has(intent))
      clash(['conversation', 'safety'], 'safety', 'A2 cho là ổn, A3 thấy nguy hiểm: giữ mức khẩn')
    if (rule === 'model' && seen.risk !== 'urgent')
      clash(['safety'], 'safety', 'Luật không thấy, mô hình thấy nguy cơ: lấy mức nặng hơn')
    if (suspect && !['danger', 'model', 'confirmed', 'assessed'].includes(rule))
      clash(['conversation', 'safety'], opened || urgentCase ? 'conversation' : 'safety', opened || urgentCase ? 'A2 nghi khẩn, luật chưa thấy căn cứ: mở ca trước rồi hỏi lại' : 'A2 nghi khẩn nhưng lời nói là chuyện thường ngày: hỏi thẳng một câu') // prettier-ignore
    if (['symptom', 'doubt', 'reading', 'medicine'].includes(rule) && CALM.has(intent) && opened)
      clash(
        ['conversation', chosen.agent],
        chosen.agent,
        'A2 cho là ổn, bộ luật thấy việc cần báo: vẫn mở ca',
      )
    if (decision?.note)
      clash(
        ['consistency', 'conversation'],
        'consistency',
        'Lời đáp trái với lượt trước: ghi chú cho bác sĩ, không tự chọn bên đúng',
      )
    if (rule === 'knowledge' && hasSymptom)
      clash(
        ['knowledge', 'safety'],
        'safety',
        'Vừa hỏi kiến thức vừa kể triệu chứng: ưu tiên triệu chứng',
      )
    if (must) clash(['orchestrator'], 'safety', 'Nhánh hội thoại chưa báo khẩn: A0 buộc báo khẩn')
  }
  const action = must || urgentCase ? 'emergency' : next.phase === 'case' ? 'case' : opened ? 'review' : ['ask', 'clarify', 'follow', 'count', 'callback', 'verify'].includes(next.phase) ? 'ask' : 'end' // prettier-ignore
  return {
    ...chosen,
    action,
    conflicts,
    evidence: [
      `Quy tắc ưu tiên ${chosen.rank}/${PRIORITY.length}: ${chosen.label}`,
      ...(seen.evidence || []),
      ...(openUrgent ? ['Đang có ca khẩn chưa đóng'] : []),
    ],
    // Nhánh hội thoại bỏ lỡ thì thay bằng đúng quy trình khẩn.
    ...(must ? { force: { phase: 'case', priority: 0, issue: 'Dấu hiệu nguy hiểm', reply: EMERGENCY } } : {}), // prettier-ignore
  }
}

export const orchestrator = defineAgent({
  key: 'orchestrator',
  code: 'A0',
  name: 'Orchestrator',
  version: '1.0.0',
  task: 'Gọi các Agent đúng thứ tự, gom đề xuất và chọn việc cần làm theo thứ tự ưu tiên an toàn.',
  input: ['Kết quả của các Agent trong lượt', 'Trí nhớ dùng chung'],
  output: ['Một quyết định', 'Lý do chọn', 'Các điểm bất đồng đã xử lý'],
  tools: ['Bảng thứ tự ưu tiên'],
  when: 'Mọi lượt nói, sau khi các Agent trong lượt đã trả kết quả',
  timeoutMs: 50,
  fallback: 'Giữ quyết định của bộ luật hội thoại',
  access: {
    read: ['Nhãn và mức an toàn do các Agent trả về'],
    write: [],
    sends: 'Không gửi ra ngoài',
  },
  idle: { status: 'skipped', text: 'Chạy ở mọi lượt nói' },
  run: (given) => resolve(given),
  recover: () => null,
  report: (v) => ({
    tool: 'Bảng thứ tự ưu tiên',
    status: v.action === 'emergency' ? 'alert' : 'done',
    decision: DO[v.action],
    basis: v.evidence,
    rule: v.rule,
    by: v.agent,
    ...(v.conflicts.length ? { conflicts: v.conflicts.map((c) => c.why) } : {}),
  }),
})

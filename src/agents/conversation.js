import { chat, KNOWN_INTENTS, urgentIntent } from '../assistant.js'
import { HOW } from '../clinical/fusion.js'
import { defineAgent } from './agent.js'

const MEANING = {
  stable: 'Người bệnh thấy ổn',
  symptom: 'Người bệnh nêu vấn đề sức khỏe',
  headache: 'Người bệnh nêu vấn đề sức khỏe',
  worsening: 'Người bệnh báo diễn biến xấu hơn',
  health_advice: 'Hỏi về theo dõi sức khỏe',
  medicine: 'Hỏi về thuốc còn lại',
  dose: 'Hỏi về liều, chuyển người có chuyên môn',
  human: 'Muốn gặp bác sĩ',
  appointment: 'Hỏi về lịch khám',
  repeat: 'Xin nhắc lại câu hỏi',
  identity: 'Hỏi người gọi là ai',
  missed_call: 'Gọi lại cuộc gọi nhỡ',
  xin_chao: 'Chào hỏi',
  emergency: 'Nghi tình huống khẩn',
  unresponsive: 'Nghi người bệnh không đáp ứng',
  check_emergency: 'Nhãn khẩn chưa có căn cứ trong lời nói, hỏi xác minh',
  confirm: 'Người bệnh đồng ý, hỏi xác nhận',
  deny: 'Người bệnh phủ định, hỏi xác nhận',
  not_done: 'Chưa thực hiện, hỏi lý do',
  better: 'Thấy đỡ hơn, hỏi xác nhận',
  same: 'Chưa thấy đỡ, hỏi kỹ thêm',
  unsure: 'Chưa chắc, hỏi lại',
  pause: 'Xin chờ, giữ nguyên câu hỏi',
}
const SOURCE = {
  vnpt_genai: ['api', 'VNPT GenAI'],
  vnpt_smartbot: ['api', 'VNPT SmartBot'],
  llm: ['local', 'Mô hình ngôn ngữ trên máy chủ'],
  local_model: ['local', 'Bộ phân loại trên máy chủ'],
  smartbot_snapshot: ['local', 'Câu mẫu đã lưu'],
  speech_check: ['local', 'Kiểm tra lời nghe được'],
  local: ['local', 'Bộ hiểu ý trên máy chủ'],
  fallback: ['fallback', 'Bộ hiểu ý trên máy chủ'],
}
export const WHY = {
  timeout: 'Dịch vụ quá thời gian phản hồi',
  quota: 'Dịch vụ hết hạn mức',
  auth: 'Dịch vụ từ chối khóa',
  expired: 'Khóa dịch vụ hết hạn',
  error: 'Dịch vụ gặp lỗi',
  refused: 'Dịch vụ trả kết quả ngoài danh sách, đã bỏ',
}

// Chỉ giữ nhãn trong danh sách và con số. Vết không bao giờ có lời nói.
const known = (x) => (KNOWN_INTENTS.has(x) ? x : null)
export const cleanFusion = (f) =>
  f && Object.hasOwn(HOW, f.how)
    ? { how: f.how, bot: known(f.bot), model: known(f.model), score: Math.min(1, Math.max(0, Number(f.score) || 0)) } // prettier-ignore
    : null
// A2: chỉ chọn ý định trong danh sách đã duyệt. Câu trả lời do luật soạn, mô hình không tự viết.
export const conversation = defineAgent({
  key: 'conversation',
  code: 'A2',
  name: 'Conversation',
  version: '1.1.0',
  task: 'Hiểu ý người bệnh và chọn nhánh hội thoại đã duyệt.',
  input: ['Lời đáp đã che thông tin cá nhân', 'Tối đa 5 lượt gần nhất'],
  output: ['Một ý định trong danh sách đã duyệt'],
  tools: ['VNPT GenAI', 'VNPT SmartBot', 'Bộ hiểu ý trên máy chủ'],
  when: 'Câu không khẩn và chưa phải lời đáp ngắn quen thuộc',
  timeoutMs: 4000,
  cutoff: true,
  fallback: 'Dùng bộ hiểu ý trên máy chủ',
  access: {
    read: ['Lời thoại của cuộc gọi này'],
    write: [],
    sends: 'Gửi VNPT bản đã che tên, số điện thoại, địa chỉ',
  },
  idle: { status: 'skipped', text: 'Không cần, bộ luật đã quyết định' },
  run: ({ call, person, text, note }, { model, genAi, smartBot } = {}) =>
    chat(call, person, text, model, fetch, genAi, smartBot, note),
  recover: ({ call, person, text, note }) =>
    chat(call, person, text, null, fetch, null, null, note),
  // Kết quả lạ bị bỏ, kể cả khi mô hình trả đúng kiểu dữ liệu. Không nhận câu trả lời tự do.
  accept(decision) {
    if (!decision) return null
    const { intent, source, note, queued, medicineTalk } = decision
    const fusion = cleanFusion(decision.fusion)
    return {
      intent: KNOWN_INTENTS.has(intent) ? intent : 'unknown',
      source: Object.hasOwn(SOURCE, source) ? source : 'fallback',
      ...(note ? { note } : {}),
      ...(queued ? { queued } : {}),
      ...(['name', 'error'].includes(medicineTalk) ? { medicineTalk } : {}),
      ...(fusion ? { fusion } : {}),
    }
  },
  report(decision, { trace = [] } = {}) {
    if (!decision)
      return { tool: 'Bộ luật', decision: 'Người bệnh đang trả lời câu hỏi, bộ luật xử lý tiếp' }
    const [mode, tool] = SOURCE[decision.source] || SOURCE.fallback
    // Dịch vụ lỗi, hoặc có trả lời nhưng ý định không nằm trong danh sách nên bị bỏ.
    const failed =
      mode === 'api' || !trace.length ? null : trace.find((t) => t.code)?.code || 'refused'
    const urgent = urgentIntent(decision.intent)
    return {
      tool,
      mode: failed ? 'fallback' : mode,
      status: urgent ? 'alert' : failed || mode === 'fallback' ? 'fallback' : 'done',
      decision:
        decision.source === 'speech_check'
          ? 'Lời nghe được không đáng tin, hỏi lại'
          : MEANING[decision.intent] || 'Chưa rõ ý, bộ luật hỏi tiếp',
      basis: [
        ...(failed ? [WHY[failed] || WHY.error] : []),
        ...(decision.queued ? ['Xử lý qua hàng đợi'] : []),
        ...(decision.fusion ? [HOW[decision.fusion.how]] : []),
        'Ý định nằm trong danh sách đã duyệt',
      ],
      ...(failed ? { reason: failed } : {}),
      // Nhãn và con số của từng nguồn, để giải thích và theo dõi chất lượng.
      ...(decision.fusion ? { picked: decision.fusion } : {}),
    }
  },
})

// Điều phối các Agent của một lượt nói.
// Thứ tự: A3 (luật khẩn) → A1 → A5, A2 và A3 (mô hình) song song → giao dịch A6, A7, A8, A9, A10 → A4.
// Câu có dấu hiệu khẩn không vào đây: máy chủ mở ca ngay sau luật khẩn.
import { readAnswer } from '../clinical/answers.js'
import { tracedAi } from '../observability/services.js'
import { AGENTS } from './registry.js'
import { stamp } from './agent.js'

// Lượt này chờ VNPT SmartBot bao lâu, để không tính lẫn vào thời gian xử lý của máy chủ.
const waited = (trace) => {
  const rows = trace.filter((t) => t.key === 'smartbot')
  return rows.length ? rows.reduce((sum, t) => sum + t.ms, 0) : null
}

export function createOrchestrator({ ai, jobs, vnpt, model, chatModel, note, agents = AGENTS }) {
  const { conversation, consistency, safety } = Object.fromEntries(agents.map((a) => [a.key, a]))

  // Trả về tín hiệu an toàn và ý định. Không bao giờ ném lỗi vì một Agent hỏng.
  async function decide(flow, call, person, text) {
    if (call.phase === 'verify') return { signal: null, decision: null }
    const input = { call, person, text }
    if (call.phase === 'ask') input.note = flow.run(consistency, input)
    const trace = []
    const local = async () => {
      const from = stamp()
      const decision = conversation.accept(await conversation.recover(input))
      flow.add(conversation, from, decision, { deps: { trace } })
      return decision
    }
    // Lời đáp ngắn không cần dịch vụ ngoài, trả lời ngay.
    if (readAnswer(text)) return { signal: null, decision: await local() }
    try {
      if (jobs) return await queued(flow, input)
      const [signal, decision] = await ai.run(() =>
        Promise.all([
          model ? flow.ask(safety, input, { safetyModel: model }) : null,
          flow.ask(conversation, input, { model: chatModel, ...tracedAi(vnpt, trace), trace }),
        ]),
      )
      return { signal, decision, botMs: waited(trace) }
    } catch (e) {
      // Hết chỗ hoặc hàng đợi dừng thì bộ hiểu ý trên máy chủ trả lời thay.
      trace.push({ key: 'queue', ms: 0, code: 'error', detail: e.message })
      return { signal: null, decision: await local() }
    } finally {
      for (const { key, ...result } of trace) if (key !== 'queue') note(key, result)
    }
  }
  // A2 và A3 chạy ở tiến trình khác, ở đây chỉ biết tổng thời gian chờ.
  async function queued(flow, input) {
    const from = stamp()
    flow.start(conversation.key)
    const [signal, raw, trace = []] = await jobs.decide(input.call, input.person, input.text)
    for (const { key, ...result } of trace) note(key, result)
    const decision = conversation.accept(raw && { ...raw, note: input.note })
    flow.add(conversation, from, decision, { deps: { trace } })
    const safe = safety.accept(signal)
    if (safe) flow.add(safety, from, safe)
    return { signal: safe, decision, botMs: waited(trace) }
  }
  return { decide }
}

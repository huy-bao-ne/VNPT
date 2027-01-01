// Bộ quyết định thử nghiệm: kết hợp bộ luật và mô hình. Chưa nối vào cuộc gọi.
// Nguyên tắc: mô hình không bao giờ hạ mức cảnh báo mà bộ luật đã phát hiện.
const SIDE = { confirm: 1, not_done: -1, deny: -1 }
const MOOD = { better: 1, same: -1, worse: -1 }
const against = (a, b) =>
  Boolean(
    (SIDE[a] && SIDE[b] && SIDE[a] !== SIDE[b]) || (MOOD[a] && MOOD[b] && MOOD[a] !== MOOD[b]),
  )

// rule: { intent, risk } của bộ luật. model: { intent, p } của mô hình.
// Trả về { action: 'alert' | 'ask' | 'answer', intent }.
export function decide(rule, model, { sure = 0.6, urgent = 0.3 } = {}) {
  if (rule.risk === 'urgent' || rule.intent === 'urgent')
    return { action: 'alert', intent: 'urgent' }
  if (rule.risk === 'ask') return { action: 'ask', intent: 'urgent' }
  // Chỉ mô hình thấy dấu hiệu khẩn: hỏi xác nhận ngay, không tự kết luận và cũng không bỏ qua.
  if (model.urgent >= urgent) return { action: 'ask', intent: 'urgent' }
  if (rule.intent === 'unclear') return { action: 'ask', intent: null }
  if (rule.intent === model.intent) return { action: 'answer', intent: rule.intent }
  if (rule.intent === 'other')
    return model.p >= sure
      ? { action: 'answer', intent: model.intent }
      : { action: 'ask', intent: null }
  // Luật đã hiểu câu này. Mô hình chắc chắn điều ngược lại thì hỏi lại, còn lại theo luật.
  return against(rule.intent, model.intent) && model.p >= sure
    ? { action: 'ask', intent: null }
    : { action: 'answer', intent: rule.intent }
}

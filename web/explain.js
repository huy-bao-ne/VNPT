// Giải thích vì sao trợ lý trả lời như vậy, dựng từ nhãn và con số đã lưu cùng lượt nói.
// Không suy diễn thêm: lượt nào không có căn cứ đã lưu thì không hiện gì.
export const INTENT_NAMES = {
  confirm: 'đồng ý hoặc đã làm',
  deny: 'phủ định',
  not_done: 'chưa làm',
  better: 'đỡ hơn',
  same: 'vẫn như cũ',
  worsening: 'nặng hơn',
  unsure: 'chưa chắc',
  repeat: 'xin nhắc lại',
  pause: 'xin chờ',
  emergency: 'nghi khẩn cấp',
  unresponsive: 'nghi không đáp ứng',
  check_emergency: 'có từ nguy hiểm nhưng chưa có căn cứ',
  symptom: 'nêu triệu chứng',
  headache: 'đau đầu',
  stable: 'thấy ổn',
  health_advice: 'hỏi về sức khỏe',
  medicine: 'hỏi về thuốc còn lại',
  dose: 'hỏi về liều',
  human: 'muốn gặp nhân viên y tế',
  appointment: 'hỏi lịch khám',
  identity: 'hỏi ai đang gọi',
  missed_call: 'gọi lại cuộc nhỡ',
  xin_chao: 'chào hỏi',
}
export const HOW_LINES = {
  agree: 'Hai nguồn hiểu giống nhau nên dùng ý này.',
  alarm: 'Một nguồn nghi nguy hiểm nên lấy mức an toàn cao hơn.',
  model: 'Hai nguồn hiểu khác nhau, mô hình đủ chắc nên theo mô hình.',
  bot: 'Hai nguồn hiểu khác nhau, mô hình chưa đủ chắc nên theo SmartBot.',
  opposite: 'Một bên nghe là đỡ, một bên nghe là nặng hơn nên hỏi thẳng người bệnh.',
  only_model: 'SmartBot không hiểu câu này nên theo mô hình.',
  only_bot: 'Chỉ SmartBot nhận ra ý này.',
  none: 'Chưa nguồn nào đủ chắc nên hỏi lại.',
}
const nameOf = (x) => INTENT_NAMES[x] || 'chưa rõ'
export const fusionLine = (f) =>
  `SmartBot: ${f.bot ? nameOf(f.bot) : 'không hiểu'}. Mô hình trên máy chủ: ${f.model ? nameOf(f.model) : 'chưa đủ chắc'} (${Math.round(f.score * 100)}%).` // prettier-ignore

// said: lượt của người bệnh. bot: câu trả lời ngay sau đó.
export function explainTurn(said, bot) {
  if (!said || !bot || bot.by !== 'bot' || said.by !== 'user' || said.verified !== undefined)
    return []
  const out = []
  const d = bot.decision
  if (said.signal === 'urgent') out.push('Luật dấu hiệu nguy hiểm nhận ra tình huống khẩn, không chờ dịch vụ nào.') // prettier-ignore
  if (d?.fusion && HOW_LINES[d.fusion.how])
    out.push(fusionLine(d.fusion), HOW_LINES[d.fusion.how])
  else if (d?.source === 'speech_check') out.push('Câu nghe được rời rạc, không đủ tin để đoán ý.')
  else if (!d && said.answer) out.push('Bộ luật đã hiểu lời đáp ngắn này nên không cần hỏi SmartBot.') // prettier-ignore
  else if (d?.source === 'fallback') out.push('Dịch vụ hiểu ý không trả lời, dùng bộ luật trên máy chủ.') // prettier-ignore
  if (said.guess) out.push('Ý này do máy đoán nên hỏi người bệnh xác nhận trước khi ghi.')
  if (bot.probe) out.push('Có dấu hiệu cần xác minh: đã báo bác sĩ trước, rồi mới hỏi lại.')
  if (bot.drug) out.push(`Còn tên hoặc hàm lượng thuốc chưa chắc: hỏi lại lần ${bot.drug.asked}, tối đa 2 lần. Không tự kết luận đúng hay sai thuốc.`) // prettier-ignore
  if (d?.note) out.push('Lời đáp trái với lượt trước: đã ghi chú để bác sĩ xem.')
  return out
}
export function whyBlock(said, bot, esc) {
  const lines = explainTurn(said, bot)
  return lines.length
    ? `<details class="turn-why"><summary>Vì sao trả lời như vậy</summary><ul>${lines.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>`
    : ''
}

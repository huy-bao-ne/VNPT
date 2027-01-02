// Speech variants only. They must still pass the original contextual safety rules.
export function equivalentSpeech(text) {
  return text
    .normalize('NFC')
    .replace(/(tay|chân|chưn)([^,.;!?]{0,35})buông thòng/giu, '$1$2buông thõng')
    .replace(/(nhấc|giơ|cử động|nhúc nhích) hông (lên|được|nổi)/giu, '$1 không $2')
    .replace(
      /(mắt[^,.;!?]{0,30})đen thui (?:một|1) bên (?:hổng|không) thấy đường/giu,
      '$1không nhìn thấy một bên mắt',
    )
    .replace(/(nói|nó cứ|nói cứ) líu cả lưỡi/giu, (_, v) =>
      v === 'nó cứ' ? 'nó cứ líu lưỡi' : 'nói líu lưỡi',
    )
}
export function joinFragment(call, text) {
  if (!call || call.phase === 'verify') return null
  const last = call.turns.at(-2)
  if (
    last?.by !== 'user' ||
    !last.text ||
    last.frame?.hypothetical ||
    last.frame?.polarity === 'negative'
  )
    return null
  const prefix = last.text.trim().replace(/[. …]+$/u, '')
  if (!/(?:^| )(?:đang|vừa|bỗng|đột nhiên|bị) (?:đau|tức|khó|không thở|co)$/iu.test(prefix))
    return null
  if (!/^(?:ngực|thở|nổi|được|giật)(?:$|[ ,.!])/iu.test(text.trim())) return null
  if (/không phải|không có|chưa|hết rồi|giả sử|nếu |hôm qua/iu.test(prefix + ' ' + text))
    return null
  return prefix + ' ' + text.trim()
}
export function contactState(watch, alert) {
  if (watch?.reason === 'hangup') return 'hangup'
  if (watch?.reason === 'offline') return 'offline'
  if (watch?.reason === 'mic' || ['missing', 'denied', 'lost', 'muted'].includes(watch?.mic))
    return 'mic'
  if (watch?.status === 'lost') return alert ? 'lost_after_alert' : 'unanswered'
  if (watch?.status === 'asking') return 'confirming'
  return watch?.status || 'unknown'
}

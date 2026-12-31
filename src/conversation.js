import { normalize } from './dialogue.js'

// Mỗi câu hỏi mang trạng thái của chính cuộc gọi. Không đưa lời kể cũ vào prompt bên ngoài.
const symptoms = [
  [/\b(?:dau|nhuc) dau\b/, 'đau đầu'],
  [/\b(?:kho ngu|mat ngu|ngu khong ngon|tran troc)\b/, 'khó ngủ'],
  [/\b(?:an uong kem|chan an|an kem|an khong ngon)\b/, 'ăn uống kém'],
  [/\bmet(?: moi)?\b/, 'mệt'],
]
function symptomOf(line) {
  for (const [re, name] of symptoms) {
    const match = re.exec(line)
    if (match && !/(?:khong|chua|het)(?: con| bi| thay| he)* $/.test(line.slice(0, match.index)))
      return name
  }
  return ''
}
function duration(text) {
  const match =
    /\b(?:(?:khoang |gan |hon |duoc )?(?:\d{1,3}|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|vai|may) (?:hom|ngay|tuan|thang|dem|tieng|gio)|(?:tu )?(?:sang|trua|chieu|toi|dem) (?:nay|qua)|(?:tu )?hom (?:qua|kia))\b/g
  text = text.normalize('NFC').trim()
  const found = [...normalize(text).matchAll(match)].at(-1)
  return found ? text.slice(found.index, found.index + found[0].length) : ''
}
export function contextDetail(call) {
  const m = call.turns.at(-1)?.memory
  if (!m) return ''
  const first = call.turns[m.start]
  return [
    first?.by === 'user' ? 'Lời kể ban đầu: ' + first.text : '',
    m.duration ? 'Thời gian người bệnh báo: ' + m.duration : '',
    m.trend ? 'Diễn biến: ' + m.trend : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

export function followConversation(c, text, base, decision, worse) {
  const line = normalize(text)
  const prev = c.turns.at(-1)
  const old = c.phase === 'follow' ? prev?.memory : null
  const name = symptomOf(line)
  if (
    !old &&
    (c.phase !== 'ask' ||
      base.issue !== 'Cần kiểm tra lời kể' ||
      worse ||
      ['human', 'worsening', 'medicine', 'appointment'].includes(decision?.intent))
  )
    return
  if (!old && !name && !['symptom', 'health_advice', 'headache'].includes(decision?.intent)) return
  if (!old && /\b(lieu|thuoc|ke don|may vien|uong gi|chan doan|bac si|dieu duong)\b/.test(line))
    return
  if (!old && decision?.intent === 'dose' && name !== 'đau đầu') return
  const m = { start: c.turns.length, round: 0, name: '', duration: '', trend: '', ...old }
  if (old?.field === 'symptom' && name) m.start = c.turns.length
  const head = m.name === 'đau đầu'
  const no =
    /^(?:da |vang |bac |toi )*(?:khong|chua)(?: co)?(?: a| dau| bac| chau| dau hieu nao| gi ca)*[.! ,]*$/.test(
      line,
    )
  const yes =
    /^(?:da |vang |bac |toi )*(?:co|dung|vang|phai)(?: roi| a| dau hieu do| dau hieu vua ke| dau hieu nay| bi| chau oi)*[.! ,]*$/.test(
      line,
    )
  const danger =
    head &&
    ((m.field === 'danger' && yes) ||
      line
        .split(/[,.;]|\bnhung\b/)
        .some(
          (part) =>
            /\b(du doi|dot ngot|yeu tay|yeu chan|kho noi|noi kho|mat thi luc|lu lan)\b/.test(
              part,
            ) && !/\b(khong|chua|het)\b/.test(part),
        ))
  if (danger)
    return {
      phase: 'case',
      priority: 0,
      issue: 'Đau đầu kèm dấu hiệu khẩn',
      detail: contextDetail(c),
      reply:
        'Bác hãy gọi ngay 115 tại Việt Nam hoặc nhờ người gần đó gọi. Đây là bản mô phỏng, chưa có cuộc gọi thật.',
    }
  const handoff = (reason, reply) => ({
    phase: 'case',
    priority: 1,
    issue: reason,
    detail: contextDetail(c),
    reply: reply || 'Cháu đã ghi lại lời bác để điều dưỡng xem lại. Đây là cuộc gọi thử ạ.',
  })
  if (
    old &&
    /\b(gap|noi chuyen voi|chuyen cho|goi) (?:bac si|dieu duong|y ta)|\b(dung lai|khong muon tra loi)\b/.test(
      line,
    )
  )
    return handoff('Đề nghị gặp nhân viên y tế')
  if (old && /\b(thuoc|lieu|ke don|chan doan)\b/.test(line) && base.issue === 'Cần kiểm tra lời kể')
    return handoff(
      'Cần tư vấn chuyên môn',
      'Cháu không thể chẩn đoán hoặc đổi liều. Cháu đã ghi lại câu hỏi để nhân viên y tế xem xét ạ.',
    )
  if (worse) return
  if (old && base.phase !== 'done' && base.issue !== 'Cần kiểm tra lời kể') return
  if (
    old &&
    /\b(nhac lai|hoi lai|nghe khong ro|noi lai)\b/.test(line) &&
    m.round >= 2 &&
    prev.text === c.turns.at(-3)?.text
  )
    return handoff('Cần hỗ trợ trao đổi')
  const question = (field, reply) => {
    const suggestions = {
      symptom: ['Tôi hơi mệt', 'Tôi đau đầu', 'Bác khó ngủ'],
      danger: ['Có', 'Không', 'Tôi không chắc'],
      duration: [
        'Khoảng ba hôm',
        'Từ sáng nay',
        'Từ hôm qua, hôm nay bác thấy mệt hơn.',
        'Bác không nhớ rõ.',
      ],
      trend: ['Đỡ hơn', 'Vẫn vậy', 'Nặng hơn', 'Tôi muốn gặp điều dưỡng'],
    }
    if (m.round >= 5) return handoff('Cần kiểm tra triệu chứng')
    return {
      phase: 'follow',
      suggestions: suggestions[field],
      topic: m.name === 'đau đầu' ? 'headache' : 'symptom',
      memory: { ...m, field, round: m.round + 1 },
      reply,
    }
  }
  if (old && /\b(nhac lai|hoi lai|nghe khong ro|noi lai)\b/.test(line))
    return question(m.field, prev.text)
  if (old && /\b(khong nho|khong ro|khong chac|khong biet)\b/.test(line))
    return handoff('Cần làm rõ triệu chứng')
  if (name && m.name && name !== m.name) return handoff('Người bệnh kể thêm triệu chứng')

  if (!m.name) m.name = name || (!old && decision?.intent === 'symptom' ? 'khó chịu' : '')
  if (!m.name)
    return old
      ? handoff('Cần làm rõ triệu chứng')
      : question('symptom', 'Bác thấy khó chịu nhất ở đâu ạ?')
  const when = duration(text)
  if (when) m.duration = when
  const time = m.duration.toLowerCase()
  const recap = 'Bác ' + m.name + ' ' + time
  if (/\b(nhu cu|van vay|van the|khong doi|khong nang hon|khong do|van con dau)\b/.test(line))
    m.trend = 'chưa thấy đỡ'
  else if (/\b(do hon|da do|giam dan|bot hon|khoe hon)\b/.test(line)) m.trend = 'đã đỡ'
  if (m.name === 'đau đầu' && !m.checked) {
    if (
      m.field === 'danger' &&
      (no || (/^khong[, ]+/.test(line) && duration(text) && !line.includes('nhung')))
    )
      m.checked = true
    else if (m.field === 'danger' && (!when || m.reasked))
      return handoff(
        'Cần đánh giá đau đầu',
        'Cháu chưa xác định được dấu hiệu cảnh báo. Nếu có dấu hiệu vừa kể, bác hãy gọi 115 ngay. Bác cần được nhân viên y tế đánh giá trực tiếp ạ.',
      )
    else {
      m.reasked = m.field === 'danger'
      const intro = m.reasked
        ? 'Cháu nghe bác nói ' + time + '. '
        : /troi|thoi tiet/.test(line)
          ? 'Cháu chưa thể kết luận nguyên nhân do thời tiết. '
          : ''
      return question(
        'danger',
        intro +
          'Bác có đau đột ngột dữ dội, yếu tay chân, khó nói, lú lẫn hoặc mất thị lực không ạ? Nếu có, bác hãy gọi 115 ngay.',
      )
    }
  }
  if (
    (m.field === 'duration' && !when) ||
    (m.field === 'trend' && !m.trend && (!when || when === old.duration))
  )
    return handoff('Cần kiểm tra triệu chứng')
  if (!m.duration) return question('duration', 'Bác bắt đầu thấy ' + m.name + ' từ khi nào ạ?')
  if (!m.trend)
    return question(
      'trend',
      recap + ' rồi. So với lúc mới bị, giờ bác thấy đỡ hơn, vẫn vậy hay nặng hơn ạ?',
    )
  return {
    ...handoff(
      'Cần kiểm tra triệu chứng',
      recap + ' và giờ ' + m.trend + '. Cháu đã ghi lại để điều dưỡng xem xét ạ.',
    ),
    detail: [contextDetail(c), 'Diễn biến: ' + m.trend].filter(Boolean).join(' · '),
  }
}

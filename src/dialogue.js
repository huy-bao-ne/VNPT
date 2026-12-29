// Các mẫu câu cho buổi diễn thử, chưa được thẩm định lâm sàng.
export const greeting =
  'Cháu là trợ lý AI CareLoop của phòng khám. Để xác minh, bác cho cháu xin năm sinh được không ạ?'
export const question =
  'Cảm ơn bác. Hôm nay bác thấy trong người thế nào, có điều gì cần phòng khám hỗ trợ không ạ?'
export const callback = 'Bác đã nhận được sự hỗ trợ từ phòng khám chưa ạ?'
export const normalize = (text) =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim()
const warning =
  /dau (?:tuc )?nguc|tuc nguc|kho tho|khong tho (?:noi|duoc)|ngat xiu|cuu (?:toi|bac)|cap cuu/g
const uncertain =
  /hom qua|tuan truoc|truoc day|da het|het roi|ong nha|ba nha|vo toi|chong toi|me toi|bo toi|con toi|neu |gia su/
function inspect(text) {
  const line = normalize(text)
  if (line === '5') return { risk: 'urgent', symptoms: [] }
  const symptoms = []
  let result = 'other'
  // Xét từng cụm để “không đau ngực nhưng khó thở” vẫn bật cảnh báo.
  for (const part of line.split(/[,.!?;]|\b(?:nhung|tuy nhien|con toi thi)\b/)) {
    let last = 0
    for (const m of part.matchAll(warning)) {
      const before = part.slice(last, m.index)
      last = m.index + m[0].length
      if (uncertain.test(part) || (/khong (?:con )?$/.test(before) && part.includes('nua')))
        result = 'unclear'
      else if (/(?:khong|chua|chang)(?: he| bi| thay| co| con| thay bi)*\s*$/.test(before)) {
        if (result === 'other') result = 'negative'
      } else symptoms.push(m[0])
    }
  }
  return { risk: symptoms.length ? 'urgent' : result, symptoms }
}
export const screen = (text) => inspect(text).risk

function count(line) {
  const match = line.match(/\b(\d+|khong|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s*vien\b/)
  if (!match) return null
  return /^\d+$/.test(match[1])
    ? Number(match[1])
    : 'khong mot hai ba bon nam sau bay tam chin muoi'.split(' ').indexOf(match[1])
}

export function step(call, person, text, assessment = null) {
  const line = normalize(text)
  const { risk, symptoms } = inspect(text)
  const open = (issue, priority = 2, detail = '') => ({
    phase: 'case',
    issue,
    priority,
    detail,
    reply:
      priority === 0
        ? 'Đã mở ca khẩn mô phỏng cho người trực. Không có cuộc gọi thật nào được thực hiện.'
        : 'Cháu đã ghi nhận để điều dưỡng kiểm tra và liên hệ lại với bác ạ.',
  })
  if (risk === 'urgent') {
    const chest = symptoms.some((x) => x.includes('nguc')),
      breathing = symptoms.some((x) => x.includes('tho'))
    const issue =
      chest && breathing
        ? 'Đau ngực, khó thở'
        : breathing
          ? 'Khó thở'
          : chest
            ? 'Đau tức ngực'
            : 'Yêu cầu hỗ trợ khẩn'
    return open(issue, 0, call.phase === 'verify' ? 'Chưa xác minh người nghe' : '')
  }
  if (call.phase === 'verify') {
    if (line.match(/\b\d{4}\b/)?.[0] !== String(person.year)) {
      return call.failures
        ? { phase: 'failed', reply: 'Cháu xin phép gặp đúng người đã đăng ký vào dịp khác ạ.' }
        : {
            phase: 'verify',
            failures: 1,
            reply: 'Cháu chưa xác minh được. Bác nhắc lại năm sinh giúp cháu nhé.',
          }
    }
    return call.parent ? { phase: 'callback', reply: callback } : { phase: 'ask', reply: question }
  }
  if (assessment === 'urgent')
    return open('Cảnh báo từ mô hình', 0, 'Cần người trực kiểm tra lời kể gốc.')
  if (
    assessment === 'unclear' ||
    risk === 'unclear' ||
    (/dep.*chat|chat.*dep|bi te\b/.test(line) && call.phase !== 'clarify')
  ) {
    if (call.phase === 'clarify') return open('Cần xác minh lời kể', 1)
    return {
      phase: 'clarify',
      reply: line.includes('dep')
        ? 'Bác thấy chân mình sưng lên hay do đôi dép chật ạ?'
        : 'Điều đó đang xảy ra với chính bác ngay lúc này phải không ạ?',
    }
  }
  if (call.phase === 'clarify') {
    if (
      /^(dung|co|phai|vang|u)\b/.test(line) &&
      /nguc|kho tho|cap cuu/.test(normalize(call.turns.at(-2)?.text || ''))
    )
      return open('Xác nhận dấu hiệu khẩn', 0)
    if (/dep moi|do dep|chi la dep|khong sung|khong phai/.test(line))
      return {
        phase: call.parent ? 'callback' : 'ask',
        reply: call.parent ? callback : 'Dạ, cháu đã ghi nhận. Bác còn cần hỗ trợ gì nữa không ạ?',
      }
    return open(/sung|phu/.test(line) ? 'Chân sưng bất thường' : 'Cần xác minh lời kể', 1)
  }
  if (call.phase === 'callback') {
    const yes =
      /^(?:vang[, ]+)?(?:(?:toi|bac) )?(?:da duoc (?:ho tro|giup)|da nhan duoc (?:thuoc|su ho tro)|da co thuoc|co roi|co|roi|duoc ho tro roi)(?: roi)?(?: a)?[.! ]*$/.test(
        line,
      )
    const no = /chua|khong|chang|nhung|van con/.test(line)
    if (!yes && !no)
      return { phase: 'callback', reply: 'Bác xác nhận giúp cháu là đã được hỗ trợ hay chưa ạ?' }
    return no
      ? { phase: 'pending', reply: 'Cháu sẽ chuyển lại cho điều dưỡng tiếp tục hỗ trợ bác.' }
      : { phase: 'confirmed', reply: 'Cảm ơn bác đã xác nhận. Cháu xin phép kết thúc cuộc gọi ạ.' }
  }
  if (call.phase === 'count' || /con .*vien|het thuoc|thieu thuoc/.test(line)) {
    if (call.phase !== 'count')
      return {
        phase: 'count',
        reply: 'Bác đếm lại và đọc giúp cháu tên trên vỉ cùng số viên còn lại nhé.',
      }
    const n = count(line)
    if (
      n === null ||
      !line.includes(normalize(person.med)) ||
      n > 1000 ||
      /khong ro|khong nho/.test(line)
    )
      return open('Cần đối chiếu đơn thuốc', 1, 'Chưa xác nhận được tên thuốc hoặc số viên.')
    const days = Math.floor(n / person.daily)
    const detail =
      n +
      ' viên ' +
      person.med +
      ' đủ khoảng ' +
      days +
      ' ngày theo đơn mẫu. Còn ' +
      person.days +
      ' ngày đến lịch hẹn.'
    if (days < person.days) return open('Sắp hết thuốc', 1, detail)
    return {
      phase: 'ask',
      reply: 'Cháu đã ghi lại số viên để phòng khám đối chiếu. Bác còn cần hỗ trợ gì không ạ?',
    }
  }
  if (/tai kham|lich hen/.test(line)) return open('Hỗ trợ tái khám')
  if (/quen.*thuoc/.test(line)) return open('Quên uống thuốc', 1)
  if (
    /^(khong( a)?|het roi|toi van khoe|bac van khoe|binh thuong|toi khoe|khong can gi|khong con gi)[.! ]*$/.test(
      line,
    ) ||
    (risk === 'negative' &&
      /^(?:bac|toi|chau|khong|chua|chang|co|he|thay|bi|cung|dau|nguc|kho|tho|va|a|[,.! ])+$/.test(
        line,
      ))
  )
    return { phase: 'done', reply: 'Cảm ơn bác đã chia sẻ. Cháu xin phép kết thúc cuộc gọi ạ.' }
  if (/chong mat/.test(line)) return open('Chóng mặt', 1)
  return open('Cần kiểm tra lời kể', 1)
}

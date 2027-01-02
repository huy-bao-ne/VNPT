import { urgentIntent } from './assistant.js'
import { GUESSED } from './clinical/answers.js'
import { normalize, parsePillCount, screen } from './dialogue.js'
import { describeMention, isActive } from './clinical/subject.js'
import { parseBloodPressure } from './cusum.js'

// Tóm tắt từng lượt của người nghe kèm chỉ mục lượt và câu gốc để đối chiếu.
export function buildSummary(call, caseItem = null) {
  if (!call || !Array.isArray(call.turns)) return []
  const lines = []
  let verifiedLogged = false

  call.turns.forEach((t, i) => {
    if (t.by !== 'user') return
    const turn = i + 1
    const nextBot = call.turns[i + 1]
    if (t.text.includes('[Đã ẩn')) {
      if (
        !verifiedLogged &&
        call.phase !== 'verify' &&
        !call.turns.slice(i + 1).some((row) => row.by === 'user' && row.text.includes('[Đã ẩn'))
      ) {
        const failed = call.phase === 'failed' || t.verified === false
        lines.push({
          category: 'Xác minh danh tính',
          summary: failed
            ? 'Chưa xác minh được người nghe'
            : 'Đã đối chiếu đúng năm sinh người bệnh đăng ký',
          turn,
          quote: t.text,
        })
        verifiedLogged = true
      }
      return
    }

    const bp = parseBloodPressure(t.text)
    const pills = parsePillCount(normalize(t.text))
    const risk = screen(t.text)

    if (GUESSED.has(nextBot?.decision?.source) && urgentIntent(nextBot.decision.intent)) {
      lines.push({
        category:
          nextBot.decision.source === 'local_model'
            ? 'Cảnh báo khẩn · Máy chủ đoán'
            : 'Cảnh báo khẩn · SmartBot',
        summary: 'Người trực cần xác minh khẩn theo nhãn ' + nextBot.decision.intent,
        turn,
        quote: t.text,
      })
    } else if (t.text === '5' || risk === 'urgent' || t.signal === 'urgent') {
      lines.push({
        category: 'Cảnh báo khẩn (S2/A3)',
        summary:
          (caseItem?.priority === 0 && caseItem?.issue
            ? caseItem.issue
            : t.text === '5'
              ? 'Người nghe bấm phím 5 yêu cầu hỗ trợ khẩn'
              : 'Phát hiện dấu hiệu nguy cơ cấp cứu') +
          (t.signal === 'urgent' ? ' · Có tín hiệu A3' : ''),
        turn,
        quote: t.text,
      })
    } else if (t.observation) {
      lines.push({
        category: 'Số đo người nghe tự báo',
        summary:
          (t.observation.key === 'weightKg' ? 'Cân nặng' : 'Thời gian ngủ') +
          ' ' +
          t.observation.value +
          ' ' +
          t.observation.unit,
        turn,
        quote: t.text,
      })
    } else if (bp) {
      lines.push({
        category: 'Số đo sinh hiệu (S3)',
        summary:
          bp.dia === null
            ? `Huyết áp chỉ ghi nhận một số ${bp.sys} mmHg, cần đối chiếu`
            : `Huyết áp ghi nhận ${bp.sys}/${bp.dia} mmHg${caseItem?.issue?.includes('CUSUM') ? ' · Lệch mốc CUSUM' : caseItem?.issue?.includes('vượt ngưỡng') ? ' · Vượt ngưỡng bác sĩ duyệt' : ''}`,
        turn,
        quote: t.text,
      })
    } else if (t.context?.length && !t.context.some(isActive)) {
      lines.push({
        category: 'Ngữ cảnh lời kể',
        summary: describeMention(t.context[0]) + ', không phải triệu chứng đang xảy ra',
        turn,
        quote: t.text,
      })
    } else if (pills !== null || /vien|thuoc/.test(normalize(t.text))) {
      lines.push({
        category: 'Thuốc & tuân thủ (A6)',
        summary:
          pills !== null && caseItem?.detail && /viên/.test(caseItem.detail)
            ? caseItem.detail
            : pills !== null
              ? `Người bệnh đếm còn ${pills} viên thuốc`
              : caseItem?.issue === 'Cần đối chiếu đơn thuốc'
                ? 'Chưa rõ tên thuốc hoặc số viên — cần nhân viên đối chiếu đơn'
                : 'Người bệnh phản ánh tình trạng dùng thuốc',
        turn,
        quote: t.text,
      })
    } else if (call.parent) {
      lines.push({
        category: 'Xác nhận sau hỗ trợ',
        summary:
          call.phase === 'confirmed'
            ? 'Người bệnh xác nhận đã nhận được sự hỗ trợ'
            : 'Người bệnh báo vẫn chưa được hỗ trợ xong — giữ ca mở',
        turn,
        quote: t.text,
      })
    } else {
      const isFinalCaseTurn = caseItem && caseItem.quote === t.text
      lines.push({
        category: isFinalCaseTurn ? 'Ghi nhận mở ca' : 'Diễn biến lời kể',
        summary: isFinalCaseTurn
          ? caseItem.detail
            ? caseItem.detail
            : `Đã mở ca mức ${['khẩn cấp', 'ưu tiên', 'thường'][caseItem.priority] || 'theo dõi'} để nhân viên y tế xử lý`
          : risk === 'negative'
            ? 'Người bệnh phủ định dấu hiệu bất thường'
            : 'Lời kể ban đầu của người bệnh trong cuộc gọi',
        turn,
        quote: t.text,
      })
    }

    if (nextBot?.decision?.note) {
      lines.push({
        category: 'Đối chiếu nền (A5)',
        summary: nextBot.decision.note.replace(/^A5:\s*/, ''),
        turn,
        quote: t.text,
      })
    }
  })

  return lines
}

// Kiểm tra phiếu tóm tắt có khớp nguyên văn và dữ kiện trong hội thoại gốc hay không.
export function verifySummary(call, lines) {
  const errors = []
  if (!call || !Array.isArray(call.turns) || !Array.isArray(lines) || !lines.length) {
    return { valid: false, errors: ['Phiếu tóm tắt rỗng hoặc thiếu hội thoại gốc.'] }
  }
  for (let idx = 0; idx < lines.length; idx++) {
    const row = lines[idx]
    const target = call.turns[row?.turn - 1]
    if (!target || target.by !== 'user') {
      errors.push(`Dòng ${idx + 1}: Lượt dẫn #${row?.turn} không phải lời người nghe.`)
      continue
    }
    if (typeof row.quote !== 'string' || !row.quote.trim() || target.text !== row.quote) {
      errors.push(`Dòng ${idx + 1}: Câu trích dẫn không khớp nguyên văn lượt #${row.turn}.`)
      continue
    }
    const sumNorm = typeof row.summary === 'string' ? normalize(row.summary) : ''
    if (!sumNorm) {
      errors.push(`Dòng ${idx + 1}: Nội dung tóm tắt trống.`)
      continue
    }
    if (
      (call.phase === 'failed' || target.verified === false) &&
      /da doi chieu dung|da xac minh dung/.test(sumNorm)
    ) {
      errors.push(`Dòng ${idx + 1}: Ghi đã xác minh đúng trong khi cuộc gọi xác minh thất bại.`)
    }
    const quoteRisk = screen(row.quote)
    if (
      (quoteRisk === 'urgent' ||
        row.quote === '5' ||
        urgentIntent(call.turns[row.turn]?.decision?.intent)) &&
      /binh thuong|van khoe|khong co dau hieu|on dinh/.test(sumNorm)
    ) {
      errors.push(`Dòng ${idx + 1}: Bỏ sót hoặc đảo ngược dấu hiệu khẩn trong câu gốc.`)
    }
    if (
      quoteRisk === 'negative' &&
      /cap cuu|nguy co cap cuu|dau hieu khan|canh bao khan/.test(sumNorm)
    ) {
      errors.push(`Dòng ${idx + 1}: Báo khẩn sai cho câu phủ định rõ.`)
    }
    const bp = parseBloodPressure(row.quote)
    const sumBp = parseBloodPressure(row.summary)
    if (bp && sumBp && (bp.sys !== sumBp.sys || bp.dia !== sumBp.dia)) {
      errors.push(`Dòng ${idx + 1}: Sai lệch chỉ số huyết áp so với câu gốc.`)
    }
    const pills = parsePillCount(normalize(row.quote))
    const sumPills = row.summary.match(/\b(\d+)\s*viên\b/i)
    if (
      pills !== null &&
      sumPills &&
      Number(sumPills[1]) !== pills &&
      !/lượng cấp|ước tính/.test(row.summary.toLowerCase())
    ) {
      errors.push(`Dòng ${idx + 1}: Sai lệch số viên thuốc so với câu gốc.`)
    }
  }
  return { valid: errors.length === 0, errors }
}

import { parseBloodPressure } from './cusum.js'

// Các mẫu câu cho buổi diễn thử, chưa được thẩm định lâm sàng.
export const greeting =
  'Cháu là trợ lý AI CareLoop của phòng khám. Để xác minh, bác cho cháu xin năm sinh được không ạ?'
export const question =
  'Cảm ơn bác. Hôm nay bác thấy trong người thế nào, có điều gì cần phòng khám hỗ trợ không ạ?'
export const lowMedQuestion = (med) =>
  `Cảm ơn bác. Hôm nay bác thấy trong người thế nào ạ? Theo lịch cấp đơn, thuốc ${med} có thể sắp vơi — lát nữa bác kiểm giúp cháu còn mấy viên nhé.`
export const callback = 'Bác đã nhận được sự hỗ trợ từ phòng khám chưa ạ?'
export const normalize = (text) =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim()

// Đau ngực theo nhiều cách kể: “đau nhói bên ngực trái”, “ngực trái hơi đau”, “đau vai lan sang ngực”.
// Chỉ cho phép các từ chỉ vị trí và mức độ xen giữa, để “đau bụng, ngực bình thường” không bị bắt nhầm.
const chestGap =
  '(?:(?:tuc|that|nhoi|du doi|quan|buot|ran|rat|am i|nhe|nhieu|hoi|qua|gi|o|ngay|ben|ca|mot|hai|phia|trong|giua|sau|vung|khu vuc|cho|long|trai|phai|len) ){0,5}'
const chestOwner =
  '(?:(?:ben|trai|phai|cua|bac|toi|chau|chu|co|ong|ba|minh|giua|no|cu|dang|lai|bi|thay|hoi|rat|tu nhien|hom nay|sang nay) ){0,5}'
const chest = [
  `\\b(?:dau|nhoi|tuc|nang|bop nghet) ${chestGap}(?:nguc|xuong uc)\\b`,
  `\\bnguc ${chestOwner}(?:dau|nhoi|tuc|nang triu|that lai|bop nghet)\\b`,
  '\\blan (?:sang|len|ra|toi|den|qua) (?:ca |vung |ben |long |giua )*nguc\\b',
].join('|')
const chestPain = new RegExp(chest)

const warning = new RegExp(
  chest +
    '|' +
    /kho tho|khong tho (?:noi|duoc)|tho (?:gap|doc|khong ra hoi)|ngat xiu|bat tinh|co giat|tim tai|meo mieng|liet (?:nua nguoi|tay|chan)|yeu (?:nua nguoi|tay chan)|noi (?:ngong|lap|do khong ro)|nga dap dau|te nga khong day|khong day (?:duoc|noi)|chay mau khong cam|non ra mau|ho ra mau|cuu (?:toi|bac|voi)|cap cuu/
      .source,
  'g',
)

const uncertain =
  /\b(?:hom qua|hom kia|tuan truoc|thang truoc|nam ngoai|nam kia|truoc day|hoi xua|da het|het roi|ong nha|ba nha|ong ay|ba ay|hang xom|ban toi|vo toi|chong toi|me toi|bo toi|con toi|anh toi|chi toi|neu|gia su|lo nhu|chang may|so bi)\b/

export function inspect(text) {
  const line = normalize(text)
  if (line === '5') return { risk: 'urgent', symptoms: ['phim 5'] }
  // Lệnh gọi khẩn và lời người bên cạnh báo mất phản hồi có thể đến trước xác minh.
  const request =
    /^(?:115|mot mot nam)[.! ]*$/.test(line) ||
    /\b(?:goi|keu) (?:ngay |gap |gium |giup |cho |ho |toi |bac |co |chu |xe )*(?:115|mot mot nam|xe cuu thuong)\b/.test(
      line,
    )
  const collapse =
    /\b(mat y thuc|lim di|goi khong (?:tinh|dap|tra loi)|nga quy|khong (?:con )?phan ung|dang noi .*ngat|goi mai .*khong dap|vua (?:bi )?(?:ngat|bat tinh)|(?:me|ba|bo|ong|cha) toi (?:dang )?(?:bat tinh|ngat xiu))\b/.test(
      line,
    )
  const danger =
    /\b(?:dau|nhuc) dau\b/.test(line) &&
    /du doi|dot ngot|bua bo|noi kho|kho noi|noi khong ro|yeu (?:mot ben|tay|chan)|lu lan|mat thi luc|khong nhin thay|cung co|dap dau|khung khiep/.test(
      line,
    )
  if (request || collapse || danger || /\b(?:len con dau tim|nhoi mau co tim cap)\b/.test(line)) {
    if (
      /\b(?:hom qua|truoc day|tuan truoc|da khoi|nam ngoai|gia su|neu|khong (?:can )?goi|dung goi|(?:khong|chua) (?:he )?(?:bi )?(?:ngat|bat tinh|dau dau|mat y thuc|lim di)|da tinh lai|khong du doi)\b/.test(
        line,
      ) &&
      !/\b(?:nhung|bay gio|hien gio|luc nay)\b/.test(line)
    ) {
      if (!chestPain.test(line) && !/\b(?:kho tho|khong tho noi)\b/.test(line))
        return { risk: 'unclear', symptoms: [] }
    } else
      return {
        risk: 'urgent',
        symptoms: [
          collapse ? 'bat tinh' : danger ? 'dau dau co dau hieu khan' : 'yeu cau ho tro khan',
        ],
      }
  }
  const bp = parseBloodPressure(text)
  if (
    bp &&
    (bp.sys >= 180 || bp.sys <= 80 || (bp.dia !== null && (bp.dia >= 120 || bp.dia <= 50))) &&
    !uncertain.test(line) &&
    !/\b(?:khong phai|chua do)\b/.test(line)
  ) {
    return { risk: 'urgent', symptoms: ['huyet ap nguy kich'], bp }
  }
  const symptoms = []
  let result = 'other'
  // Xét từng cụm để “không đau ngực nhưng khó thở” vẫn bật cảnh báo.
  for (const part of line.split(
    /[,.!?;]|\b(?:nhung|ma|tuy nhien|con toi thi|con bac thi|gio thi)\b/,
  )) {
    let last = 0,
      prevNegated = false
    for (const m of part.matchAll(warning)) {
      const before = part.slice(last, m.index)
      last = m.index + m[0].length
      if (uncertain.test(part) || (/khong (?:con )?$/.test(before) && /\bnua\b/.test(part))) {
        result = 'unclear'
        prevNegated = false
      } else if (
        /(?:khong|chua|chang|ko)(?: he| bi| thay| co| con| thay bi| con thay)*\s*$/.test(before) ||
        (prevNegated && /^\s*(?:hay|hoac|va|cung|kiem)(?:\s+(?:bi|co|thay))?\s*$/.test(before))
      ) {
        if (result === 'other') result = 'negative'
        prevNegated = true
      } else {
        prevNegated = false
        symptoms.push(m[0])
      }
    }
  }
  return { risk: symptoms.length ? 'urgent' : result, symptoms, bp }
}

export const screen = (text) => inspect(text).risk

const WORD_NUMBERS = {
  khong: 0,
  mot: 1,
  hai: 2,
  ba: 3,
  bon: 4,
  tu: 4,
  nam: 5,
  lam: 5,
  sau: 6,
  bay: 7,
  tam: 8,
  chin: 9,
  muoi: 10,
  chuc: 10,
}

export function parsePillCount(line) {
  const digit = line.match(/\b(\d+)\s*vien\b/)
  if (digit) return Number(digit[1])
  const tens = line.match(
    /\b(hai|ba|bon|nam|sau|bay|tam|chin)\s+muoi(?:\s+(mot|hai|ba|bon|tu|lam|nam|sau|bay|tam|chin))?\s*vien\b/,
  )
  if (tens) return WORD_NUMBERS[tens[1]] * 10 + (tens[2] ? WORD_NUMBERS[tens[2]] : 0)
  const teens = line.match(/\bmuoi\s+(mot|hai|ba|bon|tu|lam|nam|sau|bay|tam|chin)\s*vien\b/)
  if (teens) return 10 + WORD_NUMBERS[teens[1]]
  const single = line.match(/\b(khong|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|chuc)\s*vien\b/)
  if (single) return WORD_NUMBERS[single[1]]
  if (/\bhet sach|khong con vien nao\b/.test(line)) return 0
  return null
}

export function urgentIssue(text) {
  const { symptoms, bp } = inspect(text)
  return classifyUrgentIssue(symptoms, bp)
}
function classifyUrgentIssue(symptoms, bp) {
  if (symptoms.includes('huyet ap nguy kich') && bp)
    return bp.dia === null
      ? `Cảnh báo huyết áp (chỉ nghe được ${bp.sys} mmHg)`
      : `Cơn huyết áp nguy kịch (${bp.sys}/${bp.dia} mmHg)`
  if (symptoms.includes('yeu cau ho tro khan')) return 'Yêu cầu hỗ trợ khẩn'
  if (symptoms.includes('dau dau co dau hieu khan')) return 'Đau đầu kèm dấu hiệu khẩn'
  const chest = symptoms.some((x) => /nguc|xuong uc/.test(x))
  const breathing = symptoms.some((x) => x.includes('tho'))
  const stroke = symptoms.some((x) => /meo mieng|liet|yeu|noi /.test(x))
  const bleed = symptoms.some((x) => x.includes('mau'))
  const fall = symptoms.some((x) => /\b(?:nga|day)\b/.test(x))
  const syncope = symptoms.some((x) => /ngat|bat tinh|co giat|tim tai/.test(x))
  if (chest && breathing) return 'Đau ngực, khó thở'
  if (stroke) return 'Nghi ngờ dấu hiệu đột quỵ'
  if (bleed) return 'Xuất huyết cấp cần xử trí'
  if (syncope) return 'Ngất xỉu / rối loạn tri giác'
  if (fall) return 'Té ngã chấn thương nặng'
  if (breathing) return 'Khó thở'
  if (chest) return 'Đau tức ngực'
  return 'Yêu cầu hỗ trợ khẩn'
}

// Only an unambiguous self-report can become a draft. No value is saved automatically.
export function spokenMeasure(text) {
  const sentence = normalize(text)
    .replace(/[.!?]+$/, '')
    .trim()
  const weight = sentence.match(
    /^(?:(?:hom nay|sang nay) )?(?:bac|toi|chu|co) (?:nang|can duoc|can nang) (\d{1,3}(?:[.,]\d{1,2})?)\s*(?:kg|ky|kilo)(?: a)?$/,
  )
  const sleep = sentence.match(
    /^(?:(?:dem qua|toi qua) )?(?:bac|toi|chu|co) ngu (?:duoc )?(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:gio|tieng)(?: a)?$/,
  )
  if (!weight && !sleep) return null
  const value = Number((weight || sleep)[1].replace(',', '.'))
  if (weight && value > 0 && value <= 500) return { key: 'weightKg', value, unit: 'kg' }
  if (sleep && value >= 0 && value <= 24) return { key: 'sleepHours', value, unit: 'giờ' }
  return null
}

export function step(
  call,
  person,
  text,
  assessment = null,
  readingStatus = null,
  medicineCallback = false,
) {
  const callbackPrompt = medicineCallback
    ? 'Bác đã nhận được thuốc trước ngày tái khám chưa ạ?'
    : callback
  const line = normalize(text)
  const { risk, symptoms, bp } = inspect(text)
  const open = (issue, priority = 2, detail = '') => ({
    phase: 'case',
    issue,
    priority,
    detail,
    reply:
      priority === 0
        ? 'Nếu cần cấp cứu tại Việt Nam, bác hãy gọi ngay 115 hoặc nhờ người bên cạnh gọi. CareLoop chỉ mô phỏng báo khẩn, chưa gọi thay bác.'
        : 'Cháu đã ghi nhận để bác sĩ kiểm tra và liên hệ lại với bác ạ.',
  })
  if (risk === 'urgent') {
    return open(
      classifyUrgentIssue(symptoms, bp),
      0,
      call.phase === 'verify' ? 'Chưa xác minh người nghe' : '',
    )
  }
  if (call.phase === 'verify') {
    // A family member may know the year. Do not release the clinical prompt.
    if (
      /\b(nghe (may )?(ho|thay)|nham so|khong phai (toi|nguoi dang ky)|toi la (nguoi nha|hang xom|con|chau|vo|chong)|bac ay|me toi|bo toi|ba toi)\b/.test(
        line,
      )
    ) {
      return { phase: 'failed', reply: 'Cháu cảm ơn. Cháu xin phép liên hệ lại vào dịp khác ạ.' }
    }
    if (line.match(/\b\d{4}\b/)?.[0] !== String(person.year)) {
      return call.failures
        ? { phase: 'failed', reply: 'Cháu xin phép gặp đúng người đã đăng ký vào dịp khác ạ.' }
        : {
            phase: 'verify',
            failures: 1,
            reply: 'Cháu chưa xác minh được. Bác nhắc lại năm sinh giúp cháu nhé.',
          }
    }
    return call.parent
      ? { phase: 'callback', reply: callbackPrompt }
      : { phase: 'ask', reply: question }
  }
  if (assessment === 'urgent')
    return open('Cảnh báo từ mô hình', 0, 'Cần người trực kiểm tra lời kể gốc.')
  if (bp?.dia === null) {
    if (call.turns?.at(-1)?.text?.includes('cả hai số'))
      return open('Cần đối chiếu số đo chưa đầy đủ', 1)
    return {
      phase: call.phase,
      reply: 'Cháu chỉ nghe được một số. Bác đọc lại cả hai số trên máy đo giúp cháu được không ạ?',
    }
  }
  if (
    assessment === 'unclear' ||
    risk === 'unclear' ||
    (/dep.*chat|chat.*dep|bi te\b|hoi nang chan|chan nang/.test(line) && call.phase !== 'clarify')
  ) {
    if (call.phase === 'clarify') return open('Cần xác minh lời kể', 1)
    return {
      phase: 'clarify',
      reply:
        line.includes('dep') || line.includes('chan')
          ? 'Bác thấy chân mình sưng lên hay do đôi dép chật ạ?'
          : 'Điều đó đang xảy ra với chính bác ngay lúc này phải không ạ?',
    }
  }
  if (call.phase === 'clarify') {
    if (
      /^(dung|co|phai|vang|u|dang bi)\b/.test(line) &&
      /nguc|xuong uc|kho tho|cap cuu|meo mieng|ngat|115|bat tinh|mat y thuc|dau dau|lim di/.test(
        normalize(call.turns.at(-2)?.text || ''),
      )
    )
      return open('Xác nhận dấu hiệu khẩn', 0)
    if (/dep moi|do dep|chi la dep|khong sung|khong phai|het lau roi/.test(line))
      return {
        phase: call.parent ? 'callback' : 'ask',
        reply: call.parent
          ? callbackPrompt
          : 'Dạ, cháu đã ghi nhận. Bác còn cần hỗ trợ gì nữa không ạ?',
      }
    return open(/sung|phu/.test(line) ? 'Chân sưng bất thường' : 'Cần xác minh lời kể', 1)
  }
  if (call.phase === 'callback') {
    const yes = medicineCallback
      ? /^(?:vang[, ]+)?(?:(?:toi|bac) )?(?:da )?(?:nhan duoc|nhan|co|lay duoc) thuoc(?: roi)?(?: a)?[.! ]*$/.test(
          line,
        )
      : /^(?:vang[, ]+)?(?:(?:toi|bac) )?(?:da duoc (?:ho tro|giup)|da nhan duoc (?:thuoc|su ho tro)|da co thuoc|co roi|co|roi|duoc ho tro roi)(?: roi)?(?: a)?[.! ]*$/.test(
          line,
        )
    const no = /chua|khong|chang|nhung|van con/.test(line)
    if (!yes && !no)
      return {
        phase: 'callback',
        reply: medicineCallback
          ? callbackPrompt
          : 'Bác xác nhận giúp cháu là đã được hỗ trợ hay chưa ạ?',
      }
    return no
      ? { phase: 'pending', reply: 'Cháu sẽ chuyển lại cho bác sĩ tiếp tục hỗ trợ bác.' }
      : { phase: 'confirmed', reply: 'Cảm ơn bác đã xác nhận. Cháu xin phép kết thúc cuộc gọi ạ.' }
  }
  if (
    call.phase === 'count' ||
    /con .*vien|het thuoc|thieu thuoc|het sach thuoc|sap het thuoc|thuoc (?:sap |gan |da )?het/.test(
      line,
    )
  ) {
    if (call.phase !== 'count')
      return {
        phase: 'count',
        reply: 'Bác đếm lại và đọc giúp cháu tên trên vỉ cùng số viên còn lại nhé.',
      }
    const n = parsePillCount(line)
    if (
      n === null ||
      !line.includes(normalize(person.med)) ||
      n > 1000 ||
      /khong ro|khong nho/.test(line)
    )
      return open('Cần đối chiếu đơn thuốc', 1, 'Chưa xác nhận được tên thuốc hoặc số viên.')
    if (person.dispensed && n > person.dispensed) {
      return open(
        'Cần đối chiếu đơn thuốc',
        1,
        `Số viên bác đếm (${n} viên) nhiều hơn lượng cấp gần nhất (${person.dispensed} viên).`,
      )
    }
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
  if (bp && readingStatus) {
    if (readingStatus.status === 'threshold') {
      return open(
        'Huyết áp vượt ngưỡng theo dõi',
        1,
        `Số đo mới ${bp.sys}/${bp.dia} mmHg vượt ngưỡng bác sĩ duyệt${readingStatus.baseline ? ` (mốc riêng ${readingStatus.baseline.sys}/${readingStatus.baseline.dia} mmHg)` : ''}.`,
      )
    }
    if (readingStatus.status === 'drift') {
      return open(
        'Xu hướng huyết áp lệch mốc (CUSUM)',
        1,
        `Số đo ${bp.sys}/${bp.dia} mmHg tích lũy độ lệch CUSUM ${readingStatus.cusum}/${readingStatus.threshold} so với mốc riêng ${readingStatus.baseline.sys}/${readingStatus.baseline.dia} mmHg.`,
      )
    }
    return {
      phase: 'ask',
      reply: `Cháu đã ghi lại huyết áp ${bp.sys}/${bp.dia} mmHg trong mức theo dõi của bác. Bác có thấy triệu chứng gì khác không ạ?`,
    }
  }
  if (/tang \d+(?:[.,]\d+)?\s*(?:ky|kg)|tang can nhanh|ke cao goi|phai ngoi moi tho/.test(line)) {
    return open(
      'Cảnh báo ứ dịch / tăng cân nhanh',
      1,
      'Dấu hiệu tăng cân nhanh hoặc khó thở khi nằm đầu thấp — cần bác sĩ kiểm tra sớm.',
    )
  }
  if (call.phase === 'ask') {
    const observation = spokenMeasure(text)
    if (observation)
      return {
        phase: 'ask',
        observation,
        reply:
          'Cháu nghe được ' +
          String(observation.value).replace('.', ',') +
          ' ' +
          observation.unit +
          '. Cháu sẽ để nhân viên đối chiếu. Bác còn cần hỗ trợ gì khác không ạ?',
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

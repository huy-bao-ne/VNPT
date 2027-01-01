import { inspect, normalize } from '../dialogue.js'
import { analyzeReadings } from '../cusum.js'
import { urgentSigns } from '../medications.js'
import { isForOther } from './subject.js'

// Phân loại nguy cơ bốn mức từ triệu chứng, bệnh nền, lịch sử hội thoại và số đo.
// Đây là quy tắc cố định nên mỗi mức đều kèm lý do và nguồn, không phải điểm số của mô hình.
// Bộ tiêu chí là bản nháp chưa được chuyên gia y tế thẩm định, chỉ dùng với hồ sơ mẫu.
export const RISK_VERSION = 'NC-v0.1'
const DAY = 86400000
export const RISK_WINDOW_DAYS = 14
const RECENT = 7 * DAY
const AFTERCARE = 3 * DAY

export const RISK_LEVELS = [
  {
    key: 'stable',
    label: 'Ổn định',
    action: 'Giữ lịch gọi định kỳ.',
    rule: 'Có cuộc gọi trong 14 ngày và không ghi nhận dấu hiệu nào bên dưới.',
  },
  {
    key: 'watch',
    label: 'Cần theo dõi',
    action: 'Hỏi lại ở lần gọi kế tiếp và nhắc đo huyết áp.',
    rule: 'Một triệu chứng nhẹ chưa liên quan bệnh nền, huyết áp lệch dần khỏi mốc riêng, nhỡ máy từ 2 lần liên tiếp, hoặc vừa xử lý xong dấu hiệu trước đó.',
  },
  {
    key: 'act',
    label: 'Cần nhân viên y tế can thiệp',
    action: 'Bác sĩ liên hệ sớm, đối chiếu lời kể và thuốc đang dùng.',
    rule: 'Triệu chứng liên quan trực tiếp tới bệnh nền, lặp lại hoặc nặng lên giữa các cuộc gọi, từ 2 nhóm dấu hiệu cùng lúc, huyết áp vượt ngưỡng phác đồ, hoặc báo vẫn chưa được hỗ trợ.',
  },
  {
    key: 'urgent',
    label: 'Khẩn cấp',
    action: 'Mở ca ngay, gọi lại và cân nhắc điều phối 115.',
    rule: 'Dấu hiệu khẩn trong lời kể, ca khẩn chưa đóng, hoặc huyết áp ở ngưỡng nguy kịch.',
  },
]

const HEART = /suy tim/
const HYPERTENSION = /tang huyet ap/
const DIABETES = /dai thao duong/
const LUNG = /phoi|hen suyen|phe quan|copd/

// Mỗi dòng: nhóm, tên hiển thị, cách kể, mức khi đứng riêng và bệnh nền làm tăng mức.
export const RISK_SYMPTOMS = [
  {
    id: 'fluid',
    label: 'Tăng cân nhanh hoặc khó nằm đầu thấp',
    match:
      /tang can nhanh|\btang \d+(?:[.,]\d+)? ?(?:ky|kg|can)\b|ke cao goi|phai ngoi moi tho|u dich/,
    level: 2,
  },
  {
    id: 'worse',
    label: 'Người bệnh báo nặng hơn trước',
    match: /\b(?:nang|met|te|dau|sung|kho chiu) hon\b/,
    level: 2,
  },
  {
    id: 'swelling',
    label: 'Sưng hoặc phù chân',
    match:
      /\bsung\b(?! suong)|\bdep\b.*\bchat\b|\bchat dep\b|\bphu (?:chan|co chan|ban chan|ne|mat)\b|\bbi phu\b|\bchan (?:bi |hoi |co )*phu\b/,
    level: 1,
    related: /suy tim|suy than/,
    relatedLabel: 'suy tim, bệnh thận',
  },
  {
    id: 'dizzy',
    label: 'Chóng mặt',
    match: /chong mat|hoa mat|choang|xay xam/,
    level: 1,
    related: HYPERTENSION,
    relatedLabel: 'tăng huyết áp',
  },
  {
    id: 'headache',
    label: 'Đau đầu',
    match: /\b(?:dau|nhuc) dau\b/,
    level: 1,
    related: HYPERTENSION,
    relatedLabel: 'tăng huyết áp',
  },
  {
    id: 'breath',
    label: 'Hụt hơi, ho hoặc khò khè tăng',
    match:
      /hut hoi|kho khe|\bho (?:nhieu|khac|ra dom|co dom)\b|dom (?:duc|doi mau)|xit (?:thuoc )?cat con/,
    level: 1,
    related: new RegExp(LUNG.source + '|' + HEART.source),
    relatedLabel: 'COPD, hen, suy tim',
  },
  {
    id: 'sugar',
    label: 'Vã mồ hôi, bủn rủn hoặc run tay',
    match: /va mo hoi|bun run|run tay/,
    level: 1,
    related: DIABETES,
    relatedLabel: 'đái tháo đường',
  },
  {
    id: 'foot',
    label: 'Tê, trầy hoặc loét bàn chân',
    match:
      /\bte (?:bi )?(?:ban |ngon |dau ngon )?chan\b|\bchan (?:bi |hoi )*(?:te|loet|tray)\b|loet (?:ban )?chan/,
    level: 1,
    related: DIABETES,
    relatedLabel: 'đái tháo đường',
  },
  {
    id: 'fatigue',
    label: 'Mệt, ăn hoặc ngủ kém',
    match:
      /\bmet\b|\ban (?:uong )?(?:hoi |rat )?kem\b|chan an|kho ngu|mat ngu|tinh giac|\bkhong (?:duoc )?(?:khoe|on)\b/,
    level: 1,
  },
  {
    id: 'adherence',
    group: 'medication',
    label: 'Quên hoặc tự ngưng thuốc',
    match: /quen (?:uong )?thuoc|quen uong|bo thuoc|(?:ngung|nghi) (?:uong )?thuoc/,
    level: 1,
    related: /suy tim|mach vanh/,
    relatedLabel: 'suy tim, bệnh mạch vành',
  },
  {
    id: 'supply',
    group: 'medication',
    label: 'Sắp hết hoặc đã hết thuốc',
    match: /het (?:sach )?thuoc|thuoc (?:sap |gan |da )*het|con (?:\d+|mot|hai|ba) vien/,
    level: 1,
  },
]

const NEGATED =
  /\b(?:khong|chua|chang|ko|het|bot|giam)(?: con| bi| thay| he| co| cam thay| dau hieu| gi)* *$/
// Người bệnh kể về người khác thì không tính vào hồ sơ của họ. So trên chữ có dấu để “còn tôi”
// và “ban tối” không bị hiểu thành “con tôi”, “bạn tôi”. Gõ không dấu thì vẫn tính, chọn phía an toàn.
const OTHERS =
  /(?<!\p{L})(?:ông nhà|bà nhà|ông ấy|bà ấy|hàng xóm|(?:bạn|vợ|chồng|mẹ|má|bố|ba|con|anh|chị|em) tôi)(?!\p{L})/u
const SELF = /(?<!\p{L})(?:tôi|tui|bác|mình)(?!\p{L})/u
function aboutOthers(part) {
  const m = OTHERS.exec(part)
  return Boolean(m) && !SELF.test(part.slice(m.index + m[0].length))
}

export function symptomsIn(text) {
  const found = new Set()
  if (isForOther(text)) return []
  // “Đỡ mệt” và “do mệt” giống nhau khi bỏ dấu nên đổi trước.
  const raw = text.normalize('NFC').toLowerCase().replaceAll('đỡ', 'bớt')
  for (const clause of raw.split(/[,.!?;]|(?<!\p{L})(?:nhưng|tuy nhiên)(?!\p{L})/u)) {
    if (aboutOthers(clause)) continue
    for (const part of normalize(clause).split(/\b(?:nhung|tuy nhien)\b/))
      for (const s of RISK_SYMPTOMS) {
        const m = s.match.exec(part)
        if (m && !NEGATED.test(part.slice(0, m.index))) found.add(s.id)
      }
  }
  return [...found]
}

// Tên vấn đề trong tiêu đề ca, để biết hai ca có nói về cùng một chuyện hay không.
export function problemsOf(issue = '') {
  // Ca báo thay người khác không được gộp vào ca của chính người bệnh.
  if (isForOther(issue)) return ['other:' + normalize(issue)]
  const text = normalize(issue || '')
  const keys = symptomsIn(issue || '')
  if (/huyet ap/.test(text)) keys.push('vitals')
  if (/khong lien lac duoc|khong nghe may/.test(text)) keys.push('contact')
  return [...keys, ...dangersOf(issue || '')]
}
// Gộp các cách gọi của cùng một dấu hiệu khẩn, ví dụ “đau ngực” và “đau tức ngực”.
const DANGERS = [
  ['chest', /nguc|con dau tim|nhoi mau/],
  ['breath', /\btho\b/],
  ['faint', /ngat|lim|bat tinh|hon me|co giat|xiu/],
  ['stroke', /meo|yeu liet|\bliet\b|noi kho|noi ngong|dot quy/],
  ['blood', /chay mau|ra mau|ho ra|non ra/],
  ['vitals', /huyet ap/],
]
const dangersOf = (text) =>
  urgentSigns(text).map((sign) => {
    const known = DANGERS.find(([, match]) => match.test(sign))
    return known?.[0] === 'vitals' ? 'vitals' : 'danger:' + (known?.[0] || sign)
  })

const spoken = (call) =>
  call.turns
    .filter(
      (t) =>
        t.by === 'user' &&
        typeof t.text === 'string' &&
        t.text.trim() &&
        !t.text.includes('[Đã ẩn') &&
        !/^\d{4}$/.test(t.text.trim()),
    )
    .map((t) => t.text.trim())

const caseCode = (id) => 'CA-' + String(id).padStart(4, '0')
const lower = (s) => s[0].toLowerCase() + s.slice(1)

// Đánh giá tại thời điểm `now` nên có thể tính lại mức của những ngày trước để thấy chiều hướng.
export function classifyRisk({
  person,
  calls = [],
  cases = [],
  readings = [],
  limits = {},
  now = Date.now(),
}) {
  const condition = normalize(person.condition || '')
  const factors = []
  const add = (group, level, text, ref = {}) => factors.push({ group, level, text, ...ref })
  const past = calls
    .filter((c) => c.created <= now && c.created > now - RISK_WINDOW_DAYS * DAY)
    .sort((a, b) => b.id - a.id)
  const known = cases
    .filter((c) => c.created <= now)
    .map((c) => ({ ...c, isOpen: !(c.status === 'closed' && c.closed <= now) }))
  const byCall = new Map(known.filter((c) => c.callId).map((c) => [c.callId, c]))
  // Cuộc gọi cũ của một ca được báo lại nhiều lần.
  for (const call of past)
    if (call.caseId && !byCall.has(call.id))
      byCall.set(
        call.id,
        known.find((c) => c.id === call.caseId),
      )
  const talks = past.filter((c) => !['missed', 'failed', 'verify'].includes(c.phase))

  // 1. Dấu hiệu khẩn: ca khẩn chưa đóng, lời kể khẩn chưa có ai xử lý.
  for (const c of known.filter((x) => x.priority === 0)) {
    if (isForOther(c.issue)) {
      if (c.isOpen)
        add('history', 1, `${c.issue}. Không phải triệu chứng của người bệnh.`, {
          caseId: c.id,
          quote: c.quote,
          at: c.created,
        })
      continue
    }
    if (c.isOpen)
      add('symptom', 3, `Ca khẩn đang mở: ${c.issue}`, {
        key: 'danger',
        caseId: c.id,
        quote: c.quote,
        at: c.created,
      })
    else if (c.closed > now - RECENT)
      add('history', 1, `Vừa xử lý dấu hiệu khẩn: ${c.issue}`, { caseId: c.id, at: c.closed })
  }

  // 2. Triệu chứng theo từng cuộc gọi, kèm ca đã đóng hay chưa.
  const hits = new Map()
  const mark = (id, hit) => {
    if (!hits.has(id)) hits.set(id, [])
    hits.get(id).push(hit)
  }
  let lastCalm = 0
  for (const call of talks) {
    const item = byCall.get(call.id)
    const recent = call.created > now - RECENT
    const seen = new Map()
    for (const quote of spoken(call)) {
      const ref = { quote, callId: call.id, caseId: item?.id, at: call.created }
      const signs = urgentSigns(quote)
      // Ca khẩn đã tính ở trên. Ca thường mà lời kể có dấu hiệu khẩn thì vẫn là khẩn.
      const missedUrgent = signs.length && (!item || (item.isOpen && item.priority !== 0))
      if (missedUrgent && (recent || item))
        add('symptom', 3, 'Lời kể có dấu hiệu khẩn nhưng chưa có ca khẩn', {
          ...ref,
          key: dangersOf(quote)[0],
          issue: 'Dấu hiệu khẩn trong lời kể: ' + signs.join(', '),
        })
      // Chuyện đã qua hoặc giả định thì chỉ cần hỏi lại, trừ khi còn ca đang chờ làm rõ.
      else if (
        !signs.length &&
        recent &&
        (!item || item.isOpen) &&
        inspect(quote).risk === 'unclear' &&
        !aboutOthers(quote.toLowerCase())
      )
        add('symptom', item ? 2 : 1, 'Có nhắc dấu hiệu khẩn nhưng chưa rõ thời điểm', {
          ...ref,
          key: 'unclear',
        })
      for (const id of symptomsIn(quote)) if (!seen.has(id)) seen.set(id, ref)
    }
    if (item)
      for (const id of symptomsIn(item.issue || ''))
        if (!seen.has(id))
          seen.set(id, { quote: item.quote, callId: call.id, caseId: item.id, at: call.created })
    if (!seen.size && !item && ['done', 'confirmed'].includes(call.phase))
      lastCalm = Math.max(lastCalm, call.created)
    if (recent)
      for (const [id, ref] of seen) mark(id, { ...ref, handled: item ? !item.isOpen : false })
  }
  // Ca mở lâu hơn 7 ngày hoặc không đến từ cuộc gọi vẫn được tính khi chưa đóng.
  for (const c of known.filter((x) => x.isOpen && x.priority !== 0))
    for (const id of symptomsIn(c.issue || ''))
      if (!hits.get(id)?.some((h) => h.caseId === c.id))
        mark(id, { quote: c.quote, caseId: c.id, at: c.created, handled: false })

  const present = []
  let aftercare = null
  for (const s of RISK_SYMPTOMS) {
    const list = hits.get(s.id) || []
    // Lời kể không có ca được bỏ qua khi cuộc gọi sau đó người bệnh báo ổn.
    const open = list.filter((h) => !h.handled && (h.caseId || h.at >= lastCalm))
    const times = new Set(list.map((h) => h.callId || 'ca' + h.caseId)).size
    if (!open.length) {
      const last = list.reduce((a, h) => (h.at > (a?.at || 0) ? h : a), null)
      if (last?.handled && last.at > now - AFTERCARE && !(aftercare?.at > last.at))
        aftercare = { ...last, label: s.label }
      continue
    }
    present.push(s)
    const newest = open.reduce((a, h) => (h.at > a.at ? h : a))
    const { quote, callId, caseId, at } = newest
    const matters = s.related?.test(condition)
    const ref = { key: s.id, quote, callId, caseId, at }
    if (matters)
      add('condition', Math.max(2, s.level), `${s.label} trên nền ${lower(person.condition)}`, ref)
    else add(s.group || 'symptom', s.level, s.label, ref)
    if (times >= 2)
      add('history', 2, `${s.label} lặp lại trong ${times} cuộc gọi trong 7 ngày`, {
        key: s.id,
        callId,
        caseId,
        at,
      })
  }
  if (aftercare)
    add('history', 1, `Vừa xử lý: ${lower(aftercare.label)}. Cần hỏi lại`, {
      caseId: aftercare.caseId,
      at: aftercare.at,
    })
  const unresolved = talks.find((c) => c.phase === 'pending')
  if (unresolved && !talks.some((c) => c.id > unresolved.id && c.phase === 'confirmed'))
    if (known.find((c) => c.id === unresolved.parent)?.isOpen)
      add('history', 2, 'Gọi lại nhưng người bệnh báo vẫn chưa được hỗ trợ', {
        key: 'pending',
        callId: unresolved.id,
        caseId: unresolved.parent,
        at: unresolved.created,
      })

  // 3. Liên lạc: không nghe máy là thiếu thông tin, không phải dấu hiệu ổn.
  let missed = 0
  for (const c of past) {
    if (c.phase === 'missed') missed++
    else if (!['verify', 'ended'].includes(c.phase)) break
  }
  if (missed >= 2) {
    const fragile = person.followTier === 'close' && missed >= 4
    add('contact', fragile ? 2 : 1, `Không nghe máy ${missed} lần liên tiếp`, {
      key: 'contact',
      at: past[0].created,
    })
  }

  // 4. Số đo trong 7 ngày, dùng đúng ngưỡng phác đồ bác sĩ đã duyệt.
  const series = readings.filter((r) => r.at <= now)
  const vitals = analyzeReadings(series, limits)
  const latest = vitals.latest
  const fresh = latest && latest.at > now - RECENT
  if (fresh && vitals.status !== 'normal') {
    const value = `${latest.sys}/${latest.dia} mmHg`
    const [level, text] = {
      urgent: [3, `Huyết áp ở ngưỡng nguy kịch: ${value}`],
      threshold: [2, `Huyết áp vượt ngưỡng phác đồ: ${value}`],
      drift: [
        1,
        `Huyết áp lệch dần khỏi mốc riêng ${vitals.baseline?.sys}/${vitals.baseline?.dia}, nay ${value}`,
      ],
    }[vitals.status]
    add('vitals', level, text, { key: 'vitals', at: latest.at })
  }

  // 5. Nhiều nhóm dấu hiệu cùng lúc cần người xem, dù từng nhóm còn nhẹ.
  const groups = new Set(
    factors
      .filter((f) => ['symptom', 'medication', 'vitals', 'contact'].includes(f.group))
      .map((f) => f.group),
  )
  const mild = factors.every((f) => f.level < 2)
  if (mild && (groups.size >= 2 || present.length >= 2))
    add('history', 2, 'Nhiều dấu hiệu xuất hiện cùng lúc', {
      key: 'many',
      caseId: factors.find((f) => known.some((c) => c.id === f.caseId && c.isOpen))?.caseId,
      at: Math.max(...factors.map((f) => f.at || 0)),
    })
  const waiting = known.filter((c) => c.isOpen).sort((a, b) => a.priority - b.priority)[0]
  // Ca mức thường là việc lịch hẹn, hành chính nên không làm tăng nguy cơ.
  if (!factors.length && waiting?.priority === 1)
    add('history', 1, `Ca đang chờ xử lý: ${waiting.issue}`, {
      caseId: waiting.id,
      at: waiting.created,
    })

  factors.sort((a, b) => b.level - a.level || (b.at || 0) - (a.at || 0))
  const assessed = talks.some((c) => ['done', 'confirmed', 'case', 'pending'].includes(c.phase))
  const rank = factors.length ? factors[0].level : assessed ? 0 : null
  if (rank === 0)
    add(
      'history',
      0,
      'Các cuộc gọi trong 14 ngày không ghi nhận dấu hiệu bất thường' +
        (fresh ? `, huyết áp ${latest.sys}/${latest.dia} mmHg` : ''),
      { at: talks[0].created },
    )
  if (rank === null) add('contact', 0, 'Chưa có cuộc gọi nào trong 14 ngày để đánh giá')
  const level = rank === null ? null : RISK_LEVELS[rank]
  return {
    level: level?.key || 'unknown',
    rank,
    label: level?.label || 'Chưa đủ dữ liệu',
    action: level?.action || 'Gọi hỏi thăm để có thông tin đánh giá.',
    factors,
    openCase: waiting?.id || null,
    version: RISK_VERSION,
  }
}

// Mức của từng ngày trong 7 ngày gần nhất, ngày cuối là hiện tại.
export function riskTrend(input) {
  const now = input.now ?? Date.now()
  const days = Array.from({ length: 7 }, (_, i) => {
    const at = now - (6 - i) * DAY
    const { level, rank, label } = classifyRisk({ ...input, now: at })
    return { at, level, rank, label }
  })
  return { days, direction: directionOf(days.at(-1).rank, days.at(-2).rank) }
}
export function directionOf(rank, before) {
  if (rank === null || before === null || rank === before) return 'same'
  return rank > before ? 'up' : 'down'
}

export function riskCriteria() {
  return {
    version: RISK_VERSION,
    levels: RISK_LEVELS,
    symptoms: RISK_SYMPTOMS.map(({ id, label, level, relatedLabel, group }) => ({
      id,
      label,
      group: group || 'symptom',
      level: RISK_LEVELS[level].label,
      relatedLabel: relatedLabel || null,
    })),
  }
}

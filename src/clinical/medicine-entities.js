// Tách một câu thành từng thuốc riêng: tên, hàm lượng, số viên, số lần, có uống hay không, của ai.
// Chỉ đọc. Phần nào không chắc thì để trống, không đoán.
import { NUMBER, otherTaker, spokenNumber } from './medicine-context.js'

const B = '(?<!\\p{L})'
const E = '(?!\\p{L})'
const NUM = `(?:\\d+(?:[.,]\\d+)?|${NUMBER}(?: ${NUMBER})*(?: phẩy ${NUMBER})?)`
const blank = (s) => ' '.repeat(s.length)

// ── Hàm lượng nói số trần: “amlodipin mười”, “metformin loại tám trăm năm mươi” ──
// Số đi với viên, lần, giờ, tuổi… không phải hàm lượng.
const STOP =
  '(?=\\s*(?:$|[,.;!?]|(?:với|và|rồi|còn|nghen|nha|nhé|ạ|đó|đấy|con|cháu|nè|nờ|o|á)(?!\\p{L})))'
const BARE = new RegExp(`${B}(loại|hàm lượng|phân lượng)?\\s*(${NUM})${STOP}`, 'gu')
export const bareNumbers = (line) =>
  [...line.matchAll(BARE)]
    .map((m) => ({
      at: m.index,
      to: m.index + m[0].length,
      kind: Boolean(m[1]),
      mg: spokenNumber(m[2]),
    }))
    .filter((x) => x.mg > 0)
// Số từ mười trở lên không phải âm của tên thuốc nên bỏ ra trước khi dò tên. Giữ nguyên vị trí chữ.
export const withoutNumbers = (line) =>
  bareNumbers(line)
    .filter((x) => x.kind || x.mg >= 10)
    .reduce((s, x) => s.slice(0, x.at) + blank(s.slice(x.at, x.to)) + s.slice(x.to), line)

// Gán mỗi hàm lượng cho đúng một thuốc. Ưu tiên tên đứng sát, dù đứng trước hay sau.
const APART = new RegExp(`[,.;]|${B}(?:với|và|rồi|còn|lẫn|cộng|hộp|vỏ|vỉ|uống)${E}`, 'u')
export function assignDoses(line, doses, mentions) {
  const out = new Map()
  for (const d of doses) {
    const prev = mentions.filter((m) => m.end <= d.at).at(-1)
    const next = mentions.find((m) => m.at >= d.to)
    const gap = (from, to) => {
      const text = line.slice(from, to)
      return APART.test(text) || text.trim().length > 14 ? Infinity : text.trim().length
    }
    const back = prev && !out.has(prev) ? gap(prev.end, d.at) : Infinity
    const ahead = next ? gap(d.to, next.at) : Infinity
    // Không tên nào đứng sát thì theo thuốc vừa nhắc, để hàm lượng lạ không bị bỏ qua.
    const owner = ahead < back ? next : back < Infinity || !next ? prev : null
    if (owner && !out.has(owner)) out.set(owner, d.mg)
  }
  for (const x of bareNumbers(line)) {
    const m = mentions.filter((y) => y.end <= x.at).at(-1)
    if (m && !out.has(m) && !line.slice(m.end, x.at).trim()) out.set(m, x.mg)
  }
  return out
}

// ── Số viên và số lần ──
const COUNT = new RegExp(`${B}(nửa|${NUM}) (?:viên|gói|ống)${E}`, 'u')
const TIMES = new RegExp(
  `${B}(?:mỗi )?ngày (${NUM}) (?:lần|cữ)${E}|${B}(${NUM}) lần (?:một|mỗi) ngày${E}`,
  'u',
)
const number = (s) => (s === 'nửa' ? 0.5 : spokenNumber(s))
export function amountOf(line, m, next) {
  const lead = line.slice(0, m.at).match(new RegExp(`${COUNT.source}(?: thuốc)? *$`, 'u'))
  const tail = line
    .slice(m.end, next?.at ?? undefined)
    .split(new RegExp(`${B}(?:với|và|còn|thêm)${E}`, 'u'))[0]
  const count = lead || tail.match(COUNT)
  const times = tail.match(TIMES)
  return {
    ...(count ? { count: number(count[1]) } : {}),
    ...(times ? { perDay: number(times[1] || times[2]) } : {}),
  }
}

// ── Người bệnh nói rõ là không uống thuốc này ──
const NO = '(?:không|chưa|chẳng|nỏ|hổng|hông|quên|bỏ)'
const NOT_BEFORE = new RegExp(
  `${B}${NO}(?: (?:có|hề|dám|kịp))? (?:uống|dùng|xài)(?: (?:thuốc|viên|một viên|cái))? *$`,
  'u',
)
const NOT_AFTER = new RegExp(
  `^ *(?:(?:thì|là|bác|tui|tôi|mệ|dì|má) )*${NO}(?: (?:có|hề|dám|kịp))? (?:uống|dùng|xài)${E}`,
  'u',
)
export const notTaken = (line, m) =>
  NOT_BEFORE.test(line.slice(0, m.at)) || NOT_AFTER.test(line.slice(m.end))
// Đã ngừng hẳn khác với chưa uống cữ này. Không rõ thì để trống, không coi là đang uống.
const QUIT = '(?:ngừng|ngưng|nghỉ|dừng|thôi|hết)'
const QUIT_BEFORE = new RegExp(
  `${B}(?:${QUIT}(?: (?:hẳn|luôn))?(?: (?:uống|dùng|xài))?|bỏ hẳn|bỏ luôn|(?:không|hổng|hông|chẳng|nỏ) còn (?:uống|dùng|xài))(?: (?:thuốc|viên|cái|con))? *$`,
  'u',
)
const QUIT_AFTER = new RegExp(
  `^ *(?:(?:thì|là|bác|tui|tôi|mệ|dì|má|đã|bác sĩ|cho|bảo|kêu|mới) )*(?:${QUIT}(?: (?:hẳn|luôn|uống|dùng|xài|rồi))|(?:không|hổng|hông|chẳng|nỏ) (?:còn )?(?:uống|dùng|xài) nữa|bỏ hẳn|bỏ luôn)${E}`,
  'u',
)
const YET = new RegExp(`${B}(?:chưa|quên)${E}`, 'u')
export function useOf(line, m) {
  const before = line.slice(0, m.at)
  const after = line.slice(m.end)
  const lead = before.match(QUIT_BEFORE)
  // “Không ngừng A” thì vẫn đang uống.
  const keeps = lead && /(?<!\p{L})(?:không|chưa|hổng|hông|chẳng|nỏ|đừng)(?: \p{L}+)? *$/u.test(before.slice(0, lead.index)) // prettier-ignore
  if ((lead && !keeps) || QUIT_AFTER.test(after)) return 'stopped'
  if (!notTaken(line, m)) return null
  const part = NOT_BEFORE.test(before) ? before.slice(-24) : after.slice(0, 24)
  return YET.test(part) ? 'not_yet' : 'not_taken'
}

// ── Thuốc của ai ──
// “Bác uống A, vợ bác uống B”: bỏ vế nói về A rồi mới xét B, để “bác uống” không bị tính cho B.
const SELF = '(?:bác|tôi|tui|mình|mệ|má|cô|chú|dì)'
export function takerOf(line, m, mentions) {
  let rest = line
  for (const x of mentions)
    if (x !== m) {
      const lead = rest
        .slice(0, x.at)
        .match(
          new RegExp(`${B}(?:còn )?${SELF}(?: thì)? (?:uống|xài|dùng)(?: ${NUM} viên)? *$`, 'u'),
        )
      const from = lead ? lead.index : x.at
      // Cụm “vợ bác uống” là người khác, không được xóa.
      const kin =
        lead &&
        /(?:vợ|chồng|con|ông|bà|ôn|mẹ|ba|bố|anh|chị|em|nhà|xã|trai|gái|dâu|rể) *$/u.test(
          rest.slice(0, lead.index),
        )
      rest =
        rest.slice(0, kin ? x.at : from) +
        blank(rest.slice(kin ? x.at : from, x.end)) +
        rest.slice(x.end)
    }
  return otherTaker(rest, m.at)
}

// ── Thuốc chưa rõ tên nằm cạnh một thuốc đã rõ ──
const JOIN = new RegExp(`[,.;:!?…]|${B}(?:với|và|rồi|còn|lẫn|cộng|kèm|thêm|nhưng|chứ)${E}`, 'gu')
export function clausesOf(line) {
  const out = []
  let at = 0
  let by = ''
  for (const m of [...line.matchAll(JOIN), { index: line.length, 0: '' }]) {
    if (line.slice(at, m.index).trim()) {
      out.push({ at, to: m.index, text: line.slice(at, m.index), by })
      by = m[0]
    } else by = `${by} ${m[0]}`.trim()
    at = m.index + m[0].length
  }
  return out
}
const THING = new RegExp(`${B}(?:viên|vỉ|hộp|thuốc|loại|thứ|lọ|gói|ống|con nhộng)${E}`, 'u')
const LOOKS = new RegExp(
  `${B}(?:quên(?: mất)? tên|(?:không|chẳng|hổng|hông|nỏ)(?: \\p{L}+){0,3} (?:tên|đọc|rõ|biết|nhớ)|gì đó|chi đó|kia|khác|lạ|nữa|màu|trắng|đỏ|vàng|xanh|hồng|tím|nâu|đen|tròn|dẹt|dài|nhộng|nhỏ|to|bự|xíu|bổ|nam|bắc|(?:mới |vừa )?(?:cho|đưa|mua|kê|phát)(?: thêm)?|của (?:vợ|chồng|con|ông|bà|ôn|mẹ|má|ba|bố|anh|chị|em|cháu|hàng xóm))${E}`,
  'u',
)
// Thuốc gọi theo bệnh, không có tên: “với thuốc tiểu đường nữa”.
const KIND = new RegExp(
  `${B}(?:thuốc|viên) (?:huyết áp|tiểu đường|tim|dạ dày|bao tử|mỡ máu|gan|thận|khớp|đau|ho|cảm|ngủ|dị ứng|xương)`,
  'u',
)
const ADDED = /(?:với|và|cộng|kèm|thêm|còn)$/u
const LEFT = new RegExp(
  `^ *(?:được |có |lại )?(?:${NUM}|mấy|vài|khoảng ${NUM}) (?:viên|vỉ|hộp|gói)(?: nữa)?(?: thôi| là hết| à| đó| nghen| cháu| con)* *$`,
  'u',
)
const NOT_YET = new RegExp(
  `${B}${NO}(?: (?:có|hề|kịp))? (?:uống|dùng|xài)${E}|${B}thì (?:chưa|không|hổng|nỏ) *$`,
  'u',
)
// “Với hai loại nữa” là hai thuốc chưa rõ tên. “Hai viên” thì không biết mấy loại, tính một.
const KINDS = new RegExp(`${B}(hai|ba|bốn|[2-4]) (?:loại|thứ)${E}`, 'u')
const manyOf = (text) => {
  const n = spokenNumber(text.match(KINDS)?.[1] || 'một')
  return n > 1 ? { many: n } : {}
}
// “Ủa không phải, B” và “không phải A đâu, B đó”: vế phủ nhận không phải một thuốc nữa.
const DENIED = /^(?:(?:à|ờ|ủa|ý|í) )?(?:không|hổng|hông|chẳng) phải(?!\p{L})/u
// strange(text, sure): hàm của medicine-check tìm đoạn chữ lạ. sure: vế nối thẳng bằng “với”, “và”.
export function unclearDrugs(line, mentions, strange) {
  const out = []
  for (const c of clausesOf(line)) {
    if (mentions.some((m) => m.at < c.to && m.end > c.at)) continue
    const text = c.text.trim()
    const linked = ADDED.test(c.by)
    // “Còn hai viên nữa” là số thuốc còn lại, không phải một thuốc khác.
    if (/còn$/u.test(c.by) && LEFT.test(text)) continue
    if (NOT_YET.test(text) || DENIED.test(text)) continue
    const described = THING.test(text) && LOOKS.test(text)
    const odd = described ? '' : strange(text, linked)
    if (described || (linked && KIND.test(text)) || odd)
      out.push({
        at: c.at,
        end: c.to,
        heard: odd || text,
        name: null,
        state: 'AMBIGUOUS',
        reason: 'second_unclear',
        ...manyOf(text),
      })
  }
  return out
}

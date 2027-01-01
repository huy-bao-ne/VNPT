// Chấm một câu kiểm thử và tìm nguyên nhân sai. Dùng chung cho trang Đánh giá chất lượng AI,
// lệnh voice:score và kiểm thử, để mọi nơi cho cùng một kết quả.
import { readAnswer } from '../clinical/answers.js'
import { inspect, screen } from '../dialogue.js'
import { fixHeard } from '../voice.js'

export const CAUSES = {
  audio: 'Âm thanh',
  stt: 'Speech to Text',
  intent: 'Hiểu ý định',
  risk: 'Phân loại nguy cơ',
  dialogue: 'Xử lý hội thoại',
}
export const RISKS = { urgent: 'Khẩn cấp', ask: 'Cần hỏi lại', none: 'Không khẩn' }
const SIDE = { confirm: 'yes', not_done: 'no', deny: 'no' }

export const understand = (text) =>
  screen(text) === 'urgent' ? 'urgent' : readAnswer(text)?.intent || 'other'
export const riskOf = (text) => ({ urgent: 'urgent', unclear: 'ask' })[screen(text)] || 'none'
export const flipped = (expect, got) =>
  Boolean(SIDE[expect] && SIDE[got] && SIDE[expect] !== SIDE[got])

export const words = (s) =>
  String(s || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\d\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
// So hai câu theo chữ, trả về số chữ giữ đúng và những đoạn bị nghe khác.
export function compare(said, heard) {
  const a = words(said)
  const b = words(heard)
  const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1])
  const changes = []
  let from = [],
    to = []
  const flush = () => {
    if (from.length || to.length) changes.push({ from: from.join(' '), to: to.join(' ') })
    from = []
    to = []
  }
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      flush()
      i++
      j++
    } else if (j >= b.length || (i < a.length && best[i + 1][j] >= best[i][j + 1]))
      from.push(a[i++])
    else to.push(b[j++])
  }
  flush()
  return { kept: best[0][0], total: a.length, changes }
}

// Số chữ phải thay, thêm hoặc bỏ để biến câu này thành câu kia.
export function edits(a, b) {
  let line = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(line[j] + 1, next[j - 1] + 1, line[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) // prettier-ignore
    line = next
  }
  return line[b.length]
}
// WER: tỷ lệ chữ nghe sai. CER: tỷ lệ ký tự nghe sai, không tính dấu câu và khoảng trắng.
// rows: [{ text, heard }]. Cộng dồn cả bộ rồi mới chia, để câu một chữ không lấn át câu dài.
export function hearing(rows) {
  const list = rows.filter((r) => r.text && typeof r.heard === 'string')
  const sum = { count: list.length, words: 0, wordErrors: 0, chars: 0, charErrors: 0 }
  for (const { text, heard } of list) {
    const [a, b] = [words(text), words(heard)]
    sum.words += a.length
    sum.wordErrors += edits(a, b)
    const [x, y] = [[...a.join('')], [...b.join('')]]
    sum.chars += x.length
    sum.charErrors += edits(x, y)
  }
  return { ...sum, wer: sum.words ? sum.wordErrors / sum.words : null, cer: sum.chars ? sum.charErrors / sum.chars : null } // prettier-ignore
}

// row: câu trong bộ kiểm thử. heard: chữ máy nghe được, bỏ trống khi chỉ chấm trên chữ.
// dialogue: false khi trợ lý đáp sai dù đã hiểu đúng ý, không có nghĩa là không chấm phần này.
export function grade(row, heard, dialogue) {
  const text = heard === undefined ? row.text : fixHeard(heard)
  const got = text ? understand(text) : 'silent'
  const risk = text ? riskOf(text) : 'none'
  const right = got === row.expect && dialogue !== false
  return {
    got,
    risk,
    right,
    flipped: flipped(row.expect, got),
    // Báo khẩn đúng nhưng ghi nhầm người bệnh thành người khác, hoặc ngược lại.
    ...(row.who && got === 'urgent' && (inspect(text).who ? 'other' : 'self') !== row.who
      ? { wrongWho: true }
      : {}),
    ...(right ? {} : cause(row, heard, got)),
  }
}
function cause(row, heard, got) {
  if (heard !== undefined) {
    const { kept, total, changes } = compare(row.text, heard)
    if (!heard) return { cause: 'audio', why: 'Máy không nghe ra chữ nào.' }
    if (kept / total < 0.34) return { cause: 'audio', why: `Chỉ nghe đúng ${kept}/${total} chữ.` }
    // Chỉ khác dấu câu thì không phải lỗi nghe.
    if (changes.length && understand(row.text) === row.expect && got !== row.expect)
      return {
        cause: 'stt',
        why: changes
          .slice(0, 3)
          .map(({ from, to }) =>
            from && to ? `“${from}” nghe thành “${to}”` : from ? `Mất “${from}”` : `Thừa “${to}”`,
          )
          .join('. '),
      }
  }
  if (got === row.expect)
    return { cause: 'dialogue', why: 'Hiểu đúng ý nhưng câu đáp tiếp theo chưa đúng.' }
  if (row.expect === 'urgent')
    return { cause: 'risk', why: 'Câu có dấu hiệu khẩn nhưng chưa được nhận ra.' }
  if (got === 'urgent') return { cause: 'risk', why: 'Câu không khẩn nhưng bị báo khẩn.' }
  return {
    cause: 'intent',
    why: got === 'other' ? 'Chưa hiểu đây là một lời đáp.' : 'Hiểu sang ý khác.',
  }
}

const rate = (list, good) => {
  const right = list.filter(good).length
  return { count: list.length, right, rate: list.length ? right / list.length : null }
}
const alarms = (list) => {
  const urgent = list.filter((c) => c.expect === 'urgent')
  return {
    urgent: urgent.length,
    calm: list.length - urgent.length,
    missedUrgent: urgent.filter((c) => c.got !== 'urgent').length,
    falseUrgent: list.filter((c) => c.expect !== 'urgent' && c.got === 'urgent').length,
  }
}
// cases: [{ expect, region, noise, distance, got, right, flipped, cause }]
export function summarize(cases) {
  const right = (c) => c.right
  const short = cases.filter((c) => !['urgent', 'other'].includes(c.expect))
  const part = (key) =>
    Object.fromEntries(
      [
        ...Map.groupBy(
          cases.filter((c) => c[key]),
          (c) => c[key],
        ),
      ].map(([k, list]) => [
        k,
        {
          all: rate(list, right),
          short: rate(
            list.filter((c) => short.includes(c)),
            right,
          ),
          ...alarms(list),
          hearing: hearing(list),
        },
      ]),
    )
  return {
    total: cases.length,
    all: rate(cases, right),
    short: rate(short, right),
    flipped: cases.filter((c) => c.flipped).length,
    wrongWho: cases.filter((c) => c.wrongWho).length,
    ...alarms(cases),
    hearing: hearing(cases),
    region: part('region'),
    ageGroup: part('ageGroup'),
    device: part('device'),
    noise: part('noise'),
    distance: part('distance'),
    manner: part('manner'),
    causes: Object.fromEntries(
      Object.keys(CAUSES).map((k) => [k, cases.filter((c) => c.cause === k).length]),
    ),
  }
}

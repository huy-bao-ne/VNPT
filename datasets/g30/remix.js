// Trộn lại 3.000 câu huấn luyện SmartBot của giai đoạn 30.
//   node datasets/g30/remix.js     tạo train-mixed.jsonl, in báo cáo, lỗi thì thoát mã 1
//   python datasets/export-smartbot-train.py --g30   xuất Excel vào smartbot-import-30
// Bộ cũ (train.jsonl) gắn câu đệm riêng cho từng ý định nên bot học câu đệm thay vì học ý. Ở đây mọi
// ý định dùng chung một kho câu đệm, chia đều. Câu gốc chỉ lấy từ anchors.json và more.js đã có sẵn.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { clean, random, similarTo } from '../../ml/text.js'
import { holdout600 } from '../../benchmark/holdout-600.js'
import { screen } from '../../src/dialogue.js'
import { evaluationContext } from '../smartbot-context.js'
import { LIMIT, lower, stammer } from '../smartbot-train.js'
import { MORE } from './more.js'

const json = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
const MAIN = 'emergency deny better same worsening unsure repeat pause health_advice symptom confirm not_done'.split(' ') // prettier-ignore
export const QUOTA = {
  ...Object.fromEntries(MAIN.map((k) => [k, 230])),
  stable: 170,
  missed_call: 10,
  identity: 20,
  human: 20,
  appointment: 20,
}
const ASIDE = [
  [/cháu là ai|gọi từ đâu/, 'identity'],
  [/gặp bác sĩ|gặp cô điều dưỡng/, 'human'],
  [/lịch khám|tái khám/, 'appointment'],
  [/không nghe máy/, 'missed_call'],
  [/thì gọi số nào/, 'health_advice'],
  // Chuyện thuốc, tiền khám, số điện thoại: chưa có ý định riêng, không ép vào nhãn nào.
  [/thuốc|viên|tiền|bảo hiểm|số điện thoại|mở cửa|gọi lại cho|chào|cháu khỏe không|bận lắm/, null],
  [/./, 'stable'],
]
// Người bên cạnh không phản hồi có ý định riêng trên SmartBot, không dồn vào emergency.
const OTHERS =
  /^(?:ông|bà|mẹ|ba|bố|ôn|chị|anh|chồng|cả nhà).*(?:bất tỉnh|xỉu|ngất|nằm bất động|không tỉnh)/iu
export function cores() {
  const out = {}
  const put = (intent, text) => intent && (out[intent] ??= new Set()).add(text)
  for (const [k, list] of [
    ...Object.entries(json('./anchors.json')),
    ...Object.entries(MORE).map(([k, v]) => [k, v.split('|')]),
  ])
    for (const text of list) {
      const intent = { urgent: 'emergency', worse: 'worsening' }[k] || k
      if (intent === 'emergency' && OTHERS.test(text)) continue
      put(intent === 'other' ? ASIDE.find(([re]) => re.test(text))[1] : intent, text)
    }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]))
}
// Chuyện bên lề không nghiêng về ý định nào. Cả kho dùng chung cho mọi ý định.
const ASIDES =
  'con gái vừa đi làm|cả nhà đang ngồi đây|bác đang bật loa ngoài|có thằng cháu ngồi cạnh|bác đang ở ngoài hiên|hôm nay trời mát|nhà ở cuối ngõ|bác vừa cơm nước xong|con dâu đang nấu cơm|bác ngồi một mình|sáng nay bác dậy sớm|bác đang ngồi ghế|cửa nhà đang mở|nhà vừa có khách về|bà nhà cũng đang nghe|bác đang ở nhà con trai|trời sắp tối rồi|cháu ghi giúp bác nhé|bác nói thật đấy|bác nói gọn vậy thôi|bác trả lời vậy nhé|bác gọi bằng máy của con|tui nói rứa đó|nói với con vậy nghen|tui đang ở quê|hôm nay là chủ nhật|bác đang cầm điện thoại đây|con trai bác vừa sang|cháu nội đang học bài|tui ngồi ngay cửa sổ'.split(
    '|',
  )
const OPENERS = {
  north:
    'Cháu ơi|Này cháu|Dạ thưa cô|Ừ thì|Để bác nói|Bác xin thưa|Ờ để bác kể|Bác già rồi|Vâng|Chuyện là',
  central:
    'Chừ tui nói nì|Con ơi|Ừm mệ nói nghe|Nói thiệt nghe con|O nghe giùm|Tui kể ri nè|Dạ thưa o|Ừ hè|Bữa ni tui nói|Thì',
  south:
    'Nè con à|Tui nói thiệt nghen|Dạ con nghe nè|Thiệt tình thì|Cô nói vầy nè|Bác kể con nghe nha|Tui lớn tuổi rồi|Nghe kỹ giùm dì|Ờ|Con ơi',
}
const REGION = ['north', 'central', 'south']
const fold = (s) => clean(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
const title = (s) => s[0].toUpperCase() + s.slice(1)

export function buildMixed() {
  const bot = json('../smartbot-console-30.json')
  const known = Object.entries(bot).flatMap(([intent, list]) => list.map((text) => ({ intent, text }))) // prettier-ignore
  const old = new Set(known.map((r) => clean(r.text)))
  const tests = [
    ...evaluationContext(),
    ...json('../holdout-300.json').map((r) => r.text),
    ...Object.values(json('../holdout-300-heard.json').heard ?? {}),
    ...holdout600().map((r) => r.answer),
  ].filter((t) => typeof t === 'string' && t)
  const exact = new Set(tests.map(clean))
  const nearTest = similarTo(tests)
  const nearBot = similarTo(known.map((r) => r.text))
  const dropped = { 'gần câu kiểm thử': 0, 'đã có trên SmartBot': 0, 'trái nhãn đang có': 0, 'luật báo khẩn': 0 } // prettier-ignore
  const rand = random(3034)
  const taken = new Set()
  const rows = []
  for (const [intent, list] of Object.entries(cores())) {
    const quota = QUOTA[intent]
    if (!quota) throw Error('Chưa có chỉ tiêu cho ' + intent)
    // Mỗi ý định đi qua cả kho câu đệm theo vòng, nên câu đệm nào cũng xuất hiện đều nhau.
    const wheel = (items) => {
      let bag = []
      return () => {
        if (!bag.length)
          bag = items.map((x) => [rand(), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x) // prettier-ignore
        return bag.pop()
      }
    }
    const aside = wheel(ASIDES)
    const opener = Object.fromEntries(REGION.map((r) => [r, wheel(OPENERS[r].split('|'))]))
    let n = 0
    const add = (region, kind, text) => {
      if (n >= quota || !text) return
      const key = clean(text)
      if (taken.has(key)) return
      if (old.has(key)) return void dropped['đã có trên SmartBot']++
      if (exact.has(key) || (key.split(' ').length > 3 && nearTest(text).score >= 0.72))
        return void dropped['gần câu kiểm thử']++
      if (nearBot.all(text, LIMIT).some((i) => known[i].intent !== intent))
        return void dropped['trái nhãn đang có']++
      if (intent !== 'emergency' && screen(text) === 'urgent')
        return void dropped['luật báo khẩn']++
      taken.add(key)
      n++
      rows.push({ id: 'M' + String(rows.length + 1).padStart(4, '0'), region, kind, intent, text })
    }
    const base = list.map((text) => [rand(), text]).sort((a, b) => a[0] - b[0]).map(([, t]) => t) // prettier-ignore
    base.forEach((t, i) => add(REGION[i % 3], 'core', title(t)))
    const forms = [
      (t, r) => ['opener', `${opener[r]()}, ${lower(t)}`],
      (t) => ['tail', `${title(t)}, ${aside()}`],
      (t) => ['lead', `${title(aside())}, ${lower(t)}`],
      (t, r) => ['long', `${opener[r]()}, ${lower(t)}, ${aside()}`],
      (t) => ['hesitant', stammer(title(t))],
      (t, r) => ['opener', `${opener[r]()}… ${lower(t)}`],
      (t) => ['ascii', fold(`${t} ${aside()}`)],
      (t) => ['lead', `${title(aside())}. ${title(t)}`],
      (t, r) => ['long', `${opener[r]()}, ${aside()}, ${lower(t)}`],
    ]
    for (let round = 0; round < 40 && n < quota; round++)
      base.forEach((t, i) => {
        const r = REGION[(i + round) % 3]
        add(r, ...forms[(i + round) % forms.length](t, r))
      })
    if (n < quota) throw Error(`${intent} mới được ${n}/${quota} câu`)
  }
  return { rows, dropped }
}
// Một vế câu lặp lại nhiều mà luôn đi với một ý định thì lộ nhãn. Trả về phần câu chứa vế như vậy.
export function leak(rows, own = new Set()) {
  const seen = new Map()
  const parts = rows.map((r) => [...new Set(r.text.split(/[,.…]+/).map(clean).filter((x) => x && !own.has(x)))]) // prettier-ignore
  rows.forEach((r, i) => {
    for (const p of parts[i]) {
      const m = seen.get(p) ?? new Map()
      seen.set(p, m.set(r.intent, (m.get(r.intent) || 0) + 1))
    }
  })
  const told = (p) => {
    const c = [...seen.get(p).values()]
    const sum = c.reduce((a, b) => a + b, 0)
    return sum >= 5 && Math.max(...c) / sum >= 0.5
  }
  return parts.filter((list) => list.some(told)).length / rows.length
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { rows, dropped } = buildMixed()
  // Vế nằm sẵn trong câu gốc thì mang nghĩa của câu, không tính là câu đệm.
  const own = new Set(
    Object.values(cores())
      .flat()
      .flatMap((t) => [t, ...t.split(/[,.…]+/)])
      .map(clean),
  )
  const before = readFileSync(new URL('./train.jsonl', import.meta.url), 'utf8').trim().split('\n').map(JSON.parse) // prettier-ignore
  const pct = (x) => (100 * x).toFixed(1) + '%'
  console.log(
    'Câu có vế đệm lộ nhãn, bộ cũ',
    pct(leak(before, own)),
    'bộ mới',
    pct(leak(rows, own)),
  )
  console.log('Bỏ:', dropped)
  const by = (k) => Object.fromEntries(Object.entries(Object.groupBy(rows, (r) => r[k])).map(([x, l]) => [x, l.length])) // prettier-ignore
  console.log(rows.length, by('intent'), by('region'), by('kind'))
  if (rows.length !== 3000) throw Error('Không đủ 3.000 câu')
  writeFileSync(new URL('./train-mixed.jsonl', import.meta.url), rows.map((r) => JSON.stringify(r)).join('\n') + '\n') // prettier-ignore
}

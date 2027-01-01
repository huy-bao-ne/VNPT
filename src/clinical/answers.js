// Hiểu câu trả lời ngắn theo cách nói tự nhiên của người lớn tuổi ba miền.
// Chỉ nhận khi cả câu là lời đáp ngắn. Câu có thêm ý khác vẫn đi qua bộ luật chung.
// Nghe lẫn “có” và “không”, hoặc nghe dễ nhầm, thì hỏi lại chứ không đoán.
import { inspect, normalize } from '../dialogue.js'
import { symptomsIn } from './risk.js'
import { rehearAnswer } from './hearing.js'
import { emphatic, meaning, namesSymptom, tidy } from './meaning.js'
import { withoutSoothing } from './polarity.js'

export const ANSWERS = {
  confirm: 'Xác nhận',
  not_done: 'Chưa thực hiện',
  deny: 'Phủ định',
  better: 'Có cải thiện',
  same: 'Chưa cải thiện',
  worse: 'Nặng hơn',
  unsure: 'Không chắc chắn',
  pause: 'Yêu cầu tạm dừng',
  repeat: 'Yêu cầu nhắc lại',
  unclear: 'Nghe chưa rõ có hay không',
}
const words = (s) => s.trim().split(/\s+/)
const set = (s) => new Set(words(s))
// Từ gọi, từ đệm đứng ở đầu hoặc cuối câu, không mang nghĩa trả lời.
const CALL = 'cháu con bác tôi tui em cô chú ông bà mệ mạ mẹ cậu dì mợ anh chị mình'
const CALLS = set(CALL)
const HEAD = set(CALL + ' dạ à ờm ừm ờ thì là thôi cũng ơ ủa chắc')
const TAIL = set(
  CALL +
    ' ơi ạ à á nha nhé nhá nghen hen hén nghe đó đấy luôn mà nè này chứ chớ chơ hỉ hè hí nờ nhen thôi í ấy bây giờ đi với vậy rứa nữa hà nào xem giùm giúp',
)
// “Hôm nay đỡ hơn”, “nó vẫn vậy”, “vẫn chưa đỡ”: phần mở đầu không đổi nghĩa lời đáp.
const OPENING =
  /^(?:(?:hôm nay|bữa nay|sáng nay|sáng ni|hồi sáng|sáng|trưa|chiều|bữa ni|nay|bây giờ|giờ|lúc này|nó|người|trong người|thấy|vẫn thấy|vẫn(?= (?:không|chưa))|cũng(?= (?:không|chưa)))\s+)+/
// Nói thêm cho đủ câu, không đổi ý: “Rồi, cháu yên tâm”, “Chưa, lát bác uống”.
const EXTRA =
  /^(?:(?:cháu|con) )?(?:yên tâm|cảm ơn|cám ơn|khỏi lo|đừng lo)(?: .*)?$|^(?:thôi chết|chết|ôi|trời|trời ơi|ơ)$|^(?:lát|chút|tí|lát nữa|chút nữa|tí nữa|để lát|để chút|để tí)(?: nữa)?(?: .{0,24})?$/
// Cách viết khác nhau của cùng một tiếng, gồm cả kết quả nhận dạng hay gặp.
const SAME = {
  hổng: 'không',
  hông: 'không',
  hong: 'không',
  hỏng: 'không',
  hồng: 'không',
  hỗng: 'không',
  hẻm: 'không',
  khum: 'không',
  khổng: 'không',
  ko: 'không',
  nỏ: 'không',
  chẳng: 'không',
  chả: 'không',
  ừa: 'ừ',
  ừm: 'ừ',
  ờ: 'ừ',
  uh: 'ừ',
  ưm: 'ừ',
  rầu: 'rồi',
  rùi: 'rồi',
  chửa: 'chưa',
  vẩy: 'vậy',
  rứa: 'vậy',
  mô: 'đâu',
  chi: 'gì',
  hoài: 'vậy',
}
const YES = set('ừ có vâng đúng phải rồi xong ok được')
const NO = set('không chưa')
const RULES = [
  [
    'pause',
    /^(khoan|từ từ|thong thả|tạm dừng|ngừng|chậm chậm|chờ|đợi|dừng lại|im)( (khoan|nói|hỏi|hãy|đã|từ từ|chút|tí|tẹo|xíu|lát|một lát|một chút|một tí|cái|bác|tôi|tui|mệ|chờ|đợi|dừng lại))*$/,
  ],
  [
    'pause',
    /^(khoan|chờ|đợi|từ từ|để)( đã| khoan| từ từ| chút| tí| xíu)* (để |cho )?(bác|tôi|tui|mệ|mẹ|cô|chú|ông|bà) .*(lấy|xem|coi|kiếm|tìm|đi|ngồi|tắt|mở|nghe|uống|thở|nghỉ|đeo|kêu|nghĩ|nhớ|đã|chút|tí|xíu)(?= |$).*$/,
  ],
  [
    'repeat',
    /^(con |cháu )?(nói|hỏi|nhắc|đọc)( lại)?( to| lớn| chậm| rõ)?( chút| tí| xíu)?( lên| lại| hơn)?( coi| xem| giùm| giúp| đi| với| thử| được không| một lần| lần| nữa| câu hỏi| câu đó| câu hồi nãy| bác nghe| nghe)*$/,
  ],
  [
    'repeat',
    /^(nghe (không|chưa)|(không|chưa) nghe) (rõ|kịp|ra|được)( gì| lắm| câu (đó|hỏi|này))*$/,
  ],
  [
    'repeat',
    /^(hả |sao )?(hả|hử|hở|sao|gì|cái gì|câu gì|gì cơ|câu gì cơ|(vừa |mới |đang )?(nói|hỏi) (gì|cái gì|sao)|gì (hả|đó))$/,
  ],
  ['repeat', /^(hả|sao|gì)?( |, )?(con|cháu) (nói|hỏi) (gì|cái gì|sao)( .*)?$/],
  [
    'unsure',
    /^(không|chưa|chả|quên)( (còn|dám))? ?(nhớ|biết|rõ|chắc)( (rõ|nữa|lắm|được|là|nổi|ra|đâu|sao|hay|gì|nhớ|rồi|mấy|cho lắm))*$/,
  ],
  ['unsure', /^chịu( thua| rồi)*$/],
  [
    'unsure',
    /^(nhớ|biết) không (ra|nổi|được|rõ)( nữa)?$|^(ai mà|làm sao|sao mà) (nhớ|biết)( .{0,10})?$/,
  ],
  [
    'unsure',
    /^(chắc )?(không|chưa|chẳng|chả) (nhớ|biết|dám chắc)( (gì|rõ|chắc|hết|nữa|đâu|trơn|cả|luôn))*$/,
  ],
  [
    'unsure',
    /^(không|chưa|chẳng) (nhớ|biết|rõ|chắc) (là |có |xem |mình )*(đã )?(uống|làm|đo|ăn|lấy)( (thuốc|rồi))* (hay )?(chưa|không)( (nữa|uống))*$/,
  ],
  ['unsure', /^đâu có (nhớ|biết|rõ|chắc)( (rõ|nữa|đâu|gì))*$/],
  ['unsure', /^(quên mất|lú lẫn|lẫn)( tiêu| rồi)*$/],
  // “Hình như rồi” chưa đủ chắc để ghi là đã làm.
  ['unclear', /^(hình như|chắc là|có lẽ|có khi|hình như là)( (có|không|rồi|chưa|uống|đã))*$/],
  [
    'worse',
    /^(càng ngày càng |ngày càng |có vẻ |hơi )?(nặng|mệt|đau|tệ|yếu|dở) (hơn|thêm)( .{0,20})?$/,
  ],
  [
    'same',
    /^(vẫn|còn|cứ|y)( (còn|cứ|y|như|nguyên))* ?(vậy|thế|chang|cũ|nhau|nguyên|hôm qua|hôm trước|bữa trước|bữa qua|trước|hồi trước|rứa)?( (hôm qua|hôm trước|bữa trước|bữa qua|vậy|như cũ|như hôm qua|như trước|hồi trước|thế|hôm kia))*$/,
  ],
  [
    'same',
    /^(như|y như|cũng như|giống|vẫn như) (cũ|vậy|thế|hôm qua|hôm trước|bữa trước|bữa qua|mọi khi|trước)$/,
  ],
  ['same', /^(cũng )?(vậy|thế|vậy thôi)$/],
  [
    'same',
    /^(không|chưa)( thấy| có)? (đỡ|bớt|khá|ăn thua|thay đổi|giảm|khác)( (hơn|gì|chút nào|tí nào|xíu nào|tí|xíu|mấy|lắm|đâu|hết|hơn gì))*$/,
  ],
  [
    'better',
    /^(có |đã |hơi |thấy |cũng |bắt đầu )*(đỡ|bớt|khá|nhẹ|giảm|êm|khỏe hơn|khoẻ hơn)( (đỡ|bớt|hơn|được|một|bữa qua|hồi trước|nhiều|rồi|lắm|một chút|chút|chút chút|tí|xíu|phần nào|hẳn|nhiều rồi|hôm qua|trước|người|dần))*$/,
  ],
  [
    'not_done',
    /^(chưa|không)( kịp| có| hề| bao giờ)? (uống|làm|đo|lấy|ăn|đi|mua|đếm)( (thuốc|được|xong|viên nào|gì|đâu|nữa|hết))*$/,
  ],
  ['not_done', /^chưa( (chưa|uống|kịp|có|đâu|nữa|xong|được|gì))*$/],
  [
    'deny',
    /^(không|làm gì|đâu)( (có|hề|bị|thấy|phải|đau|sao|gì|đâu|cả|hết|còn|nữa|có gì|bị gì|được|cần))*$/,
  ],
  ['deny', /^có (gì|sao|bị gì) đâu$/],
  [
    'confirm',
    /^(đã |mới |vừa |có )*(uống|làm|đo|lấy|ăn|đếm|nhận)( (thuốc|rồi|xong|đủ|đều|hết|hồi sáng|hồi nãy|lúc sáng|sáng nay|đầy đủ|xong rồi))+$/,
  ],
  ['confirm', /^(đã|mới|vừa|có) uống( (thuốc|đàng hoàng|đây|đủ|đều|từ sớm))*$/],
  // “Uống từ sớm rồi”, miễn không kèm số viên hay lời phủ định.
  [
    'confirm',
    /^(đã |có |mới |vừa )*uống(?!.* (?:không|chưa|quên|viên|nhầm|thêm|bù)).{0,16} (rồi|xong)$/,
  ],
  [
    'confirm',
    /^(đúng|phải|chính xác|chuẩn|có|ừ|vâng|rồi|xong)( (rồi|vậy|thế|ừ|có|đúng|phải|vâng|hết|xong|chắc))*$/,
  ],
]
const clean = (s) =>
  s
    .replace(/[“”"()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const PLAIN_OPENING = new RegExp(normalize(OPENING.source))
const plainRules = RULES.map(([k, re]) => [k, new RegExp(normalize(re.source))])
// VNPT viết tiếng “không” đứng một mình thành số 0.
const spelled = (part, marked) =>
  words(part).map((w) => (w === '0' ? (marked ? 'không' : 'khong') : SAME[w] || w))

function core(part, marked) {
  const list = marked
    ? spelled(part, marked).filter((w) => !CALLS.has(w) && w !== 'thì')
    : spelled(part, marked)
  const head = marked ? HEAD : new Set([...HEAD].map(normalize))
  const tail = marked ? TAIL : new Set([...TAIL].map(normalize))
  // Chữ không dấu “co” có thể là “có”, “do” có thể là “đỡ”, nên không bỏ.
  const keep = marked ? [] : ['co', 'con', 'di', 'vay']
  let from = 0,
    to = list.length
  while (to - from > 0 && head.has(list[from]) && !keep.includes(list[from])) from++
  const droppable = (i) =>
    tail.has(list[i]) &&
    // “van con” là “vẫn còn”, còn “khoan con” thì “con” chỉ là tiếng gọi.
    (!keep.includes(list[i]) ||
      (list[i] === 'con' && !['van', 'cung', 'khong'].includes(list[i - 1])))
  while (to - from > 1 && droppable(to - 1)) to--
  return list
    .slice(from, to)
    .join(' ')
    .replace(marked ? OPENING : PLAIN_OPENING, '')
}
// “vẫn vậy” mất chữ “vậy” khi bỏ từ đệm thì vẫn phải hiểu được, nên thử cả hai dạng.
function label(part, marked) {
  const full = spelled(part, marked).join(' ')
  const rules = marked ? RULES : plainRules
  const inner = core(part, marked)
  for (const line of [full, inner]) {
    const hit = line && rules.find(([, re]) => re.test(line))
    if (hit) return hit[0]
  }
  // “Có không”, “rồi chưa”: có cả hai chiều trong một câu ngắn.
  const list = words(inner || full)
  if (marked && list.length <= 4 && list.every((w) => YES.has(w) || NO.has(w)))
    return list.some((w) => YES.has(w)) && list.some((w) => NO.has(w)) ? 'unclear' : null
  return null
}
const make = (intent) => ({ intent, label: ANSWERS[intent] })
const SIDE = { confirm: 1, not_done: -1, deny: -1 }
// Nghe rất giống câu khác nên không dùng ngay: “Trưa” với “Chưa”, “có đâu” với “có đau”.
const RISKY = /^(?:trưa|cổ|cỏ|cô|cọ|được rồi|đã rồi|có đâu|dồi|vầng trán)$/

// Speech to Text không trả dấu câu: “Vâng bác uống rồi”, “Chưa lát bác uống”. Tách lời đáp đứng đầu
// rồi đọc lại. Hai nửa trái nghĩa nhau thì thôi, vì có thể là một câu khác hẳn.
const LED =
  /^((?:dạ |ừ |bác |tôi |tui )*(?:ừ|ừm|ờ|vâng|dạ|có|rồi|chưa|không|chịu|thôi chết|hết rồi|đỡ rồi|bớt rồi))\s+(.+)$/u
// Lời của miền Trung bị Speech to Text viết thành tiếng khác: “mô” thành “mổ”, “rứa” thành “rửa”.
const MISHEARD = [
  [/((?:không|chưa)(?: [\p{L}]+){0,3}) (?:mổ|mua|mồ|mỗ|1)(?= con$|$)/u, '$1 mô'],
  [/(?<=(?:^|\s)(?:vẫn|cũng|y|như) )(?:rửa|rữa|rủa|hứa)(?=\s|$)/u, 'rứa'],
  [/^(vẫn|cũng) ý (?=rứa|chang|như)/u, '$1 y '],
]
// Hai lời đáp trái nghĩa nhau: đã uống với chưa uống, có với không, đỡ với chưa đỡ.
const AGAINST = { confirm: ['deny', 'not_done'], better: ['same', 'worse'] }
export const contradicts = (a, b) => Boolean(AGAINST[a]?.includes(b) || AGAINST[b]?.includes(a))
export function readAnswer(text) {
  const first = heardAs(text)
  if (first || !text || text.length > 80 || inspect(text).risk !== 'other') return first
  const again = rehearAnswer(text)
  return again && heardAs(again)
}
const NO_MEDICINE =
  /(?<!\p{L})(?:không|chưa|chẳng)(?: (?:có|còn))+(?: \p{L}+)? thuốc(?! (?:gì|nào) hết)/u
function heardAs(text) {
  if (!/[\p{L}\d]/u.test(text || '')) return null
  const strong = inspect(text).risk === 'other' && emphatic(text)
  // “Mới uống xong thì chóng mặt”: triệu chứng quan trọng hơn lời đáp, để bộ luật chung đọc nguyên văn.
  if (['confirm', 'not_done'].includes(strong) && symptomsIn(text).some((id) => id !== 'worse'))
    return null
  if (strong) return make(strong)
  const line = tidy(text)
  // “Không có thuốc uống” là thiếu thuốc, không phải “không” hay “có uống”.
  if (NO_MEDICINE.test(line)) return null
  const core = withoutSoothing(line)
  if (core !== line && inspect(text).risk === 'other' && text.length <= 80) {
    const kept = heardAs(core)
    if (kept) return kept
  }
  const known = byRule(text)
  if (known) return known
  if (inspect(text).risk !== 'other' || text.length > 80) return null
  const spoken = text.normalize('NFC').toLowerCase()
  const guess = normalize(spoken) === spoken ? null : meaning(spoken)
  if (!guess) return null
  // “Mệt chút thôi, không sao” là một lời kể, không phải câu phủ định.
  const told = symptomsIn(text).some((id) => id !== 'worse')
  if (told && (SIDE[guess] || ['pause', 'repeat', 'unsure'].includes(guess))) return null
  // “Không còn mệt” khi đang hỏi chóng mặt: để bộ luật chung đọc nguyên văn, không gán nhầm.
  return { ...make(guess), ...(namesSymptom(text) ? { named: true } : {}) }
}
function byRule(text) {
  let line = String(text || '')
    .normalize('NFC')
    .toLowerCase()
    .trim()
  // “Nỏ có” (không có) nghe ra “Nó có”, trái hẳn nghĩa, nên luôn hỏi lại.
  if (/^nó có( chi| gì| con)*[.! ]*$/.test(line)) return make('unclear')
  const direct = read(text)
  if (direct) return direct
  for (const [from, to] of MISHEARD) line = line.replace(from, to)
  const again = read(line)
  if (again || /[,.!?;]/.test(line)) return again
  const [, head, rest] = line.match(LED) || []
  const both = head && read(head + ', ' + rest)
  return both && both.intent !== 'unclear' ? both : null
}
function read(text) {
  const line = clean(
    String(text || '')
      .normalize('NFC')
      .toLowerCase(),
  )
  if (!line || line.length > 60 || inspect(text).risk !== 'other') return null
  const marked = normalize(line) !== line
  const parts = line
    .split(/[,.…!?;]+|\s(?:à|mà|ý|nhưng|nhưng mà)\s(?=(?:có|không|chưa|rồi|ừ|hổng|đâu)(?:\s|$))/u)
    .map((s) => s?.trim())
    .filter(Boolean)
  if (!parts.length || words(line).length > 12) return null
  const bare = (s) => words(s).filter((w) => !HEAD.has(w) && !TAIL.has(w) && w !== 'ừ')
  if (parts.some((p) => RISKY.test(bare(p).join(' ')) || RISKY.test(p))) return make('unclear')
  const found = []
  for (const part of parts) {
    const hit = label(part, marked)
    if (hit) found.push(hit)
    // Phần còn lại chỉ được là tiếng gọi hoặc lời nói thêm, như “Ừ, con ơi”.
    else if (EXTRA.test(part)) continue
    else if (found.length && /^hết(?: rồi| hẳn)*$/.test(part)) continue
    else if (!words(part).every((w) => HEAD.has(w) || TAIL.has(w))) return null
  }
  if (!found.length) return /^(?:dạ|vâng)\b/.test(line) || line === 'dạ' ? make('confirm') : null
  // “Đỡ nhiều rồi, sáng nay bác uống thuốc rồi” là hai điều, để bộ luật chung ghi đủ cả hai.
  const mood = found.some((k) => ['better', 'same', 'worse'].includes(k))
  if (mood && new Set(found).size > 1 && /uống|thuốc|uong|thuoc/.test(line)) return null
  const sides = new Set(found.map((k) => SIDE[k]).filter(Boolean))
  if (found.includes('unclear') || sides.size > 1) return make('unclear')
  // Từ nói rõ hơn được ưu tiên: “Ừ, cũng đỡ” là đã đỡ, “Không, vẫn vậy” là chưa đỡ.
  const order = [
    'pause',
    'repeat',
    'unsure',
    'worse',
    'same',
    'better',
    'not_done',
    'deny',
    'confirm',
  ]
  if (found.includes('better') && (found.includes('same') || found.includes('worse')))
    return make('unclear')
  const intent = order.find((k) => found.includes(k))
  if (
    ['pause', 'unsure', 'same', 'better'].includes(intent) &&
    symptomsIn(text).some((id) => id !== 'worse')
  )
    return null
  return make(intent)
}

// Giúp điện thoại biết có cần chờ thêm không: dấu hiệu khẩn gửi ngay, câu đáp trọn ý không phải chờ lâu.
export function turnState(text) {
  if (inspect(text).risk === 'urgent') return 'urgent'
  const answer = readAnswer(text)
  return answer && answer.intent !== 'unclear' ? 'done' : 'open'
}

// Câu trợ lý vừa hỏi thuộc loại nào, vì “không” đổi nghĩa theo câu hỏi.
export function questionKind(call) {
  const last = call.turns.at(-1)
  if (['callback', 'clarify', 'count'].includes(call.phase)) return call.phase
  if (call.phase === 'follow') return last.memory?.field || 'free'
  if (call.phase !== 'ask') return ''
  if (last.plan?.now) return last.plan.now.kind
  return last.protocol ? 'protocol' : 'open'
}
// Đổi lời đáp tự nhiên sang câu chuẩn mà bộ luật hiện có hiểu chắc chắn.
const MEANS = {
  symptom: { confirm: 'Có', deny: 'Không', better: 'Đỡ rồi', same: 'Vẫn vậy' },
  medicine: { confirm: 'Bác uống rồi', not_done: 'Bác chưa uống', deny: 'Bác chưa uống' },
  danger: { confirm: 'Có', deny: 'Không', not_done: 'Không' },
  trend: { better: 'Đỡ hơn', same: 'Vẫn vậy' },
  clarify: { confirm: 'Đúng', deny: 'Không phải' },
  protocol: { confirm: 'Có', deny: 'Không', not_done: 'Chưa' },
  open: { deny: 'Không' },
}
export function plainAnswer(call, answer, text) {
  if (!answer) return text
  const kind = questionKind(call)
  const asked = kind === 'symptom' && call.turns.at(-1).plan.now.text.toLowerCase()
  if (answer.named && !(asked && text.toLowerCase().includes(asked))) return text
  // “Hết rồi” khi đang hỏi chuyện thuốc có thể là hết thuốc, không đổi thành “chưa uống”.
  if (kind === 'medicine' && answer.intent === 'deny' && /hết|khỏi/i.test(text)) return text
  if (kind === 'callback') {
    const medicine = /thuốc/.test(call.turns.at(-1).text)
    if (answer.intent === 'confirm') return medicine ? 'Đã nhận được thuốc' : 'Có rồi'
    return SIDE[answer.intent] === -1 ? 'Chưa' : text
  }
  if (answer.intent === 'repeat' && kind !== 'count') return 'Nhắc lại'
  return MEANS[kind]?.[answer.intent] || text
}

const CHOICES = {
  medicine: 'Bác đã uống thuốc rồi hay là chưa uống ạ?',
  danger: 'Bác có bị dấu hiệu nào vừa kể không ạ?',
  trend: 'Bác thấy đỡ hơn, vẫn vậy hay nặng hơn ạ?',
  callback: 'Bác đã được hỗ trợ rồi hay là chưa ạ?',
  clarify: 'Chuyện đó đang xảy ra ngay lúc này, đúng hay không đúng ạ?',
}
const WAIT = 'Dạ, bác cứ từ từ ạ. Cháu chờ bác.'
const UNCLEAR = 'Cháu nghe chưa rõ.'
const ANY = 'Ý bác là có hay là không ạ?'
const AGAIN = 'Dạ, cháu hỏi lại ạ.'
const TELL = 'Dạ, bác kể cháu nghe với ạ.'
const LATER = 'Dạ, lúc nào đo được bác báo cháu nhé. Hôm nay bác thấy trong người thế nào ạ?'
const TIRED = 'Dạ, để cháu nhờ bác sĩ gọi lại cho bác ạ.'
export const FORGOT =
  'Dạ không sao ạ. Chưa chắc thì bác đừng tự uống thêm, cháu đã báo để bác sĩ hướng dẫn bác ạ.'
export const ANSWER_LINES = [
  WAIT,
  UNCLEAR,
  ANY,
  AGAIN,
  TELL,
  LATER,
  TIRED,
  FORGOT,
  ...Object.values(CHOICES),
]
// Phần cần nhắc lại của một lượt: từ câu hỏi đầu tiên trở đi, bỏ lời đáp phía trước.
function askedPart(text) {
  const parts = text.split(/(?<=[.?!…])\s+/u)
  const first = parts.findIndex((s) => s.endsWith('?'))
  return parts.slice(Math.max(0, first)).join(' ')
}
const MAX_AGAIN = 3

// Những lời đáp không trả lời câu hỏi: xin chờ, xin nhắc lại, hoặc nghe chưa rõ có hay không.
// Câu hỏi đang dở được giữ nguyên cùng mọi trạng thái của nó.
export function sideReply(call, answer, { unheard = false } = {}) {
  if (!answer || !['ask', 'follow', 'callback', 'clarify', 'count'].includes(call.phase))
    return null
  const last = call.turns.at(-1)
  const kind = questionKind(call)
  const asked = last.asked || last.text
  const times = last.again || 0
  const keep = (reply, extra = {}) => ({
    phase: call.phase,
    reply,
    recall: reply,
    ...Object.fromEntries(
      ['plan', 'memory', 'topic', 'protocol', 'suggestions']
        .filter((k) => last[k] !== undefined)
        .map((k) => [k, last[k]]),
    ),
    asked,
    // Câu đã khiến trợ lý phải hỏi xác minh, để “đúng” vẫn nối về dấu hiệu khẩn vừa kể.
    about: last.about ?? call.turns.at(-2)?.text ?? '',
    again: times + 1,
    ...extra,
  })
  const again = () => keep(`${AGAIN} ${askedPart(asked)}`, { recall: askedPart(asked) })
  const { intent } = answer
  if (times >= MAX_AGAIN && ['repeat', 'pause', 'unclear'].includes(intent))
    return kind === 'callback' || kind === 'clarify'
      ? null
      : { phase: 'case', priority: 1, issue: 'Cần hỗ trợ trao đổi', reply: TIRED }
  if (intent === 'pause') return keep(WAIT, { waiting: true })
  // “Rồi”, “ừ” sau khi xin chờ nghĩa là đã sẵn sàng nghe tiếp, chưa phải câu trả lời.
  if (last.waiting && intent === 'confirm') return again()
  // Chưa nghe hết câu hỏi mà đã đáp “có” hay “không” thì hỏi lại cho chắc.
  if (unheard && SIDE[intent]) return again()
  // Nhánh theo dõi triệu chứng đã có cách nhắc lại riêng, kèm giới hạn số lần.
  if (intent === 'repeat') return last.memory ? null : again()
  const symptom = kind === 'symptom'
  const choice = symptom
    ? `Bác còn ${last.plan.now.text.toLowerCase()} hay là đã hết rồi ạ?`
    : CHOICES[kind] || ANY
  const unsure =
    intent === 'unclear' ||
    (symptom && ['not_done', 'unsure'].includes(intent)) ||
    (kind === 'trend' && SIDE[intent])
  if (unsure && !last.choice && !['count', 'duration', 'symptom-name'].includes(kind))
    return keep(`${UNCLEAR} ${choice}`, { recall: choice, choice: true })
  if (kind === 'open' && intent === 'confirm' && !last.choice) return keep(TELL, { choice: true })
  if (kind === 'protocol' && /huyết áp.*bao nhiêu/.test(asked) && SIDE[intent] === -1 && !last.plan)
    return { phase: 'ask', reply: LATER }
  return null
}

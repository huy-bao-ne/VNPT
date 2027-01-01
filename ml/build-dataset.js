// Tạo dữ liệu huấn luyện: node ml/build-dataset.js
// Nguồn: bộ cải thiện, các bộ câu cũ, câu SmartBot, chữ VNPT nghe được từ bộ cải thiện và mẫu câu ba miền.
// Ba bộ kiểm tra không được góp câu nào, và câu huấn luyện quá giống chúng bị loại.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { inspect } from '../src/dialogue.js'
import { QUESTIONS } from '../src/quality/questions.js'
import { BY_QUESTION, TEMPLATES, WORDS } from './templates.js'
import { clean, pick, random, similarTo } from './text.js'

export const INTENTS =
  'confirm deny not_done better same worse unsure repeat pause urgent other'.split(' ')
// Ý định SmartBot tương ứng với nhãn nào. Ý định khác, như hỏi lịch khám, thuộc nhãn other.
export const SMARTBOT_LABELS = {
  emergency: 'urgent',
  unresponsive: 'urgent',
  worsening: 'worse',
  repeat: 'repeat',
  confirm: 'confirm',
  deny: 'deny',
  not_done: 'not_done',
  better: 'better',
  same: 'same',
  unsure: 'unsure',
  pause: 'pause',
}
export const TOO_CLOSE = 0.6
const KIND = { m: 'medicine', s: 'symptom', o: 'open', d: 'danger', t: 'trend', c: 'callback', h: 'help' } // prettier-ignore
const PER_TEMPLATE = 4
const here = (name) => new URL(name, import.meta.url)
const load = (name) => JSON.parse(readFileSync(here(name), 'utf8'))
export const tests = () => ({
  intent: load('./corpus/intent-test.json'),
  voice: load('../datasets/voice-test-300.json'),
  field: load('../datasets/field-300.json'),
})

// Nhãn cũ “other” gồm cả câu bộ luật để dành cho phần khác xử lý. Ở đây gán nhãn theo nghĩa.
function relabel(intent, text) {
  const t = clean(text)
  if (intent !== 'other') return intent
  if (/quên uống|^chưa /.test(t)) return 'not_done'
  if (/^(?:bác )?quên (?:rồi|béng rồi)$/.test(t)) return 'unsure'
  if (/^vẫn đau như/.test(t)) return 'same'
  return intent
}
// Loại câu hỏi hợp với một câu đã có nhãn.
function kindsFor(intent, text) {
  const t = clean(text)
  const dose = /uống|thuốc|viên|đo /.test(t)
  if (intent === 'confirm') return dose ? 'm' : /rồi|xong/.test(t) ? 'mc' : 'msd'
  if (intent === 'not_done') return dose ? 'm' : 'mc'
  if (intent === 'deny') return 'sd'
  if (['better', 'same', 'worse'].includes(intent)) return 'sto'
  if (intent === 'unsure') return dose ? 'm' : 'msdtc'
  return 'msodth'
}
const SYMPTOM = ['chóng mặt', 'mệt', 'nhức đầu']
function questionFor(kinds, text, rand) {
  const kind = KIND[pick(rand, [...kinds])]
  const named = kind === 'symptom' && SYMPTOM.find((s) => clean(text).includes(s))
  const list = named ? QUESTIONS.symptom.filter((q) => q.includes(named)) : QUESTIONS[kind]
  return pick(rand, list)
}
const expand = (line, words, rand) =>
  line
    .replace(/\[([^\]]+)\]/g, (_, list) => pick(rand, list.split('|')))
    .replace(/\{(\w+)\}/g, (_, key) => pick(rand, words[key].split('|')))
    .replace(/\s+/g, ' ')
    .trim()
const upper = (s) => s[0].toUpperCase() + s.slice(1)

function sources() {
  const rand = random(13)
  const rows = []
  const add = (source, group, region, intent, answer, kinds) =>
    rows.push({ source, group, region, intent, answer: upper(answer.trim()), kinds })
  const from = (source, list, intentOf) =>
    list.forEach((r, i) => {
      const intent = relabel(intentOf(r), r.text)
      add(source, `${source}-${i}`, r.region || '', intent, r.text, kindsFor(intent, r.text))
    })
  // Câu bác sĩ đã xác nhận, xuất từ tab So sánh mô hình. Đứng đầu để nhãn bác sĩ được ưu tiên.
  // Chưa có tệp thì dữ liệu giữ nguyên.
  if (existsSync(here('./corpus/confirmed.json')))
    for (const r of load('./corpus/confirmed.json')) {
      add('confirmed', r.id, r.region || '', r.intent, r.answer, kindsFor(r.intent, r.answer))
      rows.at(-1).asked = r.question
    }
  const improve = load('../datasets/improve-500.json')
  from('improve', improve, (r) => r.expect)
  from('old-300', load('../datasets/voice-300.json'), (r) => r.expect)
  from(
    'short',
    Object.entries(load('../datasets/short-answers.json')).flatMap(([expect, list]) =>
      list.map((text) => ({ expect, text })),
    ),
    (r) => r.expect,
  )
  from('sentences-450', load('../datasets/sentences-450.json'), (r) =>
    r.expectedUrgent ? 'urgent' : 'other',
  )
  const bot = load('../datasets/smartbot-console.json')
  from(
    'smartbot',
    Object.entries(bot).flatMap(([name, list]) =>
      list.map((text) => ({ text, expect: SMARTBOT_LABELS[name] || 'other' })),
    ),
    (r) => r.expect,
  )
  // Chữ VNPT nghe được từ bộ cải thiện, để mô hình quen với lỗi nhận dạng thật.
  if (existsSync(here('./corpus/stt-heard.json')))
    for (const [i, r] of load('./corpus/stt-heard.json').entries())
      add('stt', `stt-${i}`, r.region, r.intent, r.heard, kindsFor(r.intent, r.text))
  for (const [intent, text] of Object.entries(TEMPLATES))
    text
      .trim()
      .split('\n')
      .forEach((line, n) => {
        const [, kinds, body] = line.match(/^(\w+):(.*)$/)
        for (const [region, words] of Object.entries(WORDS))
          for (let k = 0; k < PER_TEMPLATE; k++)
            add('template', `${intent}-${n}`, region, intent, expand(body, words, rand), kinds)
      })
  BY_QUESTION.forEach(([answers, labels], n) => {
    for (const answer of answers.split('|'))
      for (const [kind, intent] of Object.entries(labels))
        add('by-question', `by-question-${n}-${answer}`, '', intent, answer, kind)
  })
  return { rows, rand }
}

export function buildDataset() {
  const { rows, rand } = sources()
  const held = Object.values(tests()).flatMap((list) => list.map((r) => r.answer || r.text))
  const near = similarTo(held)
  const exact = new Set(held.map(clean))
  const dropped = { same_as_test: 0, close_to_test: 0, repeated: 0, conflict: 0 }
  const seen = new Map()
  const kept = []
  for (const { kinds, asked, ...r } of rows) {
    const key = clean(r.answer)
    const question = asked || questionFor(kinds, r.answer, rand)
    if (exact.has(key)) {
      dropped.same_as_test++
      continue
    }
    if (key.length > 8 && near(r.answer).score >= TOO_CLOSE) {
      dropped.close_to_test++
      continue
    }
    const before = seen.get(key)
    if (before && r.source !== 'by-question') {
      dropped[before === r.intent ? 'repeated' : 'conflict']++
      continue
    }
    seen.set(key, r.intent)
    kept.push({ question, ...r })
  }
  // Câu gần giống nhau phải nằm cùng một phía, nếu không điểm trên tập dò sẽ cao giả.
  const root = kept.map((_, i) => i)
  const top = (i) => (root[i] === i ? i : (root[i] = top(root[i])))
  const join = (a, b) => (root[top(a)] = top(b))
  const first = new Map()
  kept.forEach((r, i) => (first.has(r.group) ? join(i, first.get(r.group)) : first.set(r.group, i)))
  const again = similarTo(kept.map((r) => r.answer))
  kept.forEach((r, i) => {
    if (clean(r.answer).length <= 8) return
    for (const twin of again.all(r.answer, TOO_CLOSE)) join(i, twin)
  })
  const families = Map.groupBy(kept, (_, i) => top(i))
  const order = [...families.values()].map((list) => ({ list, at: rand() }))
  order.sort((a, b) => a.at - b.at)
  // Mỗi nhãn góp khoảng 15% cho tập dò, tính theo cả nhóm câu chứ không tách lẻ.
  const want = new Map(
    [...Map.groupBy(kept, (r) => r.intent)].map(([k, v]) => [k, v.length * 0.15]),
  )
  const split = new Map()
  for (const { list } of order) {
    const need = Map.groupBy(list, (r) => r.intent)
    const fits = [...need].every(([k, v]) => v.length <= want.get(k) + 3)
    for (const [k, v] of need) if (fits) want.set(k, want.get(k) - v.length)
    for (const r of list) split.set(r, fits ? 'dev' : 'train')
  }
  const data = kept.map((r, i) => ({
    id: 'HL-' + String(i + 1).padStart(4, '0'),
    // Một phần tư số câu để trống câu hỏi, để mô hình không chỉ nhìn câu hỏi mà đoán.
    question: r.source !== 'by-question' && rand() < 0.25 ? '' : r.question,
    answer: r.answer,
    intent: r.intent,
    region: r.region,
    source: r.source,
    split: split.get(r),
  }))
  return { data, dropped }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { data, dropped } = buildDataset()
  writeFileSync(here('./corpus/intent-train.json'), JSON.stringify(data, null, 1) + '\n')
  const count = (key) =>
    Object.fromEntries([...Map.groupBy(data, (r) => r[key])].map(([k, v]) => [k || '-', v.length]))
  console.log(data.length, 'câu, loại', dropped)
  console.log(count('intent'), count('region'), count('source'), count('split'))
  const missed = data.filter(
    (r) => r.intent === 'urgent' && !inspect(r.answer).risk.includes('urgent'),
  )
  console.log('Câu khẩn mà bộ luật chưa nhận:', missed.length)
}

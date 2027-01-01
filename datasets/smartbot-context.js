// Ghép 1.000 câu huấn luyện SmartBot giai đoạn 16.5: 400 câu đối chứng, 300 câu đa ngữ cảnh, 200 câu lỗi
// nghe thật và 100 câu bị ngắt quãng.
//   node datasets/smartbot-context.js     tạo lại smartbot-context.json, in báo cáo, lỗi thì thoát mã 1
//   python datasets/export-smartbot-train.py --context   xuất Excel theo từng nhóm để import
// Câu trùng hoặc gần trùng bất kỳ bộ đánh giá nào đều bị loại, kể cả bộ khóa context-120.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { clean, random, similarTo } from '../ml/text.js'
import { contextOf, screen } from '../src/dialogue.js'
import { CORES, GROUPS, QUOTA } from './smartbot-context-cores.js'
import { CORES as WIDE } from './smartbot-train-cores.js'
import { HEAD, LIMIT, conflicts, evaluation, lower, negatives, plain, stammer } from './smartbot-train.js' // prettier-ignore

const load = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
const heardIn = (name) => load(name).heard
export const evaluationContext = () =>
  [
    ...evaluation(),
    ...load('./context-120.json').map((r) => r.text),
    ...['context-120', 'urgent-150', 'field-300'].flatMap((n) => {
      try {
        return Object.values(heardIn(`./${n}-heard.json`))
      } catch {
        return []
      }
    }),
  ].filter(Boolean)

// Ý phụ không làm đổi nhãn của câu.
const MORE = {
  deny: ['ăn ngủ vẫn bình thường', 'cứ yên tâm', 'trong người nhẹ nhõm'],
  better: ['thuốc vẫn uống đều', 'ăn cũng ngon miệng hơn'],
  symptom: ['kể vậy cho biết', 'còn lại vẫn bình thường', 'mà thuốc vẫn uống đều'],
  emergency: ['từ nãy tới giờ chưa bớt', 'trong nhà lại không có ai'],
  unresponsive: ['tôi run quá không biết làm sao', 'mới hồi nãy còn nói chuyện'],
  health_advice: ['chỉ giúp với', 'hỏi cho biết', 'hỏi để phòng thôi'],
  stable: ['cơm nước vẫn đầy đủ', 'chuyện nhà vui lắm', 'cứ yên tâm'],
  confirm: ['cứ ghi vậy đi', 'nãy giờ nói vậy mà'],
  worsening: ['mấy đêm liền rồi', 'nên trong người lo lắm'],
  not_done: ['lát nữa mới uống', 'bận quá nên quên'],
  same: ['thuốc vẫn uống đều', 'mấy hôm rồi'],
  unsure: ['để hỏi lại con gái', 'già rồi hay lẫn'],
  pause: ['rồi nói tiếp', 'đừng tắt máy'],
}
const DANGER = new Set(['emergency', 'unresponsive'])
// Nghe sai mà vẫn cùng ngữ cảnh với câu gốc thì nhãn còn đúng.
const sameContext = (a, b) => {
  const [x, y] = [contextOf(a), contextOf(b)].map(({ primary: p }) =>
    p ? [p.subject, p.time, p.polarity, p.hypothetical].join() : '',
  )
  return x === y
}

// Học từ nào VNPT hay nghe thành từ nào: ghép hai câu theo từ giống nhau, lấy chỗ lệch một đổi một.
// Lỗi ở chữ xưng hô (“tui” thành “túi”) gặp ở mọi câu nên bỏ, không thì cả nhóm chỉ học một lỗi.
const KEEP =
  /^(?:bác|tui|tôi|bắc|túi|tối|không|chưa|chẳng|chả|nỏ|hổng|hông|hết|khỏi|có|đang|đã|rồi|\d+)$/u
const words = (s) => s.normalize('NFC').toLowerCase().replace(/[.,!?…]/g, ' ').split(/\s+/).filter(Boolean) // prettier-ignore
export function mishearings(heard) {
  const seen = new Map()
  for (const [said, got] of Object.entries(heard)) {
    const [a, b] = [words(said), words(got)]
    if (a.length !== b.length) continue
    const wrong = a.flatMap((w, i) => (w === b[i] ? [] : [i]))
    if (!wrong.length || wrong.length > 2) continue
    for (const i of wrong) {
      // Cách xưng hô và phương ngữ được viết lại không phải là nghe sai.
      if (KEEP.test(a[i]) || KEEP.test(b[i]) || plain(a[i]) === plain(b[i])) continue
      const list = seen.get(a[i]) ?? new Map()
      list.set(b[i], (list.get(b[i]) || 0) + 1)
      seen.set(a[i], list)
    }
  }
  return new Map([...seen].map(([w, m]) => [w, [...m].sort((x, y) => y[1] - x[1]).map(([x]) => x)])) // prettier-ignore
}

export function buildContext() {
  const tests = evaluationContext()
  const near = similarTo(tests)
  const exact = new Set(tests.map(clean))
  const uploaded = [
    ...Object.values(load('./smartbot-console-23.json')).flat(),
    ...load('./smartbot-train.json').map((r) => r.text),
  ]
  const old = new Set(uploaded.map(clean))
  const heard = { ...heardIn('./smartbot-train-heard.json'), ...heardIn('./smartbot-context-heard.json') } // prettier-ignore
  const dropped = { 'gần câu đánh giá': 0, 'đã có trên SmartBot': 0, 'nghe sai đổi nghĩa': 0 }
  const slips = mishearings({ ...heard, ...heardIn('./urgent-dev-heard.json') })
  const taken = new Set()
  const out = []
  const rand = random(165)
  const rowsOf = (source, test) =>
    Object.entries(source)
      .filter(([name]) => test(name))
      .flatMap(([name, lanes]) =>
        Object.entries(lanes).flatMap(([region, list]) =>
          list.map((text) => ({ region, text, kind: 'core', from: name })),
        ),
      )
  const turn = (list) => {
    const lanes = ['north', 'central', 'south'].map((r) => list.filter((x) => x.region === r))
    const mixed = []
    for (let i = 0; lanes.some((l) => i < l.length); i++)
      for (const l of lanes) if (l[i]) mixed.push(l[i])
    return mixed
  }
  for (const [group, intents] of Object.entries(QUOTA))
    for (const [intent, quota] of Object.entries(intents)) {
      const mine = []
      const add = (row) => {
        const key = clean(row.text || '')
        if (mine.length >= quota || !key || taken.has(key)) return
        if (old.has(key)) return void dropped['đã có trên SmartBot']++
        if (exact.has(key) || near(row.text).score >= LIMIT) return void dropped['gần câu đánh giá']++ // prettier-ignore
        taken.add(key)
        mine.push({ group, intent, region: row.region, kind: row.kind, text: row.text })
      }
      if (group === 'stt') {
        const ends = (name) => name.endsWith('/' + intent)
        const source = [...rowsOf(CORES, ends), ...rowsOf(WIDE, ends)]
        const fits = (said, text) => {
          const score = similarTo([said])(text).score
          const kept = DANGER.has(intent)
            ? screen(text) !== 'other' && score >= 0.5
            : screen(text) !== 'urgent' &&
              negatives(text) === negatives(said) &&
              score >= 0.6 &&
              sameContext(said, text)
          if (!kept) dropped['nghe sai đổi nghĩa']++
          return kept
        }
        const wrong = source.flatMap((r) => {
          const text = heard[r.text]
          if (!text || plain(text) === plain(r.text) || !fits(r.text, text)) return []
          return [{ ...r, text, kind: 'stt' }]
        })
        turn(wrong).forEach(add)
        // Chưa đủ câu nghe thật thì thay bằng đúng lỗi VNPT từng mắc ở câu khác.
        for (let round = 0; round < 8 && mine.length < quota; round++)
          turn(
            source.flatMap((r) => {
              const parts = r.text.split(' ')
              const spots = parts.flatMap((w, i) => (slips.has(words(w)[0]) ? [i] : []))
              const at = spots[round % Math.max(1, spots.length)]
              if (at === undefined) return []
              const options = slips.get(words(parts[at])[0])
              const tail = /[.,!?…]+$/.exec(parts[at])?.[0] || ''
              parts[at] = options[Math.floor(round / spots.length) % options.length] + tail
              const text = parts.join(' ')
              return fits(r.text, text) ? [{ ...r, text, kind: 'sim' }] : []
            }),
          ).forEach(add)
      } else {
        const base = turn(rowsOf(CORES, (name) => name === `${group}/${intent}`))
        base.forEach(add)
        const more = MORE[intent]
        const forms = [
          (r) => ({ ...r, kind: 'hesitant', text: HEAD[r.region][Math.floor(rand() * 6)] + lower(r.text) }), // prettier-ignore
          (r, n) => ({ ...r, kind: 'many', text: `${r.text}, ${more[n % more.length]}` }),
          (r) => ({ ...r, kind: 'hesitant', text: stammer(r.text) }),
        ]
        for (let round = 0; round < 3; round++) base.forEach((r, n) => add(forms[(n + round) % 3](r, n))) // prettier-ignore
      }
      out.push(...mine)
    }
  return {
    rows: out.map((r, i) => ({ id: 'NC2-' + String(i + 1).padStart(4, '0'), ...r })),
    dropped,
  }
}
export const contextConflicts = (rows) => conflicts(rows, load('./smartbot-train.json'))

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { rows, dropped } = buildContext()
  writeFileSync(
    new URL('./smartbot-context.json', import.meta.url),
    '[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n',
  )
  const count = (key) => Object.entries(Object.groupBy(rows, (r) => r[key])).map(([k, v]) => `${k} ${v.length}`).join(', ') // prettier-ignore
  console.log(`${rows.length} câu | ${Object.keys(GROUPS).length} nhóm: ${count('group')}`)
  console.log('Ý định:', count('intent'))
  console.log('Miền:', count('region'), '| Kiểu:', count('kind'))
  console.log('Đã loại:', dropped)
  let short = 0
  for (const [group, intents] of Object.entries(QUOTA))
    for (const [intent, quota] of Object.entries(intents)) {
      const n = rows.filter((r) => r.group === group && r.intent === intent).length
      if (n < quota) console.log(`THIẾU ${group}/${intent}: ${n}/${quota}`, (short += quota - n))
    }
  // Rà soát: nhãn và luật khẩn nói ngược nhau thì phải đọc lại từng câu.
  for (const x of rows) {
    const risk = screen(x.text)
    if (DANGER.has(x.intent) ? risk === 'other' : risk === 'urgent')
      console.log(`ĐỌC LẠI ${x.id} ${x.intent}, luật nói ${risk}: “${x.text}”`)
  }
  const bad = contextConflicts(rows)
  console.log('Xung đột ý định:', bad.length)
  for (const [a, b] of bad) console.log(`  ${a.id} ${a.intent} “${a.text}” ↔ ${b.id} ${b.intent} “${b.text}”`) // prettier-ignore
  if (bad.length || short) process.exitCode = 1
}

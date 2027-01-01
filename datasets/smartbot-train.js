// Ghép 1.200 câu huấn luyện SmartBot giai đoạn 16.4 rồi kiểm tra trùng và xung đột ý định.
//   node datasets/smartbot-train.js        tạo lại smartbot-train.json và in báo cáo
//   python datasets/export-smartbot-train.py   xuất tệp Excel theo từng nhóm để import
// Nguồn câu: câu gốc viết tay, bộ câu tìm lỗi khẩn, lời VNPT Speech to Text nghe sai thật, và biến thể
// theo lối nói (ngập ngừng, câu dài, nhiều ý). Câu giống bất kỳ bộ đánh giá nào đều bị loại.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { clean, random, similarTo } from '../ml/text.js'
import { screen } from '../src/dialogue.js'
import { normalizeSpeech } from '../src/clinical/speech-normalizer.js'
import { CORES, GROUPS, QUOTA } from './smartbot-train-cores.js'

const load = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
export const LIMIT = 0.85
// Mọi câu dùng để chấm điểm. Không câu huấn luyện nào được trùng hoặc gần trùng.
export const evaluation = () =>
  [
    ...['voice-test-300.json', 'field-300.json', 'fresh-192.json', 'urgent-150.json'].flatMap((f) =>
      load('./' + f).map((r) => r.text),
    ),
    ...Object.values(load('./fresh-192-heard.json').heard),
    ...load('../ml/corpus/intent-test.json').map((r) => r.answer),
  ].filter(Boolean)
const NEGATIVE = /(?<!\p{L})(?:không|chưa|chẳng|chả|nỏ|hổng|hông)(?!\p{L})/giu
export const negatives = (s) => (normalizeSpeech(s).text.match(NEGATIVE) || []).length
export const plain = (s) => clean(s).replace(/\btui\b/g, 'tôi')
const SOMEONE =
  /^(?:ông|bà|bố|ba|mẹ|má|mạ|chồng|vợ|chú|con|bác gái|anh|o|bả|ổng|lay|kêu|gọi)(?!\p{L})/iu
const GONE = /gọi|kêu|lay|bất tỉnh|xỉu|lịm|không thở|nỏ thở|ngưng thở|không biết gì|hổng biết gì/iu
export const HEAD = {
  north: ['Ờ, ', 'Ừm, ', 'Cháu ơi, ', 'Để bác nói, ', 'Thì, ', 'À cháu này, '],
  central: ['Ờ, ', 'Ừ hè, ', 'Con ơi, ', 'Để tui nói, ', 'Thì, ', 'À con nờ, '],
  south: ['Ờ, ', 'Ừm, ', 'Con ơi, ', 'Để tui nói nghen, ', 'Thì, ', 'À con nè, '],
}
// Ý phụ đi kèm. Ý định của câu vẫn là ý đầu, quan trọng hơn cho người bệnh.
const MORE = {
  'urgent/emergency': ['mà thuốc thì vẫn uống đủ', 'từ nãy tới giờ chưa bớt', 'trong nhà lại không có ai'], // prettier-ignore
  'urgent/unresponsive': ['tôi run quá không biết làm sao', 'mới hồi nãy còn nói chuyện'],
  'worse/worsening': ['mà thuốc vẫn uống đủ', 'mấy đêm liền rồi', 'nên trong người lo lắm'],
  'mild/symptom': ['còn lại vẫn bình thường', 'mà thuốc vẫn uống đều'],
  'mild/headache': ['chắc tại thiếu ngủ', 'còn lại vẫn bình thường'],
  'yesno/deny': ['ăn ngủ vẫn bình thường', 'cứ yên tâm'],
  'yesno/confirm': ['cứ ghi vậy đi', 'nãy giờ nói vậy mà'],
  'medicine/confirm': ['cứ yên tâm', 'đúng như toa bác sĩ dặn'],
  'medicine/not_done': ['người thì vẫn khỏe', 'lát nữa mới uống'],
  'medicine/medicine': ['chưa tới ngày tái khám', 'nhờ phòng khám giúp'],
  'trend/better': ['thuốc vẫn uống đều', 'ăn cũng ngon miệng hơn'],
  'trend/same': ['thuốc vẫn uống đều', 'mấy hôm rồi'],
  'pause/pause': ['rồi nói tiếp', 'đừng tắt máy'],
  'pause/missed_call': ['có chuyện gì không', 'giờ mới thấy'],
  'pause/repeat': ['tai nghe kém lắm', 'hồi nãy chưa kịp nghe'],
  'vague/unsure': ['để hỏi lại con gái', 'già rồi hay lẫn', 'đừng ghi vội'],
  'advice/health_advice': ['chỉ giúp với', 'hỏi cho biết'],
}
export const lower = (s) => s[0].toLowerCase() + s.slice(1)
// Lặp hai tiếng đầu như người lớn tuổi nói ngập ngừng.
export const stammer = (s) => {
  const w = s.replace(/,/g, '').split(' ')
  return w.length < 4 ? '' : `${w[0]}… ${lower(w[0])} ${w.slice(1).join(' ')}`
}

export function buildTrain() {
  const tests = evaluation()
  const near = similarTo(tests)
  const exact = new Set(tests.map(clean))
  const old = new Set(Object.values(load('./smartbot-console-23.json')).flat().map(clean))
  const heardOf = (name) => (existsSync(new URL(name, import.meta.url)) ? load(name).heard : {})
  const heard = { ...heardOf('./smartbot-train-heard.json'), ...heardOf('./urgent-dev-heard.json') }
  const dropped = { 'gần câu đánh giá': 0, 'đã có trên SmartBot': 0, 'nghe sai đổi nghĩa': 0 }
  const taken = new Map()
  const out = []
  const dev = load('./urgent-dev.json').filter((r) => r.expect === 'urgent')
  const rand = random(164)
  for (const [group, intents] of Object.entries(QUOTA))
    for (const [intent, quota] of Object.entries(intents)) {
      const name = `${group}/${intent}`
      const base = Object.entries(CORES[name]).flatMap(([region, list]) =>
        list.map((text) => ({ region, text, kind: 'core' })),
      )
      if (group === 'urgent')
        for (const r of dev) {
          const other = SOMEONE.test(r.text) && GONE.test(r.text)
          if ((intent === 'unresponsive') === other)
            base.push({ region: r.region, text: r.text, kind: 'core' })
        }
      const mine = []
      const add = (row) => {
        if (mine.length >= quota || !row.text) return
        const key = clean(row.text)
        if (!key || taken.has(key)) return
        if (old.has(key)) return void dropped['đã có trên SmartBot']++
        if (exact.has(key) || near(row.text).score >= LIMIT)
          return void dropped['gần câu đánh giá']++
        taken.set(key, intent)
        mine.push({ group, intent, ...row })
      }
      // Xen đều ba miền để hết chỉ tiêu thì miền nào cũng có mặt.
      const turn = (list) => {
        const lanes = ['north', 'central', 'south'].map((r) => list.filter((x) => x.region === r))
        const mixed = []
        for (let i = 0; lanes.some((l) => i < l.length); i++)
          for (const l of lanes) if (l[i]) mixed.push(l[i])
        return mixed
      }
      const said = (r) => {
        const text = heard[r.text]
        if (!text || plain(text) === plain(r.text)) return null
        const kept =
          group === 'urgent'
            ? screen(text) !== 'other' && similarTo([r.text])(text).score >= 0.5
            : negatives(text) === negatives(r.text) && similarTo([r.text])(text).score >= 0.6
        if (!kept) return void dropped['nghe sai đổi nghĩa']++
        return { ...r, text, kind: 'stt', from: r.text }
      }
      // Chừa chỗ cho câu ngập ngừng, câu dài và câu nhiều ý ở mọi nhóm.
      turn(base)
        .slice(0, Math.ceil(quota * 0.55))
        .forEach(add)
      turn(base.map(said).filter(Boolean))
        .slice(0, Math.ceil(quota * 0.25))
        .forEach(add)
      const forms = [
        (r) => ({ ...r, kind: 'hesitant', text: HEAD[r.region][Math.floor(rand() * 6)] + lower(r.text) }), // prettier-ignore
        (r, n) => ({ ...r, kind: 'many', text: `${r.text}, ${MORE[name][n % MORE[name].length]}` }),
        (r) => ({ ...r, kind: 'hesitant', text: stammer(r.text) }),
        (r, n) => ({ ...r, kind: 'long', text: `${HEAD[r.region][(n * 5 + 2) % 6]}${lower(r.text)}, ${MORE[name][(n + 1) % MORE[name].length]}` }), // prettier-ignore
      ]
      const mixed = turn(base)
      for (let round = 0; round < 4; round++)
        mixed.forEach((r, n) => add(forms[(n + round) % 4](r, n)))
      out.push(...mine)
    }
  const rows = out.map((r, i) => ({
    id: 'HB-' + String(i + 1).padStart(4, '0'),
    group: r.group,
    intent: r.intent,
    region: r.region,
    kind: r.kind,
    text: r.text,
  }))
  return { rows, dropped }
}
// Cùng một câu chữ, hoặc gần như giống hệt, mà mang hai ý định khác nhau thì SmartBot sẽ học lẫn.
// more: câu đã có trên SmartBot ngoài bản sao lưu 23 ý định.
export function conflicts(rows, more = []) {
  const all = [
    ...rows,
    ...more,
    ...Object.entries(load('./smartbot-console-23.json')).flatMap(([intent, list]) =>
      list.map((text) => ({ id: 'console', intent, text })),
    ),
  ]
  const near = similarTo(all.map((r) => r.text))
  const pairs = []
  rows.forEach((r, i) => {
    for (const j of near.all(r.text, LIMIT))
      if (j > i && all[j].intent !== r.intent) pairs.push([r, all[j]])
  })
  return pairs
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { rows, dropped } = buildTrain()
  writeFileSync(
    new URL('./smartbot-train.json', import.meta.url),
    '[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n',
  )
  const count = (key) => Object.entries(Object.groupBy(rows, (r) => r[key])).map(([k, v]) => `${k} ${v.length}`).join(', ') // prettier-ignore
  console.log(`${rows.length} câu | ${Object.keys(GROUPS).length} nhóm: ${count('group')}`)
  console.log('Ý định:', count('intent'))
  console.log('Miền:', count('region'), '| Kiểu:', count('kind'))
  console.log('Đã loại:', dropped)
  for (const [group, intents] of Object.entries(QUOTA))
    for (const [intent, quota] of Object.entries(intents)) {
      const n = rows.filter((r) => r.group === group && r.intent === intent).length
      if (n < quota) console.log(`THIẾU ${group}/${intent}: ${n}/${quota}`)
    }
  const bad = conflicts(rows)
  console.log('Xung đột ý định:', bad.length)
  for (const [a, b] of bad) console.log(`  ${a.intent} “${a.text}” ↔ ${b.intent} “${b.text}”`)
  if (bad.length) process.exitCode = 1
}

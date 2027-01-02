// Huấn luyện bộ phân loại ý định trên máy chủ, ghi ml/model/intent.json. Không gọi dịch vụ ngoài.
//   node ml/train-intent.js           huấn luyện trên toàn bộ dữ liệu huấn luyện rồi lưu
//   node ml/train-intent.js --check   chấm bốn lượt, mỗi lượt giấu một phần tư nhóm ý
// Trong 3.000 câu giai đoạn 30, các vế phụ lặp lại theo từng ý định, nên khi
// chấm chỉ dùng vế chính của nhóm bị giấu. Chấm cả câu sẽ cho điểm cao giả tới 99%.
import { readFileSync, writeFileSync } from 'node:fs'
import { chances, featuresOf, guess, unpack, vectorOf } from '../src/clinical/intent-model.js'
import { MORE } from '../datasets/g30/more.js'
import { holdout600 } from '../benchmark/holdout-600.js'
import { INTENTS, SMARTBOT_LABELS, TOO_CLOSE } from './build-dataset.js'
import { measure } from './metrics.js'
import { clean, random, similarTo } from './text.js'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const json = (f) => JSON.parse(read(f))
const labelOf = (intent) => SMARTBOT_LABELS[intent] || 'other'
const plain = (s) => clean(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
const FOLDS = 4
// Giai đoạn 42 thử thêm 268 câu đỡ/nặng, phủ định, người khác. Điểm gần như không đổi mà mô hình sót thêm
// 2 câu khẩn trên bộ thực địa, nên mặc định không dùng. Số đo ở docs/AI-41-46.md.
const G42 = process.argv.includes('--g42')
// Câu đệm không mang ý định nào, để mô hình không bị câu mở đầu hay câu kết đánh lạc hướng.
// prettier-ignore
const FILLER = 'Dạ cháu ơi|Nói thật với cháu|Để bác nói cho nghe|Ừ thì|Chuyện là vầy|Tui nói nghe nì|Ờ con|Thưa cô|Alo nghe đây|Bác bảo này|Nè cô ơi|Rứa hí|Nói chung là|Bác năm nay bảy mươi rồi|Cháu ghi giúp bác|Thế này nhé|Nghe bác nói đây|Tui thiệt thà mà nói'.split('|')
const wrapped = (list, from = 0) =>
  list.flatMap((r, i) =>
    [0, 1].map((j) => {
      const filler = FILLER[(from + ((i * 5 + j * 4) % (FILLER.length / 2))) % FILLER.length]
      return { ...r, text: j ? `${r.text}, ${filler.toLowerCase()}` : `${filler}, ${r.text}` }
    }),
  )

// Câu giống câu trong các bộ kiểm thử thì bỏ khỏi dữ liệu huấn luyện. Chỉ so máy với máy, không in ra.
export const locked = (more = []) => [
  ...holdout600().map((r) => r.answer),
  ...['holdout-300', 'field-300', 'urgent-150', 'context-120', 'fresh-192', ...more].flatMap((n) =>
    json(`datasets/${n}.json`).map((r) => r.text),
  ),
]
export function trainingRows() {
  const near = similarTo(locked(G42 ? ['new-220', 'new-218'] : []))
  const cores = json('datasets/g30/anchors.json')
  const known = [
    ...json('ml/corpus/intent-train.json').map((r) => ({ text: r.answer, intent: r.intent })),
    ...['train', 'context'].flatMap((n) =>
      json(`datasets/smartbot-${n}.json`).map((r) => ({ text: r.text, intent: labelOf(r.intent) })),
    ),
  ]
  const anchors = [
    ...Object.entries(cores),
    ...Object.entries(MORE).map(([k, v]) => [k, v.split('|')]),
  ].flatMap(([intent, list]) =>
    list.map((text, i) => ({ text, intent: labelOf(intent), fold: i % FOLDS })),
  )
  const spoken = read('datasets/g30/train.jsonl').trim().split('\n').map((line) => {
    const { text, intent } = JSON.parse(line)
    const at = cores[intent].findIndex((core) => plain(text).includes(plain(core)))
    return { text, intent: labelOf(intent), fold: at % FOLDS }
  }) // prettier-ignore
  const g42 = !G42 ? [] : read('datasets/g42/train.jsonl').trim().split('\n').map((line, i) => {
    const { text, intent } = JSON.parse(line)
    return { text, intent: labelOf(intent), fold: Math.floor(i / 5) % FOLDS }
  }) // prettier-ignore
  const clear = ({ text }) => clean(text).split(' ').length < 4 || near(text).score < TOO_CLOSE
  return { known, anchors: anchors.filter(clear), spoken: [...spoken, ...g42].filter(clear) }
}
// Hồi quy logistic nhiều lớp, viết bằng JavaScript thuần.
export function train(rows, { epochs = 15, rate = 0.5, decay = 1e-6, least = 2 } = {}) {
  const seen = new Map()
  for (const r of rows) for (const f of featuresOf(r.text)) seen.set(f, (seen.get(f) || 0) + 1)
  const names = [...seen].filter(([, n]) => n >= least)
  const K = INTENTS.length
  const m = {
    labels: INTENTS,
    index: new Map(names.map(([f], i) => [f, i])),
    idf: names.map(([, n]) => Math.log((1 + rows.length) / (1 + n)) + 1),
    weights: new Float64Array(names.length * K),
    bias: new Float64Array(K),
  }
  const data = rows.map((r) => ({ x: vectorOf(r.text, m), y: INTENTS.indexOf(r.intent) }))
  const cost = INTENTS.map((_, k) =>
    Math.sqrt(rows.length / (K * Math.max(1, data.filter((d) => d.y === k).length))),
  )
  const rand = random(1)
  for (let epoch = 0; epoch < epochs; epoch++) {
    for (let i = data.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[data[i], data[j]] = [data[j], data[i]]
    }
    const step = rate * (1 - epoch / epochs) + 0.01
    for (const { x, y } of data) {
      const p = chances(x, m)
      for (let k = 0; k < K; k++) {
        const error = (p[k] - (k === y ? 1 : 0)) * cost[y] * step
        m.bias[k] -= error
        for (let i = 0; i < x.ids.length; i++) {
          const at = x.ids[i] * K + k
          m.weights[at] -= error * x.values[i] + step * decay * m.weights[at]
        }
      }
    }
  }
  return m
}
export function pack(m) {
  const step = m.weights.reduce((a, v) => Math.max(a, Math.abs(v)), 0) / 127
  return {
    labels: m.labels,
    features: [...m.index.keys()],
    idf: m.idf.map((v) => Math.round(v * 100) / 100),
    bias: Array.from(m.bias, (v) => Math.round(v * 1e4) / 1e4),
    step,
    weights: Buffer.from(Int8Array.from(m.weights, (v) => Math.round(v / step))).toString('base64'),
  }
}
if (import.meta.main) {
  const { known, anchors, spoken } = trainingRows()
  if (process.argv.includes('--check')) {
    // Câu chấm dùng nửa sau của danh sách câu đệm, câu huấn luyện dùng nửa đầu.
    const out = []
    for (let f = 0; f < FOLDS; f++) {
      const seen = (r) => r.fold !== f
      const kept = anchors.filter(seen)
      const m = unpack(pack(train([...known, ...kept, ...wrapped(kept), ...spoken.filter(seen)])))
      const hidden = anchors.filter((r) => !seen(r))
      for (const [kind, list] of [
        ['trần', hidden],
        ['có câu đệm', wrapped(hidden, FILLER.length / 2)],
      ])
        // prettier-ignore
        for (const r of list) {
          const { label, score } = guess(r.text, m)
          out.push({ ...r, kind, got: label, score })
        }
    }
    for (const [kind, list] of Object.entries(Object.groupBy(out, (r) => r.kind))) {
      const s = measure(list, INTENTS)
      console.log(`Nhóm ý chưa thấy, ${kind}: ${list.length} câu, đúng ${(s.accuracy * 100).toFixed(1)}%, Macro F1 ${(s.macroF1 * 100).toFixed(1)}%, sót khẩn ${s.missedUrgent.count}/${s.missedUrgent.of}, báo nhầm ${s.falseUrgent.count}/${s.falseUrgent.of}`) // prettier-ignore
    }
    for (const least of [0.4, 0.5, 0.6, 0.7]) {
      const sure = out.filter((r) => r.score >= least)
      console.log(`Từ ngưỡng ${least}: giữ ${((100 * sure.length) / out.length).toFixed(0)}%, đúng ${((100 * sure.filter((r) => r.got === r.intent).length) / sure.length).toFixed(1)}%`) // prettier-ignore
    }
  } else {
    const rows = [...known, ...anchors, ...wrapped(anchors), ...spoken]
    const file = JSON.stringify(pack(train(rows)))
    writeFileSync(new URL('./model/intent.json', import.meta.url), file + '\n')
    console.log(`${rows.length} câu, tệp ${Math.round(file.length / 1024)} KB`)
  }
}

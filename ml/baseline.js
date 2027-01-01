// Mô hình cơ sở: TF-IDF trên từ và cụm chữ cái, phân loại bằng Logistic Regression nhiều lớp.
// Viết bằng JavaScript thuần nên chạy ngay trên máy, không cần cài thêm gì.
import { kindOf } from '../src/quality/questions.js'
import { clean, random } from './text.js'

// Mỗi đặc trưng của câu trả lời, thêm bản ghép với loại câu hỏi để học được ngữ cảnh.
export function features({ question, answer }) {
  const words = clean(answer).split(' ').filter(Boolean)
  const kind = kindOf(question)
  const out = []
  words.forEach((w, i) => {
    out.push('w:' + w)
    if (i) out.push('w:' + words[i - 1] + ' ' + w)
    if (i > 1) out.push('w:' + words[i - 2] + ' ' + words[i - 1] + ' ' + w)
    if (kind) out.push(kind + ':' + w)
  })
  out.push('first:' + words[0], 'last:' + words.at(-1))
  const line = ' ' + words.join(' ') + ' '
  for (const n of [2, 3, 4])
    for (let i = 0; i + n <= line.length; i++) out.push('c:' + line.slice(i, i + n))
  if (kind) out.push('kind:' + kind)
  return out
}
function vector(row, model) {
  const count = new Map()
  for (const f of features(row)) {
    const at = model.index.get(f)
    if (at !== undefined) count.set(at, (count.get(at) || 0) + 1)
  }
  const ids = [...count.keys()]
  const values = ids.map((at) => (1 + Math.log(count.get(at))) * model.idf[at])
  const size = Math.hypot(...values) || 1
  return { ids, values: values.map((v) => v / size) }
}
function probabilities(x, model) {
  const { labels, weights, bias } = model
  const scores = labels.map((_, k) => {
    let s = bias[k]
    const w = weights[k]
    for (let i = 0; i < x.ids.length; i++) s += w[x.ids[i]] * x.values[i]
    return s
  })
  const max = Math.max(...scores)
  const e = scores.map((s) => Math.exp(s - max))
  const sum = e.reduce((a, b) => a + b, 0)
  return e.map((v) => v / sum)
}
export function train(
  rows,
  labels,
  { epochs = 30, rate = 0.5, decay = 1e-6, seed = 1, minCount = 2 } = {},
) {
  const seen = new Map()
  for (const r of rows) for (const f of new Set(features(r))) seen.set(f, (seen.get(f) || 0) + 1)
  const names = [...seen].filter(([, n]) => n >= minCount)
  const model = {
    labels,
    index: new Map(names.map(([f], i) => [f, i])),
    idf: names.map(([, n]) => Math.log((1 + rows.length) / (1 + n)) + 1),
    weights: labels.map(() => new Float64Array(names.length)),
    bias: new Float64Array(labels.length),
  }
  const data = rows.map((r) => ({ x: vector(r, model), y: labels.indexOf(r.intent) }))
  // Nhãn ít câu được tính nặng hơn, để không bị nhãn nhiều câu lấn át.
  const total = labels.map((_, k) => data.filter((d) => d.y === k).length)
  const cost = total.map((n) => Math.sqrt(rows.length / (labels.length * Math.max(1, n))))
  const rand = random(seed)
  for (let epoch = 0; epoch < epochs; epoch++) {
    for (let i = data.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[data[i], data[j]] = [data[j], data[i]]
    }
    const step = rate * (1 - epoch / epochs) + 0.01
    for (const { x, y } of data) {
      const p = probabilities(x, model)
      for (let k = 0; k < labels.length; k++) {
        const error = (p[k] - (k === y ? 1 : 0)) * cost[y] * step
        model.bias[k] -= error
        const w = model.weights[k]
        for (let i = 0; i < x.ids.length; i++)
          w[x.ids[i]] -= error * x.values[i] + step * decay * w[x.ids[i]]
      }
    }
  }
  return model
}
export const predict = (row, model) => probabilities(vector(row, model), model)

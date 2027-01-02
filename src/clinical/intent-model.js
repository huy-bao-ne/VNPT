// Bộ phân loại ý định chạy ngay trên máy chủ, dùng khi bộ luật chưa hiểu và VNPT SmartBot không có
// nhãn hoặc không trả lời. Kết quả chỉ là gợi ý: lời đáp vẫn phải qua botAnswer và được hỏi xác nhận.
// Mô hình chỉ thêm được cảnh báo, không bao giờ gỡ cảnh báo của bộ luật.
import { readFileSync } from 'node:fs'

// Chọn trên dữ liệu phát triển (ml/train-intent.js --check), không chọn theo bộ khóa.
export const SURE = 0.5
// Chỉ mô hình cho là khẩn, luật không thấy gì: phải chắc hơn mới mở ca ưu tiên và hỏi lại.
const ALARM = 0.8
// Ý thiên về thận trọng (vẫn vậy, chưa chắc, xin chờ, nhắc lại, nặng hơn): hiểu nhầm thì chỉ
// hỏi thêm hoặc báo thừa, không làm bác sĩ yên tâm nhầm. Nên chỉ cần ít chắc hơn. Chọn trên fresh-192.
// “Chưa uống” không nằm ở đây, vì nhầm với “đã uống” là lật hẳn nghĩa.
const HINT = 0.3
const CAUTIOUS = new Set(['same', 'unsure', 'pause', 'repeat', 'worse'])
// Mô hình dễ nhầm câu đã hồi phục như “thở được rồi”, nên những câu này luôn phải hỏi lại.
const RECOVERED =
  /(?<!\p{L})(?:(?:được|nổi) (?:rồi|lại)|(?:hết|khỏi|qua) (?:\p{L}+ ){0,3}rồi|đỡ|bớt|bình thường|như thường)(?!\p{L})/u
const ROUTE = { urgent: 'emergency', worse: 'worsening' }

const clean = (s) =>
  String(s || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\d\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')

// Từ, cặp từ và bộ ba từ, bản có dấu và bản không dấu.
export function featuresOf(text) {
  const line = clean(text)
  const out = new Set()
  for (const [tag, words] of [
    ['w', line.split(' ')],
    ['f', fold(line).split(' ')],
  ])
    words.forEach((w, i) => {
      if (!w) return
      out.add(tag + w)
      if (i) out.add(`${tag}${words[i - 1]} ${w}`)
      if (i > 1) out.add(`${tag}${words[i - 2]} ${words[i - 1]} ${w}`)
    })
  return out
}
export function vectorOf(text, { index, idf }) {
  const ids = []
  const values = []
  for (const f of featuresOf(text)) {
    const at = index.get(f)
    if (at === undefined) continue
    ids.push(at)
    values.push(idf[at])
  }
  const size = Math.hypot(...values) || 1
  return { ids, values: values.map((v) => v / size) }
}
export function chances({ ids, values }, { weights, bias }) {
  const K = bias.length
  const scores = Array.from(bias)
  for (let i = 0; i < ids.length; i++)
    for (let k = 0; k < K; k++) scores[k] += weights[ids[i] * K + k] * values[i]
  const top = Math.max(...scores)
  const e = scores.map((s) => Math.exp(s - top))
  const sum = e.reduce((a, b) => a + b, 0)
  return e.map((v) => v / sum)
}
// Trọng số lưu dạng số nguyên 8 bit để tệp nhỏ.
export function unpack({ labels, features, idf, bias, step, weights }) {
  const raw = new Int8Array(Buffer.from(weights, 'base64'))
  return {
    labels,
    idf,
    bias,
    index: new Map(features.map((f, i) => [f, i])),
    weights: Float32Array.from(raw, (v) => v * step),
  }
}
let loaded
const model = () =>
  (loaded ??= unpack(
    JSON.parse(readFileSync(new URL('../../ml/model/intent.json', import.meta.url), 'utf8')),
  ))
export function guess(text, m = model()) {
  const p = chances(vectorOf(text, m), m)
  const at = p.indexOf(Math.max(...p))
  return { label: m.labels[at], score: p[at], urgent: p[m.labels.indexOf('urgent')] }
}
export const soundsUrgent = (text) => !RECOVERED.test(clean(text)) && guess(text).urgent >= SURE
// Nhãn theo tên mà cuộc gọi dùng, hoặc null khi chưa đủ chắc hay không thuộc ý nào đã duyệt.
export function localIntent(text) {
  // Lời đáp một hai chữ như “Còn đủ” phụ thuộc câu vừa hỏi, mà mô hình không biết câu hỏi.
  if (clean(text).split(' ').length < 3) return null
  const { label, score } = guess(text)
  const need = label === 'urgent' ? ALARM : CAUTIOUS.has(label) ? HINT : SURE
  return score < need || label === 'other' ? null : ROUTE[label] || label
}

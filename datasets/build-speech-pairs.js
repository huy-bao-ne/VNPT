// Tạo bảng cặp tiếng cho src/clinical/speech-trust.js từ câu tự viết.
// Không lấy bộ đánh giá, không lấy lời Speech to Text nghe được vì có chữ sai.
import { readFileSync, writeFileSync } from 'node:fs'
import { syllables } from '../src/clinical/speech-trust.js'

const load = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
const lines = [
  ...['improve-500.json', 'voice-300.json', 'urgent-dev.json'].flatMap((f) =>
    load('./' + f).map((r) => r.text),
  ),
  ...load('../ml/corpus/intent-train.json')
    .filter((r) => r.source !== 'stt')
    .flatMap((r) => [r.question, r.answer]),
  ...Object.values(load('./smartbot-console.json')).flat(),
  ...load('./smartbot-train.json')
    .filter((r) => r.kind !== 'stt')
    .map((r) => r.text),
].filter(Boolean)
const pairs = new Map()
for (const line of lines) {
  const list = syllables(line)
  for (let i = 1; i < list.length; i++) {
    if (!pairs.has(list[i - 1])) pairs.set(list[i - 1], new Set())
    pairs.get(list[i - 1]).add(list[i])
  }
}
const sorted = [...pairs].sort(([a], [b]) => (a < b ? -1 : 1))
writeFileSync(
  new URL('../src/clinical/speech-pairs.json', import.meta.url),
  JSON.stringify(Object.fromEntries(sorted.map(([a, b]) => [a, [...b].sort().join(' ')])), null, 1) + '\n', // prettier-ignore
)
console.log(`${lines.length} câu, ${[...pairs.values()].reduce((n, s) => n + s.size, 0)} cặp tiếng`)

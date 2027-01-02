// Máy gợi ý cặp tên đọc giống nhau để dược sĩ rà soát. KHÔNG phải dữ liệu y khoa đã xác minh.
// Kết quả chỉ nằm trong lasa-suggested.json, A12 không dùng tệp này để cảnh báo.   node datasets/suggest-lasa.js
import { readFileSync, writeFileSync } from 'node:fs'
import { lasaOf } from '../src/clinical/medicine-check.js'
import { nameSound, similarity } from '../src/clinical/medicine-sound.js'

const { rows } = JSON.parse(readFileSync(new URL('./medicines.json', import.meta.url), 'utf8'))
const list = rows.map((r) => ({ ...r, key: nameSound(r.name) })).filter((r) => r.key.length >= 5)
const out = []
for (let i = 0; i < list.length; i++)
  for (let j = i + 1; j < list.length; j++) {
    const [a, b] = [list[i], list[j]]
    if (a.active === b.active || Math.abs(a.key.length - b.key.length) > 3) continue
    const s = similarity(a.key, b.key)
    if (s >= 0.72 && !lasaOf(a.name, b.name)) out.push({ a: a.name, activeA: a.active, b: b.name, activeB: b.active, score: Math.round(s * 100) / 100, status: 'pending' }) // prettier-ignore
  }
out.sort((x, y) => y.score - x.score)
writeFileSync(
  new URL('./lasa-suggested.json', import.meta.url),
  '{\n "review": "Thuật toán gợi ý theo độ giống âm. Chờ dược sĩ rà soát, chưa dùng để cảnh báo.",\n "rows": [\n  ' +
    out
      .slice(0, 200)
      .map((r) => JSON.stringify(r))
      .join(',\n  ') + // prettier-ignore
    '\n ]\n}\n',
)
console.log(out.length, 'cặp, giữ', Math.min(200, out.length))

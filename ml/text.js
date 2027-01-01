// Chuẩn hóa dùng chung cho dữ liệu, mô hình và phần chấm điểm. Giữ dấu tiếng Việt vì “rồi” khác “rối”.
export const clean = (s) =>
  String(s || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\d\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const grams = (s) => {
  const t = ' ' + clean(s) + ' '
  const out = new Set()
  for (let i = 0; i + 3 <= t.length; i++) out.add(t.slice(i, i + 3))
  return out
}
// Tìm câu giống nhau theo cụm ba chữ cái, trả về mức giống cao nhất và vị trí câu đó.
export function similarTo(list) {
  const index = new Map()
  const sizes = list.map((text, i) => {
    const g = grams(text)
    for (const x of g) index.has(x) ? index.get(x).push(i) : index.set(x, [i])
    return g.size
  })
  const scores = (text) => {
    const g = grams(text)
    const hits = new Map()
    for (const x of g) for (const i of index.get(x) || []) hits.set(i, (hits.get(i) || 0) + 1)
    return [...hits].map(([at, n]) => ({ at, score: n / (g.size + sizes[at] - n) }))
  }
  const closest = (text) =>
    scores(text).reduce((a, b) => (b.score > a.score ? b : a), { at: -1, score: 0 })
  closest.all = (text, limit) =>
    scores(text)
      .filter((x) => x.score >= limit)
      .map((x) => x.at)
  return closest
}
// Số giả ngẫu nhiên có hạt giống, để tạo lại ra đúng một kết quả.
export function random(seed) {
  let x = seed >>> 0
  return () => {
    x = (x + 0x6d2b79f5) >>> 0
    let t = Math.imul(x ^ (x >>> 15), 1 | x)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const pick = (rand, list) => list[Math.floor(rand() * list.length)]

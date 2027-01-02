// Đưa tên thuốc và lời nói về cùng một dạng âm, rồi chấm độ giống nhau.
// Bốn cách chấm: Levenshtein, Jaro-Winkler, bộ hai chữ cái và khoảng cách âm có trọng số tiếng Việt.
// Điểm chỉ để xếp hạng ứng viên. Việc kết luận nằm ở medicine-check.js.

const SYLLABLE =
  /^(?:ngh|ng|nh|gh|gi|kh|ph|th|tr|ch|qu|[bcdđghklmnprstvx])?[aàáảãạăằắẳẵặâầấẩẫậeèéẻẽẹêềếểễệiìíỉĩịoòóỏõọôồốổỗộơờớởỡợuùúủũụưừứửữựyỳýỷỹỵ]{1,3}(?:ng|nh|ch|[cmnpt])?$/u
export const isSyllable = (word) => SYLLABLE.test(word)
const bare = (s) => s.normalize('NFD').replace(/\p{M}/gu, '')
const MARKED = /[^a-z]/u

// Âm tiết tiếng Việt: “phờ” đứng giữa hai phụ âm chỉ là âm đệm, “xê” là “s”, “d” và “gi” là “z”.
function syllable(word) {
  const schwa = word.normalize('NFC').match(/^(ph|th|kh|ch|tr|gh|[bcdđghklmnprstvx])(?:ờ|ơ)$/u)
  let s = schwa ? schwa[1] : word
  s = s
    .replace(/^(xì|sì|ịt|ít)$/u, 's')
    .replace(/^gi(?=[^\p{M}])/u, 'z')
    .replace(/^d/u, 'z')
  s = bare(s.replace(/đ/g, 'D')).replace(/D/g, 'd')
  return s
    .replace(/^ngh?|^nh/, 'n')
    .replace(/(?:ng|nh)$/, 'n')
    .replace(/ch$/, 'k')
    .replace(/^ph/, 'f')
    .replace(/^th/, 't')
    .replace(/^kh|^qu?|^c(?!h)/, 'k')
    .replace(/^gh/, 'g')
    .replace(/^(?:tr|ch)/, 'c')
    .replace(/c$/, 'k')
    .replace(/^x/, 's')
    .replace(/y/g, 'i')
}
// Tên viết kiểu Latin: “cefaclor” đọc là “xê pha clo”, chữ e cuối không đọc.
function latin(word) {
  return bare(word.replace(/đ/g, 'd'))
    .replace(/[^a-z]/g, '')
    .replace(/(?<=[bcdfgklmnprstvz])e$/, '')
    .replace(/ch(?=[lr])/g, 'k')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/ck|[qc](?!h)/g, 'k')
    .replace(/^x/, 's')
    .replace(/x/g, 'ks')
    .replace(/^j/, 'z')
    .replace(/w/g, 'v')
    .replace(/y/g, 'i')
    .replace(/tr|ch/g, 'c')
    .replace(/h/g, '')
    .replace(/d$|z(?=[^aeiou])/g, 't')
    .replace(/[bvf]$/, 'p')
    .replace(/l$/, 'n')
}
const squeeze = (s) => s.replace(/(.)\1+/g, '$1')
// Phụ âm đệm rời rạc ghép lại mới thành “tr”, ví dụ “tờ ra”.
const join = (parts) => squeeze(parts.join('').replace(/tr/g, 'c'))
// plain: cả câu không có dấu thì “d” không chắc là “d” hay “đ”, nên đọc theo kiểu Latin.
export const soundOf = (words, plain = false) =>
  join(words.map((w) => (isSyllable(w) && !plain ? syllable(w) : latin(w))))
export const nameSound = (name) =>
  join(
    name
      .toLowerCase()
      .normalize('NFC')
      .split(/[\s-]+/)
      .filter(Boolean)
      .map((w) => (MARKED.test(w) && isSyllable(w) ? syllable(w) : latin(w))),
  )

const VOWEL = new Set('aeiou')
// Cặp âm người Việt hay lẫn theo vùng hoặc máy hay nghe nhầm.
const NEAR = new Map()
for (const [pair, cost] of Object.entries({
  bp: 0.15,
  ln: 0.25,
  dz: 0.3,
  vz: 0.3,
  kt: 0.35,
  sz: 0.5,
  sc: 0.35,
  rz: 0.4,
  gk: 0.4,
  rl: 0.45,
  dt: 0.4,
  mn: 0.45,
  nt: 0.7,
  bv: 0.6,
  kr: 0.35,
  fp: 0.5,
  io: 0.9,
  ou: 0.3,
  ei: 0.4,
  ao: 0.6,
  ae: 0.6,
  eo: 0.6,
  iu: 0.7,
})) {
  // prettier-ignore
  NEAR.set(pair, cost)
  NEAR.set(pair[1] + pair[0], cost)
}
const swap = (a, b) => (a === b ? 0 : (NEAR.get(a + b) ?? (VOWEL.has(a) && VOWEL.has(b) ? 0.8 : 1)))
// Chữ r, l trong cụm phụ âm hay bị nuốt: “prô” thành “bô”.
const DROP = { r: 0.35, l: 0.45, s: 0.6, h: 0.3 }
const drop = (c) => DROP[c] ?? (VOWEL.has(c) ? 0.65 : 0.85)

function distance(a, b, sub, del) {
  let row = [0]
  for (let j = 0; j < b.length; j++) row.push(row[j] + del(b[j]))
  for (let i = 0; i < a.length; i++) {
    const next = [row[0] + del(a[i])]
    for (let j = 0; j < b.length; j++)
      next.push(Math.min(row[j] + sub(a[i], b[j]), row[j + 1] + del(a[i]), next[j] + del(b[j])))
    row = next
  }
  return row[b.length]
}
export const levenshtein = (a, b) =>
  1 - distance(a, b, (x, y) => (x === y ? 0 : 1), () => 1) / Math.max(a.length, b.length, 1) // prettier-ignore
export const phonetic = (a, b) =>
  Math.max(0, 1 - distance(a, b, swap, drop) / (Math.max(a.length, b.length, 1) * 0.72))
export function jaroWinkler(a, b) {
  const reach = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1)
  const used = new Set()
  const left = []
  for (let i = 0; i < a.length; i++)
    for (let j = Math.max(0, i - reach); j <= Math.min(b.length - 1, i + reach); j++)
      if (!used.has(j) && a[i] === b[j]) {
        used.add(j)
        left.push(a[i])
        break
      }
  if (!left.length) return 0
  const right = [...used].sort((x, y) => x - y).map((j) => b[j])
  const moved = left.filter((c, i) => c !== right[i]).length / 2
  const m = left.length
  const jaro = (m / a.length + m / b.length + (m - moved) / m) / 3
  let head = 0
  while (head < 4 && a[head] && a[head] === b[head]) head++
  return jaro + head * 0.1 * (1 - jaro)
}
export const grams = (s) => {
  const t = '^' + s + '$'
  return Array.from({ length: t.length - 1 }, (_, i) => t.slice(i, i + 2))
}
export function dice(a, b) {
  const left = grams(a)
  const right = grams(b)
  const pool = [...right]
  let same = 0
  for (const g of left) {
    const at = pool.indexOf(g)
    if (at >= 0) {
      pool.splice(at, 1)
      same++
    }
  }
  return (2 * same) / (left.length + right.length)
}
export const similarity = (a, b) =>
  a === b
    ? 1
    : 0.55 * phonetic(a, b) + 0.2 * jaroWinkler(a, b) + 0.1 * levenshtein(a, b) + 0.15 * dice(a, b)

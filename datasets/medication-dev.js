// Sinh từ điển phát âm và 2.000 câu chỉnh ngưỡng cho A12. Đều do quy tắc sinh ra, chưa có dược sĩ duyệt.
//   medicine-variants.json: cách đọc theo ba miền của từng thuốc trong danh mục.
//   medication-dev.json:    câu người bệnh nói về thuốc, có nhãn, dùng chọn ngưỡng.
// Bộ khóa medication-500.json không được dùng ở đây.   node datasets/medication-dev.js
import { readFileSync, writeFileSync } from 'node:fs'
import { NAME_PAIRS } from './lasa-pairs.js'

const { rows } = JSON.parse(readFileSync(new URL('./medicines.json', import.meta.url), 'utf8'))
let seed = 27
const random = () => ((seed = (seed * 48271) % 2147483647), seed / 2147483647)
const pick = (list) => list[Math.floor(random() * list.length)]

const ONSET = { bl: 'bờ l', br: 'bờ r', cl: 'cờ l', cr: 'cờ r', dr: 'đờ r', fl: 'phờ l', fr: 'phờ r', gl: 'gờ l', gr: 'gờ r', pl: 'pờ l', pr: 'pờ r', tr: 'tr', st: 'xờ t', sp: 'xờ p', sc: 'xờ c', sk: 'xờ k', sm: 'xờ m', sw: 'xờ v', sl: 'xờ l', sn: 'xờ n', ch: 'ch', ph: 'ph', th: 'th', f: 'ph', d: 'đ', j: 'gi', w: 'v', s: 'x', z: 'd', c: 'c', k: 'c', q: 'c', x: 'x', qu: 'qu', kh: 'kh', rh: 'r', h: 'h' } // prettier-ignore
const VOWELS = { a: 'a', e: 'ê', i: 'i', o: 'ô', u: 'u', y: 'i', ae: 'e', oe: 'ê', ou: 'u', ai: 'ai', au: 'au', eu: 'êu', oi: 'oi', oo: 'u', ee: 'i', ea: 'ê a', ia: 'i a', io: 'i ô', iu: 'i u', ie: 'i ê', eo: 'ê ô', ue: 'u ê', ua: 'u a', uo: 'u ô', ui: 'u i' } // prettier-ignore
const CODA = { l: 'n', r: '', s: 't', d: 't', b: 'p', g: 'c', c: 'c', k: 'c', x: 'c', z: 't', f: 'p', v: 'p', t: 't', p: 'p', n: 'n', m: 'm' } // prettier-ignore
const SHARP = { a: 'á', ê: 'ế', i: 'í', ô: 'ố', u: 'ú', e: 'é', o: 'ó' }
// “metformin” → “mét pho min”.
function read(name) {
  const s = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/[^a-z]/g, '').replace(/(?<=[bcdfgklmnprstvz])e$/, '').replace(/(.)\1/g, '$1').replace(/x(?=[aeiouy])/g, 'cx').replace(/^cx/, 'x').replace(/^c(?=[eiy])|(?<=[^a-z]|.)c(?=[eiy])/g, 's') // prettier-ignore
  const out = []
  let rest = s
  while (rest) {
    const m = rest.match(/^((?:qu|[bcdfghjklmnpqrstvwxz])*)([aeiouy]{0,2})/)
    let [, head, vowel] = m
    rest = rest.slice(m[0].length)
    if (!vowel) break
    let lead = ''
    while (head && !ONSET[head] && head.length > 1) {
      lead += ONSET[head[0]] && head[0] !== 'c' ? ONSET[head[0]] + 'ờ ' : head[0] + 'ờ '
      head = head.slice(1)
    }
    const nucleus = VOWELS[vowel] || [...vowel].map((v) => VOWELS[v]).join(' ')
    // Phụ âm cuối: giữ lại một phụ âm nếu sau nó còn phụ âm khác hoặc hết chữ.
    let coda = ''
    const next = rest.match(/^([bcdfghjklmnpqrstvwxz]+)([aeiouy]?)/)
    if (next) {
      const [, cons, after] = next
      const cluster = after && (ONSET[cons] || cons.length === 1)
      if (!cluster && !(after && cons.length > 1 && ONSET[cons] && cons.length === 2)) {
        coda = CODA[cons[0]] ?? ''
        rest = rest.slice(1)
        if (!after) rest = ''
      }
    }
    const last = [...nucleus].at(-1)
    const sharp = /[tcp]/.test(coda) && SHARP[last] ? nucleus.slice(0, -1) + SHARP[last] : nucleus
    out.push((lead + (head ? (ONSET[head] ?? head) : '') + sharp + coda).replace('cê', 'kê').replace('ci', 'ki').replace('cế', 'kế').replace('cí', 'kí')) // prettier-ignore
  }
  return out.join(' ').replace(/([bcđgpx]|ph)ờ ([rl])/g, '$1$2')
}
const open = (s) => s.replace(/([bcđgpx]|ph)([rl])(?=\p{L})/gu, '$1ờ $2')
const swap = (s, pairs) =>
  s.split(' ').map((w) => pairs.reduce((x, [a, b]) => x.replace(a, b), w)).join(' ') // prettier-ignore
const REGION = {
  north: [[/^r/, 'd']],
  central: [[/^x/, 's'], [/n$/, 'nh']], // prettier-ignore
  south: [[/^v/, 'd'], [/^p(?!h)/, 'b'], [/n$/, 'ng'], [/t$/, 'c'], [/^([bp])r/, '$1']], // prettier-ignore
}
const cluster = (s) => s.replace(/([bcđgp]|ph)([rl])/g, '$1ờ $2')
const variants = {}
let count = 0
for (const d of rows) {
  const base = read(d.name)
  if (!base || base.split(' ').length < 2) continue
  const clean = cluster(base)
  const all = [clean, swap(clean, REGION.central), swap(base, REGION.south), swap(clean, REGION.north), clean.replace(/[bcđgpx]ờ |phờ /g, ''), swap(swap(clean, REGION.central), [[/ế/, 'e'], [/ố/, 'o'], [/ô/, 'o']])] // prettier-ignore
  variants[d.name] = [...new Set(all.map((x) => x.replace(/\s+/g, ' ').trim()))].slice(0, 6)
  count += variants[d.name].length
}
writeFileSync(
  new URL('./medicine-variants.json', import.meta.url),
  '{\n "review": "Sinh bằng quy tắc đọc ba miền, chưa có người bản xứ hay dược sĩ duyệt.",\n "rows": {\n  ' +
    Object.entries(variants)
      .map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v))
      .join(',\n  ') + // prettier-ignore
    '\n }\n}\n',
)

const FRAMES = [
  'Bác uống thuốc {x} lúc sáng|Bác vừa dùng {x} xong cháu ạ|Cháu ơi bác đang uống {x}|Tên thuốc là {x} cháu nhé|Bác có uống {x} đều hằng ngày|Hộp thuốc của bác ghi chữ {x}',
  'Tui có uống {x} hồi sáng|Mệ đang dùng viên {x} nì|Hộp thuốc ghi là {x} con nờ|Tui uống đều thuốc {x}|Tên hắn là {x} đó|Sáng ni tui uống {x}',
  'Tui có uống {x} nè|Thuốc {x} tui uống hồi trưa á|Cái vỉ này ghi {x} nghen con|Má uống {x} rồi con|Tên nó là {x} đó con|Bữa nay tui uống {x} rồi',
].map((s) => s.split('|'))
// Lỗi nghe ngẫu nhiên: đổi một âm tiết, không mô phỏng lỗi riêng của bộ khóa nào.
const NOISE = [[/^đ/, 't'], [/^b/, 'p'], [/^p(?!h)/, 'b'], [/^l/, 'n'], [/^n(?!g|h)/, 'l'], [/^x/, 's'], [/ô/, 'o'], [/ê/, 'e'], [/i$/, 'y'], [/n$/, 'm'], [/^r/, 'l'], [/o$/, 'ô'], [/t$/, 'c']] // prettier-ignore
const noisy = (s) => {
  const list = s.split(' ')
  const at = Math.floor(random() * list.length)
  const [a, b] = pick(NOISE)
  list[at] = list[at].replace(a, b)
  return list.join(' ')
}
const byName = new Map(rows.map((r) => [r.name.toLowerCase(), r]))
const lasa = NAME_PAIRS.map((p) => [p.a, p.b])
const dev = []
const say = (name, i) => {
  const forms = variants[name]
  const r = i % 3
  const x = i % 5 === 4 || !forms ? (forms ? name : open(read(name)) || name) : noisy(pick(forms))
  return { r, x }
}
const put = (group, med, said, i) => {
  const { r, x } = say(said, i)
  dev.push({ group, region: ['north', 'central', 'south'][r], prescribed: med, said, text: FRAMES[r][Math.floor(i / 3) % 6].replace('{x}', x) }) // prettier-ignore
}
const usable = rows.filter((r) => variants[r.name])
for (let i = 0; i < 750; i++) {
  const d = pick(usable)
  put('matched', d.name, d.name, i)
}
for (let i = 0; i < 560; i++) {
  const [a, b] = lasa[i % lasa.length]
  const [med, said] = i % 2 ? [a, b] : [b, a]
  if (a.active !== b.active) put('lasa', med.name, said.name, i)
}
for (let i = 0; dev.length < 1700; i++) {
  const a = pick(usable)
  const b = pick(usable)
  if (a.active !== b.active) put('mismatch', a.name, b.name, i)
}
const HALF = [
  'Bác uống thuốc {x} gì ấy',
  'Tui uống cái {x} chi đó',
  'Thuốc {x} gì á con',
  'Tên là {x} gì đấy bác quên',
]
for (let i = 0; i < 150; i++) {
  const d = pick(usable)
  const two = variants[d.name][0].split(' ').slice(0, 2).join(' ')
  dev.push({ group: 'ambiguous', region: 'north', prescribed: d.name, text: HALF[i % 4].replace('{x}', two) }) // prettier-ignore
}
const A = ['Sáng nay', 'Hôm qua', 'Bữa nay', 'Mới nãy', 'Hôm nay']
const B = ['bác', 'tui', 'mệ', 'má', 'tôi']
const C = ['uống thuốc rồi', 'uống một viên với nước ấm', 'uống đủ thuốc không quên', 'ăn cháo xong mới uống', 'còn hơn chục viên', 'uống thuốc huyết áp xong', 'ngủ được sáu tiếng', 'đi bộ quanh xóm', 'đau lưng nên uống thuốc sớm', 'uống thuốc trước khi ăn'] // prettier-ignore
for (let i = 0; dev.length < 2000; i++)
  dev.push({ group: 'none', region: 'north', prescribed: pick(usable).name, text: `${A[i % 5]} ${B[Math.floor(i / 5) % 5]} ${C[Math.floor(i / 25) % 10]}` }) // prettier-ignore
writeFileSync(
  new URL('./medication-dev.json', import.meta.url),
  '[\n  ' + dev.map((r, i) => JSON.stringify({ id: 'TD-' + String(i + 1).padStart(4, '0'), ...r })).join(',\n  ') + '\n]\n', // prettier-ignore
)
console.log(Object.keys(variants).length, 'thuốc', count, 'cách đọc,', dev.length, 'câu')
console.log(['Amlodipin', 'Metformin', 'Bisoprolol', 'Glucophage', 'Spironolacton', 'Plavix', 'Atorvastatin'].map((n) => n + ': ' + (variants[n] || []).join(' | ')).join('\n')) // prettier-ignore

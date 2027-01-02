// Gom sổ đăng ký thuốc của Cục Quản lý Dược thành danh mục gọn cho A12.
//   node datasets/build-medicines.js <tra-theo-hoat-chat.json> <tra-theo-ten.json>
// Tệp thô là kết quả tra công khai ở https://dichvucong.dav.gov.vn/congbothuoc/index, không lưu vào Git.
// Chỉ giữ thuốc còn hiệu lực, một hoạt chất (trừ tên nằm trong danh mục LASA), dùng ngoại trú.
import { readFileSync, writeFileSync } from 'node:fs'

const [byActive, byName] = process.argv.slice(2, 4).map((p) => JSON.parse(readFileSync(p, 'utf8')))
const PER_ACTIVE = 4
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase()
const GENERIC = new Set(['kali', 'calci', 'vitamin', 'sat', 'insulin', 'acid folic', 'aspirin']) // prettier-ignore
const actives = Object.keys(byActive).filter((q) => !GENERIC.has(plain(q)))
const OUTPATIENT = /viên|hít|xịt|khí dung|bút tiêm|siro|uống|cốm|gói/i

// “VALTEAM 5/80” → “Valteam”. Giữ tên đọc được thành lời, bỏ hàm lượng, số và ký hiệu.
function spokenName(raw) {
  const name = raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[®™*]/g, ' ')
    .replace(/\b\d[\d.,/ ]*(?:mg|mcg|µg|g|ml|iu|ui|%)?\b.*$/i, ' ')
    .replace(/\b(?:tablets?|capsules?|cap|film.?coated|usp|viên.*|tab|pty|ltd|inc)\b.*$/i, ' ')
    .replace(/[^\p{L}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s-]+|[\s-]+$/g, '')
  return name
    .split(' ')
    .map((w) => (w.length > 3 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w))
    .join(' ')
}
const activeOf = (row) => {
  const text = plain(row.active || '')
  return actives.filter((a) => text.includes(plain(a)))
}
// Hàm lượng của hoạt chất đầu tiên, ví dụ “5 mg”. Không đọc được thì bỏ trống, không đoán.
function strengthOf(row) {
  const m = `${row.strength || ''} ${row.active || ''} ${row.name}`.replace(/(\d),(\d)/g, '$1.$2').match(/(\d+(?:\.\d+)?)\s*(mg|mcg|µg|g|iu|ui)\b/i) // prettier-ignore
  return m ? { value: Number(m[1]), unit: m[2].toLowerCase().replace('µg', 'mcg') } : null
}
const products = new Map()
const add = (row, popular) => {
  if (row.expired || row.pulled || !row.active || !OUTPATIENT.test(row.form || '')) return
  const found = activeOf(row)
  if (found.length !== 1) return
  const [active] = found
  const name = spokenName(row.name)
  const key = plain(name)
  if (key.length < 4 || key.length > 24 || key.split(' ').length > 3) return
  const id = active + '|' + key
  const p = products.get(id) || { name, active, popular, forms: new Set(), strengths: new Map(), reg: row.reg } // prettier-ignore
  p.popular ||= popular
  p.forms.add(row.form.trim().replace(/\s+/g, ' '))
  const s = strengthOf(row)
  if (s) p.strengths.set(s.value + s.unit, s)
  products.set(id, p)
}
for (const [q, x] of Object.entries(byName)) for (const row of x.items || []) add(row, plain(row.name).startsWith(plain(q))) // prettier-ignore
for (const x of Object.values(byActive)) for (const row of x.items || []) add(row, false)

const out = []
for (const active of actives) {
  const list = [...products.values()].filter((p) => p.active === active)
  if (!list.length) continue
  // Tên chỉ là hoạt chất kèm tên hãng thì không thêm gì cho việc nhận tên.
  const own = list.filter((p) => !plain(p.name).includes(plain(active)))
  const named = [...own.filter((p) => p.popular), ...own.filter((p) => !p.popular).sort((a, b) => a.name.split(/[\s-]/).length - b.name.split(/[\s-]/).length || b.reg.localeCompare(a.reg))].slice(0, PER_ACTIVE) // prettier-ignore
  const generic = list.filter((p) => plain(p.name).includes(plain(active)))
  const strengths = new Map(list.flatMap((p) => [...p.strengths]))
  const sorted = (m) => [...m.values()].sort((a, b) => a.value - b.value).slice(0, 8).map((s) => `${s.value} ${s.unit}`) // prettier-ignore
  // Người bệnh gọi acid acetylsalicylic là aspirin.
  const title = active === 'acid acetylsalicylic' ? 'Aspirin' : active[0].toUpperCase() + active.slice(1)
  out.push({ name: title, active, generic: true, strengths: sorted(strengths), form: [...(generic[0] || list[0]).forms][0], reg: (generic[0] || list[0]).reg }) // prettier-ignore
  for (const p of named)
    out.push({ name: p.name, active, strengths: sorted(p.strengths), form: [...p.forms][0], reg: p.reg }) // prettier-ignore
}
const rows = out.map((r, i) => ({ id: 'T' + String(i + 1).padStart(4, '0'), ...r }))
writeFileSync(
  new URL('./medicines.json', import.meta.url),
  '{\n "source": "Cục Quản lý Dược, công bố giấy đăng ký lưu hành thuốc, https://dichvucong.dav.gov.vn/congbothuoc/index",\n "readAt": "2027-01-02",\n "review": "Tên, hoạt chất, hàm lượng lấy từ sổ đăng ký. Chưa được dược sĩ của nhóm rà soát.",\n "rows": [\n  ' +
    rows.map((r) => JSON.stringify(r)).join(',\n  ') +
    '\n ]\n}\n',
)
console.log(rows.length, 'thuốc,', new Set(rows.map((r) => r.active)).size, 'hoạt chất')

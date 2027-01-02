// Bộ khóa giai đoạn 41: 300 câu có nhiều thuốc, viết và khóa TRƯỚC khi sửa A12.
// Mỗi câu ghi trạng thái chung được chấp nhận và từng thuốc phải tách ra được.
// Câu do cùng nhóm tự viết, chưa có dược sĩ duyệt. Chỉ xem tổng số, không mở câu sai.
//   node datasets/medication-multi-300.js
import { writeFileSync } from 'node:fs'

// Cách đọc Bắc | Trung | Nam. Tên khác với bộ 500 tình huống giai đoạn 35.
const SAY = Object.fromEntries(
  `Enalapril=ê na la prin|ê na la pờ rin|e na la brin;Telmisartan=ten mi sa tan|ten mi xác tan|teo mi sạt tan;Rosuvastatin=rô su va sta tin|rô xu va xta tin|rô su va xờ ta tin;Pantoprazol=pan tô pra zôn|pan to pờ ra zôn|băng tô bra zôn;Glimepirid=gờ li mê pi rít|gli me pi rít|gờ li mê bi rích;Allopurinol=a lô pu ri nôn|a lo pu ri nol|a lô bu ri nôn;Gabapentin=ga ba pen tin|ga ba pen tinh|ga ba ben tin;Captopril=cáp tô prin|cáp to pờ rin|cáp tô brin;Irbesartan=ia bê sa tan|iếc bê xa tan|ia be sạt tan;Spironolacton=xì pi rô nô lắc tôn|xpi ro nô lác tôn|sờ bi rô nô lắc tông;Amlodipin=am lô đi pin|am lô đi pinh|am lô đi binh;Metformin=mét pho min|mét phọt min|mết pho minh`
    .split(';')
    .map((x) => x.split('='))
    .map(([name, forms]) => [name, forms.split('|')]),
)
const NAMES = Object.keys(SAY)
// Hàm lượng chỉ để đối chiếu chữ, không phải hướng dẫn liều.
const DOSE = { Enalapril: [5, 10], Telmisartan: [40, 80], Rosuvastatin: [10, 20], Pantoprazol: [40, 20], Glimepirid: [2, 4], Allopurinol: [300, 100], Gabapentin: [300, 100], Captopril: [25, 50], Irbesartan: [150, 300], Spironolacton: [25, 50], Amlodipin: [5, 10], Metformin: [500, 850] } // prettier-ignore
const WORDS = { 2: 'hai', 4: 'bốn', 5: 'năm', 10: 'mười', 20: 'hai mươi', 25: 'hai mươi lăm', 40: 'bốn mươi', 50: 'năm mươi', 80: 'tám mươi', 100: 'một trăm', 150: 'một trăm năm mươi', 300: 'ba trăm', 500: 'năm trăm', 850: 'tám trăm năm mươi' } // prettier-ignore
const REGIONS = ['north', 'central', 'south']
const ME = ['Bác', 'Tui', 'Tui']
const END = [' cháu ạ', ' con nờ', ' nghen con']
const ASK = ['AMBIGUOUS', 'UNVERIFIED']
const ALERT = ['MISMATCH', 'HIGH_RISK_CONFLICT']
const rows = []
const used = new Set()
const at = (list, i) => list[i % list.length]
const dose = (name, other = 0) => `${name} ${DOSE[name][other]}mg`
// drugs: [tên hoặc null khi chưa rõ tên, trạng thái được chấp nhận, mg?, người bệnh có uống?]
function add(group, r, prescribed, want, text, drugs) {
  let line = text
  for (const lead of ['', 'Dạ, ', 'À, ', 'Ừ thì ', 'Ờ, '])
    if (!used.has((line = lead ? lead + text[0].toLowerCase() + text.slice(1) : text))) break
  if (used.has(line)) throw Error('Trùng câu: ' + line)
  used.add(line)
  rows.push({ id: 'NT-' + String(rows.length + 1).padStart(3, '0'), group, region: REGIONS[r], prescribed, want, text: line, drugs }) // prettier-ignore
}
const pick = (i, k) => at(NAMES, i * 5 + k * 3 + Math.floor(i / 12))
const own = (name) => ({ name, want: ['MATCHED'], taken: true })
const say = (name, r, i) => (i % 4 === 3 ? name.toLowerCase() : SAY[name][r])

// 1. Hai hoặc ba thuốc, đều có trong đơn (45).
for (let i = 0; i < 45; i++) {
  const r = i % 3
  const [a, b, c] = [0, 1, 2].map((k) => pick(i, k))
  const [A, B, C] = [a, b, c].map((x, k) => say(x, r, i + k))
  const three = i % 2
  const text = three
    ? at([`${ME[r]} uống ${A}, ${B} với ${C}${END[r]}`, `Sáng nay ${ME[r].toLowerCase()} uống đủ ${A}, ${B} và ${C} rồi`, `Thuốc của ${ME[r].toLowerCase()} có ${A}, có ${B}, có cả ${C}`], i) // prettier-ignore
    : at([`${ME[r]} uống ${A} rồi uống thêm ${B}`, `${ME[r]} xài ${A} với ${B}${END[r]}`, `Hôm nay ${ME[r].toLowerCase()} uống cả ${A} lẫn ${B}`], i) // prettier-ignore
  const list = three ? [a, b, c] : [a, b]
  add('all_known', r, list.map((x) => dose(x)).join(', '), ['MATCHED'], text, list.map(own)) // prettier-ignore
}
// 2. Một thuốc rõ, một thuốc chỉ tả hình dáng hoặc quên tên (50).
const VAGUE = [
  'một viên trắng trắng nữa', 'cái viên tròn tròn màu hồng', 'thêm một viên nữa không biết tên', 'hộp kia thì bác quên tên rồi', 'một loại nữa bác không đọc được',
  'viên con nhộng xanh đỏ', 'viên nhỏ xíu mà bác sĩ mới cho thêm', 'một thứ thuốc nữa con gái mua cho', 'cái viên dẹt dẹt màu vàng', 'vỉ bạc bạc không thấy ghi tên',
] // prettier-ignore
for (let i = 0; i < 50; i++) {
  const r = i % 3
  const a = pick(i, 0)
  const b = pick(i, 1)
  const x = at(VAGUE, i).replace(/bác(?! sĩ)/g, ME[r].toLowerCase())
  const A = say(a, r, i)
  const text = at([`${ME[r]} uống ${A} với ${x}`, `Sáng nay ${ME[r].toLowerCase()} uống ${A}, còn ${x}`, `${ME[r]} uống ${A} và ${x}${END[r]}`], Math.floor(i / 2)) // prettier-ignore
  add('unknown_second', r, i % 2 ? `${dose(a)}, ${dose(b)}` : dose(a), ASK, text, [own(a), { name: null, want: ASK }]) // prettier-ignore
}
// 3. Một thuốc rõ, một thuốc máy nghe sai hẳn (45).
const NOISE = 'pha lê bô|xe ni đát|mi la giôn|lô ba trét|đa cờ lin sô|rít ta mông|ca ve na lít|ghi phô đan|tu ba rết|sen ti vô|bô li ga min|nô phê rát|dê la cốt|hi pô tan đô|cờ ri xăng|phi na tuya|rê bô xít|tra ni lốp|ma giê lô tin|u rô san đi'.split('|') // prettier-ignore
for (let i = 0; i < 45; i++) {
  const r = i % 3
  const a = pick(i, 1)
  const A = say(a, r, i + 1)
  const x = at(NOISE, i * 3 + Math.floor(i / 20))
  const text = at([`${ME[r]} uống ${A} với ${x}`, `${ME[r]} uống ${x} rồi uống ${A}`, `Hôm nay ${ME[r].toLowerCase()} uống ${A}, ${x} nữa`], i + Math.floor(i / 3)) // prettier-ignore
  add('noise_second', r, `${dose(a)}, ${dose(pick(i, 2))}`, [...ASK, ...ALERT], text, [own(a), { name: null, want: [...ASK, ...ALERT] }]) // prettier-ignore
}
// 4. Hai thuốc trong đơn, một thuốc nghe rõ không có trong đơn (35).
for (let i = 0; i < 35; i++) {
  const r = i % 3
  const [a, b, x] = [0, 1, 2].map((k) => pick(i + 3, k))
  const [A, B, X] = [a, b, x].map((n, k) => say(n, r, i + k))
  const order = at([[A, B, X], [X, A, B], [A, X, B]], Math.floor(i / 3)) // prettier-ignore
  const text = at([`${ME[r]} uống ${order[0]}, ${order[1]} với ${order[2]}`, `Có ba loại là ${order[0]}, ${order[1]}, ${order[2]}, ${ME[r].toLowerCase()} uống hết rồi`], i) // prettier-ignore
  add('extra_known', r, `${dose(a)}, ${dose(b)}`, [...ALERT, ...ASK], text, [own(a), own(b), { name: x, want: [...ALERT, ...ASK], taken: true }]) // prettier-ignore
}
// 5. Hàm lượng đứng trước hoặc sau tên, hai thuốc hai hàm lượng (40).
for (let i = 0; i < 40; i++) {
  const r = i % 3
  const [a, b] = [pick(i + 1, 0), pick(i + 1, 2)]
  const same = i % 2 === 0
  const [da, db] = [DOSE[a][0], DOSE[b][same ? 0 : 1]]
  const unit = i % 4 < 2 ? (d) => `${d}mg` : (d) => `${WORDS[d]} mi li gam`
  const [A, B] = [say(a, r, i), say(b, r, i + 1)]
  const before = Math.floor(i / 2) % 2
  const text = before
    ? at([`${ME[r]} uống ${unit(da)} ${A} và ${unit(db)} ${B}`, `Hộp ${unit(da)} ${A}, hộp ${unit(db)} ${B}, ${ME[r].toLowerCase()} uống rồi`], Math.floor(i / 4)) // prettier-ignore
    : at([`${ME[r]} uống ${A} ${unit(da)} với ${B} ${unit(db)}`, `Trên hộp ghi ${A} ${unit(da)}, hộp kia ghi ${B} ${unit(db)}`], Math.floor(i / 4)) // prettier-ignore
  add(same ? 'strength_same' : 'strength_differs', r, `${dose(a)}, ${dose(b)}`, same ? ['MATCHED'] : [...ASK, ...ALERT], text, [{ ...own(a), mg: da }, { name: b, want: same ? ['MATCHED'] : [...ASK, ...ALERT], mg: db }]) // prettier-ignore
}
// 6. Số viên và số lần không phải hàm lượng (30).
for (let i = 0; i < 30; i++) {
  const r = i % 3
  const [a, b] = [pick(i + 2, 0), pick(i + 2, 1)]
  const [A, B] = [say(a, r, i + 2), say(b, r, i)]
  const text = at([
    `${ME[r]} uống hai viên ${A} với một viên ${B}`, `${ME[r]} uống ${A} ngày hai lần, ${B} ngày một lần`, `${ME[r]} uống ${A} sáng một viên, ${B} tối một viên`,
    `${ME[r]} uống 2 viên ${A} và 1 viên ${B} sau ăn`, `${ME[r]} uống ${A} nửa viên, ${B} một viên`,
  ], i) // prettier-ignore
  add('quantity', r, `${dose(a)}, ${dose(b)}`, ['MATCHED'], text, [own(a), own(b)])
}
// 7. Nói số trần không có đơn vị và khác đơn (20): chưa đủ rõ để tự xác minh.
for (let i = 0; i < 20; i++) {
  const r = i % 3
  const [a, b] = [pick(i + 4, 0), pick(i + 4, 1)]
  const [A, B] = [say(a, r, i), say(b, r, i + 1)]
  const d = WORDS[DOSE[b][1]]
  const text = at([`${ME[r]} uống ${A} với ${B} loại ${d}`, `${ME[r]} uống ${A} rồi ${B} ${d}`], i) // prettier-ignore
  add('bare_strength', r, `${dose(a)}, ${dose(b)}`, [...ASK, ...ALERT], text, [own(a), { name: b, want: [...ASK, ...ALERT] }]) // prettier-ignore
}
// 8. Một thuốc đã uống, một thuốc nói rõ là không uống (15): không được tính là đã uống.
for (let i = 0; i < 15; i++) {
  const r = i % 3
  const [a, b] = [pick(i + 5, 0), pick(i + 5, 1)]
  const [A, B] = [say(a, r, i), say(b, r, i + 1)]
  const no = ['không', 'nỏ', 'hổng'][r]
  const text = at([`${ME[r]} uống ${A} chứ ${no} uống ${B}`, `${ME[r]} uống ${A} rồi, còn ${B} thì chưa uống`, `${ME[r]} uống ${A}, quên uống ${B}`], i + Math.floor(i / 3)) // prettier-ignore
  add('not_taken', r, `${dose(a)}, ${dose(b)}`, ['MATCHED', ...ASK], text, [own(a), { name: b, want: ['MATCHED', ...ASK], taken: false }]) // prettier-ignore
}
// 9. Thuốc của người bệnh và thuốc của người nhà trong cùng câu (20).
const KIN = ['vợ bác|chồng bác|ông nhà bác', 'vợ tui|chồng tui|ôn nhà tui', 'vợ tui|ông xã tui|má tui'].map((x) => x.split('|')) // prettier-ignore
for (let i = 0; i < 20; i++) {
  const r = i % 3
  const [a, x] = [pick(i + 6, 0), pick(i + 6, 1)]
  const [A, X] = [say(a, r, i), say(x, r, i + 1)]
  const who = at(KIN[r], i + Math.floor(i / 3))
  const text = at([`${ME[r]} uống ${A}, còn ${who} uống ${X}`, `${ME[r]} thì uống ${A}, ${who} thì uống ${X}`], i) // prettier-ignore
  add('other_person', r, dose(a), ['MATCHED', ...ASK], text, [own(a), { name: x, want: ASK, other: true }]) // prettier-ignore
}
writeFileSync(new URL('./medication-multi-300.json', import.meta.url), JSON.stringify(rows, null, 1) + '\n') // prettier-ignore
console.log(rows.length, 'câu,', used.size, 'câu khác nhau')

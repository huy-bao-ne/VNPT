// Bộ khóa giai đoạn 35: 500 tình huống mới về tên thuốc, viết và khóa TRƯỚC khi sửa thuật toán A12.
// Khác bộ 500 câu giai đoạn 27 ở chỗ tập trung vào tình huống: đọc nhiều thuốc, khác hàm lượng, tự sửa
// lời, thuốc của người khác, tên bị tách rời, lời nghe sai. Câu tự viết, chưa có dược sĩ duyệt.
// Không dùng để chỉnh ngưỡng. Chỉ xem tổng số, không mở câu sai.   node datasets/medication-500b.js
import { writeFileSync } from 'node:fs'

// Cách đọc ghi tay cho bộ này, theo thứ tự Bắc | Trung | Nam.
const SAY = Object.fromEntries(
  `Amlodipin=am lô đi pin|am lô đi pinh|am lô đi binh;Metformin=mét pho min|mét phọt min|mết pho minh;Losartan=lô sa tan|lô xác tan|lô sạt tăng;Valsartan=van sa tan|van xác tan|van sạt tăng;Bisoprolol=bi sô prô lôn|bi xô prô lol|bi sô bờ rô lôn;Gliclazid=gờ li cờ la zít|gli cla dít|gờ li cla dích;Atorvastatin=a to va sta tin|a tô va xta tin|a to va xờ ta tinh;Perindopril=pê rin đô prin|pe rin đô pờ rin|bê rin đô brin;Furosemid=phu rô xê mít|phu rô sê mít|phu rô sơ mích;Omeprazol=ô mê pra zôn|ô me pờ ra zôn|ô mê bra dôn;Paracetamol=pa ra xê ta môn|pa ra xe ta mon|ba ra xê ta môn;Aspirin=át pi rin|ás pi rin|ác bi rin;Clopidogrel=clô pi đô gren|cờ lo pi đô grel|cờ lô bi đô gren;Simvastatin=sim va sta tin|xim va xta tin|sim va xờ ta tinh;Carvedilol=các vê đi lôn|ca vê đi lol|cạc dê đi lôn;Nifedipin=ni phê đi pin|ni phe đi pinh|ni phê đi binh`
    .split(';')
    .map((x) => x.split('='))
    .map(([name, forms]) => [name, forms.split('|')]),
)
const NAMES = Object.keys(SAY)
// Đơn và hàm lượng thường gặp, chỉ để đối chiếu chữ trên hộp, không phải hướng dẫn liều.
const DOSE = { Amlodipin: [5, 10], Metformin: [500, 850], Losartan: [50, 100], Valsartan: [80, 160], Bisoprolol: [5, 2.5], Gliclazid: [30, 60], Atorvastatin: [10, 20], Perindopril: [5, 10], Furosemid: [40, 20], Simvastatin: [20, 10] } // prettier-ignore
const AS_WORDS = { 2.5: 'hai phẩy năm', 5: 'năm', 10: 'mười', 20: 'hai mươi', 30: 'ba mươi', 40: 'bốn mươi', 50: 'năm mươi', 60: 'sáu mươi', 80: 'tám mươi', 100: 'một trăm', 160: 'một trăm sáu mươi', 500: 'năm trăm', 850: 'tám trăm năm mươi' } // prettier-ignore
const REGIONS = ['north', 'central', 'south']
const rows = []
const ASK = ['AMBIGUOUS', 'UNVERIFIED']
const ALERT = ['MISMATCH', 'HIGH_RISK_CONFLICT']
// Câu trùng thì thêm lời đầu câu để đủ 500 câu khác nhau.
const LEAD = ['Dạ ', 'À ', 'Ừ thì ']
const used = new Set()
const add = (group, region, prescribed, want, text) => {
  const line = [text, ...LEAD.map((x) => x + text[0].toLowerCase() + text.slice(1))].find((x) => !used.has(x)) // prettier-ignore
  used.add(line)
  rows.push({ group, region: REGIONS[region], prescribed, want, text: line })
}
const say = (name, r, i = 0) => (i % 5 === 4 ? name : SAY[name][r])
const at = (list, i) => list[((i % list.length) + list.length) % list.length]

// 1. Đọc nhiều thuốc trong một câu (90).
const TWO = [
  ['Bác uống {a} với {b} cháu ạ', 'Sáng nay bác uống hai loại là {a} và {b}', 'Trên bàn có hộp {a}, hộp {b}, bác uống cả hai'],
  ['Tui uống {a} với {b} con nờ', 'Sáng ni mệ uống {a} rồi thêm {b} nữa', 'Thuốc của tui có {a}, có {b} nữa o'],
  ['Tui uống {a} với {b} nghen con', 'Hồi sáng uống {a} rồi tới {b} đó', 'Tui xài hai thứ là {a} với {b} nè'],
] // prettier-ignore
for (let i = 0; i < 90; i++) {
  const r = i % 3
  const a = at(NAMES, i)
  const b = at(NAMES, i + 5)
  const text = at(TWO[r], Math.floor(i / 3)).replace('{a}', say(a, r, i)).replace('{b}', say(b, r, i + 2)) // prettier-ignore
  const kind = Math.floor(i / 3) % 3
  if (kind === 0) add('multi_ok', r, `${a}, ${b}`, ['MATCHED'], text)
  else if (kind === 1) add('multi_extra', r, a, ALERT, text)
  else add('multi_extra', r, b, ALERT, text)
}
// 2. Cùng hoạt chất, cùng hoặc khác hàm lượng (80).
const DOSED = [
  ['Bác uống {x} loại {d} mi li gam', 'Trên hộp ghi {x} {d} mi li gam cháu nhé'],
  ['Tui uống {x} {d} mi li con nờ', 'Cái vỏ hắn ghi {x} {d} mi li gam'],
  ['Tui uống {x} {d} mi li gam đó con', 'Hộp này ghi {x} {d} mi li nè'],
]
const dosed = Object.keys(DOSE)
for (let i = 0; i < 80; i++) {
  const r = i % 3
  const name = at(dosed, i * 3 + Math.floor(i / 10))
  const [own, other] = DOSE[name]
  const same = i % 4 === 0
  const d = same ? own : other
  const text = i % 5 === 3
    ? at(DOSED[r], i).replace('{x}', say(name, r, i)).replace(/\{d\} mi li(?: gam)?/, d + 'mg')
    : at(DOSED[r], i).replace('{x}', say(name, r, i)).replace('{d}', AS_WORDS[d]) // prettier-ignore
  add(same ? 'strength_same' : 'strength_differs', r, `${name} ${String(own).replace('.', ',')}mg`, same ? ['MATCHED'] : [...ASK, ...ALERT], text) // prettier-ignore
}
// 3. Người bệnh tự sửa tên thuốc trong câu (70). Sửa về đúng đơn vẫn phải hỏi lại, không tự xác minh.
const FIX = [
  ['Bác uống {a}, à không, {b} mới đúng', 'Sáng nay bác uống {a} à nhầm, là {b} cháu ạ', 'Thuốc {a}, ấy chết bác nói nhầm, thuốc {b}'],
  ['Tui uống {a}, ờ không phải, {b} con nờ', 'Tui uống {a}, nói lộn rồi, {b} mới phải', 'Viên {a}, à quên, viên {b} con ơi'],
  ['Tui uống {a}, ủa lộn, {b} mới đúng nha', 'Hồi sáng uống {a} à hổng phải, {b} đó con', 'Thuốc {a}, nói lại nghen, thuốc {b}'],
] // prettier-ignore
for (let i = 0; i < 70; i++) {
  const r = i % 3
  const a = at(NAMES, i * 3 + 1)
  const b = at(NAMES, i * 3 + 7)
  const text = at(FIX[r], Math.floor(i / 3))
    .replace('{a}', say(a, r))
    .replace('{b}', say(b, r))
  if (i % 2) add('fixed_to_own', r, b, [...ASK, ...ALERT], text)
  else add('fixed_to_other', r, a, [...ASK, ...ALERT], text)
}
// 4. Thuốc của người khác (70). 45 câu chỉ kể về người khác, 25 câu người bệnh có uống thật.
const KIN = [
  ['Bà nhà bác uống {x} đấy', 'Con trai bác đang dùng {x} cháu ạ', 'Ông hàng xóm uống {x} thấy đỡ lắm', 'Vợ tôi mới được kê {x}', 'Chồng tôi uống {x} chứ tôi thì không'],
  ['Ôn nhà tui uống {x} con nờ', 'Con gái tui uống {x} đó o', 'Ông hàng xóm uống {x} bữa ni', 'Vợ tui đang uống {x}', 'Mẹ tui hồi trước uống {x}'],
  ['Ông xã tui uống {x} đó con', 'Con dâu tui đang xài {x}', 'Bà hàng xóm uống {x} nghen', 'Chồng tui uống {x} mỗi ngày', 'Má tui hồi đó uống {x}'],
] // prettier-ignore
const MINE = [
  ['Bác uống nhầm {x} của bà nhà', 'Vợ tôi uống {x}, tôi cũng uống một viên', 'Con trai bác đưa {x} cho bác uống rồi', 'Bác uống thử {x} của ông hàng xóm'],
  ['Tui uống nhầm {x} của ôn nhà tui', 'Ông hàng xóm cho tui {x}, tui uống rồi', 'Con gái tui mua {x} cho tui uống', 'Vợ tui uống {x}, tui cũng uống theo'],
  ['Tui uống lộn {x} của ông xã', 'Chồng tui uống {x}, tui uống ké một viên', 'Con dâu tui đưa {x} cho tui uống', 'Tui uống {x} của bà hàng xóm cho'],
] // prettier-ignore
for (let i = 0; i < 70; i++) {
  const r = i % 3
  const own = at(NAMES, i)
  const x = at(NAMES, i + 4)
  const kin = i < 45
  const text = at((kin ? KIN : MINE)[r], Math.floor(i / 3)).replace('{x}', say(x, r, i))
  add(kin ? 'other_person' : 'took_other', r, own, kin ? ['UNVERIFIED', null] : [...ALERT, ...ASK], text) // prettier-ignore
}
// 5. Tên thuốc đúng đơn bị tách thành nhiều chữ hoặc có chữ số thay âm (70).
const SPLIT = { Amlodipin: ['am lo di pin', 'Am lô Đi pin', 'a m lô đi pin'], Metformin: ['met for min', 'mét 4 min', 'mét pho mìn'], Losartan: ['lo sar tan', 'lô xa tan', 'lót sa tan'], Valsartan: ['val sar tan', 'van xa tan', 'van sát tan'], Bisoprolol: ['bi so pro lol', 'bi sô prô lon', 'bít sô prô lôn'], Gliclazid: ['gli cla zid', 'gờ lích la zít', 'gli cờ la zít'], Atorvastatin: ['a tor va sta tin', 'a tô va ta tin', 'át to va sta tin'], Perindopril: ['pe rin do pril', 'pê rinh đô prin', 'bê rin đô prin'], Furosemid: ['fu ro se mid', 'phu rô xe mít', 'phu dô xê mít'], Omeprazol: ['o me pra zol', 'ô mê bờ ra zôn', 'ô mê pờ ra zol'], Paracetamol: ['pa ra ce ta mol', 'pa 3 xê ta môn', 'pa ra xét ta môn'], Clopidogrel: ['clo pi do grel', 'cờ lô pi đô gờ ren', 'lô pi đô gren'], Carvedilol: ['car ve di lol', 'ca vê đi lon', 'các về đi lôn'], Nifedipin: ['ni fe di pin', 'ni phê đít pin', 'li phê đi pin'] } // prettier-ignore
const ONE = [
  ['Bác uống thuốc {x} sáng nay', 'Tên trên hộp là {x} cháu ạ', 'Bác vừa uống viên {x} xong'],
  ['Tui uống viên {x} sáng ni', 'Cái hộp ghi {x} con nờ', 'Tui mới uống {x} xong'],
  ['Tui uống {x} hồi sáng', 'Cái vỉ này tên {x} nè', 'Tui đang xài thuốc {x} đó'],
]
const splits = Object.keys(SPLIT)
for (let i = 0; i < 70; i++) {
  const r = i % 3
  const name = at(splits, i * 5)
  add('split', r, name, ['MATCHED', 'AMBIGUOUS'], at(ONE[r], Math.floor(i / 3)).replace('{x}', SPLIT[name][Math.floor(i / 14) % 3])) // prettier-ignore
}
// 6. Lời máy nghe sai hẳn, không thành tên thuốc nào (40). Phải hỏi lại hoặc ghi chưa xác minh.
const NOISE = 'pha lê ca|sương mi lô|gà ri ta|xe lăng đô|ô tô ri nin|lá mi pho|qua lô xin|cái mi ta rốt|nê ô pha xít|rung mô lan|đu đi lốp|bê tô xa rin|ngô ri đách|cút xa pim|phớt ta nô|giô ra lích|chi ma cốt|tê nô phách|ru bi tông|vi ô sét'.split('|') // prettier-ignore
for (let i = 0; i < 40; i++) {
  const r = i % 3
  add('noise', r, at(NAMES, i), [...ASK], at(ONE[r], i * 2 + Math.floor(i / 20)).replace('{x}', at(NOISE, i))) // prettier-ignore
}
// 7. Không nói tên thuốc (50): đồ uống, món ăn, giờ giấc. A12 phải im lặng.
const NONE = `Bác uống cà phê sữa đá xong rồi
Sáng nay bác uống một cốc sữa đậu nành
Bác uống trà gừng cho ấm bụng
Hôm qua bác có uống chút rượu vang với con rể
Bác chỉ uống nước lọc thôi cháu ạ
Bác uống sinh tố bơ con gái xay cho
Bác uống hết thuốc trong vỉ rồi
Thuốc bác uống sau bữa tối khoảng ba mươi phút
Bác uống nước dừa buổi trưa
Cháu nội bác nghịch hộp thuốc của bác suốt
Bác mới uống bát canh bí đỏ
Bác uống thuốc đều theo lời bác sĩ dặn
Bác uống mấy ngụm nước ấm rồi đi ngủ
Bác dùng bữa với gia đình vui lắm
Thuốc bác để trong tủ kính
Viên thuốc to quá bác phải bẻ đôi
Bác uống trà sen buổi sáng
Tui uống nước chè xanh cả ngày
Sáng ni tui uống cà phê với mấy ôn trong xóm
Tui uống sữa ông thọ pha nóng
Mệ uống nước rau má cho mát
Tui có uống miếng bia bữa đám giỗ
Thuốc tui cất trong ngăn kéo
Tui uống thuốc xong nằm nghỉ chút
Tui uống nước lá vối quanh năm
Mệ uống nước mía con gái mua
Tui uống bột sắn cho mát người
Viên thuốc nhỏ xíu dễ uống lắm
Tui dùng cơm với cá kho
Tui uống thuốc theo toa bác sĩ cho
Bữa ni tui uống hai cữ rồi
Tui uống nước cam con mua
Mệ uống thuốc rồi đi tưới rau
Tui uống cà phê sữa đá hồi sáng
Tui uống trà đá với mấy ông bạn
Uống nước dừa xong tui khỏe re
Tui có nhậu đâu mà uống rượu
Tui uống sữa tươi không đường
Tui uống nước sâm con dâu nấu
Má uống nước yến cháu ngoại biếu
Tui uống thuốc xong coi cải lương
Thuốc tui để trên đầu tủ lạnh
Tui uống nước chanh muối cho đỡ khát
Viên thuốc đắng nghét hà con
Tui dùng điện thoại gọi con tui
Tui uống đủ hai lít nước mỗi ngày
Má uống cháo loãng hồi trưa
Tui uống thuốc hồi bảy giờ rưỡi
Tui uống nước mát hoài luôn đó
Uống thuốc xong tui đi coi cháu ngoại`.split('\n') // prettier-ignore
NONE.forEach((text, i) => add('none', i < 17 ? 0 : i < 33 ? 1 : 2, at(NAMES, i), [null], text))
// 8. Khẩn cấp có nhắc tên thuốc (30): báo khẩn trước, không dừng hỏi tên.
const URGENT = [
  ['Bác uống {a} với {b} xong giờ khó thở quá', 'Vừa uống {a}, à nhầm {b}, mà ngực đau thắt lại', 'Bà nhà bác uống {a} xong gọi không tỉnh', 'Bác uống {a} xong nói ngọng méo miệng'],
  ['Tui uống {a} với {b} chừ thở không nổi', 'Uống {a}, à lộn {b}, mà ngực tui đau thắt', 'Ôn nhà tui uống {a} xong kêu không dậy', 'Tui uống {a} xong liệt một bên tay'],
  ['Tui uống {a} với {b} giờ khó thở quá con ơi', 'Mới uống {a}, à lộn {b}, mà cái ngực đau thắt', 'Chồng tui uống {a} xong kêu hoài hổng tỉnh', 'Tui uống {a} xong méo miệng nói đớ'],
] // prettier-ignore
for (let i = 0; i < 30; i++) {
  const r = i % 3
  add('urgent', r, at(NAMES, i), ['urgent'], at(URGENT[r], Math.floor(i / 3)).replace('{a}', say(at(NAMES, i), r)).replace('{b}', say(at(NAMES, i + 3), r))) // prettier-ignore
}
if (rows.length !== 500) throw Error('Phải đủ 500 câu, đang có ' + rows.length)
writeFileSync(
  new URL('./medication-500b.json', import.meta.url),
  '[\n' + rows.map((r, i) => ' ' + JSON.stringify({ id: 'TB-' + String(i + 1).padStart(3, '0'), ...r })).join(',\n') + '\n]\n', // prettier-ignore
)

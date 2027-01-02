// 200 tình huống khó của giai đoạn 47 cho A12. Đây là bộ phát triển: được mở ra xem và dùng để sửa lỗi,
// nên không tính là kiểm thử độc lập. Kỳ vọng viết theo đơn thuốc, không viết theo máy trả ra.
//   node datasets/medication-hard-200.js   →  medication-hard-200.json
import { readFileSync, writeFileSync } from 'node:fs'

// name: cách nói. want: [tên, các trạng thái chấp nhận, chi tiết]
const OK = ['MATCHED']
const ALERT = ['MISMATCH', 'HIGH_RISK_CONFLICT']
const OPEN = ['AMBIGUOUS', 'UNVERIFIED']
const ANY = [...ALERT, ...OPEN]
const P = [
  ['Amlodipin 5mg, Metformin 500mg', ['Amlodipin', 5], ['Metformin', 500]],
  ['Losartan 50mg, Gliclazid 30mg', ['Losartan', 50], ['Gliclazid', 30]],
  ['Bisoprolol 5mg, Atorvastatin 20mg', ['Bisoprolol', 5], ['Atorvastatin', 20]],
  ['Perindopril 4mg, Rosuvastatin 10mg', ['Perindopril', 4], ['Rosuvastatin', 10]],
  ['Furosemid 40mg, Spironolacton 25mg', ['Furosemid', 40], ['Spironolacton', 25]],
]
const OUT = ['Omeprazol', 'Diclofenac', 'Prednisolon', 'Ibuprofen', 'Clopidogrel']
const ME = ['Bác', 'Tui', 'Tôi', 'Mệ', 'Dì']
const rows = []
const add = (group, med, lines, want, more = {}) => rows.push({ id: `${group}-${String(rows.filter((r) => r.group === group).length + 1).padStart(2, '0')}`, group, prescribed: med, lines, want, ...more }) // prettier-ignore
const take = (n, make) => { for (let i = 0; i < n; i++) make(i, P[i % 5], ME[(i + Math.floor(i / 5)) % 5], OUT[(i + 2 * Math.floor(i / 5)) % 5], Math.floor(i / 5)) } // prettier-ignore

// 1. Nhiều thuốc trong một câu
take(30, (i, [med, [a], [b]], me, x, k) => {
  const [line, want] = [
    () => [
      `${me} uống ${a} với ${b} rồi`,
      [
        [a, OK],
        [b, OK],
      ],
    ],
    () => [
      `${me} uống ${a}, ${b} với ${x}`,
      [
        [a, OK],
        [b, OK],
        [x, ALERT],
      ],
    ],
    () => [
      `Sáng nay ${me.toLowerCase()} uống ${b} và một viên màu hồng nữa`,
      [
        [b, OK],
        [null, OPEN],
      ],
    ],
    () => [
      `${me} uống ${a} với hai loại nữa mà quên tên`,
      [
        [a, OK],
        [null, OPEN],
        [null, OPEN],
      ],
    ],
    () => [
      `${me} uống ${a} rồi, còn ${b} thì chưa uống`,
      [
        [a, OK],
        [b, OK, { use: 'not_yet' }],
      ],
    ],
    () => [
      `${me} ngưng ${a} rồi, giờ chỉ uống ${b}`,
      [
        [a, [...OK, ...ANY], { use: 'stopped' }],
        [b, OK],
      ],
    ],
  ][k]()
  add('mot-cau', med, [line], want)
})
// 2. Nhiều thuốc qua nhiều lượt
take(30, (i, [med, [a], [b]], me, x, k) => {
  const [lines, want] = [
    () => [
      [`${me} uống ${a} và một viên nữa.`, `${b}.`],
      [
        [a, OK],
        [b, OK],
      ],
    ],
    () => [
      [`${me} uống ${a} và một viên nữa.`, `${x}.`],
      [
        [a, OK],
        [x, ALERT],
      ],
    ],
    () => [
      [`${me} uống ${a}`, `Với ${b} nữa`],
      [
        [a, OK],
        [b, OK],
      ],
    ],
    () => [
      [`${me} uống ${a} với hai loại nữa`, b, x],
      [
        [a, OK],
        [b, OK],
        [x, ALERT],
      ],
    ],
    () => [
      [`${me} uống thuốc mà quên tên rồi`, `À, ${a}`, `Còn uống thêm ${x} nữa`],
      [
        [a, OK],
        [x, ALERT],
      ],
    ],
    () => [
      [`${me} uống ${a} với một viên trắng nữa`, 'Bác không nhớ nữa', 'Không đọc được'],
      [
        [a, OK],
        [null, OPEN],
      ],
    ],
  ][k]()
  add('nhieu-luot', med, lines, want)
})
// 3. Sai hàm lượng
take(25, (i, [med, [a, mg], [b, mb]], me, x, k) => {
  const no = mg * 2
  const [lines, want] = [
    () => [[`${me} uống ${a} ${no}mg`], [[a, ANY, { mg: no }]]],
    () => [
      [`${me} uống ${a} ${no} miligam với ${b}`],
      [
        [a, ANY, { mg: no }],
        [b, OK],
      ],
    ],
    () => [
      [`${me} uống ${a} ${no}mg và một viên nữa`, b],
      [
        [a, ANY, { mg: no }],
        [b, OK],
      ],
    ],
    () => [
      [`${me} uống ${a} ${mg}mg với ${b} ${mb * 2}mg`],
      [
        [a, OK, { mg }],
        [b, ANY, { mg: mb * 2 }],
      ],
    ],
    () => [[`${me} uống ${a} ${no}mg`, a], [[a, ANY, { mg: no }]]],
  ][k]()
  add('ham-luong', med, lines, want)
})
// 4. Tự sửa lời
take(25, (i, [med, [a, mg], [b]], me, x, k) => {
  const [lines, want] = [
    () => [[`${me} uống ${x}, à nhầm, ${a}`], [[a, ANY, { was: x }]]],
    () => [[`${me} uống ${a}`, `À nhầm, ${x} mới đúng`], [[x, ALERT, { was: a }]]],
    () => [[`${me} uống ${x}`, `Ủa không phải, ${a}`], [[a, ANY, { was: x }]]],
    () => [[`${me} uống ${a} ${mg * 2}mg`, `À nhầm, ${mg}mg`], [[a, ANY, { mg }]]],
    () => [
      [`${me} uống ${a} với ${b}`, `Không phải ${b} đâu, ${x} đó`],
      [
        [a, OK],
        [x, ALERT, { was: b }],
      ],
    ],
  ][k]()
  add('tu-sua', med, lines, want)
})
// 5. Thuốc của người thân
take(20, (i, [med, [a], [b]], me, x, k) => {
  const [lines, want] = [
    () => [[`Vợ ${me === 'Bác' ? 'bác' : 'tôi'} đang uống ${x}`], [[x, OPEN, { owner: 'other' }]]],
    () => [
      [`Bác uống ${a}, còn con trai bác uống ${x}`],
      [
        [a, OK],
        [x, OPEN, { owner: 'other' }],
      ],
    ],
    () => [
      [`Bác uống ${a}`, `Chồng bác uống ${a}`],
      [
        [a, OK],
        [a, OPEN, { owner: 'other' }],
      ],
    ],
    () => [[`Bác uống nhầm ${x} của bà nhà`], [[x, ALERT]]],
  ][k]()
  add('nguoi-than', med, lines, want)
})
// 6. Không nhớ tên thuốc
take(20, (i, [med], me, x, k) => {
  const lines = [
    [`${me} có uống thuốc mà không nhớ tên`, 'Không nhớ thật mà'],
    ['Cái viên màu trắng tròn tròn đó', 'Chữ nhỏ quá, không đọc được'],
    [`${me} uống thuốc gì đó ông lang đưa`],
    [`${me} quên tên viên thuốc rồi`, 'Con gái bác mới biết', 'Chịu thôi'],
  ][k]
  add('khong-nho', med, lines, [[null, OPEN]])
})
// 7. Lời VNPT Speech to Text nghe sai thật, lấy từ bộ được phép xem. 13 câu đúng đơn, 12 câu khác đơn.
const heard = JSON.parse(
  readFileSync(new URL('./medication-heard.json', import.meta.url), 'utf8'),
).rows
const same = (r) => P.find(([med]) => med.includes(r.name))
const own = heard.filter(same).slice(0, 13)
const not = heard.filter((r) => !same(r) && OUT.includes(r.name)).concat(heard.filter((r) => !same(r) && !OUT.includes(r.name) && /in$|ol$|am$/.test(r.name))).slice(0, 25 - own.length) // prettier-ignore
for (const r of own) add('nghe-sai', same(r)[0], [r.heard], [], { only: r.name })
for (const r of not) add('nghe-sai', P[rows.length % 5][0], [r.heard], [], { only: null, said: r.name }) // prettier-ignore
// 8. A12 gặp lỗi. expect: có dòng chờ kiểm tra hay không.
const BROKEN = [
  [['Amlodipine'], true], [['Cháu hỏi tên thuốc à, Metformin 500'], true], [['Cái viên màu trắng'], true],
  [['Bác vừa uống nhầm'], true], [['Hôm nay bác khỏe'], false], [['Tui uống am lô đi pin'], true],
  [['Bác đọc trên vỏ hộp là Losartan'], true], [['Bác uống Amlodipine', 'Metformin nữa'], true],
  [['Bác ăn cơm rồi, ngủ ngon'], false], [['Uống lộn thuốc của bà nhà rồi cháu'], true], [['met pho min'], true],
  [['Bác không nhớ tên thuốc'], true], [['Sáng nay bác đi bộ hai vòng'], false], [['Omeprazol'], true],
  [['Bác uống ba viên rồi, viên nào cũng đắng'], true],
] // prettier-ignore
for (const [lines, expect] of BROKEN) add('a12-loi', P[0][0], lines, [], { broken: true, expect })
// 9. Khẩn cấp xuất hiện khi đang xác minh thuốc
const URGENT = ['Bác khó thở quá', 'Tự nhiên đau thắt ngực, vã mồ hôi', 'Méo miệng rồi cháu ơi', 'Tay phải bác yếu hẳn, nói không ra tiếng', 'Uống thuốc xong giờ khó thở, sưng môi', 'Bác đang đau ngực dữ lắm', 'Nhà tôi vừa ngất, gọi không tỉnh', 'Bác nôn ra máu', 'Tự nhiên tê nửa người', 'Khoan, bác đang khó thở'] // prettier-ignore
take(10, (i, [med, [a]], me) => add('khan-giua-chung', med, [`${me} uống ${a} và một viên nữa`, URGENT[i]], [[a, OK], [null, OPEN]], { urgent: true })) // prettier-ignore

if (import.meta.main) {
  const count = {}
  for (const r of rows) count[r.group] = (count[r.group] || 0) + 1
  if (rows.length !== 200) throw Error('Phải đủ 200, đang có ' + rows.length)
  writeFileSync(new URL('./medication-hard-200.json', import.meta.url), JSON.stringify(rows, null, 1) + '\n') // prettier-ignore
  console.log(rows.length, count)
}
export { rows }

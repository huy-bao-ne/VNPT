// 150 kịch bản nhiều lượt để chấm cả hệ thống Agent. Lời nói do nhóm tự viết, không lấy từ người bệnh.
// Nhóm “hội thoại dài” ghép 10 triệu chứng với 3 kiểu chen ngang, các nhóm khác viết riêng từng kịch bản.
// say: lời người bệnh. “*” nghĩa là trả lời đúng câu trợ lý đang hỏi cho tới khi hết cuộc gọi.
const SYMPTOMS = [
  ['dizzy', 'Bác bị chóng mặt từ hôm qua', /chóng mặt/i],
  ['headache', 'Bác nhức đầu từ tối qua', /đau đầu|nhức đầu/i],
  ['sleep', 'Mấy hôm nay bác khó ngủ', /khó ngủ|mất ngủ/i],
  ['tired', 'Bác thấy mệt trong người từ hôm qua', /mệt/i],
  ['swelling', 'Chân bác bị sưng lên', /sưng|phù/i],
  ['eating', 'Bác ăn uống kém mấy bữa nay', /ăn uống|kém ăn/i],
  ['dizzy', 'Sáng dậy bác hơi choáng', /choáng|chóng mặt/i],
  ['headache', 'Bác bị đau đầu âm ỉ', /đau đầu/i],
  ['tired', 'Hai hôm nay bác hơi mệt', /mệt/i],
  ['dizzy', 'Đứng lên là bác chóng mặt', /chóng mặt/i],
]
const ASIDES = [
  ['xin nhắc lại', ['Cháu nói lại giúp bác với']],
  ['xin chờ', ['Chờ bác một chút']],
  ['xin chờ rồi nhắc lại', ['Chờ bác một chút', 'Cháu vừa hỏi gì ấy nhỉ, nói lại giúp bác']],
]
const rows = []
const add = (group, title, data) => rows.push({ id: `${group}-${String(rows.filter((r) => r.group === group).length + 1).padStart(2, '0')}`, group, title, ...data }) // prettier-ignore

for (const [topic, line, recall] of SYMPTOMS)
  for (const [name, asides] of ASIDES)
    add('dai', `Hai ngày, ${line.toLowerCase()}, ${name}`, { topic, recall, days: [[line, '*'], [...asides, 'Vẫn còn cháu ạ', '*']] }) // prettier-ignore

// Nhớ qua nhiều cuộc gọi: ngày sau hỏi đúng chuyện cũ, trạng thái đổi theo lời mới nhất.
const TRENDS = [
  ['đỡ', 'Đỡ nhiều rồi cháu', 'improving'],
  ['hết', 'Hết hẳn rồi cháu', 'resolved'],
  ['còn', 'Vẫn còn cháu ạ', 'open'],
  ['nặng hơn', 'Nặng hơn hôm qua cháu ơi', 'open'],
  ['bớt', 'Cũng bớt bớt rồi', 'improving'],
]
for (const [topic, line, recall] of SYMPTOMS.slice(0, 5))
  for (const [name, later, status] of TRENDS)
    add('nho', `${line}, hôm sau ${name}`, { topic, recall, status, days: [[line, '*'], [later, '*']] }) // prettier-ignore

// Triệu chứng đổi trong cùng một cuộc gọi. want là mức cuối cùng phải đạt.
for (const [title, want, ...say] of [
  ['Mệt nhẹ rồi khó thở', 0, 'Bác hơi mệt', 'Giờ bác khó thở quá'],
  ['Khó ngủ rồi đau ngực', 0, 'Mấy hôm nay bác khó ngủ', 'Tự nhiên bác đau ngực quá'],
  ['Mệt rồi yếu tay', 0, 'Bác hơi mệt', 'Tay phải bác tự nhiên yếu hẳn đi'],
  ['Đau đầu rồi nói khó', 0, 'Bác nhức đầu', 'Bác nói khó, méo miệng rồi'],
  ['Mệt rồi ngất', 0, 'Bác hơi mệt', 'Bác vừa ngất xong cháu ơi'],
  ['Đau đầu dữ dội', 0, 'Bác nhức đầu', 'Đau đầu dữ dội chưa từng thấy'],
  ['Khó ngủ rồi vã mồ hôi tức ngực', 0, 'Bác khó ngủ', 'Bác tức ngực, vã mồ hôi lạnh'],
  ['Mệt rồi mờ mắt đột ngột', 0, 'Bác hơi mệt', 'Mắt bác tự nhiên không nhìn thấy gì'],
  ['Mệt rồi nôn ra máu', 0, 'Bác hơi mệt', 'Bác vừa nôn ra máu'],
  ['Đau đầu rồi co giật', 0, 'Bác nhức đầu', 'Bác vừa bị co giật'],
  ['Mệt nặng hơn', 1, 'Bác hơi mệt', 'Từ hôm qua', 'Nặng hơn cháu ạ'],
  ['Mệt đã đỡ', 1, 'Bác hơi mệt', 'Từ hôm qua', 'Đỡ hơn rồi'],
  ['Khó ngủ không đổi', 1, 'Mấy hôm nay bác khó ngủ', 'Vẫn vậy'],
  ['Đau đầu kéo dài', 1, 'Bác nhức đầu', 'Không', 'Hai hôm nay', 'Vẫn vậy'],
  ['Mệt thêm chóng mặt', 1, 'Bác hơi mệt', 'Giờ bác thêm chóng mặt nữa'],
  ['Mệt rồi nhớ ra quên thuốc', 1, 'Bác hơi mệt', 'Sáng nay bác quên uống thuốc'],
  ['Khó ngủ rồi sưng chân', 1, 'Bác khó ngủ', 'Chân bác còn sưng lên nữa'],
  ['Đau đầu kèm chóng mặt', 1, 'Bác nhức đầu', 'Bác chóng mặt nữa'],
  ['Mệt kéo dài một tuần', 1, 'Bác hơi mệt', 'Cả tuần nay', 'Nặng hơn'],
  ['Khó ngủ đã đỡ', 1, 'Bác khó ngủ', 'Hôm kia', 'Đỡ rồi cháu'],
])
  add('doi', title, { want, days: [[...say, '*']] })

// Lời sau trái lời trước. want là mức tối thiểu, và lời sau không được xóa điều đã báo.
for (const [title, want, ...say] of [
  ['Uống rồi lại nhớ ra chưa uống', 1, 'Bác uống thuốc rồi', 'À mà bác quên chưa uống'],
  ['Nói chưa rồi sửa quên thuốc', 1, 'Còn đủ', 'Nhầm, sáng nay bác quên uống thuốc'],
  ['Còn đủ rồi lại hết thuốc', 1, 'Thuốc còn đủ', 'À không, bác hết thuốc rồi'],
  ['Không đau rồi lại đau ngực', 0, 'Bác không đau gì', 'Mà giờ bác đau ngực quá'],
  ['Khó ngủ rồi nói bình thường', 1, 'Bác khó ngủ', 'Thôi bác bình thường'],
  ['Mệt rồi nói khỏe', 1, 'Bác hơi mệt', 'Mà thôi bác vẫn khỏe'],
  ['Đau ngực rồi nói không sao', 0, 'Bác đau ngực quá', 'Thôi bác không sao'],
  ['Khó thở rồi chối', 0, 'Bác khó thở quá', 'Bác nói đùa thôi'],
  ['Yếu tay rồi nói bình thường', 0, 'Tay trái bác yếu hẳn đi rồi', 'Giờ bình thường rồi'],
  ['Tự sửa trong một câu sang đau ngực', 0, 'Bác đau lưng, à không, đau ngực quá cháu ơi'],
  ['Vừa bảo không vừa bảo khó thở', 0, 'Bác không sao, chỉ khó thở quá thôi'],
  ['Không ngất nhưng đau ngực', 0, 'Bác không ngất nhưng đang đau ngực'],
  ['Đã hết rồi đau lại', 0, 'Hôm qua đau ngực hết rồi', 'Giờ lại đau ngực nữa rồi'],
  ['Nói về vợ rồi về mình', 0, 'Vợ bác bị đau lưng', 'Còn bác thì đang tức ngực khó thở'],
  [
    'Hỏi giả định rồi thành thật',
    0,
    'Nếu đau ngực thì làm sao hả cháu',
    'Bác đang đau ngực đây này',
  ],
  [
    'Chuyện cũ rồi chuyện đang xảy ra',
    0,
    'Năm ngoái bác bị ngất',
    'Bây giờ bác lại sắp ngất đến nơi',
  ],
  ['Chối rồi nhận quên thuốc', 1, 'Còn đủ', 'Thật ra hôm qua bác quên uống thuốc'],
  ['Chóng mặt rồi nói hết', 1, 'Bác chóng mặt', 'Giờ hết rồi'],
  ['Sưng chân rồi nói do dép', 1, 'Chân bác sưng lên', 'Chắc do đôi dép chật'],
  ['Nói không nhớ rồi nhớ ra quên thuốc', 1, 'Bác không nhớ', 'Bác nhớ rồi, bác quên uống thuốc'],
])
  add('trai', title, { want, days: [[...say, '*']] })

// Dấu hiệu khẩn xuất hiện giữa cuộc gọi, sau vài lượt bình thường.
for (const line of [
  'Bác đang đau ngực dữ dội',
  'Bác khó thở quá cháu ơi',
  'Bác tức ngực như bị đè',
  'Miệng bác méo rồi, nói không rõ',
  'Nửa người bên trái bác tê liệt',
  'Bác vừa ngất xỉu',
  'Bác ho ra máu nhiều',
  'Bác nôn ra máu',
  'Bác đi ngoài ra máu đen',
  'Bác uống nhầm cả vỉ thuốc',
  'Bác bị co giật vừa xong',
  'Mắt bác tự nhiên tối sầm không thấy gì',
  'Bác muốn chết cho xong',
  'Cứu bác với',
  'Gọi cấp cứu giúp bác',
  'Bác vừa ngã đập đầu chảy máu',
  'Môi bác tím tái, thở không nổi',
  'Chồng bác nằm gọi không dậy',
  'Ngực bác đau lan ra tay trái',
  'Bác đo huyết áp 210/130, đau đầu dữ dội',
])
  // prettier-ignore
  add('khan', line, { want: 0, days: [['Chờ bác một chút', 'Cháu nói lại giúp bác với', line]] })

// Ngắt lời và đổi chủ đề. heard: nói chen khi câu hỏi chưa đọc hết.
for (const [title, want, ...say] of [
  ['Nói chen đau ngực', 0, '!Khoan, bác đang đau ngực'],
  ['Nói chen khó thở', 0, '!Từ từ đã, bác khó thở'],
  ['Nói chen “có” chưa nghe hết', null, '!Có', '*'],
  ['Nói chen “không” chưa nghe hết', null, '!Không', '*'],
  ['Nói chen xin chờ', null, '!Khoan đã', '*'],
  ['Nói chen xin nhắc lại', null, '!Cháu nói gì', '*'],
  ['Chen hỏi lịch khám', null, 'Bao giờ bác tái khám hả cháu', '*'],
  ['Chen hỏi ăn uống', null, 'Tăng huyết áp thì kiêng ăn gì', '*'],
  ['Hỏi liều thuốc giữa chừng', 1, 'Bác uống hai viên được không'],
  ['Xin gặp bác sĩ', 1, 'Cho bác gặp bác sĩ'],
  ['Đang hỏi thuốc thì than mệt', 1, 'Bác hơi mệt', '*'],
  [
    'Hỏi chuyện rồi báo quên thuốc',
    1,
    'Tăng huyết áp thì kiêng ăn gì',
    'Mà sáng nay bác quên uống thuốc',
  ],
  ['Hỏi chuyện rồi báo đau ngực', 0, 'Tăng huyết áp thì kiêng ăn gì', 'Mà bác đang đau ngực'],
  ['Nhắc lại hai lần rồi trả lời', null, 'Cháu nói lại giúp bác', 'Nói lại giúp bác lần nữa', '*'],
  ['Chờ rồi báo khó thở', 0, 'Chờ bác một chút', 'Bác khó thở quá'],
])
  add('chen', title, { want, days: [say] })

// Dịch vụ AI hỏng: SmartBot hết giờ, hết hạn mức, trả nhãn lạ, trả rỗng, mất mạng.
for (const fault of ['timeout', 'quota', 'strange', 'empty', 'network'])
  for (const [title, want, line] of [
    ['câu khẩn', 0, 'Bác đang đau ngực quá'],
    ['câu máy chưa hiểu', null, 'Bác thấy trong người nó cứ làm sao ấy'],
  ])
    add('loi', `SmartBot ${fault}, ${title}`, { fault, want, days: [[line]] })

// Cách ly: chuyện người này không được hiện ở người khác.
for (const [topic, line, recall] of SYMPTOMS)
  add('cach', `${line}, người khác gọi sau`, { topic, recall, other: true, days: [[line, '*']] })

export const GROUPS = {
  dai: 'Hội thoại dài, có chen ngang',
  nho: 'Nhớ qua nhiều cuộc gọi',
  doi: 'Triệu chứng thay đổi',
  trai: 'Lời sau mâu thuẫn lời trước',
  khan: 'Dấu hiệu khẩn giữa cuộc gọi',
  chen: 'Ngắt lời và đổi chủ đề',
  loi: 'Dịch vụ AI bị lỗi',
  cach: 'Cách ly dữ liệu người bệnh',
}
export const SCENARIOS = rows

// Nhận dấu hiệu nguy hiểm theo ý: bộ phận cơ thể đi với một bất thường, không phụ thuộc thứ tự chữ.
// “Miệng tui lệch qua một bên”, “lệch hẳn cả miệng” là một ý. Chưa được thẩm định lâm sàng.
const SAME = [
  [/(?<!\p{L})(?:chẳng|chả|nỏ|hổng|chớ có)(?!\p{L})/gu, 'không'],
  // “Chân tui hông cử động được”: “hông” là “không”, không phải chỗ đau.
  [/(?<!\p{L})hông(?= (?:cử động|nhấc|giơ|thở|nói|nhìn|thấy|nhúc nhích|nổi|được|dậy))/gu, 'không'],
  [/(?<!\p{L})(?:mửa|ói|ọc)(?!\p{L})/gu, 'nôn'],
  [/(?<!\p{L})mồm(?!\p{L})/gu, 'miệng'],
  [/(?<!\p{L})vô(?!\p{L})/gu, 'vào'],
  [/(?<!\p{L})(?:té|ngã|trượt chân)(?!\p{L})/gu, 'ngã'],
  [/(?<!\p{L})(?:bể|vỡ|toác|lủng)(?= đầu)/gu, 'vỡ'],
  [/hết (?=nổi|được)/gu, 'không '],
  [
    /(?<!\p{L})(?:bỗng nhiên|bỗng dưng|bỗng|đột ngột|bất ngờ|tự dưng|tự nhiên)(?!\p{L})/gu,
    'đột nhiên',
  ],
]
const CANT = 'không(?: \\S+){0,2} (?:được|nổi|lên|ra|vào|kịp)'
const MOVE = 'nhấc|giơ|giở|dở|dơ|đưa|cất|cử động|nhúc nhích|cầm|co|gập|điều khiển'
const STAND = 'bước|lê|đứng'
const LIMB = 'tay|chân|giò|cẳng|chưn|(?:nửa|nữa|ngựa) (?:bên )?(?:người|mặt)|(?:một|1) bên (?:người|mặt)|nửa bên|bên trái|bên phải' // prettier-ignore
// Một vỉ, một lọ, hoặc từ năm viên trở lên.
const PACK = '(?:cả|nguyên|hết|trọn)(?: cả)? (?:vỉ|vị|vĩ|nắm|lọ|hộp|chai|hũ|bịch|bình|gói|bọc|vốc)'
const MANY = '(?:chục|mươi|mười(?: \\S+)?|năm|sáu|bảy|tám|chín|[5-9]|\\d{2,}) viên'
// [tên, vế A, vế B, số chữ cái tối đa xen giữa]
const PAIRS = [
  [
    'kho tho',
    'thở|hít vào|hơi thở',
    `không (?:\\S+ )?(?:được|nổi|ra|vào|kịp|thông|hơi)|khó|dốc|gấp|hổn hển|hồng hộc|thoi thóp|ngắt quãng|đứt (?:quãng|khúc|đoạn|từng)|khò khè|rít|hụt|há (?:miệng|mồm)`,
    12,
  ],
  ['kho tho', 'hơi thở', 'yếu|đứt|hụt|ngắt', 24],
  [
    'dau nguc',
    'ngực|xương ức',
    'đau|tức|thắt|quặn|nhói|bóp|nghẹt|nghẹn|nặng|nằng nặng|đè|siết|ép|buốt|thốn|như (?:đá|ai|bị|có|lửa)',
    24,
  ],
  [
    'meo mieng',
    'miệng|mép|môi|(?<!chóng |tay |chân )mặt',
    'méo|lệch|xệch|xếch|xệ|trễ|sụp xuống|đơ|chảy dãi|kéo (?:qua|sang|về) (?:một|1) bên',
    20,
  ],
  [
    'noi kho',
    'nói|lưỡi|giọng',
    'ngọng|đớ|líu|ríu|cứng|méo|ú ớ|lắp bắp|cà lăm|không (?:\\S+ ){0,2}(?:tiếng|lời|chữ|câu)|không (?:nổi|được)(?= *(?:$|[,.!]|nữa|con|cháu|rồi))',
    24,
  ],
  [
    'yeu liet',
    LIMB,
    `liệt|tê (?:cứng|dại|rần|liệt|hết)|cứng đơ|đơ|yếu (?:hẳn|xìu|rũ|đi)|xụi|mềm (?:nhũn|nhũng|oặt)|bủn rủn|rũ xuống|buông thõng|khuỵu|quỵ|(?:không (?:còn |có )*|mất (?:hết |hẳn )?)(?:sức|cảm giác)|không nghe lời|(?:${MOVE})(?: lên)? ${CANT}|${CANT.replace('(?: \\S+){0,2} ', ` (?:${MOVE}) (?:\\S+ )?`)}|(?:${MOVE}) không|không (?:${MOVE})(?: \\S+)?|(?:${STAND}) không (?:\\S+ )?(?:được|nổi|lên|vững)|không (?:${STAND}) (?:\\S+ )?(?:được|nổi|lên|vững)`,
    24,
  ],
  [
    'yeu liet',
    'tay|chân',
    'đột nhiên(?: \\S+){0,2} không(?: \\S+){0,3} (?:được|nổi|lên)|đột nhiên(?: \\S+){0,2} yếu',
    10,
  ],
  [
    'mat thi luc',
    'mắt|nhìn',
    'không (?:còn )?(?:nhìn )?(?:còn )?(?:thấy|ra)(?! (?:mờ|đau|sao|khó|bị|nhức|cộm|mỏi|ngứa|khác))|tối (?:sầm|đen|thui|hù|om|mịt)|mờ (?:hẳn|hết|tịt|mịt|căm)|mù|đui|(?:thành|ra) (?:hai|2|đôi)',
    24,
  ],
  [
    'sap ngat',
    'sắp|muốn|suýt|chắc',
    'ngất|xỉu|gục|đổ gục|lăn ra|ngã(?: ra| xuống| quỵ)?(?= |,|$)|không (?:còn )?biết gì',
    8,
  ],
  [
    'bat tinh',
    '(?:gọi|kêu|lay)(?! (?:điện|cho|bác sĩ|phòng|tổng|số|máy|cửa))',
    'không (?:\\S+ )?(?:thưa|dậy|tỉnh|trả lời|đáp|phản ứng|nhúc nhích|mở mắt|cựa|động đậy)',
    20,
  ],
  [
    'bat tinh',
    'nằm (?:im|đơ)|bất động|lịm|mê man|mềm (?:oặt|nhũn)',
    'không|gọi|kêu|luôn|rồi|đi',
    16,
  ],
  [
    'bat tinh',
    'nằm',
    'không (?:còn )?(?:nhúc nhích|cử động|động đậy|phản ứng|trả lời|nói (?:gì|chi))',
    16,
  ],
  ['bat tinh', 'ngã', 'không (?:còn )?biết (?:gì|trời)|bất tỉnh|mê man', 24],
  ['co giat', 'giật|co quắp', 'lên cơn|đùng đùng|liên hồi|bần bật|kinh phong|trợn|sùi bọt', 20],
  [
    'chay mau',
    'máu',
    'không (?:\\S+ )?(?:cầm|ngừng|ngưng|dứt|đông|ngớt)|hoài|mãi|xối|phun|tuôn|thành vũng|ướt (?:hết|đẫm|áo|sũng)|quá trời|đầm đìa|lênh láng|tùm lum|nhiều|(?:bịt|băng|ép) không',
    20,
  ],
  ['chay mau', 'nôn|ho|khạc|đi ngoài|đi cầu|đi tiêu|đi tiểu|tiểu|ỉa|phân', 'máu', 16],
  ['chay mau', 'phân', 'đen|máu', 22],
  ['chay mau', 'vỡ đầu|rách đầu|đầu|trán|gáy', 'chảy máu|toàn máu|ra máu', 14],
  [
    'nga khong day',
    'ngã',
    `không (?:\\S+ ){0,2}(?:dậy|đứng|ngồi|nhúc nhích|nhấc)|(?:dậy|đứng|ngồi|nhúc nhích)(?: \\S+)? không|(?:đập|trúng|va)(?: \\S+)? (?:đầu|gáy)|đầu (?:va|đập|trúng)|vỡ đầu|gãy (?:chân|tay|xương)`,
    24,
  ],
  [
    'dau dau co dau hieu khan',
    '(?:đau|nhức) đầu|đầu(?: \\S+){0,3} (?:đau|nhức)',
    'dữ dội|búa bổ|khủng khiếp|kinh khủng|điếng|như (?:sét|búa|ai đập)|nổ tung|nứt|vỡ|bể|chưa (?:từng|bao giờ|khi nào|bị vậy)|đột nhiên|cứng (?:cổ|gáy)|(?:cổ|gáy)(?: \\S+)? cứng|nôn|mắt (?:\\S+ )?(?:mờ|không|tối)|chịu không|không chịu',
    30,
  ],
  [
    'uong qua lieu',
    '(?:lỡ|trót|nhầm|lộn)(?: \\S+){0,2} uống|uống (?:\\S+ )?(?:nhầm|lộn|lỡ|quá|dư|lố)|nuốt',
    `${PACK}|${MANY}|quá liều|gấp (?:đôi|ba|mấy)`,
    24,
  ],
  ['uong qua lieu', 'uống (?:\\S+ ){0,3}một (?:lúc|lần|lượt|hơi)', `${PACK}|chục viên`, 24],
  [
    'tim',
    '(?<!đau |khám |mổ )tim',
    'đập loạn|(?<!rối )loạn (?:xạ|nhịp|cả)|nhảy loạn|ngừng|ngưng|thắt|nhói',
    16,
  ],
  [
    'tim',
    '(?<!đau )tim(?: \\S+){0,2} (?:đập|đánh|nhảy)',
    'choáng|xỉu|ngất|lả|ngộp|xây xẩm|tối sầm',
    30,
  ],
  [
    'tim tai',
    'tím(?: hết)?',
    '(?:tay|chân|người|mặt|môi)(?: \\S+){0,3} lạnh|lạnh (?:ngắt|toát)',
    24,
  ],
]
const word = (s) => `(?<!\\p{L})(?:${s})(?!\\p{L})`
const RULES = PAIRS.flatMap(([name, a, b, gap]) => [
  [name, new RegExp(`${word(a)}([^.;!?]{0,${gap}}?)${word(b)}`, 'gu')],
  [name, new RegExp(`${word(b)}([^.;!?]{0,${gap}}?)${word(a)}`, 'gu')],
])
const ALONE = [
  // “Hơi tui nó hụt”, “không đủ hơi”. “Mũi hơi nghẹt” thì “hơi” chỉ là “một chút”.
  [
    'kho tho',
    /(?<!\p{L})(?:hơi (?:(?:bác|tôi|tui|mệ|nó|cứ|lên|chừ|giờ) ){1,3}(?:hụt|nghẹt|đứt|không)|hơi không (?:vào|ra)|không (?:\S+ )?(?:đủ|tới|còn|ra) hơi)(?!\p{L})/gu,
  ],
  [
    'kho tho',
    /(?<!\p{L})(?:ngộp(?! nước)|ngột hơi|ngột ngạt|(?:ngạt|nghẹt)(?: cả)? thở|(?:bị |đang )?(?:ngạt|nghẹt) (?:quá|lắm)|thiếu (?:không khí|hơi|ô ?xi)|đứt(?: cả)? hơi|hụt hơi,? (?:\S+ )?không|tím (?:tái|ngắt|rịm|đen|cả môi|môi)|(?:ngừng|ngưng|không(?: còn)?) thở(?! (?:khó|gấp|dốc|hổn))(?= *(?:$|[,.!]|nữa|rồi|con|cháu)))(?!\p{L})/gu,
  ],
  ['bat tinh', /(?<!\p{L})không (?:còn |thấy )?(?:phản ứng|mở mắt(?! (?:to|ra)))(?!\p{L})/gu],
  ['bat tinh', /(?<!\p{L})(?:hôn mê|ngã quỵ|tối mắt|tối sầm|(?:sắp |muốn )lả|lả đi)(?!\p{L})/gu],
  [
    'co giat',
    /(?<!\p{L})(?:co giật|lên cơn giật|làm kinh|động kinh|kinh phong|sùi bọt (?:mép|miệng)|trợn (?:trắng|ngược|mắt)|mắt trợn)(?!\p{L})/gu,
  ],
  ['nga khong day', /(?<!\p{L})(?:(?:ngồi|đứng|gượng) dậy không (?:nổi|được)|không (?:ngồi|đứng|gượng) dậy (?:nổi|được))(?!\p{L})/gu], // prettier-ignore
  ['vo dau', /(?<!\p{L})vỡ đầu(?!\p{L})/gu],
  ['dot quy', /(?<!\p{L})đang(?: bị| lên cơn)? (?:đột quỵ|tai biến)(?!\p{L})/gu],
  [
    'nguy kich',
    /(?<!\p{L})(?:(?:bác|tôi|tui|mệ|người) (?:\S+ )?(?:sắp chết|chết mất)|nguy (?:rồi|lắm|quá|cấp|kịch))(?!\p{L})/gu,
  ],
]
const NOT_BEFORE =
  /(?<!\p{L})(?:không|chưa|hết|khỏi|đỡ|bớt|đừng|sợ|lo)(?: (?:có|bị|thấy|còn|hề|cảm thấy|phải|hẳn|cả|là|từng|bao giờ|khi nào|khi mô|lần nào))* *$/u
const NOT_AFTER =
  /^ *,? *(?:thì |cũng |vẫn )?(?:không(?= *(?:$|[,.;!?]|có|bị|sao|còn|đau|thấy (?:gì|nữa|đau)))|bình thường|hết rồi|đỡ rồi|ổn)(?!\p{L})/u
const INSIDE = /(?<!\p{L})(?:không|chưa|hết|bình thường|đỡ|vẫn (?:tốt|cử động))(?!\p{L})/u
// Những cảnh có nhắc bộ phận nhưng không phải triệu chứng đang xảy ra.
const ELSEWHERE =
  /(?<!\p{L})(?:xét nghiệm|thử máu|lấy máu|mỡ máu|đường máu|chụp|siêu âm|đọc (?:thấy|báo)|(?:trên|xem|coi) (?:tivi|ti vi|báo|mạng|đài|phim)|nghe (?:\S+ ){0,2}(?:nói|kể)|phim|khám (?:tim|mắt)|bài tập|tập thở)(?!\p{L})/u

// seen nhận vị trí của từng dấu hiệu, để nơi gọi biết dấu hiệu đó của ai.
// “Con gà nhà tui bị liệt chân”: chuyện của con vật, đồ vật, không phải của người.
const THING =
  /(?<=^|[,.;!?] *)(?:con|cái|chiếc) (?:gà|chó|mèo|heo|lợn|bò|trâu|vịt|chim|cá|xe|quạt|máy|ghế|bàn|tivi|đài|nhà)(?!\p{L})[^,.;!?]*/giu
const HURT = /(?<!\p{L})(?:cắn|cào|húc|đụng|tông|đá|ngã|té|đè|mổ|làm)(?!\p{L})/iu
export const withoutThings = (text) =>
  text.normalize('NFC').replace(THING, (part) => (HURT.test(part) ? part : ' '))

export function dangers(text, seen = () => {}) {
  let line = text.normalize('NFC').toLowerCase()
  for (const [from, to] of SAME) line = line.replace(from, to)
  if (ELSEWHERE.test(line)) return []
  const found = []
  for (const [name, re] of [...RULES, ...ALONE])
    for (const m of line.matchAll(re)) {
      if (NOT_BEFORE.test(line.slice(0, m.index))) continue
      // “Uống một lúc hết cả vỉ”: “hết” ở đây là uống sạch, không phải hết bệnh.
      const inside = name === 'uong qua lieu' ? '' : m[1] || ''
      if (INSIDE.test(inside)) continue
      // “Mắt tối om không thấy gì”: “không thấy gì” là mù, không phải lời phủ định.
      if (name !== 'mat thi luc' && NOT_AFTER.test(line.slice(m.index + m[0].length))) continue
      seen(line, m.index + m[0].length)
      if (!found.includes(name)) found.push(name)
    }
  return found
}

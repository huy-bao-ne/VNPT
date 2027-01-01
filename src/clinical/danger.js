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
// [tên, vế A, vế B, số chữ cái tối đa xen giữa]
const PAIRS = [
  [
    'kho tho',
    'thở|hít vào|hơi thở',
    `không (?:\\S+ )?(?:được|nổi|ra|vào|kịp|thông)|khó|dốc|gấp|hổn hển|hồng hộc|thoi thóp|ngắt quãng`,
    10,
  ],
  [
    'dau nguc',
    'ngực|xương ức',
    'đau|tức|thắt|nhói|bóp|nghẹt|nghẹn|nặng|đè|siết|ép|buốt|như (?:đá|ai|bị)',
    24,
  ],
  ['meo mieng', 'miệng|khóe miệng|(?<!chóng )mặt', 'méo|lệch|xệch|xệ|sụp xuống', 20],
  [
    'noi kho',
    'nói|lưỡi|giọng',
    'ngọng|đớ|líu|ríu|cứng|không (?:ra|thành) (?:tiếng|lời|chữ|câu)|lắp bắp',
    24,
  ],
  [
    'yeu liet',
    'tay|chân|nửa người|một bên người|nửa bên|bên trái|bên phải',
    `liệt|tê cứng|tê dại|cứng đơ|yếu (?:hẳn|xìu|rũ)|xụi|(?:nhấc|giơ|đưa|cất|cử động|nhúc nhích|cầm|co|gập|điều khiển)(?: lên)? ${CANT}|${CANT.replace('(?: \\S+){0,2} ', ' (?:nhấc|giơ|cử động|nhúc nhích|cầm|co|gập|điều khiển)(?: \\S+)? ')}|(?:nhấc|giơ|cử động|nhúc nhích) không`,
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
    'mắt',
    'không (?:nhìn )?(?:thấy|còn thấy)(?! (?:mờ|đau|sao|khó|bị|nhức|cộm|mỏi|ngứa|khác))|tối sầm|mờ (?:hẳn|hết)|mù',
    24,
  ],
  ['sap ngat', 'sắp|muốn|suýt', 'ngất|xỉu|ngã(?: ra| xuống| quỵ)?(?= |,|$)', 6],
  [
    'bat tinh',
    '(?:gọi|kêu|lay)(?! (?:điện|cho|bác sĩ|phòng|tổng|số|máy))',
    'không (?:\\S+ )?(?:thưa|dậy|tỉnh|trả lời|đáp|phản ứng|nhúc nhích)',
    20,
  ],
  ['bat tinh', 'nằm im|bất động|lịm|mê man', 'không|gọi|kêu|luôn|rồi|đi', 16],
  [
    'chay mau',
    'máu',
    'không (?:\\S+ )?(?:cầm|ngừng|ngưng|dứt|đông)|hoài|mãi|xối|phun|quá trời|đầm đìa|lênh láng|nhiều',
    16,
  ],
  ['chay mau', 'nôn|ho|khạc|đi ngoài|đi cầu|đi tiêu|đi tiểu|tiểu|ỉa', 'máu', 12],
  ['chay mau', 'vỡ đầu|rách đầu|đầu', 'chảy máu|toàn máu|ra máu', 10],
  [
    'nga khong day',
    'ngã',
    'không (?:\\S+ ){0,2}(?:dậy|đứng|ngồi|nhúc nhích)|(?:dậy|đứng|ngồi)(?: \\S+)? không|đập đầu|vỡ đầu',
    24,
  ],
  [
    'dau dau co dau hieu khan',
    '(?:đau|nhức) đầu|đầu(?: \\S+){0,2} (?:đau|nhức)',
    'dữ dội|búa bổ|khủng khiếp|chưa từng|đột nhiên|cứng (?:cổ|gáy)|(?:cổ|gáy)(?: \\S+)? cứng|nôn vọt|chịu không|không chịu',
    26,
  ],
  [
    'uong qua lieu',
    '(?:lỡ|trót)(?: \\S+)? uống|uống (?:\\S+ )?(?:nhầm|lộn|quá liều|một lúc|một lần)',
    '(?:cả|nguyên) (?:vỉ|nắm|lọ|hộp|chai|hũ)|chục viên|quá liều',
    24,
  ],
  ['tim', '(?<!đau )tim', 'đập loạn|loạn xạ|ngừng|thắt|nhói', 16],
]
const word = (s) => `(?<!\\p{L})(?:${s})(?!\\p{L})`
const RULES = PAIRS.flatMap(([name, a, b, gap]) => [
  [name, new RegExp(`${word(a)}([^.;!?]{0,${gap}}?)${word(b)}`, 'gu')],
  [name, new RegExp(`${word(b)}([^.;!?]{0,${gap}}?)${word(a)}`, 'gu')],
])
const ALONE = [
  [
    'kho tho',
    /(?<!\p{L})(?:ngộp thở|ngạt thở|nghẹt thở|đứt hơi|hụt hơi,? (?:\S+ )?không|tím (?:tái|cả môi|môi))(?!\p{L})/gu,
  ],
  ['bat tinh', /(?<!\p{L})(?:hôn mê|ngã quỵ|tối mắt|tối sầm)(?!\p{L})/gu],
  ['vo dau', /(?<!\p{L})vỡ đầu(?!\p{L})/gu],
]
const NOT_BEFORE =
  /(?<!\p{L})(?:không|chưa|hết|khỏi|đỡ|bớt|đừng|sợ|lo)(?: (?:có|bị|thấy|còn|hề|cảm thấy|phải|hẳn|cả|là))* *$/u
const NOT_AFTER =
  /^ *,? *(?:thì |cũng |vẫn )?(?:không(?= *(?:$|[,.;!?]|có|bị|sao|còn|đau|thấy (?:gì|nữa|đau)))|bình thường|hết rồi|đỡ rồi|ổn)(?!\p{L})/u
const INSIDE = /(?<!\p{L})(?:không|chưa|hết|bình thường|đỡ|vẫn (?:tốt|cử động))(?!\p{L})/u
// Những cảnh có nhắc bộ phận nhưng không phải triệu chứng đang xảy ra.
const ELSEWHERE =
  /(?<!\p{L})(?:xét nghiệm|thử máu|lấy máu|mỡ máu|đường máu|chụp|siêu âm|đọc (?:thấy|báo)|trên (?:tivi|báo|mạng)|nghe nói|phim|bài tập|tập thở)(?!\p{L})/u

// seen nhận vị trí của từng dấu hiệu, để nơi gọi biết dấu hiệu đó của ai.
export function dangers(text, seen = () => {}) {
  let line = text.normalize('NFC').toLowerCase()
  for (const [from, to] of SAME) line = line.replace(from, to)
  if (ELSEWHERE.test(line)) return []
  const found = []
  for (const [name, re] of [...RULES, ...ALONE])
    for (const m of line.matchAll(re)) {
      if (NOT_BEFORE.test(line.slice(0, m.index))) continue
      // “Uống một lúc hết cả vỉ”: “hết” ở đây là uống sạch, không phải hết bệnh.
      const inside = name === 'uong qua lieu' ? (m[1] || '').replace(/hết/g, '') : m[1] || ''
      if (INSIDE.test(inside)) continue
      if (NOT_AFTER.test(line.slice(m.index + m[0].length))) continue
      seen(line, m.index + m[0].length)
      if (!found.includes(name)) found.push(name)
    }
  return found
}

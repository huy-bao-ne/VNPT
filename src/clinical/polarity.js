// Xét chiều “có” hay “không” của cả câu trước khi khớp từng lời đáp, vì nhiều câu có chữ trái với ý:
// “đã uống đâu” là chưa uống, “uống rồi chứ sao chưa” là đã uống, “hết từ sáng rồi” là không còn.
// line: câu đã qua tidy() của meaning.js, tiếng địa phương đã đổi về một cách viết.
const re = (s) => new RegExp(`(?<!\\p{L})(?:${s})(?!\\p{L})`, 'u')
const TAKE = '(?:uống|nuốt|đo)'
const TOUCH = '(?:uống|đo|đụng|động|rớ|sờ)'
const EASE = '(?:đỡ|bớt|giảm|khá|khỏe|nhẹ)'
const ILL = '(?:nặng|mệt|đau|nhức|choáng|chóng mặt|đau đầu|nhức đầu|khó chịu|tệ|dữ)'
const AUX = '(?:đã|có|nào|kịp|được|thấy|mà)'
const NO = re('không|chưa')
// Nhớ không chắc, uống sai liều: để luật khác đọc nguyên văn, không kết luận ở đây.
const SKIP = re('nhớ|biết|chắc|rõ|hay|hình như|nhầm|lẫn|bù|gấp|thêm|hai|ba|bốn|nửa|hết thuốc')

// “Uống rồi, không quên đâu”: phần trấn an có chữ “không” nhưng không phủ định lời đáp.
const SOOTHE = [
  '(?:khỏi|đừng|không)(?: (?:phải|cần|có))* lo(?: (?:gì|đâu|lắng|nha))*',
  '(?:làm )?sao(?: mà)? (?:quên|bỏ)(?: được)?',
  '(?:quên|bỏ)(?: làm)? sao(?: mà)?(?: được| nổi)?',
  'không(?: (?:có|hề|bao giờ|dám))* (?:quên|bỏ sót|bỏ|sót|thiếu)(?: (?:bữa|hôm|ngày|lần|viên|cữ|buổi))?(?: (?:nào|đâu|gì|hết|cả))*',
].map((s) => new RegExp(`(?<!\\p{L})(?:${s})(?!\\p{L})`, 'gu'))
export function withoutSoothing(line) {
  if (!re('rồi|có|xong|đủ|đều').test(line)) return line
  const rest = SOOTHE.reduce((s, r) => s.replace(r, ' , '), line)
    .replace(/(?: ?, ?)+/g, ' , ')
    .replace(/\s+/g, ' ')
    .replace(/^[ ,]+|[ ,]+$/g, '')
  return rest || line
}

const RULES = [
  // Khẳng định dù kết thúc bằng “chưa”, “không”.
  [
    'confirm',
    re(
      'rồi(?: (?:chứ|chớ|mà|,))+ (?:làm )?sao (?:lại |mà )?(?:chưa|không)(?! (?:thấy )?(?:đỡ|bớt|giảm|khá|khỏe))',
    ),
  ],
  ['confirm', re(`${TAKE}(?: \\p{L}+)? (?:đâu vào (?:đó|đấy)|đâu đó xong|xong xuôi)`)],
  // Uống rồi nhưng bệnh chưa đỡ: điều được trả lời là bệnh.
  [
    'same',
    re(
      `(?:uống|thuốc)(?: \\p{L}+){0,3} (?:mà|nhưng|vẫn)(?: \\p{L}+)? (?:chưa|không)(?: thấy)? ${EASE}`,
    ),
  ],
  ['same', re(`${EASE} gì mà ${EASE}|nào(?: (?:đã|có|thấy))+ ${EASE}`)],
  ['better', re(`không(?: (?:còn|bị|thấy|đến|tới|nỗi|quá))* ${ILL}(?: lắm)? (?:như|bằng)`)],
  ['better', re('không(?: còn)? (?:đến|tới)(?: nỗi| mức)(?: \\p{L}+)? như')],
  // Chưa uống, kèm lý do.
  ['not_done', re(`(?:tưởng|ngỡ)(?: \\p{L}+)? ${TAKE} rồi(?: \\p{L}+){0,2} (?:chưa|không|quên)`)],
  ['not_done', re(`(?:định|tính)(?: \\p{L}+)? ${TAKE}(?: \\p{L}+){0,3} (?:quên|chưa)`)],
  [
    'not_done',
    /^(?:(?:dạ|bác|ừ|ôi|chết|,) )*chưa(?: (?:con|cháu|ơi|ạ|nha|,|bác|lại|đâu|uống))* quên/u,
  ],
  ['not_done', re(`nào (?:đã|có) ${TAKE}|${TAKE}(?: thuốc)? gì đâu`)],
  ['not_done', re(`không(?: (?:có|hề|kịp|được|thấy))+ ${TAKE}`)],
]
// “Đã uống đâu”, “có đỡ đâu”: “đâu” cuối vế đảo nghĩa, miễn vế đó chưa có “không” hay “chưa”.
const END = '(?: (?:con|cháu|ơi|ạ|nha|đó|đấy|mà|hết|cả|nè|này))*$'
const turned = (verb) =>
  new RegExp(`(?:^| )(?:${AUX} )+${verb}(?: (?:thuốc|được|hơn|gì|viên|nào))* đâu${END}`, 'u')
const TURNED = [
  ['not_done', turned(TAKE)],
  ['same', turned(EASE)],
]
const UNTOUCHED = new RegExp(
  `(?:^| )chưa (?:có |hề |kịp )?${TOUCH}(?: (?:tới|đến|vào|đâu|gì|viên|nào|thuốc|được))*${END}`,
  'u',
)
const GIVEN = re(`(?:cho|đưa|lấy|bảo|nhắc)(?: bác)? ${TAKE}(?: thuốc)? (?:rồi|xong)`)
const DID = new RegExp(`^(?:(?:bác|đã|thì|dạ|ừ) )*${TAKE}(?: thuốc)?(?: xong)? rồi${END}`, 'u')
// “Chưa đỡ được tí nào”: Speech to Text bỏ dấu phẩy nên dễ bị tách thành “chưa” và “đỡ”.
// Có “rồi” ở cuối thì có thể là “Không, đỡ rồi” nên phải hỏi lại.
const EASED =
  '(?:không|chưa)(?: (?:có|thấy|hề|được))* (?:đỡ|bớt|giảm)(?: (?:hơn|được|chút|nào|gì|mấy|bao|nhiêu|là|miếng|đâu|lắm|nhiều))*'
const NOT_EASED = new RegExp(`(?:^| )${EASED}${END}`, 'u')
const EASED_OR_NOT = new RegExp(
  `^(?:(?:dạ|bác|ừ) )*(?:không|chưa) (?:đỡ|bớt|giảm)(?: \\p{L}+)? rồi${END}`,
  'u',
)
// “Mới nuốt xong viên thuốc”, “uống trước khi cháu gọi”, “dĩ nhiên là rồi”.
const GARBLED = new RegExp(
  `(?:^| )(?:đã|có|kịp|nào|mẹ|nó|bác) (?:${TAKE}|đỡ|bớt) (?:mổ|mua|mồ|mỗ|mộ|một|hơn mấy|mấy)${END}`,
  'u',
)
const LOST_MOOD = new RegExp(
  `^(?:(?:dạ|ừ|bác|cũng|thấy) )*(?:nhiều|hơn)(?: (?:nhiều|lắm|hẳn))* rồi${END}`,
  'u',
)
const GUESS = new RegExp(
  `^(?:(?:dạ|bác|ừ) )*chắc(?: (?:là|bác|có|đã))* ${TAKE}(?: thuốc)?(?: xong)? rồi${END}`,
  'u',
)
const NOT_FORGOT = new RegExp(
  `^(?:(?:dạ|bác|ừ|có) )*không(?: (?:có|hề|bao giờ))* (?:quên|bỏ|thiếu|sót)(?: (?:bữa|hôm|ngày|lần|viên|cữ|nào|đâu|được|gì|hết|cả))*${END}`,
  'u',
)
// “Hết từ tối qua rồi” mất chữ đầu thành “từ tối qua rồi”: không biết là đã hết hay đã uống.
const NO_VERB =
  /^(?:(?:dạ|ừ|bác) )*từ (?:hồi |lúc |khi )?(?:hôm qua|tối|sáng|trưa|chiều|đêm|qua|hôm)(?: (?:qua|nay|kia|hôm|sớm))* rồi(?: (?:con|cháu|ơi|ạ|nha))*$/u

const SURE_DID = [
  new RegExp(`(?:chứ|chớ|mà) uống rồi${END}`, 'u'),
  re(
    '(?:vừa|mới)(?: \\p{L}+)? (?:uống|nuốt)(?: \\p{L}+){0,3} xong|(?:vừa|mới)(?: \\p{L}+)? (?:uống|nuốt) xong',
  ),
  re('uống(?: thuốc)?(?: rồi)? trước (?:khi|lúc) (?:con|cháu|bác)(?: \\p{L}+)? gọi'),
  /^(?:(?:dạ|ừ|thì) )*(?:dĩ nhiên|tất nhiên|đương nhiên)(?: (?:là|phải))* (?:rồi|có)(?: |$)/u,
]
const SKIPPED = re('bỏ(?: (?:quên|lỡ))? mất(?: (?:bữa|cữ|liều|thuốc))? rồi')
// “Mới ăn xong, định uống”, “không có thuốc uống” đều là chưa uống.
const ABOUT_TO = new RegExp(`(?:^| )(?:định|tính|sắp|chuẩn bị) uống(?: thuốc)?${END}`, 'u')
// “Chưa, lát ăn xong bác uống” mất chữ “chưa”: hẹn uống sau tức là chưa uống.
const LATER = new RegExp(
  `^(?!.*(?<!\\p{L})(?:qua|nãy|hồi|sáng|rồi)(?!\\p{L}))(?:(?:dạ|ừ|bác) )*(?:để |một )*(?:chút|hồi|tối|trưa|chiều)(?: nữa)?(?: \\p{L}+){0,5} ${TAKE}(?: thuốc)?${END}`,
  'u',
)
const LAST_NO = /(?:^|, |chết |cha )(?:bác|cháu|con) chưa(?: (?:con|cháu|ơi|ạ|nha))*$/u
const NOTHING = [
  re('làm gì có(?: \\p{L}+)? (?:chuyện|vụ)(?: \\p{L}+)?'),
  re('không(?: (?:có|thấy))+ (?:dấu hiệu|triệu chứng|biểu hiện)(?: (?:gì|nào))'),
  /^(?:(?:dạ|bác) )*không(?: (?:con|cháu|,|đầu óc|trong người|người|bác|vẫn|hôm nay|giờ))* (?:tỉnh táo|tỉnh queo|bình thường|khỏe mạnh|khỏe re)(?: |$)/u,
  /^(?:(?:dạ|bác) )*hoàn toàn không(?: (?:có|bị|thấy|gì|con|cháu|ạ))*$/u,
]
const ENDED =
  /^(?:(?:dạ|bác|ừ|nó|thì|đã|,|giờ|hôm nay) )*(?:hết|khỏi)(?: (?:hẳn|rồi|đau|mệt|chóng mặt|bị))* từ (?!từ)/u

// “À”, “ôi”, “ủa” ở đầu câu không mang nghĩa trả lời.
const OPENER = /^(?:(?:à|ơ|ủa|ôi|trời|ơi|dạ|thì) (?:, )?)+/u
export const withoutOpener = (line) => line.replace(OPENER, '') || line
export function polarity(line) {
  if (line.split(' ').length > 16) return null
  const sure = !SKIP.test(line)
  const parts = line.split(/ , /)
  if (sure) {
    const hit = RULES.find(([, r]) => r.test(line))
    if (hit) return hit[0]
  }
  for (const part of parts)
    if (!NO.test(part)) for (const [intent, r] of TURNED) if (r.test(part)) return intent
  // “Chắc uống rồi” là đoán, “không quên đâu” chưa nói đã uống hay chưa.
  if (GUESS.test(line) || NOT_FORGOT.test(line) || NO_VERB.test(line)) return 'unclear'
  // “Đã kịp uống mô” (chưa uống) bị nghe thành “đã kịp uống mua”, “đã kịp uống 1 con”.
  if (GARBLED.test(line)) return 'unclear'
  // “Đỡ nhiều rồi” mất chữ “đỡ”: không biết là đỡ nhiều hay bị nhiều.
  if (LOST_MOOD.test(line)) return 'unclear'
  if (!sure) return null
  if (EASED_OR_NOT.test(line)) return 'unclear'
  if (NOT_EASED.test(line)) return 'same'
  if (NOTHING.some((r) => r.test(line))) return 'deny'
  if (LATER.test(line) || ABOUT_TO.test(line) || SKIPPED.test(line) || LAST_NO.test(line))
    return 'not_done'
  if (ENDED.test(line) && !/uống|thuốc|viên/.test(line)) return 'deny'
  const untouched = UNTOUCHED.test(parts.at(-1))
  // “Trưa rồi mà chưa uống”: chỉ “uống rồi” mới mâu thuẫn với “chưa uống”.
  if (untouched && !re(`${TAKE}(?: \\p{L}+)? (?:rồi|xong)`).test(line)) return 'not_done'
  if (NO.test(line) || re('quên|đâu').test(line)) return null
  if (SURE_DID.some((r) => r.test(line))) return 'confirm'
  if (GIVEN.test(line) || (parts.length > 1 && parts.some((p) => DID.test(p)))) return 'confirm'
  return null
}

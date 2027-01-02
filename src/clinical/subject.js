// Ai đang bị: người bệnh hay người khác. Tách riêng khỏi câu hỏi “có phải đang xảy ra không”.
// “Con tôi bảo tôi bị méo miệng” là chuyện của người bệnh, “vợ tôi đang đau ngực” là của người khác.
const L = '(?<!\\p{L})'
const R = '(?!\\p{L})'
const KIN =
  'vợ|chồng|mẹ|má|mạ|ba|bố|cha|tía|con (?:trai|gái|dâu|rể)|con|cháu (?:nội|ngoại)|cháu|anh (?:trai|rể)|anh|chị (?:gái|dâu)|chị|em (?:trai|gái)|em|bạn|ông|bà|cô|chú|dì|cậu'
// “Con bác khó thở” thường là gọi “con” rồi kể về “bác”, nên chỉ nhận “bác” sau vai vế rõ ràng.
const OTHER = [
  `(?:${KIN})(?: (?:nhà|ruột|già|của))* (?:tôi|tui|mình)`,
  '(?:vợ|chồng|con (?:trai|gái|dâu|rể)|cháu (?:nội|ngoại)|anh trai|em trai|em gái|chị gái|bạn)(?: của)?(?: bác)?',
  '(?:mẹ|má|ba|bố|cha) (?:em|cháu|nó)',
  // Người bệnh tự xưng “bác” thì “mẹ bác”, “anh bác” là người khác. “Con bác”, “cháu bác” vẫn mơ hồ.
  '(?:mẹ|má|mạ|bố|ba|cha|tía|anh(?: rể)?|chị(?: dâu)?|ông bạn|bà bạn) bác(?! sĩ| sỹ)',
  '(?:ông|bà) (?:xã|nhà|cụ)(?: (?:nhà )?(?:tôi|tui|bác|mình))?|nhà tôi(?= (?:bị|đang|khó|đau|ngất|méo|ho|ngã))',
  '(?:(?:ông|bà|anh|chị|cô|chú|bác|người|đứa) )?hàng xóm(?: (?:nhà )?(?:tôi|tui|bác|mình))?',
  '(?:ông|bà|anh|chị|cô|chú|cậu|thằng|đứa|người) (?:ấy|đó|nớ|kia)|ổng|bả|người (?:nhà|bên cạnh|ta)',
  '(?:con bé|thằng bé|thằng nhỏ|đứa nhỏ|đứa bé)',
].join('|')
const SELF = 'bản thân tôi|tôi|tui|mình|bác(?! sĩ| sỹ)|mệ|mẹ|má|ông|bà|cô|chú'
const WHO = new RegExp(`${L}(?:(?<other>${OTHER})|(?<self>${SELF}))${R}`, 'gu')
// Người được nhắc chỉ đứng ngoài câu chuyện: “con tôi đi làm rồi, đau ngực quá”.
const AWAY =
  /(?<!\p{L})(?:đi (?:làm|vắng|chợ|học|chơi|rồi)|vắng nhà|không có (?:nhà|đây|ở nhà)|không ở nhà|ở xa|gọi|kêu|bảo|nói|nhắc|về|chở|đưa|đỡ|giống)(?!\p{L})/u
const PAST =
  /(?<!\p{L})(?:hôm (?:qua|kia|trước|nọ|bữa)|bữa (?:trước|hổm|kia)|(?:tuần|tháng|năm) (?:trước|ngoái|rồi|kia)|trước (?:đây|kia)|ngày (?:trước|xưa)|hồi (?:trước|xưa|đó|nhỏ|trẻ|còn)|dạo (?:trước|đó)|từ (?:nhỏ|bé|lâu)|từng|đã mất|mất (?:vì|do|rồi)|qua đời|nghe (?:nói|kể)|kể|hay bị|thỉnh thoảng|đôi khi|nếu|giả sử|lỡ như)(?!\p{L})/u
const NOW =
  /(?<!\p{L})(?:đang|bây giờ|giờ|chừ|lúc này|ngay|vừa|mới|tự nhiên|tự dưng|đột nhiên|bỗng|quá|lắm|dữ|ghê|rồi|nằm (?:đây|im)|cứu|cấp cứu|115|tím|lên cơn|làm kinh|(?:vã|toát)(?: cả)? mồ hôi|tái (?:mét|nhợt|xanh)|mặt tái|thở (?:dốc|hổn hển|hồng hộc)|gục|sùi bọt|trợn|bất tỉnh|ngất|xỉu|co giật|lịm|hôn mê|ngừng thở|gọi (?:giùm|giúp|xe)|không (?:\S+ )?(?:được|nổi|dậy|tỉnh|thở|thưa|đáp|trả lời|phản ứng)|(?:cả|hết|nguyên) (?:vỉ|nắm|lọ|hộp|hũ|chai|bịch)|trừ sâu|diệt (?:cỏ|chuột)|dầu (?:hỏa|lửa)|thuốc (?:rầy|chuột)|axit)(?!\p{L})/u

const clean = (name) =>
  name === 'nhà tôi'
    ? 'người nhà'
    : name.replace(
        / (?:của )?(?:(?<!(?:ông|bà) )nhà )?(?:tôi|tui|bác|mình|em|cháu|nó|ấy|đó|nớ|kia)$/u,
        '',
      )
const last = (text) => [...text.matchAll(WHO)].at(-1)?.groups
// line: chữ thường có dấu. to: vị trí cuối của dấu hiệu trong câu. Trả tên người khác, hoặc ''.
export function otherAt(line, to = line.length) {
  const before = line.slice(0, to)
  const cut = Math.max(...[...'.;!?,'].map((c) => before.lastIndexOf(c)))
  const near = last(before.slice(cut + 1))
  if (near) return near.other ? clean(near.other) : ''
  // Vế này không nhắc ai: nối với người ở vế trước, trừ khi người đó đang vắng hoặc chỉ nói giúp.
  const earlier = before.slice(0, cut + 1)
  const far = last(earlier)
  return far?.other && !AWAY.test(earlier) ? clean(far.other) : ''
}
// Chuyện của người khác: 'now' là đang xảy ra, 'past' là đã qua hoặc nghe kể, 'ask' là chưa rõ.
export const otherWhen = (line) => (PAST.test(line) ? 'past' : NOW.test(line) ? 'now' : 'ask')

const PREFIX = 'Báo thay '
export const forOther = (who, issue) =>
  who ? PREFIX + who + ': ' + issue[0].toLowerCase() + issue.slice(1) : issue
export const isForOther = (issue) => String(issue || '').startsWith(PREFIX)

// ── Ngữ cảnh của từng triệu chứng ──
// Mọi Agent đọc cùng một kết quả: ai bị, bị lúc nào, có hay không, thật hay chỉ hỏi, nặng nhẹ, còn hay
// hết. Ngữ cảnh không được hạ cảnh báo của luật khẩn, xem understand trong src/dialogue.js.
// [mã, có phải dấu hiệu nguy hiểm, cách nói]
const NOTABLE = '(?: (?:được|nổi|lên|ra|vào|vô|kịp|hơi|tiếng|lời|rõ|vững))'
const CANNOT = `(?:không(?: \\p{L}+){0,2}${NOTABLE}|không${NOTABLE}?(?= *(?:$|[,.!…]|nữa|rồi|con|cháu)))`
const SYMPTOMS = [
  ['heart_attack', true, 'nhồi máu cơ tim|(?:bệnh |lên cơn )?đau tim|suy tim'],
  ['chest_pain', true, '(?:đau|tức|thắt|nhói|nặng|nghẹt|bóp|buốt|êm)(?: \\p{L}+){0,3} (?:ngực|xương ức)|ngực(?: \\p{L}+){0,4} (?:đau|tức|thắt|nhói|nặng|nghẹt|đè|bóp|êm|khó chịu)(?: thắt| nhói| tức)?|khó chịu ở ngực|ôm ngực'], // prettier-ignore
  ['dyspnea', true, `khó thở|ngộp thở|ngạt thở|nghẹt thở|ngộp|hụt hơi|thở (?:dốc|gấp|hổn hển|hồng hộc|yếu|khò khè)|thở(?: là| ra)? ${CANNOT}|thở máy|không thở(?: được| nổi)?`], // prettier-ignore
  ['stroke', true, 'đột quỵ|tai biến|chảy máu não|xuất huyết não'],
  ['face_droop', true, '(?:méo|lệch|xệch|xệ)(?: \\p{L}+){0,2} (?:miệng|mồm|mặt)|(?:miệng|mồm|mặt)(?: \\p{L}+){0,4} (?:méo|lệch|xệch|xệ)'], // prettier-ignore
  ['slurred_speech', true, `nói(?: \\p{L}+){0,3} (?:ngọng|đớ|líu|lắp bắp)|nói(?: \\p{L}+){0,1} ${CANNOT}|(?:cứng|đớ) lưỡi|lưỡi(?: \\p{L}+){0,1} (?:cứng|đơ)`], // prettier-ignore
  ['weakness', true, `liệt(?: \\p{L}+){0,2}|(?:yếu|tê)(?: \\p{L}+){0,3} (?:nửa|một) (?:bên )?(?:người|bên|tay|chân)|(?:nửa|một) (?:bên )?(?:người|bên|tay|chân)(?: \\p{L}+){0,3} (?:yếu|tê|liệt)|yếu (?:nửa|liệt)|(?:tay|chân|chưn)(?: \\p{L}+){0,4} (?:(?:cử động|nhấc|giơ|nhúc nhích|cầm)(?: lên)? ${CANNOT}|không (?:cử động|nhấc|giơ|nhúc nhích))`], // prettier-ignore
  ['unresponsive', true, '(?:gọi|kêu|lay)(?: \\p{L}+){0,4} không(?: \\p{L}+)? (?:tỉnh|dậy|thưa|mở mắt|trả lời|đáp)|bất tỉnh|không (?:còn )?phản ứng|lịm(?: đi)?|hôn mê|nằm im|không mở mắt'], // prettier-ignore
  ['fainting', true, 'ngất(?: xỉu)?|xỉu'],
  ['seizure', true, 'co giật|lên cơn giật|làm kinh|lên kinh|động kinh|sùi bọt mép'],
  ['bleeding', true, '(?:chảy|ra|nôn|ói|ho|mửa)(?: \\p{L}+){0,2} máu|máu(?: \\p{L}+){0,2} (?:chảy|không cầm)'], // prettier-ignore
  ['vision_loss', true, 'mắt(?: \\p{L}+){0,3} (?:tối|mờ|mù|không(?: \\p{L}+)? thấy)|tối sầm'],
  ['cyanosis', true, 'tím (?:tái|ngắt|rịm|đen|môi)|môi(?: \\p{L}+){0,2} tím(?: tái)?'],
  ['fall', true, '(?:bị |vừa |mới |lỡ )?(?:ngã|té)(?! ra là)'],
  ['headache', false, '(?:đau|nhức)(?: nửa)? đầu|đầu(?: \\p{L}+){0,3} (?:đau|nhức)|cơn đau đầu'],
  ['palpitations', false, 'tim(?: \\p{L}+){0,3} đập(?: \\p{L}+)? (?:nhanh|loạn|mạnh|dồn)|loạn nhịp|hồi hộp'], // prettier-ignore
  ['dizziness', false, 'chóng mặt|choáng(?: váng)?|xây xẩm|hoa mắt|lâng lâng|xẩm'],
  ['numbness', false, 'tê(?: tay| chân)?|(?:tay|chân)(?: \\p{L}+){0,2} tê'],
  ['swelling', false, 'sưng|phù'],
  ['fever', false, 'sốt'],
  ['cough', false, 'ho'],
  ['nausea', false, 'buồn nôn|nôn|ói|mửa'],
  ['fatigue', false, 'mệt(?: mỏi)?|uể oải|đuối sức'],
  ['pain', false, '(?:đau|nhức|mỏi)(?: \\p{L}+)?|cơn đau'],
]
const FIND = SYMPTOMS.map(([id, danger, s]) => [
  id,
  danger,
  new RegExp(L + '(?:' + s + ')' + R, 'gu'),
])
// “Cười muốn xỉu”, “phim hồi hộp thót tim”, “nhức đầu chuyện tiền bạc”: lối nói, không phải triệu chứng.
const IDIOM = new RegExp(
  L +
    '(?:(?:cười|khóc|vui|mừng|sợ|giá|thương)(?: \\p{L}+){0,5} (?:muốn |mà )?(?:ngất xỉu|xỉu|ngất|đứt hơi|tắt thở|đau (?:cả )?bụng|ngộp|rớt tim|té)|(?:thót|đứng|rớt) tim|(?:phim|trận|bóng|truyện)(?: \\p{L}+){0,4} (?:hồi hộp|ngạt|nghẹt)(?: \\p{L}+){0,3}|(?:trời|nóng|phòng|xe)(?: \\p{L}+){0,4} (?:ngộp|ngạt|nghẹt)(?: thở| trời)?|(?:đau|nhức)(?: cả)? đầu (?:vì|chuyện|với|tại|do) (?:chuyện|tiền|con cái|mấy đứa|công việc)|(?:điện thoại|máy|xe|đồng hồ|pin)(?: \\p{L}+){0,2} chết(?: máy)?|cứu(?: \\p{L}+){0,2} (?:cây|hoa|rau|bông|kiểng|lúa|chậu|vườn)|(?:mần|làm|giết|mổ|cắt tiết)(?: thịt)?(?: con)? (?:gà|vịt|cá|heo|lợn)(?:,| mà)? máu me(?: \\p{L}+){0,2}|(?:chạy|la hét|nghịch|ồn)(?: \\p{L}+){0,5} (?:đau|nhức)(?: cả)? đầu)' +
    R,
  'gu',
)
const NOT =
  /(?<!\p{L})(?:không|chưa|chẳng|chả|đâu có|có đâu|khỏi|làm gì có)(?: (?:hề|có|bị|thấy|còn|phải|từng|bao giờ|khi nào|lần nào|cảm thấy|hay|chuyện|đau đớn gì ở|dấu hiệu|triệu chứng|cơn))*$/u
const GONE_BEFORE =
  /(?<!\p{L})(?:(?:đã |vừa )?hết|khỏi|dứt|không còn|chẳng còn|qua)(?: (?:hẳn|bị|thấy|cơn|cái|còn))*$/u
const GONE_AFTER =
  /^(?: \p{L}+){0,3}? (?:(?:đã |thì |là |cũng |nay |giờ )*(?:hết|khỏi|dứt|lui|êm|đỡ hẳn)(?: hẳn| luôn| rồi| lâu| từ)|không còn|không bị nữa)/u
// “Mồm méo hết rồi”, “chân sưng hết rồi”: “hết” là toàn bộ, chưa chắc là đã khỏi nên vẫn coi là đang bị.
const SPREADS = new Set(['face_droop', 'slurred_speech', 'weakness', 'numbness', 'swelling', 'vision_loss', 'cyanosis', 'pain']) // prettier-ignore
const GONE_FOR_SURE = /(?:nay|giờ|chừ|thì|đã|là) hết|hết (?:hẳn|luôn|lâu)|không còn|khỏi|lui/u
// Mốc gần: chuyện mới hôm qua, tuần trước vẫn đáng hỏi lại. Chuyện năm ngoái thì là tiền sử.
const LATELY =
  /(?<!\p{L})(?:hôm (?:qua|kia|trước|nọ|bữa)|(?:bữa|hổm) (?:qua|trước|hổm|tê|kia|rày)|đêm qua|tối qua|hồi hôm|tuần (?:trước|rồi)|mấy (?:hôm|bữa|ngày) (?:trước|nay|ni))(?!\p{L})/u
const NOT_AFTER =
  /^(?: \p{L}+)?(?:(?: thì)?(?: (?:bác|tôi|tui|mệ))? không(?: có| đau| bị)?(?= *(?:$|[,.]|con|cháu))| (?:đâu|mô)(?! (?:đó|đấy|đầu))| không có)/u
// “Ngực không còn đau”, “tay hết tê”: chữ phủ định nằm giữa tên bộ phận và triệu chứng.
const NOT_INSIDE =
  /(?<!\p{L})(?:không|hết|khỏi|chưa|chẳng|đâu)(?: (?:còn|bị|có|thấy|hề|phải|khi nào))* (?:đau|tức|thắt|nhói|nặng|nghẹt|méo|lệch|xệch|xệ|tê|mờ|tối|liệt|yếu|ngọng|đớ|líu|loạn|nhức|chảy|đập|khó chịu)/u
const LATER_GONE =
  /(?<!\p{L})(?<!(?:gì|chi|ai|đâu|mô|nào|trơn|còn|mất|cả|người) )(?:hết(?: hẳn| luôn)?(?: rồi)?(?=$| \p{L}+$)|hết (?:hẳn|luôn|rồi)|khỏi(?: hẳn)?(?: rồi)?$|khỏe (?:lại|rồi|re)|không (?:còn )?(?:bị|đau|thấy)(?: gì)? nữa|không (?:còn )?bị nữa|rồi thôi|là (?:hết|khỏi|khỏe|lui)|đi lại được)(?!\p{L})/u
const BEFORE =
  /(?<!\p{L})(?:hôm (?:qua|kia|trước|nọ|bữa|đó)|bữa (?:trước|hổm|tê|kia)|hổm (?:rày)?|(?<!(?:một|hai|ba|bốn|năm|sáu|mấy|nhiều|cả|\d) )(?:tuần|tháng|năm) rồi|(?:tuần|tháng|năm|đợt|lần|hồi|dạo|ngày|lúc) (?:trước|ngoái|kia|tê|xưa|đó|nớ|nhỏ|trẻ|còn|bé|mang bầu)|trước (?:đây|kia)|cách đây|(?:mấy|hai|ba|mười|năm) (?:năm|tháng|tuần)(?: \p{L}+)? trước|xưa|hồi (?:trước|xưa|nhỏ|trẻ|bé|còn)|(?<!chưa )từng(?! (?:cơn|chút|đợt|ngày|bữa|lúc|hồi|cái|nhịp|ngụm|thấy))|có lần|lâu rồi|đã mất|mất (?:vì|do)|rồi mất|lúc còn sống|qua đời|nghe (?:nói|kể)|(?:người ta|có người) (?:nói|kể)|ra viện|xuất viện)(?!\p{L})/u
// “Đau từ hôm qua” là đau tới giờ.
export const SINCE =
  /(?<!\p{L})từ (?:hôm (?:qua|kia|trước)|hồi hôm|(?:tối|đêm|trưa|chiều) (?:qua|hôm qua)|bữa (?:qua|kia|trước|hổm)|sáng|trưa|chiều|nãy|mấy (?:hôm|bữa|ngày)|tuần (?:trước|rồi)|tháng trước)(?: (?:tới|đến) (?:giờ|nay|chừ|bây giờ))?(?!\p{L})/iu
const TODAY =
  /(?<!\p{L})(?:đang|bây giờ|giờ|chừ|lúc này|lần (?:này|ni)|bữa rày|dạo này|mấy (?:hôm|bữa) (?:nay|ni)|hôm nay|bữa nay|bữa ni|sáng nay|hồi sáng|trưa nay|chiều nay|tối nay|đêm nay|vừa|mới|tới (?:giờ|nay|chừ)|đến (?:giờ|nay)|vẫn|còn|lại|tự nhiên|tự dưng|đột nhiên|bỗng)(?!\p{L})/u
const SUPPOSE =
  /(?<!\p{L})(?:nếu|giả sử|giả như|ví dụ|lỡ(?: như| mà| sau| đâu)?|nhỡ|mai mốt|sau này|chẳng may)(?!\p{L})/u
const ASKING =
  /(?<!\p{L})(?:(?:thì|nên|phải|cần)(?: \p{L}+){0,4} (?:làm sao|làm gì|làm răng|sao|răng|gì|chi|thế nào|ai)|(?:thì|nên|phải|cần)(?: \p{L}+){1,5} (?:không|hông)(?= *(?:$|[?]|con|cháu))|là (?:bệnh |bị |bị bệnh |dấu hiệu )?(?:gì|chi)|(?:có phải|phải chăng|có nguy hiểm|có sao|có lây)|khi (?:nào|mô) thì|chừng nào|thì mới|(?:làm sao|làm răng|làm thế nào|cách nào|cách) (?:để|cho|phòng|ngừa|mà)|kiểu nào|khác nhau|dấu hiệu (?:gì|chi|nào)|sơ cứu|hỏi cho biết|cho (?:tui|tôi|bác) hỏi|tại sao|vì sao|(?:là|bị) bệnh (?:gì|chi)|nên (?:\p{L}+ ){1,3}hay)(?!\p{L})/u
const STRONG =
  /(?<!\p{L})(?:dữ(?: dội| lắm)?|lắm|quá|ghê|khủng khiếp|không chịu (?:được|nổi|thấu)|chịu (?:hết|không) nổi|như (?:búa|dao|ai)|nhiều|hẳn|liên tục|dồn dập)(?!\p{L})/u
const LIGHT = /(?<!\p{L})(?:hơi|nhẹ|chút|tí|xíu|sơ sơ|lặt vặt|âm ỉ|thỉnh thoảng|thôi)(?!\p{L})/u
const EASING =
  /(?<!\p{L})(?<!(?:không|chưa|chẳng|chả)(?: (?:thấy|có|hề))? )(?:đỡ|bớt|giảm|dịu|nhẹ (?:đi|hơn|người)|dễ hơn|êm hơn|khá hơn)(?!\p{L})/u
const RISING = /(?<!\p{L})(?:nặng (?:hơn|thêm|lên)|tăng|nhiều hơn|dữ hơn|khó thở hơn|đau hơn|càng ngày|ngày càng|lan)(?!\p{L})/u // prettier-ignore
const SPLIT =
  /[,.;!?…]+|(?<!\p{L})(?:nhưng(?: mà)?|mà(?! (?:lo|hỏi|nói))|chứ|chớ|còn(?= (?:bác|tôi|tui|ngực|chân|tay|đầu|giờ|chừ)(?!\p{L}))|chỉ|tuy nhiên)(?!\p{L})/gu

// Còn đang xảy ra thật, không phải chuyện cũ, lời phủ định hay câu hỏi.
export const isActive = (m) => m.time === 'current' && m.polarity === 'positive' && !m.hypothetical
// line: câu chữ thường đã chuẩn hóa. Trả danh sách triệu chứng, điều đáng lo nhất đứng đầu.
export function readMentions(line) {
  const text = line
    .normalize('NFC')
    .toLowerCase()
    // Lời ngập ngừng: “đau… đau ngực”, “tay… tay bác không… không nhấc được”.
    .replace(/(?<!\p{L})(\p{L}+(?: \p{L}+)?)(?:…|\.{2,3}) ?(?=\1(?!\p{L}))/gu, '')
    .replace(/…|\.{2,3}/g, ' ')
    .replace(/ +/g, ' ')
    .replace(IDIOM, (s) => '_'.repeat(s.length))
    // “Đau từ qua tới giờ không hết”, “mãi chưa khỏi” là vẫn đang bị.
    .replace(
      /(?<!\p{L})(?:không|chưa|chẳng|chả)(?: (?:thấy|có|hề|chịu|sao))*(?: (?:hết|khỏi|đỡ|bớt|dứt|lui|giảm|êm|dịu))(?! (?:đau|tức|khó|chóng|mệt|choáng))(?: (?:hẳn|hẵn|luôn|gì|chút nào|được))?(?!\p{L})/gu,
      'vẫn còn',
    )
  const parts = []
  let from = 0
  for (const m of [...text.matchAll(SPLIT), { index: text.length, 0: '' }]) {
    parts.push({ at: from, text: text.slice(from, m.index), end: m[0] })
    from = m.index + m[0].length
  }
  const since = SINCE.test(text)
  const supposed = SUPPOSE.test(text)
  const asking = ASKING.test(text)
  const mentions = []
  parts.forEach((part, i) => {
    const hits = []
    for (const [symptom, danger, re] of FIND)
      for (const m of part.text.matchAll(re)) {
        const to = m.index + m[0].length
        // Giữ cách gọi cụ thể nhất: “đau ngực” thì không kể thêm “đau”.
        if (!hits.some((h) => h.from < to && m.index < h.to))
          hits.push({ symptom, danger, from: m.index, to })
      }
    hits.sort((a, b) => a.from - b.from)
    let carried = false
    let last = 0
    for (const h of hits) {
      const before = part.text.slice(last, h.from).trimEnd()
      const whole = part.text.slice(0, h.from).trimEnd()
      const after = part.text.slice(h.to)
      last = h.to
      const inside = part.text.slice(h.from, h.to)
      const gone = GONE_BEFORE.test(before) || (GONE_AFTER.test(after) && (!SPREADS.has(h.symptom) || GONE_FOR_SURE.test(after))) || /(?<!\p{L})(?:êm|hết(?! (?:nửa|nữa|cả|người|tay|chân|một|bên|hai|ra|sức))|khỏi|không còn)(?!\p{L})/u.test(
          inside,
        ) // prettier-ignore
      const denied =
        NOT.test(before) ||
        NOT_AFTER.test(after) ||
        (/(?<!\p{L})có(?: bị)?$/u.test(before) && /^(?: \p{L}+)? (?:đâu|mô)/u.test(after)) ||
        (carried && /^(?: ?(?:hay|hoặc|và|cũng|với|lẫn|,|không))*$/u.test(before)) ||
        NOT_INSIDE.test(inside)
      const later = parts
        .slice(i + 1)
        .some((p) => LATER_GONE.test(p.text) && !FIND.some(([, d, re]) => d && p.text.search(re) >= 0)) // prettier-ignore
      const resolved = gone || later || (!denied && LATER_GONE.test(after))
      carried = denied
      // Mốc thời gian của vế này, không có thì theo vế trước.
      const scope = TODAY.test(part.text) || BEFORE.test(part.text) ? part.text : parts.slice(0, i + 1).map((p) => p.text).join(',') // prettier-ignore
      const past = !since && BEFORE.test(scope) && (!TODAY.test(scope.replace(/không còn|còn sống|còn (?:trẻ|nhỏ|đi)|(?:mới |vừa )?(?:ra|xuất) viện/gu, '')) || /từng|mất (?:vì|do)/u.test(scope)) // prettier-ignore
      const who = otherAt(text, part.at + h.to)
      const strong = STRONG.test(after) || STRONG.test(inside)
      const vivid =
        strong || /(?<!\p{L})(?:đang(?! khỏe)|giờ|chừ|tự nhiên)(?!\p{L})/u.test(whole + after)
      const hypothetical = supposed ? !/(?<!\p{L})(?:nhưng|mà) (?:giờ|chừ|đang)/u.test(text) : asking && !vivid // prettier-ignore
      mentions.push({
        symptom: h.symptom,
        danger: h.danger,
        subject: who ? 'other' : 'self',
        ...(who ? { who } : {}),
        time: past ? 'past' : 'current',
        ...(past && LATELY.test(scope) ? { recent: true } : {}),
        polarity: denied || gone || (later && !past) ? 'negative' : 'positive',
        hypothetical,
        severity: strong ? 'severe' : LIGHT.test(whole + after) ? 'mild' : 'unspecified',
        course: resolved
          ? 'resolved'
          : denied
            ? 'absent'
            : EASING.test(part.text)
              ? 'improving'
              : RISING.test(part.text)
                ? 'worsening'
                : past
                  ? 'unknown'
                  : 'ongoing',
      })
    }
  })
  const weight = (m) => (isActive(m) ? 2 : 0) + (m.danger ? 1 : 0)
  return mentions.sort((a, b) => weight(b) - weight(a))
}
export const hasIdiom = (line) => line.normalize('NFC').toLowerCase().search(IDIOM) >= 0
export const withoutIdioms = (line) =>
  line.normalize('NFC').replace(new RegExp(IDIOM.source, 'giu'), ' ')
// Câu hỏi về lúc nào cần cấp cứu, không phải lời gọi cấp cứu.
export const asksWhen = (line) =>
  /(?<!\p{L})(?:khi nào|khi mô|chừng nào|lúc nào|hồi nào)(?: \p{L}+){0,5} cấp cứu/iu.test(line)
// Lời tóm tắt soạn sẵn, không có tên triệu chứng nên đưa được vào vết Agent.
export function describeMention(m) {
  const who = m.subject === 'other' ? ' của người khác' : ''
  if (m.hypothetical) return 'Câu hỏi giả định'
  if (m.polarity === 'negative')
    return (m.course === 'resolved' ? 'Triệu chứng đã hết' : 'Lời phủ định') + who
  if (m.time === 'past') return 'Chuyện đã qua' + who
  return (m.course === 'improving' ? 'Triệu chứng đang đỡ' : 'Triệu chứng đang xảy ra') + who
}

// Lớp hiểu thứ hai cho lời đáp ngắn: ghép nghĩa của từng từ thay vì khớp nguyên câu.
// Chỉ kết luận khi mọi từ trong câu đều nằm trong vốn từ dưới đây. Có từ lạ thì để bộ luật chung
// xử lý câu đó như một lời kể, vì từ lạ có thể là một triệu chứng.
import { polarity, withoutOpener } from './polarity.js'

const words = (s) => s.trim().split(/\s+/).filter(Boolean)
const set = (s) => new Set(words(s))

// Tiếng địa phương đổi về một cách viết.
const SAME = {
  1: 'một',
  hổng: 'không', hông: 'không', hong: 'không', hỏng: 'không', hồng: 'không', hỗng: 'không',
  hẻm: 'không', khum: 'không', khổng: 'không', ko: 'không', 0: 'không', nỏ: 'không',
  chẳng: 'không', chả: 'không', chửa: 'chưa', mô: 'đâu', rứa: 'vậy', thế: 'vậy', chi: 'gì',
  chừ: 'giờ', ni: 'nay', nớ: 'đó', nấy: 'đó', hắn: 'nó', vô: 'vào', dùm: 'giùm', kiếng: 'kính',
  khoẻ: 'khỏe', ừa: 'ừ', ừm: 'ừ', ờ: 'ừ', rầu: 'rồi', rùi: 'rồi', xíu: 'chút', tí: 'chút',
  tẹo: 'chút', lát: 'chút', hoài: 'mãi', lẹ: 'nhanh', mau: 'nhanh', béng: 'mất', khuấy: 'mất',
  tiêu: 'mất', tuốt: 'mất', lộn: 'lẫn', bữa: 'hôm', mệ: 'bác', mạ: 'bác', tui: 'bác', tôi: 'bác',
  cơ: 'vậy', nghen: 'nha', hen: 'nha', hí: 'nha', hỉ: 'nha', nờ: 'nha', nhé: 'nha', nhá: 'nha',
} // prettier-ignore

const CALL = 'cháu con bác em cô chú ông bà mẹ cậu dì mợ anh chị mình'
const FILLER = set(
  CALL +
    ' ơi ạ à á nha nghe đó đấy đây kia này nè nì luôn mà chứ chớ hả há hà dạ vâng ừ ơ ủa ôi trời thôi thì là cái cả hết trơn trọi vậy nữa nó người trong thấy cảm cũng vẫn cứ còn đã đang vừa mới định sẽ phải rất quá lắm nhiều ít hơi chút miếng mấy phần nào mãi hẳn dần tự nhiên hôm nay qua trước kia tê sáng trưa chiều tối đêm khuya sớm mơi giờ hồi nãy lúc lâu ngày tới đến từ tới sau bây với cho được bị có không chưa rồi xong đâu gì sao đủ đều đúng khỏi lo yên tâm đừng nhờ giùm giúp xem coi thử tình hình như mọi khi bình thường ổn thật thiệt cơn nửa khoảng đỉnh lại lên ra đi vào về khác thay đổi chuyển biến ăn thua tốt làm liền ngay',
)
const MEDICINE = set(
  'uống thuốc đo làm viên vỉ nước ấm cơm ăn bữa dậy ngủ kịp nhớ đàng hoàng đầy đủ cẩn thận một hai ba bốn năm sáu bảy tám chín mười phút dặn theo đơn',
)
const MIND = set(
  'nhớ biết rõ chắc chắn khẳng lưỡng lự phân vân quên mất lẫn xộn lung tung chịu thua để ý già hay dám nói ai làm nổi trớt quớt lú trí não cái đó hình có lẽ',
)
const MOOD = set(
  'một đỡ bớt giảm khá nhẹ dịu êm dễ khó chịu khỏe tốt tỉnh tệ nặng dữ yếu thêm hơn càng cũ nguyên y hệt giống xấu uống thuốc nhõm lui thuyên cải thiện tiến triển',
)
// Triệu chứng nhẹ có thể được nhắc lại trong lời đáp: “vẫn mệt như hôm qua”, “không còn chóng mặt”.
const SYMPTOM = set(
  'đau mệt chóng mặt nhức đầu ho sốt choáng váng buồn nôn mỏi tê sưng phù khò khè',
)
const covered = (list, ...sets) => list.every((w) => FILLER.has(w) || sets.some((s) => s.has(w)))

const NEG = '(?:không|chưa|đâu có|làm gì có)'
const GOOD =
  '(?:đỡ|bớt|giảm|khá|nhẹ|dịu|êm|dễ chịu|thuyên giảm|cải thiện|lui|(?:khỏe|tốt|ổn|tỉnh)(?: khỏe)? (?:hơn|lên|ra|lại)|khỏe khỏe)'
const re = (s) => new RegExp(`(?<!\\p{L})(?:${s})(?!\\p{L})`, 'u')
const AGAIN = [
  re('(?:không|chưa)(?: có)? (?:nghe|hiểu)'),
  re('nghe(?: \\S+){0,2} (?:không|chưa)'),
  re('(?:không|chưa) kịp nghe'),
  re('(?:nói|nhắc|đọc|hỏi)(?: \\S+){0,4} (?:lại|to|lớn|rõ|chậm lại)'),
  re('(?<!biết |gì )(?:nói|hỏi|bảo)(?: (?:cái|câu))? (?:gì|sao)'),
  re('nói(?: \\S+)? nhanh quá'),
]
const ASKS = /^(?:(?:hả|gì|sao|cái gì|câu gì)(?: (?:hả|gì|vậy|cơ|con|cháu|đó|nha|à|ạ|ơi))*)$/u
const WAIT = [
  /^(?:(?:dạ|ừ|cháu|con|bác|thôi|hãy|à) )*(?:khoan|chờ|đợi|từ từ|thong thả|dừng|ngừng|giữ máy|chậm chậm|chậm thôi|chậm chút)(?= (?:khoan|đã|con|cháu|bác|chút|một|máy|lại|rồi|nha|thôi|hẵng|để|có|nghe|nói|chờ|từ từ|đi|ơi|cái|em|cô|chú|ông|bà)(?: |$)|$| ,)/u,
  re('(?:khoan|chờ|đợi)(?: \\S+)? (?:chút|đã|máy)'),
  re('(?:nói|hỏi) (?:từ từ|chậm chậm|chậm thôi)'),
  /^(?:(?:khoan|ừ|dạ) )?để bác(?: \S+){1,7} (?:đã|cái|chút|xem|coi)(?: (?:đã|cái|chút|con|cháu|nha|xem|coi))*$/u,
]
const DUNNO = [
  re('(?:không|chưa)(?: \\S+){0,2} (?:nhớ|biết|rõ|chắc|để ý|khẳng định)'),
  re('lưỡng lự|phân vân'),
  re('nhớ(?: lại)? không(?: (?:ra|nổi|được))?'),
  re('quên(?! (?:chưa |không |mất )?(?:uống|đo|thuốc|làm|lấy))'),
  /(?:^| |,)chịu(?: (?:thua|thôi|rồi|con|cháu|,)|$)/u,
  re('(?<!uống |uống thuốc )lẫn'),
  re('ai mà (?:nhớ|biết)'),
]
const WORSE = [
  re('(?:nặng|mệt|đau|tệ|yếu|dữ|xấu|nhức)(?: \\S+)? (?:hơn|thêm)'),
  re('càng(?: \\S+){0,3} (?:nặng|mệt|đau|tệ|yếu|dữ|nhức)'),
]
// “Uống mấy hôm mà chưa ăn thua gì”: đã uống nhưng chưa đỡ, không phải chưa uống.
const TOOK_IN_VAIN = re(
  'uống(?: \\S+){0,4} mà(?: \\S+){0,2} (?:không|chưa)(?: (?:thấy|có))* (?:ăn thua|nhúc nhích|thay đổi|chuyển|đỡ|bớt|khá)',
)
// “Hình như uống rồi, mà cũng có khi chưa”: chưa chắc, không phải chưa uống.
const MAYBE_TAKEN = /(?<!\p{L})(?:hình như|có khi|không chừng|chắc là)(?!\p{L})/u
const NOT_GOOD = re(`${NEG}(?: \\S+){0,3} ${GOOD}`)
const STAY = [
  // “Chẳng có gì biến chuyển” là chưa đỡ, không phải “không có gì”.
  re('(?:không|chưa)(?: (?:có|thấy|hề|gì|mấy))* (?:thay đổi|chuyển biến|biến chuyển|tiến triển)'),
  re('không(?: \\S+)? (?:khác|thay đổi|chuyển biến|ăn thua)'),
  re('(?:chưa|có)(?: \\S+)? (?:khác|thay đổi|chuyển biến|ăn thua)(?: \\S+)? (?:gì|đâu)'),
  re(
    '(?:vẫn|cũng|cứ|còn|thì|y|nguyên|hệt|giống|như)(?: (?:vẫn|cứ|còn|y|như|nguyên|cũng|hệt))* (?:vậy|cũ|nguyên|hôm qua|hôm trước|hôm kia|trước|mãi|mọi khi|đó)',
  ),
  /^(?:(?:bác|nó|giờ|hôm nay|thì|cũng|thấy) )*vẫn(?: còn)?(?: (?:đau|mệt|chóng mặt|nhức đầu|nhức|ho))?(?: (?:con|cháu|ơi|ạ|nha|đó|đấy|hoài|mãi|lắm|à|y|như|vậy|hôm qua|hôm trước|trước|cũ))*$/u,
]
const TAKE = '(?:uống|đo|làm|ăn)'
const NOT_TAKEN = [re('chưa'), re(`không(?: (?:có|kịp|được))? ${TAKE}`)]
const TAKEN = [
  re(`(?:có|đã|vừa|mới|nhớ|vẫn|cũng)(?: \\S+)? ${TAKE}`),
  re(`${TAKE}(?: \\S+){0,5} (?:rồi|xong|đủ|đều|hết|đầy đủ|đàng hoàng|hồi|lúc|từ|sớm)`),
]
const GONE = [
  re('(?:hết|khỏi)(?: \\S+)? (?:rồi|hẳn|nha|con|cháu)'),
  re('(?:hết|khỏi) (?:đau|mệt|chóng mặt|nhức|ho|sốt)'),
  re('không(?: (?:có|bị|còn|thấy|hề|phải|cảm|đau|mệt|sao|gì|làm|đâu|nữa|hết|nay|hôm|giờ))*'),
  re('(?:có|đâu có|làm)(?: (?:bị|thấy|làm|phải))*(?: (?:gì|sao|đau|mệt))+ đâu'),
  re('đâu có'),
]
const FINE = re('đúng|phải rồi|đã xong|xong|rồi|có')
// Chuyện cần đọc nguyên văn: số viên, uống nhầm, quên, hết thuốc.
const CAREFUL = re(
  'nhầm|lẫn|thêm|bù|quên|gấp đôi|hết thuốc|thuốc hết|sắp hết|hai viên|ba viên|bốn viên|nửa viên',
)
const LOST = re('không|ra|vào|đi|về|lên|biến|được|khác|bị')
const any = (list, line) => list.some((r) => r.test(line))

export function tidy(text) {
  return words(
    String(text)
      .normalize('NFC')
      .toLowerCase()
      .replace(/[“”"()]/g, ' ')
      .replace(/[,.…!?;:]+/g, ' , ')
      .replace(/ăn thu (?=chi|gì|đâu|mô)/g, 'ăn thua ')
      // “Êm rồi” bị nghe thành “em rồi”.
      .replace(/(?<=(?:nay|ni|chừ|giờ) )em(?= rồi)/g, 'êm'),
  )
    .map((w, i, all) => {
      // “Răng” là “sao”, trừ khi nói về cái răng.
      if (w === 'răng') return /^(?:đau|nhức|sâu|cái|hàm|nhổ|ê)$/.test(all[i - 1] || '') ? w : 'sao'
      // “Đau hông” là một chỗ đau, không phải “không”.
      if (w === 'hông' && /^(?:đau|bên|vùng|khớp|cái|xương|ngang)$/.test(all[i - 1] || '')) return w
      if (w === 'tê' && /^(?:bữa|hôm|ngày|bên)$/.test(all[i - 1] || '')) return 'kia'
      return SAME[w] || w
    })
    .join(' ')
    .replace(/^(?:, )+|(?: ,)+$/g, '')
}
function whole(line) {
  const list = words(line).filter((w) => w !== ',')
  if (!list.length || list.length > 14) return null
  const know = (...sets) => covered(list, ...sets)
  if (/(?:muốn|cho bác|nhờ) (?:hỏi|gặp|nói)/.test(line)) return null
  if (!/^(?:chưa|rồi) /.test(line)) {
    if (ASKS.test(line.replace(/ ,/g, '')) || (any(AGAIN, line) && list.length <= 12))
      return 'repeat'
  }
  // “Chưa, để lát đã con”, “Chưa, đợi ăn cơm xong” là chưa uống, không phải xin chờ.
  const lead = /^(?:(?:dạ|bác|ừ) )*chưa(?: |$)/.test(line)
  if (TOOK_IN_VAIN.test(line)) return 'same'
  if (MAYBE_TAKEN.test(line) && /rồi/.test(line) && /chưa/.test(line)) return 'unsure'
  if (!lead && any(DUNNO, line) && know(MIND, MEDICINE)) return 'unsure'
  if (!lead && any(WAIT, line)) return 'pause'
  if (
    any(WORSE, line) &&
    !re(`${NEG}(?: \\S+){0,2} (?:nặng|mệt|đau|tệ|yếu|dữ|nhức)`).test(line) &&
    know(MOOD, SYMPTOM)
  )
    return 'worse'
  const mood = re(GOOD).test(line)
  const dose = /uống|thuốc|đo /.test(line)
  const after = re(
    `uống(?: thuốc)?(?: (?:vào|xong|rồi|hôm qua))?(?: (?:thì|là|thấy|cũng|có))* ${GOOD}`,
  ).test(line)
  if ((mood || any(STAY, line)) && know(MOOD, SYMPTOM) && (!dose || after)) {
    if (NOT_GOOD.test(line) || (any(STAY, line) && !mood)) return 'same'
    if (mood && !any(STAY, line)) return 'better'
    return mood && /vẫn/.test(line) ? 'unclear' : 'better'
  }
  if (dose || /chưa/.test(line)) {
    if (!know(MEDICINE) && !(know(MEDICINE, MIND) && /chưa/.test(line))) return null
    if (any(NOT_TAKEN, line)) return /không|chưa(?! nữa$| nhớ)/.test(line) ? 'not_done' : null
    if (CAREFUL.test(line)) return null
    return any(TAKEN, line) ? 'confirm' : null
  }
  if (any(GONE, line) && know(SYMPTOM, MOOD)) return 'deny'
  // “Ra rồi con ơi” có thể là “ho ra máu rồi con ơi” bị mất chữ, nên không coi là “rồi”.
  if (know() && list.length <= 7 && FINE.test(line) && !LOST.test(line)) return 'confirm'
  return null
}

// Lời đáp rõ ở đầu câu, phần sau chỉ kể thêm: “Chưa, thuốc còn nguyên”, “Rồi, con gái đưa thuốc rồi”.
const LEAD =
  /^((?:(?:dạ|bác|ừ|ôi|con|cháu|giờ|hôm nay|sáng nay|có) )*(?:uống xong|uống|đo|làm)?(?: ?)(?:rồi|chưa(?: uống| đo)?(?: đâu)?|xong))(?: (?:con|cháu|nha|ạ|ơi))* (?:, )?(.+)$/u
const WORRY = re(
  'đau|mệt|chóng|nhức|ho|sốt|choáng|tê|sưng|khó|tức|ngất|máu|nôn|ngã|viên|nhầm|lẫn|quên|thêm|bù|liều|nhưng|hết thuốc|không|huyết áp|ngứa|mẩn|phát ban|tiêu chảy|trên',
)
// Có nhắc tên một triệu chứng, kể cả khi nói là không còn.
export const namesSymptom = (text) =>
  words(tidy(text)).some((w) => SYMPTOM.has(w) && !['đau', 'đầu', 'mặt'].includes(w))

// “Có chứ sao không” là lời khẳng định dù kết thúc bằng “không”. Ngược lại, “có mô”, “đâu có uống”,
// “làm gì có” là lời phủ định dù có chữ “có”. Hai kiểu này phải xét trước mọi luật khác.
const PRE = '(?:(?:dạ|bác|ừ|à|thì|giờ|nay|hôm nay|sáng nay|,|cháu|con) )*'
const POST =
  '(?: (?:con|cháu|nha|ơi|ạ|đó|đấy|mà|rồi|,|được|hết|nữa|này|cả|hí|chứ|chớ|đừng lo|khỏi lo))*$'
const OF_COURSE = new RegExp(
  '^' +
    PRE +
    '(?:có|uống|rồi|đo|làm)(?: (?:uống|thuốc|rồi|đo|có|xong))*(?: (?:chứ|chớ|mà|,))* sao (?:mà |lại )?không' +
    POST,
  'u',
)
const NEVER = new RegExp(
  '^' +
    PRE +
    '(?:(?:còn|có)(?: (?:mệt|chóng mặt|nhức đầu|ho|sốt|buồn nôn)) đâu|(?:đâu có|làm gì có|có)(?: (uống|đo|làm|ăn))(?: thuốc)?(?: gì)? đâu|(?:đâu có|làm gì có)(?: (uống|đo|ăn))?(?: thuốc)?(?: gì)?(?: đâu)?|có(?: (?:bị|thấy))?(?: gì)? đâu)' +
    POST,
  'u',
)
const OVER = new RegExp('^' + PRE + '(?:hết|khỏi)(?: (?:rồi|hẳn|trơn|đau|luôn))+' + POST, 'u')
const MAYBE_NOT = new RegExp(
  '^' +
    PRE +
    '(?:(?:tự )?mình )?(?:đã|nó|nào|là) (?:uống|đo)(?: thuốc)?' +
    POST.replace('|rồi', ''),
  'u',
)
// “Gì hết”, “sao cả” chỉ đi với câu phủ định. Nghe ra “có gì hết” là máy đã làm mất chữ “không”.
const LOST_NO = new RegExp(
  '^' + PRE + '(?:nó )?(có|uống|đo|thấy|bị)(?: \\p{L}+)? (?:gì|sao) (?:hết|cả)' + POST,
  'u',
)
// “Chưa uống thuốc” mất chữ đầu thành “uống thuốc”. Không có “rồi”, “có”, “xong” thì hỏi lại.
const BARE = new RegExp(
  '^' + PRE + '(?:(?:uống|đo)(?: thuốc)?(?: hết)?|hẳn(?: rồi)?|gì có)' + POST.replace('|rồi', ''),
  'u',
)
const COPULA = new RegExp('^' + PRE + 'có còn(?: (?:bị|thấy))? đâu' + POST, 'u')
const normalized = (text) => text.normalize('NFC').toLowerCase()
export function emphatic(text) {
  const line = withoutOpener(tidy(text))
  const plain = normalized(text)
  // “Có còn đâu” rất giống “có còn đau”, nên hỏi lại. “Có còn mô” thì rõ.
  if (COPULA.test(line)) return /(?<!\p{L})đâu/u.test(plain) ? 'unclear' : 'deny'
  const side = polarity(line)
  if (side) return side
  const lost = line.match(LOST_NO)
  if (lost) return /uống|đo/.test(lost[0]) ? 'not_done' : 'deny'
  if (BARE.test(line) || /^hẳn rồi/.test(line)) return 'unclear'
  if (OF_COURSE.test(line)) return 'confirm'
  // “Ừ, hết rồi” là đã hết, không phải “ừ, còn”.
  if (OVER.test(line)) return 'deny'
  // Speech to Text nghe “nỏ uống” (chưa uống) thành “đã uống”, “nó uống”. Thiếu “rồi”, “xong” thì hỏi lại.
  if (MAYBE_NOT.test(line)) return 'unclear'
  const no = line.match(NEVER)
  if (!no) return null
  // “Có đâu” rất giống “có đau” nên vẫn hỏi lại, còn “có mô” thì rõ.
  if (/(?<!\p{L})có đâu/u.test(plain)) return 'unclear'
  return no[1] || no[2] ? 'not_done' : 'deny'
}
export function meaning(text) {
  const line = tidy(text)
  const full = whole(line)
  if (full) return full
  const [, head, rest] = line.match(LEAD) || []
  if (!head || WORRY.test(rest) || words(rest).length > 10) return null
  const negative = /chưa/.test(head)
  if (negative ? /rồi|xong$/.test(rest) : /chưa/.test(rest)) return null
  return negative ? 'not_done' : 'confirm'
}

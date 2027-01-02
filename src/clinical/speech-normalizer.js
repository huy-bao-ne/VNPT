// Chuẩn hóa lời Speech to Text nghe được trước khi bộ luật và SmartBot đọc.
// Ba lớp, từ chắc tới đoán:
//   1. Tiếng địa phương rõ nghĩa: “hổng”, “nỏ” là “không”.
//   2. Chữ nghe nhầm: “sùi lơ” là “xụi lơ”, “đứng hỏng được” là “đứng không được”. Chỉ sửa khi chữ
//      nghe ra không có nghĩa ở chỗ đó: “máy đo hỏng rồi” được giữ nguyên.
//   3. Lời đáp ngắn nghe nhầm (rehearAnswer): chỉ thử khi câu vẫn chưa hiểu được.
// Lời lưu trong cuộc gọi luôn là lời gốc. Câu đã sửa lưu riêng bên cạnh để đối chiếu.
// Luật không phụ thuộc tệp khác trong dự án, để bộ luật khẩn dùng được mà không bị vòng.

// “Hổng đau”, “nỏ có”, “hông biết” đều là “không”. Riêng “hông” còn là một phần cơ thể nên chỉ đổi
// khi đứng đầu câu hoặc trước động từ: “đau hông” vẫn giữ nguyên.
const DIALECT = [
  [/(?<!\p{L})(h)ổng(?!\p{L})/giu, 'không'],
  [/(?<!\p{L})(n)ỏ(?!\p{L})/giu, 'không'],
  [
    /(?<!\p{L}|(?:bên|cái|vùng|phần|đau|khớp) )(h)ông(?=\s+(?:có|bị|đau|khó|thở|thấy|biết|nhớ|rõ|sao|được|đỡ|bớt|uống|cần|còn|chắc|nghe|dậy|tỉnh|nổi|cầm)(?!\p{L}))/giu,
    'không',
  ],
  [/(?<=^|[,.!?]\s*)(h)ông(?=\s*(?:$|[,.!?]|con|cháu|đâu))/giu, 'không'],
]
// Chữ có dấu phân biệt được “xỉu” với “chút xíu”, nên xử lý trước khi bỏ dấu.
DIALECT.push(
  [/(?<!(?:ngất|chết) )(?<!\p{L})(x)ỉu(?!\p{L})/giu, 'ngất xỉu'],
  [/(?<!\p{L})(n)gất(?! xỉu)(?!\p{L})/giu, 'ngất xỉu'],
)
export const dialect = (text) =>
  DIALECT.reduce(
    (s, [re, to]) =>
      s.replace(re, (_, h) => (h === h.toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to)),
    text.normalize('NFC'),
  )
const L = '(?<!\\p{L})'
const R = '(?!\\p{L})'
const fix = (from, to) => [new RegExp(L + '(?:' + from + ')' + R, 'giu'), to]
const END = '(?= *(?:$|,|con|cháu|nha|nờ|thôi|đó|à|ạ|ơi|nữa|hết))'

const ANSWERS = [
  // rứa
  fix(
    '(?<=(?:vẫn|cứ|cũng|y|ý|như|chi|gì|đúng|nó|hắn|giờ|chừ|qua|trước|phải) )(?:rửa|rữa|rựa|rủa|hứa|sứa|ria|đứa|dứa|vứa)' +
      END,
    'rứa',
  ),
  fix('^(?:sửa chữa|hứa rữa|rửa rữa|rứa rửa|rửa rứa)(?= thôi)', 'rứa rứa'),
  fix('(?<=(?:vẫn|cũng|còn) )ý(?= (?:rứa|rửa|chang|như|vậy))', 'y'),
  // mô đứng cuối câu phủ định
  fix(
    '(?<=(?:không|chưa|nỏ|rõ|đỡ|biết|nhớ)(?: \\p{L}+){0,3} )(?:mổ|mua|mồ|mỗ|mộ|muôn|1)' + END,
    'mô',
  ),
  fix('(?<=(?:không có|có) )răng (?:mua|mổ|mồ|1)', 'răng mô'),
  // nỏ: chỉ đổi khi phía sau có “chi”, “mô”, “răng”, vì câu khẳng định không dùng các chữ này
  fix(
    '(?:nó|nhỏ|nói|nọ)(?= (?:còn |có |thấy |bị |biết |nhớ |uống |đỡ |để )?(?:\\p{L}+ )?(?:chi|mô|răng)(?!\\p{L}))',
    'nỏ',
  ),
  fix('(?<=^(?:mẹ|mệ|tui|tôi|bác) )(?:nói|nó|nhỏ)(?= (?:nhớ|biết)(?: |$))', 'nỏ'),
  // đỡ, bớt
  fix('(?<=(?:thấy|vô|vào) )(?:được|đợi|để|đợ|đã)(?= *(?:$|hơn|rồi|chi|gì|nhiều|con|cháu))', 'đỡ'),
  fix('(?<=(?:nay|ni|chừ|giờ) )(?:đợi|đỡi|đợ)(?= (?:rồi|hơn|nhiều))', 'đỡ'),
  fix('(?<=(?:chưa|không) )(?:rõ|đã|để)(?= (?:mấy|mô|mua|mổ|chi|hơn))', 'đỡ'),
  fix('(?<=(?:thấy|nhẹ|cũng|nay|ni) )mất(?= (?:rồi|nhiều|hơn))', 'bớt'),
  fix('ăn thu(?= (?:chi|gì|đâu|mô))', 'ăn thua'),
  // các lời đáp ngắn khác
  fix('^có 2(?= (?:con|cháu) ơi)', 'còn hoài'),
  fix('^nó(?= (?:lớn|to) (?:lên|hơn))', 'nói'),
  fix('^khoan cộng', 'khoan con'),
  fix('nút(?= (?:xong|viên|thuốc))', 'nuốt'),
  // “con nờ” ở cuối câu bị nghe thành “không nở”.
  fix('(?<=rồi,? )không (?:nở|nờ|nợ|nỡ)(?=[.! ]*$)', 'con nờ'),
  fix('quên (?:bánh|bén|béng|buốt|tuốc|đánh) mất', 'quên mất'),
  fix('^(?:trừ|từ)(?= (?:không|chưa|nỏ|đỡ|thấy) )', 'chừ'),
  fix('(?<=^(?:\\p{L}+ ){0,2}không )đâu nữa$', 'đau nữa'),
  fix('^răng(?= (?:hết|cả)$)', 'không răng'),
  fix('(?<=(?:nay|ni|chừ|giờ|thấy) )(?:khe|khẽ|khoe)(?= (?:hơn|rồi|lại))', 'khỏe'),
  fix('(?:nhỏ|nói|nó|nọ) (?:mì|mỹ|mị) chi', 'nỏ bị chi'),
  fix('lặng(?= (?:thêm|hơn|lên))', 'nặng'),
  fix('^(?:bừa|bửa|bữa|vừa)(?: ni| nay)? nàng(?= hơn)', 'bữa ni nặng'),
  fix('đâu(?= thêm)', 'đau'),
  fix('(?<=^chưa )bước(?= (?:mô|mua|chi|gì))', 'bớt'),
  fix('(?:khe|khỏa|khoẻ|khỏe) (?:khe|khoẻ|khỏe)', 'khỏe khỏe'),
  fix('^biết mô', 'không biết mô'),
  fix('^(?:bác |tui |tôi )?quên uống rồi,? chưa uống(?: thuốc)?$', 'chưa uống'),
  fix('có (?:nhớ|chữa|chớ|chợ) răng không', 'có chớ răng không'),
]
const DANGERS = [
  fix('(?:sùi|xùi|sụi|xúi|súi|xui|sui) (?:lơ|lờ|lở|lợ)', 'xụi lơ'),
  fix('(?:mở|mổ|mữa|mưa|mỡ|mọc)(?= ra (?:(?:cả|toàn|nhiều|1|một|ngụm|cục|búng) ){0,3}máu)', 'mửa'),
  fix('(?<=(?:đau|nhức) đầu như )(?:bố|bò|bổ|bộ|búa)(?! bổ)', 'búa bổ'),
  fix('(?<=(?:mới|vừa|sắp|muốn|suýt) )mất(?= (?:1|một) (?:cái|lúc)|$)', 'ngất'),
  fix('(?:đến|đỡ|đợ|đờ|đơ|đớ) (?:lưỡi|lưởi|lười)', 'đớ lưỡi'),
  fix('(?<=nói )nhớ (?:lưỡi|lưởi)', 'đớ lưỡi'),
  fix('(?<=nói )(?:đỡ|đợ|đờ|đơ|đớ) (?:nổi|lời)(?= (?:rồi|quá|lắm)|$)', 'đớ lưỡi'),
  fix('(?:tức|đau|nặng) (?:được|ngược|ngựa|mực|nực)(?= (?:dữ|quá|lắm|ghê))', 'tức ngực'),
]
// Chữ nghe nhầm của “không”. Đây là nhóm duy nhất được thêm nghĩa phủ định, nên phải đứng ngay sau
// một việc làm (“thở hỏng nổi”) hoặc ngay sau người nói (“tui hỏng thấy”).
const ABLE =
  'đứng|ngồi|đi|dậy|bước|thở|hít|nói|nuốt|ngủ|ăn|uống|nhìn|nghe|nhấc|giơ|cầm|nắm|cử động|nhúc nhích|chịu|nhớ|co|duỗi|đỡ'
const NO = [
  fix(
    `(?<=${L}(?:${ABLE}) )(?:hỏng|hồng|hỗng|hóng)(?= (?:được|nổi|kịp|ra|vô|vào|lên|có))`,
    'không',
  ),
  fix(
    '(?<=(?:^|[,.!?] *|(?:tôi|tui|bác|mệ|dạ|nay|giờ|chừ|cũng) ))(?:hỏng|hồng|hỗng|hóng)(?= (?:có|còn|thấy|bị|biết|nhớ|uống|đau|đỡ|sao|dám|được|kịp))',
    'không',
  ),
  fix(
    '(?:chẳng|chả)(?= (?:có|còn|thấy|bị|biết|nhớ|uống|đau|đỡ|bớt|thở|nói|đi|sao|được|nhìn))',
    'không',
  ),
]
// Giọng Bắc lẫn “l” với “n”, chỉ sửa ở cụm nói về cơ thể.
const NORTH = [
  fix('(?<=(?:khó|không|chẳng) )lói', 'nói'),
  fix('lôn(?= (?:ra|ọe|mửa|hết|thốc))', 'nôn'),
  fix('(?<=(?:tê|liệt|yếu|đau) )lửa người', 'nửa người'),
  fix('nưỡi', 'lưỡi'),
  fix('(?<=(?:bị|chân|tay|người) )niệt', 'liệt'),
  fix('(?<=(?:miệng|mồm|mặt)(?: \\p{L}+)? )nệch', 'lệch'),
]
// Đổi về tiếng phổ thông để SmartBot và người đọc dễ hiểu. Không đụng tới chữ phủ định.
const PLAIN = [
  fix('(?<=(?:không|chưa|thấy|có|bị|còn|khác|nói|hỏi|làm)(?: \\p{L}+)? )chi(?! (?:tiết|phí|nhánh|trả|em|bộ))', 'gì'), // prettier-ignore
  fix('khi mô', 'khi nào'),
  fix('(?<=(?:không|chưa)(?: \\p{L}+){0,3} )mô', 'đâu'),
  fix('(?:bữa|hôm) ni', 'hôm nay'),
  fix('bữa (?:qua|hôm qua)', 'hôm qua'),
  fix('chừ', 'giờ'),
  fix('rứa', 'vậy'),
]
const NEGATION = /(?<!\p{L})(?:không|chưa|chẳng|chả|đừng)(?!\p{L})/giu
const negations = (s) => (s.match(NEGATION) || []).length
export const isPlainAscii = (s) => !/[^\x00-\x7f]/.test(s)
// Trả { original, text, changes }. Nhóm nào không được phép đổi nghĩa phủ định mà làm số chữ phủ
// định thay đổi thì bị bỏ qua. Chữ hoa của phần không đổi được giữ, để bước che tên vẫn nhận ra.
export function normalizeSpeech(text) {
  const original = String(text ?? '')
  const changes = []
  let line = original.normalize('NFC')
  const note = (kind, next) => {
    if (next === line) return
    changes.push({ kind, from: line, to: next })
    line = next
  }
  const run = (kind, rules, negative = false) => {
    for (const [re, to] of rules) {
      const next = line.replace(re, (m) =>
        /^\p{Lu}/u.test(m) ? to[0].toUpperCase() + to.slice(1) : to,
      )
      if (next === line) continue
      if (negative || negations(next) === negations(line)) note(kind, next)
    }
  }
  note('dialect', dialect(line))
  run('heard', NO, true)
  run('heard', DANGERS)
  run('heard', NORTH)
  run('dialect', PLAIN)
  return { original, text: changes.length ? line : original, changes }
}
// Lời đáp ngắn nghe nhầm. Gọi sau cùng, khi câu chuẩn hóa vẫn chưa hiểu được.
export function rehearAnswer(text) {
  const line = text.normalize('NFC').toLowerCase()
  const out = ANSWERS.reduce((s, [re, to]) => s.replace(re, to), line)
  return out === line ? null : out
}

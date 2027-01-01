// Speech to Text viết nhầm tiếng địa phương thành tiếng khác: “rứa” thành “rửa”, “nỏ” thành “nó”,
// “đỡ” thành “được”. Chỉ thử sửa khi câu chưa hiểu được, và chỉ trong ngữ cảnh mà chữ nghe ra
// không có nghĩa. Lời lưu trong cuộc gọi vẫn là lời máy nghe được.
const L = '(?<!\\p{L})'
const R = '(?!\\p{L})'
const fix = (from, to) => [new RegExp(L + '(?:' + from + ')' + R, 'gu'), to]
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
  fix('(?:mở|mổ|mữa|mưa|mỡ) ra máu', 'mửa ra máu'),
  fix('(?<=(?:đau|nhức) đầu như )(?:bố|bò|bổ|bộ|búa)(?! bổ)', 'búa bổ'),
  fix('(?<=(?:mới|vừa|sắp|muốn|suýt) )mất(?= (?:1|một) (?:cái|lúc)|$)', 'ngất'),
  fix('(?:đến|đỡ|đợ|đờ|đơ|đớ) (?:lưỡi|lưởi|lười)', 'đớ lưỡi'),
  fix('(?<=nói )nhớ (?:lưỡi|lưởi)', 'đớ lưỡi'),
  fix('(?<=nói )(?:đỡ|đợ|đờ|đơ|đớ) (?:nổi|lời)(?= (?:rồi|quá|lắm)|$)', 'đớ lưỡi'),
  fix('(?:tức|đau|nặng) (?:được|ngược|ngựa|mực|nực)(?= (?:dữ|quá|lắm|ghê))', 'tức ngực'),
]
const apply = (rules, text) => {
  const line = text.normalize('NFC').toLowerCase()
  const out = rules.reduce((s, [re, to]) => s.replace(re, to), line)
  return out === line ? null : out
}
export const rehearAnswer = (text) => apply(ANSWERS, text)
export const rehearDanger = (text) => apply(DANGERS, text)

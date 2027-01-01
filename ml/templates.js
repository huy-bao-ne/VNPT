// Mẫu câu để mở rộng dữ liệu huấn luyện. Chữ trước dấu hai chấm là các loại câu hỏi hợp với lời đáp
// (m thuốc, s triệu chứng, o hỏi chung, d dấu hiệu nguy hiểm, t diễn tiến, c hỗ trợ, h cần gì khác).
// {từ} được thay theo cách nói của từng miền, [a|b] là một trong các cách nói.
export const WORDS = {
  north: {
    me: 'bác|bác|tôi|cô',
    you: 'cháu',
    e: '|cháu ạ|nhé cháu|đấy|cháu ơi|đấy cháu ạ',
    no: 'không|chẳng|chả',
    nay: 'hôm nay|sáng nay',
    qua: 'hôm qua|tối qua',
    truoc: 'hôm trước|mấy hôm trước|hôm kia',
    gi: 'gì',
    dau: 'đâu',
    vay: 'thế|vậy',
    gio: 'giờ|bây giờ',
    lam: 'lắm|quá',
    sao: 'sao',
    vo: 'vào',
    nay2: 'này',
    chut: 'một tí|một chút|tí',
    nua: 'nữa',
    hang: 'ông hàng xóm|bà bạn bác|ông anh bác',
    nha: 'ông nhà tôi|bà nhà tôi|mẹ tôi|bố tôi|chồng tôi',
    te: 'ngã',
    non: 'nôn',
  },
  central: {
    me: 'tui|tui|mệ|bác',
    you: 'con',
    e: '|con ơi|con nờ|hí|con hí|đó con',
    no: 'nỏ|không|không',
    nay: 'bữa ni|hôm ni|sáng ni',
    qua: 'bữa qua|hôm qua|khi hôm',
    truoc: 'bữa trước|bữa tê|hôm tê',
    gi: 'chi',
    dau: 'mô',
    vay: 'rứa',
    gio: 'chừ|bây chừ',
    lam: 'lắm|dữ|quá',
    sao: 'răng',
    vo: 'vô',
    nay2: 'ni',
    chut: 'một chút|xíu|chút xíu',
    nua: 'nữa',
    hang: 'ông hàng xóm|o em tui|ông anh tui',
    nha: 'ông nhà tui|mạ tui|ba tui|vợ tui|con tui',
    te: 'té|bổ',
    non: 'mửa',
  },
  south: {
    me: 'tui|tui|bác',
    you: 'con',
    e: '|con ơi|nghen|nha con|đó con|con',
    no: 'hổng|hông|không',
    nay: 'bữa nay|hôm nay|sáng nay',
    qua: 'hôm qua|bữa qua|hồi hôm',
    truoc: 'bữa trước|bữa hổm|mấy bữa trước',
    gi: 'gì',
    dau: 'đâu',
    vay: 'vậy',
    gio: 'giờ|bây giờ',
    lam: 'lắm|quá|dữ lắm|quá trời',
    sao: 'sao',
    vo: 'vô',
    nay2: 'này',
    chut: 'một chút|xíu|chút xíu',
    nua: 'nữa',
    hang: 'ông hàng xóm|chị Ba tui|ông anh tui',
    nha: 'ông xã tui|má tui|ba tui|bà xã tui|con tui',
    te: 'té',
    non: 'ói',
  },
}
export const TEMPLATES = {
  confirm: `
m:{me} uống [lúc|hồi] [sáu|bảy|tám] giờ rồi {e}
m:uống [rồi|xong rồi] {e}
m:[có|ừ|dạ], {me} uống rồi {e}
m:{me} vừa uống xong {e}
m:uống [sau bữa sáng|trước khi ăn|lúc ăn cháo] rồi {e}
m:[con gái|con trai|con dâu|cháu nội] [đưa|lấy|nhắc] {me} uống rồi {e}
m:thuốc [huyết áp|tiểu đường|tim] {me} uống rồi {e}
m:{me} uống đủ [hai|ba] viên theo đơn rồi {e}
m:{me} [nhớ|có nhớ] uống rồi {e}
m:uống rồi, {me} {no} quên {dau} {e}
m:{me} uống [đầy đủ|đều đặn|đúng giờ] [rồi|mà] {e}
m:ngày nào {me} cũng uống {e}
m:đã uống với [nước ấm|ly nước lọc] rồi {e}
mc:rồi {e}
mc:[xong|đủ|đã] rồi {e}
msdc:[đúng|phải] [rồi|vậy] {e}
msd:[có|ừ có|dạ có] {e}
sd:[ừ|dạ], {me} có bị {e}
s:còn [chóng mặt|mệt|nhức đầu] {e}
s:{nay} {me} vẫn còn [chóng mặt|mệt|nhức đầu] {chut} {e}
s:có, [lâu lâu|thỉnh thoảng|chốc chốc] lại bị {e}
s:[ừ|dạ], còn {e}
d:có, {me} hay [hoa mắt|nhức sau gáy|hụt hơi khi leo dốc] {e}
d:có bị {e}
c:[phòng khám|cô y tá|bác sĩ] gọi cho {me} rồi {e}
c:{me} được [hỗ trợ|giúp|hướng dẫn] rồi {e}
c:có người [gọi lại|điện lại|tới nhà] rồi {e}
c:nhận được [thuốc|hỗ trợ] rồi {e}`,
  deny: `
sd:{no} có {e}
sd:{no} [bị|thấy|còn] {gi} {e}
sd:{no} có {gi} hết {e}
s:{me} hết [chóng mặt|mệt|nhức đầu] rồi {e}
s:hết rồi {e}
s:hết từ [{qua}|{truoc}] rồi {e}
s:{nay} {no} còn [chóng mặt|mệt|nhức đầu] {nua} {e}
s:{no} còn {nua} {e}
s:khỏi [hẳn|hoàn toàn] rồi {e}
s:[dạ|ờ] {no}, {me} khỏe rồi {e}
s:{gio} thì {no} thấy {gi} {nua} {e}
sd:có {gi} {dau} {e}
sd:{me} có bị {gi} {dau} {e}
sd:{no} {sao} {e}
sd:làm {gi} có {e}
d:{me} {no} bị [cái|dấu hiệu] nào {e}
d:{no}, {me} [thở|đi lại] bình thường {e}
d:mấy [cái|thứ] đó {me} {no} có {e}
d:{no} hụt hơi {gi} {e}
h:{no} cần {gi} {nua} {e}
h:thôi, {no} có {gi} {nua} {dau} {e}
h:vậy thôi, cảm ơn {you}
h:{no}, {vay} là đủ rồi {e}
h:{me} {no} cần giúp {gi} thêm {e}
h:hết rồi, {no} còn {gi} {nua} {e}
sd:tuyệt nhiên {no} {e}
s:đầu óc [tỉnh táo|nhẹ tênh] rồi, {no} bị {nua} {e}`,
  not_done: `
mc:chưa {e}
m:{me} chưa uống {e}
m:chưa, {me} [quên|quên mất] {e}
m:chưa kịp uống {e}
m:{nay} {me} chưa uống [viên nào|{gi}] {e}
m:[lát|{chut} nữa|trưa|tối] {me} mới uống {e}
m:[lát|{chut} nữa] ăn xong {me} uống {e}
m:đợi [ăn cơm|ăn sáng|con về] rồi {me} uống {e}
m:{me} quên uống rồi {e}
m:{me} [đang định|tính|sắp] uống {e}
m:{me} mới ngủ dậy, chưa uống {e}
m:{no} uống {e}
m:{nay} {me} {no} uống {e}
m:{me} đã uống {dau} {e}
m:có uống {dau} {e}
m:uống {gi} {dau} {e}
m:{no}, chưa uống {e}
m:thuốc [còn|vẫn] để [trên bàn|trong tủ], chưa [đụng|rớ] tới {e}
m:{me} bỏ [cữ|liều|bữa] sáng rồi {e}
m:bận quá nên chưa uống {e}
m:{me} [ngại|lười] uống nên bỏ rồi {e}
m:chưa, hết nước ấm nên {me} chưa uống {e}
c:chưa [ai|thấy ai] [gọi|liên lạc|hỏi han] {e}
c:chưa được [hỗ trợ|giúp] {gi} {e}
c:{me} vẫn đang [chờ|đợi] {e}
c:{no} thấy ai gọi {e}
c:chưa nhận được {gi} {e}
c:có ai gọi {dau} {e}`,
  better: `
sto:[đỡ|bớt|giảm] rồi {e}
sto:[đỡ|bớt] nhiều rồi {e}
sto:{nay} {me} [đỡ|khỏe|khá] hơn {e}
sto:{me} thấy [đỡ|nhẹ|dễ chịu|khỏe] hơn {qua} {e}
sto:cũng [đỡ|bớt] [đỡ|được {chut}] {e}
sto:có [đỡ|bớt|giảm] {e}
sto:[đỡ|bớt] được [một nửa|năm sáu phần|phần nào] {e}
sto:uống thuốc {vo} thấy [đỡ|nhẹ] hẳn {e}
st:{no} còn [nặng|mệt|đau] như {qua} {e}
st:{no} đến nỗi như {truoc} {e}
sto:[khá|tốt] lên rồi {e}
sto:trong người [nhẹ nhõm|dễ chịu|thoải mái] hơn rồi {e}
sto:{gio} [êm|dịu] rồi {e}
s:[bớt|đỡ] [chóng mặt|mệt|nhức đầu] rồi {e}
sto:mỗi ngày mỗi [đỡ|khá] {e}
sto:{me} ăn ngủ được hơn rồi {e}
sto:đỡ hơn {truoc} nhiều {e}
sto:{me} [đi lại|dậy] được rồi, khỏe hơn {e}
sto:coi như đỡ [tám|chín] phần rồi {e}
st:còn {chut} thôi, [đỡ|bớt] nhiều rồi {e}
sto:hồi phục [dần|từ từ] rồi {e}
sto:{nay} [tỉnh|khỏe] ra rồi {e}`,
  same: `
sto:vẫn {vay} {e}
sto:cũng {vay} thôi {e}
sto:vẫn như {qua} {e}
sto:y [như|nguyên|hệt] {truoc} {e}
sto:chưa [đỡ|bớt|giảm] {e}
sto:chưa [đỡ|bớt] {gi} {e}
sto:{no} [đỡ|bớt] {gi} hết {e}
sto:{no} khác {gi} {truoc} {e}
sto:có [đỡ|bớt] {dau} {e}
sto:[đỡ|bớt] {gi} mà [đỡ|bớt] {e}
sto:uống thuốc rồi mà chưa [đỡ|bớt] {e}
sto:chưa thấy [thay đổi|chuyển biến|khác] {gi} {e}
sto:{me} thấy vẫn [cũ|như cũ|y cũ] {e}
s:vẫn còn [chóng mặt|mệt|nhức đầu] như {qua} {e}
sto:vẫn [hoài|mãi] {vay} {e}
sto:[cứ|nó cứ] {vay} [hoài|mãi|suốt] {e}
sto:{no} hơn {no} kém {e}
sto:chẳng ăn thua {gi} {e}
sto:tình hình [như cũ|vẫn {vay}] {e}
sto:{nay} cũng như {qua} thôi {e}
sto:vẫn còn nguyên {e}`,
  worse: `
sto:[nặng|mệt|đau|tệ] hơn {e}
sto:[nặng|mệt|đau|tệ] hơn {qua} {e}
sto:{nay} {me} [mệt|nặng|đau|yếu] hơn {e}
sto:{nay} [nặng|mệt|đau] thêm {e}
sto:càng ngày càng [mệt|nặng|đau|tệ|yếu] {e}
sto:{me} thấy [xấu|tệ|kém] đi {e}
sto:[tăng|nặng] lên rồi {e}
s:{nay} [chóng mặt|nhức đầu|mệt] nhiều hơn {e}
s:[chóng mặt|nhức đầu] [dày|dữ] hơn {truoc} {e}
sto:{no} đỡ mà còn [nặng|mệt|đau] hơn {e}
sto:{no} bớt mà lại tăng {e}
sto:uống thuốc rồi mà còn [mệt|nặng|đau] hơn {e}
sto:từ {qua} tới {gio} [mệt|đau|nặng] hơn {e}
sto:{me} [đuối|yếu|xuống sức] hơn {truoc} {e}
sto:so với {truoc} thì [tệ|nặng|kém] hơn {e}
sto:bệnh [nặng|trở nặng] thêm rồi {e}
sto:hình như nặng hơn {e}
sto:đêm qua [mệt|đau|khó chịu] hơn mọi đêm {e}
sto:mỗi [ngày|bữa] mỗi [nặng|mệt|tệ] {e}
sto:{gio} khó chịu hơn hồi sáng {e}
sto:cơn [đau|mệt|chóng mặt] [tới|đến] nhiều hơn {e}
sto:trước ít, {gio} nhiều hơn {e}
sto:{me} ăn kém hơn, người mệt hơn {e}
sto:chân [sưng|phù] to hơn {truoc} {e}
sto:ho nhiều hơn {truoc} {e}
sto:[đi|leo] vài bước đã mệt hơn trước {e}`,
  unsure: `
msdtc:{me} {no} [nhớ|rõ|chắc] {e}
m:{me} quên mất là uống chưa rồi {e}
m:{no} nhớ [đã uống|uống] [hay|hay là] chưa {e}
msdtc:{no} biết {nua} {e}
msdtc:{me} cũng {no} [nhớ|biết|rõ] {nua} {e}
m:hình như [uống rồi|rồi|có], {me} {no} chắc {e}
m:chắc là [uống rồi|rồi], {me} {no} nhớ rõ {e}
mc:để {me} nhớ [xem|coi], {no} nhớ ra {e}
msdtc:[già|lớn tuổi] rồi, nhớ trước quên sau {e}
msdtc:{me} {no} để ý {e}
msdtc:chịu, {me} {no} nhớ {e}
msdtc:quên [mất|béng|hết] rồi {e}
msdtc:lú lẫn rồi, {me} {no} nhớ {gi} {e}
msdtc:{me} {no} dám chắc {e}
msdtc:cái đó {me} {no} biết {e}
msdtc:ai mà nhớ {e}
msdtc:khó nói {lam} {e}
msdtc:{me} {no} [phân biệt|nói] được {e}
m:lúc nhớ lúc quên, {me} {no} rõ uống chưa {e}
msdtc:{me} phân vân {lam} {e}
c:{no} rõ ai gọi {e}
m:uống rồi hay chưa [nhỉ|ta|hè], {no} nhớ {e}`,
  repeat: `
msodtch:{you} nói lại [đi|xem|coi|giùm {me}]
msodtch:{you} [hỏi|nói] {gi} {e}
msodtch:{you} nhắc lại [câu hỏi|câu vừa rồi|câu hồi nãy] [đi|với|giùm {me}]
msodtch:{me} nghe {no} [rõ|kịp|ra] {e}
msodtch:nói [to|lớn] [lên|hơn] {chut} {you}
msodtch:nói chậm [lại|thôi] {you}
msodtch:{me} chưa [hiểu|nghe rõ|nghe kịp] {e}
msodtch:[hả|gì|sao] {you}
msodtch:[hả|ơ], {you} [vừa|mới] nói {gi}
msodtch:hỏi lại [đi|xem|coi] {you}
msodtch:tai {me} [nghễnh ngãng|lãng|kém], {you} nói lại
msodtch:máy rè {lam}, {you} nói lại
msodtch:{you} nói nhanh quá, {me} nghe {no} kịp
msodtch:mất sóng rồi, {you} nói lại [đi|với]
msodtch:{you} nói lại một lần {nua} {e}
msodtch:{you} đọc lại cho {me} nghe
msodtch:câu {nay2} {me} {no} hiểu, {you} hỏi lại
msodtch:{you} bảo {gi} {me} nghe {no} ra`,
  pause: `
msodtch:khoan {e}
msodtch:khoan đã {e}
msodtch:[chờ|đợi] {me} {chut}
msodtch:[từ từ|thong thả] đã {you}
msodtch:{you} [chờ|đợi] {chut} {e}
msodtch:[chờ|đợi] {me} [lấy|tìm|kiếm] [cái kính|cây bút|tờ giấy|vỉ thuốc]
msodtch:để {me} [ngồi xuống|tắt tivi|đóng cửa|uống miếng nước] đã
msodtch:{you} giữ máy {chut} {e}
msodtch:khoan, có [người|khách] [gọi|tới|gõ cửa]
msodtch:{me} đang [dở tay|nấu cơm|ăn cơm], [chờ|đợi] {chut}
msodtch:[dừng|ngừng] {chut} {you}
msodtch:khoan nói, để {me} [nghe máy kia|xem đã|ngồi dậy]
msodtch:từ từ, {me} [đi|ra] [mở cửa|tắt bếp|lấy thuốc] đã
msodtch:{you} đừng cúp máy, {me} quay lại liền
msodtch:[đợi|chờ] {me} [đi vệ sinh|thay pin|xem lại đơn] {chut}
msodtch:khoan khoan {you}
msodtch:{you} nói từ từ thôi
msodtch:cho {me} nghỉ {chut} rồi nói tiếp`,
  urgent: `
msodth:{me} đau ngực {lam} {e}
msodth:{me} [tức|đau thắt|nặng] ngực {lam} {e}
msodth:{me} khó thở {lam} {e}
msodth:{me} thở {no} [nổi|được] {e}
msodth:{me} thấy ngộp, thở {no} ra hơi {e}
msodth:miệng {me} [méo|lệch] [rồi|một bên] {e}
msodth:{me} [tê|yếu|liệt] nửa người rồi {e}
msodth:[tay|chân] [trái|phải] {me} {no} [cử động|nhấc] được {e}
msodth:{me} [sắp|muốn] [xỉu|ngất] {e}
msodth:{nha} [bất tỉnh|ngất xỉu|co giật] rồi {e}
msodth:{nha} [đang đau ngực|đang khó thở|bị méo miệng] {e}
msodth:gọi {nha} {no} dậy {e}
msodth:{me} [ho|{non}] ra máu {e}
msodth:{me} bị chảy máu {no} cầm được {e}
msodth:{me} {te} đập đầu, [máu chảy nhiều|đau đầu dữ] {e}
msodth:[gọi|kêu] [cấp cứu|115|xe cấp cứu] [giúp|giùm] {me}
msodth:cứu {me} với {you}
msodth:{me} nói [đớ lưỡi|ngọng|líu lưỡi] rồi {e}
msodth:đột nhiên mắt {me} {no} thấy {gi} {e}
msodth:{me} đau đầu dữ dội, [cứng cổ|{non} vọt] {e}
msodth:{me} uống [nhầm|lộn] cả [vỉ|nắm] thuốc {e}
msodth:{me} {te} {no} dậy được {e}
msodth:tim {me} đập loạn, [khó thở|muốn xỉu] {e}
msodth:khoan, {me} đang đau ngực {e}
msodth:{no} [đỡ|bớt], ngực {me} đau {lam} {e}
msodth:{me} [tím môi|vã mồ hôi lạnh], tức ngực {e}`,
  other: `
odh:{me} bị [ho|sổ mũi|ngứa|đau bụng] [mấy|hai|ba] hôm nay {e}
o:{me} [đau|nhức|mỏi] [lưng|gối|vai|khớp] {e}
oh:{me} muốn [đổi|dời] [giờ gọi|ngày khám|lịch hẹn] {e}
oh:cho {me} gặp [bác sĩ|y tá|người thật] {e}
mh:thuốc {nay2} uống lúc nào {vay} {you}
mh:{me} có được [giảm|tăng|bỏ] [liều|thuốc] {no} {you}
mh:thuốc [sắp hết|còn ít] rồi {e}
mh:{me} hết thuốc từ {qua} {e}
osd:{me} {no} đau ngực, {no} khó thở {e}
osd:{qua} {me} đau ngực nhưng {nay} hết rồi {e}
osd:{truoc} {hang} bị [đột quỵ|đau tim|méo miệng] {e}
osd:năm ngoái {me} từng [khó thở|ngất] phải nằm viện {e}
osd:nếu [đau ngực|khó thở] thì {me} gọi ai {you}
o:huyết áp {nay} [130 trên 80|125 trên 75|142 trên 88] {e}
o:{me} đo được [128 trên 79|135 trên 84|118 trên 70] {e}
oh:{you} là ai {vay}
oh:{you} gọi từ [đâu|phòng khám nào] {vay}
o:{me} [đang đi chợ|đang ở nhà con|mới đi bộ về] {e}
o:{me} ăn [được|ngon], ngủ [được|tốt] {e}
o:{me} [khó ngủ|ngủ ít|hay tiểu đêm] {e}
m:{me} uống [hai|ba] viên một lúc {e}
m:{me} uống nhầm thuốc của [chồng|vợ|con] {e}
m:{no} có thuốc mà uống {e}
o:{nay} {me} [khỏe|bình thường] {e}
oh:{you} [ăn cơm chưa|có mệt không|tên gì]
o:chân {me} [hơi sưng|tê tê|bị chuột rút] {e}
o:{me} [hơi|thấy] chóng mặt từ sáng {e}
o:trời [nóng|lạnh] quá {e}`,
}
// Cùng một lời đáp, khác câu hỏi thì khác nhãn. Giúp mô hình học cách dùng ngữ cảnh.
// prettier-ignore
export const BY_QUESTION = [
  ['không|không ạ|không con|hông|hổng|nỏ|dạ không|không cháu ạ', { m: 'not_done', c: 'not_done', s: 'deny', d: 'deny', h: 'deny' }],
  ['có|có con|dạ có|có chứ|có cháu ạ|ừ|ừ con|vâng|dạ đúng', { m: 'confirm', c: 'confirm', s: 'confirm', d: 'confirm' }],
  ['không có|hổng có|nỏ có|đâu có|có đâu|có mô', { m: 'not_done', c: 'not_done', s: 'deny', d: 'deny', h: 'deny' }],
  ['hết rồi|hết rồi con|hết trơn rồi|hết hẳn rồi', { s: 'deny', d: 'deny' }],
  ['còn|còn con ơi|dạ còn|còn chứ', { s: 'confirm' }],
  ['chưa|chưa ạ|chưa con ơi|chưa cháu ạ|chưa mô', { m: 'not_done', c: 'not_done' }],
  ['rồi|rồi con|rồi cháu ạ|dạ rồi|xong rồi', { m: 'confirm', c: 'confirm' }],
  ['không, cảm ơn cháu|thôi con|thôi không cần', { h: 'deny' }],
]

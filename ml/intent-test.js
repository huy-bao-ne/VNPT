// Bộ kiểm tra độc lập cho mô hình phân loại ý định: 330 cặp câu hỏi và lời đáp, 10 câu cho mỗi nhãn
// của mỗi miền. Viết và khóa trước khi huấn luyện mô hình đầu tiên. Không dùng để huấn luyện, chọn
// tham số hay sửa luật. Câu nào đã dùng thì đánh dấu, chuyển sang dữ liệu huấn luyện và viết câu thay.
// Chữ trước dấu hai chấm là loại câu hỏi: m thuốc, s triệu chứng, o hỏi chung, d dấu hiệu nguy hiểm,
// t diễn tiến, c đã được hỗ trợ chưa, h cần giúp gì khác.
// Tạo lại intent-test.json: node ml/intent-test.js
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { QUESTIONS } from '../src/quality/questions.js'

const KIND = {
  m: 'medicine',
  s: 'symptom',
  o: 'open',
  d: 'danger',
  t: 'trend',
  c: 'callback',
  h: 'help',
}
const SENTENCES = {
  north: {
    confirm:
      'm:Bác uống lúc vừa ăn sáng xong cháu nhé|m:Xong xuôi từ sớm rồi|s:Ừ, vẫn hơi chóng mặt đấy|m:Bà nhà bác canh cho bác uống đủ rồi|c:Có người ở phòng khám gọi cho bác rồi|d:Có đấy cháu, thỉnh thoảng hoa mắt|s:Còn cháu ạ|m:Thuốc sáng thì bác giải quyết xong rồi|c:Rồi, cô ấy vừa gọi hôm qua|m:Bác làm đúng lời bác sĩ dặn rồi',
    deny: 's:Chả còn nữa đâu cháu|d:Không có cái nào trong mấy cái đấy|h:Thôi, bác không cần gì thêm|s:Qua cơn rồi, hôm nay không thấy|d:Bác không bị cái nào cả|h:Không có gì nữa đâu cháu nhé|s:Từ hôm kia là dứt hẳn rồi|d:Ồ không, mấy cái ấy bác không có|s:Làm gì còn nữa|h:Thế là đủ rồi, không phiền cháu nữa',
    not_done:
      'm:Không cháu ạ|m:Để tí nữa ăn cơm xong đã|m:Bác vừa mở mắt ra, đã uống gì đâu|c:Chưa thấy ai gọi cho bác cả|m:Sáng ra vội quá, bác bỏ mất cữ thuốc|m:Lọ thuốc còn chưa mở nắp|c:Bác vẫn đang đợi đây|m:Từ sáng chưa có viên nào vào bụng|m:Bác định trưa mới uống|c:Nào đã có ai liên lạc đâu',
    better:
      't:Khá hơn hẳn mấy hôm trước|o:Người ngợm hôm nay nhẹ nhõm hơn nhiều|t:Có chiều hướng tốt lên cháu ạ|s:Còn tí thôi, đỡ nhiều rồi|o:Hôm nay bác tươi tỉnh hơn hôm qua|s:Giảm được bảy tám phần|t:Từ hôm uống thuốc thấy êm hơn|o:Bác đi lại được khá hơn rồi|s:Thưa hơn trước, không dày như hôm qua|t:Cơ thể hồi lại dần rồi cháu',
    same: 't:Chẳng hơn mà cũng chẳng kém|s:Vẫn lúc có lúc không như mấy hôm trước|o:Thì cũng như hôm nọ bác kể thôi|t:Giậm chân tại chỗ cháu ạ|s:Nó vẫn đeo bám bác như thế|t:Uống mấy hôm mà chưa thấy nhúc nhích gì|o:Người vẫn y như hôm cháu gọi lần trước|t:Đâu vẫn hoàn đấy|s:Hôm nào cũng thế, chưa bớt|t:Không thấy khác biệt gì',
    worse:
      't:Tệ đi cháu ạ|o:Hôm nay người rệu rã hơn hôm qua nhiều|s:Còn nhiều hơn cả hôm qua ấy chứ|t:Mỗi ngày một kém đi|s:Hôm nay chóng mặt dày hơn|t:Chẳng đỡ mà lại tăng lên|o:Bác thấy xuống sức so với tuần trước|t:Có vẻ nặng lên đấy|s:Trước chỉ buổi sáng, giờ cả ngày cũng bị|o:Bác mệt nhiều hơn mấy hôm trước',
    unsure:
      'm:Bác chịu, đầu óc dạo này lẫn lộn lắm|m:Uống rồi hay chưa nhỉ, bác chẳng nhớ|t:Bác cũng khó nói lắm|s:Chả biết có phải chóng mặt không nữa|m:Hình như là có, mà không dám chắc|c:Bác không rõ có ai gọi chưa|m:Ờ, để bác nghĩ, mà thôi không nhớ ra|d:Bác không biết thế có gọi là hụt hơi không|t:Cũng chẳng biết nói sao cho đúng|m:Bác quên béng mất là uống hay chưa',
    repeat:
      'm:Cháu vừa bảo gì đấy|s:Loa bé quá, bác nghe chữ được chữ mất|d:Câu ấy dài quá, cháu hỏi lại từng cái một|o:Hả, cháu hỏi gì bác|m:Cháu nhắc lại giúp bác câu vừa nãy|t:Nói to nữa lên, tai bác nghễnh ngãng|h:Gì cơ, bác chưa nghe ra|c:Cháu nói chậm lại xem nào|s:Ồn quá, cháu hỏi lại nhé|m:Bác chưa kịp nghe hết câu',
    pause:
      'm:Cháu chờ máy, bác ra xem vỉ thuốc|o:Khoan đã nhé, nồi canh trào rồi|d:Cháu cứ giữ máy đấy, bác đi lấy kính|s:Từ từ hẵng, bác đang nuốt dở miếng cơm|m:Đợi bác một lát nhé cháu|h:Chờ tí, cháu nội bác đang khóc|o:Dừng ở đấy đã, có khách vào nhà|t:Để bác tắt cái tivi đã nhé|c:Khoan hỏi vội, để bác ngồi cho ngay ngắn|m:Cho bác xin một phút',
    urgent:
      'o:Ngực bác như có ai ngồi đè lên|s:Bác thở gấp lắm, không nói được dài|d:Có, bác đang tức ngực, lan cả ra tay trái|m:Tự nhiên nửa bên mặt bác cứng đờ, méo hẳn|o:Chồng tôi gọi không thấy tỉnh|m:Bác nôn ra toàn máu cháu ơi|s:Mắt bác bỗng dưng không nhìn thấy gì|o:Tay trái bác rũ xuống, không nhấc lên được|m:Bác uống nhầm nguyên cả vỉ thuốc huyết áp|d:Bác vừa ngã đập đầu, không đứng dậy nổi',
    other:
      'o:Dạo này bác hay tỉnh giấc lúc ba giờ sáng|m:Thuốc của bác chỉ còn hai viên|o:Cho bác gặp bác sĩ Hùng được không|h:Bác muốn dời lịch khám sang thứ năm|o:Sáng bác đo được 128 trên 78|o:Ngày xưa bố bác mất vì đột quỵ|m:Thuốc này uống với nước chè có sao không|h:Cháu là người hay là máy đấy|o:Mấy hôm nay bác hay bị chuột rút|d:Hôm trước bác có tức ngực, nhưng đi khám rồi, ổn',
  },
  central: {
    confirm:
      'm:Tui uống khi ăn xong bát cháo rồi|m:Uống rồi con nờ, khỏi phải nhắc|s:Còn con ơi, lâu lâu lại xây xẩm|m:O con gái đưa tui uống rồi|c:Có, họ điện cho tui rồi|d:Có đó con, hay nhức sau ót|s:Dạ còn|m:Thuốc sáng tui xong rồi hí|c:Được giúp rồi con nờ|m:Tui mần theo toa bác sĩ rồi',
    deny: 's:Nỏ còn chi mô|d:Mấy cái nớ tui nỏ bị|h:Thôi con, tui không cần chi nữa|s:Bữa ni tạnh rồi, nỏ thấy chi|d:Không bị cái mô hết|h:Nỏ có chi nữa mô con|s:Dứt từ hôm tê rồi|d:Mô có, mấy thứ nớ không có|s:Chừ thì hết trơn rồi|h:Rứa là được rồi, không cần thêm chi',
    not_done:
      'm:Không con ơi|m:Đợi bụng có hột cơm đã rồi mới uống|m:Tui mới ngủ dậy, đã uống chi mô|c:Chưa thấy ai điện cho tui hết|m:Khi sáng vội đi chợ, bỏ mất cữ thuốc|m:Mấy viên thuốc khi sáng hãy còn nằm trên bàn|c:Tui còn đang đợi đây con|m:Từ sáng chừ chưa có viên mô vô bụng|m:Phải tới trưa tui mới uống|c:Nỏ có ai gọi lại cả',
    better:
      't:Chừ sướng hơn mấy hôm nớ nhiều|o:Bữa ni trong người nhẹ nhõm hơn|t:Có bề đi lên đó con nờ|s:Còn chút xíu thôi, đỡ nhiều rồi|o:Bữa ni tui tỉnh táo hơn bữa qua|s:Mười phần chừ bớt được bảy rồi|t:Nhờ có thuốc nên dịu đi nhiều con hí|o:Tui đi lại được khá hơn rồi nờ|s:Thưa hơn trước rồi, không dày như bữa qua|t:Người hồi lại dần rồi con',
    same: 't:Nỏ hơn mà cũng nỏ kém|s:Khi có khi không như mấy bữa trước rứa|o:Thì cũng như bữa tê tui kể đó|t:Cũng rứa con ơi, nỏ nhúc nhích chi|s:Hắn vẫn theo tui hoài rứa|t:Uống mấy bữa rồi mà chưa thấy chi khác|o:Người vẫn y như bữa con gọi lần trước|t:Mô vẫn hoàn nấy|s:Bữa mô cũng rứa, chưa bớt|t:Nỏ thấy khác chi hết',
    worse:
      't:Kém hơn hôm nớ rồi con nờ|o:Bữa ni người rũ hơn bữa qua nhiều|s:Còn nhiều hơn bữa qua nữa tề|t:Mỗi ngày mỗi kém đi|s:Bữa ni chóng mặt dày hơn|t:Nỏ đỡ mà lại tăng thêm|o:Sức tui mỗi bữa mỗi đuối con ơi|t:Hắn hành tui dữ hơn bữa tê|s:Hồi trước chỉ buổi sáng, chừ cả ngày cũng bị|o:Chừ đi mấy bước đã mệt, bữa trước mô có rứa',
    unsure:
      'm:Tui chịu, đầu óc dạo ni lẫn lắm|m:Uống rồi hay chưa hè, tui nỏ nhớ|t:Lưng chừng rứa đó, tui nỏ biết nói răng|s:Nỏ biết có phải chóng mặt không nữa|m:Hình như có, mà không dám chắc mô|c:Tui nỏ rõ có ai gọi chưa|m:Để tui nghĩ, mà thôi nhớ không ra|d:Tui nỏ biết rứa có kêu là hụt hơi không|t:Nỏ biết nói răng cho đúng|m:Mệ quên mất là uống hay chưa rồi',
    repeat:
      'm:Con mới nói cái chi đó|s:Máy nhỏ quá, mệ nghe tiếng được tiếng mất|d:Câu nớ dài quá, con hỏi lại từng cái một|o:Hả, con hỏi chi tui|m:Con nhắc lại giùm mệ câu hồi nãy|t:Nói to lên nữa, tai tui lãng rồi|h:Cái chi, tui chưa nghe ra|c:Con nói chậm lại coi nờ|s:Ồn quá, con hỏi lại hí|m:Câu nớ con nói lẹ quá, tui nghe sót',
    pause:
      'm:Con khoan cúp, mệ đi lục cái bịch thuốc|o:Khoan đã nờ, nồi canh sôi trào rồi|d:Để mệ mang cái kính vô đã con|s:Từ từ hẵng, tui đang nuốt dở miếng cơm|m:Đợi mệ một lát hí|h:Nán một chút nờ, tui đang bồng cháu|o:Dừng đó đã, có khách vô nhà|t:Để tui tắt cái tivi đã hí|c:Khoan hỏi vội, để tui ngồi cho vững|m:Cho tui xin một phút con nờ',
    urgent:
      'o:Ngực tui như ai đè cục đá lên|s:Tui thở gấp lắm, nói không ra hơi|d:Có, tui đang tức ngực, lan ra tay trái|m:Mặt tui xệ hẳn một bên, cười không được|o:Ông nhà tui kêu hoài không tỉnh|m:Tui mửa ra toàn máu con ơi|s:Mắt tui bỗng dưng nỏ thấy chi hết|o:Tay trái tui xụi xuống, nhấc không lên|m:Mệ lỡ uống một lúc hết cả vỉ thuốc rồi con|d:Tui mới té đập đầu, đứng dậy không nổi',
    other:
      'o:Dạo ni tui hay thức giấc lúc ba giờ sáng|m:Thuốc của tui còn có hai viên thôi|o:Cho tui gặp bác sĩ Hùng được không|h:Tuần sau tui đi ăn kỵ, cho tui khám bữa khác|o:Khi sáng tui đo được 128 trên 78|o:Ôn nội tui hồi trước cũng bị cao huyết áp|m:Thuốc ni uống với nước chè có răng không|h:Con là người hay là máy rứa|o:Mấy bữa ni tui hay bị vọp bẻ|d:Hôm tê tui có nặng ngực, đi bệnh viện họ nói không can chi',
  },
  south: {
    confirm:
      'm:Tui uống lúc ăn hủ tiếu xong rồi|m:Uống rồi con, khỏi nhắc nha|s:Còn con ơi, lâu lâu xây xẩm|m:Con Út canh cho tui uống đủ hết rồi|c:Có, mấy cổ điện cho tui rồi|d:Có á con, hay nhức sau ót|s:Dạ còn nghen|m:Cữ sáng tui xong rồi đó|c:Được giúp rồi nha con|m:Tui làm y theo toa bác sĩ rồi',
    deny: 's:Hổng còn gì ráo|d:Mấy cái đó tui hổng bị|h:Thôi con, tui hổng cần gì nữa|s:Bữa nay êm re, hổng thấy gì|d:Hổng bị cái nào hết trơn|h:Hết rồi, hổng có gì nữa đâu con|s:Dứt từ bữa kia rồi|d:Đâu có, mấy thứ đó hổng có|s:Giờ thì hết ráo rồi|h:Vậy được rồi, khỏi cần thêm gì',
    not_done:
      'm:Hông con ơi|m:Chờ ăn cơm cái đã rồi uống|m:Tui mới ngủ dậy, uống gì đâu mà uống|c:Chưa thấy ai điện cho tui hết trơn|m:Hồi sáng lật đật đi chợ, bỏ mất cữ thuốc|m:Vỉ thuốc còn y nguyên đó con|c:Tui còn đang đợi nè con|m:Từ sáng giờ chưa có viên nào vô bụng|m:Tui tính trưa mới uống|c:Hổng có ai gọi lại hết',
    better:
      't:Khá hơn mấy bữa trước nhiều|o:Bữa nay trong mình nhẹ nhõm hơn|t:Coi bộ tốt lên rồi con|s:Còn xíu xiu thôi, đỡ nhiều rồi|o:Bữa nay tui tỉnh táo hơn hôm qua|s:Giảm được bảy tám phần rồi con|t:Từ bữa uống thuốc thấy êm hơn|o:Tui đi tới đi lui được khá hơn rồi|s:Thưa hơn trước rồi, hổng dày như hôm qua|t:Người hồi lại từ từ rồi con',
    same: 't:Hổng hơn mà cũng hổng kém|s:Lúc có lúc hông như mấy bữa trước vậy|o:Thì cũng như bữa hổm tui kể đó|t:Cũng vậy con ơi, hổng nhúc nhích gì|s:Nó vẫn theo tui hoài vậy đó|t:Uống mấy bữa rồi mà chưa thấy gì khác|o:Trong mình vẫn y như bữa con gọi lần trước|t:Đâu cũng vô đó à|s:Bữa nào cũng vậy, chưa bớt|t:Hổng thấy khác gì hết trơn',
    worse:
      't:Tệ đi con ơi|o:Bữa nay người rũ rượi hơn hôm qua nhiều|s:Còn nhiều hơn hôm qua nữa á|t:Mỗi ngày mỗi xuống|s:Bữa nay chóng mặt dày hơn|t:Hổng đỡ mà còn tăng thêm|o:Tui thấy xuống sức hơn tuần trước|t:Coi bộ nặng lên đó con|s:Hồi trước có buổi sáng à, giờ cả ngày cũng bị|o:Tui mệt nhiều hơn mấy bữa trước',
    unsure:
      'm:Tui chịu, đầu óc dạo này lộn xộn lắm|m:Uống rồi hay chưa ta, tui hổng nhớ|t:Tui cũng khó nói lắm con|s:Hổng biết có phải chóng mặt hông nữa|m:Hình như có, mà hổng dám chắc|c:Tui hổng rõ có ai gọi chưa|m:Để tui nghĩ coi, mà thôi nhớ hổng ra|d:Tui hổng biết vậy có kêu là hụt hơi hông|t:Hổng biết nói sao cho đúng|m:Bác quên mất tiêu là uống hay chưa rồi',
    repeat:
      'm:Con mới nói cái gì đó|s:Máy nhỏ quá, tui nghe tiếng được tiếng mất|d:Câu đó dài quá, con hỏi lại từng cái đi|o:Hả, con hỏi gì tui|m:Con nhắc lại giùm tui câu hồi nãy|t:Nói bự lên nữa, tai tui lãng rồi|h:Cái gì, tui chưa nghe ra|c:Con nói chậm lại coi|s:Ồn quá, con hỏi lại nghen|m:Tui chưa kịp nghe hết câu',
    pause:
      'm:Con chờ máy, tui ra coi vỉ thuốc|o:Khoan nghen, nồi canh trào rồi|d:Con cứ giữ máy đó, tui đi lấy cái kiếng|s:Từ từ con, tui đang nuốt dở miếng cơm|m:Đợi bác một lát nghen|h:Chờ xíu, thằng cháu đang khóc|o:Ngừng đó cái đã, có khách vô nhà|t:Để tui tắt cái tivi cái|c:Khoan hỏi, để tui ngồi cho vững cái đã|m:Cho tui xin một phút nha con',
    urgent:
      'o:Ngực tui như ai đè cục đá lên vậy|s:Tui thở gấp lắm, nói hổng ra hơi|d:Có, tui đang tức ngực, lan qua tay trái|m:Tự nhiên nửa mặt tui cứng đơ, méo qua một bên|o:Ông nhà tui kêu hoài hổng tỉnh|m:Tui ói ra toàn máu con ơi|s:Mắt tui tự nhiên hổng thấy gì hết|o:Tay trái tui xụi xuống, nhấc hổng lên|m:Tui uống lộn nguyên vỉ thuốc huyết áp rồi|d:Tui mới té đập đầu, đứng dậy hổng nổi',
    other:
      'o:Dạo này tui hay giựt mình thức lúc ba giờ sáng|m:Thuốc của tui còn có hai viên à|o:Cho tui gặp bác sĩ Hùng được hông|h:Tui muốn dời lịch khám qua thứ năm|o:Hồi sáng tui đo được 128 trên 78|o:Hồi xưa ba tui mất vì tai biến|m:Thuốc này uống với nước trà có sao hông|h:Con là người hay là máy vậy|o:Mấy bữa nay tui hay bị vọp bẻ|d:Bữa trước tui có tức ngực, mà đi khám rồi, ổn',
  },
}
export const buildIntentTest = () =>
  Object.entries(SENTENCES)
    .flatMap(([region, groups]) =>
      Object.entries(groups).flatMap(([intent, text]) =>
        text.split('|').map((line, i) => {
          const list = QUESTIONS[KIND[line[0]]]
          return { question: list[i % list.length], answer: line.slice(2).trim(), intent, region }
        }),
      ),
    )
    .map((r, i) => ({ id: 'YD-' + String(i + 1).padStart(3, '0'), ...r }))

if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  writeFileSync(
    new URL('./corpus/intent-test.json', import.meta.url),
    JSON.stringify(buildIntentTest(), null, 1) + '\n',
  )

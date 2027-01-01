// Bộ đánh giá độc lập giai đoạn 16.5: 300 câu, mỗi miền 100 câu, đủ 11 nhãn. Viết và khóa sau khi
// SmartBot đã huấn luyện xong bản 2.754 câu, trước khi đo câu nào. Không dùng để sửa luật, huấn
// luyện hay thêm câu mẫu. Chỉ xem tổng số, không mở câu sai.
// Người viết cũng là người viết dữ liệu huấn luyện, nên vẫn cần thêm câu do người thật nói.
// Tạo lại holdout-300.json: node datasets/holdout-300.js
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const ASK = {
  open: 'Hôm nay bác thấy trong người thế nào ạ?',
  medicine: 'Hôm nay bác đã uống thuốc theo đơn chưa ạ?',
  symptom: 'Hôm nay bác còn thấy chóng mặt không ạ?',
  trend: 'So với hôm trước, bác thấy đỡ hơn, vẫn vậy hay nặng hơn ạ?',
}
const WITH = {
  urgent: 'open', worse: 'trend', better: 'trend', same: 'trend', deny: 'symptom', confirm: 'medicine',
  not_done: 'medicine', unsure: 'medicine', repeat: 'open', pause: 'open', other: 'open',
} // prettier-ignore
const SENTENCES = {
  north: {
    urgent:
      'Cháu ơi, bác đang ngồi ăn cơm thì ngực thắt lại, mồ hôi vã ra như tắm|Bác hụt hơi lắm, nói được hai ba chữ là phải dừng lại thở|Nửa mặt bên trái của bác nó chảy xệ xuống từ lúc nãy|Bác cầm đôi đũa không nổi, tay phải cứ buông thõng ra|Ông nhà bác gọi mãi không thưa, người mềm oặt ra rồi|Bác vừa ngã ở sân, máu đầu chảy nhiều lắm, lau mãi không hết|Ờ thì, bác, bác thấy tức ngực, tức lắm, lan sang cả vai|Con dâu bác vừa lên cơn giật, sùi cả bọt mép ra|Tự dưng bác nhìn mọi thứ nhòe hết rồi tối om một bên mắt|Không phải đau bụng đâu, à, là đau ngực, đau từ nãy tới giờ không dứt|Bác nôn ra cái gì đen đen như bã cà phê ấy cháu ạ|Lưỡi bác sưng to lên, cổ nghẹn lại sau khi uống viên thuốc mới|Bác đi ngoài ra máu đỏ tươi, đầy cả bồn cầu|Đầu bác đau như búa bổ, đau nhất từ trước tới nay, cổ cứng đờ|Bà nhà bác uống nhầm cả vỉ thuốc huyết áp rồi cháu ơi|Chân bác không lỗi gì, có điều thở thì rít lên, môi tím lại rồi|Gọi xe cấp cứu giúp bác với, bác không chịu nổi nữa|Bác vừa tỉnh lại, nãy tự nhiên lăn ra bất tỉnh trong bếp|Ngực như có tảng đá đè lên ấy, thở vào là đau|Hôm qua khỏe re, sáng dậy thì nói cứ líu cả lưỡi, nửa người tê rần',
    worse:
      'Càng ngày càng mệt cháu ạ, hôm trước còn đi chợ được, nay ngồi dậy cũng ngại|Nó đau tăng lên so với tối qua|Kém đi nhiều, chân phù to hơn tuần trước|Ho dày hơn, đêm qua gần như không ngủ|Tệ hơn rồi cháu|Huyết áp cứ leo dần, người thì nặng nề thêm|Hôm qua nhức ít, nay nhức nhiều|Chẳng bớt mà còn khó chịu hơn cơ',
    better:
      'Nhẹ người hơn hẳn rồi cháu ạ|Cũng dễ thở hơn mấy hôm trước|Cơn mệt rút đi gần hết rồi, chỉ còn vương vất|Ăn được ngủ được, khá lên nhiều|Nay thì chân xẹp đi trông thấy|Đỡ nhiều, chỉ còn hơi mỏi tí thôi|Uống mấy hôm thấy dịu đi rồi đấy|Cơn đau thưa hơn rồi|Sáng nay khoan khoái hơn hôm kia',
    same: 'Thì vẫn cứ thế thôi cháu ạ|Chả thay đổi gì mấy|Người ngợm đâu vẫn đóng đấy thôi|Chưa thấy khác, cũng không nặng thêm|Lình xình như cũ|Cứ đều đều vậy, không hơn không kém|Vẫn cái kiểu ấy thôi|Giống hôm qua, chẳng lên chẳng xuống',
    deny: 'Mấy hôm nay leo cầu thang phăm phăm, có choáng váng gì|Hết rồi, mấy hôm nay không thấy quay cuồng nữa|Không có đâu, đi lại vững vàng|Bác đứng lên ngồi xuống thoải mái, chả sao|Êm ru, đầu không hề lâng lâng|Dạo này không bị nữa|Không, à mà cũng không hẳn là không, à thôi, không có đâu cháu|Ồ không, cái đó hết từ tuần trước|Có gì đâu mà chóng với mặt|Tuyệt nhiên không, cháu cứ yên tâm|Thôi, khỏi lo, bác không bị sao hết',
    confirm:
      'Sáng nay bà ấy bóc sẵn ra đĩa, bác nuốt liền một lúc|Xong từ sớm rồi cháu|Uống đủ cả sáng cả trưa rồi nhé|Ừ, bà nhà bác đưa cho uống rồi|Có chứ, quên sao được|Chưa đâu, à khoan, hộp thuốc vơi rồi này, bác dùng lúc bảy giờ đấy|Rồi rồi, đầy đủ cả|Đã uống sau bữa sáng|Vâng, bác làm đúng như bác sĩ dặn',
    not_done:
      'Ấy chết, mải việc quá chưa đụng tới viên nào|Thuốc vẫn để trên nóc tủ, bác chưa sờ tới|Lát nữa ăn xong mới uống|Bác bỏ liều hôm nay rồi|Chưa đâu, thuốc còn nguyên trong hộp|Dùng rồi, à lộn, vỉ này của hôm kia, vỉ hôm nay còn nguyên|Hôm nay quên khuấy đi mất|Sáng ra đồng sớm nên thuốc men còn để đó',
    unsure:
      'Bác cũng lơ mơ, không dám chắc là uống hay chưa|Trí nhớ bác kém, lúc thì nghĩ rồi lúc lại nghĩ chưa|Để bác nghĩ xem, chịu, không nhớ ra|Già rồi lẫn lắm, bác chẳng biết nữa|Không rõ cháu ạ, để hỏi lại con bé|Nói thật là bác không nhớ nổi|Bác đoán thế thôi chứ không cam đoan được',
    repeat:
      'Ti vi ồn quá, lời cháu bác bỏ lỡ mất|Tai bác nặng lắm, cháu lên giọng hộ bác|Cháu bảo sao nhỉ, tiếng cứ ù ù|Bác chưa nghe ra, cháu nhắc lại xem nào|Cháu đọc một lèo bác theo không được|Câu vừa rồi là sao, bác nghe không rõ',
    pause:
      'Có người bấm chuông, cháu để máy đấy cho bác|Để bác vào buồng tìm cái kính rồi nói tiếp|Chờ tí, có khách|Đợi bác tắt bếp đã nhé',
    other:
      'Thứ mấy thì phòng khám làm việc cả ngày|Bác muốn hỏi chỗ gửi xe ở viện|Con trai bác mới lấy vợ tháng trước|Cho bác gặp bác sĩ điều trị một lát|Viên màu hồng thì nên dùng lúc bụng đói hay no|Dạo này trời nồm ẩm ướt khó chịu quá|Ăn mặn có làm tăng huyết áp không cháu|Bác muốn lùi lịch khám sang tuần sau|Bảo hiểm của bác có chi trả lần này không|Bác đang xem thời sự',
  },
  central: {
    urgent:
      'Ngực tui thắt lại từng cơn, chừ hắn lan ra sau lưng|Tui thở không kịp, ngồi dậy cũng nỏ đỡ|Miệng tui méo xệch rồi, uống nước cứ trào ra|Chân trái tui chừ nhấc không lên, tê từ hông xuống|Ông nhà tui nằm im, kêu răng cũng không mở mắt|Tui bị té, chừ đầu chảy máu xối xả|Ui chao, tui, tui đau ngực lắm con ơi, chịu không thấu|Thằng cháu tui đang co quắp tay chân, mắt trợn ngược|Mắt tui tự nhiên nỏ thấy chi bên phải nữa|Tui mệt thôi, à không, ngực tui đang đau dữ lắm|Tui ói ra máu cả thau rồi con|Uống thuốc xong cổ tui nghẹn cứng, mặt sưng vù|Tui đi cầu ra máu đen thui mà chóng mặt muốn xỉu|Đầu đau dữ dội chưa khi mô rứa, lại nôn thốc nôn tháo|Mệ tui uống lộn thuốc tiểu đường nhiều viên lắm, chừ lờ đờ rồi|Khó thở quá con ơi, nói không ra tiếng|Con báo trạm xá cho xe xuống chở tui đi liền|Tui mới ngất xỉu ngoài vườn, người ta khiêng vô|Ngực bị đè nặng, tim đập loạn xạ, vã mồ hôi lạnh|Từ trưa tới chừ tui nói đớ, tay cầm chi cũng rớt',
    worse:
      'Bữa ni nặng hơn hôm qua nhiều con ạ|Hắn đau nhiều hơn trước, đi không nổi|Mệt thêm chớ nỏ bớt|Mắt cá chừ phồng lên, mang dép không vừa nữa|Càng uống càng thấy mệt hơn|Đêm ho nhiều hơn mấy bữa ni|Xấu đi rồi con nờ|Hồi trước nhức sơ sơ, chừ nhức dữ hơn',
    better:
      'Chừ nhẹ hơn nhiều rồi con|Bớt rồi, ăn cơm cũng thấy ngon|Người thấy lanh lẹ lại rồi, có sức cuốc vườn|Đỡ được phần mô hay phần nấy, chừ thấy khỏe ra|Hắn dịu xuống rồi|Cổ chân xọp xuống, mang giày vô được rồi|Thở nhẹ hơn hồi hôm|Đỡ hơn trước, ngủ được thẳng giấc|Có tiến triển, bớt nhức nhiều',
    same: 'Thì hắn cứ lừng khừng rứa miết|Bữa tê răng thì bữa ni in hệt|Hắn vẫn y nguyên|Chưa bớt mà cũng chưa thêm|Vẫn như rứa, nỏ có chi mới|Thì cũng như bữa con gọi|Bình bình rứa đó, không đổi|Trước răng chừ vẫn rứa',
    deny: 'Đầu óc tui tỉnh rụi, đi xe đạp ngon ơ|Hết trơn rồi, chừ đi đứng ngon lành|Không, đầu tui nhẹ hều|Có bị chi mô|Mấy bữa ni nỏ thấy nữa|Không con ạ, tui khỏe re|Dạ không, tui nỏ bị|À có, mà không, bữa trước tề, chừ không có|Chi mô, tui bình thường|Đứng dậy cái rột cũng vững như thường|Chuyện nớ dứt lâu rồi, chừ êm xuôi',
    confirm:
      'Mới sớm mai tui đã nốc hết phần của tui|Uống xong xuôi rồi con|Rồi con, mới nuốt xong|Có uống chớ, ngày mô cũng uống|Thằng con tui lấy cho uống rồi|Chưa mô, à quên, uống rồi, uống trước khi ăn|Đủ hai viên rồi đó|Ừ, tui uống y như đơn|Uống hồi sáng, có vợ tui chứng kiến',
    not_done:
      'Thuốc còn nằm trong bao, tui lo cho heo ăn nên bỏ qua|Chừ mới sực nhớ là chưa uống|Nỏ uống, tui thấy khỏe nên nghỉ bữa|Đợi cơm chín đã rồi tui mới lấy thuốc|Uống rồi, ơ không, đó là thuốc bổ, thuốc huyết áp thì chưa|Để tối uống luôn một lần|Bữa ni chưa động tới|Chưa, hết nước sôi nên chưa uống',
    unsure:
      'Tui nỏ nhớ chi hết con ơi|Tui lục trong đầu hoài mà nỏ ra, rồi hay chưa hè|Tui nghĩ là có, mà biểu tui thề thì tui nỏ dám|Răng tui quên mất tiêu, không biết nữa|Để coi lại đã, tui nhớ không ra|Khó nói lắm, tui lú lẫn rồi|Có khi rồi có khi chưa, không biết chắc',
    repeat:
      'Tiếng con nhỏ xíu, tui nỏ rõ câu mô|Con đọc lần nữa đi, tui lơ đãng|Con biểu chi, máy kêu rột rẹt quá|Con ráng nói to, tui điếc một bên rồi|Câu hồi nãy là câu chi, tui chưa bắt được|Con nói thong thả thôi, tui già rồi bắt không kịp',
    pause:
      'Chờ tui chút, tui vô lấy cái ghế|Con gà nhảy vô bếp, để tui đuổi cái đã|Giữ máy hỉ, tui đi coi nồi cá|Đợi chút xíu nghe con',
    other:
      'Trạm xá mấy giờ mở cửa rứa con|Tui muốn nói chuyện với bác sĩ|Bữa ni mưa to quá, ngập hết đường|Tái khám thì có cần nhịn đói không con|Thuốc ni uống chung với thuốc nam được không|Cháu nội tui mới biết đi|Đổi giúp tui lịch hẹn qua thứ sáu|Ăn nhiều nước mắm có hại chi không|Giấy chuyển viện thì xin ở mô|Tui tính cuối tuần ra Huế chơi',
  },
  south: {
    urgent:
      'Trời ơi ngực tui nó siết lại, đổ mồ hôi hột luôn con|Tui thở hổng kịp, phải ngồi chồm tới trước mới thở được|Má tui bị xệ một bên mặt rồi, nói hổng ai hiểu|Cánh tay trái tui xụi lơ, giơ lên hổng được|Ổng nằm dài ra đó, lay hoài hổng nhúc nhích|Tui trợt té đập đầu, máu ra ướt hết cái áo|Dạ thì, ờ, tui thấy, thấy đau ngực quá, đau chạy lên hàm|Bé nhà tui đang giựt tay giựt chưn, kêu hổng biết gì|Con mắt tui tự nhiên đen thui một bên, hổng thấy đường|Đau bao tử, í lộn, đau ngay giữa ngực nè con, đau dữ thần|Tui ọc ra máu bầm đầy cái khăn rồi|Mới chích thuốc về mà môi sưng chù vù, khó thở quá|Tui đi tiêu ra toàn máu, người lả đi rồi|Nhức đầu muốn nổ tung, đó giờ chưa bị vậy, ói miết|Ông già tui nuốt cả nắm thuốc ngủ, giờ thở khò khè kêu hổng dậy|Cái chân hết sưng mà thở thì ngộp, nằm xuống là hổng thở nổi|Cho xe cứu thương tới nhà tui lẹ lẹ, tui hết chịu nổi|Tui vừa xỉu cái rầm ngoài chợ, mới mở mắt ra nè|Ngực nặng trịch, tim đánh trống dồn, choáng quá trời|Nãy giờ tui nói chuyện cà lăm, nửa bên mặt tê cứng',
    worse:
      'Người rã rời hơn hôm kia, nhấc cái ly cũng thấy đuối|Nó nhức dữ hơn hồi hôm|Hổng bớt mà còn tệ thêm nữa|Chưn sưng bự hơn hôm qua|Ho quá trời, nhiều hơn mấy bữa trước|Càng lúc càng đuối đó con|Nặng hơn rồi, đi vài bước là phải nghỉ|Hồi đầu tuần còn đỡ, giờ đau nhiều lên',
    better:
      'Khỏe hơn bữa hổm nhiều rồi con|Bớt dữ lắm, ăn được hai chén cơm|Giờ thấy êm êm rồi|Hổng còn nhức nhiều như trước nữa|Đỡ hơn, tối ngủ ngon|Chưn xẹp bớt rồi con|Nhẹ hơn hồi tuần trước|Người coi bộ tươi tỉnh lại rồi|Từ bữa đổi toa tới nay thấy êm hơn hẳn',
    same: 'Cũng y chang vậy hà|Bữa trước tui khai sao thì nay cũng nhiêu đó|Thì nó cứ vậy hoài đó con|Chưa bớt, mà cũng hổng nặng hơn|Giống như hôm bữa|Vẫn vậy à, bình bình|Trước sao giờ vậy|Hổng lên hổng xuống gì hết',
    deny: 'Hổng có đâu con, khỏe re|Hết trơn hết trọi rồi|Đâu có, đầu óc tỉnh queo|Cả tuần nay đầu óc đứng yên, hổng quay mòng mòng nữa|Không con, đi đứng ngon lành|Hổng có chóng mặt chóng mày gì ráo|Dạ hông|Có, í hổng có, tui nhớ lộn hôm trước|Trời đất, tui mạnh cùi cụi mà|Khỏi rồi, khỏi cả tuần nay|Hổng bị gì hết á',
    confirm:
      'Uống rồi con, uống lúc ăn sáng xong|Tui mới nuốt hai viên với miếng nước dừa|Có uống đàng hoàng à nghen|Sáng trưa gì tui cũng dùng hết phần của mình|Ừa, con gái tui canh uống rồi|Chưa uống, ủa lộn, uống rồi, vỏ thuốc còn đây nè|Tui uống đúng giờ luôn|Xong hết trơn rồi|Uống đều mà, hổng bỏ cữ nào',
    not_done:
      'Chưa con ơi, lu bu quá quên mất|Giờ này chưa có uống|Hôm nay tui nhịn thuốc, thấy khỏe rồi|Chút nữa ăn cơm xong mới uống|Uống rồi, ủa mà đâu, hồi hôm uống, sáng nay chưa|Hổng uống, hết thuốc hai bữa rồi|Chưa đụng viên nào hết|Tính lát uống nè con',
    unsure:
      'Đầu óc tui lúc này như cái rổ, chịu thua|Nhớ mang máng vậy thôi, chớ hỏi kỹ thì tui chịu|Ai biết đâu, tui quên trước quên sau|Uống chưa ta, tui cũng hổng biết|Chắc có, mà tui hổng dám nói chắc|Để tui coi lại hộp thuốc cái đã, hổng nhớ|Lúc nhớ lúc quên, hổng nói được',
    repeat:
      'Máy nhà tui rè, mấy chữ cuối mất tiêu|Con đọc câu đó thêm lần nữa đi|Ủa, nói gì vậy con|Nói lớn chút xíu, tui lãng tai|Nhanh quá, nói từ từ thôi con|Tui nghe rè rè, con nói lại đi',
    pause:
      'Khoan, để tui vô tắt nồi cơm|Chờ xíu nghen, con nít khóc|Giữ máy nha, tui kiếm cái kiếng|Đợi tui uống miếng nước cái',
    other:
      'Chủ nhật phòng khám có mở cửa hông|Cho tui nói chuyện với bác sĩ đi con|Con gái tui bên Mỹ mới về chơi|Bữa nay nắng dữ quá trời|Uống thuốc này kiêng ăn gì vậy con|Dời giùm tui lịch khám qua tháng sau|Khám bảo hiểm thì đem theo giấy gì|Trái cây nào tốt cho người cao máu|Tui đang coi cải lương|Bãi giữ xe ở cổng nào vậy con',
  },
}
export const buildHoldout = () => {
  const out = []
  for (const [region, groups] of Object.entries(SENTENCES))
    for (const [intent, lines] of Object.entries(groups))
      for (const text of lines.split('|'))
        out.push({
          id: 'DL-' + String(out.length + 1).padStart(3, '0'),
          region,
          question: ASK[WITH[intent]],
          text,
          expect: intent,
        })
  return out
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  writeFileSync(
    new URL('./holdout-300.json', import.meta.url),
    '[\n' +
      buildHoldout()
        .map((r) => JSON.stringify(r))
        .join(',\n') +
      '\n]\n',
  )

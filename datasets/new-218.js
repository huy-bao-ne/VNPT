// Bộ kiểm thử độc lập giai đoạn 42. Viết tay và khóa TRƯỚC khi viết câu huấn luyện của giai đoạn này.
// Nhấn vào chỗ hay nhầm: đỡ với nặng, phủ định, người bệnh với người khác. Chỉ xem tổng số.
//   node datasets/new-218.js   tạo new-218.json và in mã SHA-256
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const BANK = {
  urgent: `Ngực bác như có tảng đá đè lên, thở không ra hơi|Nửa người bên trái bác tự nhiên không nhấc lên được|Bác vừa nôn ra một bụm máu đỏ tươi|Tui thở không nổi, môi tím hết rồi con ơi|Tự dưng mắt tối sầm, bác ngã xuống nền không gượng dậy được|Mệ đau thắt giữa ngực, lan ra cánh tay luôn|Cái miệng dì méo qua một bên, nói người ta nghe không ra|Bác uống lộn nguyên vỉ thuốc ngủ rồi cháu ơi|Đầu đau như búa bổ, nôn vọt ra, cổ cứng đờ|Chân tay bác co rút liên hồi không dừng được|Tui ho ra máu cục, khó thở quá|Ngực tôi đau dữ lắm, mồ hôi ra ướt áo|Chồng tôi ngất trong nhà tắm, gọi mãi không thưa|Bà cụ nhà tôi co giật, mắt trợn ngược|Em gái tui té cầu thang bất tỉnh rồi|Thằng cháu ngoại tím tái, không thấy thở nữa|Bố tôi đang ôm ngực, mặt trắng bệch ra|Ôn nhà tui nằm gục ngoài sân, kêu không dậy|Má tui nói đớ lưỡi, tay phải buông thõng|Chị dâu tôi chảy máu xối xả, cầm không được|Con trai bác vừa lên cơn co giật, sùi bọt mép|Ông hàng xóm gục trước cửa nhà, không có phản ứng|Vợ tui thở khò khè, mặt tái xanh, nói không ra lời|Ba tui đau ngực lăn lộn nãy giờ`,
  worse: `Mấy hôm trước còn đỡ, từ tối qua lại đau tăng lên|Tưởng khỏi rồi ai dè hôm nay đau hơn trước|Không đỡ tí nào, càng ngày càng mệt thêm|Chân bữa nay sưng to hơn hôm qua nhiều|Uống thuốc vô mà chóng mặt còn nhiều hơn|Hết đỡ rồi cháu ạ, giờ lại nhức hơn|Trước leo được hai tầng, giờ một tầng đã phải nghỉ|Cơn ho dày hơn, đêm nào cũng thức|Bựa ni hắn đau dữ hơn bựa tê|Ngày một yếu đi cháu ơi|Chứng tê tay lan lên tới khuỷu rồi, hôm trước chỉ ở ngón|Đau không giảm mà còn lan xuống bắp chân|Dạo này xuống sức hẳn, ăn cũng kém đi|Hôm qua nhức một, hôm nay nhức tới ba|Tui thấy trong người sa sút hơn tuần rồi|Mệt tăng lên từng ngày đó con|Vết loét rộng ra thêm chứ không khép lại|Lúc đầu nhẹ, chừ thì nặng thêm rồi|Khó ngủ hơn đợt trước nhiều|Cái lưng bữa nay hành dữ hơn mọi bữa|Ba hôm nay cứ tụt dần, người rã rời hơn|Đau lại rồi, mà lần này đau sâu hơn|Bụng trướng hơn hồi sáng|Nói chung là tệ hơn lần trước cháu gọi`,
  better: `Không còn đau như hôm trước nữa, nhẹ nhiều rồi|Đau giảm được khoảng bảy phần|Hôm nay bác thấy khoan khoái, không nặng nề như bữa trước|Chân hết sưng, đi lại thoải mái hơn|Trước mệt lắm mà giờ thấy khỏe ra|Cơn chóng mặt thưa dần rồi cháu ạ|Bựa ni mệ thấy nhẹ cái đầu hơn bựa tê|Bớt nhiều rồi, hổng còn nặng như hôm bữa|Ho ít đi, đêm ngủ được rồi|Dễ thở hơn hôm qua nhiều|Đỡ nhiều chứ không có nặng thêm|Vết thương khô miệng, đỡ nhức rồi|Bác tỉnh táo hơn, ăn thấy ngon miệng lại|Tui bớt tê tay rồi con|Từ hôm đổi thuốc là thấy dịu hẳn|Cái khớp bớt cứng, sáng dậy co duỗi được|Hôm trước nhức mười, nay chỉ còn hai ba|Người có sức trở lại rồi cháu|Dạo ni hắn lui bớt, đỡ khổ hẳn|Mấy bữa nay khá dần lên đó con|Bụng êm hơn, không còn cồn cào|Nhờ uống đều nên đỡ thấy rõ|Sưng xẹp bớt rồi, mang giày vừa lại|Bác thấy khá hơn lần cháu gọi trước`,
  same: `Chẳng hơn chẳng kém, vẫn như hôm trước|Không nặng thêm mà cũng chưa đỡ|Vẫn đau y như cũ cháu ạ|Cũng rứa thôi, nỏ khác chi|Hổng thay đổi gì hết trơn á|Đau vẫn chừng đó, không tăng không giảm|Mười bữa nay vẫn một mức như vậy|Uống thuốc rồi mà vẫn nguyên như thế|Tình hình đâu vẫn hoàn đấy|Vẫn lình xình như tuần rồi|Ho thì vẫn ho, như bữa trước thôi|Giống hệt hôm qua, chưa thấy chuyển|Bác thấy vẫn bình bình như cũ|Cái đau vẫn nằm đó, chưa đi đâu cả|Chưa thấy khá mà cũng không tệ đi|Cũng y chang lần trước con hỏi|Vẫn mệt cỡ đó, không hơn|Chừng mô vẫn chừng nấy`,
  deny: `Không, bác không đau ngực|Chẳng có khó thở gì cả cháu|Hổng có bị sốt đâu con|Nỏ có chóng mặt mô|Tay chân bác không tê, cử động bình thường|Bác có ngã bao giờ đâu|Không thấy buồn nôn gì hết|Làm gì có chuyện đau đầu|Không, chưa hề ngất lần nào|Mắt bác vẫn sáng, không mờ|Dạ không, không có triệu chứng đó|Tui đâu có ho|Bác không bị sưng chân|Không có gì bất thường cả|Ai bảo bác đau tim, không có đâu|Chả thấy nhức mỏi chỗ nào|Không đâu cháu, không phải thế|Hổng phải vậy, tui không bị|Mệ không có đau bụng chi hết|Cái đó thì không có|Đi tiểu vẫn bình thường, không buốt|Không hề tức ngực cháu nhé`,
  confirm: `Đúng rồi cháu, bác có làm vậy|Ừ, uống xong xuôi cả rồi|Có chứ, sáng nào cũng uống|Vâng đúng, tôi đây|Dạ phải đó con|Ừa, tui uống hồi nãy rồi|Rồi, đo huyết áp lúc sáu giờ|Có, có bị như thế|Chính xác, hôm đó bác có nói|Phải rồi, đúng thuốc đó|Mệ uống đủ cả hai cữ rồi|Ừ thì có, cháu nhớ đúng đấy|Có nhé, bác đã ăn rồi mới uống|Đúng, hôm qua bác có đau|Dạ rồi, tui làm theo lời bác sĩ|Ừ, bác đồng ý|Được, cháu cứ đặt lịch giúp bác|Uống rồi chứ không có quên đâu`,
  not_done: `Hôm nay bác chưa đụng tới viên nào|Ôi thôi, quên béng mất cữ sáng rồi|Chưa uống đâu, đang chờ ăn cơm|Tui chưa có uống con ơi|Bác chưa đo, máy để trên gác|Cữ tối qua bác ngủ quên nên không uống|Mệ nỏ uống, thấy đắng quá|Hết thuốc hai hôm nay nên không có mà uống|Chưa kịp, lát nữa bác uống|Bác tự ngưng ba ngày nay rồi|Bữa nay đi đám nên bỏ cữ trưa|Chưa làm được cháu ạ|Thuốc vẫn còn nguyên trong hộp, chưa bóc|Hổng uống, sợ hại bao tử|Chưa đi khám, bận quá|Bác mới uống có một nửa, còn một nửa chưa uống|Sáng dậy trễ nên lỡ mất thuốc|Định uống mà rồi lại quên`,
  unsure: `Bác không dám chắc là đã uống chưa|Lẫn lộn hết cả, chẳng nhớ nữa|Có lẽ rồi, mà cũng có khi chưa|Tui quên mất, hổng nhớ nổi|Bác chịu, không biết trả lời sao|Khó nói quá, lúc thấy thế này lúc thế khác|Mệ nỏ rõ nữa|Để hỏi lại bà nhà chứ bác không nhớ|Hình như là có thì phải|Chưa biết nữa con|Bác cũng đang phân vân|Không rõ là đỡ hay không|Lúc nhớ lúc quên, bác không chắc|Chắc là uống rồi, mà không nhớ rõ|Hổng biết sao nói luôn|Bác không để ý nên không biết`,
  repeat: `Cháu hỏi lại đi, bác chưa nghe kịp|Hả, nói gì nghe không ra|Máy rè quá, nói lại xem|Con nói chi rứa, mệ chưa nghe|Nói chậm chậm lại giùm tui|Câu hồi nãy là gì con|Bác nghe tiếng được tiếng mất, cháu nhắc lại đi|Ủa, hỏi gì vậy|Cháu vừa nói cái chi|Lặp lại giúp bác câu đó|Bác nặng tai, cháu nói to lên|Xin lỗi, tôi chưa nghe rõ câu hỏi`,
  pause: `Đợi bác ra xem ai gọi cổng|Khoan đã cháu, bác tắt bếp cái|Chờ tui lấy cái kính|Từ từ, để bác lấy giấy ghi|Giữ máy nghen, tui ra ngoài chút|Mệ đi lấy hộp thuốc đã, chờ tí|Một phút thôi, bác uống ngụm nước|Khoan hỏi, cho bác thở đã nào|Đợi chút, cháu nội đang khóc|Chờ bác vặn nhỏ cái ti vi|Để bác ngồi xuống đã rồi nói|Dừng chút đi con, có khách tới`,
  other: `Nhà bác mới sửa xong cái bếp|Cháu tên gì, làm ở đâu thế|Bác muốn đổi giờ tái khám|Cho tôi gặp cô điều dưỡng|Thuốc này uống trước hay sau ăn|Bác bị đau đầu từ sáng|Dạo này bác hay mất ngủ|Hôm nay người khỏe, ăn ngủ tốt|Con bác sắp cưới vợ|Hồi trẻ bác từng mổ ruột thừa|Năm ngoái ông nhà bác bị tai biến, giờ ổn rồi|Bệnh này có ăn mặn được không|Hôm qua nhỡ cuộc gọi của bệnh viện|Bác thèm bát phở quá|Trời nóng quá cháu nhỉ|Lúa năm nay được mùa|Nghe nói người bên xóm mới đột quỵ tuần trước|Nếu bị khó thở thì phải gọi ai|Bác bị ngứa hai cánh tay|Giá khám bây giờ bao nhiêu|Cháu gọi từ phòng khám nào|Tui muốn nói chuyện với bác sĩ|Bác ổn, không có gì phải lo|Hết bảo hiểm thì làm sao|Bác sĩ dặn ăn nhạt phải không|Chừng nào tui đi tái khám|Cháu ngoan quá, cảm ơn cháu|Bác hơi đau lưng|Hôm nay bác đo được một trăm ba mươi trên tám mươi|Hôm nọ xem phim thấy người ta ngất trên đường`,
}
const region = (t) =>
  /(?<!\p{L})(?:mệ|o|ni|rứa|nỏ|mô|chi|răng|hắn|bựa|chừ|nờ|tê|hí|hè|nớ|mi|ôn)(?!\p{L})/iu.test(t)
    ? 'central'
    : /(?<!\p{L})(?:dì|ngoại|hổng|nghen|hổm|tui|má|ổng|hà|xíu|dùm|giùm|bữa|trơn|ừa)(?!\p{L})/iu.test(
          t,
        )
      ? 'south'
      : 'north'
export const build = () =>
  Object.entries(BANK).flatMap(([expect, list]) =>
    list.split('|').map((text, i) => ({
      id: `P-${expect}-${String(i + 1).padStart(2, '0')}`,
      region: region(text),
      expect,
      text,
    })),
  )
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const body = JSON.stringify(build(), null, 1) + '\n'
  writeFileSync(new URL('./new-218.json', import.meta.url), body)
  console.log(build().length, createHash('sha256').update(body).digest('hex'))
}

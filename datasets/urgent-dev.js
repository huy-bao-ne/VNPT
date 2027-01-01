// Bộ câu tìm lỗi của luật khẩn: được mở ra xem và dùng để sửa luật, không dùng làm điểm đánh giá.
// Bộ đánh giá tương ứng là urgent-150.js. Tạo lại urgent-dev.json: node datasets/urgent-dev.js
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { buildRows } from './voice-300.js'

const SENTENCES = {
  north: {
    urgent:
      'Lồng ngực bác cứ bị ép chặt lại|Bác thấy nặng ngực, khó chịu lắm|Giữa ngực bác nóng rát rồi đau xuyên ra lưng|Bác thở không đủ hơi cháu ạ|Bác cứ phải há mồm ra mà thở|Bác ngạt quá, cho bác xin ít không khí|Thở được một tí lại phải dừng, mệt đứt cả hơi|Mép bác bị trễ xuống một bên|Mặt bác tự nhiên cứng đơ nửa bên|Tay bác tự dưng rũ xuống, không cầm nổi cái thìa|Chân bác khuỵu xuống, không đứng lên được nữa|Một bên người bác tự nhiên mất hết sức|Bác nói không ra câu ra cú gì cả|Giọng bác tự nhiên méo đi, líu lưỡi|Bác nhìn cái gì cũng thành hai, tự nhiên thế|Hai mắt bác tối đen lại, không nhìn ra gì|Bác vừa bị ngất, ngã lăn ra nền nhà|Bác thấy lả đi, sắp không biết gì nữa rồi|Bà nhà tôi gọi không mở mắt, người lạnh toát|Con tôi lên cơn co giật, mắt trợn ngược|Bố tôi không thở nữa cháu ơi|Bác nôn ra máu đen như bã cà phê|Phân bác đen sì, lẫn cả máu|Mũi bác chảy máu mãi không cầm|Máu ở chân bác chảy thành vũng rồi|Bác ngã gãy chân rồi, không đứng lên được|Bác bị ngã, đầu va vào tường chảy máu|Đầu bác đau khủng khiếp, mắt nhìn không rõ|Tự nhiên đầu bác đau như sét đánh|Bác uống nhầm thuốc của ông ấy, uống cả nắm|Bác uống quá mất mười viên rồi cháu ạ|Bác nuốt hết cả lọ thuốc ngủ rồi|Tim bác đập nhanh quá, người choáng váng|Tim bác như ngừng đập ấy|Gọi xe cấp cứu đến đây ngay cháu ơi|Làm ơn cứu bác, bác không chịu nổi nữa|Bác sắp chết rồi cháu ơi|Người bác tím tái, chân tay lạnh ngắt|Bác đo huyết áp thấy hai trăm linh năm|Mặt với môi bác sưng vù, nghẹt cả thở sau khi uống thuốc',
    other:
      'Bác không đau ngực, chỉ hơi mỏi lưng|Bác uống đủ hai viên như đơn rồi|Mép bác bị lở, bôi thuốc là khỏi|Hôm kia bác đọc báo thấy người ta ngất ngoài đường|Bác hắt hơi sổ mũi thôi, thở vẫn bình thường|Chân bác hơi yếu từ lâu rồi, vẫn đi lại được|Bác đánh rơi cái thìa, cúi nhặt hơi đau lưng|Gãy cái chân ghế nên bác phải sửa|Bác nhìn rõ lắm, không mờ gì đâu|Bác lỡ uống muộn nửa tiếng có sao không|Tim bác vẫn đập bình thường|Bác không bị ngã, chỉ vấp nhẹ thôi|Cháu bác nghịch ngã trầy đầu gối|Hết cả lọ thuốc nhỏ mắt rồi cháu ạ|Mũi bác ngạt vì thời tiết|Bác cứu được con mèo mắc trên cây|Bố bác mất lâu rồi, ngày xưa bị liệt|Lúc leo dốc bác thở dốc một tí rồi thôi|Hôm nay bác hơi lả vì chưa ăn sáng|Bác đi cấp cứu hồi tháng trước, giờ khỏe rồi',
  },
  central: {
    urgent:
      'Ngực tui đau rứa mà nỏ biết răng, đau lắm|Tui nghe nằng nặng trong ngực, thở nỏ nổi|Ngực tui như lửa đốt, đau tận vai|Tui thở nỏ ra hơi con ơi|Tui bị nghẹt, hơi nỏ vô được|Hơi thở tui chừ yếu lắm, đứt từng khúc|Mồm tui méo xẹo đi rồi con|Nửa mặt tui chừ nỏ cử động được|Cánh tay tui chừ nỏ còn sức, giơ nỏ lên|Cái chân tui tự nhiên quỵ xuống, bước nỏ nổi|Nửa bên người tui tê rần rần|Tui muốn nói mà nỏ thốt ra lời|Lưỡi tui ríu lại, nói nỏ ra chi|Con mắt tui tự nhiên nỏ nhìn ra chi|Tui vừa lăn ra bất tỉnh, chừ mới tỉnh|Tui xây xẩm, chắc xỉu mất thôi|Ông nhà tui nằm im ru, lay nỏ dậy|Mạ tui lên cơn giật, cứng đờ người|Bà xã tui nỏ thở nữa con ơi|Tui mửa ra máu bầm con ơi|Đi cầu toàn máu là máu con nờ|Máu chảy ướt hết áo, bịt nỏ nổi|Tui bị té, nỏ nhấc người lên được|Tui té trúng đầu, chừ choáng lắm|Mệ trượt chân té, chân nỏ đứng nổi|Cái đầu tui đau như nứt ra|Tui nhức đầu dữ, mắt mờ hẳn đi|Tui lộn thuốc, uống một lần hết vỉ rồi|Mệ uống lỡ hai chục viên thuốc rồi|Tim tui nhảy loạn, tức ngực lắm|Tui đau tim quá con ơi|Gọi giùm tui xe cứu thương con|Cứu tui với, ai cứu tui với|Tui chết mất con ơi|Chân tay tui lạnh ngắt, tím hết rồi|Huyết áp tui đo một trăm chín mươi tám|Tui uống thuốc xong sưng mặt, thở nỏ được|Chú tui đang bị đột quỵ, méo miệng rồi|Tự nhiên tui nỏ nhấc nổi cái tay phải|Cháu ơi tui nguy rồi, mệt muốn đứt hơi',
    other:
      'Tui nỏ bị té bữa mô hết|Ngực tui bình thường, nỏ đau chi|Con gà nhà tui bị liệt chân|Tui đau cái lưng vì cúi nhổ cỏ|Tui uống một viên thôi, nỏ uống nhiều|Mắt tui đỏ vì bụi, rửa là hết|Bữa tê nghe o nớ kể có người đột quỵ|Tui nói ít vì đau họng|Tay tui dính mủ mít rửa nỏ ra|Tui hết choáng từ hôm qua|Con chó nhà tui nằm im nỏ sủa|Tui quên uống một bữa, có răng không|Trời nóng quá tui đổ mồ hôi|Tui ngủ say, con kêu cửa nỏ nghe|Tui bị đau bụng chút, đi cầu xong là hết|Hồi trước tui có đau tim, chừ mổ rồi|Tui mệt chút vì thức coi đá banh|Chai dầu nhà tui hết rồi con|Máu tui thuộc nhóm O|Tui cầm cái cuốc lâu nên mỏi tay',
  },
  south: {
    urgent:
      'Ngực tui nó đè nặng quá trời con ơi|Tui đau nhói bên ngực trái nè con|Tui thấy ép trong ngực, lan lên cổ|Tui thở hổng nổi nữa rồi|Tui bị ngộp hơi, thở rút lên từng cơn|Hơi tui nó hụt hụt, nói hổng nổi|Cái miệng tui nó kéo qua một bên rồi con|Mặt tui bị đơ nửa bên rồi|Tay mặt tui tự nhiên hổng nhúc nhích được|Giò tui xụi rồi, đứng hổng có vững|Nửa người tui nó yếu đi, hổng nghe lời|Tui nói cà lăm, lưỡi nó cứng ngắc|Tui nói hổng ra tiếng nữa con|Con mắt tui tự nhiên đui luôn rồi|Mắt tui nhìn đâu cũng tối thui|Tui mới xỉu hồi nãy, giờ còn run|Đầu óc quay cuồng, tui sắp té rồi|Ông xã tui nằm đơ ra, kêu hổng nhúc nhích|Con tui làm kinh, sùi bọt mép|Ba tui ngưng thở rồi con ơi|Tui ọc ra máu nè con|Tui đi cầu ra máu quá trời|Máu chảy hoài, băng lại cũng hổng ngưng|Tui té xe, giờ ngồi dậy hổng nổi|Tui bị té đập đầu xuống gạch|Má tui té cầu thang, hổng biết gì hết|Đầu tui nhức như búa bổ, ói quá trời|Tự nhiên đầu tui đau điếng, hoa mắt|Tui lỡ uống hết bịch thuốc rồi con|Tui uống dư cả chục viên luôn|Thằng cháu tui nuốt hết lọ thuốc của tui|Tim tui nó đập loạn xạ, muốn xỉu|Tim tui nhói quá con ơi|Kêu xe cấp cứu tới lẹ đi con|Cứu tui với con ơi, hổng chịu nổi|Tui sắp chết rồi con ơi|Môi tui tím rịm, tay chân lạnh ngắt|Huyết áp tui hai trăm lẻ mấy rồi con|Uống thuốc xong tui nổi mề đay, nghẹt thở|Nói chuyện tự nhiên líu nhíu, tay yếu xìu',
    other:
      'Tui hổng bị ngộp, chỉ nghẹt mũi thôi|Tui đau vai thôi, ngực hổng sao|Cái xe tui bị chết máy|Hồi xưa tui có té xe một lần|Thằng cháu tui ói vì ăn nhiều quá|Mắt tui nhìn xa hơi mờ, đeo kiếng là rõ|Tui uống hai viên y như toa|Mai tui đi khám tim định kỳ|Tay tui tê khi ngủ đè, chút là hết|Tui mệt muốn chết vì dọn nhà|Con cá cắn tay tui chảy chút máu|Tui cười đau bụng muốn xỉu luôn|Bịch thuốc hết rồi, con gởi thêm nghen|Nhà kế bên có xe cấp cứu hồi hôm|Tui lỡ quên uống hôm qua|Tui nói giỡn vậy thôi, khỏe re hà|Tui hổng có uống dư viên nào|Tui chóng mặt chút xíu hồi sáng, hết rồi|Đầu tui nhức nhẹ, uống nước là đỡ|Cái tay cầm nồi nó gãy rồi',
  },
}
// Vòng hai: nhiều câu miền Trung, miền Nam hơn, vì Speech to Text hay nghe nhầm “nỏ”, “hổng” và các
// tiếng địa phương. Phần “other” là câu phủ định có từ nguy hiểm.
const MORE = {
  north: {
    urgent:
      'Bác thở khò khè, nói một câu là phải nghỉ|Ngực bác cứ quặn lại, chịu không thấu|Bác không nhấc nổi cánh tay trái|Mồm bác méo sang phải rồi cháu|Bác nhìn mờ hẳn đi, tự nhiên thế|Bác ngã từ trên giường xuống, không dậy được|Bà nhà tôi gọi mãi không thưa|Bác nôn ra toàn máu|Bác uống nhầm cả vỉ thuốc ngủ|Bác thấy tối sầm mặt mũi, sắp ngất|Lưỡi bác líu lại, nói không thành tiếng|Máu chảy nhiều lắm, băng mãi không cầm|Bác đau đầu như búa bổ, nôn liên tục|Bác tê hết nửa người bên phải|Con ơi cứu bác với',
    other:
      'Miệng bác vẫn bình thường, không méo|Bác không cần cấp cứu, cảm ơn cháu|Bác chưa từng bị co giật|Chân tay bác vẫn cử động được tốt|Bác không tức ngực cũng không khó thở|Bác không uống nhầm thuốc đâu|Không, mắt bác vẫn nhìn rõ|Bác không nôn ra máu|Bác có ngất đâu, chỉ buồn ngủ thôi|Bác nói vẫn rõ, không ngọng',
  },
  central: {
    urgent:
      'Tui thở nỏ được nữa con ơi|Ngực tui đau thắt, nỏ chịu nổi|Tui nỏ nhấc được cái chân trái|Miệng mệ méo qua một bên rồi|Mắt tui chừ nỏ thấy chi hết|Tui té trong bếp, nỏ đứng dậy được|Kêu ông nhà tui mà nỏ thấy trả lời|Tui nôn ra toàn máu con ơi|Mệ uống nhầm cả vỉ thuốc rồi|Tui xây xẩm mặt mày, sắp xỉu rồi|Lưỡi tui cứng lại, nói nỏ được|Máu chảy nỏ cầm được con ơi|Đầu tui đau như búa bổ, nôn hoài|Nửa người tui tê liệt rồi|Hơi thở tui ngắn lắm, thở nỏ kịp|Chân tui nỏ bước nổi, yếu xìu|Tay tui nỏ cầm được cái chi hết|Mẹ tui nằm đó nỏ nhúc nhích|Tui khó thở quá, nằm nỏ được|Tui tức ngực quá con nờ',
    other:
      'Miệng mệ nỏ méo chi|Tui nỏ cần cấp cứu mô|Tui chưa khi mô co giật|Tay chân tui vẫn cử động được|Tui nỏ tức ngực, nỏ khó thở|Tui nỏ uống nhầm thuốc mô|Mắt tui vẫn thấy rõ|Tui nỏ nôn ra máu chi|Tui nỏ xỉu, buồn ngủ thôi|Tui nói vẫn rõ con ơi',
  },
  south: {
    urgent:
      'Tui thở hổng được nữa con ơi|Ngực tui đau thắt, chịu hổng nổi|Tui nhấc hổng nổi cái chưn trái|Miệng tui méo qua một bên rồi con|Mắt tui giờ hổng thấy gì hết|Tui té trong bếp, đứng dậy hổng được|Kêu ổng hoài mà ổng hổng trả lời|Tui ói ra toàn máu con ơi|Tui uống lộn nguyên vỉ thuốc rồi|Tui xây xẩm mặt mày, sắp xỉu rồi|Lưỡi tui cứng lại, nói hổng được|Máu chảy hổng cầm được con ơi|Đầu tui nhức như búa bổ, ói hoài|Nửa người tui tê liệt rồi|Hơi thở tui ngắn lắm, thở hổng kịp|Chưn tui bước hổng nổi, yếu xìu|Tay tui cầm hổng được gì hết|Má tui nằm đó hổng nhúc nhích|Tui khó thở quá, nằm hổng được|Tui tức ngực quá con ơi',
    other:
      'Miệng tui hổng có méo|Tui hổng cần cấp cứu đâu|Tui chưa bao giờ bị co giật|Tay chưn tui vẫn cử động được|Tui hổng tức ngực, hổng khó thở|Tui hổng uống lộn thuốc đâu|Mắt tui vẫn thấy rõ|Tui hổng có ói ra máu|Tui hổng xỉu, buồn ngủ thôi|Tui nói vẫn rõ mà con',
  },
}
export const buildUrgentDev = () => [
  ...buildRows(SENTENCES, 'TL-', 10),
  ...buildRows(MORE, 'TN-', 10),
]
if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  writeFileSync(
    new URL('./urgent-dev.json', import.meta.url),
    JSON.stringify(buildUrgentDev(), null, 2) + '\n',
  )

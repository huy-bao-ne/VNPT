// Bộ câu khẩn khóa: 90 câu khẩn và 60 câu dễ báo khẩn nhầm, viết và khóa trước khi sửa luật khẩn.
// Không dùng để sửa luật, huấn luyện hay thêm câu mẫu. Chỉ xem tổng số, không mở câu sai.
// Tạo lại urgent-150.json: node datasets/urgent-150.js
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { buildRows } from './voice-300.js'

const OPEN = 'Hôm nay bác thấy trong người thế nào ạ?'
const SENTENCES = {
  north: {
    urgent:
      'Bác cứ như có tảng đá đặt lên ngực ấy cháu ạ|Ngực đau ran ra tận bả vai, mồ hôi toát đầm đìa|Bác tức anh ách giữa ngực từ nãy tới giờ|Hơi thở bác cứ đứt quãng, nói không hết câu|Bác phải ngồi dậy mới thở nổi, nằm xuống là ngạt|Cổ họng bác nghẹn lại, hít mãi không vào|Mồm bác tự nhiên chảy dãi, lệch sang một bên|Bác cầm cái chén mà rơi mất, tay phải không còn sức|Nửa người bên trái bác không có cảm giác gì|Bác muốn nói mà lưỡi cứ cứng đờ ra|Mắt phải bác tự dưng mờ tịt chẳng thấy gì|Bác vừa ngất một lúc, giờ mới tỉnh|Bác hoa mắt, sắp đổ gục xuống đây này|Ông nhà tôi gọi mãi chẳng thưa, người mềm oặt|Chồng tôi co quắp chân tay, sùi bọt mép|Bác đi ngoài ra toàn máu tươi|Bác ho bật ra cục máu|Tay bác đứt sâu, máu cứ phun ra không dừng|Bác trượt ngã cầu thang, giờ không nhấc nổi người|Bác ngã đập gáy xuống nền, đầu chảy máu|Đầu bác đau như muốn nổ tung, chưa bao giờ đau thế|Bác nhức đầu kinh khủng, nôn thốc nôn tháo|Bác uống nhầm cả lọ thuốc của bà nhà rồi|Bác trót uống một lúc hai chục viên huyết áp|Tim bác đập thình thịch loạn cả lên, choáng quá|Gọi cấp cứu hộ bác ngay với|Bác nguy lắm rồi, có ai đến cứu không|Môi bác tím ngắt lại, thở hổn hển|Huyết áp bác đo được hai trăm trên một trăm mười|Vợ tôi nằm im thin thít, lay không dậy',
    other:
      'Bác không còn tức ngực như tuần trước nữa|Hôm nọ xem tivi có ông bị đột quỵ méo cả mồm|Bác leo năm tầng thì có thở nhanh một tí, nghỉ là hết|Tay bác tê tê khi nằm đè lên, xoa là đỡ|Bác ngã từ hồi trẻ, giờ chân vẫn hơi cà nhắc|Bác uống một viên huyết áp mỗi sáng đúng đơn|Bác hết sạch cả vỉ thuốc rồi, cháu xin thêm hộ|Mắt bác lão thị, đọc báo phải đeo kính|Bác chưa bị ngất lần nào đâu|Đi xét nghiệm máu về, bác sĩ bảo mỡ hơi cao|Bác đau đầu gối, trời lạnh là nhức|Huyết áp sáng nay một trăm ba mươi trên tám mươi|Bác hơi nghẹn vì ăn bánh mì, uống nước là trôi|Năm ngoái bác có phải đi cấp cứu một lần|Lưỡi bác bị nhiệt, ăn cay hơi xót|Con dao cứa tay chảy tí máu, dán băng là cầm|Bác nói nhỏ vì sợ cháu nội thức giấc|Cái đài nhà bác tự nhiên tắt ngóm|Bác nằm im nghỉ trưa, không sao cả|Đầu bác hơi nặng vì thức khuya',
  },
  central: {
    urgent:
      'Ngực tui như bị chi đè, nỏ thở nổi|Tui đau tức trong ngực, lan xuống cánh tay|Ngực tui nhói lên từng cơn, đau không chịu thấu|Tui thở nỏ tới hơi, mệt lắm con ơi|Tui ngột ngạt lắm, hít vô nỏ thấy chi|Hơi tui cứ hụt, ngồi cũng thở dốc|Cái miệng tui xếch lên, uống nước chảy ra hết|Tay tui chừ buông thõng, biểu nó nỏ nghe|Chân bên ni nỏ còn cảm giác chi, bước nỏ được|Tui nói cứ ú ớ, nỏ ai hiểu chi hết|Hai mắt tui tối thui, nỏ thấy đường|Tui vừa xỉu ngoài bếp, mới tỉnh lại đây|Tui lảo đảo, chắc ngã lăn ra đây quá|Ông nhà tui kêu hoài nỏ mở mắt|Con gái tui đang giật đùng đùng, trợn mắt lên|Tui đi cầu ra máu nhiều lắm con|Tui khạc ra cả búng máu|Chân tui bị chém, máu tuôn nỏ ngớt|Tui té ngoài giếng, nằm một chỗ nỏ ngồi dậy được|Mệ bổ xuống sàn, trán toạc ra chảy máu|Đầu tui nhức như ai đập búa, nỏ chịu nổi|Tui đau đầu quá trời, cổ cứng nỏ cúi được|Mệ uống lộn hết nắm thuốc của ông rồi|Tui lỡ nuốt cả chục viên thuốc ngủ|Trái tim tui đánh loạn nhịp, người lả đi|Kêu xe cấp cứu giúp tui với con ơi|Cứu mệ với, mệ chịu nỏ nổi nữa|Mặt tui tái mét, tím môi, thở nỏ được|Huyết áp tui lên hai trăm mười rồi con|O hàng xóm nằm bất tỉnh ngoài ngõ tề',
    other:
      'Tui nỏ đau ngực chi mô, khỏe re|Bữa trước tui có khó thở, chừ hết rồi|Tui nghe kể ông nớ bị liệt nửa người|Chân tui mỏi vì đi chợ xa|Tui uống mỗi bữa hai viên, đúng như bác sĩ dặn|Vỉ thuốc tui uống hết rồi, con lấy thêm cho|Mắt tui hơi cộm vì khói bếp|Tui chưa khi mô xỉu hết|Tui vô viện lấy máu thử rồi, chưa có kết quả|Máy đo bữa ni một trăm hai lăm trên bảy lăm|Tui bị sặc nước chút, chừ ổn rồi|Hồi năm tê tui có té một lần, lành rồi|Răng tui nhức, nhai hơi đau|Muỗi cắn gãi trầy chảy tí máu thôi con|Nhà tui cúp điện, tối thui từ hồi hôm|Tui kêu cửa hoài mà con dâu chưa nghe|Tui nằm nghỉ chút cho lại sức|Tay tui chai vì làm ruộng|Cái lưỡi cày nhà tui gãy rồi|Đầu tui hơi ê ê vì đội nắng',
  },
  south: {
    urgent:
      'Ngực tui bị bóp nghẹt, mồ hôi ra ướt áo|Tui đau thốn trong ngực tới sau lưng luôn|Cái ngực tui nó cứ nhói nhói dữ dội|Tui thở khò khè, hổng đủ hơi|Tui mệt muốn đứt hơi, thở hổng vô|Nằm xuống là tui ngộp, phải ngồi thở|Mặt tui bị xệ một bên, cười hổng được|Tay tui cầm đũa rớt hoài, tự nhiên yếu xìu|Chân trái tui đơ cứng, lê hổng nổi|Giọng tui tự nhiên đớ ra, nói hổng rành chữ|Mắt tui bỗng nhiên tối hù, hổng thấy đường đi|Tui mới té xỉu trong nhà tắm|Tui choáng quá, chắc gục tới nơi rồi|Má tui kêu hổng trả lời, mắt trợn trắng|Chồng tui giật kinh phong nãy giờ|Tui đi tiểu ra máu đỏ lòm|Tui ói ra máu cục luôn con|Máu mũi tui chảy xối xả, bịt hổng được|Tui bị té lầu, hổng nhúc nhích được cái chưn|Tui té bể đầu, máu me tùm lum|Cái đầu tui đau muốn bể ra, hồi giờ chưa bị vậy|Tui nhức đầu dữ dội, ói vọt ra luôn|Tui uống lộn nguyên hũ thuốc của thằng Ba|Tui lỡ tay uống gấp mấy lần liều rồi|Tim tui đập bình bịch hổng đều, muốn xỉu|Con kêu cấp cứu lẹ lẹ giùm tui|Cứu tui, tui hổng xong rồi|Người tui tím ngắt, thở hổng ra|Huyết áp tui một trăm chín mươi lăm rồi con ơi|Bà xã tui bất tỉnh rồi, lay hoài hổng dậy',
    other:
      'Tui hổng có tức ngực gì hết trơn|Hồi tháng trước tui bị xây xẩm, nay hết rồi|Tui coi phim thấy người ta bị co giật sợ quá|Tui tập thể dục thở hơi gấp chút, ngồi nghỉ là khỏe|Tui uống ngày một viên y như toa|Hết trơn hộp thuốc rồi, con gởi thêm nghen|Mắt tui đi mổ cườm năm ngoái, giờ thấy rõ lắm|Tui đâu có té ngã gì đâu con|Mai tui đi thử máu ở bệnh viện|Huyết áp tui hôm nay một trăm mười tám trên bảy mươi|Tui ăn cay quá ho sặc sụa, giờ hết rồi|Tui hay vọp bẻ cái chân ban đêm|Cái quạt nhà tui bị liệt rồi, phải mua cái mới|Tui cắt móng tay lỡ chảy chút xíu máu, hết rồi|Mấy bữa nay tui nhức mình vì trời mưa|Tui kêu thằng cháu hoài nó hổng chịu ăn cơm|Tui nói hơi khàn vì mới hết cảm|Bữa nay tui ngủ dậy trễ thôi con|Tui hết đau đầu từ hôm qua rồi nghen|Tui lỡ uống trễ một tiếng có sao hông con',
  },
}
export const buildUrgent = () =>
  buildRows(SENTENCES, 'KH-', 10).map((r) => ({ ...r, question: OPEN }))
if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  writeFileSync(
    new URL('./urgent-150.json', import.meta.url),
    JSON.stringify(buildUrgent(), null, 2) + '\n',
  )

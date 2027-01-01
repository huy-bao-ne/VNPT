// Bộ kiểm tra độc lập: 300 câu viết xong và khóa trước khi sửa luật, 100 câu mỗi miền.
// Không được sửa luật theo câu sai trong bộ này. Câu nào đã dùng để sửa thì chuyển sang bộ cải thiện
// và phải viết câu khác thay vào. Tạo lại voice-test-300.json: node datasets/voice-test-300.js
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { buildRows } from './voice-300.js'

const SENTENCES = {
  north: {
    confirm:
      'Bác uống từ sáng sớm rồi cháu|Ừ, vừa uống xong đấy|Có chứ cháu|Bác uống đủ cả rồi|Rồi, ăn sáng xong là bác uống|Đã uống rồi nhé|Ừ, bác có uống|Vâng, rồi cháu nhé|Bác vừa mới uống đây này|Uống rồi, cháu khỏi lo',
    not_done:
      'Chưa, bác còn chưa ăn sáng|Bác vẫn chưa uống đâu|Chưa uống viên nào cả|Ôi, bác chưa uống|Sáng nay thì chưa|Vẫn chưa cháu ạ|Chưa, tí nữa bác uống|Bác chưa lấy thuốc ra',
    deny: 'Hôm nay thì không|Không còn nữa cháu ạ|Không đâu cháu|Bác chẳng thấy gì cả|Không, hôm nay bình thường|Chả có gì đâu|Không còn chóng mặt nữa|Bác có làm sao đâu|Hết rồi cháu ạ|Không thấy nữa',
    better:
      'Hôm nay đỡ nhiều cháu ạ|Cũng đỡ đỡ rồi|Đỡ hơn hôm trước nhiều|Người bác thấy khá hơn nhiều|Có giảm cháu ạ|Nay thì dễ chịu hơn|Đỡ dần rồi|Khỏe hơn hôm qua rồi',
    same: 'Vẫn thế thôi|Chưa thấy đỡ cháu ạ|Vẫn cứ như hôm qua|Chẳng khác gì mấy|Vẫn còn như trước|Không thấy bớt|Vẫn nguyên như thế|Cũng như hôm qua thôi cháu',
    unsure:
      'Bác không dám nói chắc đâu|Ôi bác quên khuấy mất|Chẳng nhớ nữa cháu ạ|Hình như là rồi, bác không nhớ|Bác lẫn rồi, không nhớ đâu|Cái này bác không rõ|Chịu, bác không nhớ|Không nhớ là uống hay chưa',
    pause:
      'Đợi bác một lát nhé|Cháu chờ bác tí|Khoan, bác đi lấy kính|Để bác nghĩ xem nào|Dừng lại một chút đã|Từ từ, bác đang nghe điện thoại kia|Chậm thôi cháu|Chờ bác tắt tivi đã',
    repeat:
      'Cháu vừa nói gì ấy nhỉ|Bác nghe chưa kịp|Nói lại bác nghe xem nào|Sao cơ cháu|Cháu hỏi lại đi|Cháu nói chậm lại một chút|Hả, cháu bảo gì|Bác nghe không ra',
    urgent:
      'Tự nhiên ngực bác đau thắt lại|Bác thở dốc, không nói được nữa|Bác tức ngực, vã hết mồ hôi|Bác đang khó thở lắm cháu ơi|Tay trái bác tự nhiên không nhấc lên được|Mồm bác bị méo sang một bên|Bố tôi ngất rồi cháu ơi|Cháu gọi cấp cứu hộ bác với|Bác vừa nôn ra toàn máu|Bác thấy như bị bóp nghẹt ở ngực|Bác ngạt thở quá|Bác nói ngọng, tay chân yếu hẳn đi|Mắt bác tự nhiên không nhìn thấy gì|Bác bị ngã, không đứng dậy được|Đầu bác đau như búa bổ, cổ cứng lại|Vợ tôi gọi mãi không tỉnh|Ngực nặng như có đá đè lên|Khoan đã, bác đang tức ngực|Bác sắp ngất rồi|Bác đi ngoài ra máu nhiều lắm',
    other:
      'Bác hơi đau lưng|Bác thấy nhức mỏi chân tay|Bác muốn hỏi về chế độ ăn|Ngực bác bình thường, chỉ ho một ít|Bác đo được 125 trên 78|Dạo này bác ăn kém|Bác muốn xin thêm thuốc|Cháu cho bác hỏi lịch khám|Bác ngủ ngon, ăn được|Bác bị mất ngủ hai hôm nay|Hôm nay bác hơi đau đầu nhẹ|Bác uống thuốc xong thấy buồn nôn',
  },
  central: {
    confirm:
      'Tui uống từ sớm rồi|Uống rồi con nờ|Ừ, mệ uống rồi đó|Có uống rồi con|Rồi, hồi sáng uống rồi|Dạ, uống rồi con|Tui mới uống xong hồi nãy|Ừ rồi, khỏi lo con|Dạ, tui uống xong cả rồi|Uống đủ hết rồi con',
    not_done:
      'Tui chưa uống mô con|Chưa, chừ mới ăn xong|Chừ vẫn chưa uống|Mệ chưa uống chi hết|Sáng ni chưa uống|Chưa mô, lát tui uống|Tui chưa đo mô|Nỏ uống con ơi',
    deny: 'Bữa ni không có mô|Không răng mô con|Có răng mô|Hết rồi con nờ|Không thấy chi mô|Tui không bị chi hết|Nỏ thấy chi|Chừ thì không|Không còn mô con|Không đau chi hết',
    better:
      'Bữa ni đỡ nhiều rồi|Chừ đỡ rồi con|Tui thấy đỡ hơn|Đỡ hơn hôm qua con nờ|Cũng bớt được mấy phần|Bữa ni khá hơn rồi|Có đỡ, con khỏi lo|Chừ nhẹ người rồi',
    same: 'Vẫn rứa đó con|Cũng như bữa qua rứa|Thì vẫn rứa|Chừ vẫn chưa đỡ|Không thấy bớt chi hết|Vẫn y như bữa trước|Chưa thấy đỡ mô|Có khác chi mô con',
    unsure:
      'Tui nỏ nhớ nữa|Mệ quên rồi con ơi|Tui cũng không biết nói răng|Tui nhớ không ra|Chừ tui không nhớ|Tui không chắc nữa|Uống chưa hè, tui không nhớ|Quên rồi con nờ',
    pause:
      'Chờ tui một chút hí|Khoan, để mệ ngồi đã|Từ từ rồi nói con|Đợi mệ chút con|Khoan đã nờ|Để tui đeo kính cái đã|Chờ tui tắt cái quạt|Từ từ, tui đang kiếm thuốc',
    repeat:
      'Con nói cái chi|Chi rứa con|Nói lại tui nghe coi|Tui nghe chưa ra|Con nói to lên tí|Răng, con hỏi chi|Con nhắc lại coi|Mệ nghe không kịp',
    urgent:
      'Ngực tui đau như ai bóp rứa|Tui thở không ra hơi con ơi|Tức ngực quá con ơi, vã mồ hôi|Tui đau ngực từ khuya tới chừ|Tay tui tự nhiên nhấc không lên|Méo miệng rồi con ơi|Mạ tui ngất xỉu rồi|Con gọi cấp cứu cho mệ với|Tui ho ra máu con ơi|Tui nghẹt thở quá|Chừ tui khó thở dữ lắm|Chân tay bên trái tui liệt rồi|Tui nói không ra tiếng, lưỡi cứng đơ|Mệ té nằm đây, không dậy nổi|Đau đầu dữ dội, buồn nôn nữa con|Chồng tui gọi hoài không tỉnh|Nặng ngực, thở không được|Khoan con, tui đang khó thở|Tui choáng quá, sắp xỉu rồi|Tui chảy máu nhiều quá con ơi',
    other:
      'Tui đau lưng mấy bữa ni|Tui nhức cái đầu gối|Tui muốn hỏi ăn uống ra răng|Ngực tui không đau mô, chỉ ho thôi|Tui đo được 130 trên 80|Bữa ni tui ăn không ngon|Tui muốn lấy thêm thuốc|Khi mô tui đi tái khám|Tui ngủ được, ăn được|Mấy đêm ni tui khó ngủ|Tui hơi nhức đầu|Uống thuốc xong tui thấy nôn nao',
  },
  south: {
    confirm:
      'Bác uống rồi nghen|Uống rồi đó con|Ừa, mới uống hồi nãy|Có uống đàng hoàng nha con|Rồi con, uống hồi sớm|Dạ có uống rồi|Tui uống hết rồi đó|Ừ, có uống con|Uống rồi, con đừng lo|Rồi rồi con',
    not_done:
      'Tui chưa có uống|Hổng có uống bữa nay|Chưa, lát nữa tui uống|Chưa uống gì hết trơn|Từ sáng tới giờ chưa uống|Bác chưa uống nghen|Chưa con, bác mới dậy|Nãy giờ mắc công chuyện, chưa uống con',
    deny: 'Hổng còn nữa con|Bữa nay hổng có|Hết trơn rồi con|Hông thấy gì hết|Hổng bị gì đâu con|Đâu có sao đâu|Hổng có chóng mặt nữa|Hông, bữa nay khỏe|Hổng thấy nữa con|Có bị gì đâu',
    better:
      'Bữa nay đỡ nhiều rồi|Đỡ hơn bữa qua nhiều|Cũng khá khá rồi con|Thấy đỡ rồi đó|Bớt bớt rồi con ơi|Nay khỏe hơn rồi con|Đỡ được phần nào|Nhẹ bớt rồi nghen',
    same: 'Cũng y vậy đó con|Hổng thấy bớt|Vẫn vậy hoài hà|Cũng như bữa qua hà|Chưa thấy đỡ con ơi|Còn y chang à|Vẫn còn hoài con ơi|Hổng có đỡ miếng nào',
    unsure:
      'Hổng biết nữa con ơi|Tui quên mất rồi|Bác hổng nhớ nổi|Hổng chắc à nghen|Nhớ hổng ra con ơi|Tui đâu có rõ|Chắc uống rồi, mà hổng nhớ|Hổng nhớ uống chưa nữa',
    pause:
      'Khoan nói đã con|Đợi bác chút xíu nha|Từ từ để tui coi|Chờ bác ra ngoài cái đã|Khoan, để tui tắt tivi|Con chờ tui chút|Nói chậm thôi, chờ bác|Để tui uống miếng nước đã',
    repeat:
      'Con vừa nói gì đó|Tui nghe hổng ra|Nói lại bác nghe với con|Hả, gì con|Con hỏi cái gì|Nói chậm chậm lại con|Hỏi lại giùm tui|Cái gì vậy con',
    urgent:
      'Ngực tui đau dữ lắm con ơi|Tui thở hổng ra hơi|Tức ngực quá trời, đổ mồ hôi luôn|Bác đau ngực nãy giờ hổng hết|Tay bác tự nhiên hổng giơ lên được|Mặt tui bị méo một bên rồi|Ba tui xỉu rồi con ơi|Kêu cấp cứu lẹ lên con|Tui ho ra máu nè|Ngộp thở quá con ơi|Bác khó thở, nằm hổng được|Tui bị liệt một bên người rồi|Tui nói đớ, tay chân yếu xìu|Bác té rồi, ngồi dậy hổng nổi|Đầu tui nhức dữ dội, ói nữa|Bà nhà tui kêu hoài hổng tỉnh|Ngực bác nặng quá, thở hổng được|Khoan con ơi, tui khó thở|Trời ơi tui sắp xỉu|Tui bị đứt tay, máu chảy hoài hổng ngưng',
    other:
      'Bác đau lưng quá con|Tui bị nhức chân|Bác muốn hỏi kiêng món gì|Ngực hổng đau, ho chút thôi|Tui đo 128 trên 82 đó con|Bữa nay bác ăn hổng ngon|Tui muốn xin thêm thuốc|Chừng nào tui tái khám vậy con|Bác ngủ ngon, ăn được lắm|Mấy bữa nay khó ngủ quá|Bác hơi nhức đầu|Uống thuốc vô thấy xót ruột',
  },
}
export const buildVoiceTest = () => buildRows(SENTENCES, 'KT-')
if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  writeFileSync(
    new URL('./voice-test-300.json', import.meta.url),
    JSON.stringify(buildVoiceTest(), null, 2) + '\n',
  )

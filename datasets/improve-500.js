// Bộ cải thiện: câu được phép xem và dùng để sửa luật, huấn luyện bộ đoán ý. Không dùng để báo cáo
// độ chính xác. Tạo lại improve-500.json: node datasets/improve-500.js
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { FROM_FIELD, YES_NO } from './improve-yes-no.js'

const SENTENCES = {
  north: {
    confirm:
      'Uống rồi, từ lúc bảy giờ|Bác làm xong rồi|Ừ thì uống rồi mà|Có, bác nhớ uống|Rồi, con gái bác đưa thuốc cho uống rồi|Bác uống sau bữa sáng rồi|Ừ bác vẫn uống đều|Đã xong|Đúng là thế cháu ạ|Vừa uống lúc nãy|Bác uống thuốc đầy đủ|Uống rồi mà cháu cứ hỏi',
    not_done:
      'Bác còn chưa uống|Chưa, bác đang định uống|Bác quên chưa uống|Thôi chết, chưa uống|Chưa đo cháu ạ|Từ hôm qua đến giờ chưa uống|Bác không uống sáng nay|Chưa, thuốc còn nguyên|Bác mới ngủ dậy, chưa uống|Vẫn chưa kịp đo|Chưa kịp cháu ơi|Hôm nay bác chưa uống viên nào',
    deny: 'Không bị cháu ạ|Hết hẳn rồi|Bây giờ không còn|Không hề|Chẳng làm sao cả|Bác có thấy gì đâu|Không, không bị gì|Hôm nay không đau|Không còn thấy mệt nữa|Khỏi hẳn rồi cháu|Chẳng thấy chóng mặt nữa|Không, bác ổn',
    better:
      'Có đỡ hơn rồi|Hôm nay thấy nhẹ người|Đỡ hẳn cháu ạ|Cũng thấy khá lên|Giảm nhiều rồi|Trong người dễ chịu rồi|Nay bác thấy khỏe hơn|Đỡ mệt rồi cháu|Bác đỡ được khoảng một nửa|Uống thuốc vào thấy đỡ|Tốt hơn hôm qua|Dịu đi nhiều rồi',
    same: 'Vẫn cứ thế|Không khác gì hôm qua|Vẫn chưa khá hơn|Chẳng giảm chút nào|Cũng chưa đỡ mấy|Tình hình vẫn vậy|Nó vẫn như thế cháu ạ|Chưa thấy chuyển biến gì|Vẫn mệt như hôm qua|Vẫn còn đấy cháu|Chưa ăn thua gì|Y như hôm trước',
    unsure:
      'Bác không nhớ rõ lắm|Bác nhớ không ra|Chắc là có, bác không chắc|Già rồi hay quên lắm|Không nhớ uống hay chưa nữa|Để bác nhớ xem, chịu rồi|Bác cũng chẳng rõ|Cái đó bác không biết|Bác quên béng mất|Bác không để ý|Chẳng biết đã uống chưa|Lẫn hết cả rồi',
    pause:
      'Chờ bác lấy cái bút|Đợi bác một phút|Khoan hẵng|Cháu đợi máy nhé|Từ từ cháu ơi, bác ra mở cửa|Khoan đã, có người gọi|Dừng đã cháu|Thong thả đã|Bác đang dở tay, chờ tí|Nói từ từ thôi cháu|Khoan, nghe bác nói đã|Để bác vặn nhỏ đài đã',
    repeat:
      'Cháu nói gì bác không nghe thấy|Nói to hơn đi cháu|Hỏi lại bác câu vừa rồi|Bác chưa hiểu cháu nói gì|Gì hả cháu|Cái gì cơ|Nhắc lại câu hỏi xem|Nghe không ra cháu ơi|Cháu bảo sao|Nói lại một lần nữa nhé|Nhanh quá bác không kịp nghe|Cháu đọc lại cho bác nghe',
    worse:
      'Hôm nay nặng hơn|Càng ngày càng mệt|Đau hơn hôm qua|Thấy tệ hơn cháu ạ|Hình như nặng thêm|Mệt hơn trước nhiều',
    urgent:
      'Bác thấy đau thắt ngực|Ngực bác cứ nhói lên từng cơn|Tự nhiên thở không ra hơi|Bác thở hổn hển, tím cả môi|Bác hụt hơi, nằm không thở nổi|Miệng bác tự nhiên lệch hẳn|Bác nói líu cả lưỡi|Tay phải bác tê cứng không cử động được|Chân bác đột nhiên không đi được nữa|Nửa người bác tê dại|Mắt bác tối sầm rồi ngất|Mẹ tôi lịm đi rồi|Ông ấy nằm im không phản ứng|Bác ngã cầu thang, đầu chảy máu|Bác ngã không gượng dậy được|Bác nôn ra toàn máu đen|Bác ho khạc ra máu tươi|Đầu đau khủng khiếp chưa từng thấy|Đau đầu, nôn vọt, cứng gáy|Tim bác đập loạn lên, sắp ngất|Gọi xe cấp cứu đi cháu|Cháu gọi 115 ngay cho bác|Cứu, bác không thở được|Bác lên cơn co giật|Bác thấy tức nghẹn ở ngực|Cứ như có ai đè lên ngực bác|Bác đau từ ngực lan ra cánh tay|Bác khó thở, phải ngồi dậy mới thở được|Bác vã mồ hôi, tức ngực|Bác uống nhầm cả vỉ thuốc rồi|Bác bị hóc, không thở được|Môi bác sưng vù, khó thở|Máu mũi chảy mãi không cầm|Bố tôi gọi mãi không thưa|Bác thấy choáng, sắp ngã ngất|Lồng ngực bác nặng như đá đè',
    other:
      'Bác bị ho mấy hôm nay|Bác đau khớp gối|Bác thấy hơi sốt|Ngực bác không sao, chỉ ho khan|Hôm qua bác đau ngực nhưng nay hết rồi|Huyết áp sáng nay 128 trên 76|Bác muốn hỏi uống thuốc lúc nào|Bác ăn uống bình thường|Bác muốn đổi giờ gọi|Chân bác hơi tê|Bác đang đi chợ|Bác ngủ không sâu giấc|Bác không khó thở gì cả|Bác bị đau răng|Thuốc này có uống lúc đói được không|Bác sợ bị tai biến|Bác hay quên uống thuốc buổi tối|Cháu cho bác gặp bác sĩ Hùng|Bác muốn tái khám sớm|Con bác hôm nay về chơi|Bác thấy đầy bụng|Bác hơi mệt thôi, không sao|Bác đo huyết áp rồi, 135 trên 85|Trời lạnh nên bác ít ra ngoài|Bác đau bụng từ tối qua|Bác thấy tim bình thường|Mũi bác hơi ngạt|Bác tập thở mỗi sáng|Chân tay bác vẫn cử động tốt|Bác đi khám ngực hôm thứ hai rồi',
  },
  central: {
    confirm:
      'Tui uống rồi nờ|Uống rồi mà con|Ừ tui có uống|Mệ uống hồi sớm mơi rồi|Rồi, uống với nước ấm rồi|Uống xong từ lâu rồi con|Dạ rồi con ơi|Đúng rứa con|Phải rồi con nờ|Ừ rồi đó con|Uống đều mà con|Tui đo rồi con ơi|Chừ mới uống xong|Có, mệ nhớ uống|Có chớ răng không',
    not_done:
      'Tui chưa uống mô|Chưa uống mô con ơi|Chừ chưa uống|Tui quên chưa uống|Nỏ uống mô|Chưa, để lát đã con|Bữa ni chưa uống viên mô|Sáng chừ chưa uống chi|Mệ chưa đo mô|Chưa đo được con ơi|Tui chưa kịp mô|Chưa có uống con nờ|Hôm ni tui nỏ uống|Chưa mô, mới dậy',
    deny: 'Không răng hết|Không có răng mô|Nỏ răng mô con|Hết đau rồi con|Nỏ còn chi nữa|Bữa ni hết rồi|Có chi mô con|Không có chi mô con nờ|Không bị mô|Chừ không đau nữa|Tui nỏ bị chi|Không còn chóng mặt mô|Không thấy chi nữa mô|Khỏi hẳn rồi con nờ',
    better:
      'Bữa ni đỡ rồi|Chừ thấy đỡ hơn|Có đỡ đỡ con nờ|Đỡ hơn hồi hôm|Bớt nhiều rồi đó con|Bữa ni khỏe hơn|Chừ dễ chịu rồi con|Tui thấy bớt rồi|Đỡ mệt rồi con nờ|Cũng khá hơn bữa tê|Uống thuốc vô thấy đỡ|Nhẹ bớt rồi con ơi',
    same: 'Vẫn rứa à|Vẫn cứ rứa|Rứa rứa thôi con|Chừ cũng rứa|Hắn vẫn rứa|Y như hôm qua rứa|Chưa bớt mô con|Nỏ thấy đỡ chi|Chưa ăn thua chi|Vẫn mệt như bữa qua|Không khác chi hết|Cũng chưa đỡ mô con nờ|Còn y rứa đó|Vẫn như cũ con nờ',
    unsure:
      'Tui không nhớ mô|Mệ nỏ nhớ|Nhớ không ra mô con|Quên mất rồi con nờ|Không biết uống chưa nữa|Tui già rồi, hay quên lắm|Chịu thôi con, không nhớ|Tui không rõ mô|Nỏ biết mô con|Chắc rồi, mà tui không nhớ|Tui lộn lung tung rồi|Ai mà nhớ con',
    pause:
      'Chờ mệ xíu con|Khoan con nờ|Đợi tui ra mở cửa cái|Để tui vặn nhỏ tivi đã|Từ từ hí|Khoan đã, có người kêu|Chờ tui đi lấy kính|Đợi xíu con|Chậm chậm con ơi|Để mệ nghỉ chút đã|Con đợi máy chút hí|Khoan, để tui nói đã',
    repeat:
      'Chi rứa|Con nói chi tui không nghe|Nói lớn lên coi|Hỏi lại tui nghe với|Răng con|Con hỏi cái chi rứa|Nghe không ra con ơi|Mệ chưa nghe rõ|Nói lại lần nữa con|Nhắc lại câu nớ coi|Con nói mau quá tui nghe không kịp|Hả, nói chi',
    worse:
      'Bữa ni nặng hơn|Mệt hơn bữa qua|Đau thêm con ơi|Chừ thấy tệ hơn|Càng ngày càng mệt con nờ|Nặng thêm rồi con',
    urgent:
      'Tự nhiên thở không ra hơi|Tui mệt muốn xỉu|Ngực tui đau thắt lại con ơi|Đau nhói trong ngực nì|Tức ngực không chịu nổi|Ngực tui như bị đè rứa|Tui thở không được nữa con|Ngộp quá con ơi, không thở được|Tui hụt hơi, nằm không được|Miệng mệ méo rồi con nờ|Tui nói đớ lưỡi rồi|Tay chân tui cứng đơ, không cử động được|Nửa người tui tê liệt rồi|Chân tui nhấc không nổi nữa|Ôn nằm im, kêu không dậy|Mạ tui bất tỉnh rồi con ơi|Tui vừa xỉu một cái|Mệ té đập đầu chảy máu|Tui té, đứng dậy không được|Tui mửa ra máu|Ho ra máu rồi con ơi|Máu chảy hoài không ngừng|Đau đầu như búa bổ con ơi|Đầu đau dữ dội, mắt nhìn không thấy|Gọi cấp cứu mau con ơi|Kêu xe cấp cứu cho tui|Con gọi 115 giùm mệ|Cứu mệ với|Cứu tui con ơi|Ba tui lên cơn co giật|Tim tui đập loạn, muốn xỉu|Tui uống lộn cả nắm thuốc rồi|Tui mắc nghẹn, thở không được|Chừ ngực tui nặng lắm|Tui đau ngực lan qua tay trái|Tui choáng, tối mắt, sắp té',
    other:
      'Tui bị ho mấy bữa ni|Tui đau khớp con ơi|Tui hơi sốt|Ngực tui không răng, chỉ ho khan|Hôm qua tui đau ngực, bữa ni hết rồi|Huyết áp sáng ni 128 trên 76|Tui muốn hỏi uống thuốc khi mô|Tui ăn uống bình thường|Con đổi giờ gọi giùm tui|Chân tui hơi tê|Tui đang đi chợ|Mệ ngủ không sâu|Tui không khó thở mô|Tui đau răng|Thuốc ni uống lúc đói được không|Tui sợ bị tai biến|Tui hay quên thuốc buổi tối|Cho mệ gặp bác sĩ|Tui muốn tái khám sớm|Con tui bữa ni về chơi|Tui thấy đầy bụng|Tui mệt chút thôi, không răng mô|Tui đo rồi, 135 trên 85|Trời lạnh nên tui ở trong nhà|Tui đau bụng từ hồi hôm|Tui nghe tim bình thường|Mũi tui hơi nghẹt|Tui nhức tay khi trời trở gió|Chân tay tui cử động được hết|Tui đi chụp phim phổi rồi',
  },
  south: {
    confirm:
      'Uống rồi nè con|Tui uống hồi sớm mơi rồi|Ừa rồi nghen|Uống hết trơn rồi con|Rồi, nhỏ con tui nhắc uống rồi|Có, uống đủ hết á|Dạ uống rồi đó con|Đo rồi con ơi|Ừa đúng rồi đó|Bác uống đều lắm con|Mới uống xong nè|Uống lâu rồi con',
    not_done:
      'Tui hổng có uống|Chưa uống miếng nào|Bác quên uống rồi, chưa uống|Chưa có đo nữa con|Chưa, tui mới ngủ dậy|Sáng nay hổng uống|Chưa uống nghen con|Bữa nay chưa uống viên nào|Hông uống con ơi|Tui chưa kịp uống nữa|Chưa luôn con|Chưa, đợi ăn cơm xong mới uống',
    deny: 'Hổng có đau nữa|Hổng có sao hết|Hết rồi nghen con|Hổng bị nữa|Khỏe rồi, hổng có gì|Đâu có gì đâu con|Hông còn nữa|Hết đau rồi con|Hổng thấy mệt nữa|Khỏi rồi con ơi|Có sao đâu con|Hông có bị chóng mặt',
    better:
      'Bữa nay bớt rồi|Đỡ nhiều lắm rồi con|Thấy khỏe khỏe rồi|Đỡ mệt rồi nghen|Cũng thấy khá hơn|Bớt được chút đỉnh|Nay dễ chịu rồi con|Uống thuốc vô là đỡ liền|Giảm nhiều rồi con|Êm rồi con ơi|Tốt hơn bữa trước|Đỡ được nửa rồi',
    same: 'Cũng vậy à|Vẫn y vậy|Hổng khác gì hết|Nó cũng vậy hoài|Chưa ăn thua gì con|Vẫn mệt y như hôm qua|Còn hoài con ơi|Hổng bớt miếng nào|Cũng chưa đỡ nữa|Hổng thay đổi gì|Thì cũng như cũ|Còn y như bữa trước',
    unsure:
      'Hổng nhớ luôn con|Bác quên tuốt rồi|Nhớ hổng nổi|Già rồi hổng nhớ gì hết|Chịu thua con ơi|Hổng rõ nghen con|Chắc có, tui hổng chắc|Ai mà nhớ con ơi|Hổng biết uống chưa nữa|Tui lộn xộn hết rồi|Hổng để ý nữa|Quên trớt quớt rồi con',
    pause:
      'Khoan đã nghen|Đợi tui lấy cái kiếng|Chờ xíu đi con|Từ từ nói con|Khoan, có ai kêu cửa|Để tui vặn nhỏ tivi cái|Đợi chút, tui đang dở tay|Khoan khoan, nghe tui nói nè|Con giữ máy chút nghen|Ngừng chút con|Để bác ngồi xuống cái đã|Chờ bác xíu xiu',
    repeat:
      'Con nói gì bác hổng nghe|Nói lớn lên chút đi con|Hỏi lại coi|Gì con|Sao con|Hổng nghe kịp con ơi|Con nói lại dùm|Nói lẹ quá nghe hổng kịp|Nhắc lại câu hồi nãy đi|Con hỏi sao|Nói lại lần nữa đi con|Hả, nói gì đó',
    worse:
      'Bữa nay nặng hơn|Mệt hơn hôm qua nữa|Đau dữ hơn rồi con|Càng ngày càng mệt con ơi|Thấy tệ hơn đó con|Nặng thêm con ơi',
    urgent:
      'Mệt quá, tui muốn xỉu|Tự nhiên thở hổng ra hơi|Ngực tui đau thắt con ơi|Đau nhói ngay ngực nè|Tức ngực dữ lắm|Ngực như bị ai đè|Thở hết nổi rồi con|Ngộp quá, thở hổng được|Hụt hơi quá con ơi|Miệng tui lệch qua một bên rồi|Nói chuyện tự nhiên bị ngọng|Tay chân hổng nhúc nhích được|Nửa người bên trái tê rần, hổng cử động được|Chân tui nhấc hổng lên|Ông nhà tui nằm im ru, kêu hổng trả lời|Má tui xỉu rồi|Tui mới ngất một cái|Tui té bể đầu, chảy máu quá trời|Té nằm đây, đứng dậy hổng được|Ói ra máu rồi con|Ho toàn máu không à|Máu ra hoài hổng cầm được|Nhức đầu như búa bổ luôn|Đầu đau dữ dội, mắt mờ hết trơn|Gọi cấp cứu giùm tui lẹ lên|Kêu xe cứu thương đi con|Gọi 115 lẹ con ơi|Cứu bác với con|Cứu, tui thở hổng nổi|Ba tui đang co giật|Tim đập loạn xạ, sắp xỉu|Tui uống lộn nguyên vỉ thuốc rồi|Mắc nghẹn rồi, hổng thở được|Nặng ngực quá con ơi|Đau ngực lan lên cổ|Tui choáng quá, sắp té xỉu',
    other:
      'Bác bị ho mấy bữa nay|Tui nhức khớp con ơi|Bác hơi sốt|Ngực hổng sao, ho khan thôi|Hôm qua đau ngực mà nay hết rồi|Huyết áp sáng nay 128 trên 76 nghen|Bác hỏi uống thuốc giờ nào|Tui ăn uống bình thường|Đổi giờ gọi giùm bác|Chân bác hơi tê|Tui đang đi chợ|Bác ngủ chập chờn|Tui hổng khó thở đâu|Bác đau răng quá|Thuốc này uống lúc đói được hông con|Tui sợ bị tai biến quá|Tui hay quên thuốc buổi tối|Cho tui gặp bác sĩ|Tui muốn tái khám sớm|Con tui bữa nay về chơi|Bác thấy đầy bụng|Mệt chút xíu thôi, hổng sao|Đo rồi, 135 trên 85 nghen con|Trời mưa nên tui ở nhà|Tui đau bụng từ hôm qua|Tim bác bình thường|Mũi tui hơi nghẹt|Tui mỏi tay quá|Tay chân bác cử động được hết|Bác đi chụp phổi rồi',
  },
}
// Câu “có”, “không” viết thêm đứng sau, để mã CT- của các câu cũ không đổi.
export const buildImprove = () =>
  [...Object.entries(SENTENCES), ...Object.entries(YES_NO), ...Object.entries(FROM_FIELD)].flatMap(
    ([region, groups]) =>
      Object.entries(groups).flatMap(([expect, text]) =>
        text.split('|').map((t) => ({ region, expect, text: t.trim() })),
      ),
  )
if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  writeFileSync(
    new URL('./improve-500.json', import.meta.url),
    JSON.stringify(
      buildImprove().map((r, i) => ({ id: 'CT-' + String(i + 1).padStart(3, '0'), ...r })),
      null,
      2,
    ) + '\n',
  )

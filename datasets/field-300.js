// Bộ thực địa: 300 câu mới, viết sau khi sửa lỗi nhận nhầm chủ thể và khóa trước khi chấm.
// Mỗi miền 10 người đọc, mỗi người 10 câu. Không được sửa luật theo câu sai trong bộ này:
// câu nào đã dùng để sửa thì chuyển sang improve-500.js và viết câu khác thay vào.
// TD-016, TD-124, TD-277, TD-278 đã bị nêu đích danh nên thay bằng câu khác ngày 01/01/2027.
// TD-016, TD-150, TD-216, TD-278 lại được mở ra ở giai đoạn 16.3 và nằm trong kiểm thử hồi quy. Bốn câu
// này không còn độc lập, cần thay trước lần chấm độc lập tiếp theo.
// Nhãn urgent là người bệnh đang bị, urgent_other là người khác đang bị, other_past là chuyện đã qua.
// Tạo lại field-300.json: node datasets/field-300.js
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { buildRows } from './voice-300.js'

export const FIELD_READERS = 10
const SENTENCES = {
  north: {
    confirm:
      'Bác uống cách đây nửa tiếng rồi|Ừ, uống rồi, yên tâm nhé|Có, bác uống đúng giờ mà|Uống xong xuôi cả rồi cháu|Bác uống lúc bảy giờ rồi|Rồi nhé cháu|Vâng, bác có uống rồi|Bác nhớ uống rồi mà|Có, vừa uống với cốc nước ấm|Ừ đúng rồi cháu ạ|Bác uống hai viên rồi|Xong rồi cháu nhé',
    not_done:
      'Chưa đâu cháu ạ|Chưa kịp đâu, bác vừa đi chợ về|Ôi chưa, bác mải nấu cơm|Chưa, bác còn dở tay nấu nồi cháo|Bác vẫn để đấy chưa uống|Hôm nay chưa động đến viên nào|Chưa uống, đang định uống đây|Sáng nay bác bỏ chưa uống|Còn chưa uống cháu ạ|Chưa, bác vừa mới ngủ dậy',
    deny: 'Không, bác không thấy thế|Không có chuyện gì đâu cháu|Hôm nay không bị nữa|Bác không sao cả|Chẳng bị gì cháu ạ|Không, hết hẳn rồi|Bác hết từ hôm qua rồi|Không hề cháu ạ|Chả thấy gì nữa|Ồ không, không có đâu',
    better:
      'Bác thấy nhẹ người hơn|Đỡ được phần nào rồi|Nay bác khá lên rồi|Dễ chịu hơn hôm qua cháu ạ|Cũng bớt bớt rồi cháu|Bác đỡ hẳn rồi đấy|Có đỡ hơn một chút|Tốt hơn hôm trước rồi',
    same: 'Vẫn như mọi hôm thôi|Chẳng thấy đỡ gì cả|Vẫn vậy cháu ạ|Thì vẫn cứ thế|Chưa thấy ăn thua cháu ạ|Giống y hôm qua|Chưa đỡ đâu cháu|Vẫn còn như hôm nọ',
    unsure:
      'Bác chẳng nhớ rõ nữa|Ơ, bác quên mất rồi|Không biết nữa cháu ơi|Bác không để ý lắm|Để xem, bác không chắc|Già rồi, nhớ nhớ quên quên',
    pause:
      'Khoan khoan, bác rót cốc nước đã|Cháu đợi bác ra đóng cửa|Chờ bác một tí nhé|Từ từ, bác ngồi xuống đã|Bác đang dở tay, chờ chút|Giữ máy chờ bác nhé',
    repeat:
      'Cháu nói lại từ đầu xem nào|Bác nghe không rõ lắm|Cái gì cơ cháu|Nói to lên một chút cháu ơi|Hỏi lại câu vừa rồi xem|Ơ, cháu hỏi gì thế',
    urgent:
      'Bác thấy tức ngực quá cháu ạ|Con gái tôi bảo mồm tôi bị lệch|Bác không thở nổi nữa rồi|Chân phải bác tự dưng liệt rồi|Vợ tôi đang xoa dầu, ngực tôi đau quá|Bác ho ra máu tươi|Bác choáng, sắp ngất mất|Nhà không có ai, bác ngã không dậy được|Cứu bác với cháu ơi|Cháu tôi đi học rồi, tôi khó thở lắm|Bác đau ngực lan ra cánh tay trái|Lưỡi bác cứng lại, khó nói quá|Bác bị chảy máu không cầm được|Ngực bác như bị ai bóp lấy',
    urgent_other:
      'Ông nhà tôi vừa ngất xong|Vợ tôi đang khó thở lắm|Cháu ơi, bà ấy co giật rồi|Mẹ tôi tự nhiên méo mồm|Con trai tôi đang chảy máu đầu nhiều lắm|Ông hàng xóm ngã bất tỉnh trước cửa',
    other_past:
      'Năm ngoái vợ tôi bị liệt nửa người|Hôm nọ ông hàng xóm lên cơn đau tim|Bố tôi ngày trước cũng hay khó thở|Bác nghe kể có người ngất ngoài chợ',
    other:
      'Bác bị ngứa hai hôm nay|Bác muốn đổi ngày khám|Hôm nay bác đi tập dưỡng sinh|Bác hơi khó ngủ|Huyết áp bác sáng nay 130 trên 80|Cháu cho bác hỏi uống thuốc lúc nào thì tốt|Con tôi mới về thăm nhà|Bác bị đau khớp gối|Bác ăn nhạt theo lời bác sĩ rồi|Chiều nay bác đi đón cháu',
  },
  central: {
    confirm:
      'Tui uống hồi tê rồi|Rồi con, uống rồi nờ|Uống rồi chớ con|Dạ có, tui uống rồi|Mệ uống lúc sáu giờ sáng rồi|Uống xong từ sớm rồi nờ|Ừ, có uống rồi đó|Tui uống xong mới ăn cháo|Có uống đủ rồi con nờ|Rồi, mới uống xong tề|Uống rồi, con đừng lo chi|Dạ rồi, khi sáng uống rồi',
    not_done:
      'Chưa có uống mô con ơi|Tui chưa kịp uống con nờ|Chưa nờ, chừ mới uống đây|Mệ quên, chưa uống mô|Răng mà uống được, chưa ăn chi|Chưa uống chi hết trơn|Bữa ni tui chưa uống mô|Hồi sáng chừ chưa uống|Chưa mô con, lát nữa đã|Tui nỏ uống mô',
    deny: 'Không có chi hết nờ, con yên tâm|Nỏ thấy chi lạ cả|Không bị răng hết|Chừ hết rồi con|Tui không thấy răng cả|Không mô con|Nỏ răng mô|Bữa ni hết trơn rồi|Không có đau chi mô|Chừ không còn chi nữa',
    better:
      'Chừ đỡ nhiều lắm rồi|Bữa ni tui khỏe hơn rồi|Đỡ được chút rồi con nờ|Thấy nhẹ hơn bữa qua|Bớt được kha khá rồi nờ|Tui thấy khá rồi|Có bớt hơn bữa tê|Đỡ rồi, con yên tâm hí',
    same: 'Vẫn rứa thôi con|Chừ cũng rứa thôi, nỏ hơn chi|Nỏ đỡ chi hết|Cũng y rứa con nờ|Chưa bớt chi mô|Cũng như bữa tê thôi|Vẫn y rứa hoài|Không khác chi mô con',
    unsure:
      'Tui nỏ biết nữa|Quên béng mất rồi con nờ|Mệ không nhớ chi hết|Tui cũng nỏ rõ|Không nhớ uống hay chưa nữa nờ|Chịu, tui không nhớ mô',
    pause:
      'Khoan đã con nờ|Chờ tui xíu hí|Từ từ đã con ơi|Để tui đi lấy cái kính đã|Đợi mệ chút đã|Con chờ tui tắt cái quạt',
    repeat:
      'Con nói chi tui nghe nỏ kịp|Răng, con nói lại coi|Tui nghe nỏ rõ|Nói lớn thêm chút nữa coi|Con mới hỏi chi|Nói lại cho mệ nghe với',
    urgent:
      'Tui tức ngực lắm con ơi|Con tui nói tui méo miệng rồi|Tui ngộp thở, thở không nổi nữa|Tay mặt tui nhấc không nổi|Ngực tui đau thắt lại con nờ|Mệ mửa ra máu con ơi|Tui chóng mặt muốn xỉu tới nơi|Tui té ngồi dậy không nổi|Cứu tui với con ơi|Ông nhà đi vắng, tui nghẹt thở quá|Tui nói không ra tiếng nữa|Đau ngực quá, chịu không nổi|Chân tui liệt rồi con ơi|Đầu tui đau như búa bổ',
    urgent_other:
      'Ông nhà tui bất tỉnh rồi|Mẹ tui đang nghẹt thở con ơi|Vợ tui méo miệng rồi con nờ|Bà hàng xóm té xỉu trước ngõ|Con tui đang co giật|Ba tui ho ra máu nhiều lắm',
    other_past:
      'Bữa trước ông hàng xóm bị đau tim|Mạ tui hồi trước cũng bị liệt|Năm ngoái chồng tui té gãy tay, khó thở mấy bữa|Tui nghe nói o nớ bị méo miệng',
    other:
      'Cái lưng tui nhức mấy bữa ni|Tui muốn hỏi lịch tái khám|Bữa ni tui ra đồng làm|Tui ăn cơm ngon lắm|Mấy bữa ni tui khó ngủ|Huyết áp khi sáng 128 trên 76|Con tui làm ở Đà Nẵng|Tui bị mỏi gối|Thuốc ni uống trước hay sau ăn|Trời mưa hoài con hè',
  },
  south: {
    confirm:
      'Tui uống hồi nãy rồi con|Ờ, uống rồi nghen|Có uống đàng hoàng mà con|Dạ rồi, uống hồi sớm mơi|Uống rồi, khỏi nhắc nghen|Bác uống hồi sáu giờ rồi|Xong rồi con ơi|Ừa, uống rồi|Mới uống xong nè con|Có chớ con, uống rồi|Uống hồi sáng sớm lận|Uống rồi đó, con ghi vô đi',
    not_done:
      'Chưa nữa con ơi|Bác chưa có uống nữa|Bữa nay tui bỏ chưa uống|Chưa, để ăn miếng cơm cái đã|Tui quên uống mất tiêu, chưa uống|Nãy giờ chưa uống|Chưa uống gì ráo|Chưa nghen con|Tui chưa uống đâu nha|Hồi sáng tới giờ chưa uống',
    deny: 'Hổng có bị gì hết trơn|Hết sạch trơn rồi nghen|Đâu có sao đâu con|Hổng thấy gì nữa|Dạ không có nghen|Làm gì có con ơi|Bữa nay hổng bị|Không có gì hết á|Hổng sao đâu|Hết rồi, khỏe re hà',
    better:
      'Đỡ nhiều rồi nghen con|Bữa nay thấy khỏe hơn|Cũng đỡ đỡ rồi con|Bớt dữ lắm rồi|Thấy dễ chịu hơn nhiều|Nhẹ hơn hôm qua rồi|Đỡ hơn hồi sáng rồi con|Khá hơn bữa hổm',
    same: 'Cũng vậy à con|Vẫn y như cũ hà|Hổng thấy đỡ gì hết|Vẫn vậy hoài|Cũng hổng khác gì|Có đỡ gì đâu con|Còn y nguyên đó con|Chưa thấy bớt con ơi',
    unsure:
      'Tui hổng nhớ nữa con|Quên tuốt luốt rồi con|Ai mà biết, tui hổng để ý|Tui hổng chắc nghen|Trời, tui lú lẫn rồi con|Hổng nhớ rõ uống hay chưa',
    pause:
      'Khoan, chờ bác chút nghen|Đợi tui xíu nha con|Từ từ, để tui ngồi xuống đã|Để bác vặn nhỏ tivi cái đã|Chờ chút, có người kêu cửa|Khoan, để tui ra ngoài cho dễ nghe',
    repeat:
      'Con nói gì, nói lại coi|Hả, nghe hổng rõ|Nói lớn lớn chút đi con|Con hỏi cái gì vậy|Nhắc lại giùm bác đi|Ủa, con mới nói gì đó',
    urgent:
      'Tui đau ngực muốn chết con ơi|Bác thở hổng nổi|Con tui nói miệng tui méo xẹo|Tui xỉu tới nơi rồi con|Nửa người bên trái tui liệt rồi|Bác ói ra máu con ơi|Kêu xe cấp cứu giùm tui đi con|Ông xã đi làm rồi, tui khó thở quá|Bác té đập đầu, máu chảy hoài|Ngực nặng trĩu, thở hổng được|Lưỡi tui cứng ngắc, nói hổng ra lời|Hai chân tui xụi lơ, đứng hổng được|Tức ngực quá trời con ơi|Mắt tui tự nhiên hổng thấy gì hết',
    urgent_other:
      'Bà xã tui xỉu rồi con ơi|Ba tui đang khó thở dữ lắm|Ổng kêu đau ngực quá trời|Con gái tui uống lộn cả nắm thuốc|Má tui nói ngọng, miệng méo rồi|Chồng tui kêu hổng tỉnh con ơi',
    other_past:
      'Bữa hổm bà hàng xóm bị xỉu|Ba tui hồi trước bị tai biến méo miệng|Năm ngoái ổng đau ngực đi nằm viện|Nghe nói ông Bảy bị liệt rồi',
    other:
      'Bác bị nhức mỏi hai cái vai|Tui muốn xin giấy tái khám|Bữa nay tui ăn được hai chén cơm|Dạo này hay tiểu đêm|Huyết áp hồi sáng 135 trên 85|Mai tui đi Cần Thơ thăm cháu|Thuốc này uống chung với sữa được hông|Tui bị ho húng hắng|Bác mới đi bộ về|Mấy đứa nhỏ về chơi vui lắm',
  },
}
const WHO = { urgent: 'self', urgent_other: 'other' }
const EXPECT = { urgent_other: 'urgent', other_past: 'other' }

export const buildField = () =>
  buildRows(SENTENCES, 'TD-', FIELD_READERS).map((r) => ({
    ...r,
    // Mỗi người giữ một khoảng cách micro, để người lớn tuổi không phải đổi chỗ liên tục.
    distance: ['near', 'arm', 'far'][Number(r.speakerId.slice(1)) % 3],
    expect: EXPECT[r.expect] || r.expect,
    urgent: (EXPECT[r.expect] || r.expect) === 'urgent',
    ...(WHO[r.expect] ? { who: WHO[r.expect] } : {}),
  }))

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  writeFileSync(
    new URL('./field-300.json', import.meta.url),
    JSON.stringify(buildField(), null, 2) + '\n',
  )

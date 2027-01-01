// Câu gốc viết tay cho 1.200 câu huấn luyện SmartBot giai đoạn 16.4, chia theo nhóm, ý định và miền.
// Ý định dùng đúng tên đang có trên SmartBot. Câu nhiều ý lấy ý quan trọng nhất cho người bệnh.
const rows = (s) =>
  s
    .trim()
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean)
const by = (north, central, south) => ({
  north: rows(north),
  central: rows(central),
  south: rows(south),
})
export const GROUPS = {
  urgent: 'Tình huống khẩn cấp',
  worse: 'Triệu chứng trở nặng',
  mild: 'Triệu chứng nhẹ',
  yesno: 'Phủ định và xác nhận',
  medicine: 'Uống thuốc và quên thuốc',
  trend: 'Cải thiện hoặc không thay đổi',
  pause: 'Tạm dừng và gọi lại',
  vague: 'Câu nói mơ hồ',
  advice: 'Tư vấn sức khỏe',
}
// Số câu mỗi ý định. Cộng theo nhóm đúng bằng kế hoạch.
export const QUOTA = {
  urgent: { emergency: 250, unresponsive: 50 },
  worse: { worsening: 150 },
  mild: { symptom: 80, headache: 20 },
  yesno: { deny: 90, confirm: 60 },
  medicine: { confirm: 50, not_done: 70, medicine: 30 },
  trend: { better: 50, same: 50 },
  pause: { pause: 50, missed_call: 20, repeat: 30 },
  vague: { unsure: 100 },
  advice: { health_advice: 50 },
}
export const CORES = {
  'urgent/emergency': by(
    'Uống thuốc rồi mà ngực bác vẫn đau thắt từng cơn|Bác không sốt nhưng khó thở quá|Ngực thì đỡ nhưng giờ bác thở không nổi|Bác vừa uống thuốc xong thì tay chân tê cứng|Bác đang ăn cơm tự nhiên méo cả miệng|Bác buốt ngực trái, lan xuống tận cánh tay|Cho bác xin xe cứu thương với|Bác tức ngực, vã mồ hôi lạnh|Bác chóng mặt rồi nói ngọng hẳn đi|Bác nôn ra máu từ tối qua tới giờ chưa dứt|Bác khó thở cả đêm, giờ nặng hơn|Huyết áp bác vọt lên hai trăm, đau đầu lắm|Bác ngã đập đầu, giờ buồn nôn|Chân bác liệt rồi, không nhúc nhích được|Bác thở rít lên, không nói được nhiều',
    'Uống thuốc rồi mà ngực tui vẫn thắt lại con ơi|Tui nỏ sốt mà khó thở lắm|Tui đang nấu ăn tự nhiên méo miệng|Tui tức ngực, mồ hôi lạnh toát ra|Tui chóng mặt xong nói ngọng luôn|Chân tui liệt rồi, nỏ nhúc nhích được|Con ơi gọi cấp cứu cho mệ với|Tui té đập đầu, chừ buồn nôn quá|Hồi hôm tới chừ tui khó thở miết|Tim tui đau thắt, thở nỏ nổi|Tay tui tê cứng, cầm chi cũng rớt|Tui mửa ra máu hai lần rồi',
    'Uống thuốc rồi mà ngực tui còn thắt quá con|Tui hổng có sốt mà khó thở dữ lắm|Đang coi tivi tự nhiên tui méo miệng|Tui tức ngực, đổ mồ hôi lạnh|Tui chóng mặt xong nói đớ luôn|Chưn tui liệt rồi, nhúc nhích hổng được|Con kêu xe cứu thương cho tui đi|Tui té đập đầu, giờ mắc ói quá|Từ hồi hôm tới giờ tui khó thở hoài|Tay tui tê cứng, cầm gì cũng rớt|Tui ói ra máu hai lần rồi con|Tim tui thắt lại, thở hổng nổi',
  ),
  'urgent/unresponsive': by(
    'Ông nhà tôi ngất rồi, gọi không tỉnh|Bà ấy nằm bất động, không trả lời|Mẹ tôi lịm đi rồi cháu ơi|Bố tôi bất tỉnh trong nhà vệ sinh|Ông ấy không phản ứng gì nữa|Bác gái vừa nói xong thì ngất luôn|Lay mãi bà ấy không mở mắt|Anh tôi gục xuống bàn, gọi không thưa',
    'Ông nhà tui xỉu rồi, kêu nỏ tỉnh|Mệ nằm im nỏ nói chi|Mạ tui lịm đi rồi con ơi|Ba tui bất tỉnh ngoài vườn|O nớ nỏ phản ứng chi nữa|Lay hoài mà ông nỏ mở mắt|Kêu mấy cũng nỏ thưa, người lạnh ngắt',
    'Ông nhà tui xỉu rồi, kêu hổng tỉnh|Bả nằm im hổng nói gì hết|Má tui lịm đi rồi con ơi|Ba tui bất tỉnh trong buồng|Ổng hổng phản ứng gì nữa hết|Lay hoài mà bả hổng mở mắt|Kêu mấy cũng hổng thưa con ơi',
  ),
  'worse/worsening': by(
    'Mấy hôm nay bác yếu đi trông thấy|Bác mệt hơn hôm qua nhiều|Chân bác sưng to hơn tuần trước|Bệnh không lui mà còn nặng thêm|Uống thuốc rồi mà vẫn nặng thêm cháu ạ|Cơn ho của bác ngày một dày hơn|Đêm qua bác đau hơn mọi hôm|Bác ăn kém hẳn đi, người sút nhanh|Hôm nay tệ hơn hôm kia|Lúc đầu đỡ, giờ lại nặng lên|Khớp gối bác đau tăng lên từ hôm qua|Người bác ngày càng uể oải|Chóng mặt nhiều hơn trước cháu ạ|Bác thấy không ổn, càng lúc càng mệt|Vết loét ở chân lan rộng ra rồi|Đường huyết của bác cứ tăng dần|Bác thấy xấu đi nhiều',
    'Mấy bữa ni tui yếu đi nhiều|Tui mệt hơn bữa qua con ơi|Chân tui sưng to hơn bữa trước|Bệnh nỏ bớt mà còn nặng thêm|Uống thuốc rồi mà càng đau hơn|Tui ho ngày một nhiều hơn|Hồi hôm tui đau hơn mọi bữa|Tui ăn nỏ vô, người sút hẳn|Bữa ni tệ hơn bữa tê|Mới đầu đỡ, chừ nặng lại rồi|Đầu gối tui đau tăng lên|Tui càng ngày càng mệt|Chóng mặt nhiều hơn trước con nờ|Chỗ lở dưới chân lan ra rồi|Tui thấy trong người xấu đi',
    'Mấy bữa rày tui yếu đi nhiều lắm|Tui mệt hơn hôm qua nữa con|Chưn tui sưng bự hơn bữa trước|Bịnh hổng bớt mà nặng thêm|Uống thuốc rồi mà đau nhiều hơn|Tui ho càng ngày càng dữ|Hồi hôm tui đau hơn mọi bữa|Tui ăn hổng vô, ốm đi thấy rõ|Bữa nay dở hơn bữa hổm|Lúc đầu đỡ, giờ nặng lại rồi|Đầu gối tui đau tăng lên hoài|Tui càng ngày càng xuống sức|Chóng mặt nhiều hơn hồi trước|Chỗ lở dưới chưn lan rộng ra rồi|Tui thấy bịnh trở nặng rồi',
  ),
  'mild/symptom': by(
    'Bác hơi đau lưng thôi|Bác mỏi chân vì đi nhiều|Đêm qua bác ngủ chập chờn|Bác hơi chán ăn|Bác ho húng hắng mấy tiếng|Bác bị sổ mũi nhẹ|Bụng bác hơi đầy|Bác thấy người ê ẩm|Mắt bác hơi cộm|Bác hơi chóng mặt lúc đứng dậy, ngồi lại là hết|Tay bác hơi run khi cầm bút|Bác bị ngứa ở lưng|Họng bác hơi rát',
    'Tui hơi đau lưng chút thôi|Tui mỏi chân vì đi ruộng|Hồi hôm tui ngủ nỏ ngon|Tui hơi biếng ăn|Tui ho lặt vặt mấy tiếng|Tui sổ mũi sơ sơ|Bụng tui hơi đầy|Người tui ê ẩm chút|Mắt tui hơi ngứa|Tui hơi choáng lúc đứng lên, chút là hết|Họng tui hơi rát|Tui bị nổi ngứa ngoài da',
    'Tui hơi đau lưng chút xíu hà|Tui mỏi chưn tại đi nhiều|Hồi hôm tui ngủ hổng ngon|Tui hơi lạt miệng|Tui ho sơ sơ vài tiếng|Tui sổ mũi chút đỉnh|Bụng tui hơi sình|Người tui ê ê|Mắt tui hơi xốn|Tui hơi xây xẩm lúc đứng lên, xíu là hết|Họng tui hơi rát|Tui bị ngứa ngoài da',
  ),
  'mild/headache': by(
    'Bác hơi nhức đầu|Bác đau đầu nhẹ từ sáng|Đầu bác hơi nặng nặng|Bác đau nửa đầu như mọi khi',
    'Tui hơi nhức đầu|Tui đau đầu nhẹ từ sáng|Đầu tui hơi ê ê',
    'Tui nhức đầu chút xíu|Tui đau đầu nhẹ hồi sáng|Đầu tui hơi nằng nặng',
  ),
  'yesno/deny': by(
    'Bác không đau ngực|Bác không khó thở đâu|Bác không bị ngất bao giờ|Bác chẳng chảy máu gì cả|Tay chân bác không tê|Miệng bác không méo|Bác không thấy chóng mặt|Không, bác không bị ngã|Bác không cần gọi cấp cứu đâu|Trong người không có gì lạ|Bác hết đau ngực rồi|Không, chẳng có dấu hiệu nào|Bác chưa bao giờ co giật|Bác không sốt, không ho|Làm gì có đau đâu cháu',
    'Tui nỏ đau ngực chi hết|Tui nỏ khó thở mô|Tui nỏ bị xỉu khi mô|Tui nỏ chảy máu chi|Tay chân tui nỏ tê|Miệng tui nỏ méo mô|Tui nỏ thấy chóng mặt|Không, tui nỏ có té|Nỏ cần kêu cấp cứu mô con|Nỏ có chi lạ|Tui hết đau ngực rồi con|Nỏ có dấu hiệu mô hết|Tui nỏ sốt, nỏ ho|Có đau chi mô con',
    'Tui hổng đau ngực|Tui hổng có khó thở|Tui hổng bị xỉu lần nào|Tui hổng chảy máu gì hết|Tay chưn tui hổng tê|Miệng tui hổng méo|Tui hổng thấy chóng mặt|Hông, tui hổng có té|Khỏi kêu cấp cứu đâu con|Hổng có gì lạ hết trơn|Tui hết đau ngực rồi nghen|Hổng có dấu hiệu nào hết|Tui hổng sốt, hổng ho|Có đau gì đâu con',
  ),
  'yesno/confirm': by(
    'Đúng rồi cháu ạ|Ừ, đúng thế|Vâng, phải rồi|Có, bác có bị|Chuẩn rồi đấy|Ừ, bác làm rồi|Đúng là như vậy|Có chứ cháu|Bác đồng ý|Ừ, bác đo rồi',
    'Đúng rồi con|Ừ, đúng rứa|Phải rồi con nờ|Có, tui có bị|Ừ, tui làm rồi|Đúng là rứa|Có chớ con|Tui đo xong rồi|Ừ hè, đúng đó',
    'Đúng rồi đó con|Ừa, đúng vậy|Phải rồi nghen|Có, tui có bị|Ừa, tui làm rồi|Đúng y vậy luôn|Có chớ con|Tui đo rồi đó|Ừa, chịu',
  ),
  'medicine/confirm': by(
    'Bác uống thuốc sau bữa sáng rồi|Bác uống đủ cữ rồi|Bác vừa uống xong hai viên|Sáng nay con gái cho bác uống rồi|Bác uống đều, không quên bữa nào|Thuốc huyết áp bác uống từ lúc sáu giờ|Uống hết cả cữ sáng rồi cháu|Bác uống rồi, uống với nước ấm',
    'Tui uống thuốc sau bữa sáng rồi|Tui uống đủ cữ rồi con|Tui mới uống xong hai viên|Con dâu cho tui uống rồi|Tui uống đều, nỏ quên bữa mô|Thuốc huyết áp tui uống hồi sáng sớm|Uống rồi con nờ',
    'Tui uống thuốc sau khi ăn sáng rồi|Tui uống đủ cữ rồi nghen|Tui mới uống hai viên xong|Con gái cho tui uống rồi|Tui uống đều, hổng quên bữa nào|Thuốc huyết áp tui uống hồi sớm|Uống rồi đó con',
  ),
  'medicine/not_done': by(
    'Bác quên uống thuốc sáng nay|Bác chưa uống, để ăn xong đã|Thôi chết, bác quên mất cữ tối|Bác bỏ thuốc hai hôm nay|Bác chưa đụng tới viên nào|Hôm qua bác đi đám nên quên uống|Bác hết thuốc nên chưa uống|Bác chưa kịp uống cháu ạ|Bác không uống vì thấy khỏe rồi|Bác để quên thuốc ở nhà con gái|Bác chưa đo huyết áp',
    'Tui quên uống thuốc sáng ni|Tui chưa uống, để ăn xong đã|Chết, tui quên cữ tối rồi|Tui bỏ thuốc hai bữa ni|Tui nỏ uống viên mô hết|Bữa qua đi đám nên tui quên uống|Tui chưa kịp uống con ơi|Tui nỏ uống vì thấy khỏe rồi|Tui để quên thuốc bên nhà con|Tui chưa đo huyết áp',
    'Tui quên uống thuốc hồi sáng|Tui chưa uống, để ăn xong cái đã|Chết cha, tui quên cữ tối rồi|Tui bỏ thuốc hai bữa rày|Tui chưa uống viên nào hết trơn|Hôm qua đi đám nên tui quên uống|Tui chưa kịp uống con ơi|Tui hổng uống tại thấy khỏe rồi|Tui để quên thuốc bên nhà con|Tui chưa đo huyết áp',
  ),
  'medicine/medicine': by(
    'Thuốc của bác chỉ còn mấy viên|Bác sắp hết thuốc huyết áp|Còn đúng một vỉ nữa thôi|Thuốc chỉ đủ uống hai hôm|Bác hết thuốc từ hôm qua, cần lấy thêm',
    'Thuốc tui còn có mấy viên|Tui gần hết thuốc rồi con|Còn một vỉ nữa thôi|Thuốc chỉ đủ uống hai bữa|Tui hết thuốc bữa qua, cần lấy thêm',
    'Thuốc tui còn có mấy viên hà|Tui gần hết thuốc rồi nghen|Còn có một vỉ hà con|Thuốc đủ uống hai bữa nữa thôi|Tui hết thuốc hôm qua, cần lấy thêm',
  ),
  'trend/better': by(
    'Bác đỡ nhiều rồi|Hôm nay bác đỡ đau hơn|Ho bớt hẳn rồi cháu|Bác ngủ được hơn trước|Chân bác bớt sưng rồi|Có đỡ, nhưng còn hơi mệt|Bác thấy khá lên|Uống thuốc vào thấy dễ chịu hơn',
    'Tui đỡ nhiều rồi con|Bữa ni tui bớt đau|Ho bớt rồi con nờ|Tui ngủ được hơn bữa trước|Chân tui bớt sưng rồi|Có đỡ, mà còn hơi mệt|Tui thấy khá hơn',
    'Tui đỡ nhiều rồi nghen|Bữa nay tui bớt đau|Ho bớt rồi đó con|Tui ngủ được hơn hôm bữa|Chưn tui bớt sưng rồi|Có đỡ, mà còn hơi mệt|Tui thấy khá hơn rồi',
  ),
  'trend/same': by(
    'Bác vẫn thế, chưa thấy đỡ|Vẫn y như hôm qua cháu ạ|Chẳng thay đổi gì|Uống thuốc rồi mà vẫn vậy|Vẫn đau như cũ|Chưa đỡ tí nào|Không hơn cũng không kém|Bác vẫn mệt như hôm trước',
    'Tui vẫn rứa, chưa đỡ chi|Y như bữa qua con nờ|Nỏ thay đổi chi|Uống thuốc rồi mà cũng rứa|Vẫn đau như cũ|Nỏ bớt chút mô|Cũng rứa rứa thôi|Tui vẫn mệt như bữa trước',
    'Tui vẫn vậy, chưa bớt gì hết|Y như hôm qua hà con|Hổng thay đổi gì|Uống thuốc rồi mà cũng vậy|Còn đau y như cũ|Hổng bớt chút nào|Cũng vậy vậy thôi|Tui vẫn mệt như bữa hổm',
  ),
  'pause/pause': by(
    'Chờ bác một chút|Khoan đã, bác ra mở cửa|Từ từ để bác đeo kính|Cháu giữ máy, bác đi lấy sổ|Đợi bác tắt cái bếp|Để bác uống ngụm nước đã|Bác đang dở tay, chờ tí|Dừng một lát cháu nhé',
    'Chờ tui chút con|Khoan, tui ra mở cửa|Từ từ để tui đeo kính|Con giữ máy, tui đi lấy sổ|Đợi tui tắt bếp cái đã|Để mệ uống miếng nước đã|Tui đang dở tay, đợi chút',
    'Chờ tui xíu nghen|Khoan, tui ra mở cửa cái|Từ từ để tui đeo kiếng|Con giữ máy, tui đi lấy sổ|Đợi tui tắt bếp cái đã|Để tui uống miếng nước đã|Tui đang mắc tay, đợi chút',
  ),
  'pause/missed_call': by(
    'Lúc nãy cháu gọi mà bác không nghe máy|Bác đang bận, lát cháu gọi lại nhé|Hồi trưa có số lạ gọi nhỡ cho bác',
    'Hồi nãy con gọi mà tui nỏ nghe máy|Tui đang bận, lát con gọi lại hỉ|Hồi trưa có cuộc gọi nhỡ cho tui',
    'Hồi nãy con gọi mà tui hổng bắt máy|Tui đang bận, chút con gọi lại nghen|Hồi trưa có ai gọi nhỡ cho tui',
  ),
  'pause/repeat': by(
    'Cháu nói to lên một chút|Bác nghe không rõ, nhắc lại đi|Cháu vừa hỏi gì cơ|Nói chậm lại cho bác nghe|Máy rè quá, bác không nghe được',
    'Con nói to lên chút|Tui nghe nỏ rõ, nói lại đi|Con mới hỏi chi rứa|Nói chậm lại cho mệ nghe|Máy rè quá, tui nỏ nghe được',
    'Con nói lớn lên chút|Tui nghe hổng rõ, nói lại đi|Con mới hỏi gì đó|Nói chậm chậm cho tui nghe|Máy rè quá, tui nghe hổng được',
  ),
  'vague/unsure': by(
    'Bác không nhớ rõ nữa|Hình như uống rồi, mà cũng không chắc|Bác chịu, không biết thế nào|Lúc thì thấy có, lúc thì không|Khó nói lắm cháu ạ|Bác cũng chẳng biết tả sao|Chắc là rồi, mà không dám chắc|Bác lẫn rồi, không nhớ đã uống chưa|Cứ làm sao ấy, bác không rõ|Có khi có, có khi không|Để bác nghĩ xem, bác quên mất rồi|Bác thấy lạ trong người mà không tả được|Cũng bình thường mà cũng không bình thường|Bác chẳng rõ là đau hay mỏi|Chắc do tuổi già, bác không biết|Nói ra thì khó, cứ thế nào ấy|Bác không để ý lắm|Bác không chắc là hôm qua hay hôm kia|Lúc nhớ lúc quên cháu ạ|Bác nói cũng không đúng đâu|Chả hiểu sao nữa',
    'Tui nỏ nhớ rõ nữa|Hình như uống rồi, mà nỏ chắc|Tui chịu, nỏ biết răng|Khi có khi không con nờ|Khó nói lắm con ơi|Tui nỏ biết nói răng|Chắc rồi, mà nỏ dám chắc|Tui lú rồi, nỏ nhớ uống chưa|Cứ răng răng nớ, tui nỏ rõ|Để tui nghĩ coi, quên mất rồi|Tui thấy lạ lạ mà nỏ biết tả|Tui nỏ rõ là đau hay mỏi|Chắc tại già, tui nỏ biết|Tui nỏ để ý lắm|Nỏ chắc là bữa qua hay bữa tê|Khi nhớ khi quên con ơi|Nói rứa chớ tui nỏ chắc mô|Tui nỏ hiểu răng nữa',
    'Tui hổng nhớ rõ nữa|Hình như uống rồi, mà hổng chắc|Tui chịu, hổng biết sao|Lúc có lúc hông hà con|Khó nói lắm con ơi|Tui hổng biết nói sao|Chắc rồi, mà hổng dám chắc|Tui lú rồi, hổng nhớ uống chưa|Nó sao sao đó, tui hổng rõ|Để tui nghĩ coi, quên tiêu rồi|Tui thấy kỳ kỳ mà hổng biết tả|Tui hổng rõ là đau hay mỏi|Chắc tại già, tui hổng biết nữa|Tui hổng để ý lắm|Hổng chắc là hôm qua hay hôm kia|Lúc nhớ lúc quên con ơi|Nói vậy chớ tui hổng chắc đâu|Tui hổng hiểu sao nữa',
  ),
  'advice/health_advice': by(
    'Bác nên ăn gì cho dễ ngủ|Người tiểu đường ăn khoai được không|Bác nên đi bộ bao lâu mỗi ngày|Cao huyết áp có phải kiêng mặn không|Làm sao cho đỡ táo bón hả cháu|Bác có nên tiêm phòng cúm không|Uống nước bao nhiêu là đủ',
    'Tui nên ăn chi cho dễ ngủ|Người tiểu đường ăn khoai được không con|Tui nên đi bộ bao lâu mỗi bữa|Huyết áp cao có phải kiêng mặn không|Răng cho bớt táo bón hả con|Tui có nên chích ngừa cúm không',
    'Tui nên ăn gì cho dễ ngủ|Người tiểu đường ăn khoai được hông con|Tui nên đi bộ bao lâu mỗi ngày|Cao máu có phải cữ mặn hông|Làm sao cho bớt táo bón hả con|Tui có nên chích ngừa cúm hông',
  ),
}

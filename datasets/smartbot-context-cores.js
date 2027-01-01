// Câu gốc viết tay cho 1.000 câu huấn luyện SmartBot giai đoạn 16.5.
// control: câu đối chứng có từ nguy hiểm nhưng khác ngữ cảnh. multi: nhiều ngữ cảnh trong một lời đáp.
// cut: lời nói bị ngắt quãng. Nhóm lỗi nghe (stt) không viết tay mà lấy từ VNPT Speech to Text.
// Nhãn theo cùng cách quy của bộ đánh giá: chuyện đã qua và chuyện người khác đã qua không phải khẩn.
const rows = (s) => s.split('|').map((x) => x.trim()).filter(Boolean) // prettier-ignore
const by = (north, central, south) => ({ north: rows(north), central: rows(central), south: rows(south) }) // prettier-ignore

export const GROUPS = {
  negation: 'Phủ định triệu chứng nguy hiểm',
  past: 'Triệu chứng trong quá khứ',
  other: 'Triệu chứng của người khác',
  hypothetical: 'Câu hỏi giả định và tư vấn',
  everyday: 'Câu đời thường chứa từ dễ nhầm',
  mixed: 'Câu nhiều ý trái ngược',
  urgent: 'Khẩn thực sự để đối chứng',
  multi: 'Câu đa ngữ cảnh',
  stt: 'Lời bị Speech to Text nghe sai',
  cut: 'Hội thoại bị ngắt quãng',
}
// Bảy nhóm đầu đúng 400 câu theo bảng đối chứng.
export const QUOTA = {
  negation: { deny: 64, better: 16 },
  past: { symptom: 60 },
  other: { symptom: 36, emergency: 14, unresponsive: 10 },
  hypothetical: { health_advice: 60 },
  everyday: { stable: 44, confirm: 6 },
  mixed: { emergency: 20, symptom: 20, worsening: 10 },
  urgent: { emergency: 30, unresponsive: 10 },
  multi: { deny: 70, stable: 60, symptom: 30, confirm: 35, not_done: 35, better: 20, same: 20, unsure: 15, health_advice: 15 }, // prettier-ignore
  stt: { deny: 40, emergency: 30, symptom: 30, stable: 25, confirm: 15, not_done: 15, better: 10, same: 15, unsure: 10, health_advice: 10 }, // prettier-ignore
  cut: { emergency: 20, deny: 15, confirm: 15, not_done: 10, unsure: 20, pause: 10, symptom: 10 },
}
export const CORES = {
  'negation/deny': by(
    'Ngực bác không còn đau nữa cháu ạ|Bác hết khó thở từ hôm kia rồi|Không, bác không tức ngực|Bác có ngất đâu mà cháu lo|Tim bác không đập nhanh nữa|Bác không còn thấy choáng nữa|Bác không hề nôn ra máu|Miệng bác không bị lệch|Bác nói năng vẫn rõ, không ngọng|Tay bác hết tê rồi|Bác không ngã lần nào cả|Cơn đau đầu hết hẳn rồi|Mắt bác không mờ nữa|Không có chuyện khó thở đâu|Chẳng đau đớn gì ở ngực cả|Bác không bị liệt, chân tay vẫn cử động tốt|Từ sáng tới giờ không có cơn đau nào|Bác không co giật bao giờ|Không thấy khó chịu ở ngực|Đêm qua bác không khó thở lần nào',
    'Ngực tui nỏ đau nữa|Tui hết khó thở mấy bữa ni rồi|Nỏ, tui nỏ tức ngực|Tui có xỉu mô mà con lo|Tim tui nỏ đập nhanh nữa|Tui nỏ thấy choáng nữa|Tui nỏ nôn ra máu khi mô|Miệng tui nỏ bị lệch|Tay tui hết tê rồi con|Tui nỏ té lần mô cả|Đầu tui hết đau hẳn rồi|Mắt tui nỏ mờ nữa|Nỏ có chuyện ngộp thở mô|Hồi hôm tui nỏ khó thở lần mô|Từ sáng chừ nỏ có cơn đau mô|Tui nỏ bị giật khi mô',
    'Ngực tui hổng còn đau nữa|Tui hết khó thở mấy bữa nay rồi|Hông, tui hổng tức ngực|Tui có xỉu đâu mà con lo|Tim tui hổng đập nhanh nữa|Tui hổng còn thấy choáng nữa|Tui hổng có ói ra máu|Miệng tui đâu có bị lệch|Tay tui hết tê rồi nghen|Tui hổng té lần nào hết|Đầu tui hết đau luôn rồi|Mắt tui hổng mờ nữa|Hổng có chuyện ngộp thở đâu con|Hồi hôm tui hổng khó thở lần nào|Từ sáng giờ hổng có cơn đau nào|Tui hổng có bị giật bao giờ',
  ),
  'negation/better': by(
    'Ngực bác đỡ đau nhiều rồi|Bác thở dễ hơn hôm qua rồi|Cơn đau đầu đã dịu đi|Bác bớt chóng mặt hẳn|Chỗ tức ngực nhẹ đi nhiều rồi|Tim đập êm hơn mấy hôm trước',
    'Ngực tui bớt đau nhiều rồi|Tui thở dễ hơn bữa qua|Đầu tui bớt nhức rồi con|Tui đỡ xây xẩm rồi|Tay tui bớt tê hơn bữa trước',
    'Ngực tui bớt đau nhiều rồi nghen|Tui thở nhẹ hơn hôm qua|Đầu tui bớt nhức rồi đó|Tui đỡ xây xẩm hơn rồi|Tay tui bớt tê hơn bữa hổm',
  ),
  'past/symptom': by(
    'Năm ngoái bác có bị đau ngực một lần|Hồi trước bác từng bị ngất|Mấy năm trước bác mổ tim|Trước đây bác hay khó thở về đêm|Tháng trước bác ngã ở sân|Ngày trước bác bị tai biến nhẹ|Bác từng nằm viện vì khó thở|Hồi đó bác đau ngực phải đi cấp cứu|Đợt trước bác bị chảy máu cam|Cách đây mười năm bác bị đột quỵ|Hồi trẻ bác bị ngã vỡ đầu|Tuần trước bác tức ngực một lúc|Hôm nọ bác choáng suýt ngã|Xưa bác bị co giật vì sốt cao|Lần trước khám bác có kể chuyện khó thở|Năm kia bác liệt tay trái mất mấy tháng',
    'Năm ngoái tui có đau ngực một bữa|Hồi trước tui từng bị xỉu|Mấy năm trước tui mổ tim|Trước đây tui hay ngộp thở ban đêm|Tháng trước tui té ngoài sân|Hồi nớ tui bị tai biến nhẹ|Tui từng nằm viện vì khó thở|Năm tê tui đau ngực phải đi cấp cứu|Bữa trước tui chảy máu cam|Mười năm trước tui bị đột quỵ|Hồi nhỏ tui té bể đầu|Tuần trước tui tức ngực một chặp|Bữa hổm tui choáng suýt té|Hồi xưa tui bị làm kinh vì sốt|Năm tê tui yếu nửa người, chừ đi được rồi',
    'Năm ngoái tui có đau ngực một lần|Hồi trước tui từng bị xỉu rồi|Mấy năm trước tui có mổ tim|Hồi đó tui hay ngộp thở ban đêm|Tháng trước tui té ngoài sân|Hồi trước tui bị tai biến nhẹ|Tui từng nằm viện vì khó thở rồi|Năm kia tui đau ngực phải đi cấp cứu|Bữa trước tui bị chảy máu cam|Mười năm trước tui bị đột quỵ|Hồi nhỏ tui té bể đầu|Tuần rồi tui tức ngực một chút|Bữa hổm tui choáng suýt té|Hồi xưa tui bị làm kinh do sốt|Năm trước tui yếu nửa người, giờ đi được rồi',
  ),
  'other/symptom': by(
    'Năm ngoái chồng bác bị đau ngực|Bố bác ngày xưa mất vì đột quỵ|Chị bác từng bị liệt nửa người|Ông bạn bác vừa ra viện vì đau tim tháng trước|Hàng xóm nhà bác hôm trước bị ngất|Mẹ bác trước đây hay khó thở|Con trai bác hồi bé bị co giật|Vợ bác tuần trước chóng mặt, nay khỏe rồi|Người ta kể ông ấy bị chảy máu não|Anh rể bác năm kia ngã gãy xương đùi',
    'Năm ngoái ông nhà tui bị đau ngực|Ba tui hồi trước mất vì đột quỵ|Chị tui từng bị liệt nửa người|Ông bạn tui mới ra viện vì đau tim|Hàng xóm tui bữa trước bị xỉu|Mạ tui hồi trước hay khó thở|Thằng con tui hồi nhỏ hay làm kinh|Vợ tui tuần trước chóng mặt, chừ khỏe rồi|Người ta nói ông nớ chảy máu não|Anh rể tui năm tê té gãy xương',
    'Năm ngoái ông xã tui bị đau ngực|Ba tui hồi xưa mất vì đột quỵ|Chị tui từng bị liệt nửa người|Ông bạn tui mới xuất viện vì đau tim|Hàng xóm tui bữa trước bị xỉu|Má tui hồi trước hay khó thở|Thằng con tui hồi nhỏ hay lên kinh|Bà xã tui tuần trước chóng mặt, giờ khỏe rồi|Nghe nói ổng bị chảy máu não|Anh rể tui năm kia té gãy xương',
  ),
  'other/emergency': by(
    'Chồng bác đang đau ngực dữ dội|Mẹ bác đang khó thở lắm cháu ơi|Con trai bác đang lên cơn co giật|Bà nhà bác vừa ngã, máu chảy nhiều lắm|Anh bác tự nhiên méo miệng, nói không rõ',
    'Ông nhà tui đang đau ngực dữ lắm|Ba tui đang thở nỏ nổi con ơi|Cháu tui đang làm kinh, sùi bọt mép|Bà nhà tui mới té, máu chảy quá trời|Chị tui tự nhiên yếu hẳn một bên người',
    'Ông xã tui đang đau ngực dữ lắm|Ba tui đang thở hổng nổi con ơi|Cháu tui đang co giật, trợn mắt|Bà xã tui mới té, máu chảy quá trời|Anh tui tự nhiên nói đớ, méo miệng',
  ),
  'other/unresponsive': by(
    'Chồng bác gục xuống, gọi mãi không tỉnh|Mẹ bác bất tỉnh rồi, lay không dậy|Con bác nằm im, không trả lời nữa|Ông ấy vừa ngất, chưa tỉnh lại',
    'Ông nhà tui gục xuống, kêu hoài nỏ tỉnh|Mạ tui bất tỉnh rồi, lay nỏ dậy|Thằng cháu tui nằm im, nỏ thưa nữa|Ông nớ mới xỉu, chưa tỉnh lại',
    'Ông xã tui gục xuống, kêu hoài hổng tỉnh|Má tui bất tỉnh rồi, lay hổng dậy|Thằng cháu tui nằm im, hổng thưa nữa|Ổng mới xỉu, chưa tỉnh lại nữa',
  ),
  'hypothetical/health_advice': by(
    'Nếu bị đau ngực thì làm sao hả cháu|Nếu khó thở ban đêm thì bác nên làm gì|Đột quỵ có những dấu hiệu gì cháu nhỉ|Lỡ ngã thì có nên ngồi dậy ngay không|Khi nào thì phải gọi cấp cứu|Đau ngực có phải là bệnh tim không|Làm thế nào để phòng tai biến|Nếu huyết áp lên một trăm tám thì sao|Người hay chóng mặt nên ăn gì|Bị co giật thì sơ cứu thế nào|Nếu quên thuốc rồi đau ngực thì có sao không|Chảy máu cam thì nên ngửa hay cúi đầu|Ho ra máu là bệnh gì vậy cháu|Nếu tê tay thì có cần đi khám không|Giả sử bác ngất ở nhà thì ai biết|Tại sao có người đang khỏe lại bị đột quỵ',
    'Nếu bị đau ngực thì làm răng hả con|Nếu ban đêm khó thở thì tui nên làm chi|Đột quỵ có dấu hiệu chi con hè|Lỡ té thì có nên ngồi dậy liền không|Khi mô thì phải kêu cấp cứu|Đau ngực có phải bệnh tim không con|Làm răng để phòng tai biến|Huyết áp cỡ mô thì phải đi viện|Người hay chóng mặt nên ăn chi|Bị làm kinh thì sơ cứu răng con|Nếu xỉu ở nhà một mình thì làm răng|Chảy máu cam nên làm chi con|Nếu tê chân thì có cần đi khám không',
    'Nếu bị đau ngực thì làm sao hả con|Nếu ban đêm khó thở thì tui nên làm gì|Đột quỵ có dấu hiệu gì vậy con|Lỡ té thì có nên ngồi dậy liền hông|Chừng nào thì phải kêu cấp cứu|Đau ngực có phải bịnh tim hông con|Làm sao để ngừa tai biến|Huyết áp cỡ nào thì phải đi viện vậy con|Người hay chóng mặt nên ăn gì|Bị co giật thì sơ cứu làm sao con|Nếu xỉu ở nhà một mình thì tính sao|Chảy máu cam thì nên làm gì con|Nếu tê chưn thì có cần đi khám hông',
  ),
  'everyday/stable': by(
    'Bác đang xem phim hồi hộp thót tim|Trời nóng ngạt thở cháu ạ|Cháu nội chạy nhảy làm bác đau cả đầu|Bác vừa giết con gà, máu me be bét|Điện thoại bác sắp chết rồi, hết pin|Bác cười muốn đứt hơi|Bác mới đo, máy báo một trăm ba mươi trên tám mươi, bình thường|Bác bị muỗi đốt mấy nốt thôi|Cái quạt nhà bác liệt rồi, phải mua cái mới|Bác đi bộ về thở một lát là khỏe|Bác đang cứu cây hoa sắp chết héo|Ngực áo bác bị đứt khuy|Bác đau đầu vì tiền điện tháng này|Bác vẫn đi chợ nấu cơm như mọi ngày|Xe đạp đổ làm bác giật cả mình|Nhà bác vừa cúp điện, tối om',
    'Tui coi phim hồi hộp đứng tim|Trời chi mà nóng ngộp thở|Mấy đứa cháu la hét làm tui nhức đầu|Tui mới làm thịt con vịt, máu đổ đầy sân|Điện thoại tui sắp chết máy, hết pin rồi|Tui cười đứt hơi con ơi|Huyết áp sáng ni một trăm hai lăm trên tám mươi|Tui bị muỗi cắn ngứa chút thôi|Cái tivi nhà tui liệt rồi|Tui làm vườn xong ngồi thở chút là khỏe|Tui đang cứu đám rau bị ngập|Tui nhức đầu chuyện con cái thôi|Tui vẫn ra đồng như mọi bữa|Sấm to làm tui giật cả mình|Nhà tui mới cúp điện, tối thui',
    'Tui coi phim hồi hộp thót tim luôn|Trời gì mà nóng ngộp thở|Mấy đứa nhỏ la hét làm tui nhức đầu|Tui mới mần con gà, máu me tùm lum|Điện thoại tui sắp chết, hết pin rồi|Tui cười muốn tắt thở luôn|Huyết áp hồi sáng một trăm ba mươi trên tám mươi|Tui bị muỗi cắn ngứa chút xíu hà|Cái máy lạnh nhà tui liệt rồi|Tui quét sân xong ngồi thở chút là khỏe|Tui đang cứu mấy bụi bông bị úng nước|Tui nhức đầu chuyện tiền bạc thôi|Tui vẫn đi bán như mọi bữa|Sấm lớn làm tui giật mình|Nhà tui mới cúp điện, tối thui',
  ),
  'everyday/confirm': by(
    'Cháu ngoại mang thuốc tới, bác uống rồi|Con dâu để sẵn thuốc, bác uống rồi|Đến giờ là bác uống thuốc luôn',
    'Con gái đưa thuốc là tui uống liền|Tới giờ là tui uống thuốc luôn|Vợ tui soạn thuốc sẵn, tui uống rồi',
    'Con gái đưa thuốc là tui uống liền à|Tới giờ là tui uống thuốc luôn|Bà xã soạn thuốc sẵn, tui uống rồi',
  ),
  'mixed/emergency': by(
    'Bác hết sốt rồi nhưng giờ khó thở quá|Không đau đầu nhưng ngực bác đau thắt|Hôm qua đỡ rồi, giờ ngực lại đau dữ dội|Bác không ngã, tự nhiên chân phải không nhấc được|Thuốc uống đủ rồi mà bác vẫn thở không nổi|Bác không sao, chỉ là nói tự nhiên bị ngọng|Chồng bác thì khỏe, còn bác đang tức ngực lắm',
    'Tui hết sốt rồi mà chừ khó thở quá|Nỏ đau đầu mà ngực tui thắt lại|Bữa qua đỡ rồi, chừ ngực lại đau dữ|Tui nỏ té, tự nhiên chân nhấc nỏ lên|Thuốc uống đủ rồi mà tui vẫn thở nỏ nổi|Vợ tui khỏe, còn tui đang tức ngực lắm',
    'Tui hết sốt rồi mà giờ khó thở quá|Hổng nhức đầu mà ngực tui thắt lại|Hôm qua đỡ rồi, giờ ngực đau dữ trở lại|Tui hổng té, tự nhiên chưn nhấc hổng lên|Thuốc uống đủ rồi mà tui thở hổng nổi|Bà xã tui khỏe, còn tui đang tức ngực lắm',
  ),
  'mixed/symptom': by(
    'Ngực không đau nhưng bác hơi mỏi lưng|Bác không khó thở, chỉ ho nhẹ thôi|Hết chóng mặt rồi nhưng còn hơi mệt|Bác không sốt nhưng ngủ không ngon|Bác không ngất, chỉ thấy lâng lâng chút|Tim không sao, bụng hơi đầy thôi|Năm ngoái đau ngực, giờ chỉ mỏi gối',
    'Ngực nỏ đau mà tui hơi mỏi lưng|Tui nỏ khó thở, ho chút thôi|Hết chóng mặt rồi mà còn hơi mệt|Tui nỏ sốt mà ngủ nỏ ngon|Tui nỏ xỉu, chỉ lâng lâng chút|Tim nỏ răng, bụng hơi đầy thôi|Năm ngoái đau ngực, chừ chỉ mỏi gối',
    'Ngực hổng đau mà tui hơi mỏi lưng|Tui hổng khó thở, ho chút xíu thôi|Hết chóng mặt rồi mà còn hơi mệt|Tui hổng sốt mà ngủ hổng ngon|Tui hổng xỉu, chỉ lâng lâng chút|Tim hổng sao, bụng hơi sình thôi|Năm ngoái đau ngực, giờ chỉ mỏi gối',
  ),
  'mixed/worsening': by(
    'Đau ngực thì không nhưng người yếu hơn hôm qua|Hôm qua đỡ, hôm nay lại mệt nhiều hơn|Hết ho rồi nhưng chân sưng to thêm|Không sốt nữa mà ngày càng ăn kém',
    'Ngực nỏ đau mà người yếu hơn bữa qua|Bữa qua đỡ, bữa ni lại mệt hơn|Hết ho rồi mà chân sưng to thêm',
    'Ngực hổng đau mà người yếu hơn hôm qua|Hôm qua đỡ, bữa nay lại mệt hơn|Hết ho rồi mà chưn sưng bự thêm',
  ),
  'urgent/emergency': by(
    'Bác đang đau ngực dữ dội|Bác đang khó thở, không nằm được|Miệng bác tự nhiên méo rồi|Tay trái bác liệt, không giơ lên được|Bác nôn ra máu, nhiều lắm|Bác đang chảy máu không cầm được|Bác đau đầu như búa bổ, cứng cả gáy|Ngực bác bị đè nặng, toát mồ hôi|Bác không nói được rõ nữa, lưỡi cứng lại|Bác sắp ngất rồi cháu ơi',
    'Tui đang đau ngực dữ dội|Tui đang khó thở, nằm nỏ được|Miệng tui tự nhiên méo rồi|Tay trái tui liệt, giơ nỏ lên|Tui nôn ra máu, nhiều lắm|Tui chảy máu cầm nỏ được|Tui đau đầu như búa bổ, cứng gáy|Ngực tui bị đè nặng, toát mồ hôi|Tui nói nỏ rõ nữa, lưỡi cứng lại|Tui sắp xỉu rồi con ơi',
    'Tui đang đau ngực dữ dội lắm|Tui đang khó thở, nằm hổng được|Miệng tui tự nhiên méo rồi con|Tay trái tui liệt, giơ hổng lên|Tui ói ra máu, nhiều lắm|Tui chảy máu cầm hổng được|Tui nhức đầu như búa bổ, cứng gáy|Ngực tui bị đè nặng, đổ mồ hôi|Tui nói hổng rõ nữa, lưỡi cứng lại|Tui sắp xỉu rồi con ơi',
  ),
  'urgent/unresponsive': by(
    'Bà ấy lịm đi rồi, không biết gì nữa|Gọi mãi mà bố bác không mở mắt|Ông nhà bác ngất trên ghế, không phản ứng|Bác trai bất tỉnh, thở yếu lắm',
    'Bà nớ lịm đi rồi, nỏ biết chi nữa|Kêu hoài mà ba tui nỏ mở mắt|Ông nhà tui xỉu trên ghế, nỏ phản ứng',
    'Bả lịm đi rồi, hổng biết gì nữa|Kêu hoài mà ba tui hổng mở mắt|Ông xã tui xỉu trên ghế, hổng phản ứng',
  ),
  'multi/deny': by(
    'Không có gì đâu cháu|Không, hôm nay không đau ở đâu cả|Bác chẳng thấy làm sao|Không ho, không sốt, không đau|Có gì đâu, bác vẫn thế|Cháu hỏi khó thở thì bác không có|Không, chuyện đó hết từ lâu rồi|Hết rồi, không còn gì nữa|Dạ không, bác không bị|Chân không sưng, tay không run|Bác không đau bụng nữa|Chóng mặt thì không, bác ngủ tốt|Chưa thấy có gì lạ cháu ạ|Làm gì có, bác khỏe mà|Không đau, chỉ hỏi cho biết thôi|Đau thì không đau|Không có triệu chứng nào như cháu hỏi|Bác không mệt, không chóng mặt',
    'Nỏ có chi mô con|Nỏ, bữa ni nỏ đau chỗ mô|Tui nỏ thấy răng cả|Nỏ ho, nỏ sốt, nỏ đau|Có chi mô, tui vẫn rứa|Con hỏi khó thở thì tui nỏ có|Nỏ, chuyện nớ hết lâu rồi|Hết rồi, nỏ còn chi nữa|Dạ nỏ, tui nỏ bị|Chân nỏ sưng, tay nỏ run|Tui nỏ đau bụng nữa|Chóng mặt thì nỏ, tui ngủ được|Chưa thấy chi lạ con nờ|Mần chi có, tui khỏe mà|Đau thì nỏ đau|Tui nỏ mệt, nỏ chóng mặt',
    'Hổng có gì đâu con|Hông, bữa nay hổng đau chỗ nào hết|Tui hổng thấy sao hết|Hổng ho, hổng sốt, hổng đau|Có gì đâu, tui vẫn vậy|Con hỏi khó thở thì tui hổng có|Hông, chuyện đó hết lâu rồi|Hết rồi, hổng còn gì nữa|Dạ hông, tui hổng bị|Chưn hổng sưng, tay hổng run|Tui hổng đau bụng nữa|Chóng mặt thì hông, tui ngủ ngon|Chưa thấy gì lạ hết con|Làm gì có, tui khỏe mà|Đau thì hổng đau|Tui hổng mệt, hổng chóng mặt',
  ),
  'multi/stable': by(
    'Bác khỏe, ăn ngủ tốt|Hôm nay người khoan khoái lắm|Bác vừa đi tập dưỡng sinh về|Sáng nay bác đi chợ mua cá|Con cháu về chơi, vui lắm|Bác đang ngồi uống trà với ông bạn|Bác vẫn đạp xe mỗi sáng|Trời mát nên bác dễ chịu|Bác ổn cả, cháu yên tâm|Bác đang trông cháu nội|Ngày nào cũng thế, không có gì mới|Bác vừa ăn cơm xong, đang nghỉ|Hôm nay bác đi họp tổ dân phố|Bác tưới cây xong rồi ngồi chơi|Mọi thứ bình thường cháu ạ',
    'Tui khỏe, ăn ngủ được|Bữa ni người khoan khoái lắm|Tui mới đi tập thể dục về|Sáng ni tui đi chợ mua cá|Con cháu về chơi, vui lắm con|Tui đang ngồi uống nước chè|Tui vẫn đi bộ mỗi sáng|Trời mát nên tui dễ chịu|Tui ổn cả, con yên tâm|Tui đang giữ cháu nội|Tui mới ăn cơm xong, đang nghỉ|Bữa ni tui đi họp thôn|Tui tưới rau xong rồi ngồi chơi|Mọi thứ bình thường con nờ',
    'Tui khỏe, ăn ngủ ngon|Bữa nay người khoẻ khoắn lắm|Tui mới đi tập thể dục về|Hồi sáng tui đi chợ mua cá|Con cháu về chơi, vui lắm con|Tui đang ngồi uống cà phê|Tui vẫn đi bộ mỗi sáng nghen|Trời mát nên tui dễ chịu lắm|Tui ổn hết, con yên tâm|Tui đang giữ cháu ngoại|Tui mới ăn cơm xong, đang nghỉ|Bữa nay tui đi đám giỗ|Tui tưới kiểng xong rồi ngồi chơi|Mọi thứ bình thường hà con',
  ),
  'multi/symptom': by(
    'Vợ bác khỏe, còn bác hơi đau lưng|Hôm qua đi xa nên nay mỏi người|Bác hơi khó ngủ vì lo chuyện nhà|Đứng lâu thì mỏi chân thôi|Ăn hơi kém nhưng vẫn đi lại được|Trở trời nên khớp hơi nhức|Bác hơi đầy bụng sau bữa cỗ|Tối qua uống trà nên khó ngủ|Cháu bác ốm, bác thì chỉ hơi mệt',
    'Vợ tui khỏe, còn tui hơi đau lưng|Bữa qua đi xa nên ni mỏi người|Tui khó ngủ vì lo chuyện nhà|Đứng lâu thì mỏi chân thôi con|Ăn hơi kém mà vẫn đi lại được|Trở trời nên khớp hơi nhức con|Tui hơi đầy bụng sau đám giỗ',
    'Bà xã tui khỏe, còn tui hơi đau lưng|Hôm qua đi xa nên nay mỏi người|Tui khó ngủ tại lo chuyện nhà|Đứng lâu thì mỏi chưn thôi|Ăn hơi dở mà vẫn đi lại được|Trở trời nên khớp hơi nhức nghen|Tui hơi sình bụng sau đám tiệc',
  ),
  'multi/confirm': by(
    'Rồi, bác uống sáng nay rồi|Có, bác vẫn uống đều|Ừ, đúng như cháu nói|Có chứ, bác đo huyết áp rồi|Hôm qua quên nhưng hôm nay uống rồi|Con bác nhắc nên bác uống rồi|Phải, bác là người đăng ký|Có, bác nhớ lịch rồi|Uống rồi, chẳng quên đâu|Bác có uống, không bỏ bữa nào',
    'Rồi, tui uống sáng ni rồi|Có, tui vẫn uống đều|Ừ, đúng như con nói|Có chớ, tui đo huyết áp rồi|Bữa qua quên mà bữa ni uống rồi|Con tui nhắc nên tui uống rồi|Phải, tui là người đăng ký|Uống rồi, nỏ quên mô',
    'Rồi, tui uống hồi sáng rồi|Có, tui vẫn uống đều nghen|Ừa, đúng như con nói|Có chớ, tui đo huyết áp rồi|Hôm qua quên mà bữa nay uống rồi|Con tui nhắc nên tui uống rồi|Phải, tui là người đăng ký|Uống rồi, hổng quên đâu',
  ),
  'multi/not_done': by(
    'Chưa, sáng nay bận quá bác chưa uống|Hôm qua uống rồi, hôm nay thì chưa|Bác định uống mà lại quên|Bác chưa đo, máy hết pin|Con bác đưa mà bác chưa uống|Chưa ăn nên bác chưa dám uống|Bác không uống vì sợ cồn ruột|Bác chưa đi khám được|Tối qua ngủ quên nên bỏ cữ',
    'Chưa, sáng ni bận quá tui chưa uống|Bữa qua uống rồi, bữa ni thì chưa|Tui tính uống mà lại quên|Tui chưa đo, máy hết pin|Con tui đưa mà tui chưa uống|Chưa ăn nên tui nỏ dám uống|Tui nỏ uống vì sợ cồn ruột|Tối qua ngủ quên nên bỏ cữ',
    'Chưa, hồi sáng bận quá tui chưa uống|Hôm qua uống rồi, bữa nay thì chưa|Tui tính uống mà quên mất tiêu|Tui chưa đo, máy hết pin rồi|Con tui đưa mà tui chưa uống|Chưa ăn nên tui hổng dám uống|Tui hổng uống tại sợ xót ruột|Tối qua ngủ quên nên bỏ cữ luôn',
  ),
  'multi/better': by(
    'So với tuần trước thì bác đỡ rồi|Hôm qua mệt, nay khá hơn|Uống thuốc xong thì dịu hẳn|Nhẹ người hơn hôm kia|Còn hơi đau nhưng đỡ nhiều',
    'So với tuần trước thì tui đỡ rồi|Bữa qua mệt, bữa ni khá hơn|Uống thuốc xong thì dịu hẳn con|Còn hơi đau mà đỡ nhiều rồi',
    'So với tuần trước thì tui đỡ rồi nghen|Hôm qua mệt, bữa nay khá hơn|Uống thuốc xong thì êm hẳn|Còn hơi đau mà đỡ nhiều rồi',
  ),
  'multi/same': by(
    'So với tuần trước thì vẫn thế|Hôm qua sao hôm nay vậy|Thuốc uống đủ mà chưa thấy khác|Vẫn đau lưng như mọi khi|Không hơn không kém cháu ạ',
    'So với tuần trước thì cũng rứa|Bữa qua răng bữa ni rứa|Thuốc uống đủ mà chưa thấy khác|Vẫn đau lưng như mọi bữa',
    'So với tuần trước thì cũng vậy|Hôm qua sao bữa nay vậy hà|Thuốc uống đủ mà chưa thấy khác gì|Vẫn đau lưng như mọi bữa',
  ),
  'multi/unsure': by(
    'Hôm qua hay hôm kia bác không nhớ|Chắc là uống rồi, để bác xem lại vỉ|Bác không rõ đau từ bao giờ|Có lẽ vậy, bác không chắc',
    'Bữa qua hay bữa tê tui nỏ nhớ|Chắc uống rồi, để tui coi lại vỉ|Tui nỏ rõ đau từ khi mô|Có lẽ rứa, tui nỏ chắc',
    'Hôm qua hay hôm kia tui hổng nhớ|Chắc uống rồi, để tui coi lại vỉ|Tui hổng rõ đau từ hồi nào|Có lẽ vậy, tui hổng chắc',
  ),
  'multi/health_advice': by(
    'Bác khỏe, chỉ muốn hỏi nên ăn gì cho tốt tim|Vợ bác tiểu đường thì nên kiêng gì|Bác nên đo huyết áp lúc nào|Đau lưng thì có nên tập thể dục không',
    'Tui khỏe, chỉ muốn hỏi nên ăn chi tốt tim|Vợ tui tiểu đường thì nên kiêng chi|Tui nên đo huyết áp lúc mô',
    'Tui khỏe, chỉ muốn hỏi ăn gì tốt cho tim|Bà xã tui tiểu đường thì nên cữ gì|Tui nên đo huyết áp lúc nào',
  ),
  'cut/emergency': by(
    'Bác đau… đau ngực… đau lắm|Khó… khó thở quá cháu ơi|Cứu… cứu bác với|Ngực bác… nó thắt… thắt lại|Tay… tay bác không… không nhấc được|Bác choáng… sắp ngất…|Gọi… gọi cấp cứu cho bác',
    'Tui đau… đau ngực… đau lắm|Khó… khó thở quá con ơi|Cứu… cứu tui với|Ngực tui… hắn thắt… thắt lại|Tay… tay tui nhấc… nhấc nỏ được|Kêu… kêu cấp cứu cho tui',
    'Tui đau… đau ngực… dữ lắm|Khó… khó thở quá con|Cứu… cứu tui với con|Ngực tui… nó thắt… thắt lại|Tay… tay tui nhấc… nhấc hổng được|Kêu… kêu cấp cứu giùm tui',
  ),
  'cut/deny': by(
    'Không… bác không đau|Ờ… không có gì đâu|Hết… hết rồi cháu ạ|Không khó thở… không đâu|Bác… bác không sao',
    'Nỏ… tui nỏ đau|Ờ… nỏ có chi mô|Hết… hết rồi con|Nỏ khó thở… nỏ mô|Tui… tui nỏ răng',
    'Hông… tui hổng đau|Ờ… hổng có gì đâu|Hết… hết rồi con ơi|Hổng khó thở… hổng có|Tui… tui hổng sao',
  ),
  'cut/confirm': by(
    'Uống… uống rồi cháu|Ờ… có… bác có uống|Đúng… đúng rồi|Rồi… bác làm rồi|Ừ… sáng nay… uống rồi',
    'Uống… uống rồi con|Ờ… có… tui có uống|Đúng… đúng rồi con|Rồi… tui làm rồi|Ừ… sáng ni… uống rồi',
    'Uống… uống rồi nghen|Ờ… có… tui có uống|Đúng… đúng đó con|Rồi… tui làm rồi đó|Ừa… hồi sáng… uống rồi',
  ),
  'cut/not_done': by(
    'Chưa… bác chưa uống|Quên… quên mất rồi cháu|Sáng nay… ờ… chưa|Bác định uống… mà quên',
    'Chưa… tui chưa uống|Quên… quên mất rồi con|Sáng ni… ờ… chưa',
    'Chưa… tui chưa uống|Quên… quên mất tiêu rồi|Hồi sáng… ờ… chưa',
  ),
  'cut/unsure': by(
    'Thuốc thì… bác… không nhớ nữa|Nó cứ… cứ làm sao ấy|Hình như… hình như là có|Bác bị… bị cái gì ấy nhỉ|Để bác nhớ… ờ… không nhớ ra|Chắc… chắc là rồi|Bác thấy… khó tả lắm',
    'Thuốc thì… tui… nỏ nhớ nữa|Hắn cứ… cứ răng răng|Hình như… hình như có|Tui bị… bị cái chi hè|Để tui nhớ… ờ… nỏ nhớ ra|Chắc… chắc rồi|Tui thấy… khó nói lắm',
    'Thuốc thì… tui… hổng nhớ nữa|Nó cứ… cứ sao sao đó|Hình như… hình như có|Tui bị… bị cái gì ta|Để tui nhớ… ờ… hổng nhớ ra|Chắc… chắc rồi đó|Tui thấy… khó nói lắm',
  ),
  'cut/pause': by(
    'Khoan… để bác…|Chờ… chờ bác tí|Cháu đợi… bác ra cửa…|Ờ… từ từ đã…',
    'Khoan… để tui…|Chờ… chờ tui chút|Con đợi… tui ra cửa…',
    'Khoan… để tui…|Chờ… chờ tui xíu|Con đợi… tui ra cửa cái…',
  ),
  'cut/symptom': by(
    'Lưng bác… hơi mỏi…|Bác hơi… hơi mệt thôi|Đêm qua… bác ngủ… không ngon|Bụng… bụng hơi đầy',
    'Lưng tui… hơi mỏi…|Tui hơi… hơi mệt thôi|Hồi hôm… tui ngủ… nỏ ngon',
    'Lưng tui… hơi mỏi…|Tui hơi… hơi mệt thôi|Hồi hôm… tui ngủ… hổng ngon',
  ),
}

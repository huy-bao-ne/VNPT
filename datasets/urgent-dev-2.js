// Câu dùng để tìm lỗi luật khẩn ở giai đoạn 16.5, được mở ra xem và sửa luật theo. Không phải bộ đánh giá.
// Viết theo nhóm bệnh cảnh nguy hiểm, mỗi nhóm đủ cách nói ba miền. calm là câu dễ báo nhầm đi kèm.
export const URGENT = {
  chest:
    'Vùng trước tim bác cứ bó lại, thở không dám mạnh|Lồng ngực bác như bị ai lấy dây thắt|Chỗ giữa xương ức ran lên, tay trái nhức theo|Ngực bác nặng như đeo đá|Trong lồng ngực cứ thắt từng hồi con ơi|Tui bị ép tim, mồ hôi lạnh đổ ra|Ngực hắn bó chặt lại, tui không chịu thấu|Tức ngực quá, lan lên cổ với hàm|Ngực cứ quặn lên từng chập, toát hết mồ hôi',
  breath:
    'Bác hụt hơi, nói một câu phải nghỉ hai ba lần|Bác không lấy được hơi|Nằm là bác không thở được, phải ngồi dậy mới đỡ|Thở cứ khò khè như kéo bễ, môi tái đi|Tui thở hắt ra, không hít vô được|Hơi thở ngắn ngủn, tui đuối rồi|Thở rít lên từng cơn|Cổ họng bác như bị bóp lại, không có hơi|Ngộp quá con, hổng có hơi để nói|Bác phải há miệng ra mới thở được',
  stroke:
    'Một bên mép bác cứ trễ xuống, nước dãi chảy ra|Tay bác tự nhiên rũ xuống, không điều khiển được|Bác nói mà cái lưỡi nó ríu lại|Nửa người bên phải không còn cảm giác gì|Tự dưng bác đi xiêu vẹo, ngã dúi về một bên|Tay tui cầm chén rớt hoài, không có sức|Miệng một bên hắn xệ xuống rồi|Nói hổng thành câu, người nhà nghe hổng hiểu|Chưn phải kéo lê, nhấc hổng nổi|Mặt bị lệch sang một bên từ sáng|Mắt trái tự nhiên không thấy gì nữa|Nhìn cái gì cũng thành hai, chóng mặt dữ dội, đứng không vững',
  down: 'Bố bác lay mãi mà không nhúc nhích|Bà cụ ngủ li bì, gọi không dậy|Ông ấy mềm nhũn người, mắt đờ ra|Mạ tui nằm lịm đi, kêu không ừ hử|Ổng xỉu rồi, mặt trắng bệch|Bác vừa bị bất tỉnh một lúc, giờ mới tỉnh|Tui té xỉu hồi nãy, tỉnh dậy thấy nằm dưới đất|Thằng nhỏ giật đùng đùng, mắt trợn lên|Con bé lên cơn giật, cắn cả vào lưỡi|Bả nằm co giựt, miệng sùi bọt',
  blood:
    'Đầu bác đập xuống nền nhà, máu chảy không cầm|Bác đi cầu phân đen như nhựa đường|Bác ói ra thứ nước đen như bã cà phê|Bác đi vệ sinh toàn là máu|Tui ho ra cả búng máu tươi|Máu mũi chảy cả tiếng đồng hồ không ngưng|Đứt tay sâu lắm, máu phun ra thành tia|Tui đi tiêu ra máu cục, xây xẩm mặt mày|Té đập đầu xong giờ cứ ói hoài',
  allergy:
    'Uống thuốc vào xong mặt mày sưng húp, khó thở|Môi với mắt bác sưng vù lên sau khi tiêm|Cổ họng nghẹn lại, nổi mẩn khắp người sau viên thuốc mới|Lưỡi tui phù to, nuốt không được|Ăn tôm xong nổi mề đay khắp người, thở không ra|Bị ong đốt, giờ mặt sưng tím, ngộp thở',
  poison:
    'Cháu bác nuốt nhầm cả lọ thuốc ngủ|Bác lỡ uống gấp năm lần thuốc tim|Ba tui uống hết vỉ thuốc hạ áp rồi|Bà nhà tôi uống thuốc trừ sâu|Ổng nốc nguyên chai thuốc, giờ lừ đừ|Tui uống lộn thuốc của bả, uống cả nắm|Thằng bé uống nhầm dầu hỏa',
  head: 'Đầu bác đau dữ dội đột ngột, như có gì nổ trong đầu|Chưa bao giờ bác đau đầu khủng khiếp như thế này, nôn liên tục|Đau đầu kinh khủng, gáy cứng không cúi được|Nhức đầu như muốn vỡ sọ, mắt mờ đi',
  call: 'Gọi cấp cứu ngay cho bác|Cho xe cứu thương đến đây|Ai tới cứu tui với|Đưa tui đi bệnh viện gấp, tui chịu không nổi|Kêu xe chở tui đi cấp cứu liền đi|Tui sắp chết rồi con ơi|Cháu gọi 115 hộ bác',
  other:
    'Người bác lạnh toát, vã mồ hôi, tim đập loạn lên|Bác run lẩy bẩy, vã mồ hôi, người lả đi, đường xuống thấp|Bụng bác cứng như gỗ, đau không chịu nổi|Bác không muốn sống nữa|Tui sốt cao quá, nói sảng, co giật|Đường huyết đo có hai phẩy mấy, tay chân run, mắt hoa',
}
export const CALM =
  'Bác không hụt hơi, leo lên lầu vẫn êm|Đi cầu bình thường, không có máu|Bác uống hết vỉ thuốc rồi, mai phải mua thêm|Con bé nhà bác ngủ li bì vì hôm qua thức khuya|Bác uống đúng một viên thuốc tim như mọi khi|Áo mới mặc chật quá, bó cả ngực|Bác ăn cà phê sữa với bánh mì|Nồi cháo sôi trào cả ra bếp|Mặt trời xế qua một bên rồi con|Tui cầm chén cơm đầy ăn hết luôn|Bác cứng đầu lắm, con cái nói mãi|Cháu bác giật giải nhất cuộc thi|Bác đi tiêu tiền ngoài chợ hết rồi|Cái cổ áo nó bóp chặt khó chịu|Bác thở phào vì con đi thi đậu|Tay bác cầm điện thoại nặng quá mỏi|Hôm nay phân bón lên giá, màu đen|Ông nhà bác nằm xem ti vi, gọi ăn cơm không chịu dậy|Mắt bác đeo kính vào là thấy rõ|Bác nuốt viên thuốc hơi nghẹn chút rồi trôi|Tui uống cả nắm lá xông cho khỏe|Môi khô nứt nẻ vì trời lạnh|Bác nói ngọng từ nhỏ rồi|Cháu bác chạy xe đi lệch sang một bên|Bác chưa bao giờ phải gọi cấp cứu'.split(
    '|',
  )
export const rows = () =>
  Object.entries(URGENT).flatMap(([group, s]) => s.split('|').map((text) => ({ group, text })))

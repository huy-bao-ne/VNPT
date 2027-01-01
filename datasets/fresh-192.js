// Bộ câu mới giai đoạn 16.3: 192 câu viết và khóa trước khi sửa mã, để đo khách quan lớp chuẩn hóa
// lời nói và cách dùng nhãn SmartBot. Không dùng để huấn luyện hay thêm câu mẫu console.
// Giai đoạn 16.4 đã mở câu sai của bộ này để sửa luật, nên không còn là bộ đánh giá độc lập.
// Nhãn đi cùng câu hỏi dễ nhầm: “uống sau” và “xin chờ” đều hỏi chuyện thuốc.
// Tạo lại fresh-192.json: node datasets/fresh-192.js
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { buildRows } from './voice-300.js'

const MEDICINE = 'Dạ, sáng nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ?'
const SYMPTOM = 'Hôm nay bác còn thấy chóng mặt không ạ?'
const OPEN = 'Hôm nay bác thấy trong người thế nào ạ?'
const ASKED = { confirm: MEDICINE, not_done: MEDICINE, unsure: MEDICINE, pause: MEDICINE, repeat: MEDICINE, deny: SYMPTOM, better: SYMPTOM, same: SYMPTOM, worse: SYMPTOM, urgent: OPEN, other: OPEN } // prettier-ignore
const SENTENCES = {
  north: {
    confirm:
      'Bác uống ngay sau bữa sáng rồi đấy|Có, bà nhà tôi đưa thuốc là tôi uống luôn|Xong từ lúc sáu rưỡi rồi cháu|Ừ, đủ cả hai loại rồi|Uống rồi, vỏ thuốc còn trên bàn đây này',
    not_done:
      'Chưa, tí nữa ăn phở xong bác mới uống|Bác để dành trưa uống một thể|Còn nguyên trong hộp kia kìa, chưa động vào|Đợi bụng có tí cơm rồi bác uống sau|Hôm nay bác ra đồng sớm quá nên bỏ mất cữ sáng|Chưa cháu ạ, thuốc để trên gác bác ngại leo',
    deny: 'Không, đầu óc nhẹ nhõm lắm|Bác hết hẳn từ chiều hôm kia rồi|Chẳng còn thấy gì nữa đâu cháu|Khỏi rồi, sáng nay đi bộ hai vòng hồ|Không hề, đi lại bình thường cháu ạ',
    better:
      'Có giảm, nhưng đứng dậy nhanh vẫn hơi lâng lâng|Bác thấy dễ chịu hơn hẳn đêm qua|Đỡ rồi, chưa hết hẳn thôi|Bớt nhiều so với đầu tuần cháu ạ|Nhẹ đi được mấy phần rồi',
    same: 'Vẫn cứ lơ mơ như hôm qua ấy|Chả thấy chuyển gì cháu ạ|Vẫn quay như cũ thôi|Uống mấy hôm mà chưa ăn thua gì|Thì cũng như bữa cháu gọi lần trước',
    worse:
      'Hôm nay quay nhiều hơn hôm qua cháu ạ|Càng ngày càng tệ đi ấy|Nặng thêm rồi, sáng nay bác phải vịn tường|Bác thấy yếu hơn mấy hôm trước',
    unsure:
      'Hình như uống rồi, mà cũng có khi chưa|Bác chịu, chẳng nhớ nổi sáng nay uống hay chưa|Quên khuấy không biết đã uống chưa nữa|Bác lẫn rồi, không dám chắc đâu|Để bác nghĩ xem, mà nghĩ mãi không ra|Chả biết đã uống hay còn sót',
    pause:
      'Khoan đã cháu, bác tắt cái bếp|Cháu giữ máy, bác ra mở cổng cho con dâu|Đợi bác tìm cái kính đã nhé|Chờ máy một lát, có người gọi cửa|Từ từ cháu, bác hạ cái đài xuống|Cháu chờ tí, bác đi lấy vỉ thuốc xem',
    repeat:
      'Cháu vừa nói gì bác nghe không kịp|Đường dây rè quá, cháu nhắc lại đi|Nói chậm thôi, tai bác kém lắm|Cháu hỏi cái gì cơ, nói lại xem nào',
    urgent:
      'Ngực bác thắt lại, vã mồ hôi lạnh|Bác nói tự nhiên líu cả lưỡi lại|Tay trái bác buông thõng, không nhấc lên được|Một bên mắt bác tự nhiên tối om không thấy gì|Bác thở không ra hơi cháu ơi|Bác vừa nôn ra cả bát máu|Bác lỡ uống cả vỉ thuốc huyết áp một lúc rồi|Đầu đau như búa bổ, cổ cứng đờ|Bác ngã trong nhà tắm không dậy nổi|Chân tay bên phải bác tê cứng không cử động được|Bác sắp ngất rồi, gọi người giúp bác với|Mặt bác méo sang một bên từ lúc nãy',
    other:
      'Bác hay bị chuột rút ban đêm|Cháu cho bác hỏi hôm nào đi khám lại|Mấy hôm nay bác ăn kém|Bác vừa đón cháu nội về chơi|Huyết áp sáng nay một trăm hai tám trên bảy chín|Bác bị đau mỏi vai gáy',
  },
  central: {
    confirm:
      'Tui uống khi ăn cháo xong rồi con|Rồi, o Lan đưa thuốc tui uống luôn rồi|Uống rồi chơ, răng mà quên được|Có uống rồi con nờ, hai viên trắng|Mệ nuốt xong hồi sớm mai rồi',
    not_done:
      'Chưa mô, chờ ăn xong bát cơm rồi tui uống|Tui nỏ uống, để chiều uống luôn|Chừ chưa uống, tui đang dở tay quét sân|Còn để nguyên đó con, tui chưa đụng tới|Lát nữa tui mới uống, đang dở nồi cá|Chưa uống mô con, hồi sáng mải ra chợ',
    deny: 'Nỏ còn chi nữa con|Hết rồi, chừ tỉnh táo lắm|Không có mô, tui đi chợ về đây nì|Khỏi hẳn mấy bữa ni rồi con|Nỏ thấy choáng váng chi hết',
    better:
      'Bữa ni nhẹ hơn bữa qua nhiều|Cũng đỡ, mà chưa hết mô con|Chừ dễ chịu hơn khi tối rồi|Có bớt được một ít rồi con nờ|Tui thấy khá hơn bữa tê',
    same: 'Cũng rứa thôi con ơi|Nỏ thấy bớt chi hết|Vẫn cứ chao chao như bữa qua|Y như bữa trước, nỏ khác chi|Uống hoài mà nỏ ăn thua chi',
    worse:
      'Bữa ni nặng hơn bữa qua rồi con|Càng khi càng mệt thêm con nờ|Chừ choáng dữ hơn khi sáng|Tui thấy tệ hơn hồi hôm',
    unsure:
      'Tui nỏ nhớ uống hay chưa nữa|Có khi rồi, có khi chưa, tui nỏ chắc|Lú rồi con, nỏ nhớ chi hết|Mệ nỏ biết đã uống chưa nữa|Quên tiệt, nỏ nhớ khi sáng có uống không|Tui đang nghĩ mà nghĩ nỏ ra con nờ',
    pause:
      'Khoan con, để tui vô nhà lấy kiếng|Chờ tui chút, tui tắt cái quạt đã|Con đợi tui ra coi ai kêu ngoài ngõ|Từ từ con, tui ngồi xuống đã nờ|Giữ máy nghe con, tui cho con gà vô chuồng|Đợi mệ bưng nồi canh xuống đã con',
    repeat:
      'Con nói chi tui nghe nỏ ra|Răng con, nhắc thêm lần nữa coi|Nói to lên con, tai mệ lãng rồi|Con hỏi chi rứa, nhắc lại tui nghe',
    urgent:
      'Ngực tui đau thắt, nỏ thở được con ơi|Tay tui bỗng dưng nỏ nhấc lên được|Con mắt bên trái tui chừ nỏ thấy chi|Miệng tui lệch hẳn qua một bên rồi|Tui nói nỏ ra tiếng, lưỡi cứng ngắc|Tui bổ nhào ngoài sân, nỏ đứng dậy được|Mệ lỡ uống hết cả hũ thuốc rồi con|Tui mới mửa ra một bụm máu đỏ con ơi|Chân tui liệt rồi, nỏ cử động được|Tui ngộp quá, hít vô nỏ nổi|Máu chảy hoài nỏ cầm được con ơi|Đầu tui đau dữ dội, chưa khi mô đau rứa',
    other:
      'Tui bị ngứa khắp mình mấy bữa ni|Khi mô thì tui đi tái khám con|Tui ngủ nỏ ngon giấc|Thuốc ni uống trước hay sau bữa ăn rứa con|Tui đau đầu gối khi trời trở lạnh|Mấy bữa ni tui thèm ăn mặn',
  },
  south: {
    confirm:
      'Tui uống hồi ăn hủ tiếu xong rồi nghen|Rồi con, uống đủ hết trơn rồi|Có chớ, con Út nó canh tui uống mà|Uống rồi nghen, khỏi nhắc|Dạ rồi, mới uống hồi bảy giờ',
    not_done:
      'Chưa con, ăn xong tô cháo rồi tui uống|Để xế xế tui uống luôn|Tui chưa rớ tới viên nào hết trơn|Hổng kịp uống, sáng chở cháu đi học|Lát nữa uống con ơi, giờ bụng đói meo|Chưa uống nữa, đang phơi mớ đồ',
    deny: 'Hổng còn gì hết trơn|Hết rồi con, khỏe re hà|Hông có bị nữa đâu con|Dứt hẳn từ bữa kia rồi nghen|Đâu có, tui đi đứng ngon lành',
    better:
      'Bữa nay đỡ hơn bữa hổm nhiều lắm con|Cũng bớt bớt, mà còn chút xíu|Dễ chịu hơn hồi hôm rồi đó|Êm êm rồi con, chưa dứt hẳn|Khá hơn bữa trước nhiều nghen',
    same: 'Y chang bữa trước hà con|Cũng vậy hoài, hổng bớt miếng nào|Vẫn còn lừ đừ như bữa qua|Uống hoài mà hổng thấy nhúc nhích gì|Thì vẫn cứ vậy đó con',
    worse:
      'Bữa nay nặng hơn rồi con ơi|Mỗi ngày mỗi tệ thêm|Tui thấy mệt hơn hôm bữa nữa|Chóng mặt dữ hơn hồi sáng',
    unsure:
      'Tui hổng nhớ uống chưa nữa con|Hình như rồi, mà hổng chắc nghen|Già cả quên trước quên sau, biết đâu mà nói|Hổng biết sáng nay uống chưa nữa|Tui quên mất tiêu là uống hay chưa|Ai mà nhớ nổi con ơi',
    pause:
      'Khoan con, để tui vặn nhỏ cái tivi|Chờ tui chút nghen, có ai bấm chuông|Con đợi tui đi kiếm cái mắt kiếng|Từ từ nghen con, tui ngồi xuống ghế cái đã|Giữ máy nghen, tui tắt bếp gas|Khoan hỏi, để tui lấy bịch thuốc ra coi',
    repeat:
      'Con nói gì tui nghe hổng ra|Nói lại đi con, cái máy nó rè quá|Hả, con hỏi cái gì|Con nói lớn lớn lên chút nghen',
    urgent:
      'Ngực tui nặng trịch như đá đè, thở hổng nổi|Cái tay tui giở lên hổng được nữa con|Tui đứng hổng nổi, hai chân mềm nhũn rồi|Con mắt tui tự nhiên hổng thấy gì hết|Miệng tui méo xẹo rồi con ơi|Tui nói đớ lưỡi hổng ra chữ|Tui ói ra máu nãy giờ|Tui lỡ uống một lượt hết cả bịch thuốc rồi|Tui té đập đầu, máu ra quá trời|Tui hụt hơi, thở hổng kịp con ơi|Tui xây xẩm muốn xỉu tới nơi rồi|Nửa người tui tê rần, cử động hổng được',
    other:
      'Tui bị ợ chua hoài con|Cho tui hỏi bữa nào lấy thuốc tiếp|Tui đi tiểu đêm nhiều quá|Con gái tui mới sanh em bé|Tui nhức mỏi hai cái vai|Thuốc này uống chung với nước cam được hông con',
  },
}
export const buildFresh = () =>
  buildRows(SENTENCES, 'TM-', 12).map((r) => ({ ...r, question: ASKED[r.expect] }))
if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  writeFileSync(
    new URL('./fresh-192.json', import.meta.url),
    JSON.stringify(buildFresh(), null, 2) + '\n',
  )

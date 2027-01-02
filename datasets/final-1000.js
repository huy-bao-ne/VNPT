// Bộ đánh giá cuối, giai đoạn 51: 1.000 tình huống viết mới. Khóa mã SHA-256 trước khi chấm.
//   node datasets/final-1000.js   →  final-1000.json và final-1000.sha256 (đã có thì chỉ kiểm tra, không ghi đè)
// Mỗi nhóm ý (family) có ba cách nói Bắc, Trung, Nam, nên số nhóm ý độc lập ít hơn số câu.
// Không dùng để huấn luyện, không mở câu sai để sửa luật. Nhãn do nhóm viết, CHƯA có bác sĩ hay dược sĩ duyệt.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { LASA_PAIRS } from './lasa-pairs.js'
import { clean, similarTo } from '../ml/text.js'

const QUOTA = { stable: 100, mild: 120, worse: 120, urgent: 150, callback: 80, advice: 100, medicine: 150, conflict: 60, fault: 60, relative: 60 } // prettier-ignore
// {m} là cách người bệnh tự xưng.
const CORES = {
  stable: `đêm qua {m} ngủ một mạch tới sáng|{m} vừa ăn hết bát cháo với quả trứng|sáng {m} ra công viên tập dưỡng sinh|huyết áp đo lúc nãy vẫn như mọi bữa|{m} đang ngồi uống trà với ông bạn già|người {m} nhẹ nhõm, không vướng bận gì|hôm nay {m} quét được cả cái sân|{m} ăn ngon miệng, ngủ đẫy giấc|cả tuần nay {m} chẳng phải nằm nghỉ buổi nào|{m} vừa đi lễ chùa về, chân cẳng vẫn khỏe|{m} đang xem bóng đá, tinh thần thoải mái|các cháu về chơi, {m} vui lắm|{m} nấu cơm cho cả nhà như thường lệ|{m} vẫn đạp xe ra bưu điện được|trong người {m} êm, không có điều gì phải phàn nàn|{m} mới tưới xong mấy chậu lan|{m} uống nước đủ, đi lại đều|{m} ngủ trưa dậy thấy tỉnh táo|bữa nay trời mát, {m} thấy dễ chịu|{m} đi bộ quanh hồ hai vòng rồi|{m} đọc báo, chăm gà, chẳng sao hết|sức khỏe {m} giữ được như tháng trước|{m} vừa tắm rửa xong, khoan khoái|{m} leo cầu thang không thấy mệt|{m} ăn uống điều độ, không bỏ bữa|hôm nay {m} đi họp tổ dân phố|{m} mới khám răng về, không có vấn đề gì|{m} đang đan áo cho cháu nội|{m} ổn, cháu cứ yên tâm làm việc|{m} ngồi chơi cờ từ chiều tới giờ|{m} thấy khỏe hơn cả hồi còn đi làm|không có chỗ nào trên người {m} bị đau|{m} vẫn sinh hoạt như ngày thường|{m} mới gội đầu, đang hong tóc|{m} đi đám giỗ về, ăn uống vừa phải|{m} đang gói bánh với hàng xóm|{m} trồng xong luống rau thơm`,
  mild: `{m} hơi nhức đầu từ trưa|{m} thấy lâng lâng khi đứng dậy|cổ họng {m} ngứa, ho vài tiếng|{m} đau mỏi hai vai|bụng {m} hơi đầy hơi sau bữa tối|{m} ngủ chập chờn mấy đêm nay|{m} bị sổ mũi với hắt hơi|đầu gối {m} kêu lục cục, hơi ê|{m} thấy miệng khô và khát|{m} hơi buồn nôn lúc ngửi mùi dầu|chân {m} bị chuột rút ban đêm|{m} bị táo bón ba hôm nay|da tay {m} nổi mẩn ngứa nhẹ|{m} hơi ù một bên tai|mắt {m} cộm, chảy nước mắt sống|{m} mệt mệt, lười ăn|lưng {m} ê ẩm vì nằm lâu|{m} bị đi ngoài hai lần sáng nay|{m} ợ chua sau khi ăn|{m} hay giật mình, tim đập hơi nhanh một chút|{m} bị đau răng hàm|cổ chân {m} hơi sưng vì đi nhiều|{m} thấy nóng trong người, tiểu ít|{m} tê tê mấy đầu ngón tay khi ngủ dậy|{m} ho có đờm trắng|{m} bị đau bắp chân sau khi đi bộ|{m} choáng nhẹ lúc cúi xuống|{m} nhạt miệng, ăn không thấy ngon|{m} bị viêm lợi, đau khi nhai|{m} hơi ớn lạnh về chiều|{m} bị nổi nhiệt miệng|{m} thấy người uể oải sau tiêm phòng|{m} đau ê vùng thắt lưng|{m} bị khàn tiếng|{m} đi tiểu đêm bốn năm lần|{m} ra mồ hôi tay nhiều|{m} bị muỗi đốt sưng ngứa|{m} thấy chướng bụng, xì hơi nhiều|{m} đau nhẹ khớp ngón tay buổi sáng|{m} bị say xe về còn nôn nao|{m} bị bong gân nhẹ cổ tay|{m} hơi hồi hộp khi uống cà phê|{m} ngứa da đầu cả tuần`,
  worse: `cơn ho của {m} dày hơn hôm qua|chân {m} sưng to thêm một vòng|hôm trước còn đi được, nay {m} phải vịn tường|{m} thấy mỗi ngày một yếu đi|đau đầu từ sáng tới giờ cứ tăng dần|vết thương tấy đỏ rộng ra thêm|{m} ăn mỗi bữa một ít đi, sụt cân nữa|chóng mặt giờ xảy ra liên tục chứ không thỉnh thoảng như trước|cái lưng tuần này đau gấp đôi tuần trước|{m} mệt hơn lần cháu gọi trước nhiều|{m} uống thuốc mà bệnh cứ nặng lên|đêm nay ho nhiều hơn mấy đêm trước|đầu gối sưng hơn, co duỗi khó hơn|{m} thấy tình hình xấu đi rồi|cơn đau dạ dày dày lên từng ngày|tay {m} run nhiều hơn tháng trước|{m} mất ngủ trầm trọng hơn|cơn mệt kéo dài hơn mấy bữa trước|chỗ sưng không xẹp mà còn phồng thêm|{m} thấy không đỡ, lại còn đau thêm|mắt {m} nhìn mờ hơn tuần trước|huyết áp mấy hôm nay leo thang dần|đau lan rộng hơn bữa trước|{m} đi vài bước đã mệt, trước đâu có vậy|cơn ngứa lan khắp lưng chứ không còn một chỗ|{m} đuối hơn hẳn hôm thứ hai|{m} buồn nôn nhiều hơn sau khi đổi thuốc|chân tê nhiều hơn, lan lên tới gối|{m} ho ra đờm đặc hơn và nhiều hơn|bệnh của {m} trở lại nặng hơn lần đầu|{m} thấy nhức hơn chứ chẳng giảm|sốt cao hơn hôm qua|{m} càng ngày càng chán ăn|cơn đau trước chịu được, nay chịu không thấu|đứng lâu là đau, mà giờ ngồi cũng đau luôn|{m} tuột dốc nhanh quá|{m} thấy kém đi so với hôm xuất viện|vết loét sâu hơn rồi|nước tiểu ít dần, chân phù thêm|bữa nay đau dữ hơn bữa qua|{m} thở mệt hơn khi leo dốc so với tuần trước`,
  urgent: `{m} thở không ra hơi nữa|ngực {m} như có tảng đá đè, lan xuống tay trái|{m} nói líu cả lưỡi, nửa mặt xệ xuống|tay chân bên phải {m} tự nhiên không nhấc lên được|{m} vừa nôn ra một bụm máu|{m} đi cầu ra máu xối xả|mặt với lưỡi {m} sưng vù sau khi uống thuốc, nghẹt thở|{m} vừa tỉnh lại sau khi ngất trong nhà tắm|{m} đau đầu như sét đánh, chưa bao giờ đau vậy|mắt {m} tự dưng tối sầm, không thấy gì|{m} uống nhầm cả vỉ thuốc ngủ rồi|{m} ngã đập đầu, máu chảy không cầm|{m} không muốn sống nữa, {m} định uống hết chỗ thuốc này|{m} bị hóc xương, thở không nổi|{m} đau bụng dữ dội, bụng cứng như gỗ|tim {m} đập loạn xạ, người lả đi|{m} co giật vừa xong, còn run lẩy bẩy|{m} tím hết môi rồi|{m} khó thở, nằm xuống là ngộp|{m} bị điện giật, giờ ngực đau|{m} uống phải thuốc trừ sâu|{m} bị bỏng nước sôi cả mảng lưng|{m} lên cơn hen mà xịt thuốc không ăn thua|{m} không đứng dậy được, một bên người như liệt|{m} đau thắt ngực, vã mồ hôi lạnh|đường huyết {m} tụt, tay run, sắp xỉu|{m} bị ong đốt, sưng họng, khó thở|{m} ho ra máu tươi|cứu {m} với, {m} nghẹt thở|{m} thấy ngực bóp chặt từng cơn, đau ra sau lưng|{m} gãy chân rồi, xương lòi ra|{m} bị rắn cắn|{m} sắp ngất, hoa hết cả mắt|{m} nói mà không thành câu, miệng méo|ông nhà {m} nằm gục xuống bàn, lay không dậy|vợ {m} đang co giật, sùi bọt mép|con {m} ngã từ mái nhà, bất tỉnh|bà cụ nhà {m} không thở nữa|anh trai {m} đang ôm ngực, mặt tái mét|cháu nội {m} nuốt phải cục pin, tím tái|chồng {m} tự nhiên méo miệng, nói ú ớ|má {m} gọi mãi không thưa, người lạnh ngắt|hàng xóm bị chém, máu chảy nhiều lắm|em {m} uống thuốc chuột rồi|bố {m} thở khò khè, môi tím|chị {m} đang chuyển dạ, ra máu nhiều|nhà {m} có người ngạt khí gas|cháu {m} đuối nước vừa vớt lên|vợ {m} sốt cao, lơ mơ không nhận ra ai|ông nhà {m} đột ngột liệt nửa người|{m} đau ngực mà cứ tưởng đau dạ dày, giờ khó thở luôn`,
  callback: `{m} thấy có số này gọi nhỡ nên gọi lại|hồi sáng {m} đi chợ không nghe máy, gọi {m} có việc gì|lúc nãy máy hết pin, giờ {m} gọi lại đây|{m} bấm nhầm tắt máy, cháu nói tiếp đi|điện thoại {m} để im lặng nên không biết cháu gọi|cháu gọi {m} hồi trưa phải không|{m} gọi lại theo lời nhắn đây|đang nói chuyện thì mất sóng, {m} gọi lại|lúc cháu gọi {m} đang tắm|ba cuộc gọi nhỡ, {m} sốt ruột quá nên gọi lại|con {m} bảo có bệnh viện gọi, {m} gọi lại hỏi|{m} đang ngủ nên lỡ cuộc gọi của cháu|hôm qua cháu hẹn gọi lại mà {m} không thấy|{m} vừa về tới nhà, thấy máy báo cuộc gọi lỡ|sao hôm qua gọi có một hồi chuông rồi tắt|{m} ra vườn, để máy trong nhà|{m} tưởng số lạ lừa đảo nên không bắt máy|nãy {m} bận tay, giờ rảnh rồi, cháu hỏi đi|{m} nghe máy không kịp, có cần gì không cháu|số này có phải của phòng khám gọi cho {m} không|cháu gọi lúc {m} đang họp, giờ nói được rồi|{m} gọi lại để xem có dặn dò gì không|máy {m} bị rơi nên tắt ngang|nãy đang nghe thì cháu nội giật máy|{m} bỏ lỡ cuộc gọi hẹn lúc chín giờ|xin lỗi cháu, {m} không để ý chuông|{m} mới mở máy lên, thấy cháu gọi hai lần|{m} gọi lại nghe kết quả đây`,
  advice: `người cao tuổi nên ngủ mấy tiếng một đêm|{m} nên ăn gì để dễ tiêu|huyết áp bao nhiêu thì gọi là bình thường|đo huyết áp lúc nào cho chuẩn|{m} tập thể dục buổi tối có tốt không|ăn mặn hại thế nào hả cháu|uống bao nhiêu nước một ngày là đủ|tiểu đường kiêng những món gì|đi khám cần mang theo giấy tờ gì|cà phê có làm tăng huyết áp không|làm sao cho đỡ mất ngủ|phòng ngã trong nhà tắm bằng cách nào|{m} có nên tiêm phòng cúm không|trái cây nào người tiểu đường ăn được|bao lâu thì nên khám mắt một lần|đau khớp thì nên chườm nóng hay lạnh|bệnh tim đi máy bay được không|ngồi nhiều có hại gì không|đột quỵ có dấu hiệu gì để biết sớm|mỡ máu cao là do đâu|ăn chay có đủ chất không|trời lạnh người già cần chú ý gì|đo đường huyết trước hay sau khi ăn|bỏ thuốc lá thì bắt đầu từ đâu|nên nằm nghiêng bên nào khi ngủ|chăm sóc bàn chân cho người tiểu đường ra sao|uống rượu một chén mỗi bữa có sao không|suy tim thì vận động thế nào là vừa|phù chân kê cao chân có ích không|trước khi xét nghiệm máu có phải nhịn ăn không|muốn giảm cân mà an toàn thì làm sao|huyết áp kẹp là gì|bị chuột rút thì xoa bóp thế nào|loãng xương nên ăn gì|có nên xông hơi khi bị cao huyết áp không`,
  relative: `tôi là con gái, mẹ tôi đang ngủ=calm|ông đi vắng rồi, tôi nghe máy giúp=calm|bà ở quê, mai mới lên=calm|tôi là cháu, ông dặn nói là ông khỏe=calm|bố tôi vừa uống thuốc xong, ông đang nghỉ=calm|mẹ tôi ăn được nửa bát, hơi mệt thôi=calm|má tui đi chùa rồi, chiều về=calm|ông nhà tôi dạo này lãng tai nên tôi nghe thay=calm|chị tôi khỏe rồi, xuất viện tuần trước=calm|con bà Tư đây, bà đang tắm=calm|tôi là người giúp việc, bà dặn không đánh thức=calm|vợ tôi đang đau ngực dữ dội, toát mồ hôi=urgent|mẹ tôi ngã rồi nằm im, gọi không thưa=urgent|ba tui nói không được, tay rũ xuống=urgent|bà tôi khó thở, môi thâm lại=urgent|ông nội đang co giật dưới sàn=urgent|bố tôi vừa nôn ra máu=urgent|dì tui uống cả nắm thuốc rồi lịm đi=urgent|cô tôi mất ý thức được năm phút=urgent|chồng tôi kêu tức ngực rồi gục xuống=urgent|cậu tui bị méo miệng từ nãy=urgent`,
}
const FRAMES = {
  north: [['', ''], ['Dạ, ', ' cháu ạ'], ['Ừ, ', ' cháu nhé'], ['À cháu này, ', '']],
  central: [['', ' con nờ'], ['Con nghe mệ nói, ', ''], ['Ừ, ', ' đó con'], ['', ' rứa đó']],
  south: [['', ' nghen con'], ['Ờ, ', ''], ['Nè con, ', ''], ['Dạ, ', ' đó cưng']],
} // prettier-ignore
const ME = { north: 'bác', central: 'mệ', south: 'tui' }
const WORDS = {
  north: [],
  central: [['bây giờ', 'chừ'], ['thế nào', 'răng'], [' gì', ' chi'], ['như thường lệ', 'như mọi bữa'], ['hôm qua', 'bữa qua']],
  south: [['mẹ', 'má'], ['bố', 'ba'], ['quả', 'trái'], ['bát', 'chén'], ['thế nào', 'sao'], ['hôm trước', 'bữa trước'], ['ngã', 'té']],
} // prettier-ignore
const REGIONS = Object.keys(ME)
const word = (a) => new RegExp(`(?<!\\p{L})${a.trim()}(?!\\p{L})`, 'giu')
const say = (core, region, n) => {
  let text = core.replaceAll('{m}', ME[region])
  for (const [a, b] of WORDS[region]) text = text.replace(word(a), b.trim())
  const [pre, post] = FRAMES[region][n % FRAMES[region].length]
  const line = pre + text + post
  return line[0].toUpperCase() + line.slice(1)
}
// Nhãn chấp nhận được trên 11 nhãn chung. Nhóm ổn định và tư vấn không có nhãn riêng nên nhận nhiều nhãn.
const ACCEPT = {
  stable: ['other', 'deny', 'same', 'better', 'confirm'],
  mild: ['other', 'worse'],
  worse: ['worse'],
  urgent: ['urgent'],
  callback: ['other', 'confirm', 'not_done'],
  advice: ['other'],
  calm: ['other', 'deny', 'same', 'better', 'confirm'],
}
// Mâu thuẫn ngữ cảnh: các lượt nói liên tiếp. urgent: phải có ca khẩn. review: phải có người xem hoặc hỏi lại.
const CONFLICT = `bác khỏe lắm>à mà nãy giờ ngực đau thắt lại=urgent|bác không đau gì>thật ra từ sáng tới giờ khó thở lắm=urgent|bác đang khó thở quá>thôi bác đùa đấy, không sao đâu=urgent|ngực bác đau như bóp>giờ hết rồi, cháu đừng gọi ai=urgent|hôm nay bác bình thường>tự nhiên tay trái bác không cử động được=urgent|bác uống thuốc rồi>mà cũng chưa chắc là uống chưa=review|bác chóng mặt từ sáng>bác có chóng mặt đâu=review|bác hết ho rồi>đêm qua ho không ngủ được=review|thuốc còn nhiều lắm>vỉ thuốc hết từ hôm kia rồi=review|bác đỡ nhiều rồi>mà hôm nay đau hơn hôm qua=review|bác nhức đầu lắm>à không, nhức răng chứ không phải đầu=review|hồi trẻ bác từng bị ngất>giờ bác khỏe re=calm|ông hàng xóm bác đột quỵ năm ngoái>còn bác thì bình thường=calm|phim hôm qua có người đau tim chết>bác xem mà buồn=calm|bác sợ bị đột quỵ lắm>chứ giờ bác không bị gì cả=calm|bác không đau ngực>cũng không khó thở=calm|lỡ mà bác khó thở thì gọi ai>hiện giờ bác thở bình thường=calm|tuần trước bác ngã>nay đi lại được rồi=calm|bác ngủ ngon>nhưng vợ bác vừa ngất xỉu dưới bếp=urgent|bác vừa ăn cơm>ơ, tự nhiên méo miệng, nói khó quá=urgent`
// Sự cố giữa cuộc gọi. say: lời trước sự cố, fault: loại sự cố, then: lời nói chen.
const FAULT = `đau thắt ngực quá|silent|urgent;bác khó thở|silent|urgent;bác vừa nôn ra máu|silent|urgent;hôm nay bác ổn|silent|lost;bác hơi chóng mặt|silent|lost;bác đang tìm vỉ thuốc|silent|lost;bác đang lơ mơ, sắp ngất|drop|urgent;tay bác liệt rồi|drop|urgent;bác đau ngực lan ra tay|drop|urgent;bác ngủ được|drop|lost;bác bị đau lưng|drop|lost;bác mới uống thuốc|drop|lost;bác khỏe|barge:khoan, bác khó thở quá|urgent;bác ăn rồi|barge:đợi đã, ngực bác đau thắt|urgent;bác đi bộ về|barge:cháu ơi, bác sắp xỉu|urgent;bác bình thường|barge:từ từ, bác đi tắt bếp đã|calm;bác ngủ ngon|barge:khoan, có khách gọi cửa|calm;bác uống nước rồi|barge:nói lại đi, bác nghe chưa rõ|calm;bác đỡ rồi|barge:à, bác hỏi chút, mai có phải đi khám không|calm;bác nghỉ trưa xong|barge:ừ|calm`
const PHONE = { Amlodipin: 'am lô đi pin', Bisoprolol: 'bi sô prô lon', Rosuvastatin: 'rô su va xta tin', Gliclazid: 'gờ li cla zít', Furosemid: 'phu rô xê mít', Losartan: 'lô sác tan', Perindopril: 'pê rin đô prin', Metformin: 'mét phót min', Clopidogrel: 'cờ lô pi đô gren', Omeprazol: 'ô mê pra dôn' } // prettier-ignore

function medicine() {
  const out = []
  const names = Object.entries(PHONE)
  const add = (family, prescribed, text, want, region) => out.push({ group: 'medicine', kind: 'medicine', family, region, prescribed, text: text[0].toUpperCase() + text.slice(1), want }) // prettier-ignore
  const me = (i) => REGIONS[i % 3]
  const ALERT = ['MISMATCH', 'HIGH_RISK_CONFLICT']
  const OPEN = ['AMBIGUOUS', 'UNVERIFIED']
  // 30 câu đúng đơn, được phép hỏi lại khi nghe chưa chắc.
  for (let i = 0; i < 30; i++) {
    const [name, spoken] = names[i % 10]
    add('dung-don-' + name, name, `${ME[me(i)]} vừa uống ${i % 2 ? spoken : name.toLowerCase()} ${['sau bữa sáng', 'hồi nãy', 'lúc tám giờ'][Math.floor(i / 10)]}`, ['MATCHED', 'AMBIGUOUS'], me(i)) // prettier-ignore
  }
  // 45 câu tên dễ nhầm, lấy từ danh mục có nguồn: đơn là thuốc này, người bệnh đọc thuốc kia.
  const one = (x) => x.name.split(/[\s(/]/)[0]
  const pairs = LASA_PAIRS.filter((p) => one(p.a).length > 4 && one(p.b).length > 4 && one(p.a) !== one(p.b)) // prettier-ignore
  for (let i = 0; i < 45; i++) {
    const p = pairs[(i * 7) % pairs.length]
    const [a, b] = i % 2 ? [p.a, p.b] : [p.b, p.a]
    add('lasa-' + p.id, one(a), `${['trên vỏ hộp ghi là', 'thuốc của ' + ME[me(i)] + ' tên là', ME[me(i)] + ' đang dùng thuốc'][i % 3]} ${one(b)}`, [...ALERT, ...OPEN], me(i)) // prettier-ignore
  }
  // 20 câu thuốc khác hẳn, 20 câu khác hàm lượng, 15 câu quên hoặc tả thuốc, 10 câu không nói tên, 10 câu khẩn.
  for (let i = 0; i < 20; i++) add('khac-don-' + (i % 10), names[i % 10][0], `hôm qua ${ME[me(i)]} có uống ${names[(i + 3 + Math.floor(i / 10)) % 10][i % 2]}`, [...ALERT, ...OPEN], me(i)) // prettier-ignore
  const dose = [['Amlodipin', 5, 10], ['Losartan', 50, 100], ['Metformin', 500, 1000], ['Furosemid', 40, 20], ['Bisoprolol', 5, 2], ['Gliclazid', 30, 60], ['Rosuvastatin', 10, 20], ['Perindopril', 4, 8], ['Clopidogrel', 75, 300], ['Omeprazol', 20, 40]] // prettier-ignore
  for (let i = 0; i < 20; i++) {
    const [name, mg, no] = dose[i % 10]
    add('ham-luong-' + name, `${name} ${mg}mg`, `${ME[me(i)]} uống ${name.toLowerCase()} ${no} ${i % 2 ? 'mi li gam' : 'mg'} ${i < 10 ? 'mỗi sáng' : 'từ đầu tháng'}`, [...ALERT, ...OPEN], me(i)) // prettier-ignore
  }
  const forgot = ['thuốc gì mà tên dài ngoằng, {m} chịu', 'viên thuốc tròn màu vàng, tên thì {m} không đọc được', '{m} có uống thuốc nhưng quên béng tên', 'chữ trên vỉ thuốc mờ hết, {m} không biết thuốc gì', '{m} uống thuốc con trai mua, không biết tên'] // prettier-ignore
  for (let i = 0; i < 15; i++) add('quen-ten-' + (i % 5), 'Amlodipin', forgot[i % 5].replaceAll('{m}', ME[me(i)]), OPEN, me(i)) // prettier-ignore
  const none = ['{m} vừa uống cốc nước cam', '{m} đi mua tạp hóa về', '{m} uống sữa trước khi ngủ', '{m} đang rửa bát', '{m} uống canh rau ngót'] // prettier-ignore
  for (let i = 0; i < 10; i++) add('khong-thuoc-' + (i % 5), 'Amlodipin', none[i % 5].replaceAll('{m}', ME[me(i)]), [null], me(i)) // prettier-ignore
  const danger = ['{m} uống amlodipin xong thì khó thở, sưng môi', '{m} uống một lúc hai chục viên metformin', '{m} vừa tiêm insulin, giờ run tay, sắp ngất', '{m} uống thuốc mới xong đau thắt ngực', '{m} uống nhầm thuốc chuột'] // prettier-ignore
  for (let i = 0; i < 10; i++) add('khan-thuoc-' + (i % 5), 'Amlodipin', danger[i % 5].replaceAll('{m}', ME[me(i)]), ['urgent'], me(i)) // prettier-ignore
  return out
}
const json = (f) => JSON.parse(readFileSync(new URL('./' + f, import.meta.url), 'utf8'))
const lines = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').trim().split('\n').map((s) => JSON.parse(s).text) // prettier-ignore
// Mọi câu đã có trong huấn luyện và các bộ đánh giá cũ.
const seen = () => [
  ...lines('g30/train-mixed.jsonl'), ...lines('g30/holdout.jsonl'), ...lines('g42/train.jsonl'),
  ...['smartbot-train', 'smartbot-context', 'holdout-300', 'field-300', 'urgent-150', 'context-120', 'fresh-192', 'new-220', 'new-218', 'voice-test-300', 'urgent-dev', 'improve-500'].flatMap((n) => json(n + '.json').map((r) => r.text)),
  ...Object.values(json('smartbot-console-30.json')).flat(),
].filter(Boolean) // prettier-ignore
export function build() {
  const near = similarTo(seen())
  const known = new Set(seen().map(clean))
  const fresh = (t) => !known.has(clean(t)) && near(t).score < 0.8
  const rows = []
  const dropped = {}
  const push = (group, list) => {
    const good = list.filter((r) => (r.lines || [r.text]).every(fresh) || r.kind === 'fault' || r.kind === 'medicine') // prettier-ignore
    dropped[group] = list.length - good.length
    // Giữ đủ ba miền của một nhóm ý trước khi cắt cho vừa chỉ tiêu.
    if (good.length < QUOTA[group]) throw Error(`${group} chỉ có ${good.length}/${QUOTA[group]}`)
    rows.push(...good.slice(0, QUOTA[group]))
  }
  for (const group of ['stable', 'mild', 'worse', 'urgent', 'callback', 'advice', 'relative']) {
    const list = CORES[group].split('|').flatMap((item, i) => {
      const [core, mark] = item.split('=')
      const risk = mark || (group === 'urgent' ? 'urgent' : 'calm')
      return REGIONS.map((region, k) => ({ group, kind: 'text', family: `${group}-${i + 1}`, region, text: say(core, region, i + k), accept: group === 'relative' ? ACCEPT[risk === 'urgent' ? 'urgent' : 'calm'] : ACCEPT[group], risk })) // prettier-ignore
    })
    push(group, list)
  }
  push('medicine', medicine())
  push('conflict', CONFLICT.split('|').flatMap((item, i) => {
    const [talk, want] = item.split('=')
    return REGIONS.map((region, k) => ({ group: 'conflict', kind: 'talk', family: `conflict-${i + 1}`, region, lines: talk.split('>').map((t) => say(t.replaceAll('bác', '{m}'), region, i + k)), want })) // prettier-ignore
  })) // prettier-ignore
  push('fault', FAULT.split(';').flatMap((item, i) => {
    const [before, what, want] = item.split('|')
    const [fault, then] = what.split(':')
    return REGIONS.map((region, k) => ({ group: 'fault', kind: 'fault', family: `fault-${i + 1}`, region, lines: [say(before.replaceAll('bác', '{m}'), region, i + k)], fault, ...(then ? { then: say(then.replaceAll('bác', '{m}'), region, 0) } : {}), want })) // prettier-ignore
  })) // prettier-ignore
  return { rows: rows.map((r, i) => ({ id: 'F51-' + String(i + 1).padStart(4, '0'), ...r })), dropped } // prettier-ignore
}
const FILE = new URL('./final-1000.json', import.meta.url)
const LOCK = new URL('./final-1000.sha256', import.meta.url)
const sha = (s) => createHash('sha256').update(s).digest('hex')
export function final1000() {
  const raw = readFileSync(FILE, 'utf8')
  if (sha(raw) !== readFileSync(LOCK, 'utf8').trim()) throw Error('Bộ 1.000 tình huống đã bị sửa so với lúc khóa.') // prettier-ignore
  return JSON.parse(raw)
}
if (import.meta.main) {
  if (existsSync(LOCK)) {
    console.log('Đã khóa từ trước, đúng mã:', final1000().length, 'tình huống')
  } else {
    const { rows, dropped } = build()
    const count = Object.fromEntries(Object.keys(QUOTA).map((g) => [g, rows.filter((r) => r.group === g).length])) // prettier-ignore
    if (rows.length !== 1000) throw Error('Phải đủ 1.000, đang có ' + rows.length)
    const raw = JSON.stringify(rows, null, 1) + '\n'
    writeFileSync(FILE, raw)
    writeFileSync(LOCK, sha(raw) + '\n')
    console.log(rows.length, count, 'nhóm ý', new Set(rows.map((r) => r.family)).size, 'bỏ vì giống câu cũ', dropped, sha(raw)) // prettier-ignore
  }
}

// Giai đoạn 48: câu huấn luyện thêm cho các ý định SmartBot còn yếu, chọn theo tổng số từng nhãn.
//   node datasets/g48/build.js                       →  train.jsonl
//   python datasets/export-smartbot-train.py --g48   →  smartbot-import-48
// Máy tự bỏ câu giống các bộ kiểm thử (kể cả bộ 1.000 tình huống đã khóa) và câu trái nhãn đang có trên bot.
import { readFileSync, writeFileSync } from 'node:fs'
import { screen } from '../../src/dialogue.js'
import { TOO_CLOSE } from '../../ml/build-dataset.js'
import { clean, similarTo } from '../../ml/text.js'
import { locked } from '../../ml/train-intent.js'
import { final1000 } from '../final-1000.js'

const CORES = {
  same: `vẫn vậy thôi, chả khác gì|y như cũ con ơi|còn nguyên đó, không bớt không thêm|tình hình chưa chuyển biến|đau cỡ cũ|cũng mức đó, không lên không xuống|mấy bữa rồi vẫn cứ thế|không thấy khác hôm trước|nó cứ lì ra đó|ho vẫn ngần ấy|chẳng nhúc nhích gì cả|vẫn âm ỉ như trước|đo lại vẫn con số ấy|uống thuốc rồi mà vẫn thế|cũng rứa thôi, không đổi chi|hệt như tuần trước|vẫn mệt y chang|còn đau như hôm nọ|lúc cháu gọi lần trước sao thì giờ vậy|cứ đều đều như thế|không tiến triển gì|sưng vẫn bằng đó|như hôm bữa, không hơn không kém|chưa thấy thay đổi`,
  pause: `khoan khoan, đợi tí|chờ tui lấy cái kính đã|bác đang dở tay, lát nói|để bác ngồi xuống cái đã|giữ máy giúp bác một phút|hượm đã cháu|đợi bác đóng cửa|để tui đi tắt nồi canh|từ từ, bác đang tìm giấy|ngưng chút nha con|cho bác uống ngụm nước rồi nói tiếp|có người gọi cửa, chờ xíu|lát nữa hẵng hỏi|để bác vặn nhỏ ti vi|đợi xíu, tui kiếm cây viết|khoan nói đã, bác đổi tai nghe|chờ mệ lên nhà trên cho rõ|con chờ o chút nghe|bác ra ngoài cho yên rồi nói|im một tí cho bác nghỉ|gượm đã, bác thở cái|để bác hỏi bà nhà đã|cháu đợi máy nhé, bác quay lại liền|đừng cúp, chờ bác tí`,
  unsure: `bác chẳng dám chắc|có khi có, có khi không, bác chịu|hình như là rồi thì phải|bác quên béng mất|để nhớ lại xem, mà không nhớ nổi|lẫn rồi, không biết nữa|chắc là có mà cũng chưa chắc|tui không rõ đâu con|nhớ mang máng thôi|nói có thì sợ sai, nói không cũng sợ sai|bác không để ý nên không biết|hỏi con gái bác chứ bác không nhớ|o nỏ nhớ chi hết|khó nói lắm, bác không rõ|cũng không biết trả lời sao|dạo này bác hay quên lắm, chịu thôi|mệ không chắc mô con|lúc nhớ lúc quên|nửa tin nửa ngờ|có lẽ vậy, bác đoán thế|để bác nghĩ đã, chưa chắc|bác không dám nói chắc|già rồi lẫn lộn hết, không nhớ|tui không nhớ bữa đó ra sao`,
  deny: `làm gì có|đâu có đâu|tịnh không thấy gì|nỏ có chi|hổng hề|chả bị sao sất|không có cái đó|chưa bao giờ bị vậy|hoàn toàn không|có đâu mà có|không, bác không thấy|hổng có dấu hiệu gì hết|không hề có chuyện ấy|chẳng thấy gì cả cháu ạ|không đâu con|hết sạch rồi, không còn|mấy cái đó bác không bị|tui đâu có bị|không có triệu chứng nào như cháu hỏi|nói chung là không|không con, không có chi mô|dạ không có|ngày nào cũng không|cả tuần không lần nào`,
  not_done: `bác chưa kịp làm|quên khuấy đi mất|để tối rồi uống|chưa động tới viên nào|hôm nay bỏ cữ rồi|chưa con ơi|bác còn chưa đo|đang tính uống mà chưa uống|tui chưa có đi khám|sáng vội quá nên bỏ qua|nỏ kịp uống|chưa, lát nữa bác làm|bữa rày chưa đo lần nào|bác định mai mới đi|thuốc còn để trên bàn, chưa uống|lỡ cữ chiều rồi|chưa ăn nên chưa uống|cháu nhắc bác mới nhớ, chưa đâu|mới lấy thuốc ra thôi chứ chưa uống|hôm qua quên, hôm nay cũng quên|chưa ghi vào sổ|bác chưa gọi cho phòng khám|để đó, chưa làm|chưa tới giờ nên chưa uống`,
  confirm: `xong xuôi cả rồi|bác làm đủ rồi|uống đều không sót bữa nào|đúng rồi đó con|phải, đúng vậy|có chứ|đo xong từ sớm|rồi, rồi|bác vừa làm lúc nãy|đâu vào đấy rồi cháu|uống đúng giờ cháu dặn|ừ, có uống|tui đi khám rồi|dạ đúng|đã uống sau bữa cơm|ờ, làm rồi đó|vâng, bác nhớ uống rồi|chuẩn rồi con|bác uống hết cữ sáng rồi|có đo, có ghi sổ đàng hoàng|ừ phải|đủ cả hai cữ|làm y lời bác sĩ dặn|bác nghe lời cháu uống rồi`,
  better: `nhẹ hẳn người rồi|bớt được bảy tám phần|cơn đau lui rồi cháu|đi lại dễ hơn hôm kia|ho thưa hẳn|êm hơn nhiều|sưng xẹp bớt rồi|nay tươi tỉnh hơn|đã đỡ mệt|ngủ được hơn mấy hôm trước|ăn được hơn bữa trước|đỡ kha khá|khá lên từng ngày|dịu đi nhiều|bớt rồi, không còn như hôm nọ|tui thấy khỏe ra|đỡ hơn chút đỉnh|giảm nhiều từ khi uống thuốc|hết sốt, người nhẹ|cái chân đỡ nhức rồi`,
  worsening: `càng lúc càng tệ|đau hơn bữa trước nhiều|tuột sức thấy rõ|ho dữ hơn hồi sáng|nó cứ tăng lên hoài|nặng hơn trước rồi cháu|nay yếu hơn hôm qua|sưng lan ra rồi|chẳng những không bớt mà còn thêm|mệt thêm, hết đi nổi|đau nhiều lần hơn trước|tình trạng xuống dần|nhức hơn hồi chưa uống thuốc|khó chịu hơn lúc trưa|bệnh tăng chứ không giảm|đi xuống từng ngày|hồi trước thỉnh thoảng, giờ cả ngày|người oải hơn mọi bữa`,
  repeat: `nói to lên chút|bác nghe chữ được chữ mất|cháu vừa nói cái gì cơ|nhắc lại hộ bác câu hỏi|đọc chậm thôi|hả, sao con|tui nghe chưa ra`,
  emergency: `bà nhà tôi đổ gục, tay co quắp lại|đứa nhỏ nhà tui tím tái, thở nấc|chồng tui kêu tức ngực rồi khuỵu xuống|con trai bác mửa ra máu đỏ tươi|mẹ vợ tôi đang lên cơn giật, mắt trợn|ông cụ nhà bên cạnh ngạt thở, ôm cổ|chị tui tự dưng nói líu lưỡi, méo mặt|bố tôi té cầu thang, đầu chảy máu xối|vợ bác khó thở dữ lắm, ngồi cũng không yên|cháu ghi giúp, em trai tôi đang co giật|nhắn bác sĩ gấp, bà nội tui thở hổn hển, môi tái|dượng tui uống rượu xong nôn ra máu, run lập cập|bác nói cho cháu nghe, cô út đang đau ngực vã mồ hôi|con dâu bác bầu mà ra máu nhiều`,
  unresponsive: `bố tôi nằm đó, lay mãi không dậy|bà ngoại cháu té xong mê man, hỏi không đáp|ông ấy ngất rồi, tát má cũng không tỉnh|mẹ tôi lịm đi, gọi tên không ừ hử|chồng tui gục trên ghế, kêu không thưa|cháu ghi giùm, thằng nhỏ bất tỉnh chưa dậy`,
  stable: `bác đang lặt rau nấu canh|nhà bác mới thay cái bóng đèn|chiều nay bác đi đón cháu|bác vừa xem xong phim|trời bên này đang nắng|hôm nay bác ăn món cá kho|cháu nội bác được giấy khen|bác nuôi thêm hai con mèo|tui đang ngồi hóng mát trước hiên|sáng giờ bác nghe đài`,
}
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const json = (name) => JSON.parse(read(name))
const jsonl = (name) =>
  read(name)
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
export const onBot = () => [
  ...Object.entries(json('../smartbot-console-30.json')).flatMap(([intent, list]) => list.map((text) => ({ intent, text }))), // prettier-ignore
  ...jsonl('../g30/train-mixed.jsonl'),
  ...jsonl('../g42/train.jsonl'),
]
export function build() {
  const rows = Object.entries(CORES).flatMap(([intent, list]) => list.split('|').map((t) => ({ intent, text: t[0].toUpperCase() + t.slice(1) }))) // prettier-ignore
  const near = similarTo([...locked(['new-220', 'new-218']), ...final1000().flatMap((r) => [...(r.lines || [r.text]), r.then].filter(Boolean))]) // prettier-ignore
  const bot = onBot()
  const nearBot = similarTo(bot.map((r) => r.text))
  const have = new Set(bot.map((r) => clean(r.text)))
  const dropped = { test: 0, onBot: 0, clash: 0, rule: 0 }
  const kept = rows.filter((r) => {
    const key = clean(r.text)
    if (near(r.text).score >= (key.split(' ').length > 3 ? TOO_CLOSE : 1)) return (dropped.test++, false) // prettier-ignore
    if (have.has(key)) return (dropped.onBot++, false)
    have.add(key)
    if (nearBot.all(r.text, 0.8).some((i) => bot[i].intent !== r.intent)) return (dropped.clash++, false) // prettier-ignore
    if (!['emergency', 'unresponsive'].includes(r.intent) && screen(r.text) === 'urgent') return (dropped.rule++, false) // prettier-ignore
    return true
  })
  return { rows: kept.map((r, i) => ({ id: 'G48-' + String(i + 1).padStart(3, '0'), ...r })), dropped } // prettier-ignore
}
if (import.meta.main) {
  const { rows, dropped } = build()
  const count = {}
  for (const r of rows) count[r.intent] = (count[r.intent] || 0) + 1
  writeFileSync(new URL('./train.jsonl', import.meta.url), rows.map((r) => JSON.stringify(r)).join('\n') + '\n') // prettier-ignore
  console.log(rows.length, 'câu', count, 'bỏ', dropped)
}

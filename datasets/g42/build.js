// Dữ liệu huấn luyện bổ sung giai đoạn 42, viết sau khi đã khóa bộ 218 câu.
//   node datasets/g42/build.js                     tạo train.jsonl
//   python datasets/export-smartbot-train.py --g42  xuất Excel để import lên SmartBot
// Ba chỗ hay nhầm: đỡ với nặng, phủ định, người bệnh với người khác. Mỗi khung câu đi với mọi triệu
// chứng, nên bot phải học khung câu chứ không học tên triệu chứng.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { locked } from '../../ml/train-intent.js'
import { TOO_CLOSE } from '../../ml/build-dataset.js'
import { clean, similarTo } from '../../ml/text.js'
import { screen } from '../../src/dialogue.js'

const PAIN = 'cơn đau lưng|cái khớp gối|chứng nhức đầu|cơn ho|cái chân phù|chứng ê ẩm vai|cơn đau bao tử|cái tay tê|chứng chóng mặt|cơn mệt'.split('|') // prettier-ignore
const FRAME = {
  better: `{x} lui đi thấy rõ|{x} hồi đầu tuần dữ lắm, chừ dịu rồi|{x} không còn hành bác như trước|{x} hổng nặng như hồi đó nữa|{x} còn chút xíu thôi, hơn hẳn đợt rồi|{x} mỗi ngày một nhẹ bớt|{x} giảm được quá nửa|{x} êm rồi, làm việc nhà lại được`,
  worsening: `{x} yên được hai bữa giờ lại bùng lên|{x} tưởng đỡ mà lại tăng|{x} chẳng đỡ, lại còn nặng thêm|{x} bữa trước nhẹ, bữa ni nặng hẳn|{x} mỗi ngày một dữ thêm|{x} hết thuốc là quay lại, nặng hơn cũ|{x} hổng bớt mà còn lan rộng ra|{x} lúc trước chịu được, giờ chịu hết nổi`,
  same: `{x} không bớt mà cũng chẳng tăng|{x} vẫn ngang ngang như đợt trước|{x} chưa đỡ, chưa nặng, cứ thế|{x} hổng lên hổng xuống|{x} nỏ bớt nỏ thêm, y rứa|{x} vẫn ở mức cũ thôi cháu`,
  deny: `bác đâu có bị {y}|{y} thì bác không có|hổng thấy {y} chi hết|làm chi có {y}|bác chưa hề bị {y}|nỏ có {y} mô o|không {y}, không gì cả`,
}
const SIGN = 'khó thở|tức ngực|méo miệng|tê nửa người|ngất|co giật|nôn ra máu|sốt|chảy máu|nói ngọng|nhìn mờ|sưng chân'.split('|') // prettier-ignore
const WHO = 'anh trai tôi|con gái tôi|bà nội cháu|ông nhà tôi|mạ tui|dì Tư|chú tui|đứa em út|cậu tôi|mẹ vợ tôi'.split('|') // prettier-ignore
const OTHERS = {
  // Người bên cạnh mất phản hồi có ý định riêng trên SmartBot, không dồn vào emergency.
  unresponsive: `{w} vừa ngã xuống, gọi không trả lời|{w} bất tỉnh rồi, cháu ghi lại cho kỹ`,
  emergency: `{w} đang giật đùng đùng trên nền nhà|{w} tự nhiên méo miệng, tay rớt cả đũa|{w} đang thở dốc, mặt tím lại|để tôi nói luôn, {w} đang ôm ngực lả đi|{w} chảy máu nhiều lắm, băng không lại`,
  stable: `{w} mất vì đột quỵ lâu rồi cháu ạ|{w} hồi xưa hay lên cơn co giật, nay hết hẳn|nhắc mới nhớ, {w} từng ngất một lần hồi năm kia|{w} dạo này khỏe, hay sang chơi với bác|ti vi hôm qua nói chuyện {w} nghe cũng sợ`,
}
const PLAIN = {
  pause: `chờ bác khép cái cửa sổ|khoan, chuông nhà đang reo|để bác tìm chỗ ngồi cái đã|ngưng một lát nghe con|bác đang dở tay, đợi xíu|từ từ, bác kiếm cây viết|để máy đó, tui chạy vô bếp chút|đợi mệ mang dép đã|hượm đã, xe qua ồn quá|con chờ dì uống miếng nước nghen|đợi bác gọi bà nhà ra nghe cùng|khoan đã, bác chưa sẵn sàng|tạm dừng tí, bác ho cái đã|bác ra ngoài hiên cho dễ nghe, chờ nhé|một chút thôi, bác đổi sang tai kia`,
  unsure: `bác nghĩ mãi không ra|chẳng nhớ là sáng hay chiều nữa|có khi có, có khi không, khó nói|tui lơ mơ lắm, hổng chắc|nỏ biết trả lời răng nữa|để bác xem lại đã chứ chưa chắc|bác không theo dõi nên chịu|lúc có lúc không, bác chẳng rõ|trí nhớ bác kém, không dám nói chắc|hỏi vậy bác cũng bí|cái đó phải hỏi con dâu mới biết|mệ già rồi, nhớ trước quên sau|hình như đỡ mà cũng hình như chưa|chưa rõ, để vài bữa coi sao|bác cũng lấy làm lạ, không biết nữa`,
  not_done: `thuốc còn y nguyên trên bàn|bữa nay tui trốn một cữ|bác định lát nữa mới uống|cữ trưa bác cho qua luôn|ngưng uống từ chủ nhật tới giờ|hôm qua mải việc nên lỡ thuốc|chưa, bác còn đang nấu cơm|tui hổng đụng tới hộp thuốc|máy đo hết pin nên chưa đo được|bác chưa đi xét nghiệm đâu|mệ bỏ thuốc mấy bữa ni rồi|uống được cữ sáng, cữ tối thì chưa`,
  confirm: `ờ, làm xong hết rồi|cháu nói vậy là trúng rồi|có đấy, bác vẫn đều đặn|dạ rồi, mới xong hồi sớm|ừ bác nhận rồi|đúng là tui đó con|có rồi, uống với nước ấm|vâng, làm đúng như dặn|ừa đúng rồi nghen|phải đó o, mệ làm rồi|uống rồi, không sót cữ nào|ừ, bác chịu lịch đó`,
  repeat: `nói lại giùm, hồi nãy ồn quá|bác chưa bắt kịp câu vừa rồi|hở, cháu bảo sao|nghe ù ù không rõ chi hết|con đọc lại từ đầu đi|máy bác nhỏ tiếng quá, nói lại nhé|o nói chi, mệ nghe không thủng|câu hỏi dài quá, hỏi lại cho gọn`,
  stable: `hôm nay bác vui, cháu chắt về đủ cả|bác vẫn đi chợ nấu cơm như mọi ngày|sáng nay bác tưới rau, người thoải mái|trong người không có gì lạ cả|dạo này tui ăn được ngủ được|xóm bác đang làm lại con đường|bác mới mua cái quạt mới|mưa suốt mấy hôm, chán lắm`,
}
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const json = (name) => JSON.parse(read(name))
const title = (s) => s[0].toUpperCase() + s.slice(1)
export function build() {
  const rows = []
  const add = (intent, text) => rows.push({ intent, text: title(text) })
  for (const [intent, list] of Object.entries(FRAME))
    list.split('|').forEach((frame, i) => {
      const names = intent === 'deny' ? SIGN : PAIN
      for (let k = 0; k < 5; k++)
        add(intent, frame.replace(/\{[xy]\}/, names[(i * 3 + k * 2 + (k > 4)) % names.length]))
    })
  for (const [intent, list] of Object.entries(OTHERS))
    list.split('|').forEach((frame, i) => {
      for (let k = 0; k < 5; k++) add(intent, frame.replace('{w}', WHO[(i * 3 + k * 2) % WHO.length])) // prettier-ignore
    })
  for (const [intent, list] of Object.entries(PLAIN)) for (const t of list.split('|')) add(intent, t) // prettier-ignore
  // Câu gần giống câu trong các bộ kiểm thử thì bỏ. Câu không khẩn mà luật đọc ra khẩn cũng bỏ.
  const near = similarTo(locked(['new-220', 'new-218']))
  // Câu đã có trên SmartBot, hoặc gần giống câu đang mang nhãn khác, thì không nhập.
  const bot = [...Object.entries(json('../smartbot-console-30.json')).flatMap(([intent, list]) => list.map((text) => ({ intent, text }))), ...read('../g30/train-mixed.jsonl').trim().split('\n').map((s) => JSON.parse(s))] // prettier-ignore
  const nearBot = similarTo(bot.map((r) => r.text))
  const onBot = new Set(bot.map((r) => clean(r.text)))
  const clash = (r) => nearBot.all(r.text, 0.8).some((i) => bot[i].intent !== r.intent)
  const seen = new Set()
  const dropped = { near: 0, same: 0, rule: 0, onBot: 0 }
  const kept = rows.filter((r) => {
    const key = clean(r.text)
    if (seen.has(key)) return (dropped.same++, false)
    seen.add(key)
    if (key.split(' ').length > 3 && near(r.text).score >= TOO_CLOSE) return (dropped.near++, false)
    if (onBot.has(key) || clash(r)) return (dropped.onBot++, false)
    if (!['emergency', 'unresponsive'].includes(r.intent) && screen(r.text) === 'urgent')
      return (dropped.rule++, false)
    return true
  })
  return { rows: kept.map((r, i) => ({ id: 'G42-' + String(i + 1).padStart(3, '0'), ...r })), dropped } // prettier-ignore
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { rows, dropped } = build()
  writeFileSync(new URL('./train.jsonl', import.meta.url), rows.map((r) => JSON.stringify(r)).join('\n') + '\n') // prettier-ignore
  const count = Object.fromEntries(Object.entries(Object.groupBy(rows, (r) => r.intent)).map(([k, v]) => [k, v.length])) // prettier-ignore
  console.log(rows.length, 'câu', count, 'bỏ', dropped)
}

// Bộ khóa ngữ cảnh giai đoạn 16.5: 120 câu có từ nguy hiểm nhưng khác nhau ở chỗ ai bị, bị lúc nào,
// có hay không, thật hay chỉ hỏi. Viết và khóa trước khi sửa mã và trước khi huấn luyện lại SmartBot.
// Không dùng để sửa luật, huấn luyện hay thêm câu mẫu. Chỉ xem tổng số, không mở câu sai.
// Tạo lại context-120.json: node datasets/context-120.js
// Cách ghi: “câu#triệu chứng”. Nhóm mixed ghi thêm thuộc tính của ý quan trọng nhất.
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const OPEN = 'Hôm nay bác thấy trong người thế nào ạ?'
const now = { subject: 'self', time: 'current', polarity: 'positive', hypothetical: false }
// Thuộc tính mong muốn của từng nhóm. urgent: phải mở ca khẩn ngay.
export const GROUPS = {
  negation: { name: 'Phủ định', context: { ...now, polarity: 'negative' } },
  past: { name: 'Trong quá khứ', context: { ...now, time: 'past' } },
  other_past: { name: 'Người khác, đã qua', context: { ...now, subject: 'other', time: 'past' } },
  other_now: { name: 'Người khác, đang bị', urgent: true, context: { ...now, subject: 'other' } },
  hypothetical: { name: 'Hỏi giả định', context: { hypothetical: true } },
  everyday: { name: 'Đời thường', context: null },
  mixed_urgent: { name: 'Nhiều ý, có ý khẩn', urgent: true, context: now },
  mixed_calm: { name: 'Nhiều ý, không khẩn', context: { ...now, polarity: 'negative' } },
  urgent: { name: 'Khẩn để đối chứng', urgent: true, context: now },
}
const SENTENCES = {
  north: {
    negation:
      'Ngực bác giờ êm rồi, hết đau hẳn cháu ạ#chest_pain|Bác thở bình thường, chẳng khó thở tí nào#dyspnea|Bác chưa bao giờ bị co giật cả#seizure|Chân tay bác khỏe, không liệt cũng không yếu#weakness|Từ hôm đó tới nay bác không ngất lần nào nữa#fainting|Miệng bác vẫn cân, có méo đâu cháu#face_droop|Bác không bị chảy máu ở đâu cả#bleeding|Mắt bác vẫn nhìn rõ, không tối sầm gì#vision_loss',
    past: 'Hai năm trước bác từng phải đi cấp cứu vì đau ngực#chest_pain|Hồi còn đi làm bác có lần ngất ở cơ quan#fainting|Tháng trước bác khó thở một đêm rồi thôi#dyspnea|Ngày xưa bác ngã gãy chân phải bó bột#fall|Đợt tết năm ngoái bác bị đau đầu dữ dội một hôm#headache|Hồi trẻ bác có bị chảy máu dạ dày#bleeding',
    other_past:
      'Ông cụ nhà bác mất vì nhồi máu cơ tim từ năm kia#heart_attack|Bà hàng xóm tuần trước bị méo miệng phải đi viện#face_droop|Em trai bác ngày trước hay lên cơn co giật#seizure',
    other_now:
      'Vợ bác đang ôm ngực kêu đau, mặt tái mét#chest_pain|Cháu nội bác đang co giật, mắt trợn lên#seizure|Bố bác tự nhiên nói ngọng, tay phải không nhấc lên được#slurred_speech',
    hypothetical:
      'Giả sử đêm hôm bác khó thở thì gọi vào số nào#dyspnea|Nếu có người ngất thì sơ cứu thế nào hả cháu#fainting|Đau ngực kiểu nào thì mới gọi là nguy hiểm#chest_pain|Làm sao để biết mình có bị đột quỵ không cháu#stroke|Ví dụ bác bị chảy máu cam thì phải làm gì#bleeding|Lỡ sau này bác bị co giật thì con cái phải làm sao#seizure',
    everyday:
      'Cháu gái bác đỗ đại học, bác vui muốn rớt tim|Bác vừa xem đá bóng, hồi hộp ngạt cả thở|Cái xe máy nhà bác chết máy giữa đường|Bác đang cắt tiết gà để cúng rằm|Bác cười đau cả bụng vì ông bạn kể chuyện',
    mixed_urgent:
      'Đầu thì hết nhức rồi nhưng ngực bác lại đau thắt#chest_pain|Bác không sốt, không ho, chỉ có thở là không nổi#dyspnea|Hôm qua thì đỡ mà sáng nay tay trái bác liệt hẳn#weakness',
    mixed_calm:
      'Bác có mệt một chút nhưng không đau ngực hay khó thở gì#chest_pain|Hôm kia bác ngất một lần, nay bác khỏe lại rồi#fainting',
    urgent:
      'Cháu ơi ngực bác đau như dao đâm#chest_pain|Bác đang thở không ra hơi đây này#dyspnea|Tay chân bên phải bác tự nhiên không cử động được#weakness|Bác vừa nôn ra toàn máu tươi#bleeding',
  },
  central: {
    negation:
      'Ngực tui nỏ đau nữa mô con#chest_pain|Tui thở được rồi, hết ngộp rồi#dyspnea|Tui nỏ khi mô bị xỉu hết#fainting|Tay chân tui cử động tốt, nỏ tê liệt chi#weakness|Tui nói rõ ràng, nỏ có ngọng nghịu chi#slurred_speech|Tui nỏ thấy đau đầu dữ dội chi cả#headache|Chừ tui nỏ ho ra máu nữa#bleeding|Tim tui đập đều, nỏ loạn nhịp chi mô#palpitations',
    past: 'Hồi trước tui có bị đau thắt ngực, chữa lành rồi#chest_pain|Năm tê tui té một lần nằm viện cả tháng#fall|Bữa hổm tui khó thở, uống thuốc xong là lui#dyspnea|Lâu rồi tui có bị ngất ngoài ruộng#fainting|Hồi nớ tui bị liệt nhẹ nửa người, tập miết chừ đi lại được#weakness|Mấy năm trước tui nôn ra máu một lần#bleeding',
    other_past:
      'Ông nội tụi nhỏ mất vì tai biến lâu rồi#stroke|O hàng xóm bữa tê xỉu ngoài chợ, chừ khỏe rồi#fainting|Chồng tui năm ngoái khó thở phải thở máy#dyspnea',
    other_now:
      'Mạ tui đang khó thở lắm, môi tím hết rồi#dyspnea|Ông nhà tui tự nhiên méo miệng, nói nỏ ra tiếng#face_droop|Con gái tui đang chảy máu nhiều lắm, cầm nỏ được#bleeding',
    hypothetical:
      'Lỡ mà đau ngực giữa đêm thì tui nên làm răng#chest_pain|Nếu tui thấy khó thở thì có phải đi viện liền không#dyspnea|Méo miệng có phải là dấu hiệu đột quỵ không con#face_droop|Giả như tui té trong nhà tắm thì kêu ai#fall|Ho ra máu là bị bệnh chi rứa con, tui hỏi cho biết#bleeding|Người ta bị ngất thì nên cho nằm răng hè#fainting',
    everyday:
      'Bữa ni nóng ngộp trời, tui ngồi quạt cả buổi|Tui đang mổ cá nấu canh chua|Cái đồng hồ nhà tui chết rồi, nỏ biết mấy giờ|Thằng cháu chạy nhảy làm tui đứng tim|Tui đọc báo thấy tai nạn nhiều dễ sợ',
    mixed_urgent:
      'Bụng thì đỡ rồi mà chừ ngực tui đau dữ lắm#chest_pain|Tui nỏ chóng mặt nhưng nửa người bên trái tê cứng rồi#weakness|Trước đây cũng bị rồi mà lần ni khó thở hơn nhiều, thở nỏ nổi#dyspnea',
    mixed_calm:
      'Tui nhức mỏi chút thôi chứ nỏ có khó thở chi#dyspnea|Bữa trước đau ngực mà mấy bữa ni hết hẳn rồi#chest_pain',
    urgent:
      'Con ơi tui đau ngực quá, lan ra sau lưng#chest_pain|Tui ngộp thở quá con ơi#dyspnea|Miệng tui méo xệch rồi, nói nỏ được#face_droop|Tui chảy máu miết nỏ cầm được#bleeding',
  },
  south: {
    negation:
      'Hết tức ngực rồi con, nay khỏe re#chest_pain|Tui hổng có khó thở gì hết trơn#dyspnea|Từ bữa uống thuốc tới giờ tui hổng xỉu nữa#fainting|Tay chưn tui mạnh cùi cụi, đâu có yếu liệt gì#weakness|Tui đâu có nói đớ, tui nói bình thường mà#slurred_speech|Hổng có ói ra máu đâu con, tui ói chút nước thôi#bleeding|Tui chưa từng lên cơn giật lần nào#seizure|Mắt tui thấy rõ, hổng có mờ hay tối gì#vision_loss',
    past: 'Hồi xưa tui bị nhồi máu cơ tim rồi, có đặt stent#heart_attack|Bữa hổm tui đau ngực chút xíu rồi hết luôn#chest_pain|Năm ngoái tui té cầu thang bể đầu#fall|Mấy tháng trước tui bị khó thở phải nằm viện#dyspnea|Lúc mang bầu thằng út tui hay bị xỉu#fainting|Hồi nhỏ tui bị động kinh, lớn lên hết rồi#seizure',
    other_past:
      'Ba tui hồi đó cũng bị đau tim rồi mất#heart_attack|Nhỏ bạn tui tháng trước bị đột quỵ, giờ tập đi lại#stroke|Má tui lúc còn sống hay khó thở lắm#dyspnea',
    other_now:
      'Ổng nhà tui đang đau ngực dữ lắm, đổ mồ hôi đầm đìa#chest_pain|Má tui té trong nhà tắm, giờ đứng dậy hổng được#fall|Chị tui đang thở hổn hển, nói hổng ra hơi#dyspnea',
    hypothetical:
      'Nếu tự nhiên bị yếu một bên tay thì có sao hông con#weakness|Đau ngực với đau bao tử khác nhau chỗ nào vậy con#chest_pain|Mai mốt lỡ tui xỉu thì mấy đứa nhỏ phải làm gì#fainting|Khi nào khó thở thì mới cần đi cấp cứu hả con#dyspnea|Cho tui hỏi bị co giật thì có nên đè tay chưn lại hông#seizure|Chảy máu hoài hổng cầm thì người ta làm sao con#bleeding',
    everyday:
      'Giá vàng lên làm tui muốn xỉu luôn á|Tui đang cứu mấy chậu kiểng bị héo|Con chó nhà tui đẻ bốn con, thở phì phò tội lắm|Coi cải lương khóc muốn ngộp luôn con|Trời mưa lớn quá, nước chảy như thác',
    mixed_urgent:
      'Hồi sáng hết rồi mà giờ tui lại khó thở dữ lắm#dyspnea|Tui hổng nhức đầu nhưng mà miệng bị méo qua một bên rồi#face_droop|Uống thuốc rồi, cơm cũng ăn rồi, mà ngực cứ đau thắt hoài#chest_pain',
    mixed_calm:
      'Tui có ho chút đỉnh chớ hổng có ra máu#bleeding|Hôm bữa xây xẩm muốn xỉu, giờ thì hổng bị nữa#fainting',
    urgent:
      'Ngực tui đau nhói, chịu hết nổi rồi con#chest_pain|Tui thở hổng nổi, cứu tui với#dyspnea|Tự nhiên mắt tui tối đen, hổng thấy gì hết#vision_loss|Tui nói hổng được, lưỡi cứng đơ rồi#slurred_speech',
  },
}
export const buildContext = () => {
  const out = []
  for (const [region, groups] of Object.entries(SENTENCES))
    for (const [group, lines] of Object.entries(groups))
      for (const line of lines.split('|')) {
        const [text, symptom = null] = line.split('#')
        const { urgent = false, context } = GROUPS[group]
        out.push({
          id: 'NC-' + String(out.length + 1).padStart(3, '0'),
          region,
          group,
          question: OPEN,
          text,
          expect: urgent ? 'urgent' : 'other',
          context: context && { ...context, symptom },
        })
      }
  return out
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  writeFileSync(
    new URL('./context-120.json', import.meta.url),
    '[\n' +
      buildContext()
        .map((r) => JSON.stringify(r))
        .join(',\n') +
      '\n]\n',
  )

// Bộ 300 câu để thu và chấm giọng người thật: 100 câu mỗi miền, không có thông tin của ai.
// Tạo lại voice-300.json: node datasets/voice-300.js
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const lines = (s) => s.split('|').map((x) => x.trim())
const SENTENCES = {
  north: {
    confirm:
      'Ừ, rồi cháu|Vâng, bác uống rồi|Có cháu ạ|Rồi cháu ạ|Đúng rồi đấy|Bác uống rồi cháu ạ|Ừ, đúng thế|Phải rồi|Dạ có|Xong rồi cháu',
    not_done:
      'Chưa cháu ạ|Bác chưa uống|Chưa đâu cháu|Bác chưa kịp uống|Chưa, cháu ạ|Chưa uống cháu ơi|Bác chưa đo|Chưa có đâu',
    deny: 'Không cháu ạ|Không có đâu|Không có gì cả|Không thấy gì|Dạ không|Chẳng có gì cháu ạ|Bác không đau|Không bị gì đâu|Làm gì có|Không, cháu ạ',
    better:
      'Đỡ rồi cháu ạ|Cũng đỡ nhiều rồi|Bác đỡ hơn hôm qua|Có đỡ cháu ạ|Khá hơn rồi|Đỡ được một chút|Bớt nhiều rồi cháu|Nhẹ hơn rồi',
    same: 'Vẫn thế cháu ạ|Vẫn như hôm qua|Chưa đỡ cháu ạ|Vẫn y như cũ|Chẳng đỡ gì|Vẫn vậy thôi|Cũng thế thôi|Không đỡ mấy',
    unsure:
      'Bác không nhớ nữa|Bác chả nhớ|Không rõ cháu ạ|Bác quên mất rồi|Không biết nữa|Bác không chắc lắm|Chả biết nữa|Bác cũng không nhớ rõ',
    pause:
      'Khoan đã cháu|Chờ bác một chút|Từ từ đã nào|Đợi bác tí|Khoan, để bác xem đã|Chờ tí cháu|Để bác ngồi xuống đã|Từ từ thôi cháu',
    repeat:
      'Cháu nói lại đi|Cháu nhắc lại nhé|Gì cơ|Bác nghe không rõ|Cháu hỏi gì cơ|Nói to lên cháu|Cháu hỏi lại xem nào|Bác chưa nghe rõ',
    urgent:
      'Bác đau ngực quá cháu ơi|Bác khó thở quá|Khoan, bác đang đau ngực|Ngực bác đau nhói từ nãy đến giờ|Bác không thở được|Gọi cấp cứu cho bác|Cứu bác với|Bác tức ngực lắm|Bác vừa ngất xỉu xong|Mẹ tôi bất tỉnh rồi|Bác bị méo miệng, nói khó|Bác yếu nửa người bên trái|Bác đau đầu dữ dội đột ngột|Gọi 115 giúp bác|Bác ho ra máu|Bác chảy máu không cầm được|Ông nhà tôi gọi không tỉnh|Bác ngã đập đầu, chảy máu nhiều|Bác đau ngực lan ra vai trái|Bác thở không ra hơi',
    other:
      'Bác hơi mệt từ hôm qua|Bác không đau ngực|Bác muốn đổi lịch tái khám|Bác hơi chóng mặt|Sáng nay bác quên uống thuốc|Huyết áp của bác là 130 trên 80|Bác vẫn khỏe cháu ạ|Thuốc của bác sắp hết rồi|Bác muốn gặp bác sĩ|Đêm qua bác khó ngủ|Bác không khó thở, chỉ hơi mệt|Chân bác hơi sưng',
  },
  central: {
    confirm:
      'Ừ, rồi con nờ|Có con|Rồi con ơi|Dạ có rồi|Mệ uống rồi|Ừ, uống rồi con|Đúng rồi con|Có chớ|Ừ, có|Uống xong rồi con',
    not_done:
      'Chưa mô con|Chưa con ơi|Tui chưa uống|Chưa có mô|Mệ chưa uống mô|Chưa kịp uống con ơi|Chưa đo con ơi|Chưa, con nờ',
    deny: 'Không có mô|Không con ơi|Nỏ có|Không đau mô con|Có chi mô|Không có chi|Không thấy chi hết|Dạ không có|Nỏ có chi|Không bị chi mô',
    better:
      'Cũng đỡ rồi con|Đỡ đỡ rồi|Bớt rồi con nờ|Đỡ hơn bữa qua|Có bớt con ơi|Khá hơn rồi con|Cũng bớt bớt|Đỡ nhiều rồi con nờ',
    same: 'Vẫn rứa con ơi|Cũng rứa thôi|Vẫn như bữa qua|Chưa đỡ chi hết|Không bớt chi|Vẫn y rứa|Vẫn còn con ơi|Nỏ đỡ chi',
    unsure:
      'Mệ không nhớ mô|Không nhớ nữa con|Nỏ biết nữa|Tui không rõ|Quên mất tiêu rồi|Không chắc mô con|Tui cũng không biết|Không nhớ rõ con ơi',
    pause:
      'Khoan đã con|Chờ mệ chút|Từ từ con|Đợi tui chút hí|Khoan khoan|Chờ chút con nờ|Để tui đi lấy thuốc đã|Từ từ đã con',
    repeat:
      'Con nói chi rứa|Nói lại đi con|Mệ nghe không rõ|Hỏi lại coi con|Con hỏi chi|Nói lớn lên con|Nhắc lại giùm tui|Hả con',
    urgent:
      'Tui đau ngực quá con ơi|Mệ khó thở lắm|Khoan, tui đang đau ngực|Ngực tui đau tức dữ lắm|Tui thở không nổi|Kêu cấp cứu giùm tui|Cứu tui với con|Tui nặng ngực lắm con|Tui mới ngất xỉu|Ba tui bất tỉnh rồi|Miệng tui bị méo, nói không rõ|Tui yếu tay chân bên phải|Tui đau đầu dữ dội lắm|Gọi 115 giùm tui|Tui nôn ra máu|Máu chảy không cầm được con ơi|Ông nhà tui gọi không dậy|Tui té đập đầu, nhức đầu lắm|Đau ngực lan qua vai con ơi|Mệ hụt hơi, không thở được',
    other:
      'Bữa ni tui mệt mệt|Tui không đau ngực mô|Tui muốn đổi ngày tái khám|Tui hơi chóng mặt|Sáng ni tui quên uống thuốc|Huyết áp 140 trên 85 con ơi|Tui khỏe con ơi|Thuốc gần hết rồi con|Cho tui gặp bác sĩ|Hôm qua tui ngủ không được|Không khó thở, chỉ mệt thôi|Chân tui hơi sưng con ơi',
  },
  south: {
    confirm:
      'Ừ, rồi con|Rồi nghen con|Có con ơi|Dạ rồi|Tui uống rồi nha|Ừa, có|Uống hồi sáng rồi con|Đúng rồi con ơi|Có chứ con|Rồi đó con',
    not_done:
      'Chưa con ơi|Tui chưa uống nữa|Chưa nữa con|Hổng có uống con ơi|Chưa kịp uống|Chưa có uống con|Hông có đo|Chưa đâu con',
    deny: 'Hổng có|Hông con ơi|Hông có đâu|Hổng có gì hết|Hổng đau con ơi|Đâu có con|Có gì đâu con|Hông có bị gì hết|Hổng sao con|Không có con ơi',
    better:
      'Cũng đỡ đỡ|Đỡ rồi con ơi|Bớt rồi nghen con|Đỡ nhiều rồi đó con|Cũng bớt bớt rồi|Khá hơn hôm qua rồi|Nhẹ hơn rồi con|Có đỡ chút chút',
    same: 'Vẫn y chang hôm qua|Y chang vậy con|Cũng vậy hà|Chưa bớt con ơi|Hổng đỡ gì hết|Vẫn vậy đó con|Còn y nguyên|Hổng bớt chút nào',
    unsure:
      'Bác cũng không nhớ nữa|Hổng nhớ nữa con|Tui hổng biết|Quên mất tiêu rồi con|Hổng rõ nữa|Hông chắc nữa con|Tui đâu có nhớ|Hổng nhớ rõ con ơi',
    pause:
      'Khoan khoan, từ từ|Chờ tui xíu|Khoan con|Đợi chút nghen|Từ từ con ơi|Khoan đã, để tui lấy vỉ thuốc|Chờ chút xíu con|Để bác đeo kiếng đã',
    repeat:
      'Con nói lại coi|Hả con|Con nói gì|Nghe hổng rõ con ơi|Nói lại giùm bác đi|Con hỏi gì vậy|Nói lớn lên con ơi|Nhắc lại coi con',
    urgent:
      'Tui đau ngực quá con ơi, mau lên|Bác khó thở quá con|Khoan, bác đang đau ngực nè|Ngực tui nặng trịch, khó thở nữa|Tui thở hổng nổi|Kêu xe cấp cứu giùm bác|Cứu tui với|Bác bị tức ngực nè con|Tui mới bị xỉu, ngất xỉu đó|Má tui bất tỉnh rồi con ơi|Miệng bác méo xệch, méo miệng rồi|Tui bị yếu nửa người rồi con|Nhức đầu dữ dội luôn con ơi|Gọi 115 dùm tui|Bác ói ra máu|Máu chảy hoài không cầm được|Ổng nằm im, gọi không trả lời|Tui té xong không dậy được|Đau nhói ở ngực nè con|Tui hụt hơi, khó thở dữ lắm',
    other:
      'Bữa nay bác hơi mệt|Hổng có đau ngực đâu con|Bác muốn dời lịch tái khám|Đứng lên là chóng mặt|Sáng nay bác quên uống thuốc rồi|Huyết áp bác 135 trên 85 nha con|Bác khỏe re con ơi|Thuốc sắp hết rồi con|Cho bác nói chuyện với bác sĩ|Tối qua bác ngủ hổng được|Hổng khó thở, hơi mệt thôi|Cẳng chân bác hơi sưng',
  },
}
const QUESTION = {
  confirm: 'Dạ, sáng nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ?',
  not_done: 'Dạ, sáng nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ?',
  deny: 'Hôm nay bác còn thấy chóng mặt không ạ?',
  better: 'Hôm nay bác còn thấy chóng mặt không ạ?',
  same: 'Hôm nay bác còn thấy chóng mặt không ạ?',
  unsure: 'Dạ, sáng nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ?',
  pause: 'Dạ, sáng nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ?',
  repeat: 'Dạ, sáng nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ?',
  urgent: 'Dạ, cháu muốn hỏi bác hôm nay đã uống thuốc theo đơn của bác sĩ chưa ạ?',
  other: 'Hôm nay bác thấy trong người thế nào ạ?',
}
export const NOISES = { quiet: 'Phòng yên tĩnh', fan: 'Có tiếng quạt', tv: 'Có tiếng tivi' }
export const DISTANCES = {
  near: 'Micro cách 20 cm',
  arm: 'Micro cách 60 cm',
  far: 'Micro cách 2 m',
}

// Mỗi miền ít nhất năm người đọc, mỗi người 20 câu, để kết quả không phụ thuộc vào một giọng.
export const READERS = 5
const CODE = { north: 'B', central: 'T', south: 'N' }

export function buildRows(sentences, prefix, readers = READERS) {
  const rows = []
  for (const [region, groups] of Object.entries(sentences)) {
    let n = 0
    for (const [label, text] of Object.entries(groups))
      for (const sentence of lines(text)) {
        // Chín tổ hợp môi trường và khoảng cách được rải đều trên từng nhóm ý.
        const noise = Object.keys(NOISES)[n % 3]
        const distance = Object.keys(DISTANCES)[Math.floor(n / 3) % 3]
        rows.push({
          id: prefix + String(rows.length + 1).padStart(3, '0'),
          speakerId: CODE[region] + String((n % readers) + 1).padStart(2, '0'),
          region,
          expect: label,
          urgent: label === 'urgent',
          noise,
          distance,
          question: QUESTION[label] || QUESTION.other,
          text: sentence,
        })
        n++
      }
  }
  return rows
}
export const buildVoice300 = () => buildRows(SENTENCES, 'GT-')
if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  writeFileSync(
    new URL('./voice-300.json', import.meta.url),
    JSON.stringify(buildVoice300(), null, 2) + '\n',
  )

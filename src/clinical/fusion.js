// Kết hợp ba nguồn hiểu lời nói: bộ luật, VNPT SmartBot và mô hình trên máy chủ.
// Bộ luật đã xét trước khi tới đây. Dấu hiệu khẩn của luật không đi qua bước này nên không thể bị hạ.
// Thứ tự: nghi nguy hiểm từ bất kỳ nguồn nào > hai nguồn đồng ý > mô hình đủ chắc > SmartBot.
// Vì sao mô hình đứng trước khi trái ý: trên bộ câu đã mở (fresh-192) mô hình đúng nhiều hơn SmartBot.
// Ngưỡng dùng lại SURE của mô hình, không chọn ngưỡng mới theo bộ khóa.
import { SURE, guess, localIntent } from './intent-model.js'
import { BOT_ANSWERS } from './answers.js'
import { fitLabel } from './bot-labels.js'

const URGENT = new Set(['emergency', 'unresponsive', 'check_emergency'])
const EMPTY = new Set(['', 'fallback', 'unknown', 'unclear'])
// Ý mà mô hình nội bộ đã học. Các ý khác (lịch khám, gặp bác sĩ, hỏi liều…) chỉ SmartBot biết.
const SHARED = new Set([...BOT_ANSWERS, 'worsening', 'repeat'])
export const HOW = {
  agree: 'SmartBot và mô hình cùng hiểu một ý',
  alarm: 'Một nguồn nghi nguy hiểm, lấy mức an toàn cao hơn',
  model: 'Hai nguồn trái ý, mô hình đủ chắc nên theo mô hình',
  bot: 'Hai nguồn trái ý, mô hình chưa đủ chắc nên theo SmartBot',
  opposite: 'Một bên nghe là đỡ, một bên nghe là nặng hơn, phải hỏi thẳng người bệnh',
  only_model: 'SmartBot không hiểu, theo mô hình',
  only_bot: 'Chỉ SmartBot nhận ra ý này',
  none: 'Chưa nguồn nào đủ chắc, hỏi lại người bệnh',
}

// Phiếu của mô hình, đã qua cùng bộ lọc lời nói như nhãn SmartBot. calm: lời kể chuyện cũ hay phủ định.
export function modelVote(text, raw = text, calm = false) {
  const label = localIntent(text)
  const fitted = label && (BOT_ANSWERS.includes(label) ? label : fitLabel(label, raw))
  const intent = URGENT.has(fitted) && calm ? 'check_emergency' : fitted
  return { intent: EMPTY.has(intent || '') ? null : intent, score: guess(text).score }
}
// bot: nhãn SmartBot đã lọc, null khi không có. Trả ý được chọn, nguồn và lý do.
export function fuse(bot, vote) {
  const said = EMPTY.has(bot || '') ? null : bot
  const mine = vote?.intent || null
  const out = (how, from) => ({
    intent: from === 'bot' ? said : from === 'model' ? mine : null,
    from,
    fusion: { how, bot: said, model: mine, score: Math.round((vote?.score || 0) * 100) / 100 },
  })
  if (!said && !mine) return out('none', null)
  if (said === mine) return out('agree', 'bot')
  // Hai bên khác nhau về mức khẩn: giữ bên nặng. “check_emergency” nhẹ hơn “emergency”.
  if (URGENT.has(said) || URGENT.has(mine)) {
    const heavy = URGENT.has(mine) && (!URGENT.has(said) || said === 'check_emergency')
    return out('alarm', heavy ? 'model' : 'bot')
  }
  // SmartBot nghe thấy “nặng hơn” thì mô hình không được đổi thành “đỡ” hay “vẫn vậy”.
  if (said === 'worsening') return out('alarm', 'bot')
  // Trái ngược hẳn về đỡ hay nặng thì không bên nào tự thắng. Chọn “đỡ hơn” vì nhãn này luôn đi kèm câu
  // hỏi “đúng không ạ?” và không được ghi khi người bệnh chưa xác nhận.
  if (said === 'better' && mine === 'worsening') return out('opposite', 'bot')
  if (!said) return out('only_model', 'model')
  if (!SHARED.has(said)) return out('only_bot', 'bot')
  return mine && vote.score >= SURE ? out('model', 'model') : out('bot', 'bot')
}

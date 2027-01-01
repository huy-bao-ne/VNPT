// Lời nghe được có đáng tin không. Speech to Text của VNPT không trả độ tin cậy, nên dựa vào các cặp
// tiếng đi liền nhau: “thích cô nở nổi” là một chuỗi cặp chưa từng gặp trong lời nói về sức khỏe.
// Chỉ dùng khi bộ luật chưa hiểu câu, sau bước tìm dấu hiệu khẩn. Kết quả chỉ dẫn tới hỏi lại, không
// bao giờ hạ hay hoãn một cảnh báo.
// Bảng cặp tiếng tạo từ câu tự viết: node datasets/build-speech-pairs.js
import { isPlainAscii, normalizeSpeech } from './speech-normalizer.js'
import table from './speech-pairs.json' with { type: 'json' }

const KNOWN = new Map(Object.entries(table).map(([a, rest]) => [a, new Set(rest.split(' '))]))
// Chuyện trong nhà (“chiều nay đi họp tổ dân phố”) có nhiều cặp tiếng lạ nhưng không phải nghe sai. Chỉ
// xét câu đang nói về thân thể hoặc thuốc, là nơi hiểu sai gây hại và bảng cặp tiếng đủ dày.
const HEALTH =
  /(?<!\p{L})(?:mệt|đau|nhức|thở|khó|chịu|choáng|chóng mặt|tê|mỏi|sốt|nôn|ói|ho|sưng|thuốc|uống|viên|huyết áp|ngực|tim|đầu|chân|tay|mắt|miệng|lưỡi|bụng|lưng|máu|ngủ)(?!\p{L})/u
const RUN = 4
const SHARE = 0.6
export const syllables = (text) =>
  normalizeSpeech(text)
    .text.normalize('NFC')
    .toLowerCase()
    .replace(/(?<!\p{L})tui(?!\p{L})/gu, 'tôi')
    .match(/[\p{L}\d]+/gu) || []
export function reliable(text) {
  // Chữ gõ không dấu không phải lời Speech to Text nghe được.
  if (isPlainAscii(text)) return true
  const list = syllables(text)
  if (!HEALTH.test(list.join(' '))) return true
  let strange = 0
  let run = 0
  let longest = 0
  for (let i = 1; i < list.length; i++) {
    if (KNOWN.get(list[i - 1])?.has(list[i])) {
      run = 0
      continue
    }
    strange++
    longest = Math.max(longest, ++run)
  }
  return longest < RUN || strange / (list.length - 1) < SHARE
}

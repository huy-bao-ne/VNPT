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
// Câu dừng ở chữ chưa thể kết thúc: “bác đang”, “uống thuốc nhưng mà”. “Với”, “mà” đứng riêng ở cuối là
// tiếng đệm bình thường nên không tính.
const HANGING =
  /(?<!\p{L})(?:nhưng(?: mà)?|thì|hoặc|bởi|tại vì|bởi vì|vì|nếu|đang|cái|những|các|rất|của|(?:đau|nhức|tê|sưng|mỏi) ở|(?<!(?:không|chưa|chẳng|chả|hết|khỏi|nỏ|hổng)(?: (?:có|còn|hề))? )bị)[\s.…]*$/iu
// “Bác thấy gì cả”, “có uống chút nào”: đuôi chỉ đi với lời phủ định mà câu không có chữ phủ định nào,
// nên rất có thể Speech to Text làm rơi chữ “không”, “chưa”, “chẳng”.
const NEEDS_NO = /(?<!\p{L})(?:(?:gì|chi) (?:cả|hết(?: trơn)?|ráo)|(?:chút|tí|xíu|tẹo) nào|(?:viên|lần|bữa) nào (?:cả|hết))(?!\p{L})/iu // prettier-ignore
const HAS_NO =
  /(?<!\p{L})(?:không|hông|hổng|chưa|chẳng|chả|nỏ|đâu|mô|khỏi|đừng|hết (?!trơn)|làm gì|có gì|ai)(?!\p{L})/iu
// Dấu hiệu nghe chưa trọn của một câu. Chỉ dẫn tới hỏi lại, không đụng tới cảnh báo.
export function speechIssues(text) {
  if (isPlainAscii(text)) return []
  const line = normalizeSpeech(text).text.normalize('NFC')
  return [
    HANGING.test(line) && 'cut',
    NEEDS_NO.test(line) && !HAS_NO.test(line.replace(NEEDS_NO, ' ')) && 'lost_negation',
    !reliable(text) && 'garbled',
  ].filter(Boolean)
}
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

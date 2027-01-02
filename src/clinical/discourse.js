// Conservative recovery of conversation controls embedded in a longer utterance.
// Never resolve symptoms or treatment decisions from fragments.
export function conversationControl(text) {
  if (!text || text.length > 160) return null
  const s = text.normalize('NFC').toLowerCase()
  if (
    /thuốc|liều|uống|viên|đau|hụt hơi|tê |choáng|ngất|chóng mặt|khó thở|cấp cứu|bác sĩ|gọi lại|không (?:cần|muốn)|đừng|khỏi (?:đợi|chờ|nhắc|nói)/u.test(
      s,
    )
  )
    return null
  const hits = [
    [
      'repeat',
      /(?:nhắc|lặp|đọc|hỏi|nói|phát)(?: giùm| giúp| chậm| rõ| to)? lại(?: cho| câu| từ| đoạn| phần| chậm| to| giúp| một| lần| được)|(?:không|chẳng|hổng|nỏ|chưa) nghe (?:rõ|kịp|trọn)/u,
    ],
    [
      'pause',
      /(?:đợi|chờ) (?:bác|tôi|tui|ông|bà|mệ|dì|xíu|tí|chút)|(?:tạm |xin )?(?:dừng|ngưng|ngừng) (?:lại )?(?:một|vài|chút|xíu)|giữ (?:máy|đường dây)|khoan (?:đã|hỏi|nói)/u,
    ],
    [
      'unsure',
      /(?:chẳng|không|hổng|nỏ|chưa) (?:dám |thể )?(?:chắc|quả quyết|nhớ|xác nhận)|(?:nhớ|biết) (?:mang máng|lờ mờ)|nửa nhớ nửa quên|hình như|có lẽ/u,
    ],
  ].filter(([, re]) => re.test(s))
  return hits.length === 1 ? hits[0][0] : null
}

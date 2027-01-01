// Những câu trợ lý thật sự hỏi, chia theo loại. Cùng một lời đáp có thể đổi nghĩa theo loại câu hỏi:
// “Không” sau câu hỏi thuốc là chưa uống, sau câu hỏi triệu chứng là không bị.
export const QUESTIONS = {
  medicine: [
    'Dạ, sáng nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ?',
    'Dạ, hôm nay bác đã uống thuốc theo đơn của bác sĩ chưa ạ?',
    'Bác đã uống thuốc rồi hay là chưa uống ạ?',
  ],
  symptom: [
    'Hôm nay bác còn thấy chóng mặt không ạ?',
    'Hôm nay bác còn thấy mệt không ạ?',
    'Hôm nay bác còn thấy nhức đầu không ạ?',
    'Bây giờ bác còn thấy chóng mặt không ạ?',
  ],
  open: ['Hôm nay bác thấy trong người thế nào ạ?'],
  danger: [
    'Bác có thấy nhức đầu vùng gáy, hoa mắt hay tức ngực không ạ?',
    'Bác có bị dấu hiệu nào vừa kể không ạ?',
    'Hôm nay bác đi lại trong nhà có hụt hơi hơn ngày thường không ạ?',
  ],
  trend: ['Bác thấy đỡ hơn, vẫn vậy hay nặng hơn ạ?'],
  callback: [
    'Bác đã nhận được sự hỗ trợ từ phòng khám chưa ạ?',
    'Bác đã được hỗ trợ rồi hay là chưa ạ?',
  ],
  help: ['Bác còn thấy khó chịu gì khác hay cần phòng khám hỗ trợ gì không ạ?'],
}
const KIND = new Map(
  Object.entries(QUESTIONS).flatMap(([kind, list]) => list.map((q) => [q, kind])),
)
// Câu hỏi trong cuộc gọi thật có thể đổi cách xưng hô hoặc thời điểm, nên nhận thêm theo cụm từ.
const LIKE = [
  ['callback', /được (?:sự )?hỗ trợ/],
  ['medicine', /uống thuốc/],
  ['danger', /dấu hiệu nào vừa kể|tức ngực|hụt hơi/],
]
export const kindOf = (question) =>
  KIND.get(question) || LIKE.find(([, words]) => words.test(question))?.[0] || ''

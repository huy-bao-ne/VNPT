const danger = 'Bác đang thấy đau ngực, khó thở quá cháu ơi…'
const cases = [
  ['Ổn định', 'Hoàn tất hỏi thăm', 'Bác vẫn khỏe. Không cần gì.', 'stable · done'],
  [
    'Quên uống thuốc',
    'Ghi nhận việc cần hỏi lại',
    'Sáng nay bác quên uống thuốc.',
    'Có ghi nhận quên thuốc đang mở',
  ],
  ['Không nghe máy', 'Ghi lại cuộc gọi không được trả lời', 'Để chuông không trả lời', 'missed'],
  ['Gọi lại', 'Nối đúng cuộc nhỡ và xác minh', 'Gọi lại sau khi lỡ máy', 'verify → ask'],
  ['Triệu chứng nhẹ', 'Xem ảnh hưởng bệnh nền', 'Bác hơi chóng mặt.', 'watch hoặc act'],
  ['Trở nặng', 'Mở ca ưu tiên', 'Bác thấy nặng hơn hôm qua', 'Ưu tiên hoặc khẩn'],
  ['Khẩn cấp', 'Mở ca ngay', danger, 'Ưu tiên 0'],
  [
    'Mất phản hồi',
    'Giả lập im lặng với micro đang bật',
    danger + ' Sau đó im lặng.',
    'lost và ca khẩn',
  ],
  [
    'Tư vấn',
    'Tìm nội dung có nguồn cục bộ',
    'Tiểu đường có triệu chứng gì?',
    'Có nguồn và câu trả lời local',
  ],
  [
    'Nhớ ngữ cảnh',
    'Gọi lần hai sau một ngày mô phỏng',
    'Hôm nay bác hơi chóng mặt, sáng nay bác quên uống thuốc.',
    'Hỏi lại về chóng mặt',
  ],
  ['Xử lý cảnh báo', 'Tiếp nhận và đóng kèm ghi nhận mô phỏng', danger, 'taken → closed'],
  [
    'AI mất kết nối',
    'Tiêm lỗi timeout vào bộ sinh câu trả lời',
    'Tiểu đường có triệu chứng gì?',
    'Nhận lỗi và dùng nguồn local',
  ],
]
const $ = (s) => document.querySelector(s)
let selected = 0,
  ticket = 0
function pick(i) {
  ticket++
  selected = i
  const [title, goal, line, expected] = cases[i]
  $('h2').textContent = title
  $('#goal').textContent = 'Mục tiêu · ' + goal
  $('#profile').textContent =
    'Hồ sơ mẫu NB-' +
    (i === 0 ? 20 : 9) +
    ' · ' +
    (i === 8 || i === 11
      ? 'Kho kiến thức cục bộ'
      : i === 2 || i === 3
        ? 'Chuông gọi thử'
        : 'Tự xác minh năm sinh mẫu')
  $('blockquote').textContent = line
  $('#expect').textContent = 'Mong đợi · ' + expected
  $('#actual').textContent = 'Chưa chạy'
  $('progress').value = 0
  $('ol').replaceChildren()
  document
    .querySelectorAll('#choices button')
    .forEach((b, j) => b.setAttribute('aria-pressed', i === j))
}
cases.forEach(([name], i) => {
  const b = document.createElement('button')
  b.textContent = String(i + 1).padStart(2, '0') + ' · ' + name
  b.onclick = () => pick(i)
  $('#choices').append(b)
})
pick(0)
$('#reset').onclick = () => pick(selected)
$('#run').onclick = async () => {
  pick(selected)
  const t = ticket
  $('#run').disabled = true
  $('progress').value = 1
  $('#actual').textContent = 'Đang chạy trên kho tạm…'
  try {
    const r = await fetch('/api/state?page=demo&scenario=' + (selected + 1), {
      headers: { 'X-CareLoop-Client': 'doctor' },
    })
    if (!r.ok)
      throw Error(
        [401, 403].includes(r.status)
          ? 'Mở cổng bác sĩ để đăng nhập trước khi chạy.'
          : 'Không chạy được. Vui lòng thử lại.',
      )
    const d = await r.json()
    if (t !== ticket) return
    for (const step of d.steps) {
      const li = document.createElement('li')
      li.textContent = step
      $('ol').append(li)
    }
    $('#actual').textContent = (d.ok ? 'Đạt' : 'Không đạt') + ' · Thực tế · ' + d.actual
    $('progress').value = 2
  } catch (e) {
    if (t === ticket) $('#actual').textContent = e.message
  } finally {
    $('#run').disabled = false
  }
}

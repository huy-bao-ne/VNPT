const bar = document.createElement('section')
bar.className = 'comfort'
bar.innerHTML =
  '<button id="large" aria-pressed="false">Chữ lớn</button><button id="contrast" aria-pressed="false">Tương phản cao</button><button id="agenda">Lịch và hướng dẫn</button><strong role="status"></strong>'
const panel = document.createElement('dialog')
panel.className = 'comfort-info'
panel.setAttribute('aria-label', 'Lịch và hướng dẫn')
panel.innerHTML = '<button>Đóng</button><div></div>'
document.body.append(panel)
document.querySelector('.topbar').after(bar)
for (const k of ['large', 'contrast']) {
  const b = bar.querySelector('#' + k)
  function set(on) {
    b.setAttribute('aria-pressed', String(on))
    document.body.classList.toggle('care-' + k, on)
  }
  set(localStorage.getItem('care-' + k) === '1')
  b.onclick = () => {
    set(!document.body.classList.contains('care-' + k))
    localStorage.setItem('care-' + k, b.getAttribute('aria-pressed') === 'true' ? '1' : '0')
  }
}
bar.querySelector('#agenda').onclick = () => panel.showModal()
panel.querySelector('button').onclick = () => panel.close()
let last,
  disconnected = false
function status() {
  const s = last || {}
  const next =
    disconnected || !navigator.onLine || s.offline
      ? 'Mất kết nối · Kiểm tra mạng và thử lại'
      : document.querySelector('.talk-state')
        ? '' // Màn đang gọi đã ghi trạng thái ngay trên câu hỏi.
        : s.speaking
          ? 'Đang phản hồi'
          : s.busy
            ? 'Đang xử lý'
            : s.listening
              ? 'Đang nghe'
              : ''
  const text = bar.querySelector('strong')
  if (text.textContent !== next) text.textContent = next
}
export function connection(lost) {
  disconnected = lost
  status()
}
window.addEventListener('offline', status)
window.addEventListener('online', status)
export function comfort(s, esc) {
  last = s
  status()
  const a = s.agenda?.person === s.personId ? s.agenda : null
  const node = panel.querySelector('div')
  const html = `<h2>${esc(s.voiceBrandname || 'CareLoop')}</h2><p>Phòng khám ngoại trú · Mô phỏng</p>
 <h3>Lịch dùng thuốc và tái khám</h3>${a ? `<p>${esc(a.med)} · ${esc(a.schedule)}</p><p>Tái khám sau ${esc(a.days)} ngày theo hồ sơ mẫu. Chưa có giờ hẹn xác nhận.</p><h3>Cuộc gọi gần đây</h3>${a.calls.map((c) => '<p>' + new Date(c.created).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ' · ' + esc(c.label) + '</p>').join('') || 'Chưa có cuộc gọi'}` : 'Chỉ hiển thị lịch và lịch sử cho hồ sơ mẫu trong chế độ demo cục bộ.'}
 <h3>Cách dùng micro</h3><ol><li>Nhấn nút micro và chọn Cho phép khi trình duyệt hỏi.</li><li>Chờ chữ Đang nghe rồi nói rõ từng câu.</li><li>Nếu micro không hoạt động, mở phần nhập câu trả lời để gõ.</li></ol><p>Dùng Tab để di chuyển, Enter để chọn, Esc để đóng.</p>`
  if (node.innerHTML !== html) node.innerHTML = html
}

// Tiến trình con S4 độc lập: chạy mỗi giây để phát cảnh báo dự phòng sau 45 giây cho ca khẩn chưa nhận
// và quét bảng Outbox (N1) phát thông báo S6. Nếu tiến trình chính dừng, tự động thoát an toàn.
import { connect, escalate } from './store.js'
const db = connect(process.argv[2])
process.on('disconnect', () => process.exit())
setInterval(() => escalate(db), 1000)

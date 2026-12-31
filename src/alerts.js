// Tiến trình con S4 độc lập: chạy mỗi giây để báo dự phòng khi ca khẩn quá hạn tiếp nhận, rà mức nguy cơ
// và quét bảng Outbox (N1) phát thông báo S6. Nếu tiến trình chính dừng, tự động thoát an toàn.
import { connect, tick } from './store.js'
const db = connect(process.argv[2])
process.on('disconnect', () => process.exit())
setInterval(() => tick(db), 1000)

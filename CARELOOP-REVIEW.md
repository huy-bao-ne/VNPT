# CareLoop · Đối chiếu đề án Track 1

[← Về trang chính](README.md)

Đã kiểm tra bằng dữ liệu giả. Chưa thẩm định lâm sàng hay gọi số điện thoại thật. Bốn gạch đầu dòng dưới đây là kết quả của lần rà soát đầu, khi SmartBot còn 16 ý định. Số đo mới nhất ở [Kiểm thử và kết quả đo](docs/RESULTS.md).

- SmartVoice đọc và nhận dạng đúng một câu yêu cầu gặp điều dưỡng, SmartBot trả human. WAV tổng hợp 22.050 Hz được chuyển sang 16.000 Hz trong công cụ thử.
- Sau thử lại kết nối, 12/16 câu chính có nhãn khớp. Bốn câu thiếu nhãn gồm headache, symptom, xin_chao, fallback. Thử riêng câu trong bộ huấn luyện cho kết quả khớp thêm headache và symptom. Không tính các câu này vào kết quả ban đầu.
- Thử tải SQLite riêng với 10.000 hồ sơ, 100.000 cuộc gọi, 50 luồng, 2.000 yêu cầu, không lỗi. Khoảng 366 yêu cầu/giây. P95 trang tổng quan và lịch sử 755 ms, mở ca khẩn 13 ms. Không đo tải tổng đài, SmartBot hay tốc độ phát giọng.
- Đã thêm hàng đợi 5 ca khẩn gần hạn, phiếu 4 tuần và bộ nhớ đệm tối đa 8 bộ lọc lịch mỗi phiên bản dữ liệu.

| Hạng mục trong đề án | Đã có trong mã | Còn thiếu hoặc cần xác minh |
| --- | --- | --- |
| Gọi định kỳ bằng điện thoại phổ thông | Lịch phân nhóm, danh sách theo trang, hàng đợi và giao diện mô phỏng | Xác minh cuộc gọi hai chiều qua tổng đài, trạng thái bắt máy và lịch chạy thực tế |
| Xác minh, nghe và hỏi lại | Xác minh năm sinh, SmartVoice, quy tắc an toàn và ánh xạ 23 ý định SmartBot, huấn luyện bằng 2.754 câu | Mới đo bằng giọng máy ba miền. Cần thử giọng người thật và nói chen qua loa, micro thật |
| So với mức thường ngày | Lịch sử số đo, CUSUM, nhập số đo thiết bị, hồ sơ mẫu | Cần ngưỡng được đơn vị y tế duyệt và nguồn dữ liệu thiết bị có xác thực |
| Thuốc và tái khám | Ước tính số viên, hỏi đếm lại, đối chiếu tên, chuyển ca, gọi xác nhận đã có thuốc | Cần đơn và ngày hẹn từ HIS, quy trình xác minh đã lĩnh thuốc để đối chiếu tỷ lệ phát hiện |
| Khẩn cấp | Quy tắc ưu tiên, thông báo mô phỏng, người trực dự phòng, nhật ký nhận ca | Chưa chứng minh hai đường báo độc lập khi hạ tầng lỗi. Cần xác nhận giao nhận thực từ tổng đài và người trực |
| Điều dưỡng xử lý | Hàng đợi, câu gốc, bàn giao, đóng ca theo lời xác nhận. Nghe ghi âm và đóng ca kèm lý do là việc của bác sĩ | Kiểm tra quyền truy cập, lưu và hủy ghi âm trên môi trường triển khai. Không phải mọi lượt nhập chữ đều có âm thanh |
| Quy mô, dữ liệu và vận hành | SQLite demo, cấu hình PostgreSQL và Redis, phân quyền và nhật ký | Lịch vẫn đọc metadata toàn danh sách khi làm mới bộ nhớ đệm. Cần đo tải, thử phục hồi và xác minh nơi lưu trữ trước khi dùng dữ liệu thật |

## Quy tắc mới trong bản rà soát

- Ca Sắp hết thuốc chỉ tự đóng khi lời xác nhận nói rõ đã có hoặc nhận thuốc. Câu chung chung sẽ được hỏi lại. Bác sĩ vẫn có thể đóng thủ công kèm lý do.
- Bảng bàn giao tra cuộc gọi gần nhất bằng mã ca. Nếu chưa được giúp, không bắt máy, xác minh thất bại, phát sinh ca khác hoặc cuộc gọi kết thúc mà ca vẫn mở, nhân viên có thể tiếp tục xử lý.
- S1 chuyển điều dưỡng khi nhỡ cả hôm qua và hôm nay theo giờ Việt Nam trong cùng chuỗi. Giữ quy tắc bổ sung của demo là bốn lần nhỡ liên tiếp. Ghi đúng lý do và dùng lại ca mất liên lạc đang mở. Nếu đang gọi xác nhận thì gắn với ca gốc.
- Tổng quan tính tỷ lệ xác nhận trên tất cả ca đóng trong 24 giờ bằng sự kiện đóng cuối cùng. Ca thiếu bằng chứng vẫn nằm trong mẫu số.
- Chỉ số 90 giây lấy ca ưu tiên 0 mở trong 24 giờ đã qua đủ 90 giây. Ca chưa nhận vẫn nằm trong mẫu số. Thời điểm nhận trên web chưa chứng minh người thân hay tổng đài đã nhận tin. Mẫu rỗng hiển thị “Chưa có ca”.

## Các mốc cần đo khi đội cho phép

1. Đếm số câu khẩn bị bỏ sót trên 300 câu qua đường điện thoại. Mục tiêu bằng 0.
2. Ghi thời gian tiếp nhận 50 tình huống gồm rớt máy và người bệnh ở một mình. Mục tiêu ít nhất 48 ca trong 90 giây.
3. Ghi 200 lượt nói của 10 người dùng thử. Mục tiêu cắt lời tối đa 5% và độ trễ trung vị tối đa 1,2 giây.
4. So sánh số người theo dõi trên cùng số giờ điều dưỡng và đối chiếu ca thiếu thuốc với kết quả xác minh độc lập. Chưa thể kết luận tăng năng suất gấp 5 lần từ dữ liệu demo.

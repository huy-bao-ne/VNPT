# Phân loại nguy cơ bốn mức

Bản nháp `NC-v0.1` cho hồ sơ mẫu, **chưa được chuyên gia y tế thẩm định**. Không dùng để chẩn đoán, loại trừ cấp cứu hoặc chăm sóc bệnh nhân thật.

## Bốn mức

| Mức | Khi nào | Hệ thống tự làm |
| --- | --- | --- |
| 🟢 Ổn định | Có cuộc gọi trong 14 ngày và không ghi nhận dấu hiệu nào bên dưới | Giữ nguyên lịch gọi định kỳ |
| 🟡 Cần theo dõi | Một triệu chứng nhẹ chưa liên quan bệnh nền, huyết áp lệch dần, nhỡ máy từ 2 lần liên tiếp, hoặc vừa xử lý xong dấu hiệu trước đó | Đề xuất gọi hỏi thăm bổ sung lúc 9 giờ hôm sau, bác sĩ duyệt mới vào lịch |
| 🟠 Cần nhân viên y tế can thiệp | Triệu chứng liên quan trực tiếp tới bệnh nền, lặp lại hoặc nặng lên, từ 2 nhóm dấu hiệu cùng lúc, huyết áp vượt ngưỡng phác đồ, hoặc báo vẫn chưa được hỗ trợ | Mở ca và báo bác sĩ |
| 🔴 Khẩn cấp | Dấu hiệu khẩn trong lời kể, ca khẩn chưa đóng, hoặc huyết áp ở ngưỡng nguy kịch | Mở ca khẩn, báo người trực, quá hạn chưa ai nhận thì chuyển người dự phòng |

Người chưa có cuộc gọi trong 14 ngày được ghi ⚪ **Chưa đủ dữ liệu**, không xếp vào Ổn định, và nằm trong danh sách cần gọi để thu thập thêm thông tin.

## Cách kết hợp

- **Triệu chứng:** lấy từ lời người bệnh trong 7 ngày và các ca chưa đóng. Câu phủ định và lời kể về người khác không được tính.
- **Bệnh nền:** không tự nâng mức. Bệnh nền chỉ nâng mức khi đi cùng triệu chứng liên quan, ví dụ sưng chân ở người suy tim.
- **Lịch sử hội thoại:** triệu chứng lặp lại ở nhiều cuộc gọi, gọi lại vẫn chưa được hỗ trợ, dấu hiệu vừa xử lý trong 3 ngày (7 ngày với dấu hiệu khẩn).
- **Số đo:** dùng ngưỡng huyết áp trong phác đồ của từng người, chỉ tính số đo trong 7 ngày.

Mức cuối cùng là mức cao nhất trong các lý do. Mỗi lý do kèm câu nói gốc, thời điểm và mã ca. Hệ thống tính lại mức của từng ngày trong 7 ngày để thấy ai đang tăng.

Đây là quy tắc cố định trong [risk.js](../src/clinical/risk.js), không phải điểm số do mô hình sinh ra. Kho tra cứu ở [KNOWLEDGE.md](KNOWLEDGE.md) chỉ cung cấp đường dẫn đọc thêm về bệnh nền, không tham gia tính mức.

## Hành động tự động

Mức được tính lại ngay khi có cuộc gọi, số đo hoặc ca được đóng, và rà lại mỗi 10 phút vì mức còn đổi theo thời gian. Phần xử lý nằm ở [risk-actions.js](../src/clinical/risk-actions.js).

- **Không mở ca trùng.** Mỗi vấn đề của một người chỉ có một ca đang mở. Cuộc gọi hoặc số đo sau về cùng vấn đề được ghi thêm vào ca đó. Dấu hiệu khẩn khác vẫn là ca mới.
- **Báo khẩn lại thì phải nhận lại.** Ca đã tiếp nhận mà người bệnh gọi báo khẩn tiếp sẽ quay về **Chờ nhận** và tính giờ lại từ đầu.
- **Không tự đóng ca.** Mức giảm không làm ca nào đóng theo. Ca chỉ đóng khi bác sĩ hoàn tất, hoặc người bệnh xác nhận đã được hỗ trợ trong cuộc gọi lại.
- **Đã xem khác với tiếp nhận.** Bấm **Đã xem** được ghi lại nhưng không dừng đồng hồ chuyển dự phòng.
- **Thời hạn chuyển dự phòng** mặc định 45 giây, quản trị viên đặt từ 15 đến 300 giây ở **Ca trực & Đầu số**.
- **Lịch sử** giữ mức trước, mức sau, lý do, hành động và mã ca. Lỗi ở bước phân loại không làm mất ca khẩn vừa mở.

Mọi thông báo, tin nhắn và liên hệ 115 đều là mô phỏng.

## Đo thử

Trên [450 câu mẫu ba miền](sentences-450.json), 300 câu gắn nhãn khẩn đều lên mức khẩn cấp và 150 câu còn lại không câu nào bị báo khẩn. Đây là câu do dự án soạn, một phần luật cũng được viết theo bộ này, nên kết quả không phản ánh độ chính xác với người bệnh thật.

## Cần chuyên gia y tế quyết định

- [ ] Danh sách dấu hiệu và mức khi đứng riêng, xem trong **Phác đồ & Câu hỏi AI** ở cổng bác sĩ.
- [ ] Bệnh nền nào làm tăng mức của từng dấu hiệu.
- [ ] Các mốc 14 ngày, 7 ngày, 3 ngày, 2 lần nhỡ máy.
- [ ] Thời hạn chuyển dự phòng và giờ gọi hỏi thăm bổ sung.
- [ ] Hai nhóm dấu hiệu nhẹ cùng lúc có nên lên mức can thiệp không.
- [ ] Thời hạn liên hệ cho từng mức.
- [ ] Đo độ nhạy và tỉ lệ báo thừa trên dữ liệu đã được bác sĩ gán nhãn.
- [ ] Nội dung và nguồn của kho tra cứu.

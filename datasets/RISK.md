# Phân loại nguy cơ bốn mức

[← Về trang chính](../README.md)

Bản nháp `NC-v0.1` cho hồ sơ mẫu, **chưa được chuyên gia y tế thẩm định**. Không dùng để chẩn đoán, loại trừ cấp cứu hoặc chăm sóc bệnh nhân thật.

## Bốn mức

| Mức                             | Khi nào                                                                                                                                                       | Hệ thống tự làm                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 🟢 Ổn định                      | Có cuộc gọi trong 14 ngày và không ghi nhận dấu hiệu nào bên dưới                                                                                             | Giữ nguyên lịch gọi định kỳ                                                |
| 🟡 Cần theo dõi                 | Một triệu chứng nhẹ chưa liên quan bệnh nền, huyết áp lệch dần, nhỡ máy từ 2 lần liên tiếp, hoặc vừa xử lý xong dấu hiệu trước đó                             | Đề xuất gọi hỏi thăm bổ sung lúc 9 giờ hôm sau, bác sĩ duyệt mới vào lịch  |
| 🟠 Cần nhân viên y tế can thiệp | Triệu chứng liên quan trực tiếp tới bệnh nền, lặp lại hoặc nặng lên, từ 2 nhóm dấu hiệu cùng lúc, huyết áp vượt ngưỡng phác đồ, hoặc báo vẫn chưa được hỗ trợ | Mở ca và báo bác sĩ                                                        |
| 🔴 Khẩn cấp                     | Dấu hiệu khẩn trong lời kể, ca khẩn chưa đóng, hoặc huyết áp ở ngưỡng nguy kịch                                                                               | Mở ca khẩn, báo người trực, quá hạn chưa ai nhận thì chuyển người dự phòng |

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

## Ngưỡng giám sát cuộc gọi

Các số dưới đây do nhóm đặt cho buổi thử, chưa được thẩm định lâm sàng. Quản trị viên đổi được trong giới hạn cho phép ở **Ca trực & Đầu số**. Mã nguồn ở `src/clinical/call-monitor.js`.

| Ngưỡng                                                    | Mặc định | Giới hạn |
| --------------------------------------------------------- | -------- | -------- |
| Cuộc gọi thường, hỏi lại sau khi im lặng                  | 10 giây  | 5–60     |
| Đang có ca khẩn hoặc nguy cơ cao, hỏi lại sau khi im lặng | 5 giây   | 3–30     |
| Chờ trả lời sau mỗi lần hỏi lại                           | 8 giây   | 4–30     |
| Không dùng micro, hỏi lại sau khi không chạm màn hình     | 45 giây  | 15–300   |
| Coi là mất kết nối khi hết tín hiệu                       | 15 giây  | 8–60     |
| Tự gọi lại ca khẩn                                        | 10 giây  | 5–120    |
| Tự gọi lại cuộc gọi thường                                | 120 giây | 30–3600  |
| Đổ chuông mỗi lần gọi lại                                 | 30 giây  | 15–90    |
| Số lần tự gọi lại                                         | 3 lần    | 1–5      |

- Khi không nghe được giọng, thời gian chờ trả lời và thời gian hỏi lại của ca khẩn dài gấp đôi, vì chỉ biết người bệnh còn đó qua thao tác chạm.
- Cảnh báo khẩn gửi ngay khi nhận ra dấu hiệu nguy hiểm, không phụ thuộc ngưỡng nào ở trên.
- Im lặng, mất mạng và lỗi micro chỉ cho biết **mất liên lạc**. Hệ thống không suy ra người bệnh ngất.
- Câu nói dở được đoán từ từ nối ở cuối câu như “và”, “nhưng”, nên có thể đoán sai.

Cần thẩm định ít nhất ba việc trước khi dùng thật: thời gian im lặng phù hợp với người cao tuổi nói chậm, số lần và khoảng cách gọi lại, và người phải nhận báo khi gọi lại không được.

## Xu hướng trong báo cáo

Báo cáo cho bác sĩ so 7 ngày gần nhất với 7 ngày trước đó và 30 ngày gần nhất với 30 ngày trước đó.

| Nội dung                           | Cách tính ở bản thử                                                    |
| ---------------------------------- | ---------------------------------------------------------------------- |
| Huyết áp tăng hoặc giảm            | Trung bình tâm thu lệch từ 5 mmHg và mỗi giai đoạn có ít nhất 3 lần đo |
| Nguy cơ tăng hoặc giảm             | Mức hiện tại so với mức ở đầu giai đoạn, theo bốn mức ở trên           |
| Số lần báo triệu chứng, quên thuốc | Đếm theo cuộc gọi, mỗi cuộc tính một lần, theo lời người bệnh          |

Thiếu số đo thì báo cáo ghi rõ là chưa đủ, không suy ra là ổn. Các ngưỡng này là bản nháp, cần chuyên gia y tế thẩm định.

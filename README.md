# CareLoop · Bản thử cổng điều dưỡng

Bản thử cho đội 2 Con Báo UIT, VNPT AI Hackathon Track 1. Phạm vi là vòng hỏi thăm người bệnh ngoại trú sau khám, phát hiện vấn đề, tiếp nhận và gọi lại xác nhận kết quả theo mục 5.3 của đề xuất.

**Chỉ dùng hồ sơ, số đo và lời thoại giả.** Không có cuộc gọi, SMS hay tín hiệu cấp cứu thật. Bộ luật minh họa có thể nhận sai hoặc bỏ sót. Không dùng bản này để theo dõi sức khỏe hay ra quyết định y tế.

## Chạy trên máy

Cần Node.js 24 trở lên. Trên Windows có thể mở `CareLoop.cmd`, hoặc cài gói và chạy từ PowerShell rồi truy cập [CareLoop](http://127.0.0.1:3210):

```powershell
npm.cmd ci
npm.cmd start
```

Dữ liệu mẫu khởi tạo một lần trong `data/demo.sqlite`. Để mở một phiên sạch ở cổng khác mà vẫn giữ bản cũ:

```powershell
$env:PORT = "3211"
$env:CARELOOP_DB = "data/demo-$([DateTime]::Now.Ticks).sqlite"
node server.js
```

## Kịch bản trình diễn khoảng 2–3 phút

1. Chọn **Mô phỏng cuộc gọi** và hồ sơ Nguyễn Thị Lan (chú ý dòng gợi ý đếm thuốc trước cuộc gọi). Bấm **Bắt đầu cuộc gọi**, chọn **1954**. Thử nhập sai năm sinh hai lần ở cuộc khác để xem cách dừng xác minh mà không nhắc tới bệnh hay thuốc.
2. Chọn **Chiều mang dép thấy hơi chật.** Trợ lý hỏi lại, chọn **Chân bác sưng lên.** Mở ca vừa tạo, xem **Phiếu tóm tắt A4** bên dưới thông tin ca và bấm vào một dòng tóm tắt để nhảy tới đúng lượt lời thoại gốc.
3. Bấm **Tiếp nhận ca** rồi **Gọi lại xác nhận**, xác minh năm sinh. Chọn **Chưa được hỗ trợ.** để thấy ca vẫn mở, sau đó gọi lại và chọn **Đã được hỗ trợ rồi.** để đóng ca (hoặc đóng thủ công kèm lý do cụ thể).
4. Mở cuộc mới và bấm **Phím 5 · Báo khẩn** ngay ở bước hỏi năm sinh. Mở nhật ký ca để xem thông báo mô phỏng cho người trực và người thân (nếu hồ sơ có đồng ý), cùng cảnh báo dự phòng tự động sau 45 giây chưa nhận ca.
5. Thử câu đếm thuốc **Còn hai viên, tuần sau con bác mới về.** hoặc đọc huyết áp **Huyết áp sáng nay 165/98.** Mở mục **Người bệnh**, chọn hồ sơ **Trần Văn Minh (`NB-0002`)** để xem mốc riêng 21 lần đo đầu và cảnh báo xu hướng tăng chậm theo CUSUM (`h = 10`).
6. Mở cuộc gọi mới và bấm **Không bắt máy** qua các lượt gọi nhắc liên tiếp để xem 4 bậc xử lý gọi nhỡ S1 (hẹn 15 phút, 60 phút kèm SMS, nhắn người thân chưa phải báo khẩn, và mở ca sau 2 ngày).

## Cấu trúc

| Thành phần                        | Chức năng                                                                                          |
| --------------------------------- | -------------------------------------------------------------------------------------------------- |
| `server.js`                       | Máy chủ HTTP nội bộ trên `127.0.0.1`, phục vụ giao diện, API ca trực và cổng thoại                 |
| `web/`                            | Giao diện điều dưỡng tiếng Việt, ghi âm WAV 16 kHz hoặc Web Speech, danh sách ca và hồ sơ          |
| `src/dialogue.js`                 | Xác minh năm sinh, luật khẩn S2 tách vế phủ định/mơ hồ, đếm thuốc A6, xử lý gọi lại                |
| `src/assistant.js`                | Phân loại ý định A2 (TF-IDF cục bộ hoặc LLM), chặn câu hỏi đổi liều/kê đơn, kiểm tra nền A5        |
| `src/safety.js`                   | Che danh tính G3 (họ tên không dấu/lệch âm, địa chỉ, SĐT, giữ tên thuốc) và kiểm tra khẩn A3       |
| `src/cusum.js`                    | Khóa mốc huyết áp 21 lần đầu, xét ngưỡng tuyệt đối, tính CUSUM (`h = 10`) và ước tính thuốc A6     |
| `src/summary.js`                  | Lập phiếu tóm tắt A4 gắn từng dòng với lượt lời thoại gốc và hàm đối chiếu sai lệch                |
| `src/voice.js`                    | Kết nối VNPT SmartVoice STT v3 và TTS v2, kiểm tra định dạng WAV, giới hạn luồng và cache âm thanh |
| `src/store.js`                    | 12 hồ sơ mạn tính và chuỗi huyết áp mẫu trên SQLite WAL, quản lý ca, sự kiện S4 và gọi nhỡ S1      |
| `src/database.js`, `src/views.js` | Hàng đợi worker tách luồng ghi ưu tiên việc khẩn và 2 luồng đọc phân trang                         |
| `src/alerts.js`                   | Tiến trình con quét ca khẩn mỗi giây, ghi cảnh báo dự phòng một lần sau 45 giây                    |
| `tests/`                          | Kiểm thử luồng nghiệp vụ, SmartVoice, bộ chỉ tiêu mục 4.3, trình duyệt và chịu tải                 |

### API cục bộ

Gửi JSON với `Content-Type: application/json` (riêng `/api/voice/stt` nhận `audio/wav` PCM mono 16-bit, 16 kHz).

| Phương thức và đường dẫn        | Nội dung                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------- |
| `GET /api/state`                | Danh sách hồ sơ, cuộc gọi, ca đang lọc, thống kê 5 ngày và nhật ký gần đây              |
| `GET /api/status`               | Trạng thái cấu hình SmartVoice, LLM và độ bận của các hàng đợi worker                   |
| `GET /api/people/:id`           | Chi tiết hồ sơ, ước tính thuốc A6, chuỗi huyết áp, chỉ số CUSUM và lịch sử ca           |
| `GET /api/cases/:id`            | Thông tin ca, phiếu tóm tắt A4 dẫn câu gốc và nhật ký sự kiện                           |
| `POST /api/calls`               | `{"person":1}` để gọi hỏi thăm, hoặc `{"parent":36}` để gọi lại xác nhận ca đã nhận     |
| `GET /api/calls/:id`            | Trạng thái, các lượt lời thoại và phiếu tóm tắt của một cuộc gọi                        |
| `POST /api/calls/:id/turn`      | `{"text":"1954","version":1}` gửi lượt trả lời mới theo số phần tử hiện tại của `turns` |
| `POST /api/calls/:id/no-answer` | `{}` ghi nhận lượt gọi không bắt máy và tăng bậc nhắc gọi S1                            |
| `POST /api/calls/:id/end`       | `{}` kết thúc cuộc gọi đang mở                                                          |
| `POST /api/cases/:id/take`      | `{}` điều dưỡng tiếp nhận ca                                                            |
| `POST /api/cases/:id/close`     | `{"note":"Đã xác nhận tại quầy."}` đóng ca thủ công với lý do từ 8 đến 500 ký tự        |
| `POST /api/voice/stt`           | Nhận dữ liệu nhị phân WAV 16 kHz, trả về `{"transcript":"..."}` qua VNPT SmartVoice     |
| `POST /api/voice/tts`           | `{"callId":1,"version":1}` hoặc `{"caseId":1}` trả về âm thanh WAV từ VNPT SmartVoice   |

### SmartVoice và mô hình cục bộ tùy chọn

Sao chép `.env.example` thành `.env` trên máy cá nhân để điền khóa `VNPT_STT_*` và `VNPT_TTS_*` khi thử giọng thật của VNPT SmartVoice (không đưa `.env` vào Git). Khi chưa điền khóa, giao diện tự dùng giọng đọc và micro của trình duyệt.

Mặc định phần hội thoại và kiểm tra an toàn chạy bằng luật cùng bộ phân loại cục bộ. Nếu có máy chủ tương thích OpenAI JSON Schema tại `http://127.0.0.1:11434/v1/chat/completions`, có thể đặt `CARELOOP_MODEL` (cho A3) và `CARELOOP_CHAT_MODEL` (cho A2). Mô hình chỉ trả nhãn JSON để chọn nhánh câu đã duyệt, không phát câu tự sinh; quá thời gian chờ hoặc sai schema đều quay về luồng cục bộ.

### Kiểm thử

```powershell
npm.cmd test
npm.cmd run test:ui
npm.cmd run test:load
```

`npm.cmd test` chạy toàn bộ kiểm thử luồng nghiệp vụ, tích hợp SmartVoice và bộ đánh giá kỹ thuật theo mục 4.3. `test:ui` chạy Playwright Core trên Microsoft Edge có sẵn (đổi bằng `BROWSER_CHANNEL`, đặt `SHOTS=1` để xuất ảnh vào `test-results/`).

## Việc tiếp theo cho đội

1. Nối đường gọi SIP/Voice Brandname thử nghiệm khi được cấp đầu số, lưu tệp âm thanh mã hóa theo từng lượt với hạn tự xóa và đo độ trễ thực tế trên đường thoại.
2. Mở rộng bộ câu thử theo ba vùng giọng Bắc, Trung, Nam với bản thu âm người cao tuổi thật có đồng ý.
3. Hoàn thiện lớp phân quyền WSO2/Keycloak và tách ba kho dữ liệu riêng (danh tính, sức khỏe, ghi âm) trước khi thử nghiệm lâm sàng. Không mở cổng bản demo này ra mạng công cộng.

Giao diện dùng Inter (OFL 1.1) và Lucide (ISC, kèm điều khoản MIT cho phần kế thừa).

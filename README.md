# CareLoop · Bản thử cổng điều dưỡng

Bản thử cho đội 2 Con Báo UIT, VNPT AI Hackathon Track 1. Phạm vi là một vòng hỏi thăm, phát hiện vấn đề, tiếp nhận và xác nhận kết quả theo mục 5.3 của đề xuất.

**Chỉ dùng hồ sơ và lời thoại giả.** Không có cuộc gọi, SMS hay tín hiệu cấp cứu thật. Bộ luật minh họa có thể nhận sai hoặc bỏ sót. Không dùng bản này để theo dõi sức khỏe hay ra quyết định y tế.

## Chạy trên máy

Cần Node.js 24 trở lên. Trên Windows, mở `CareLoop.cmd` trong thư mục đã giải nén rồi truy cập [CareLoop](http://127.0.0.1:3210). Giữ cửa sổ máy chủ mở trong lúc dùng. Nếu đã chạy trên cổng này, tệp lệnh sẽ mở phiên đang chạy.

Bản ZIP kèm các tệp cần thiết của Lucide và Inter để demo bằng văn bản khi ngoại tuyến. Với bản sao từ Git hoặc khi muốn chạy kiểm thử giao diện, cài đầy đủ gói trước bằng `npm ci`. Dùng PowerShell trong thư mục dự án để khởi động bằng tay.

```powershell
npm.cmd start
```

Dữ liệu mẫu khởi tạo một lần trong `data/demo.sqlite`. Để có một phiên mới mà vẫn giữ bản cũ, mở cửa sổ PowerShell khác và chạy các lệnh sau, rồi truy cập [cổng 3211](http://127.0.0.1:3211).

```powershell
$env:PORT = "3211"
$env:CARELOOP_DB = "data/demo-$([DateTime]::Now.Ticks).sqlite"
node server.js
```

## Kịch bản trình diễn khoảng 2 phút

1. Chọn **Mô phỏng cuộc gọi** và hồ sơ Nguyễn Thị Lan. Bấm **Bắt đầu cuộc gọi**, chọn **1954**. Thử chọn 1900 hai lần trong một cuộc khác để xem cách dừng xác minh.
2. Chọn **Chiều mang dép thấy hơi chật.** Trợ lý hỏi lại. Chọn **Chân bác sưng lên.** Mở ca vừa tạo, xem câu nói và lịch sử hội thoại qua mã ca.
3. Bấm **Tiếp nhận ca** rồi **Gọi lại xác nhận**. Xác minh năm sinh. Chọn **Chưa được hỗ trợ.** Ca vẫn mở. Gọi lại lần nữa và chọn **Đã được hỗ trợ rồi.** Kiểm tra kết quả ở tab **Đã đóng**. Điều dưỡng cũng có thể đóng thủ công nếu ghi rõ lý do.
4. Thử một cuộc mới và bấm **Phím 5** ngay khi được hỏi năm sinh. Mở nhật ký để xem thông báo mô phỏng cho người trực và người thân nếu có đồng ý. Đợi ít nhất 46 giây mà chưa nhận ca, đóng và mở lại nhật ký để thấy thông báo dự phòng. Mốc 90 giây là hạn tiếp nhận minh họa.
5. Thử **Còn hai viên, tuần sau con bác mới về.** Sau khi đếm lại, chọn **Bác đếm lại còn hai viên Amlodipin.** Đơn giả có 1 viên mỗi ngày và lịch hẹn sau 7 ngày. Tên không khớp hoặc số lượng không rõ sẽ chuyển nhân viên kiểm tra.

Có thể gõ thay cho câu mẫu. Bấm micro để chuyển giọng thành chữ nếu trình duyệt hỗ trợ, kiểm tra rồi gửi. Giọng đọc, micro và quyền sử dụng do trình duyệt quản lý, có thể gửi dữ liệu ra dịch vụ trực tuyến. **Đọc lại** dùng giọng tổng hợp, hình sóng chỉ minh họa. Bản thử không thu lưu tệp âm thanh. Các câu trả lời xác minh được ẩn khỏi hội thoại đã lưu. Đóng cửa sổ gọi bằng dấu × để tạm dừng, mở lại trong Lịch sử gọi.

## Cấu trúc

| Thành phần | Chức năng |
| --- | --- |
| `server.js` | Máy chủ HTTP chỉ nghe trên 127.0.0.1, phục vụ giao diện và API |
| `web/` | Giao diện tiếng Việt, Web Speech tùy chọn, tìm kiếm, danh sách ca và nhật ký |
| `src/dialogue.js` | Xác minh, câu hỏi, luật S2, đếm thuốc A6, xử lý gọi lại |
| `src/safety.js` | Nhánh A3 tùy chọn, chỉ phân loại theo JSON, không phát câu trả lời tự do |
| `src/store.js` | 12 hồ sơ mẫu, cuộc gọi, ca và sự kiện SQLite, kiểm tra trạng thái trong giao dịch |
| `src/alerts.js` | Tiến trình con kiểm tra ca khẩn mỗi giây, ghi sự kiện dự phòng một lần sau 45 giây |
| `tests/` | Kiểm thử nghiệp vụ và kịch bản trình duyệt với cơ sở dữ liệu tạm |

Luật khẩn xét từng vế theo một số mẫu tiếng Việt. Bản thử chọn hạn tiếp nhận 2 giờ cho ca ưu tiên và 24 giờ cho ca thường. Đây là tham số minh họa. Số cuộc gọi và ca đã đóng tính trong 24 giờ qua. Hai số chờ và đang xử lý tính tại thời điểm tải. Biểu đồ nhỏ lấy 11 mốc cách nhau 12 giờ.

### API cục bộ

Gửi JSON với `Content-Type: application/json`. Mã ca và cuộc gọi trên API là số.

| Phương thức và đường dẫn | Nội dung |
| --- | --- |
| GET /api/state | Danh sách hồ sơ giả, cuộc gọi, ca và nhật ký |
| POST /api/calls | `{"person":1}` để hỏi thăm, hoặc `{"parent":36}` để gọi lại ca đã nhận |
| GET /api/calls/:id | Trạng thái và các lượt của một cuộc gọi |
| POST /api/calls/:id/turn | `{"text":"1954","version":1}`. Truyền số phần tử hiện tại của `turns` để tránh gửi trùng |
| POST /api/calls/:id/end | `{}` để ngừng cuộc gọi |
| POST /api/cases/:id/take | `{}` để nhận ca |
| POST /api/cases/:id/close | `{"note":"Đã xác nhận tại quầy."}` với lý do từ 8 đến 500 ký tự |

### Thử mô hình cục bộ tùy chọn

Mặc định không gọi mô hình. Nếu đã có máy chủ tương thích tại `http://127.0.0.1:11434/v1/chat/completions` hỗ trợ JSON Schema, đặt `$env:CARELOOP_MODEL` bằng tên mô hình đã cài trước khi chạy Node. Kết quả hợp lệ được đánh dấu A3 cạnh lời người nghe. Không gửi lượt xác minh hoặc chờ mô hình khi luật đã nhận diện ca khẩn. Lỗi kết nối, quá 1,5 giây hay sai schema đều trả về luồng luật. Bộ lọc chỉ che một số mẫu tên, địa chỉ và số điện thoại, chưa bảo đảm ẩn danh. Kiểm thử dùng phản hồi giả lập, chưa đánh giá mô hình thật.

### Kiểm thử

```powershell
npm.cmd test
npm.cmd run test:ui
```

Kiểm thử giao diện dùng Playwright Core với Edge đã cài, hỗ trợ đổi kênh bằng `BROWSER_CHANNEL`. Đặt `SHOTS=1` để lưu ảnh vào `test-results/`. Các phép thử phần mềm không phải số đo hiệu năng, độ an toàn hay độ chính xác theo bộ 450 câu của đề xuất.

## Việc tiếp theo cho đội

1. Thay lớp thoại của trình duyệt bằng cổng SmartVoice và đường gọi thử có quyền truy cập. Gắn đoạn âm thanh được phép lưu với từng lượt, đo thời gian chờ và độ trễ trên đường thoại.
2. Kiểm thử bộ câu khẩn, phủ định, mơ hồ theo vùng giọng. Mở rộng tình huống mất kết nối, không bắt máy, cảnh báo có người tiếp nhận và sự cố dịch vụ.
3. Trước bất kỳ thử nghiệm có dữ liệu thật nào, cần thiết kế xác thực và phân quyền, tách kho danh tính, sức khỏe và âm thanh, mã hóa, quản lý đồng ý và thời hạn lưu. Bản demo chưa có WSO2, PostgreSQL, HIS, SmartVoice hay VNPT GenAI, chưa có quy trình lâm sàng được duyệt. Không mở cổng ra mạng.

Giao diện dùng Inter (OFL 1.1) và Lucide (ISC, kèm điều khoản MIT cho phần kế thừa). Tệp giấy phép đi cùng các gói tương ứng.

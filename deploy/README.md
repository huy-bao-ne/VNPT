# CareLoop v0.4.0 · Hướng dẫn chạy thử

[← Về trang chính](../README.md)

Dùng Node.js 24 trở lên. Chạy lệnh tại thư mục chứa `package.json`. Sau khi giải nén mã nguồn, chạy `npm.cmd ci` một lần. Trên Linux có thể thay `npm.cmd` bằng `npm`. Chọn một chế độ vì cả ba cùng dùng cổng 3210.

## Khóa vnFace và SmartVoice

Cổng quản trị viên, mục **Dịch vụ VNPT AI → Khóa kết nối**, cho biết đã có tệp khóa vnFace trên máy chủ Windows hay chưa. Trạng thái này không kiểm tra hiệu lực khóa. Tệp `data/vnface.dpapi` nằm ngoài Git và bản ZIP. Chỉ tiến trình nhập khóa cần ghi tệp. Phần hiển thị trạng thái không giải mã khóa. Để dùng trên máy khác, hãy nhập lại dưới tài khoản Windows chạy CareLoop.

1. Nếu máy chưa có khóa, đến [cổng vnFace](https://console-vnface.vnpt.vn/vi/dashboard), mở menu đơn vị → Quản lý tổ chức → Thông tin tổ chức → Thông tin tích hợp.
2. Trong thư mục dự án, chạy `npm.cmd run vnface:import`. Mở đường dẫn 127.0.0.1 dùng một lần trong 5 phút. Chỉ điền **Token-Channel** và **Access Token**. Tệp mã hóa dùng Windows DPAPI theo người dùng hiện tại. Trình nhập từ chối ghi đè. Không gửi mật khẩu hoặc khóa qua chat.
3. Mở lại **Dịch vụ VNPT AI → Khóa kết nối**. Chưa có luồng đồng bộ điểm danh hoặc dữ liệu khuôn mặt. Cần tài liệu API của gói được cấp trước khi triển khai luồng đó. Docker có kho dữ liệu riêng và không đọc tệp DPAPI của Windows.

### Cấu hình Track 1

- Điền riêng Token ID, Token Key và Access Token cho STT và TTS trong `.env`. Dùng `VNPT_STT_MODE=track1` để gửi WAV qua multipart. Cấu hình cũ không đặt biến này hoặc đặt `v3` dùng WAV nhị phân khi chạy Node. Docker mặc định chọn Track 1. Quyền tóm tắt cần được VNPT cấp cho khóa STT.
- Lấy ba khóa SmartBot trên [Portal Hackathon](https://hackathon.vnptai.io/round-2) và Bot ID trong **Cài đặt chung → Thông tin bot** ở [SmartBot](https://console-smartbot.vnpt.vn/). Điền `VNPT_SMARTBOT_BOT_ID` và ba trường khóa riêng. Không dùng mật khẩu Portal làm khóa. GenAI riêng chỉ dùng khi có URL và bộ khóa dành cho dịch vụ đó.
- Có thể dùng `node deploy/import-portal.js` cho ba trường STT hoặc thêm `--bot-id` để nhập Bot ID. Mở địa chỉ cục bộ được in ra trong vòng 5 phút. Chỉ dùng khi đã có tệp `.env` và các trường đích đều trống. Khởi động lại các tiến trình để nhận cấu hình.
- Bản cục bộ có [49 câu thuộc 7 ý định](../datasets/smartbot-intents.json). Console của đội hiện có 23 ý định, 2.754 câu mẫu, gồm cả hai ý định mặc định. Không nhập lại bộ cũ để đồng bộ. CareLoop nhận đủ 23 nhãn ở bước hỏi thăm. Bảng ánh xạ nằm trong `src/assistant.js`, xem được ở **Dịch vụ VNPT AI → Chạy thử dịch vụ → Hội thoại → VNPT SmartBot**. Số câu mẫu chưa cho biết độ chính xác, xem [VNPT AI Benchmark](../benchmark/README.md).
- SmartReader dùng dịch vụ tệp và OCR của IDG cho ảnh mẫu. `VNPT_SMARTREADER_URL` chỉ dành cho bộ chuyển đổi văn bản tùy chỉnh. Ảnh tự chọn đi qua Tesseract tại máy chủ CareLoop.
- Các tính năng đã bật có thể phát sinh yêu cầu thật khi sử dụng giao diện. Chỉ dùng dữ liệu giả lập. Chế độ chọn vai không mật khẩu chỉ dành cho SQLite trên máy cá nhân. Bật đăng nhập trước khi dùng chung.
- Tài liệu BTC cung cấp cho [STT](https://docs.google.com/document/d/1gUSF0RtTaJj_sJ8Gnoj1eVIeFQRWeUgO/edit), [tóm tắt](https://docs.google.com/document/d/1tPeuOFiDvCfS18GVEs5kX3M7qBaP3zPC/edit), [SmartBot](https://docs.google.com/document/d/1HV0otxYNTRmHgn0jBH5UKSKN7c0LbvwD/edit) và [SmartReader](https://docs.google.com/document/d/1IJtYgaMFJTHODsOJdUeUD4STI8vHFvA5/edit).

### Điều phối cuộc gọi

Hai luồng đọc dùng chỉ mục theo người và lưu tạm danh sách điều phối trong tối đa 2,5 giây, làm mới khi phiên bản dữ liệu thay đổi. Khi phải dựng lại danh sách, hệ thống vẫn đọc thông tin lịch của toàn bộ người bệnh. Việc đếm lịch sử chi tiết chỉ áp dụng cho trang hiện tại. Phiếu xem trước lưu trong bộ nhớ của từng máy chủ, tối đa 128 phiếu. Nếu chạy nhiều máy chủ cần giữ cùng phiên tới cùng máy hoặc chuyển phiếu sang kho dùng chung. Khởi động lại máy chủ sẽ làm hết hiệu lực phiếu.

Khi xác nhận, máy chủ đọc lại những hồ sơ trên phiếu. Tiến trình gọi kiểm tra lại trạng thái trước khi chuyển lịch đến nhà cung cấp. Dữ liệu trong Redis chỉ chứa mã tham chiếu và thông tin điều phối. API cũ gửi đối tượng rỗng vẫn mô phỏng toàn bộ danh sách đủ điều kiện khi không bật tổng đài thật.

## Cụm Windows x64

Trên máy đã có công cụ trong `data/tools`, mở **CareLoop-Cluster.cmd** hoặc chạy `npm.cmd run cluster`. Khi thấy dòng “CareLoop v0.4 ready”, mở http://127.0.0.1:3210. Khi đã có cụm đang chạy, bấm lại tệp CMD sẽ mở trình duyệt.

- Mở `/doctor` và dùng giá trị sau dấu bằng ở dòng `CARELOOP_DOCTOR_PASSWORD` trong `data/cluster.env` để xử lý ca, kiểm định nhận định của AI và duyệt phác đồ.
- Mở `/nurse` và dùng `CARELOOP_NURSE_PASSWORD` để nhận ca, gọi lại, đóng ca và đối chiếu đơn thuốc.
- Mở `/admin` và dùng `CARELOOP_ADMIN_PASSWORD` để xem tải, đổi ca trực, kiểm tra kết nối hoặc hủy khóa ghi âm. Dùng nút tài khoản ở góc trên để đăng xuất.
- Trang `/patient` hỏi `CARELOOP_PATIENT_PASSWORD`. Nếu `data/cluster.env` tạo từ bản cũ, lệnh chạy cụm tự thêm các mật khẩu còn thiếu và giữ nguyên các dòng khác.
- Dùng Ctrl+C tại cửa sổ đang chạy hoặc `npm.cmd run cluster:stop` từ cửa sổ khác. Giữ nguyên `data/cluster.env` sau lần khởi tạo đầu tiên. Tệp này cũng chứa mật khẩu cơ sở dữ liệu và khóa nội bộ. Không gửi tệp cho người khác.
- Dữ liệu thử lưu ở `data/native04`. Gateway dùng cổng 3210, voice 3211, PostgreSQL 55435, Redis 56405. Tất cả chỉ lắng nghe trên 127.0.0.1.

### Chuẩn bị công cụ trên máy Windows mới

Bản ZIP chỉ chứa mã nguồn. Chỉ cần phần này khi chưa có PostgreSQL và Redis trong `data/tools`. Các lệnh dưới đây dùng bản Redis do cộng đồng đóng gói cho Windows để thử cục bộ.

```powershell
New-Item -ItemType Directory -Force data/tools | Out-Null
npm.cmd install --prefix data/tools --ignore-scripts --no-audit --no-fund @embedded-postgres/windows-x64@16.16.0-beta.19
$url = 'https://github.com/redis-windows/redis-windows/releases/download/8.12.2/Redis-8.12.2-Windows-x64-msys2.zip'
Invoke-WebRequest -Uri $url -OutFile data/tools/redis.zip
if ((Get-FileHash data/tools/redis.zip -Algorithm SHA256).Hash -ne '885BBE7C561448D65B7330A74B173A215A9003EF6299EAF765D6E0F9F775C16A') { throw 'Sai mã kiểm tra Redis' }
Expand-Archive -LiteralPath data/tools/redis.zip -DestinationPath data/tools/redis
npm.cmd run cluster
```

## Docker Compose

```powershell
npm.cmd run config
docker compose --env-file data/cluster.env -f deploy/docker-compose.yml up -d --build
docker compose --env-file data/cluster.env -f deploy/docker-compose.yml ps
docker compose --env-file data/cluster.env -f deploy/docker-compose.yml down
```

Dòng cuối dùng để dừng sau khi thử. Nếu đã điền thông tin VNPT trong `.env`, thêm `--env-file .env` **trước** `--env-file data/cluster.env`. Bản Docker có volume riêng. Schema đang dùng là `deploy/sql/runtime.sql`. Không chạy `init-schemas.sql` của thiết kế cũ. Cấu hình Compose chưa được chạy trên máy kiểm thử Windows do thiếu Docker.

Muốn chạy thêm PhoBERT và XLM-R để đối chiếu, chép trọng số theo [AI Service](../ai-service/README.md#trọng-số), đặt `AI_INFERENCE_ENABLED=true` rồi thêm `--profile models` ngay trước `up`.

## SQLite ngoại tuyến

Mở **CareLoop.cmd** hoặc chạy `npm.cmd start`. Khi chạy ngoại tuyến và chưa bật mật khẩu, chọn cổng bệnh nhân, bác sĩ, điều dưỡng hoặc quản trị viên ở trang gốc là vào thẳng. Để bắt buộc đăng nhập, đặt `CARELOOP_SECURE=1` và mật khẩu riêng từng vai trò dài tối thiểu 12 ký tự trong `.env`. Bảng hồ sơ và cuộc gọi nằm ở `data/demo.sqlite`. Cụm PostgreSQL khởi tạo độc lập với 60 hồ sơ mẫu. Không tự nhập hồ sơ SQLite cũ.

## Kiểm tra trong 3 phút

1. Ở cổng quản trị viên, mở **Ca trực & Đầu số**, chỉnh bác sĩ trực chính và dự phòng. Ở cổng bác sĩ, mở **Mô phỏng cuộc gọi**, nhấn phím 5. Xem lịch sử ca và tên người nhận. Nếu chưa tiếp nhận, sau 45 giây kiểm tra báo dự phòng. Không có SMS hay cuộc gọi cấp cứu thật.
2. Tạo cuộc gọi khác, xác minh năm sinh. Chọn lưu đoạn ghi âm cho lượt hiện tại, cấp quyền micro, nói và dừng. Nếu chưa có STT thì nhập lời vừa nói. Khi lượt này mở ca và hồ sơ cho phép ghi âm, mở ca đó với vai bác sĩ và chọn **Nghe bản ghi micro**. Nhãn **Âm mẫu** dành cho dữ liệu khởi tạo. Ca mới chỉ nhập chữ không sinh tệp âm thanh.
3. Với vai bác sĩ, mở **Đối chiếu đơn thuốc**, chọn đơn mẫu, đọc và đối chiếu, xác nhận đúng hồ sơ rồi khởi động lại và kiểm tra đơn. Với vai quản trị viên, mở **Dịch vụ VNPT AI**, thao tác đồng bộ HIS không thay đổi hồ sơ khi chưa có kết nối. Với vai bác sĩ, mở **Cuộc gọi AI** và chuyển trang để xem đủ danh sách.

## Dịch vụ và giới hạn

- Gateway quản lý phiên, phân quyền và hồ sơ. Luồng dữ liệu có một luồng ghi ưu tiên ca khẩn và hai luồng đọc mỗi tiến trình. Hàng chờ có giới hạn và trả 503 khi đầy. PostgreSQL dùng khóa giao dịch để tuần tự hóa các lượt ghi nghiệp vụ. Chưa kiểm chứng khả năng mở rộng nhiều gateway. Các phiên ghi âm tạm thời nằm trong RAM của gateway hiện tại.
- Voice chuyển WAV mono 16 kHz 16 bit sang SmartVoice STT và gửi câu do hệ thống chọn sang TTS. Điền riêng ba thông số của từng bộ STT và TTS trong `.env.example` vào `.env` rồi khởi động lại. Khi dùng trình duyệt để nhận giọng nói, trình duyệt có thể sử dụng dịch vụ riêng. Chỉ thử bằng dữ liệu giả.
- AI nhận văn bản đã qua bước che định danh qua BullMQ. Khi hàng đợi bận hoặc AI dừng, ứng dụng dùng phân loại cục bộ. Phím 5 bỏ qua hàng đợi AI. Tiến trình cảnh báo kiểm tra các ca cần báo tiếp mỗi giây. Thông báo vẫn mô phỏng.
- Khi bấm gửi lịch, BullMQ xếp việc theo từng hồ sơ và thời điểm, kiểm tra lại lần gọi gần nhất trước khi gửi, giới hạn 10 việc mỗi giây và tối đa 4 lần thử. Khi chuyển cấu hình giữa giả lập và thật, các việc cũ khác chế độ bị bỏ qua. Đây là lịch theo đợt, chưa có tổng đài nhận cuộc gọi hay đồng bộ kết quả từ nhà mạng.
- Adapter HIS dự kiến GET `/outpatient/appointments?cursor=...` trả về `{items, nextCursor}`. Mỗi bản ghi cần `pseudoId, med, days, daily, elapsedDays, dispensed`. Chỉ cập nhật hồ sơ đã ghép mã, lỗi sẽ hoàn tác cả đợt. POST `/outpatient/summaries` cần trả `receiptId`. Adapter vnCallbot dự kiến POST `/campaigns` với `Idempotency-Key` và số `queuedCalls` được xác nhận. Cần đối chiếu hợp đồng HIS, vnCallbot và GenAI của đơn vị triển khai trước khi dùng thật.
- Tệp D3 được mã hóa trên ổ đĩa, khóa nằm trong cơ sở dữ liệu. D1 và D2 là bảng logic, bảng people vẫn có cả thông tin định danh và lâm sàng. Tài khoản dùng chung theo vai trò. Bản này chỉ phục vụ hackathon với dữ liệu mẫu.

## Kiểm thử và cách đọc số đo

Số liệu dưới đây thuộc bản v0.4 trước khi bổ sung Kho dữ liệu. Bản cập nhật chưa chạy lại các phép đo này. Thử tải mới hơn với VNPT mô phỏng nằm ở [phân tích chi tiết](../benchmark/ANALYSIS.md). `test:ui` hiện dừng giữa chừng, xem [Lệnh kiểm thử](../docs/RESULTS.md#lệnh-kiểm-thử).

```powershell
npm.cmd test
npm.cmd run test:ui
npm.cmd run test:ui -- --secure
npm.cmd run test:voice
$env:LOAD_USERS='1000'
$env:LOAD_ROUNDS='5'
npm.cmd run test:load
```

Bài giao diện dùng Microsoft Edge. Để thử cụm, đặt `DATABASE_URL` và `REDIS_URL` trong môi trường tiến trình tới **hai dịch vụ thử riêng trên 127.0.0.1**. Tài khoản PostgreSQL cần quyền tạo database. Chạy `npm.cmd run test:cluster -- --load`. Bài này tạo database và tiền tố Redis ngẫu nhiên, dọn dữ liệu thử khi kết thúc, chạy bốn tiến trình và dừng AI để kiểm tra dự phòng.

| Bài thử trên máy Windows                                   | Kết quả một lần chạy                                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| PostgreSQL 16 + Redis, 1.000 máy khách đồng thời           | 1.800 yêu cầu thành công trong 3,178 giây. P95 phím 5 đạt 27 ms, tiếp nhận 38 ms, mở cuộc gọi 2.021 ms |
| SQLite, 1.000 máy khách, 5 vòng                            | 10.000 yêu cầu thành công trong 8,304 giây, không thử lại. P95 phím 5 đạt 186 ms                       |
| SmartVoice giả lập thêm 25 ms mỗi yêu cầu đến nhà cung cấp | 1.000 STT và 1.000 TTS thành công, tối đa 6 STT và 4 TTS đồng thời. P95 lần lượt 35 và 69 ms           |

Hai bài HTTP dùng khoảng 10.000 hồ sơ và 100.000 cuộc gọi lịch sử giả lập, cùng một phiên bác sĩ. P95 đo từng loại yêu cầu ở phía máy khách. Kết quả không đại diện cho 1.000 cuộc gọi thoại đồng thời, tải kéo dài, độ chính xác lâm sàng hoặc độ trễ dịch vụ VNPT thực tế.

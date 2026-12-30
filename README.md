# CareLoop · Trợ lý thoại AI và cổng điều dưỡng theo dõi sau khám

Bản MVP Vòng 2 của đội **2 Con Báo UIT** (VNPT AI Hackathon Track 1). Hiện thực hóa kiến trúc 4 khối dịch vụ (27 thành phần chức năng), 60 hồ sơ mạn tính và bộ 450 câu thử theo đề xuất.

**Chỉ dùng hồ sơ, số đo và lời thoại giả lập.** Không thực hiện cuộc gọi viễn thông, SMS hay tín hiệu cấp cứu thật. Không dùng bản này để theo dõi sức khỏe hay ra quyết định y tế.

## Chạy trên máy

Cần Node.js 24 trở lên. Mở `CareLoop.cmd` trên Windows hoặc chạy từ PowerShell rồi truy cập [http://127.0.0.1:3210](http://127.0.0.1:3210):

```powershell
npm.cmd ci
npm.cmd start
```

Triển khai theo mô hình 4 khối container (Ứng dụng gọi & Agent, Cổng API G2, Hồ sơ & Cổng web, PostgreSQL tách 2 schema + SeaweedFS S3):

```powershell
docker compose -f deploy/docker-compose.yml up --build
```

## Các phân hệ trên cổng web

1. **Tổng quan & Quản lý ca (`S5`, `A4`):** Hàng đợi ưu tiên có hạn xử lý (90 giây ca khẩn, 2 giờ ưu tiên, 24 giờ thường), **Phiếu tóm tắt A4** gắn từng dòng với lượt lời thoại gốc, tiếp nhận ca và gọi lại xác nhận trước khi đóng.
2. **Người bệnh — 60 hồ sơ mẫu (`R1`, `D1/D2`, `S3`, `A6`, `G2`):** Tách kho danh tính `D1` với kho lâm sàng ẩn danh `D2` (`pseudoId`), biểu đồ huyết áp khóa mốc 21 lần đo đầu kèm thống kê **CUSUM (`h = 10`)**, ước tính thuốc `A6` trước cuộc gọi, và mô phỏng nhận số đo từ máy đo / đồng hồ thông minh qua cổng `G2`.
3. **Lịch gọi S1 & Thông báo S6 (`Outbox N1`):** Lập lịch theo nhóm nguy cơ (2 cuộc/tuần hoặc 1 cuộc/tuần), hàng đợi 4 bậc gọi nhỡ S1 (15 phút, 60 phút kèm SMS, nhắn người thân chưa phải báo khẩn, mở ca sau 2 ngày) và hộp thư thông báo ghi cùng giao dịch qua bảng `Outbox`.
4. **Kho D1–D3 & Khóa (`D3`, `C3`, `S4`, `G2`):** Mỗi đoạn ghi âm mã hóa **AES-256-GCM** bằng một khóa 256-bit riêng; hỗ trợ giải mã có kiểm quyền kèm ghi `audit_log` và **Hủy khóa C3** (crypto-shredding) khiến tệp mã hóa không thể mở lại. Liên hệ khẩn của phiên gọi chỉ giữ tạm trong RAM của `S4`.
5. **Phác đồ lâm sàng `C4`:** Duyệt phiên bản ngưỡng cảnh báo và bộ câu hỏi bác sĩ cho 4 nhóm bệnh (`THA-v2.1`, `STM-v1.4`, `DTD-v1.8`, `COPD-v1.2`), cấu hình lịch trực chính, trực dự phòng 45 giây, trạm y tế xã và tên hiển thị `VNPT Voice Brandname`.
6. **Hệ sinh thái VNPT (7 dịch vụ nền tảng):** Kết nối **VNPT SmartVoice** (STT v3 / TTS v2), **VNPT GenAI** (A2/A4), **VNPT SmartReader** (OCR đơn thuốc giấy vào `A6/D2`), **VNPT HIS** (đồng bộ lịch hẹn và đẩy phiếu tóm tắt `A4`), **VNPT Voice Brandname** (hiện tên cơ sở y tế trên VinaPhone), **VNPT vnCallbot** (chiến dịch gọi `S1`) và **VNPT Cloud Tier III / S3** (100% dữ liệu y tế tại Việt Nam).
7. **Đo kiểm & 27 khối (`O1/O2`):** Chạy trực tiếp bộ **450 câu thử** (300 khẩn, 150 phủ định/mơ hồ tách riêng 3 vùng Bắc, Trung, Nam), kiểm chứng che danh tính `G3` trên 50 tên thuốc/bệnh, theo dõi ngưỡng chạy nháp `0,5s -> 0,7s` + câu đệm trung tính, xuất `/metrics` chuẩn Prometheus và `/openapi.yaml` chuẩn OpenAPI 3.1 cho WSO2.

## Cấu trúc thư mục

| Đường dẫn                                       | Nội dung                                                                                                              |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `server.js`                                     | Cổng HTTP nội bộ (`127.0.0.1`), điều phối phiên gọi, kiểm quyền JWT G2 và phục vụ giao diện                           |
| `datasets/`                                     | 6 bộ dữ liệu JSON chuẩn: 450 câu 3 miền, 100 gài A2, 100 PII G3, 60 hồ sơ & thuốc A6, 40 hội thoại, 140 chuỗi 60 ngày |
| `src/dialogue.js`, `src/assistant.js`           | Xác minh năm sinh, luật khẩn `S2` tách vế, đếm thuốc `A6`, chọn nhánh `A2` và đối chiếu nền `A5`                      |
| `src/safety.js`                                 | Che danh tính `G3` (khớp không dấu/lệch âm, giữ 50 tên thuốc/bệnh) và nhánh `A3` theo JSON Schema                     |
| `src/cusum.js`, `src/summary.js`                | Mốc huyết áp 21 lần đầu, thống kê `S3` CUSUM (`h = 10`), phiếu tóm tắt `A4` dẫn câu gốc                               |
| `src/voice.js`, `src/vnpt/`                     | Tích hợp 7 dịch vụ VNPT: SmartVoice, GenAI, SmartReader OCR, VNPT HIS, vnCallbot, Brandname, Cloud S3                 |
| `src/security/`                                 | `tokens.js` (JWT G2 & gói phiên RAM), `emergency-vault.js` (S4 RAM), `audio-vault.js` (D3 AES-256-GCM)                |
| `src/clinical/`                                 | `governance.js` (4 phác đồ C4 & ca trực) và `scheduler.js` (lịch gọi S1 & bài toán đơn vị)                            |
| `src/observability/`                            | `metrics.js` (độ trễ P50/P95, chạy nháp, `/metrics` Prometheus) và `benchmark.js` (kiểm định 450 câu)                 |
| `src/store.js`, `src/views.js`, `src/alerts.js` | Kho dữ liệu D1/D2/D3, bảng `Outbox`, nhật ký kiểm toán và tiến trình con `S4` quét mỗi giây                           |
| `web/`                                          | Giao diện điều dưỡng (`app.js`, `portal-views.js`, `voice-client.js`, `style.css`)                                    |
| `openapi/careloop-v1.yaml`                      | Đặc tả OpenAPI 3.1 giữ nguyên tên quyền (scopes) cho cổng WSO2 API Manager                                            |
| `deploy/`                                       | `docker-compose.yml` 4 khối MVP, `Dockerfile` và `sql/init-schemas.sql` tách 2 schema PostgreSQL                      |
| `tests/`                                        | Kiểm thử nghiệp vụ, SmartVoice, kiến trúc bảo mật D1–D3/G2, bộ 450 câu, trình duyệt và chịu tải                       |

## Cấu hình tùy chọn & Kiểm thử

Sao chép `.env.example` thành `.env` khi thử khóa thật của VNPT SmartVoice (`VNPT_STT_*`, `VNPT_TTS_*`) hoặc mô hình JSON Schema cục bộ tại `127.0.0.1:11434` (`CARELOOP_MODEL`, `CARELOOP_CHAT_MODEL`).

```powershell
npm.cmd test
npm.cmd run test:ui
npm.cmd run test:load
```

Giao diện dùng Inter (OFL 1.1) và Lucide (ISC/MIT).

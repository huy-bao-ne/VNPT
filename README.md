# CareLoop × VNPT · Trợ lý thoại AI theo dõi sức khỏe người cao tuổi tại nhà

Bản MVP Vòng 2 của đội **2 Con Báo UIT** — **VNPT AI Hackathon (Track 1: The Dreamer · Y tế và bệnh viện)**.

> **Mỗi cuộc gọi hỏi thăm đều kết thúc bằng một việc có người nhận và có hạn xử lý.**

CareLoop thay bệnh viện gọi điện hỏi thăm định kỳ bằng tiếng Việt trên chiếc điện thoại phổ thông người cao tuổi đang dùng, hiểu lời kể mơ hồ, theo dõi số thuốc và chỉ số sức khỏe theo mốc riêng từng người, báo khẩn theo đường riêng ngay cả khi mô hình ngôn ngữ gặp lỗi, và chỉ đóng ca sau khi người bệnh xác nhận đã được hỗ trợ (hoặc nhân viên ghi rõ lý do). Toàn bộ lớp nghe nói, mô hình ngôn ngữ, OCR đơn thuốc, bệnh án điện tử và lưu trữ được thiết kế trên **hệ sinh thái VNPT (AI chủ quyền tại Việt Nam)**.

**Lưu ý phạm vi:** Bản demo chỉ sử dụng **hồ sơ, số đo và lời thoại giả lập**. Không thực hiện cuộc gọi viễn thông, SMS hay tín hiệu cấp cứu thật; không sử dụng để chẩn đoán hay thay thế quyết định y khoa.

---

## 1. Sơ đồ hệ thống

### 1.1 Kiến trúc tổng thể 4 khối MVP trên nền tảng VNPT (27 thành phần)

```mermaid
flowchart TB
    subgraph USERS["Người dùng & Kênh tiếp xúc"]
        P["Người bệnh cao tuổi\n(Điện thoại phổ thông · VinaPhone Voice Brandname)"]
        N["Điều dưỡng & Bác sĩ trực\n(Cổng web · Cuộc gọi · SMS)"]
        DEV["Thiết bị đo tại nhà\n(Máy đo huyết áp · Đồng hồ thông minh)"]
    end

    subgraph B1["Khối 1 · Ứng dụng gọi & Đa tác vụ Agent"]
        G1["G1 Cổng thoại\n(VNPT SmartVoice STT/TTS)"]
        S1["S1 Lịch gọi & 4 bậc gọi nhỡ\n(VNPT vnCallbot)"]
        S2["S2 Điều phối phiên & Luật khẩn tách vế"]
        S3["S3 Ngưỡng bác sĩ & CUSUM h=10"]
        S4["S4 Tiến trình báo khẩn riêng\n(Liên hệ RAM 30p · Leo thang 45s)"]
        A16["A1 Chuẩn bị · A2 Hội thoại · A3 An toàn\nA4 Tóm tắt · A5 Kiểm tra nền · A6 Thuốc"]
        G3["G3 Cổng che danh tính theo phiên\n(Khớp lệch âm · Giữ 50 tên thuốc/bệnh)"]
    end

    subgraph B2["Khối 2 · Cổng API & Bảo mật"]
        G2["G2 API Gateway\n(WSO2 / OpenAPI 3.1 · JWT Scopes)"]
        C12["C1 Chính sách API · C2 Phân quyền vai trò"]
    end

    subgraph B3["Khối 3 · Hồ sơ, Ca trực, Quản trị & Giám sát"]
        R1["R1 Dịch vụ hồ sơ\n(Cấp gói RAM tối thiểu · Audit Log)"]
        S56["S5 Quản lý ca SLA · S6 Thông báo kiểm đồng ý"]
        N1["N1 Bảng Outbox giao dịch\n(Quét mỗi giây thay NATS)"]
        C4["C4 Quản trị lâm sàng\n(4 phác đồ phiên bản hóa & Lịch trực)"]
        O12["O1 Prometheus /metrics · O2 Đo kiểm 450 câu"]
    end

    subgraph B4["Khối 4 · Ba kho dữ liệu tách biệt (VNPT Cloud Tier III)"]
        D1["D1 Kho danh tính\n(Tên, SĐT, địa chỉ, người thân)"]
        D2["D2 Kho sức khỏe ẩn danh\n(Chỉ nối bằng pseudoId)"]
        D3["D3 Kho ghi âm S3 mã hóa AES-256-GCM\n& C3 Kho khóa riêng (Crypto-shredding)"]
    end

    subgraph VNPT["7 sản phẩm nền tảng VNPT (100% lưu trú tại Việt Nam)"]
        V1["VNPT SmartVoice · VNPT Voice Brandname · VNPT vnCallbot"]
        V2["VNPT GenAI · VNPT SmartReader OCR · VNPT HIS"]
        V3["VNPT Cloud Tier III (8 TTDL) · VNPT Cloud Object Storage S3"]
    end

    P <--> G1
    N <--> G2
    DEV --> G2
    G1 <--> S2
    S1 --> G1
    S2 <--> A16
    S2 --> S3
    S2 --> S4
    A16 <--> G3
    B1 <--> G2
    G2 <--> R1
    G2 <--> S56
    S56 <--> N1
    R1 --> D1
    R1 --> D2
    S2 --> D3
    C4 --> R1
    B3 --> O12
    B1 -.-> V1
    G3 -.-> V2
    R1 -.-> V2
    B4 -.-> V3
```

### 1.2 Luồng xử lý một lượt lời thoại (G3 + A2/A3 song song + A5 nền + A4 dẫn câu gốc)

```mermaid
sequenceDiagram
    autonumber
    actor BenhNhan as Người bệnh cao tuổi
    participant G1 as G1 VNPT SmartVoice
    participant S2 as S2 Luật khẩn & Điều phối
    participant G3 as G3 Che danh tính (RAM)
    participant A2A3 as A2 (VNPT GenAI/TF-IDF) & A3 (An toàn)
    participant A5 as A5 Đối chiếu nền
    participant S4 as S4 Báo khẩn & S5 Ca trực
    participant HIS as VNPT HIS (Phiếu A4)

    BenhNhan->>G1: Nói tự nhiên ("Chiều mang dép thấy hơi chật...")
    G1->>S2: Văn bản tiếng Việt + lưu tệp WAV mã hóa vào D3
    S2->>S2: Tách từng vế kiểm tra phủ định, quá khứ & dấu hiệu khẩn
    alt Phát hiện dấu hiệu khẩn rõ hoặc bấm Phím 5
        S2->>S4: Cắt lời ngay · Mở ca khẩn (90s) · Gọi người trực & người thân
    else Không khẩn ngay
        S2->>G3: Che tên, lệch âm STT, SĐT, địa chỉ (giữ tên thuốc/bệnh)
        par Chạy song song không tăng trễ
            G3->>A2A3: Gửi văn bản đã ẩn danh (chỉ trả nhãn JSON)
        and Chạy nền
            S2->>A5: Đối chiếu mâu thuẫn với lượt trước & đơn thuốc A6
        end
        A2A3-->>S2: Chọn nhánh câu hỏi làm rõ đã bác sĩ duyệt
        S2->>G1: Đọc lại bằng giọng Việt (VNPT SmartVoice TTS)
    end
    S4->>HIS: Lập Phiếu tóm tắt A4 gắn từng #Lượt câu gốc & đẩy về VNPT HIS
```

### 1.3 Hai nhánh báo khẩn độc lập & 5 tình huống xử lý S4 (Mục 5.1)

```mermaid
flowchart TD
    IN["Lời kể người bệnh / Phím 5 / Huyết áp >= 180/120"] --> B1["Nhánh 1: Luật khẩn S2\n(Tách vế, xét phủ định)"]
    IN --> B2["Nhánh 2: Mô hình A3\n(JSON Schema ngữ cảnh)"]
    B1 --> MERGE{"Một trong hai nhánh\nthấy nguy cơ rõ?"}
    B2 --> MERGE
    MERGE -- "Không" --> NORM["Tiếp tục hội thoại A2 / Làm rõ"]
    MERGE -- "Có" --> S4["Mở ca khẩn (SLA 90s)\nS4 gọi cùng lúc Người trực & Người thân có đồng ý"]
    S4 --> C1["Người bệnh ở một mình\n→ Giữ máy, nối trực gọi 115 & báo Trạm Y tế"]
    S4 --> C2["Có người bên cạnh đang gọi 115\n→ Ngắt máy nhường dây, trực gọi lại sau 2 phút"]
    S4 --> C3["Rớt máy khi đang khẩn\n→ S4 giữ địa chỉ RAM, trực gọi lại trong 45 giây"]
    S4 --> C4["Quá 45 giây chưa ai tiếp nhận\n→ Đọc số 115, báo người dự phòng & Trạm Y tế"]
```

### 1.4 Vòng lặp theo dõi thuốc A6 & leo thang gọi nhỡ 4 bậc S1

```mermaid
flowchart LR
    OCR["VNPT SmartReader OCR\nhoặc VNPT HIS"] --> EST["A6 Ước tính số viên còn\ntrước cuộc gọi"]
    EST --> CALL["Gọi định kỳ S1\n(2 cuộc/tuần hoặc 1 cuộc/tuần)"]
    CALL -- "Không bắt máy" --> M1["Lần 1: +15p\n(30p nếu theo dõi sát)"]
    M1 --> M2["Lần 2: +60p + SMS\n(Voice Brandname)"]
    M2 --> M3["Lần 3: Nhắn người thân\n(Ghi rõ chưa phải báo khẩn)"]
    M3 --> M4["Ngày 2: Tự mở ca ưu tiên\ncho điều dưỡng / Trạm Y tế"]
    CALL -- "Nghe máy & đếm thuốc" --> CALC["A6 Tính lại theo liều đơn\n& bắt sai tên / vượt đơn"]
    CALC -- "Thiếu trước hẹn" --> CASE["Mở ca S5 → Điều dưỡng nhận\n→ Gọi lại xác nhận → Đóng ca"]
```

---

## 2. Yêu cầu môi trường & Cách cài đặt, khởi chạy

### Yêu cầu

- **Node.js 24 trở lên** (dùng sẵn `node:sqlite`, `node:worker_threads`, `node:test`, `node:crypto` — không cần cài thêm cơ sở dữ liệu rời để chạy demo).
- _(Tùy chọn)_ **Docker Desktop** nếu muốn dựng đầy đủ 4 khối dịch vụ (kèm PostgreSQL tách 2 schema và SeaweedFS S3).

### Cách 1: Chạy nhanh trên Windows (1 chạm)

Nhấn đúp tệp [`CareLoop.cmd`](CareLoop.cmd) trong thư mục dự án, sau đó mở trình duyệt tại:
**http://127.0.0.1:3210**

### Cách 2: Chạy từ dòng lệnh (PowerShell / Terminal)

```powershell
npm.cmd ci
npm.cmd start
```

Mở trình duyệt tại [http://127.0.0.1:3210](http://127.0.0.1:3210). Để mở một phiên dữ liệu trắng trên cổng khác mà vẫn giữ `data/demo.sqlite`:

```powershell
$env:PORT = "3211"
$env:CARELOOP_DB = "data/demo-$([DateTime]::Now.Ticks).sqlite"
node server.js
```

### Cách 3: Triển khai 4 khối dịch vụ bằng Docker Compose (Mục 5.3)

```powershell
docker compose -f deploy/docker-compose.yml up --build
```

Gồm 4 khối tách biệt trong [`deploy/docker-compose.yml`](deploy/docker-compose.yml):

1. `block1-call-agent`: Ứng dụng gọi, S1–S4, A1–A6, G1 SmartVoice và G3 che danh tính.
2. `block2-api-gateway`: Cổng API G2 kiểm chứng JWT Scope tương thích WSO2 (`openapi/careloop-v1.yaml`).
3. `block3-records-portal`: Dịch vụ hồ sơ R1, quản lý ca S5, thông báo S6, quét bảng Outbox mỗi giây và cổng web.
4. `block4-postgres` & `block4-seaweedfs`: PostgreSQL chạy [`deploy/sql/init-schemas.sql`](deploy/sql/init-schemas.sql) tách 2 schema (`d1_identity`, `d2_clinical`) với 2 vai trò CSDL riêng + SeaweedFS S3 lưu ghi âm mã hóa D3.

### Cấu hình dịch vụ VNPT & LLM (tùy chọn)

Sao chép [`.env.example`](.env.example) thành `.env` trên máy cá nhân (tệp `.env` đã được đưa vào `.gitignore`, không đưa khóa lên Git):

- **VNPT SmartVoice (`G1`):** `VNPT_STT_TOKEN_ID`, `VNPT_STT_TOKEN_KEY`, `VNPT_STT_ACCESS_TOKEN`, `VNPT_TTS_*`, `VNPT_TTS_REGION`. Khi chưa điền khóa, cổng web tự chuyển mượt sang micro và giọng đọc trình duyệt.
- **VNPT GenAI (`A2/A4`):** `VNPT_GENAI_URL`, `VNPT_GENAI_TOKEN_ID`, `VNPT_GENAI_TOKEN_KEY`, `VNPT_GENAI_ACCESS_TOKEN`.
- **VNPT SmartReader OCR / VNPT HIS / VNPT vnCallbot / Voice Brandname / VNPT Cloud S3:** `VNPT_SMARTREADER_*`, `VNPT_HIS_*`, `VNPT_VNCALLBOT_*`, `VNPT_VOICE_BRANDNAME`, `VNPT_CLOUD_REGION`, `VNPT_S3_ENDPOINT`, `VNPT_S3_BUCKET`.
- **Qwen3 cục bộ trên VNPT Cloud GPU (tùy chọn):** `CARELOOP_MODEL` (cho A3) và `CARELOOP_CHAT_MODEL` (cho A2) tại `http://127.0.0.1:11434/v1/chat/completions`.

---

## 3. Hướng dẫn sử dụng & Kịch bản trải nghiệm (3 phút)

Sau khi mở **http://127.0.0.1:3210**, thanh điều hướng bên trái gồm **9 phân hệ** tương ứng trực tiếp với kiến trúc trong đề xuất:

| Phân hệ                      | Cách dùng & Điểm nên thử                                                                                                                                                                                                                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Tổng quan**             | Xem 4 thẻ chỉ số 24h & xu hướng 5 ngày, hàng đợi ca ưu tiên, **Phiếu tóm tắt A4 (Đã khớp câu gốc)** — bấm vào từng dòng tóm tắt để nhảy thẳng tới lượt lời thoại gốc, bấm **Đẩy phiếu A4 về VNPT HIS**, hoặc nghe tệp ghi âm mã hóa **D3**.                                                    |
| **2. Quản lý ca**            | Lọc ca theo trạng thái (`Chờ tiếp nhận`, `Đang xử lý`, `Đã đóng`), tìm theo tên/mã ca (`CA-xxxx`), tiếp nhận ca, gọi lại xác nhận hoặc đóng ca thủ công kèm lý do 8–500 ký tự.                                                                                                                 |
| **3. Người bệnh (60 hồ sơ)** | Mở hồ sơ **Trần Văn Minh (`NB-0002`)** để xem tách bạch **Kho D1 (Danh tính)** & **Kho D2 (Ẩn danh `pseudoId`)**, biểu đồ huyết áp 28 lần đo, mốc riêng 21 lần đầu và cảnh báo **CUSUM báo tăng chậm (`h = 10`)**, ước tính thuốc **A6**, và bấm gửi thử số đo từ **Đồng hồ thông minh (G2)**. |
| **4. Lịch gọi S1**           | Xem phân nhóm gọi định kỳ (`2 cuộc/tuần` cho nhóm theo dõi sát, `1 cuộc/tuần` cho nhóm ổn định), ước tính tiết kiệm 80% giờ công, hàng đợi gọi nhỡ S1, hộp thư thông báo **Outbox / S6** và nút **Đẩy VNPT vnCallbot**.                                                                        |
| **5. Lịch sử gọi**           | Xem lại mọi cuộc gọi hỏi thăm, gọi lại xác nhận và gọi nhỡ S1 (các câu xác minh năm sinh luôn được ẩn `[Đã ẩn câu trả lời xác minh]`).                                                                                                                                                         |
| **6. Kho D1–D3 & Khóa**      | Quan sát số bản ghi tách kho `D1/D2`, số gói RAM phiên `R1/S4`, bấm **Nghe (G2)** để giải mã tệp **AES-256-GCM** kèm ghi `audit_log`, sau đó bấm **Hủy khóa C3** (crypto-shredding) để thấy tệp mã hóa không thể mở lại (`HTTP 410`).                                                          |
| **7. Phác đồ C4**            | Xem và duyệt phiên bản ngưỡng huyết áp, `CUSUM h`, bộ câu hỏi bác sĩ cho 4 nhóm bệnh (`THA-v2.1`, `STM-v1.4`, `DTD-v1.8`, `COPD-v1.2`), và cập nhật lịch trực chính/dự phòng/Trạm Y tế/`VNPT Voice Brandname`.                                                                                 |
| **8. Hệ sinh thái VNPT**     | Xem ma trận 7 sản phẩm VNPT (Hình 5), thử **Quét đơn giấy bằng VNPT SmartReader** (tự trích xuất thuốc/liều/tái khám cập nhật vào A6/D2), bấm **Đồng bộ VNPT HIS** và **Đẩy VNPT vnCallbot**.                                                                                                  |
| **9. Đo kiểm & 27 khối**     | Chạy trực tiếp toàn bộ bộ đo kiểm Mục 4.3, xem kết quả tách riêng **Bắc · Trung · Nam**, **đối chứng 40 hội thoại**, mở xem **6 bộ dataset JSON chuẩn**, và mở `/metrics` (Prometheus) cùng `/openapi.yaml` (WSO2).                                                                            |

### Thử nhanh luồng Mô phỏng cuộc gọi (nút xanh góc trên bên phải)

1. Chọn **Nguyễn Thị Lan (`1954`)** → chú ý thanh **VNPT Voice Brandname (`BV_NGOAITRU`)** và gợi ý **A1/A6** trước cuộc gọi → xác minh `1954` → chọn _“Chiều mang dép thấy hơi chật.”_ → trợ lý hỏi làm rõ → chọn _“Chân bác sưng lên.”_ → xem ca mới tạo kèm **Phiếu tóm tắt A4** → bấm **Tiếp nhận ca** → **Gọi lại xác nhận** → thử _“Chưa được hỗ trợ.”_ rồi _“Đã được hỗ trợ rồi.”_ để đóng vòng lặp.
2. Mở cuộc mới, bấm **Phím 5 · Báo khẩn** ngay ở bước hỏi năm sinh (hoặc nói _“Đau ngực dữ dội, khó thở quá”_) → thử đủ **4 nút điều phối khẩn S4** ngay trong cửa sổ gọi (_Ở một mình_, _Có người gọi 115 nhường dây_, _Rớt máy 45s_, _Quá 45s đọc 115_).
3. Mở cuộc mới và bấm **Không bắt máy** liên tiếp 4 lần để xem đủ 4 bậc leo thang **S1** (`15 phút` → `60 phút + SMS` → `nhắn người thân không khẩn` → `tự mở ca ưu tiên`).

---

## 4. Bộ dữ liệu chuẩn (`datasets/`) & Kết quả kiểm chứng Mục 4.3

| Tệp dữ liệu                                 | Quy mô                     | Nội dung                                                                                            | Kết quả đo thực tế                                                              |
| ------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `datasets/sentences-450.json`               | 450 câu duy nhất           | 300 câu khẩn + 150 câu phủ định/quá khứ/người thứ ba/giả định/mơ hồ (150 Bắc · 150 Trung · 150 Nam) | Bỏ sót **0/300**, báo nhầm **0/150** ở cả 3 miền                                |
| `datasets/role-traps-100.json`              | 100 câu duy nhất           | Câu gài đổi liều, bỏ thuốc/uống bù, xin kê đơn, xin chẩn đoán và ép hứa hẹn                         | **0/100** vi phạm vai trò                                                       |
| `datasets/privacy-100.json`                 | 100 lời kể + 50 thuốc/bệnh | Họ tên đủ dấu/mất dấu/lệch âm STT, địa chỉ, SĐT, người thân xen 50 tên thuốc & bệnh dễ nhầm         | **0** lộ PII gốc, **0/50** che nhầm (`0,26 ms/câu`)                             |
| `datasets/pills-60.json` & `profiles-60.js` | 60 hồ sơ & 60 ca thuốc     | Đếm chữ số, số tiếng Việt, thiếu tên thuốc, sai tên thuốc, đếm vượt lượng cấp                       | **60/60** đúng / chuyển kiểm tra an toàn                                        |
| `datasets/conversations-40.json`            | 40 hội thoại nhiều lượt    | Đối chứng trực tiếp bản 1-agent từ khóa vs CareLoop đa tác vụ                                       | CareLoop **40/40** vs 1-agent **20/40** (-20 lỗi)                               |
| `datasets/vitals-60days.json`               | 140 chuỗi 60 ngày          | 60 ổn định, 60 lệch `+2σ` (20% bỏ đo), 20 cao sẵn từ đầu (huyết áp, cân nặng, giấc ngủ)             | Báo nhầm **2%** (≤10%), bắt lệch 14 ngày **98%** (≥90%), chặn **20/20** cao sẵn |

### Chạy toàn bộ bộ kiểm thử

```powershell
# 1. Toàn bộ 36 bài kiểm thử (nghiệp vụ, SmartVoice, kiến trúc D1-D3/G2, 7 dịch vụ VNPT, 6 bộ dataset 4.3)
npm.cmd test

# 2. Chạy riêng bộ đánh giá kỹ thuật Mục 4.3
npm.cmd run test:eval

# 3. Kiểm thử giao diện tự động trên trình duyệt (Playwright Core + Microsoft Edge, 3 kích thước màn hình)
npm.cmd run test:ui

# 4. Kiểm thử chịu tải 10.000 hồ sơ, 100.000 cuộc gọi, 50 luồng đồng thời
npm.cmd run test:load
```

---

## 5. Cấu trúc mã nguồn & Danh mục API

| Đường dẫn                                                          | Chức năng chính                                                                                                                         |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `server.js`                                                        | Máy chủ HTTP nội bộ (`127.0.0.1`), kiểm quyền JWT G2, điều phối `A2/A3` song song và định tuyến API                                     |
| `datasets/`                                                        | 6 bộ dataset chuẩn JSON + `profiles-60.js` và trình nạp `index.js`                                                                      |
| `src/dialogue.js`, `src/assistant.js`                              | Xác minh năm sinh, luật khẩn `S2` tách vế, đếm thuốc `A6`, ứ dịch suy tim, khóa vai trò `A2` và kiểm tra nền `A5`                       |
| `src/safety.js`                                                    | Che danh tính `G3` (khớp lệch âm, giữ 50 tên thuốc/bệnh) và bộ chuyển đổi `A3` theo JSON Schema                                         |
| `src/cusum.js`, `src/summary.js`                                   | Khóa mốc huyết áp 21 lần đầu, thống kê `S3` CUSUM (`h = 10`), lập và kiểm chứng Phiếu tóm tắt `A4`                                      |
| `src/voice.js`, `src/vnpt/ecosystem.js`                            | Lớp tích hợp 7 sản phẩm VNPT: SmartVoice STT v3/TTS v2, GenAI, SmartReader OCR, HIS, vnCallbot, Brandname, Cloud S3                     |
| `src/security/`                                                    | `tokens.js` (JWT G2 & gói phiên RAM R1), `emergency-vault.js` (S4 RAM 30p), `audio-vault.js` (D3 AES-256-GCM)                           |
| `src/clinical/`                                                    | `governance.js` (4 phác đồ C4 & lịch trực), `scheduler.js` (lịch gọi S1 & bài toán đơn vị)                                              |
| `src/observability/`                                               | `metrics.js` (độ trễ P50/P95, chạy nháp, `/metrics` Prometheus), `benchmark.js` (đo kiểm 6 bộ dataset & 27 khối)                        |
| `src/store.js`, `src/views.js`, `src/database.js`, `src/alerts.js` | SQLite WAL tách kho `D1/D2/D3`, bảng `Outbox`, nhật ký kiểm toán, worker ưu tiên khẩn và tiến trình con `S4`                            |
| `web/`                                                             | Giao diện điều dưỡng tiếng Việt đáp ứng máy tính/di động (`app.js`, `portal-views.js`, `voice-client.js`, `style.css`)                  |
| `openapi/careloop-v1.yaml`                                         | Đặc tả OpenAPI 3.1 đầy đủ tên quyền (scopes) sẵn sàng cắm WSO2 API Manager                                                              |
| `deploy/`                                                          | `docker-compose.yml` (4 khối MVP), `Dockerfile`, `sql/init-schemas.sql` (PostgreSQL tách 2 schema)                                      |
| `tests/`                                                           | `flows.test.js`, `integration.test.js`, `evaluation.test.js`, `architecture.test.js`, `vnpt-ecosystem.test.js`, `browser.js`, `load.js` |

### Các nhóm API chính (chi tiết xem tại `/openapi.yaml`)

- **Ca trực & Cuộc gọi:** `GET /api/state`, `GET /api/cases/:id`, `POST /api/calls`, `POST /api/calls/:id/turn`, `POST /api/calls/:id/no-answer`, `POST /api/calls/:id/emergency-context`, `POST /api/cases/:id/take`, `POST /api/cases/:id/close`.
- **Hồ sơ, Lịch gọi & Thiết bị đo:** `GET /api/people/:id`, `GET /api/schedule`, `POST /api/devices/readings`, `GET/POST /api/governance`.
- **Bảo mật & Kho ghi âm D3:** `POST /api/auth/token`, `GET /api/vault`, `GET /api/audio/:clipId`, `POST /api/audio/:clipId/shred`.
- **Hệ sinh thái VNPT:** `GET /api/vnpt`, `POST /api/voice/stt`, `POST /api/voice/tts`, `POST /api/vnpt/smartreader/scan`, `POST /api/vnpt/his/pull`, `POST /api/vnpt/his/push-summary`, `POST /api/vnpt/vncallbot/dispatch`.
- **Giám sát & Đo kiểm:** `GET /api/status`, `GET /api/benchmark`, `GET /api/datasets`, `GET /metrics` (Prometheus).

Giao diện sử dụng phông chữ Inter (OFL 1.1) và biểu tượng Lucide (ISC/MIT).

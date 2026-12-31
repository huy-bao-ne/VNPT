# CareLoop × VNPT · Trợ lý thoại AI theo dõi sức khỏe người cao tuổi tại nhà

Bản MVP Vòng 2 của đội **2 Con Báo UIT** — **VNPT AI Hackathon (Track 1: The Dreamer · Y tế và bệnh viện)**.

> **Mỗi cuộc gọi hỏi thăm đều kết thúc bằng một việc có người nhận và có hạn xử lý.**

CareLoop thay bệnh viện gọi điện hỏi thăm định kỳ bằng tiếng Việt trên chiếc điện thoại phổ thông người cao tuổi đang dùng, hiểu lời kể mơ hồ, theo dõi số thuốc và chỉ số sức khỏe theo mốc riêng từng người, báo khẩn theo đường riêng ngay cả khi mô hình ngôn ngữ gặp lỗi, và chỉ đóng ca sau khi người bệnh xác nhận đã được hỗ trợ (hoặc nhân viên ghi rõ lý do). Toàn bộ lớp nghe nói, mô hình ngôn ngữ, OCR đơn thuốc, bệnh án điện tử và lưu trữ được thiết kế trên **hệ sinh thái VNPT (AI chủ quyền tại Việt Nam)**.

## v0.4.0

Xem [đối chiếu với đề án và giới hạn bản demo](CARELOOP-REVIEW.md).

**Hai luồng người dùng tách biệt (dễ đọc code & dễ demo song song 2 cửa sổ):**
- **Luồng 1 — Cổng Bệnh viện (`/` · [web/index.html](web/index.html), [web/app.js](web/app.js)):** Dành cho **Bác sĩ trực** (quản trị lâm sàng: duyệt phác đồ C4, hủy khóa ghi âm C3, vận hành VNPT AI) và **Điều dưỡng trực** (tiếp nhận ca, gọi lại xác nhận, đối chiếu đơn thuốc OCR, nhật ký 60 ngày).
- **Luồng 2 — Điện thoại Người bệnh (`/patient` · [web/patient.html](web/patient.html), [web/patient.js](web/patient.js), [web/patient.css](web/patient.css)):** Giao diện điện thoại cỡ chữ lớn cho người cao tuổi, hiển thị **VNPT Voice Brandname**, phát giọng thật **VNPT SmartVoice 3 miền** (`0,9x` chậm rõ), có nút đỏ **Phím 5 · Báo khẩn cấp** và **tự đổ chuông theo thời gian thực** khi Điều dưỡng ở Luồng 1 bấm **Gọi lại xác nhận**.

### Cuộc gọi AI

- Tìm tên có dấu hoặc không dấu, mã NB hoặc mã hồ sơ ẩn danh. Mỗi trang hiển thị tối đa 30 người. Mỗi người thuộc một nhóm theo thứ tự ưu tiên đang gọi, chờ nhân viên, bỏ lỡ hoặc chưa xác minh, đến lịch, đã kết thúc.
- **Theo người bệnh** mở tối đa năm cuộc gần nhất của đúng người được chọn. Bảng không tải nội dung hội thoại của những người khác để hiển thị số lượt.
- **Xem trước lịch trang này** liệt kê người đủ điều kiện và ghi rõ mô phỏng hay gọi thật. Phiếu xác nhận thuộc phiên đăng nhập, dùng một lần trong hai phút. Hệ thống loại các hồ sơ đang gọi, có ca mở, đủ bốn lần nhỡ hoặc lượt gần nhất xác minh thất bại. Nhân viên vẫn có thể xem và xử lý từng hồ sơ.
- Việc chuyển lịch vào hàng đợi chưa xác nhận tổng đài đã gọi. Ước tính giờ công dựa trên nhịp gọi từng nhóm và giả định demo.

### Kết nối VNPT Track 1

Màn hình **Hệ sinh thái VNPT** hiển thị cấu hình trên máy chủ. Số ngày còn lại chỉ xuất hiện khi xác định được mốc thời gian. Nút kiểm tra có thể dùng hạn mức TTS, eKYC và dịch vụ tệp SmartReader. Với STT, SmartBot và vnFace, nút này chỉ đọc cấu hình.

- **Gọi rảnh tay trên web** — Mở `CareLoop-Web.cmd`, vào http://127.0.0.1:3215/patient, nhận cuộc gọi và chọn năm sinh mẫu. Bấm **Bật trò chuyện rảnh tay** một lần và cho phép micro. Có thể nói chen khi AI đang đọc. Mỗi lượt được gửi đến VNPT sau khoảng 1,2–1,5 giây ngừng nói, tối đa 29,5 giây ghi âm. Chỉ nói thông tin giả lập. Micro tiếp tục nghe khi trợ lý đọc. Khi phát hiện âm thanh đủ lớn, trình duyệt hạ tiếng loa rồi ngắt phát nếu tín hiệu vẫn còn. Đầu câu được giữ lại khoảng 320 ms trước khi phát hiện. Nếu loa ngoài gây vọng, hãy giảm âm lượng hoặc dùng tai nghe. Chế độ tự tắt khi chuyển tab, gác máy, lỗi nhận dạng hoặc không phát hiện lời nói sau 15 giây. Dùng **Tắt rảnh tay** để trở về chế độ xem lại từng câu.
- **SmartVoice STT** trên `/patient` khi không bật rảnh tay nhận giọng nói sau xác minh. Khi có khóa, micro gửi tối đa 30 giây đến VNPT, sau đó cho sửa lời vừa nhận trước khi bấm **Gửi**. Khi thiếu khóa, trình duyệt có thể dùng nhà cung cấp riêng. Luôn có thể gõ chữ.
- **Tóm tắt bằng VNPT** trong chi tiết ca chỉ gửi lời thoại sau xác minh khi đã kết thúc cuộc gọi và người trực xác nhận. Màn hình hiển thị bản nháp riêng. Phiếu đối chiếu, hồ sơ và HIS không thay đổi.
- **SmartReader** mặc định dùng OCR trên máy. Nút **Đọc mẫu bằng VNPT** chỉ gửi ảnh gốc do máy chủ chọn từ danh mục đơn giả lập. Kết quả cần đối chiếu trước khi lưu.
- **VNPT SmartVoice TTS v2** hỗ trợ đầy đủ **6 giọng đọc 3 miền** (`female_north`, `male_north`, `female_central`, `male_central`, `female_south`, `male_south`) và tốc độ `0,9x`–`1,1x` cho người cao tuổi, dùng trực tiếp trong cuộc gọi mô phỏng, đọc lại ca và phòng thử giọng (`POST /api/vnpt/smartvoice/test`).
- **VNPT eKYC** (`src/vnpt/ekyc.js`, `POST /api/vnpt/ekyc/verify`) gọi trực tiếp `file-service/v1/addFile`, `ai/v1/card/liveness`, `ai/v1/ocr/id`, `ai/v1/face/liveness` và `ai/v1/face/compare` có chữ ký số IDG; luôn che số CCCD và không lưu ảnh giấy tờ thô trong CareLoop.
- **SmartBot** nhận câu đã qua bộ lọc nhận dạng nếu kịch bản cục bộ chưa phân loại được ở bước hỏi thăm và chưa cấu hình GenAI riêng. Mỗi yêu cầu có mã phiên ngẫu nhiên. CareLoop chỉ dùng nhãn cho phép để chọn câu soạn sẵn. Sau 3,3 giây hoặc khi không nhận được nhãn phù hợp, hệ thống tiếp tục theo cấu hình dự phòng. Phím 5 và câu xác minh không qua SmartBot. Phần gửi thử độc lập hiển thị phản hồi cho người trực.
- [49 câu giả lập thuộc 7 ý định](datasets/smartbot-intents.json) dùng chung cho phân loại cục bộ và chuẩn bị kịch bản. Tạo Bot ID không tự huấn luyện bot. Chỉ dùng dữ liệu giả vì bộ lọc thông tin nhận dạng có thể bỏ sót.
- [Cách nhập khóa trên Windows](deploy/README.md#khóa-vnface-và-smartvoice).

**Người bệnh → Nhật ký 60 ngày** cho phép nhập cân nặng và giờ ngủ, đối chiếu số đo từ lời kể, xem trung bình hai tuần và lập phiếu theo dõi. Số liệu minh họa nằm trong chế độ riêng. Mỗi tuần cần ít nhất 4 ngày có số đo để so sánh. Mốc cá nhân lấy 21 ngày có số đo kể từ lần đổi thuốc hoặc liều gần nhất. Đây là tính năng minh họa, chưa được thẩm định lâm sàng.

**Đối chiếu đơn thuốc** dùng 60 ảnh PNG giả lập hoặc ảnh mẫu do bạn chọn. Giao diện xử lý OCR tiếng Việt trên máy chủ CareLoop. Nhân viên sửa văn bản, đối chiếu tên và năm sinh rồi xác nhận trước khi cập nhật. Không dùng đơn của người thật.

**Kho dữ liệu** có 13 nhóm. [Bảng đối chiếu mục 4.3 và 6.1](datasets/README.md) phân biệt kịch bản mô phỏng với bản ghi người thật. Trang Đo kiểm chỉ chạy phép đo khi có yêu cầu.

Bản cài đặt có hai chế độ. **CareLoop-Cluster.cmd** chạy PostgreSQL, Redis, BullMQ và bốn tiến trình trên Windows đã chuẩn bị công cụ. **CareLoop.cmd** chạy bản SQLite gọn nhẹ. Xem [hướng dẫn triển khai, tài khoản, kiểm thử tải và phạm vi tích hợp](deploy/README.md).

Chỉ dùng dữ liệu thử. Khi chưa có khóa VNPT, lịch gọi và thông báo là mô phỏng. Không có kết nối cấp cứu thật. Các sơ đồ dưới đây mô tả kiến trúc dự kiến. Bản v0.4 lưu âm thanh mã hóa trên ổ đĩa máy chủ, khóa trong cơ sở dữ liệu, chưa tách kho vật lý hay kết nối S3, OpenBao, WSO2 hoặc Keycloak.

---

[Xin quyền HIS và thử một số điện thoại qua cổng tổng đài](deploy/PHONE.md)

### Kiểm tra dịch vụ thật với dữ liệu giả

Trong mục VNPT mở SmartBot, để trống Bot ID nếu đã cấu hình, chọn một câu mẫu và gửi. Màn hình so sánh nhãn mong đợi với nhãn trả về. Mỗi lượt dùng hạn mức VNPT và ghi nhật ký dịch vụ, không mở ca hay gọi điện.

- `npm run test:vnpt` tổng hợp giọng đọc, chuyển WAV sang 16 kHz, nhận dạng rồi phân loại câu yêu cầu gặp điều dưỡng. Không dùng micro hoặc tổng đài.
- `npm run test:smartbot` gửi 16 câu độc lập. Thiếu nhãn, sai nhãn hoặc lỗi kết nối đều khiến lệnh trả về mã khác 0.
- `node --env-file=.env datasets/probe-smartbot.js headache symptom` chạy riêng các nhãn đã chọn.
- Sau khi xuất Excel từ SmartBot, chạy `.\datasets\import-smartbot.ps1 -Path ..\data.xlsx` trong PowerShell để làm mới [bản lưu 344 câu](datasets/smartbot-console.json). Chỉ dùng bản xuất dữ liệu giả đã rà soát. Khởi động lại để nạp thay đổi. Bản lưu giúp đối chiếu nguyên câu khi mô hình cục bộ chưa rõ và không lấy được nhãn trực tuyến. Nhãn fallback chưa có câu mẫu.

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

## 2. Cài đặt và chạy

Dùng Node.js 24 trở lên. Mở Terminal tại thư mục chứa `package.json`.

```powershell
npm.cmd ci
npm.cmd start
```

Mở http://127.0.0.1:3210. Bản SQLite ngoại tuyến tự mở vai trò điều dưỡng. Để dùng đầy đủ dịch vụ và đăng nhập bác sĩ, dừng bản SQLite trước rồi chạy [cụm Windows hoặc Docker Compose](deploy/README.md). Hai chế độ sử dụng kho dữ liệu riêng.

Sao chép `.env.example` thành `.env` nếu chưa có tệp này. Chỉ điền token trên máy cá nhân. Cấu hình thật có thể gửi yêu cầu ra dịch vụ bên ngoài. Không gửi kèm `.env` hoặc `data/` khi chia sẻ dự án.

## 3. Hướng dẫn sử dụng & Kịch bản trải nghiệm (3 phút)

Sau khi mở **http://127.0.0.1:3210**, thanh điều hướng bên trái gồm **10 phân hệ** tương ứng trực tiếp với kiến trúc trong đề xuất:

| Phân hệ                      | Cách dùng & Điểm nên thử                                                                                                                                                                                                                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Tổng quan**             | Xem 4 thẻ chỉ số 24h & xu hướng 5 ngày, hàng đợi ca ưu tiên, **Phiếu tóm tắt A4 (Đã khớp câu gốc)** — bấm vào từng dòng tóm tắt để nhảy thẳng tới lượt lời thoại gốc, bấm **Đẩy phiếu A4 về VNPT HIS**, hoặc nghe tệp ghi âm mã hóa **D3**.                                                    |
| **2. Quản lý ca**            | Lọc ca theo trạng thái (`Chờ tiếp nhận`, `Đang xử lý`, `Đã đóng`), tìm theo tên/mã ca (`CA-xxxx`), tiếp nhận ca, gọi lại xác nhận hoặc đóng ca thủ công kèm lý do 8–500 ký tự.                                                                                                                 |
| **3. Người bệnh (60 hồ sơ)** | Mở hồ sơ **Trần Văn Minh (`NB-0002`)** để xem tách bạch **Kho D1 (Danh tính)** & **Kho D2 (Ẩn danh `pseudoId`)**, biểu đồ huyết áp 28 lần đo, mốc riêng 21 lần đầu và cảnh báo **CUSUM báo tăng chậm (`h = 10`)**, ước tính thuốc **A6**, và bấm gửi thử số đo từ **Đồng hồ thông minh (G2)**. |
| **4. Lịch gọi S1**           | Xem phân nhóm gọi định kỳ (`2 cuộc/tuần` cho nhóm theo dõi sát, `1 cuộc/tuần` cho nhóm ổn định), ước tính tiết kiệm 80% giờ công, hàng đợi gọi nhỡ S1, hộp thư thông báo **Outbox / S6** và nút **Đẩy VNPT vnCallbot**.                                                                        |
| **5. Lịch sử gọi**           | Xem lại mọi cuộc gọi hỏi thăm, gọi lại xác nhận và gọi nhỡ S1 (các câu xác minh năm sinh luôn được ẩn `[Đã ẩn câu trả lời xác minh]`).                                                                                                                                                         |
| **6. Kho D1–D3 & Khóa**      | Quan sát số bản ghi tách kho `D1/D2`, số gói RAM phiên `R1/S4`, bấm **Nghe micro** hoặc **Âm mẫu** để giải mã tệp **AES-256-GCM** kèm ghi `audit_log`, với tài khoản bác sĩ bấm **Hủy khóa C3** để thấy tệp mã hóa không thể mở lại (`HTTP 410`).                                                          |
| **7. Phác đồ C4**            | Bác sĩ duyệt phiên bản ngưỡng huyết áp, `CUSUM h`, bộ câu hỏi bác sĩ cho 4 nhóm bệnh (`THA-v2.1`, `STM-v1.4`, `DTD-v1.8`, `COPD-v1.2`), và cập nhật lịch trực chính/dự phòng/Trạm Y tế/`VNPT Voice Brandname`.                                                                                 |
| **8. Hệ sinh thái VNPT** | Xem cấu hình vnFace và SmartVoice, ma trận 7 dịch vụ, đọc ảnh bằng Tesseract tiếng Việt, duyệt đơn và xem nhật ký HIS, vnCallbot. |
| **9. Kho dữ liệu** | Tìm theo tên, mã và nhãn, tải JSON hoặc thu âm cục bộ với người tham gia đã đồng ý. |
| **10. Đo kiểm & 27 khối** | Xem kiến trúc. Nút chạy riêng dùng các mẫu chữ và chuỗi mô phỏng. |

### Thử nhanh luồng Mô phỏng cuộc gọi (nút xanh góc trên bên phải)

1. Chọn **Nguyễn Thị Lan (`1954`)** → chú ý thanh **VNPT Voice Brandname (`BV_NGOAITRU`)** và gợi ý **A1/A6** trước cuộc gọi → xác minh `1954` → chọn _“Chiều mang dép thấy hơi chật.”_ → trợ lý hỏi làm rõ → chọn _“Chân bác sưng lên.”_ → xem ca mới tạo kèm **Phiếu tóm tắt A4** → bấm **Tiếp nhận ca** → **Gọi lại xác nhận** → thử _“Chưa được hỗ trợ.”_ rồi _“Đã được hỗ trợ rồi.”_ để đóng vòng lặp.
2. Mở cuộc mới, bấm **Phím 5 · Báo khẩn** ngay ở bước hỏi năm sinh (hoặc nói _“Đau ngực dữ dội, khó thở quá”_) → thử đủ **4 nút điều phối khẩn S4** ngay trong cửa sổ gọi (_Ở một mình_, _Có người gọi 115 nhường dây_, _Rớt máy 45s_, _Quá 45s đọc 115_).
3. Mở cuộc mới và bấm **Không bắt máy** liên tiếp 4 lần để xem đủ 4 bậc leo thang **S1** (`15 phút` → `60 phút + SMS` → `nhắn người thân không khẩn` → `tự mở ca ưu tiên`).

---

## 4. Dữ liệu và phạm vi đo kiểm

Xem [danh mục và tình trạng dữ liệu](datasets/README.md). Bản hiện tại chưa được kiểm thử lại sau khi bổ sung dữ liệu. Không dùng số đo của bản cũ cho phiên bản này.

### Chạy toàn bộ bộ kiểm thử

```powershell
# 1. Toàn bộ bài kiểm thử (nghiệp vụ, SmartVoice, kiến trúc D1-D3/G2, 7 dịch vụ VNPT, 6 bộ dataset 4.3)
npm.cmd test

# 2. Chạy riêng bộ đánh giá kỹ thuật Mục 4.3
npm.cmd run test:eval

# 3. Kiểm thử giao diện tự động trên trình duyệt (Playwright Core + Microsoft Edge, 3 kích thước màn hình)
npm.cmd run test:ui

# 4. Kiểm thử chịu tải 10.000 hồ sơ, 100.000 cuộc gọi, 50 luồng đồng thời
npm.cmd run test:load
npm.cmd run test:voice
npm.cmd run test:ui -- --secure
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
| `src/voice.js`, `src/vnpt/ecosystem.js`                            | Lớp tích hợp 7 sản phẩm VNPT: SmartVoice STT Track 1 hoặc v3, TTS v2, SmartBot, GenAI, SmartReader OCR, HIS, vnCallbot, Brandname, Cloud S3                     |
| `src/security/`                                                    | `tokens.js` (JWT G2 & gói phiên RAM R1), `emergency-vault.js` (S4 RAM 30p), `audio-vault.js` (D3 AES-256-GCM)                           |
| `src/clinical/`                                                    | `governance.js` (4 phác đồ C4 & lịch trực), `scheduler.js` (lịch gọi S1 & bài toán đơn vị)                                              |
| `src/observability/`                                               | `metrics.js` (độ trễ P50/P95, chạy nháp, `/metrics` Prometheus), `benchmark.js` (đo kiểm cục bộ khi được yêu cầu)                        |
| `src/store.js`, `src/views.js`, `src/database.js`, `src/alerts.js` | SQLite WAL hoặc PostgreSQL, các bảng `D1/D2/D3`, bảng `Outbox`, nhật ký kiểm toán, worker ưu tiên khẩn và tiến trình con `S4`                            |
| `web/`                                                             | Giao diện điều dưỡng tiếng Việt đáp ứng máy tính/di động (`app.js`, `portal-views.js`, `voice-client.js`, `style.css`)                  |
| `openapi/careloop-v1.yaml`                                         | Đặc tả OpenAPI 3.1 của các API chính và phạm vi quyền                                                              |
| `deploy/`                                                          | `docker-compose.yml` (4 khối MVP), `Dockerfile`, `sql/runtime.sql` (schema `careloop`), `local.js` (Windows)                                      |
| `tests/`                                                           | `flows.test.js`, `integration.test.js`, `evaluation.test.js`, `architecture.test.js`, `vnpt-ecosystem.test.js`, `browser.js`, `load.js` |

### Các nhóm API chính (chi tiết xem tại `/openapi.yaml`)

- **Ca trực & Cuộc gọi:** `GET /api/state`, `GET /api/cases/:id`, `POST /api/calls`, `POST /api/calls/:id/turn`, `POST /api/calls/:id/no-answer`, `POST /api/calls/:id/emergency-context`, `POST /api/cases/:id/take`, `POST /api/cases/:id/close`.
- **Hồ sơ, Lịch gọi & Thiết bị đo:** `GET /api/people/:id`, `GET /api/schedule`, `POST /api/devices/readings`, `GET/POST /api/governance`.
- **Bảo mật & Kho ghi âm D3:** `POST /api/auth/token`, `GET /api/vault`, `GET /api/audio/:clipId`, `POST /api/audio/:clipId/shred`.
- **Hệ sinh thái VNPT:** `GET /api/vnpt`, `POST /api/voice/stt`, `POST /api/voice/tts`, `POST /api/vnpt/smartvoice/summary`, `POST /api/vnpt/smartreader/ocr`, `POST /api/vnpt/smartreader/scan`, `POST /api/vnpt/his/pull`, `POST /api/vnpt/his/push-summary`, `POST /api/vnpt/vncallbot/dispatch`.
- **Giám sát & Đo kiểm:** `GET /api/status`, `GET /api/benchmark`, `GET /api/datasets`, `GET /metrics` (Prometheus).

Giao diện sử dụng phông chữ Inter (OFL 1.1) và biểu tượng Lucide (ISC/MIT).

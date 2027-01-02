<div align="center">

<img src="web/logo.svg" alt="" width="88" />

# CareLoop

**Trợ lý thoại tiếng Việt theo dõi sức khỏe người cao tuổi tại nhà**

VNPT AI Hackathon · Vòng 2 · Track 1 — The Dreamer · Y tế và bệnh viện<br />
Đội **2 Con Báo UIT**

![Node.js 24+](https://img.shields.io/badge/Node.js-24%2B-3459ef)
![SQLite hoặc PostgreSQL](https://img.shields.io/badge/SQLite-PostgreSQL-3459ef)
![VNPT AI](https://img.shields.io/badge/VNPT%20AI-SmartVoice%20%C2%B7%20SmartBot%20%C2%B7%20GenAI-3785fa)
![Dữ liệu giả lập](https://img.shields.io/badge/D%E1%BB%AF%20li%E1%BB%87u-gi%E1%BA%A3%20l%E1%BA%ADp-c2410c)

[Tính năng](#tính-năng) · [Cách hoạt động](#cách-hoạt-động) · [Chạy thử](#chạy-thử) · [Demo](#demo) · [Kết quả đo](#kết-quả-đo) · [Tài liệu](#tài-liệu)

</div>

![Người bệnh báo đau ngực trên điện thoại, cổng bác sĩ hiện cảnh báo đỏ cùng mã ca](docs/images/tong-quan.webp)

> “Bác còn hai viên thuốc, mà cuối tuần sau mới tới lịch khám.”

Người bệnh đã kể điều mình lo. Ai sẽ kiểm tra đơn thuốc, gọi lại và xác nhận bác đã được hỗ trợ?

**CareLoop gọi hỏi thăm người bệnh sau khám và chuyển điều họ kể thành việc cho bác sĩ.** Trợ lý hỏi lại khi chưa rõ, đối chiếu với hồ sơ mẫu và mở ca khi cần người xử lý. Nếu người bệnh vẫn cần giúp đỡ, ca tiếp tục mở.

> [!IMPORTANT]
> Đây là bản thử nghiệm với dữ liệu giả lập, chưa được thẩm định lâm sàng. **CareLoop không tự gọi 115**, mọi thông báo ra bên ngoài đều là mô phỏng. Kết nối tổng đài hai chiều vẫn cần xác minh.

## Tính năng

|     | Tính năng                 | Người dùng thấy gì                                                                                                    |
| :-: | ------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 📞  | **Trò chuyện rảnh tay**   | Nói chuyện như gọi điện thật. Nói chen thì trợ lý im ngay để nghe, hiểu lời đáp của ba miền.                          |
| 🚨  | **Báo khẩn bằng luật rõ** | “Đau ngực, khó thở” mở ca khẩn ngay, không chờ mô hình AI. Quá hạn thì chuyển người trực dự phòng.                    |
| 📡  | **Giám sát cuộc gọi**     | Người bệnh đột ngột im lặng, mất mạng hay hỏng micro thì trợ lý hỏi lại, báo bác sĩ và gọi lại (mô phỏng trên web).   |
| 🧠  | **Nhớ người bệnh**        | Hỏi tiếp triệu chứng của lần trước, theo đơn thuốc và lời dặn của bác sĩ. Bác sĩ xem và sửa được.                     |
| 💊  | **An toàn dùng thuốc**    | Người bệnh đọc tên thuốc khác đơn hoặc chưa rõ thì trợ lý hỏi lại, rồi chuyển người kiểm tra. Máy không tự sửa đơn.   |
| 📋  | **Báo cáo cho bác sĩ**    | Mỗi sáng biết ai cần xem trước và vì sao. Mỗi nhận định đều mở được câu nói hoặc số đo gốc.                           |
| 🧩  | **Giám sát Multi-Agent**  | Quản trị viên xem từng Agent sáng theo từng bước, dùng API thật hay dự phòng, mất bao lâu, và phát lại được cuộc gọi. |
| 🔒  | **Giữ kín thông tin**     | Chưa xác minh thì không nhắc tới bệnh. Phần gửi sang GenAI để viết báo cáo không có tên, số đo hay lời kể.            |

### Bốn cổng, bốn vai

| Cổng              | Địa chỉ    | Làm được gì                                                                        |
| ----------------- | ---------- | ---------------------------------------------------------------------------------- |
| **Người bệnh**    | `/patient` | Nhận cuộc gọi, trả lời bằng giọng nói hoặc chữ, gọi lại khi lỡ máy                 |
| **Bác sĩ**        | `/doctor`  | Kiểm định tổng hợp của AI, tiếp nhận ca, đối chiếu thuốc, gọi lại xác nhận         |
| **Điều dưỡng**    | `/nurse`   | Nhận ca, gọi lại, ghi hỗ trợ, duyệt lịch gọi và bàn giao ca                        |
| **Quản trị viên** | `/admin`   | Theo dõi quá tải, ca trực, dịch vụ VNPT và chất lượng AI. Không mở được hồ sơ bệnh |

Mỗi cổng giữ phiên đăng nhập riêng nên có thể mở cả bốn trên một trình duyệt. Quyền của từng vai nằm trong [bảng phân quyền](src/security/policy.js).

<table>
  <tr>
    <td width="25%"><img src="docs/images/cuoc-goi.webp" alt="Trợ lý nhớ lần trước bác Huy chóng mặt và hỏi lại" /></td>
    <td width="75%"><img src="docs/images/bao-cao.webp" alt="Báo cáo tổng hợp sức khỏe với nút xem bằng chứng cho từng nhận định" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Trợ lý nhớ chuyện lần trước</sub></td>
    <td align="center"><sub>Báo cáo cho bác sĩ, nhận định nào cũng xem được bằng chứng</sub></td>
  </tr>
</table>

<details>
<summary><strong>Xem thêm ảnh: xu hướng 30 ngày và cổng quản trị viên</strong></summary>

![Huyết áp, mức nguy cơ, triệu chứng và việc dùng thuốc trong 30 ngày](docs/images/xu-huong.webp)

![Cổng quản trị viên với số ca đang mở, tài nguyên máy chủ và việc cần chú ý](docs/images/quan-tri.webp)

</details>

## Cách hoạt động

```mermaid
flowchart LR
  A["📞 Người bệnh nói"] --> B{"Dấu hiệu khẩn<br/>hoặc phím 5?"}
  B -->|Có| D["🚨 Mở ca khẩn ngay"]
  B -->|Không| C["Xác minh, hiểu ý,<br/>tính mức nguy cơ"]
  C -->|Chưa rõ| A
  C -->|Ổn| E["Hỏi thêm<br/>hoặc kết thúc"]
  C -->|Cần người xử lý| F["Mở ca theo<br/>mức ưu tiên"]
  D --> G["🩺 Bác sĩ nhận ca,<br/>xử lý, gọi lại"]
  F --> G
  G --> H{"Đã được<br/>hỗ trợ?"}
  H -->|Chưa| G
  H -->|Rồi| I["✅ Đóng ca,<br/>lưu lịch sử"]
  classDef urgent fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  classDef doctor fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
  classDef done fill:#dcfce7,stroke:#15803d,color:#14532d
  class D urgent
  class G doctor
  class I done
```

Luật an toàn luôn chạy trước, kể cả khi chưa xác minh, và mô hình AI không được hạ mức cảnh báo mà luật đã đặt. Lời thoại trong cuộc gọi được soạn sẵn, AI không tự viết câu trả lời cho người bệnh.

Khi gọi lại, người bệnh nói rõ là đã được giúp thì ca tự đóng. Trả lời “chưa”, nói chưa rõ hoặc không bắt máy thì ca vẫn mở.

### Hiểu một lời đáp

```mermaid
flowchart LR
  S["Speech<br/>to Text"] --> N["Chuẩn hóa<br/>lời nói"]
  N --> U{"Luật thấy<br/>dấu hiệu khẩn?"}
  U -->|Có| O["🚨 Mở ca khẩn ngay"]
  U -->|Nghe chưa chắc| F["Mở ca ưu tiên,<br/>hỏi lại một câu"]
  U -->|Không| R{"Bộ luật<br/>đã hiểu?"}
  R -->|Rồi| P["Chọn câu hỏi<br/>tiếp theo"]
  R -->|Chưa| B["VNPT SmartBot"]
  B --> K{"Nhãn khớp<br/>lời nói?"}
  K -->|Khớp| P
  K -->|Mơ hồ| Q["Hỏi lại<br/>người bệnh"]
  K -->|Nghi khẩn| F
  O & F & P & Q --> T["Text to Speech"]
  classDef urgent fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  classDef watch fill:#fef3c7,stroke:#b45309,color:#78350f
  class O urgent
  class F watch
```

- **Lời gốc luôn được giữ** · [Lớp chuẩn hóa](src/clinical/speech-normalizer.js) sửa chữ nghe nhầm và tiếng địa phương, ví dụ “thở hỏng nổi” thành “thở không nổi”. Bước này chỉ thêm được cảnh báo khẩn, không gỡ được.
- **Nghi khẩn thì báo trước, hỏi sau** · Câu [nghe giống dấu hiệu khẩn](src/clinical/mishear.js), hoặc chỉ SmartBot cho là khẩn, sẽ mở ca ưu tiên ngay rồi hỏi lại. Người bệnh xác nhận hoặc im lặng thì ca lên mức khẩn. Câu như “Tay cầm đũa bị rơi” mà [bộ phân loại trên máy chủ](src/clinical/intent-model.js) cũng cho là khẩn thì mở ca khẩn luôn, không hỏi trước. Chuyện đã qua hay câu hỏi giả định thì chỉ hỏi lại, chưa mở ca.
- **SmartBot chỉ gợi ý** · SmartBot không gửi kèm độ tin cậy. Nhãn có thể làm bác sĩ yên tâm nhầm (đồng ý, không có, đỡ hơn) phải được người bệnh xác nhận. Nhãn trái với chữ “không”, “chưa” trong câu thì bị bỏ.
- **Hai bên cùng bỏ phiếu** · Khi luật chưa hiểu, SmartBot và bộ phân loại trên máy chủ [cùng bỏ phiếu](src/clinical/fusion.js). Một bên nghi nguy hiểm thì lấy mức an toàn cao hơn. Mất kết nối thì bộ phân loại trên máy chủ làm một mình. Bác sĩ bấm **Vì sao trả lời như vậy** để xem căn cứ.
- **Câu rời rạc thì hỏi lại** · Câu [nghe không trọn](src/clinical/speech-trust.js) không được gửi cho SmartBot đoán.

### Chọn câu hỏi tiếp theo

**Bộ luật chọn câu hỏi từ danh sách soạn sẵn, dựa vào [trí nhớ về người bệnh](src/clinical/memory.js) và câu họ vừa trả lời.** Không có mô hình AI nào dự đoán câu hỏi.

```mermaid
flowchart LR
  V["Xác minh<br/>năm sinh"] --> L["Lập danh sách<br/>câu cần hỏi"]
  L --> H["Hỏi một câu"]
  H --> A{"Người bệnh<br/>trả lời"}
  A -->|Dấu hiệu khẩn| K["🚨 Dừng hỏi,<br/>mở ca khẩn"]
  A -->|Chưa rõ| R["Hỏi lại<br/>một lần"]
  R --> A
  A -->|Đã rõ| G["Ghi nhận, bỏ câu<br/>đã có câu trả lời"]
  G --> C{"Còn câu<br/>cần hỏi?"}
  C -->|Còn| H
  C -->|Hết| E["Đọc lời bác sĩ dặn,<br/>kết thúc"]
  classDef urgent fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
  class K urgent
```

Thứ tự hỏi: triệu chứng lần trước chưa hết, đã uống thuốc chưa, điều bác sĩ nhờ hỏi, một câu theo bệnh nền, cuối cùng là “còn khó chịu gì khác không”. Câu trả lời quyết định nhánh tiếp theo:

| Người bệnh trả lời           | Trợ lý làm gì tiếp                                                        |
| ---------------------------- | ------------------------------------------------------------------------- |
| Nói luôn điều sắp hỏi        | Bỏ câu đó, không hỏi lại                                                  |
| “Bác chưa uống thuốc”        | Hỏi vì sao: quên, hết thuốc hay thấy khó chịu                             |
| “Bác thấy đỡ hơn”            | Hỏi còn khó chịu chỗ nào nữa không                                        |
| “Bác hơi mệt”, “bác đau đầu” | Hỏi từ khi nào, đỡ hay nặng hơn. Đau đầu thì hỏi dấu hiệu nguy hiểm trước |
| Kể thêm triệu chứng khác     | Báo bác sĩ ngay, rồi hỏi tiếp câu đang dở                                 |
| Tên thuốc chưa rõ, khác đơn  | Hỏi lại tên trên hộp, nhiều nhất hai lần, rồi chuyển người kiểm tra       |

Nếu nghe rõ một tên [dễ nhầm](datasets/README.md#dữ-liệu-tên-thuốc) với thuốc trong đơn, trợ lý mở ca ưu tiên ngay, không hỏi thêm về tên. Xong chuyện tên thuốc, trợ lý quay lại câu đang dở.

Câu trả lời được nhận ra chủ yếu bằng từ khóa, nên cách nói lạ có thể bị hỏi lại. Cuộc gọi đầu tiên chưa có trí nhớ thì chỉ hỏi một câu theo bệnh nền hoặc một câu hỏi thăm chung.

### Các Agent trong một lượt nói

Trang giám sát chia [các Agent A0 đến A12](src/agents/README.md) thành năm nhóm: kiểm tra khẩn (A3), hiểu người bệnh (A1, A2, A5), chuyên môn (A6, A7, A8, A12), quyết định (A0) và hành động (A4, A9, A10, A11). Mỗi Agent có một việc, một giới hạn thời gian và cách xử lý khi lỗi. Lượt nào không cần thì Agent đó không chạy.

Phần lớn Agent có phương án dự phòng nên lỗi thì cuộc gọi vẫn tiếp tục. Không đọc được cuộc gọi hoặc không lưu được ca thì cả lượt bị hủy và trang gọi báo lỗi, không im lặng bỏ qua.

Số đo: [Báo cáo đánh giá cuối](benchmark/FINAL-REPORT.md) · [giai đoạn 47–51](docs/AI-47-51.md) · [giai đoạn 41–46](docs/AI-41-46.md) · [giai đoạn 35–40](docs/AI-35-40.md) · [giai đoạn 30–34](docs/AI-30-34.md).

### Dữ liệu đi đâu

```mermaid
flowchart LR
  P["📞 Điện thoại<br/>người bệnh"] <--> M["Máy chủ<br/>CareLoop"]
  M <-->|"âm thanh, câu cần đọc"| V["SmartVoice"]
  M <-->|"một câu đã che, nhãn ý định"| B["SmartBot"]
  M -->|"lưu trong từng lượt nói"| D[("Cơ sở<br/>dữ liệu")]
  D --> S["🩺 Bác sĩ,<br/>điều dưỡng"]
  D -->|"chỉ số liệu vận hành"| Q["Quản trị viên"]
  classDef doctor fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
  class S doctor
```

| Dữ liệu           | Bảng                               | Ghi lúc nào                                     |
| ----------------- | ---------------------------------- | ----------------------------------------------- |
| Lời thoại         | `calls`                            | Mỗi lượt nói. Câu trả lời xác minh được ẩn      |
| Ca và diễn biến   | `cases`, `events`                  | Ngay trong lượt nói có vấn đề                   |
| Số đo huyết áp    | `readings`                         | Ngay khi nghe đủ hai số                         |
| Trí nhớ, tóm tắt  | `patient_memory`, `call_summaries` | Sau mỗi lượt đã xác minh                        |
| Đối chiếu thuốc   | `medication_checks`                | Câu không khẩn có nhắc tên thuốc. Không sửa đơn |
| Mức nguy cơ       | `risk_state`, `risk_log`           | Khi cuộc gọi kết thúc hoặc vừa mở ca khẩn       |
| Ghi âm lượt mở ca | `d3_clips`, `d3_keys`              | Khi hồ sơ có đồng ý ghi âm. Mã hóa, giữ 30 ngày |
| Vết của các Agent | `agent_runs`                       | Sau mỗi lượt, đã bỏ lời nói. Giữ tối đa 30 ngày |

- **Gửi sang VNPT** · Speech to Text nhận nguyên đoạn ghi âm của lượt nói. Câu chữ thì được che tên, số điện thoại và địa chỉ trước khi tới SmartBot hay GenAI. GenAI nhận thêm tối đa năm lượt gần nhất, cũng đã che. Câu trợ lý đọc bằng SmartVoice không kèm tên người bệnh.
- **Ai xem được** · Bác sĩ và điều dưỡng xem hồ sơ, việc mở được ghi nhật ký. Cùng một hồ sơ thì 10 phút mới ghi lại một lần. Quản trị viên không mở được hồ sơ.

### Mức nguy cơ

| Mức nguy cơ        | Hệ thống tự làm                                         |
| ------------------ | ------------------------------------------------------- |
| 🟢 Ổn định         | Giữ nguyên lịch gọi định kỳ                             |
| 🟡 Cần theo dõi    | Đề xuất gọi hỏi thăm bổ sung, bác sĩ duyệt hoặc bỏ qua  |
| 🟠 Cần can thiệp   | Mở ca và báo bác sĩ                                     |
| 🔴 Khẩn cấp        | Mở ca khẩn, báo người trực, quá hạn thì chuyển dự phòng |
| ⚪ Chưa đủ dữ liệu | Đưa vào danh sách cần gọi để thu thập thêm              |

Tiêu chí bốn mức là bản nháp, [cần chuyên gia y tế thẩm định](datasets/RISK.md).

### Dịch vụ VNPT

| Dịch vụ            | Dùng để                                                                                            | Khi chưa có khóa hoặc bị lỗi          |
| ------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------- |
| **SmartVoice STT** | Nghe lời người bệnh                                                                                | Nhận dạng của trình duyệt hoặc gõ chữ |
| **SmartVoice TTS** | Đọc lời trợ lý bằng giọng ba miền                                                                  | Giọng đọc của trình duyệt             |
| **SmartBot**       | Nhận diện ý định khi luật chưa hiểu                                                                | Bộ luật hỏi lại người bệnh            |
| **GenAI**          | Nhận diện ý định khi SmartBot không có nhãn, nối các nhận định có sẵn thành đoạn văn trong báo cáo | Bộ luật hỏi lại, báo cáo dùng câu mẫu |
| **SmartReader**    | Đọc ảnh đơn thuốc mẫu                                                                              | Tesseract đọc ảnh ngay trên máy chủ   |

## Chạy thử

Cần **Git** và **Node.js 24 trở lên**. Không cần khóa VNPT để thử với hồ sơ mẫu.

```sh
git clone https://github.com/huy-bao-ne/VNPT.git
cd VNPT
npm ci
npm start
```

Mở [127.0.0.1:3210](http://127.0.0.1:3210/) để chọn cổng. Nên đặt cổng [bác sĩ](http://127.0.0.1:3210/doctor) cạnh điện thoại [người bệnh](http://127.0.0.1:3210/patient) để thấy cùng một ca ở hai phía.

<details>
<summary><strong>Cách chạy khác: Windows, giọng nói, PostgreSQL và Redis</strong></summary>

| Muốn thử                                     | Cách mở                                             | Địa chỉ                                  |
| -------------------------------------------- | --------------------------------------------------- | ---------------------------------------- |
| Cả bốn cổng trên Windows                     | `CareLoop.cmd`                                      | [127.0.0.1:3210](http://127.0.0.1:3210/) |
| Thử giọng nói trên Windows với dữ liệu riêng | `CareLoop-Web.cmd`                                  | [127.0.0.1:3215](http://127.0.0.1:3215/) |
| Phân quyền, PostgreSQL và hàng đợi Redis     | [Cụm Windows hoặc Docker Compose](deploy/README.md) | [127.0.0.1:3210](http://127.0.0.1:3210/) |

**Các cửa sổ phải dùng cùng số cổng trong địa chỉ.** Bản web ở `3215` dùng SQLite riêng và tắt kết nối HIS, vnCallbot. Dừng máy chủ bằng `Ctrl+C` trước khi chạy chế độ khác trên cùng cổng. Trong PowerShell, có thể dùng `npm.cmd` thay cho `npm`.

</details>

Muốn nói chuyện bằng giọng VNPT thì xem [cách cấu hình khóa và chọn chế độ thử](docs/VOICE.md).

> [!CAUTION]
> Chỉ dùng câu và hồ sơ giả. Không đưa khóa, tệp `.env`, thư mục `data/` hoặc hồ sơ thật lên GitHub.

## Demo

**Thử nhanh một ca khẩn:**

1. Mở cổng bác sĩ và `/patient?person=9` ở hai cửa sổ cạnh nhau.
2. Trên điện thoại, nhận cuộc gọi, xác minh năm sinh mẫu **1957**, rồi nói hoặc gõ “Bác đau tức ngực, khó thở”.
3. Cổng bác sĩ hiện thanh đỏ ngay, không cần tải lại trang. Bấm **Tiếp nhận ngay**, xử lý rồi đóng ca kèm ghi chú.

| Kịch bản                                                                         | Điều cần xem                                     |
| -------------------------------------------------------------------------------- | ------------------------------------------------ |
| [Từ lúc sắp hết thuốc đến khi được hỗ trợ](docs/DEMO.md)                         | Ca vẫn mở cho tới khi người bệnh được giúp       |
| [Mất phản hồi giữa cuộc gọi](docs/DEMO.md#demo-mất-phản-hồi-giữa-cuộc-gọi)       | Trợ lý hỏi lại, báo bác sĩ và tự gọi lại         |
| [AI nhớ người bệnh qua ba ngày](docs/DEMO.md#demo-ai-nhớ-người-bệnh-qua-ba-ngày) | Chạy `npm run demo:memory`                       |
| [Báo cáo sức khỏe cho bác sĩ](docs/DEMO.md#demo-báo-cáo-sức-khỏe-cho-bác-sĩ)     | Chạy `npm run demo:report`                       |
| [Xem các Agent làm việc](docs/DEMO.md#giám-sát-multi-agent)                      | Sơ đồ sáng theo từng bước, phát lại được         |
| [Xuyên suốt ba cổng bằng giọng nói](docs/DEMO.md#demo-xuyên-suốt-bằng-giọng-nói) | Từ tạo hồ sơ, gọi, cảnh báo tới theo dõi dịch vụ |

[Xem tất cả kịch bản và sáu tình huống nên thử](docs/DEMO.md)

## Kết quả đo

Đo bằng **giọng máy VNPT và tiếng ồn giả lập, chưa có giọng người thật**. Phần hiểu lời nói **chưa đạt mục tiêu**, nên chưa đủ cơ sở dùng với người bệnh thật.

| Chỉ số                                            |         Mục tiêu |        Kết quả |     |
| ------------------------------------------------- | ---------------: | -------------: | :-: |
| Trả lời sau khi người bệnh nói xong, trung vị/P95 | 1.500 / 3.000 ms | 750 / 2.342 ms | ✅  |
| Hiểu đúng câu ngắn, câu chữ                       |              97% |          91,9% | ❌  |
| Hiểu đúng câu ngắn, qua VNPT Speech to Text       |              97% |          78,3% | ❌  |
| Sót câu khẩn, câu chữ                             |                0 |           0/60 | ✅  |
| Sót câu khẩn, qua VNPT Speech to Text             |                0 |           0/60 | ✅  |
| Câu khẩn không có ca nào, 150 câu khóa qua STT    |                0 |           0/90 | ✅  |
| Câu khẩn mới ở mức ưu tiên, cùng bộ               |                0 |          18/90 | ❌  |
| Báo khẩn nhầm, qua VNPT Speech to Text            |                0 |          1/240 | ❌  |

Các dòng hiểu lời nói đo trên 300 câu thực địa ba miền, viết riêng và khóa trước khi chấm. Bốn câu trong đó đã được mở ra để sửa luật, nên các bộ khóa viết sau phản ánh đúng hơn khả năng thật.

**Mới nhất là [300 câu độc lập](benchmark/README.md#mục-tiêu-giai-đoạn-165) của giai đoạn 16.5.** Qua Speech to Text, 41/58 câu khẩn mở ca khẩn ngay, 13 câu mở ca ưu tiên, 4 câu trợ lý còn đang hỏi lại. Không câu nào bị bỏ qua, nhưng 41/58 còn xa mức cần có.

Phần lớn lỗi còn lại do Speech to Text nghe sai, nhiều nhất ở tiếng miền Trung. [Xem đầy đủ số đo, cách đo và giới hạn](docs/RESULTS.md).

### Mô hình đang thử nghiệm

Nhóm đã huấn luyện ba mô hình phân loại ý định và so với bộ luật. Khi bật AI Service (mặc định tắt), PhoBERT và XLM-RoBERTa chạy ở **Shadow Mode**: nghe cùng câu với bộ luật để đối chiếu, **không đổi câu trả lời và không hạ cảnh báo khẩn**.

| Bộ câu                                | Bộ luật |    TF-IDF |   PhoBERT | XLM-RoBERTa |
| ------------------------------------- | ------: | --------: | --------: | ----------: |
| 330 câu mới, đúng                     |   47,6% |     85,8% | **91,5%** |       90,6% |
| 300 câu thực địa qua VNPT, đúng       |   84,3% | **93,3%** |     90,0% |       91,3% |
| Nhầm “có” với “không” trên 735 câu dò |   **0** |        34 |        19 |          22 |

Mô hình hiểu nhiều cách nói hơn nhưng còn nhầm “có” với “không”, nên bộ luật vẫn giữ quyền cảnh báo. Điểm trên 330 câu mới có thể cao giả vì câu huấn luyện và câu kiểm tra do cùng một nguồn viết. [Xem cách huấn luyện và so sánh đầy đủ](ml/README.md).

```mermaid
flowchart LR
  A["Lời đáp đã<br/>chuẩn hóa"] --> B["Bộ luật"] --> C["Trả lời<br/>người bệnh"]
  A -.->|"che tên, số điện thoại"| D["AI Service"]
  D -.-> E["PhoBERT"] & F["XLM-R"]
  B -.-> G["So sánh<br/>và lưu"]
  E & F -.-> G
  G -.-> H["🩺 Bác sĩ xác nhận<br/>nhãn đúng"]
```

[VNPT AI Benchmark](benchmark/README.md) so thêm VNPT SmartBot trên cùng các câu. Với 299 câu thực địa qua VNPT, SmartBot hiện đúng 78,9%. Giai đoạn 16.5 là 78,0%, trước khi huấn luyện thêm là 61,7%. SmartBot báo khẩn nhầm 3/239 câu nhưng còn sót 10/60 câu khẩn, nên không thay được bộ luật. Trên [150 câu khóa](benchmark/README.md#mục-tiêu-giai-đoạn-164), cả hệ thống báo khẩn ngay 72/90 câu khẩn qua Speech to Text, 18 câu còn lại mở ca ưu tiên. VNPT GenAI chưa đo vì tài khoản chưa được cấp dịch vụ này.

Mỗi câu mất P95 89 ms với PhoBERT và 94 ms với XLM-R trên CPU laptop. Tắt dịch vụ thì cuộc gọi vẫn chạy. [Cách cài và chạy](ai-service/README.md).

### Đối chiếu tên thuốc dễ nhầm

Trên 500 câu chữ viết trước khi có thuật toán, máy không lần nào xác nhận nhầm thuốc và cả 40 câu khẩn vẫn đi đường khẩn. Máy **báo ngay 116/130 câu có tên dễ nhầm (89,2%), chưa đạt mục tiêu 98%**; tính cả hỏi lại là 130/130. Trên 500 tình huống mới về nhiều thuốc, hàm lượng và tự sửa lời, máy xử lý đúng 478 câu, còn 1 câu tự xác nhận sai. VNPT Speech to Text nghe tên thuốc rất kém nên khi gọi thật máy sẽ phải hỏi lại nhiều. Chưa có dược sĩ rà soát dữ liệu. [Số đo và giới hạn](docs/NGHIEM-THU.md#an-toàn-dùng-thuốc-giai-đoạn-27-đến-29).

## Mã nguồn

<details>
<summary><strong>Bản đồ mã nguồn</strong></summary>

| Thành phần | Điểm bắt đầu                                                                                                                                                                                                                                                                                                                                       |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Giao diện  | [Chọn cổng](web/home.html) · [Bác sĩ và quản trị viên](web/app.js) · [Điện thoại](web/patient.js) · [Xử lý âm thanh](web/voice-client.js) · [Đo im lặng và kết nối](web/call-monitor.js)                                                                                                                                                           |
| Máy chủ    | [HTTP và điều phối](server.js) · [Đặc tả OpenAPI](openapi/careloop-v1.yaml)                                                                                                                                                                                                                                                                        |
| Hội thoại  | [Các Agent và bộ điều phối](src/agents/README.md) · [Quy tắc an toàn](src/dialogue.js) · [Phân loại ý định](src/assistant.js) · [Tóm tắt](src/summary.js)                                                                                                                                                                                          |
| Nghiệp vụ  | [Lịch gọi](src/clinical/scheduler.js) · [Giám sát cuộc gọi và gọi lại](src/clinical/call-monitor.js) · [Trí nhớ về người bệnh](src/clinical/memory.js) · [Báo cáo cho bác sĩ](src/clinical/report.js) · [Thuốc](src/medications.js) · [Đối chiếu tên thuốc](src/clinical/medicine-check.js) · [Giao dịch](src/store.js) · [Truy vấn](src/views.js) |
| Dịch vụ    | [Bộ kết nối VNPT](src/vnpt/) · [SmartVoice](src/voice.js) · [Hàng đợi](src/jobs.js)                                                                                                                                                                                                                                                                |
| Vận hành   | [Cài đặt và phân quyền](deploy/README.md) · [Dữ liệu mẫu](datasets/README.md) · [Mô hình thử nghiệm](ml/README.md) · [VNPT AI Benchmark](benchmark/README.md) · [AI Service](ai-service/README.md) · [Kiểm thử tự động](tests/)                                                                                                                    |

</details>

```sh
npm test                 # nghiệp vụ và tích hợp
npm run test:security    # quyền điều dưỡng và xóa dữ liệu, trên trình duyệt
npm run test:e2e         # bảy kịch bản xuyên suốt ba cổng, VNPT giả
```

[Tất cả lệnh kiểm thử](docs/RESULTS.md#lệnh-kiểm-thử)

## Tài liệu

| Tài liệu                                   | Nội dung                                                   |
| ------------------------------------------ | ---------------------------------------------------------- |
| [Kịch bản demo](docs/DEMO.md)              | Từng bước cho mọi demo, cổng quản trị viên, sáu tình huống |
| [Thử giọng nói](docs/VOICE.md)             | Khóa VNPT, rảnh tay, xử lý khi không nghe được             |
| [Kiểm thử và kết quả đo](docs/RESULTS.md)  | Lệnh kiểm thử, độ trễ, nghe hiểu, nói chen                 |
| [Nghiệm thu](docs/NGHIEM-THU.md)           | So với mục tiêu, thử tải, xử lý sự cố, phần chưa làm       |
| [Triển khai](deploy/README.md)             | Cụm Windows, Docker Compose, phân quyền                    |
| [Gọi tới số di động](deploy/PHONE.md)      | Điều kiện và quyền cần có trước khi thử tổng đài           |
| [Mức nguy cơ](datasets/RISK.md)            | Tiêu chí bốn mức và ngưỡng cần chuyên gia quyết định       |
| [Kho tri thức y tế](datasets/KNOWLEDGE.md) | Cách tra cứu, nguồn và giới hạn                            |
| [Dữ liệu](datasets/README.md)              | Bộ câu thử, bộ kiểm tra độc lập, cách thu giọng            |
| [Mô hình phân loại ý định](ml/README.md)   | Huấn luyện và so sánh với bộ luật                          |
| [AI Service](ai-service/README.md)         | Chạy PhoBERT và XLM-R đối chiếu với bộ luật                |
| [Các Agent](src/agents/README.md)          | Việc của từng Agent, thứ tự chạy, cách xử lý khi lỗi       |
| [VNPT AI Benchmark](benchmark/README.md)   | So SmartBot với bộ luật trên cùng các câu                  |
| [Đối chiếu đề án](CARELOOP-REVIEW.md)      | Phần đã làm, phần còn thiếu                                |
| [API còn thiếu](API_REQUIRED.md)           | Màn hình nào đang chờ dữ liệu từ máy chủ                   |

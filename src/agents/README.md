# Các Agent của một cuộc gọi

Mỗi tệp khai báo một Agent: nhiệm vụ, dữ liệu vào và ra, dịch vụ dùng, thời gian tối đa, phương án khi lỗi và quyền dữ liệu. Agent chỉ bọc các hàm nghiệp vụ đã có, không chứa luật y tế mới.

```mermaid
flowchart LR
  A3["A3 Safety<br/>luật khẩn"] -->|Khẩn| T
  A3 -->|Không khẩn| A1["A1 Context"]
  A1 --> A5["A5 Consistency"] --> P["A2 Conversation<br/>A3 Safety, mô hình"]
  P --> T["Giao dịch<br/>A7 · A6 · A11 · A12 · A10 · A8 · A9"]
  T --> R["Trả lời người bệnh"]
  R -.-> A4["A4 Summary"]
  R -.-> S["PhoBERT, XLM-R<br/>Shadow Mode"]
```

| Tệp                                   | Vai trò                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| [agent.js](agent.js)                  | Khuôn khai báo, đo thời gian, cắt khi quá giờ và chuyển sang dự phòng           |
| [registry.js](registry.js)            | Danh bạ Agent                                                                   |
| [orchestrator.js](orchestrator.js)    | Chạy A5, A2 và phần mô hình của A3 cho lượt không khẩn                          |
| [Ghi vết](../observability/agents.js) | Gom các bước của từng lượt, gửi trực tiếp và lưu cho trang Giám sát Multi-Agent |

## Điều không được phá

- **Luật khẩn chạy đầu tiên.** Câu khẩn đi thẳng tới giao dịch mở ca, không qua bộ điều phối và không chờ dịch vụ ngoài.
- **Mô hình chỉ chọn ý định trong danh sách đã duyệt.** Nhãn lạ, câu trả lời tự do hay đề nghị về thuốc đều bị bỏ. Mô hình thêm được cảnh báo, không gỡ được cảnh báo của luật.
- **SmartBot chỉ được hỏi khi bộ luật chưa hiểu**, và đứng trước GenAI. Không có GenAI thì cuộc gọi vẫn chạy đủ. SmartBot không có nhãn thì A2 hỏi lại người bệnh một lần, lời kể vẫn được báo bác sĩ ngay.
- **SmartBot và [bộ phân loại trên máy chủ](../clinical/intent-model.js) cùng bỏ phiếu** ở [fusion.js](../clinical/fusion.js). Một bên nghi nguy hiểm thì lấy mức an toàn cao hơn. Một bên nghe là đỡ, một bên nghe là nặng hơn thì hỏi thẳng người bệnh. SmartBot lỗi thì bộ phân loại làm một mình (`local_model`), theo đúng mọi chốt dành cho nhãn SmartBot.
- **Nhãn SmartBot chưa phải lời người bệnh.** “Đồng ý”, “không có”, “đỡ hơn” phải được người bệnh xác nhận. Câu hỏi về dấu hiệu khẩn không bao giờ dùng nhãn này. Luật nằm ở `botAnswer` trong [answers.js](../clinical/answers.js).
- **Nhãn phải có căn cứ trong lời nói.** [bot-labels.js](../clinical/bot-labels.js) so nhãn với lời vừa nói và câu vừa hỏi, không khớp thì hỏi lại. Lời nói rõ là chuyện thường ngày mà bị gắn nhãn khẩn thì chưa mở ca, chỉ hỏi thẳng “Bác đang cần giúp khẩn cấp ngay lúc này, đúng không ạ?”.
- **Dấu hiệu khẩn được xét hai lần**, trên câu gốc và câu đã [chuẩn hóa](../clinical/speech-normalizer.js), rồi lấy mức nặng hơn.
- **Lời nghe nghi là khẩn, hoặc chỉ SmartBot cho là khẩn,** thì mở ca ưu tiên cho bác sĩ trước, hỏi lại sau. Người bệnh xác nhận hoặc im lặng thì nâng lên khẩn. Trả lời “không” thì ca vẫn còn để bác sĩ xem.
- **A12 chỉ đối chiếu tên thuốc, không xác nhận và không sửa.** Câu khẩn không đi qua A12. Có trong đơn chỉ là bằng chứng phụ: tên khác nghe rõ thì vẫn báo khác đơn. A12 không đọc tên thuốc đoán được cho người bệnh, hỏi lại nhiều nhất hai lần rồi chuyển người. A12 bị lỗi thì giữ nguyên lời và mở việc cho người kiểm tra. Mã ở [medicine-check.js](../clinical/medicine-check.js) và [medicine-flow.js](../clinical/medicine-flow.js).
- **Một Agent lỗi không dừng cuộc gọi.** Riêng A10 (ca thường, ca ưu tiên) và A11 (ca khẩn) thì không được im lặng bỏ qua: ghi ca lỗi thì cả lượt bị hủy và trang gọi nhận thông báo lỗi.
- **Vết không chứa dữ liệu người bệnh.** `report` chỉ trả về câu soạn sẵn và con số. Không đưa lời nói, tên, thuốc, số đo, mã cuộc gọi hay mã người bệnh vào đây.
- **PhoBERT và XLM-R không phải Agent.** Chúng chạy sau khi người bệnh đã nhận câu trả lời.

## Khi cơ sở dữ liệu lỗi

Vết chờ trong [hàng ghi](../observability/outbox.js) và chỉ được bỏ khi cơ sở dữ liệu xác nhận đã lưu đúng phiên bản đó. Ghi lỗi thì thử lại sau 2, 4, 8 giây, tối đa 60 giây, tổng cộng 8 lần rồi ngừng. Có lượt mới thì thử thêm một lần sau 60 giây, hoặc bấm **Thử lưu lại** trên trang giám sát. Hàng ghi giữ tối đa 5.000 lượt trong bộ nhớ, nên **tắt máy chủ trước khi lưu xong thì các lượt đang chờ bị mất**. Trang luôn báo khi lịch sử chưa đồng bộ.

Với PostgreSQL, kết nối bị ngắt được nối lại ở giao dịch kế tiếp. Giao dịch đang dở thì hỏng trọn vẹn và người gọi nhận lỗi.

## Giới hạn thời gian

Chỉ A2 và A3 bị cắt khi quá giờ, vì hai Agent này chờ mô hình hoặc dịch vụ ngoài. Các Agent còn lại chạy liền mạch, vượt thời gian tối đa thì được đếm vào mục “quá thời gian” trên trang giám sát.

# Các Agent của một cuộc gọi

[← Về trang chính](../../README.md)

Mỗi tệp khai báo một Agent: nhiệm vụ, dữ liệu vào và ra, dịch vụ dùng, thời gian tối đa, phương án khi lỗi và quyền dữ liệu. Agent chỉ bọc các hàm nghiệp vụ đã có, không chứa luật y tế mới.

## Một lượt nói chạy thế nào

```mermaid
flowchart LR
  A3["A3 Safety<br/>luật khẩn"] -->|Không khẩn| A1["A1 Memory<br/>nạp cuộc gọi"]
  A1 --> A5["A5 Consistency"] --> P["A2 Conversation<br/>A3 Safety, mô hình"]
  P --> B
  A3 -->|Khẩn| B
  subgraph T["Một giao dịch cơ sở dữ liệu"]
    direction LR
    B["Bộ luật hội thoại<br/>A6 · A7 · A1 · A12"] --> A0["A0 Orchestrator<br/>đối chiếu, ghi lý do"]
    A0 --> H["A9 · A10 hoặc A11<br/>A1 ghi nhớ · A8"]
  end
  H --> R["Trả lời người bệnh"]
  R -.-> A4["A4 Report"]
  R -.-> S["PhoBERT, XLM-R<br/>Shadow Mode"]
```

Sơ đồ ghi mọi Agent có thể chạy. Mỗi lượt chỉ dùng những Agent cần cho lượt đó, trang giám sát ghi **Không cần chạy** cho phần còn lại.

| Agent                                          | Việc                                                      | Chạy khi                               |   Tối đa | Khi lỗi                              |
| ---------------------------------------------- | --------------------------------------------------------- | -------------------------------------- | -------: | ------------------------------------ |
| [A0 Orchestrator](resolver.js)                 | Đối chiếu kết quả, ghi lý do, buộc báo khẩn nếu bị bỏ sót | Mọi lượt nói                           |    50 ms | Giữ quyết định của bộ luật           |
| [A1 Memory](context.js)                        | Nhớ chuyện các lần gọi, chọn câu hỏi tiếp theo            | Mọi lượt, trừ câu khẩn trước xác minh  | 1.000 ms | Hỏi câu chung, không dùng trí nhớ    |
| [A2 Conversation](conversation.js)             | Hiểu ý người bệnh, gọi SmartBot khi bộ luật chưa hiểu     | Câu không khẩn, sau khi xác minh       | 4.000 ms | Dùng bộ hiểu ý trên máy chủ          |
| [A3 Safety](safety.js)                         | Tìm dấu hiệu khẩn                                         | Mọi lượt nói, trước mọi Agent khác     | 2.000 ms | Giữ kết quả của luật                 |
| [A4 Report](summary.js)                        | Lập phiếu tóm tắt, mỗi dòng kèm câu gốc                   | Cuộc gọi vừa kết thúc                  |   200 ms | Bác sĩ đọc lời thoại gốc             |
| [A5 Consistency](consistency.js)               | Ghi chú chỗ trái với lượt trước hoặc lượng thuốc đã cấp   | Đang hỏi thăm sức khỏe                 |    50 ms | Bỏ qua bước đối chiếu                |
| [A6 Medication](medication.js)                 | Ước tính thuốc còn đủ không, ghi số viên đếm được         | Vừa xác minh xong, đang đếm thuốc      |    50 ms | Bỏ qua phần ước tính                 |
| [A7 Knowledge](knowledge.js)                   | Tra tài liệu có nguồn khi người bệnh hỏi về bệnh          | Câu có thể là câu hỏi kiến thức        |   150 ms | Chuyển câu hỏi cho bác sĩ            |
| [A8 Risk](risk.js)                             | Tính lại mức nguy cơ bốn bậc                              | Cuộc gọi kết thúc, vừa mở ca khẩn      |   300 ms | Giữ mức cũ, lần rà soát sau tính lại |
| [A9 Monitoring](monitoring.js)                 | Theo dõi im lặng, micro và kết nối                        | Có tín hiệu từ trang gọi, sau mỗi lượt |   300 ms | Tiến trình cảnh báo tự phát hiện     |
| [A10 Follow-up](followup.js)                   | Mở ca ưu tiên hoặc ca thường, hẹn gọi lại                 | Cần bác sĩ xem, cuộc gọi nhỡ           |   300 ms | Hủy cả lượt và báo lỗi               |
| [A11 Emergency](emergency.js)                  | Mở ca khẩn, báo bác sĩ trực và người thân (mô phỏng)      | Có dấu hiệu khẩn                       |   300 ms | Hủy cả lượt và báo lỗi               |
| [A12 Medication Verification](verification.js) | Đối chiếu tên thuốc nghe được với đơn, cần thì hỏi lại    | Câu không khẩn có nhắc tên thuốc       |   150 ms | Bỏ qua đối chiếu, vẫn lưu lời gốc    |

## Ai chọn câu hỏi tiếp theo

**Bộ luật hội thoại chọn, không phải A0 và không phải mô hình AI.**

- **A1 lập danh sách** · Sau khi xác minh, A1 đọc [trí nhớ](../clinical/memory.js) rồi xếp các câu soạn sẵn cần hỏi. Người bệnh trả lời tới đâu, A1 bỏ câu đã có câu trả lời và rẽ nhánh tới đó.
- **A2 chỉ đưa nhãn** · Nhãn của SmartBot chọn được một nhánh đã duyệt, không viết ra câu nói mới.
- **A12 chen câu hỏi về tên thuốc** · Tên thuốc nghe chưa rõ hoặc khác đơn thì trợ lý hỏi lại bằng câu soạn sẵn, nhiều nhất hai lần, rồi quay lại câu đang dở.
- **A0 xem lại cuối cùng** · A0 so kết quả theo 13 quy tắc cố định, ghi lý do và chỗ các Agent trái ý nhau. A0 chỉ đổi kết quả trong một trường hợp: có dấu hiệu khẩn mà nhánh hội thoại chưa báo.

## Tệp dùng chung

| Tệp                                   | Vai trò                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| [agent.js](agent.js)                  | Khuôn khai báo, đo thời gian, cắt khi quá giờ và chuyển sang dự phòng           |
| [registry.js](registry.js)            | Danh bạ Agent                                                                   |
| [resolver.js](resolver.js)            | A0 và 13 quy tắc ưu tiên                                                        |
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
- **Agent có phương án dự phòng thì lỗi không dừng cuộc gọi.** Bốn Agent đọc và ghi cuộc gọi thì không được im lặng bỏ qua: A1 không nạp được cuộc gọi, A9 không ghi được theo dõi, A10 hay A11 không mở được ca thì cả lượt bị hủy và trang gọi nhận thông báo lỗi.
- **Vết không chứa dữ liệu người bệnh.** `report` chỉ trả về câu soạn sẵn và con số. Không đưa lời nói, tên, thuốc, số đo, mã cuộc gọi hay mã người bệnh vào đây.
- **PhoBERT và XLM-R không phải Agent.** Chúng chạy sau khi người bệnh đã nhận câu trả lời.

## Khi cơ sở dữ liệu lỗi

Vết chờ trong [hàng ghi](../observability/outbox.js) và chỉ được bỏ khi cơ sở dữ liệu xác nhận đã lưu đúng phiên bản đó. Ghi lỗi thì thử lại sau 2, 4, 8 giây, tối đa 60 giây, tổng cộng 8 lần rồi ngừng. Có lượt mới thì thử thêm một lần sau 60 giây, hoặc bấm **Thử lưu lại** trên trang giám sát. Hàng ghi giữ tối đa 5.000 lượt trong bộ nhớ, nên **tắt máy chủ trước khi lưu xong thì các lượt đang chờ bị mất**. Trang luôn báo khi lịch sử chưa đồng bộ.

Với PostgreSQL, kết nối bị ngắt được nối lại ở giao dịch kế tiếp. Giao dịch đang dở thì hỏng trọn vẹn và người gọi nhận lỗi.

## Giới hạn thời gian

Chỉ A2 và A3 bị cắt khi quá giờ, vì hai Agent này chờ mô hình hoặc dịch vụ ngoài. Các Agent còn lại chạy liền mạch, vượt thời gian tối đa thì được đếm vào mục “quá thời gian” trên trang giám sát.

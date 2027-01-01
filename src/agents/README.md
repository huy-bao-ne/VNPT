# Mười Agent của một cuộc gọi

Mỗi tệp khai báo một Agent: nhiệm vụ, dữ liệu vào và ra, dịch vụ dùng, thời gian tối đa, phương án khi lỗi và quyền dữ liệu. Agent chỉ bọc các hàm nghiệp vụ đã có, không chứa luật y tế mới.

```mermaid
flowchart LR
  A3["A3 Safety<br/>luật khẩn"] -->|Khẩn| T
  A3 -->|Không khẩn| A1["A1 Context"]
  A1 --> A5["A5 Consistency"] --> P["A2 Conversation<br/>A3 Safety, mô hình"]
  P --> T["Giao dịch<br/>A7 · A6 · A10 · A8 · A9"]
  T --> R["Trả lời người bệnh"]
  R -.-> A4["A4 Summary"]
  R -.-> S["PhoBERT, XLM-R<br/>Shadow Mode"]
```

| Tệp                                   | Vai trò                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| [agent.js](agent.js)                  | Khuôn khai báo, đo thời gian, cắt khi quá giờ và chuyển sang dự phòng           |
| [registry.js](registry.js)            | Danh bạ 10 Agent                                                                |
| [orchestrator.js](orchestrator.js)    | Chạy A5, A2 và phần mô hình của A3 cho lượt không khẩn                          |
| [Ghi vết](../observability/agents.js) | Gom các bước của từng lượt, gửi trực tiếp và lưu cho trang Giám sát Multi-Agent |

## Điều không được phá

- **Luật khẩn chạy đầu tiên.** Câu khẩn đi thẳng tới giao dịch mở ca, không qua bộ điều phối và không chờ dịch vụ ngoài.
- **Mô hình chỉ chọn ý định trong danh sách đã duyệt.** Nhãn lạ, câu trả lời tự do hay đề nghị về thuốc đều bị bỏ. Mô hình thêm được cảnh báo, không gỡ được cảnh báo của luật.
- **Một Agent lỗi không dừng cuộc gọi.** Riêng A10 mở ca thì không được im lặng bỏ qua: ghi ca lỗi thì cả lượt bị hủy và trang gọi nhận thông báo lỗi.
- **Vết không chứa dữ liệu người bệnh.** `report` chỉ trả về câu soạn sẵn và con số. Không đưa lời nói, tên, thuốc, số đo, mã cuộc gọi hay mã người bệnh vào đây.
- **PhoBERT và XLM-R không phải Agent.** Chúng chạy sau khi người bệnh đã nhận câu trả lời.

Chỉ A2 và A3 bị cắt khi quá giờ, vì hai Agent này chờ mô hình hoặc dịch vụ ngoài. Các Agent còn lại chạy liền mạch, vượt thời gian tối đa thì được đếm vào mục “quá thời gian” trên trang giám sát.

# VNPT AI Benchmark

So năm cách hiểu lời đáp của người bệnh trên cùng các câu: bộ luật đang dùng, VNPT SmartBot, VNPT GenAI, PhoBERT và XLM-RoBERTa. [Xem bảng kết quả đầy đủ](REPORT.md) hoặc mở [comparison.csv](comparison.csv) bằng Excel.

**VNPT GenAI chưa được đo** vì tài khoản VNPT hiện chưa được cấp dịch vụ này. Lệnh đo đã sẵn, có khóa là chạy được. Bốn phương pháp còn lại đã đo đủ 930 câu.

## Kết quả chính

Đo trên 300 câu thực địa đã qua VNPT Speech to Text, là bộ gần với cuộc gọi thật nhất:

| Phương pháp   |  Accuracy |  Macro F1 | Sót khẩn |    P95 |
| ------------- | --------: | --------: | -------: | -----: |
| Rule-based    |     83,3% |     84,8% |     1/60 | 0,8 ms |
| VNPT SmartBot |     22,0% |     16,2% |    18/60 | 294 ms |
| VNPT GenAI    |   Chưa đo |         — |        — |      — |
| PhoBERT       |     90,0% |     89,8% |     1/60 |  91 ms |
| XLM-RoBERTa   | **91,3%** | **91,6%** |     1/60 | 105 ms |

PhoBERT và XLM-RoBERTa gần như ngang nhau, khoảng tin cậy của chúng chồng lên nhau ở cả ba bộ. P95 của SmartBot gồm cả đường mạng, hai mô hình chạy trên CPU của máy này.

**Điểm SmartBot thấp không có nghĩa là SmartBot kém.** Kho ý định trên console hiện phục vụ việc khác:

- Chỉ 4 trong 11 nhãn có ý định tương ứng: khẩn, nặng hơn, nhắc lại và nội dung khác. Chỉ tính các nhãn này, SmartBot đúng 55,0% trên bộ thực địa và 61,7% trên bộ kiểm tra ý định.
- 518/930 câu có câu trả lời nhưng không kèm nhãn. Hỏi lại 40 câu thì cả 40 cho kết quả như lần đầu, nên đây không phải lỗi tạm thời.
- SmartBot không nhận được câu hỏi đi trước. Bỏ câu hỏi với mọi phương pháp thì SmartBot vẫn thấp nhất.

## Nên dùng kết quả này thế nào

Chưa thay đổi gì trong cuộc gọi thật. Số đo ủng hộ hướng sau:

1. **Giữ bộ luật đi trước và giữ quyền báo khẩn.** Luật trả lời dưới 1 ms. SmartBot sót 18/60 câu khẩn nên không được dùng để quyết định khẩn.
2. **Không gọi mọi dịch vụ cho mỗi lượt.** Luật chỉ chưa hiểu 24,3% số câu thực địa qua Speech to Text. Chỉ những lượt này mới cần hỏi thêm.
3. **PhoBERT hoặc XLM-RoBERTa là ứng viên để hỏi thêm**, vẫn ở Shadow Mode. Ghép với luật thì đúng tăng từ 83,3% lên 90,0 và 91,0%, phải hỏi lại giảm từ 12,3% xuống khoảng 2%. Đổi lại, hiểu sai tăng từ 4,3% lên 7,7 và 7,3%, nên chưa đủ an toàn để tự trả lời.
4. **SmartBot trong cuộc gọi hiện tại giúp được ít.** Chưa có GenAI nên cuộc gọi đang hỏi SmartBot khi luật không nhận ra gì. Với 300 câu qua Speech to Text, máy hỏi 66 lượt, dùng được nhãn ở 23 lượt, không cứu thêm câu khẩn nào và báo khẩn nhầm thêm 1 câu. Mỗi lượt hỏi chờ thêm khoảng 0,2 đến 0,3 giây. Nên bổ sung ý định cho 7 nhãn còn thiếu trên console rồi đo lại.

## Chạy

```sh
npm run benchmark:local      # bộ luật, PhoBERT, XLM-RoBERTa trên máy này
npm run benchmark:smartbot   # gọi SmartBot thật, tối đa 826 lượt
npm run benchmark:genai      # gọi GenAI thật, tối đa 827 lượt
npm run benchmark:compare    # chấm điểm và ghi báo cáo, không gọi dịch vụ
```

- **Tiến độ được lưu sau từng câu** vào `results/`. Chạy lại lệnh thì câu đã xong không bị gọi lại.
- **Hết hạn mức, khóa sai hoặc hết hạn** thì lệnh dừng ngay. Có hạn mức mới thì chạy lại đúng lệnh đó. Câu lỗi mạng được thử ba lần rồi đo lại ở lần chạy sau.
- `-- --limit=20` chỉ đo 20 câu. `-- --fresh` bỏ kết quả cũ và đo lại từ đầu, có tốn hạn mức.
- Khi được cấp GenAI, `benchmark:genai` cần `VNPT_GENAI_URL`, `VNPT_GENAI_TOKEN_ID`, `VNPT_GENAI_TOKEN_KEY` và `VNPT_GENAI_ACCESS_TOKEN` trong `.env`.
- `benchmark:local` tự bật [AI Service](../ai-service/README.md) nếu đã cài và có trọng số.

## Cách chấm

- **Ba bộ câu:** 330 câu kiểm tra ý định, 300 câu thực địa dạng chữ, và 300 câu đó sau khi giọng máy VNPT đọc trong tiếng ồn giả lập rồi qua Speech to Text. Tất cả là câu tự viết, không lấy từ người bệnh. Câu gửi đi vẫn được che số điện thoại và địa chỉ.
- **Cùng 11 nhãn.** Cách quy ý định SmartBot về nhãn được chốt trước khi đo, trong [build-dataset.js](../ml/build-dataset.js). Ví dụ `emergency` và `unresponsive` là khẩn, còn `stable` là nội dung khác vì câu mẫu trên console gồm cả “vẫn khỏe” lẫn “vẫn như trước”.
- **Không có kết quả vẫn tính là sai** trong Accuracy chung, và được đếm riêng trong báo cáo. Nhãn dịch vụ không hỗ trợ cũng tách riêng.
- Tệp kết quả chỉ có mã câu và nhãn, không có câu nói. Không xem câu sai của ba bộ này để sửa luật, thêm mẫu câu hay đổi lời dẫn GenAI.

## Giới hạn

- Chưa có giọng người thật. Bộ câu và bộ luật do cùng một nhóm viết, câu huấn luyện và 330 câu kiểm tra cùng một nguồn, nên điểm có thể cao hơn thực tế.
- SmartBot được đo một ngày, hai câu cùng lúc. Độ trễ giờ khác có thể khác.

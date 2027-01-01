# VNPT AI Benchmark

So năm cách hiểu lời đáp của người bệnh trên cùng các câu: bộ luật đang dùng, VNPT SmartBot, VNPT GenAI, PhoBERT và XLM-RoBERTa. [Xem bảng kết quả đầy đủ](REPORT.md) hoặc mở [comparison.csv](comparison.csv) bằng Excel.

**VNPT GenAI chưa được đo** vì tài khoản VNPT hiện chưa được cấp dịch vụ này. Lệnh đo đã sẵn, có khóa là chạy được. Bốn phương pháp còn lại đã đo đủ 930 câu.

## Kết quả chính

Đo trên 300 câu thực địa đã qua VNPT Speech to Text, là bộ gần với cuộc gọi thật nhất:

| Phương pháp   |  Accuracy |  Macro F1 | Sót khẩn |    P95 |
| ------------- | --------: | --------: | -------: | -----: |
| Rule-based    |     84,0% |     85,3% |     0/60 | 0,9 ms |
| VNPT SmartBot |     61,7% |     73,7% |    22/60 | 263 ms |
| VNPT GenAI    |   Chưa đo |         — |        — |      — |
| PhoBERT       |     90,0% |     89,8% |     1/60 |  91 ms |
| XLM-RoBERTa   | **91,3%** | **91,6%** |     1/60 | 105 ms |

PhoBERT và XLM-RoBERTa gần như ngang nhau, khoảng tin cậy của chúng chồng lên nhau ở cả ba bộ. P95 của SmartBot gồm cả đường mạng, hai mô hình chạy trên CPU của máy này.

## Mục tiêu giai đoạn 16.3

Đây là mục tiêu kiểm thử nội bộ, chưa phải tiêu chuẩn xác nhận an toàn lâm sàng. Đo cả đường xử lý: chuẩn hóa, bộ luật, SmartBot và lớp kiểm nhãn.

| Chỉ số                          | Bộ thực địa qua STT, trước → sau | Mục tiêu |   Kết quả    | 192 câu mới qua STT, trước → sau |
| ------------------------------- | -------------------------------: | -------: | :----------: | -------------------------------: |
| Sót câu khẩn                    |                      1 → 0 (/60) |        0 |     Đạt      |                      8 → 6 (/36) |
| Dùng thẳng nhãn SmartBot mà sai |                            2 → 0 |        0 |     Đạt      |                            3 → 2 |
| SmartBot báo khẩn nhầm thêm     |                            1 → 0 |        0 |     Đạt      |                            0 → 0 |
| Dùng thẳng nhãn và đúng         |                            4 → 3 |      ≥ 4 | **Chưa đạt** |                            8 → 8 |

- **Cột 192 câu mới mới là đánh giá khách quan.** Bốn câu TD-016, TD-150, TD-216, TD-278 của bộ thực địa và hai câu YD-207, YD-209 của bộ ý định đã được mở ra để sửa lỗi, nên các bộ đó đẹp lên là đương nhiên.
- **6/36 câu khẩn mới vẫn bị sót qua Speech to Text**, và 3/36 trên câu chữ. Trong 6 câu này, 4 câu vẫn mở ca ưu tiên cho bác sĩ ngay lượt đó. Hai câu còn lại chưa mở ca nào. Trên câu chữ có một câu như vậy.
- Lượt dùng thẳng còn thiếu là một câu chỉ có chữ “quên”, không nhắc chuyện uống. Câu đó có thể là quên uống hoặc không nhớ đã uống chưa, nên máy hỏi lại.
- 192 câu mới được viết và khóa trước khi sửa mã. Nhãn đếm theo nhóm của bộ này được xem một lần để quyết định tin nhãn khẩn của SmartBot theo mặc định và bỏ nhãn bình thường khi lời nói có dấu hiệu nguy hiểm. Không câu sai nào của bộ này được mở ra.

## SmartBot trước và sau khi thêm 7 ý định

Console tăng từ 16 lên 23 ý định, từ 344 lên 554 câu huấn luyện, nên đã có đủ 11 nhãn.

| Chỉ số, trên bộ qua Speech to Text |  Trước |    Sau |
| ---------------------------------- | -----: | -----: |
| Accuracy                           |  22,0% |  61,7% |
| Macro F1                           |  16,2% |  73,7% |
| Bỏ sót câu khẩn                    |  18/60 |  22/60 |
| Báo khẩn nhầm                      | 12/240 |  8/240 |
| Không trả về nhãn (cả 930 câu)     |    518 |    294 |
| P95                                | 294 ms | 263 ms |

- **SmartBot nhận ra ít câu khẩn hơn trước**, ở cả ba bộ câu. Có thể ý định mới hút bớt câu, cần thêm câu mẫu cho `emergency` trên console.
- 294/930 câu vẫn không có nhãn.
- **Chưa kiểm tra được câu trùng.** 210 câu huấn luyện mới chỉ có trên console. Nếu có câu trùng với bộ đo thì điểm “Sau” cao hơn thực tế. Xuất bản mới rồi chạy [import-smartbot.ps1](../datasets/import-smartbot.ps1) để đối chiếu.
- SmartBot không nhận được câu hỏi đi trước. Bỏ câu hỏi với mọi phương pháp thì SmartBot vẫn thấp nhất: 64,7% so với 94,0% của bộ luật.

## Nên dùng kết quả này thế nào

Cuộc gọi đang chạy theo mục 1, 2 và 4. Mục 3 vẫn là đề xuất.

1. **Giữ bộ luật đi trước và giữ quyền báo khẩn.** Luật trả lời dưới 1 ms. SmartBot sót 22/60 câu khẩn nên không được dùng để quyết định khẩn.
2. **Không gọi mọi dịch vụ cho mỗi lượt.** Luật chỉ chưa hiểu 23,7% số câu thực địa qua Speech to Text. Chỉ những lượt này mới cần hỏi thêm.
3. **PhoBERT hoặc XLM-RoBERTa là ứng viên để hỏi thêm**, vẫn ở Shadow Mode. Ghép với luật thì đúng tăng từ 84,0% lên 90,3 và 91,0%, phải hỏi lại giảm từ 11,7% xuống khoảng 2%. Đổi lại, hiểu sai tăng từ 4,3% lên 7,7 và 7,3%, nên chưa đủ an toàn để tự trả lời.
4. **SmartBot chỉ được hỏi khi luật chưa hiểu, và nhãn phải qua kiểm tra.** Với 300 câu qua Speech to Text, máy hỏi 64 lượt và có nhãn dùng được ở 26 lượt: 11 lượt hỏi người bệnh xác nhận, 3 lượt dùng thẳng và đều đúng, còn lại theo nhánh cũ hoặc bị bỏ. SmartBot không báo khẩn nhầm thêm câu nào. Trên 192 câu mới, SmartBot cứu thêm được 3 câu khẩn mà luật bỏ sót. Mỗi lượt hỏi chờ thêm khoảng 0,2 đến 0,3 giây.

## Chạy

```sh
npm run benchmark:local      # bộ luật, PhoBERT, XLM-RoBERTa trên máy này
npm run benchmark:smartbot   # gọi SmartBot thật, gồm cả câu mới và câu đã chuẩn hóa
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
- **Bộ câu mới 16.3:** [192 câu](../datasets/fresh-192.js) ba miền, chỉ chấm bộ luật và SmartBot. SmartBot trong cuộc gọi nhận câu đã chuẩn hóa, nên câu nào bị sửa chữ được đo thêm một lần.
- **Cùng 11 nhãn.** Cách quy ý định SmartBot về nhãn được chốt trước khi đo, trong [build-dataset.js](../ml/build-dataset.js). Ví dụ `emergency` và `unresponsive` là khẩn, còn `stable` là nội dung khác vì câu mẫu trên console gồm cả “vẫn khỏe” lẫn “vẫn như trước”.
- **Không có kết quả vẫn tính là sai** trong Accuracy chung, và được đếm riêng trong báo cáo. Nhãn dịch vụ không hỗ trợ cũng tách riêng.
- Tệp kết quả chỉ có mã câu và nhãn, không có câu nói. Không xem câu sai của các bộ này để sửa luật, thêm mẫu câu hay đổi lời dẫn GenAI. Ngoại lệ là sáu câu nêu ở mục 16.3.

## Giới hạn

- Chưa có giọng người thật. Bộ câu và bộ luật do cùng một nhóm viết, câu huấn luyện và 330 câu kiểm tra cùng một nguồn, nên điểm có thể cao hơn thực tế.
- SmartBot được đo một ngày, hai câu cùng lúc. Độ trễ giờ khác có thể khác.

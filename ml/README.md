# Mô hình phân loại ý định

[← Về trang chính](../README.md)

Thử xem một mô hình học máy có hiểu lời đáp của người bệnh tốt hơn bộ luật hiện tại không. **Trợ lý vẫn trả lời bằng bộ luật.** PhoBERT và XLM-RoBERTa chỉ chạy song song để đối chiếu, khi bật [AI Service](../ai-service/README.md).

So cùng VNPT SmartBot và VNPT GenAI ở [VNPT AI Benchmark](../benchmark/README.md).

## Kết quả hiện có

Xem [results/REPORT.md](results/REPORT.md) để có Accuracy, Macro F1, Precision và Recall từng nhãn, Confusion Matrix, điểm theo miền và thời gian trên CPU.

| Mô hình                      | Trạng thái                                              |
| ---------------------------- | ------------------------------------------------------- |
| Bộ luật hiện tại             | Đã chấm                                                 |
| TF-IDF + Logistic Regression | Đã huấn luyện và chấm trên máy                          |
| PhoBERT-base                 | Đã huấn luyện trên Kaggle (GPU T4, 3 hạt giống) và chấm |
| XLM-RoBERTa-base             | Đã huấn luyện trên Kaggle (GPU T4, 3 hạt giống) và chấm |

| Chỉ số                                      |   Bộ luật |    TF-IDF |               PhoBERT |           XLM-RoBERTa |
| ------------------------------------------- | --------: | --------: | --------------------: | --------------------: |
| Bộ kiểm tra mới, Accuracy                   |     46,7% |     85,8% |             **91,5%** |                 90,6% |
| Bộ kiểm tra mới, sót câu khẩn               |      2/30 |      2/30 |                  2/30 |              **0/30** |
| Bộ thực địa qua VNPT, Accuracy              |     83,3% | **93,3%** |                 90,0% |                 91,3% |
| Bộ thực địa qua VNPT, sót câu khẩn          |      1/60 |      4/60 |                  1/60 |                  1/60 |
| Bộ thực địa qua VNPT, nhầm “có” với “không” |         1 |         1 |                     2 |                     1 |
| Tập dò, kiểu câu chưa từng học, Accuracy    |     81,2% |     77,4% |             **90,3%** |                 89,0% |
| Tập dò, sót câu khẩn                        | **0/135** |    20/135 |             **0/135** |                 6/135 |
| Tập dò, nhầm “có” với “không”               |     **0** |        34 |                    19 |                    22 |
| CPU, trung vị mỗi câu                       |    0,2 ms |   0,02 ms | 63 ms, bản int8 28 ms | 63 ms, bản int8 30 ms |

- **Cột bộ luật là số của lần so sánh mô hình** · Bộ luật đã được sửa thêm sau đó. Nay đúng 47,6% trên bộ kiểm tra mới và 84,3% trên bộ thực địa qua VNPT, không sót câu khẩn nào ở hai bộ này, theo [VNPT AI Benchmark](../benchmark/REPORT.md).
- **PhoBERT là ứng viên cân bằng nhất** · Đúng nhiều nhất trên bộ kiểm tra mới và tập dò, ba lần huấn luyện cho điểm sát nhau (Macro F1 0,887 ± 0,003, XLM-RoBERTa là 0,878 ± 0,015). Nhưng không đứng đầu ở mọi bộ: với chữ VNPT nghe sai trên bộ thực địa, TF-IDF đúng hơn.
- **Chưa mô hình nào đủ an toàn để dùng một mình** · Trên tập dò, cả ba đều nhầm “có” với “không”, còn bộ luật thì không. PhoBERT không sót câu khẩn trên tập dò nhưng vẫn sót 2/30 trên bộ kiểm tra mới.
- **Bản int8 chưa dùng được** · Nhanh hơn khoảng hai lần nhưng đổi nhãn khoảng 9 đến 16% số câu khi thử trên máy. Mọi điểm trong bảng là của bản đầy đủ.
- **Bộ luật hỏi lại nhiều hơn là hiểu sai** · Phần lớn câu còn lại trên bộ kiểm tra mới là câu bộ luật không hiểu và hỏi lại, chỉ hiểu sai 5,8%.
- **Điểm trên bộ kiểm tra mới có thể cao giả** · Câu huấn luyện và câu kiểm tra do cùng một nguồn viết. Với TF-IDF, bỏ các mẫu câu tự viết thì còn khoảng 62%. Chạy `node ml/check-leak.js` để xem lại. Chưa thử phép này với PhoBERT và XLM-RoBERTa.

Khi giữ bộ luật quyết định cảnh báo và chỉ dùng mô hình để hiểu thêm:

| Cách dùng          | Thực địa qua VNPT: đúng | Hiểu sai | Bỏ qua câu khẩn | Nhầm “có” với “không” | Bộ cũ qua VNPT: hiểu sai |
| ------------------ | ----------------------: | -------: | --------------: | --------------------: | -----------------------: |
| Chỉ bộ luật        |                   81,3% |     4,3% |               1 |                     1 |                     1,3% |
| Luật + TF-IDF      |                   86,0% |     4,7% |               0 |                     1 |                     1,3% |
| Luật + PhoBERT     |                   87,3% |     5,0% |               0 |                     2 |                     1,3% |
| Luật + XLM-RoBERTa |                   89,0% |     6,0% |               0 |                     1 |                     3,3% |

**Chưa nên để mô hình quyết định câu trả lời.** Mô hình giúp bớt phải hỏi lại và không bỏ qua câu khẩn nào ở hai bộ này, nhưng số câu hiểu sai đều tăng nhẹ trên bộ thực địa. Trên bộ kiểm tra mới, luật kết hợp PhoBERT vẫn bỏ qua 1/30 câu khẩn. Cần thêm câu của người thật và người thứ hai kiểm nhãn trước khi quyết định.

## Huấn luyện PhoBERT và XLM-RoBERTa trên Kaggle

1. Tạo một Kaggle Dataset **riêng tư** gồm `ml/train_transformer.py`, `ml/corpus/intent-train.json` và `ml/corpus/eval-sets.json`.
2. Tải [careloop-intent.ipynb](careloop-intent.ipynb) lên Kaggle, gắn Dataset, chọn GPU T4, bật Internet rồi bấm **Run All**.
3. PhoBERT cần quyền của VinAI: đăng nhập Hugging Face, đồng ý điều kiện ở trang `vinai/phobert-base`, tạo mã loại Read rồi lưu vào **Add-ons → Secrets** của notebook với tên `HF_TOKEN`.
4. Tải `phobert.json` và `xlmr.json` ở mục Output về `ml/predictions/`, thư mục `models` về `ai-service/models/`.
5. Chạy `npm run ml:compare`. Bảng so sánh tự thêm hai mô hình.

Đổi dữ liệu thì chạy `npm run ml:data` và tải lại Dataset, nếu không lệnh so sánh sẽ báo thiếu câu.

## Huấn luyện lại bằng câu bác sĩ đã xác nhận

1. Ở cổng bác sĩ, mở **So sánh mô hình AI**, chọn nhãn đúng cho các câu bị lệch rồi bấm **Xuất**.
2. Đọc lại tệp, xóa câu còn thông tin riêng, rồi lưu thành `ml/corpus/confirmed.json`. Tệp này không lên GitHub.
3. Chạy `npm run ml:data`. Câu giống bộ kiểm tra vẫn bị loại. Sau đó tải lại Dataset lên Kaggle và huấn luyện.

## Dữ liệu

| Tệp                                           | Số câu | Dùng để                                                            |
| --------------------------------------------- | -----: | ------------------------------------------------------------------ |
| [intent-train.json](corpus/intent-train.json) |  4.709 | Huấn luyện 3.974 câu, dò tham số 735 câu                           |
| [intent-test.json](corpus/intent-test.json)   |    330 | Kiểm tra độc lập: 10 câu cho mỗi nhãn của mỗi miền, có câu hỏi kèm |
| [stt-heard.json](corpus/stt-heard.json)       |    230 | Chữ VNPT nghe sai từ bộ cải thiện, giọng máy, để mô hình quen lỗi  |
| [eval-sets.json](corpus/eval-sets.json)       |  2.565 | Gom tập dò và ba bộ kiểm tra về một dạng để tải lên Kaggle         |

Mỗi mẫu có câu hỏi trước đó, lời đáp, nhãn và miền. Khoảng một phần tư số mẫu để trống câu hỏi để mô hình không đoán theo câu hỏi.

- **Nhãn** · confirm, deny, not_done, better, same, worse, urgent, repeat, pause, other và `unsure`. `unsure` là nhãn uncertain trong đề xuất, giữ tên cũ cho khớp mã nguồn.
- **Nguồn** · Bộ cải thiện, các bộ câu cũ, câu SmartBot và khoảng 2.400 câu sinh từ [mẫu câu ba miền](templates.js). Câu sinh từ mẫu kém đa dạng hơn câu người thật nói.
- **Kiểm nhãn** · Nhãn được gán khi viết câu, rồi đối chiếu với bộ luật và đọc lại những chỗ trái ngược. **Chưa có người thứ hai kiểm nhãn**, chưa có chuyên gia y tế xem các câu khẩn.
- **Không dính bộ kiểm tra** · Câu huấn luyện trùng hoặc giống câu kiểm tra từ 60% trở lên theo cụm ba chữ cái bị loại. Kiểm thử tự động giữ quy tắc này.

## Quy tắc giữ bộ kiểm tra độc lập

- Không xem câu sai của [intent-test.js](intent-test.js), bộ thực địa và bộ kiểm tra cũ để sửa luật, thêm mẫu câu hay chọn tham số.
- Câu nào đã lộ thì chuyển sang dữ liệu huấn luyện, viết câu khác thay vào và đổi mã khóa trong `tests/intent-model.test.js`.

## Bộ quyết định thử nghiệm

[decide.js](decide.js) làm theo thứ tự:

1. Bộ luật thấy dấu hiệu khẩn thì cảnh báo ngay, mô hình nói gì cũng không đổi.
2. Chỉ mô hình nghi khẩn thì hỏi xác nhận.
3. Bộ luật và mô hình trái nghĩa nhau, hoặc mô hình chưa đủ chắc, thì hỏi lại.
4. Còn lại thì trả lời bình thường.

Hai ngưỡng chỉ được chọn trên tập dò.

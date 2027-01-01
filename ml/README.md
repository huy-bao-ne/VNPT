# Mô hình phân loại ý định

Thử xem một mô hình học máy có hiểu lời đáp của người bệnh tốt hơn bộ luật hiện tại không. **Chưa nối vào cuộc gọi**: trợ lý vẫn chạy bằng bộ luật cho tới khi có đủ kết quả để quyết định.

## Kết quả hiện có

Xem [results/REPORT.md](results/REPORT.md) để có Accuracy, Macro F1, Precision và Recall từng nhãn, Confusion Matrix, điểm theo miền và thời gian trên CPU.

| Mô hình                      | Trạng thái                                  |
| ---------------------------- | ------------------------------------------- |
| Bộ luật hiện tại             | Đã chấm                                     |
| TF-IDF + Logistic Regression | Đã huấn luyện và chấm trên máy              |
| PhoBERT-base                 | Đã viết script, **chưa chạy**, chưa có điểm |
| XLM-RoBERTa-base             | Đã viết script, **chưa chạy**, chưa có điểm |

- **Mô hình hiểu cách nói mới tốt hơn bộ luật** · Bộ kiểm tra mới: TF-IDF đúng 85,8%, bộ luật đúng 46,7%. Phần lớn câu còn lại bộ luật không hiểu và hỏi lại, chỉ hiểu sai 5,8%.
- **Điểm 85,8% có thể cao giả** · Câu huấn luyện và bộ kiểm tra do cùng một nguồn viết. Bỏ các mẫu câu tự viết thì còn khoảng 62%. Chạy `node ml/check-leak.js` để xem lại.
- **Mô hình chưa đủ an toàn để dùng một mình** · Trên tập dò gồm các kiểu câu chưa từng thấy, TF-IDF sót 20/135 câu khẩn và nhầm “có” với “không” 34 lần.
- **Kết hợp hai bên** · Mô hình bổ sung cho bộ luật, không được hạ mức cảnh báo. Trên chữ VNPT nghe được của bộ thực địa, số câu đúng tăng từ 81,3% lên 86,0%, số câu khẩn bị bỏ qua giảm từ 1 xuống 0.

## Huấn luyện PhoBERT và XLM-RoBERTa trên Kaggle

1. Tạo một Kaggle Dataset **riêng tư** gồm `ml/train_transformer.py`, `ml/corpus/intent-train.json` và `ml/corpus/eval-sets.json`.
2. Tải [careloop-intent.ipynb](careloop-intent.ipynb) lên Kaggle, gắn Dataset, chọn GPU T4, bật Internet rồi bấm **Run All**.
3. Tải `phobert.json` và `xlmr.json` ở mục Output về `ml/predictions/`.
4. Chạy `npm run ml:compare`. Bảng so sánh tự thêm hai mô hình.

Đổi dữ liệu thì chạy `npm run ml:data` và tải lại Dataset, nếu không lệnh so sánh sẽ báo thiếu câu.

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

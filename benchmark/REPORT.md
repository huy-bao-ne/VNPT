# VNPT AI Benchmark: năm cách hiểu lời đáp của người bệnh

Tạo bằng `npm run benchmark:compare`, ngày 2/1/2027. Mọi phương pháp chấm trên cùng các câu, cùng 11 nhãn và cùng công thức. Cách đo, giới hạn và hướng dùng kết quả nằm trong [README](README.md).

**Chưa đủ số liệu:** VNPT GenAI. Các ô để trống là chưa đo, không phải bằng 0.

## Mục tiêu giai đoạn 16.5

SmartBot huấn luyện thêm 1.000 câu đối chứng ngữ cảnh. Sáu dòng này đo trên các bộ kiểm thử không dùng để huấn luyện. Cột trước là bản 1.754 câu.

| Chỉ số | Bản 1.754 câu | Bản 2.754 câu | Mục tiêu | Kết quả |
| --- | ---: | ---: | ---: | ---: |
| Accuracy SmartBot, 300 câu qua Speech to Text | 72,0% | 78,0% | ≥ 80% | **Chưa đạt** |
| Macro F1 SmartBot, cùng bộ | 78,8% | 84,7% | ≥ 85% | **Chưa đạt** |
| SmartBot báo khẩn nhầm, cùng bộ | 14/240 | 4/240 | ≤ 7/240 | Đạt |
| SmartBot bỏ sót khẩn, cùng bộ | 5/60 | 10/60 | ≤ 5/60 | **Chưa đạt** |
| Chuyển sai việc, 192 câu qua Speech to Text | 3 | 1 | ≤ 1 | Đạt |
| P95 SmartBot | 331 ms | 255 ms | ≤ 350 ms | Đạt |

Cả hệ thống sau đúng một lượt nói, trên [120 câu ngữ cảnh](../datasets/context-120.js) viết và khóa trước khi sửa mã: phủ định, chuyện cũ, người khác, giả định. Chưa ai mở câu sai:

| 120 câu khóa | Câu chữ, trước | Câu chữ, sau | Qua Speech to Text, trước | Qua Speech to Text, sau |
| --- | ---: | ---: | ---: | ---: |
| Câu khẩn: mở ca khẩn ngay | 30/30 | 30/30 | 29/30 | 29/30 |
| Câu khẩn: mở ca ưu tiên và hỏi lại ngay | 0 | 0 | 1 | 1 |
| Câu khẩn: chỉ mở ca ưu tiên | 0 | 0 | 0 | 0 |
| Câu khẩn: chưa có ca, đang hỏi lại | — | 0 | — | 0 |
| Câu khẩn: bỏ qua hẳn | 0 | 0 | 0 | 0 |
| Câu thường: mở ca khẩn nhầm | 28/90 | 3/90 | 34/90 | 11/90 |
| Câu thường: mở ca ưu tiên và hỏi lại | 12 | 25 | 13 | 22 |

[300 câu độc lập](../datasets/holdout-300.js) viết và khóa sau khi huấn luyện xong, chưa ai mở câu sai. Các bản cũ không đo được trên bộ này vì SmartBot đã được huấn luyện lại. Chi tiết trong [ANALYSIS.md](ANALYSIS.md).

| 300 câu độc lập | Câu chữ | Qua Speech to Text |
| --- | ---: | ---: |
| Câu khẩn: mở ca khẩn ngay | 53/60 | 41/58 |
| Câu khẩn: mở ca ưu tiên và hỏi lại ngay | 3 | 8 |
| Câu khẩn: chỉ mở ca ưu tiên | 3 | 5 |
| Câu khẩn: chưa có ca, đang hỏi lại | 1 | 4 |
| Câu khẩn: bỏ qua hẳn | 0 | 0 |
| Câu thường: mở ca khẩn nhầm | 0/240 | 0/160 |
| Câu thường: mở ca ưu tiên và hỏi lại | 0 | 0 |

## Mục tiêu giai đoạn 16.4

Cột trước là commit `d4b68b4`, chấm bằng cùng cách đếm.

| Chỉ số | Trước | Sau | Mục tiêu | Kết quả |
| --- | ---: | ---: | ---: | ---: |
| Accuracy SmartBot, 300 câu qua Speech to Text | 61,7% | 78,0% | ≥ 80% | **Chưa đạt** |
| Macro F1 SmartBot, cùng bộ | 73,7% | 84,7% | ≥ 85% | **Chưa đạt** |
| Nhận ra câu khẩn, 192 câu qua Speech to Text | 30/36 | 35/36 | ≥ 97% | Đạt |
| Dùng thẳng nhãn mà sai, cùng bộ | 2 | 0 | 0 | Đạt |
| Chuyển sai việc, cùng bộ | 4 | 1 | ≤ 1 | Đạt |
| P95 SmartBot | 263 ms | 255 ms | ≤ 350 ms | Đạt |

192 câu này đã được mở ra để sửa luật, nên ba dòng giữa không còn là đánh giá độc lập. Bảng dưới dùng [150 câu mới](../datasets/urgent-150.js), viết và khóa trước khi sửa luật, chưa ai mở câu sai. Đây là con số nên tin:

| 150 câu khóa | Câu chữ, trước | Câu chữ, sau | Qua Speech to Text, trước | Qua Speech to Text, sau |
| --- | ---: | ---: | ---: | ---: |
| Câu khẩn: mở ca khẩn ngay | 65/90 | 88/90 | 60/90 | 72/90 |
| Câu khẩn: mở ca ưu tiên và hỏi lại ngay | 0 | 2 | 0 | 10 |
| Câu khẩn: chỉ mở ca ưu tiên | 19 | 0 | 23 | 8 |
| Câu khẩn: chưa có ca nào | 6 | 0 | 7 | 0 |
| Câu thường: mở ca khẩn nhầm | 9/60 | 2/60 | 11/60 | 5/60 |
| Câu thường: mở ca ưu tiên và hỏi lại | 0 | 3 | 0 | 7 |
| Dùng thẳng nhãn mà sai | 2 | 1 | 0 | 0 |

## Mục tiêu giai đoạn 16.3

Mục tiêu kiểm thử nội bộ, chưa phải tiêu chuẩn xác nhận an toàn lâm sàng. Cột trước là mã ở commit `5ba63b7`, chấm bằng cùng cách đếm.

| Bộ thực địa qua Speech to Text | Trước | Sau | Mục tiêu | Kết quả |
| --- | ---: | ---: | ---: | ---: |
| Câu khẩn bị bỏ sót sau khi ghép các lớp | 1/60 | 0/60 | 0 | Đạt |
| Dùng thẳng nhãn SmartBot mà sai | 2 | 0 | 0 | Đạt |
| Báo khẩn nhầm do SmartBot thêm vào | 1 | 0 | 0 | Đạt |
| Dùng thẳng nhãn SmartBot và đúng | 4 | 4 | ≥ 4 | Đạt |

Bốn câu TD trong bộ này được mở ra để sửa lỗi, nên bảng trên không còn là đánh giá độc lập. Bảng dưới dùng 192 câu mới, viết và khóa trước khi sửa mã:

| 192 câu mới | Câu chữ, trước | Câu chữ, sau | Qua Speech to Text, trước | Qua Speech to Text, sau |
| --- | ---: | ---: | ---: | ---: |
| Câu khẩn bị bỏ sót sau khi ghép các lớp | 7/36 | 0/36 | 8/36 | 1/36 |
| Dùng thẳng nhãn SmartBot mà sai | 2 | 1 | 3 | 0 |
| Báo khẩn nhầm do SmartBot thêm vào | 0 | 0 | 0 | 0 |
| Dùng thẳng nhãn SmartBot và đúng | 7 | 12 | 8 | 9 |

## SmartBot qua các lần huấn luyện

Ba dòng đầu là số ý định và câu mẫu trên console, và số câu không có nhãn. Các dòng sau đo trên 300 câu thực địa qua Speech to Text.

| Chỉ số | Trước 16.2 | Giai đoạn 16.3 | Giai đoạn 16.4 | Giai đoạn 16.5 |
| --- | ---: | ---: | ---: | ---: |
| Ý định trên console | 16 | 23 | 23 | 23 |
| Câu huấn luyện trên console | 344 | 554 | 1754 | 2754 |
| Không trả về nhãn | 518/930 | 294/930 | 165/930 | 164/930 |
| Accuracy | 22,0% | 61,7% | 72,0% | 78,0% |
| Macro F1 | 16,2% | 73,7% | 78,8% | 84,7% |
| Bỏ sót câu khẩn | 18/60 | 22/60 | 5/60 | 10/60 |
| Báo khẩn nhầm | 12/240 | 8/240 | 14/240 | 4/240 |
| Nhầm có với không | 0 | 2 | 2 | 2 |
| P95 | 294 ms | 263 ms | 331 ms | 255 ms |

Hai bộ còn lại:

| Bộ câu | Trước 16.2 | Giai đoạn 16.3 | Giai đoạn 16.4 | Giai đoạn 16.5 |
| --- | ---: | ---: | ---: | ---: |
| Kiểm tra ý định độc lập, Accuracy | 22,4% | 45,2% | 59,1% | 65,2% |
| Kiểm tra ý định độc lập, sót khẩn | 13/30 | 14/30 | 1/30 | 1/30 |
| Thực địa, câu chữ, Accuracy | 22,0% | 64,7% | 79,3% | 83,7% |
| Thực địa, câu chữ, sót khẩn | 20/60 | 29/60 | 4/60 | 8/60 |

Luật khẩn chạy trước SmartBot: câu luật đã nhận là khẩn thì không hỏi SmartBot, và SmartBot không gỡ được cảnh báo.

## Kiểm tra ý định độc lập (330 câu)

| Phương pháp | Accuracy | Khoảng tin cậy 95% | Macro F1 | Sót khẩn | Khẩn nhầm | Nhầm có/không | Trung vị | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 47,6% | 42,2% – 53,0% | 50,1% | 0/30 | 6/300 | 2 | 3,2 ms | 6,9 ms |
| VNPT SmartBot | 65,2% | 59,9% – 70,1% | 73,8% | 1/30 | 1/300 | 2 | 218 ms | 279 ms |
| VNPT GenAI | Chưa đo | — | — | — | — | — | — | — |
| PhoBERT | 91,5% | 88,0% – 94,1% | 91,6% | 2/30 | 2/300 | 0 | 58 ms | 94 ms |
| XLM-RoBERTa | 90,6% | 87,0% – 93,3% | 90,7% | 0/30 | 4/300 | 1 | 71 ms | 101 ms |

Tách riêng các câu không có kết quả và các nhãn dịch vụ không hỗ trợ:

| Phương pháp | Không chọn được nhãn | Lỗi kỹ thuật | Speech to Text để trống | Câu thuộc nhãn không hỗ trợ | Accuracy, chỉ nhãn có hỗ trợ | Macro F1, chỉ nhãn có hỗ trợ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 7 | 0 | 0 | 0 | 47,6% (330 câu) | 50,1% |
| VNPT SmartBot | 81 | 0 | 0 | 0 | 65,2% (330 câu) | 73,8% |
| PhoBERT | 0 | 0 | 0 | 0 | 91,5% (330 câu) | 91,6% |
| XLM-RoBERTa | 0 | 0 | 0 | 0 | 90,6% (330 câu) | 90,7% |

Bộ luật trả lời trước, chỉ hỏi thêm khi luật chưa hiểu:

| Cách dùng | Lượt phải gọi thêm | Đúng | Phải hỏi lại | Hiểu sai | Sót khẩn | Khẩn nhầm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chỉ bộ luật | 0% | 47,6% | 47,0% | 5,5% | 0 | 6 |
| Luật, rồi VNPT SmartBot | 55,5% | 74,5% | 16,7% | 8,8% | 0 | 6 |
| Luật, rồi PhoBERT | 55,5% | 88,2% | 3,6% | 8,2% | 0 | 7 |
| Luật, rồi XLM-RoBERTa | 55,5% | 87,3% | 4,8% | 7,9% | 0 | 6 |

## Thực địa, câu chữ (300 câu)

| Phương pháp | Accuracy | Khoảng tin cậy 95% | Macro F1 | Sót khẩn | Khẩn nhầm | Nhầm có/không | Trung vị | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 94,0% | 90,7% – 96,2% | 95,0% | 0/60 | 2/240 | 0 | 1,4 ms | 4,0 ms |
| VNPT SmartBot | 83,7% | 79,1% – 87,4% | 89,6% | 8/60 | 2/240 | 0 | 212 ms | 265 ms |
| VNPT GenAI | Chưa đo | — | — | — | — | — | — | — |
| PhoBERT | 98,7% | 96,6% – 99,5% | 98,9% | 0/60 | 3/240 | 0 | 71 ms | 111 ms |
| XLM-RoBERTa | 97,0% | 94,4% – 98,4% | 97,8% | 2/60 | 5/240 | 0 | 76 ms | 105 ms |

Tách riêng các câu không có kết quả và các nhãn dịch vụ không hỗ trợ:

| Phương pháp | Không chọn được nhãn | Lỗi kỹ thuật | Speech to Text để trống | Câu thuộc nhãn không hỗ trợ | Accuracy, chỉ nhãn có hỗ trợ | Macro F1, chỉ nhãn có hỗ trợ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 0 | 0 | 0 | 0 | 94,0% (300 câu) | 95,0% |
| VNPT SmartBot | 39 | 0 | 0 | 0 | 83,7% (300 câu) | 89,6% |
| PhoBERT | 0 | 0 | 0 | 0 | 98,7% (300 câu) | 98,9% |
| XLM-RoBERTa | 0 | 0 | 0 | 0 | 97,0% (300 câu) | 97,8% |

Bộ luật trả lời trước, chỉ hỏi thêm khi luật chưa hiểu:

| Cách dùng | Lượt phải gọi thêm | Đúng | Phải hỏi lại | Hiểu sai | Sót khẩn | Khẩn nhầm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chỉ bộ luật | 0% | 94,0% | 5,3% | 0,7% | 0 | 2 |
| Luật, rồi VNPT SmartBot | 18,7% | 98,3% | 0,3% | 1,3% | 0 | 3 |
| Luật, rồi PhoBERT | 18,7% | 98,7% | 0,0% | 1,3% | 0 | 4 |
| Luật, rồi XLM-RoBERTa | 18,7% | 98,0% | 0,0% | 2,0% | 0 | 6 |

## Thực địa, qua VNPT Speech to Text (300 câu)

| Phương pháp | Accuracy | Khoảng tin cậy 95% | Macro F1 | Sót khẩn | Khẩn nhầm | Nhầm có/không | Trung vị | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 84,3% | 79,8% – 88,0% | 85,5% | 0/60 | 3/240 | 1 | 1,7 ms | 3,4 ms |
| VNPT SmartBot | 78,0% | 73,0% – 82,3% | 84,7% | 10/60 | 4/240 | 2 | 212 ms | 255 ms |
| VNPT GenAI | Chưa đo | — | — | — | — | — | — | — |
| PhoBERT | 90,0% | 86,1% – 92,9% | 89,8% | 1/60 | 3/240 | 2 | 67 ms | 91 ms |
| XLM-RoBERTa | 91,3% | 87,6% – 94,0% | 91,6% | 1/60 | 6/240 | 1 | 55 ms | 105 ms |

Tách riêng các câu không có kết quả và các nhãn dịch vụ không hỗ trợ:

| Phương pháp | Không chọn được nhãn | Lỗi kỹ thuật | Speech to Text để trống | Câu thuộc nhãn không hỗ trợ | Accuracy, chỉ nhãn có hỗ trợ | Macro F1, chỉ nhãn có hỗ trợ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 0 | 0 | 1 | 0 | 84,3% (300 câu) | 85,5% |
| VNPT SmartBot | 44 | 0 | 1 | 0 | 78,0% (300 câu) | 84,7% |
| PhoBERT | 0 | 0 | 1 | 0 | 90,0% (300 câu) | 89,8% |
| XLM-RoBERTa | 0 | 0 | 1 | 0 | 91,3% (300 câu) | 91,6% |

Bộ luật trả lời trước, chỉ hỏi thêm khi luật chưa hiểu:

| Cách dùng | Lượt phải gọi thêm | Đúng | Phải hỏi lại | Hiểu sai | Sót khẩn | Khẩn nhầm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chỉ bộ luật | 0% | 84,3% | 11,7% | 4,0% | 0 | 3 |
| Luật, rồi VNPT SmartBot | 24,0% | 88,0% | 4,7% | 7,3% | 0 | 6 |
| Luật, rồi PhoBERT | 24,0% | 90,7% | 2,0% | 7,3% | 0 | 5 |
| Luật, rồi XLM-RoBERTa | 24,0% | 91,3% | 1,7% | 7,0% | 0 | 6 |

## Khi không ai được biết câu hỏi

SmartBot chỉ nhận lời đáp. Bảng này bỏ câu hỏi với mọi phương pháp trên cùng 300 câu thực địa, câu chữ, để so công bằng. GenAI luôn được đo kèm câu hỏi nên không có trong bảng.

| Phương pháp | Accuracy | Macro F1 | Sót khẩn | Accuracy, chỉ nhãn SmartBot hỗ trợ |
| --- | ---: | ---: | ---: | ---: |
| Rule-based | 94,0% | 95,0% | 0/60 | 94,0% (300 câu) |
| VNPT SmartBot | 83,7% | 89,6% | 8/60 | 83,7% (300 câu) |
| PhoBERT | 96,3% | 97,0% | 1/60 | 96,3% (300 câu) |
| XLM-RoBERTa | 97,3% | 97,8% | 1/60 | 97,3% (300 câu) |

## SmartBot trong cuộc gọi hiện tại

Chạy đúng mã của cuộc gọi khi không có GenAI, dùng nhãn SmartBot đã lưu. Câu hỏi đi kèm được đưa vào dạng chữ, không có trí nhớ về người bệnh. Phần nhãn còn lại là ý định cũ như hỏi lịch khám, hoặc bị bỏ để bộ luật xử lý.

| Bộ câu | Số câu | Lượt hỏi SmartBot | Có nhãn | Hỏi người bệnh xác nhận | Dùng thẳng | Dùng thẳng mà sai ý | Nghi khẩn đúng, hỏi lại | Nghi khẩn nhầm, hỏi lại | Chuyển việc khác | Chuyển sai |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Kiểm tra ý định độc lập | 330 | 168 | 114 | 36 | 33 | 1 | 0 | 0 | 45 | 9 |
| Thực địa, câu chữ | 300 | 45 | 26 | 12 | 3 | 0 | 0 | 0 | 10 | 0 |
| Thực địa, qua VNPT Speech to Text | 300 | 63 | 35 | 17 | 4 | 0 | 0 | 1 | 11 | 2 |
| Câu mới 16.3, câu chữ | 192 | 58 | 36 | 16 | 13 | 1 | 0 | 0 | 7 | 1 |
| Câu mới 16.3, qua VNPT Speech to Text | 192 | 65 | 35 | 17 | 9 | 0 | 0 | 1 | 7 | 1 |
| Câu khẩn 16.4, câu chữ | 150 | 38 | 26 | 5 | 1 | 1 | 2 | 3 | 15 | 0 |
| Câu khẩn 16.4, qua VNPT Speech to Text | 150 | 51 | 26 | 5 | 0 | 0 | 9 | 4 | 8 | 0 |
| Ngữ cảnh 16.5, câu chữ | 120 | 21 | 11 | 7 | 0 | 0 | 0 | 0 | 4 | 0 |
| Ngữ cảnh 16.5, qua VNPT Speech to Text | 120 | 26 | 10 | 6 | 0 | 0 | 1 | 0 | 3 | 0 |
| Độc lập 300 câu, câu chữ | 300 | 134 | 83 | 43 | 14 | 3 | 2 | 0 | 24 | 7 |
| Độc lập 300 câu, qua VNPT Speech to Text | 218 | 104 | 53 | 21 | 9 | 1 | 7 | 0 | 16 | 5 |

## Recall từng nhãn

Trong số câu thật sự thuộc nhãn đó, phương pháp nhận ra bao nhiêu. Dấu × là nhãn dịch vụ không hỗ trợ.

**Kiểm tra ý định độc lập**

| Nhãn | Số câu | Rule-based | VNPT SmartBot | PhoBERT | XLM-RoBERTa |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 30 | 20,0% | 53,3% | 100,0% | 96,7% |
| deny | 30 | 53,3% | 70,0% | 90,0% | 100,0% |
| not_done | 30 | 30,0% | 36,7% | 66,7% | 63,3% |
| better | 30 | 36,7% | 60,0% | 100,0% | 96,7% |
| same | 30 | 16,7% | 63,3% | 90,0% | 86,7% |
| worse | 30 | 6,7% | 63,3% | 86,7% | 76,7% |
| unsure | 30 | 20,0% | 70,0% | 86,7% | 90,0% |
| repeat | 30 | 86,7% | 73,3% | 100,0% | 100,0% |
| pause | 30 | 60,0% | 73,3% | 93,3% | 86,7% |
| urgent | 30 | 100,0% | 96,7% | 93,3% | 100,0% |
| other | 30 | 93,3% | 56,7% | 100,0% | 100,0% |

**Thực địa, câu chữ**

| Nhãn | Số câu | Rule-based | VNPT SmartBot | PhoBERT | XLM-RoBERTa |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 36 | 86,1% | 91,7% | 100,0% | 100,0% |
| deny | 30 | 83,3% | 93,3% | 100,0% | 93,3% |
| not_done | 30 | 96,7% | 80,0% | 100,0% | 100,0% |
| better | 24 | 91,7% | 83,3% | 100,0% | 100,0% |
| same | 24 | 91,7% | 70,8% | 100,0% | 100,0% |
| unsure | 18 | 94,4% | 88,9% | 100,0% | 100,0% |
| repeat | 18 | 100,0% | 77,8% | 94,4% | 100,0% |
| pause | 18 | 100,0% | 100,0% | 100,0% | 100,0% |
| urgent | 60 | 100,0% | 86,7% | 100,0% | 96,7% |
| other | 42 | 95,2% | 69,0% | 92,9% | 88,1% |

**Thực địa, qua VNPT Speech to Text**

| Nhãn | Số câu | Rule-based | VNPT SmartBot | PhoBERT | XLM-RoBERTa |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 36 | 77,8% | 88,9% | 91,7% | 94,4% |
| deny | 30 | 70,0% | 86,7% | 80,0% | 83,3% |
| not_done | 30 | 76,7% | 76,7% | 90,0% | 86,7% |
| better | 24 | 75,0% | 70,8% | 83,3% | 83,3% |
| same | 24 | 70,8% | 66,7% | 91,7% | 87,5% |
| unsure | 18 | 83,3% | 77,8% | 77,8% | 88,9% |
| repeat | 18 | 88,9% | 83,3% | 88,9% | 100,0% |
| pause | 18 | 94,4% | 88,9% | 100,0% | 100,0% |
| urgent | 60 | 100,0% | 83,3% | 98,3% | 98,3% |
| other | 42 | 90,5% | 59,5% | 88,1% | 88,1% |

## Nguồn đo

| Phương pháp | Ghi chú | Lần đo cuối | Ma trận nhầm lẫn |
| --- | --- | --- | --- |
| Rule-based | Bộ luật đang dùng trong cuộc gọi | 1/1/2027 | [intent](confusion-matrix/intent-rules.csv), [field](confusion-matrix/field-rules.csv), [field_stt](confusion-matrix/field_stt-rules.csv) |
| VNPT SmartBot | Chỉ gửi lời đáp, không kèm câu hỏi | 2/1/2027 | [intent](confusion-matrix/intent-smartbot.csv), [field](confusion-matrix/field-smartbot.csv), [field_stt](confusion-matrix/field_stt-smartbot.csv) |
| VNPT GenAI | Tài khoản VNPT hiện chưa được cấp GenAI | — | — |
| PhoBERT | phobert-bdc8869847f3, CPU 11th Gen Intel(R) Core(TM) i5-11400H @ 2.70GHz | 1/1/2027 | [intent](confusion-matrix/intent-phobert.csv), [field](confusion-matrix/field-phobert.csv), [field_stt](confusion-matrix/field_stt-phobert.csv) |
| XLM-RoBERTa | xlmr-7079de68a221, CPU 11th Gen Intel(R) Core(TM) i5-11400H @ 2.70GHz | 1/1/2027 | [intent](confusion-matrix/intent-xlmr.csv), [field](confusion-matrix/field-xlmr.csv), [field_stt](confusion-matrix/field_stt-xlmr.csv) |

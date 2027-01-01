# VNPT AI Benchmark: năm cách hiểu lời đáp của người bệnh

Tạo bằng `npm run benchmark:compare`, ngày 1/1/2027. Mọi phương pháp chấm trên cùng các câu, cùng 11 nhãn và cùng công thức. Cách đo, giới hạn và hướng dùng kết quả nằm trong [README](README.md).

**Chưa đủ số liệu:** VNPT GenAI. Các ô để trống là chưa đo, không phải bằng 0.

## Mục tiêu giai đoạn 16.3

Mục tiêu kiểm thử nội bộ, chưa phải tiêu chuẩn xác nhận an toàn lâm sàng. Cột trước là mã ở commit `5ba63b7`, chấm bằng cùng cách đếm.

| Bộ thực địa qua Speech to Text | Trước | Sau | Mục tiêu | Kết quả |
| --- | ---: | ---: | ---: | ---: |
| Câu khẩn bị bỏ sót sau khi ghép các lớp | 1/60 | 0/60 | 0 | Đạt |
| Dùng thẳng nhãn SmartBot mà sai | 2 | 0 | 0 | Đạt |
| Báo khẩn nhầm do SmartBot thêm vào | 1 | 0 | 0 | Đạt |
| Dùng thẳng nhãn SmartBot và đúng | 4 | 3 | ≥ 4 | **Chưa đạt** |

Bốn câu TD trong bộ này được mở ra để sửa lỗi, nên bảng trên không còn là đánh giá độc lập. Bảng dưới dùng 192 câu mới, viết và khóa trước khi sửa mã:

| 192 câu mới | Câu chữ, trước | Câu chữ, sau | Qua Speech to Text, trước | Qua Speech to Text, sau |
| --- | ---: | ---: | ---: | ---: |
| Câu khẩn bị bỏ sót sau khi ghép các lớp | 7/36 | 3/36 | 8/36 | 6/36 |
| Dùng thẳng nhãn SmartBot mà sai | 2 | 0 | 3 | 2 |
| Báo khẩn nhầm do SmartBot thêm vào | 0 | 0 | 0 | 0 |
| Dùng thẳng nhãn SmartBot và đúng | 7 | 8 | 8 | 8 |

## SmartBot trước và sau khi thêm 7 ý định

Ba dòng đầu là số trên console do nhóm cung cấp và số câu không có nhãn trên cả 930 câu. Các dòng sau đo trên 300 câu thực địa qua Speech to Text.

| Chỉ số | Trước | Sau |
| --- | ---: | ---: |
| Ý định trên console | 16 | 23 |
| Câu huấn luyện trên console | 344 | 554 |
| Không trả về nhãn | 518/930 | 294/930 |
| Accuracy | 22,0% | 61,7% |
| Macro F1 | 16,2% | 73,7% |
| Bỏ sót câu khẩn | 18/60 | 22/60 |
| Báo khẩn nhầm | 12/240 | 8/240 |
| Nhầm có với không | 0 | 2 |
| P95 | 294 ms | 263 ms |

Hai bộ còn lại:

| Bộ câu | Accuracy trước | Accuracy sau | Sót khẩn trước | Sót khẩn sau |
| --- | ---: | ---: | ---: | ---: |
| Kiểm tra ý định độc lập | 22,4% | 45,2% | 13/30 | 14/30 |
| Thực địa, câu chữ | 22,0% | 64,7% | 20/60 | 29/60 |

**SmartBot nhận ra ít câu khẩn hơn trước.** Cuộc gọi không mất cảnh báo vì luật khẩn chạy trước: câu luật đã nhận là khẩn thì không hỏi SmartBot, và SmartBot không gỡ được cảnh báo.

## Kiểm tra ý định độc lập (330 câu)

| Phương pháp | Accuracy | Khoảng tin cậy 95% | Macro F1 | Sót khẩn | Khẩn nhầm | Nhầm có/không | Trung vị | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 47,3% | 41,9% – 52,7% | 49,9% | 0/30 | 7/300 | 2 | 0,7 ms | 1,7 ms |
| VNPT SmartBot | 45,2% | 39,9% – 50,5% | 54,5% | 14/30 | 2/300 | 4 | 219 ms | 275 ms |
| VNPT GenAI | Chưa đo | — | — | — | — | — | — | — |
| PhoBERT | 91,5% | 88,0% – 94,1% | 91,6% | 2/30 | 2/300 | 0 | 58 ms | 94 ms |
| XLM-RoBERTa | 90,6% | 87,0% – 93,3% | 90,7% | 0/30 | 4/300 | 1 | 71 ms | 101 ms |

Tách riêng các câu không có kết quả và các nhãn dịch vụ không hỗ trợ:

| Phương pháp | Không chọn được nhãn | Lỗi kỹ thuật | Speech to Text để trống | Câu thuộc nhãn không hỗ trợ | Accuracy, chỉ nhãn có hỗ trợ | Macro F1, chỉ nhãn có hỗ trợ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 7 | 0 | 0 | 0 | 47,3% (330 câu) | 49,9% |
| VNPT SmartBot | 122 | 0 | 0 | 0 | 45,2% (330 câu) | 54,5% |
| PhoBERT | 0 | 0 | 0 | 0 | 91,5% (330 câu) | 91,6% |
| XLM-RoBERTa | 0 | 0 | 0 | 0 | 90,6% (330 câu) | 90,7% |

Bộ luật trả lời trước, chỉ hỏi thêm khi luật chưa hiểu:

| Cách dùng | Lượt phải gọi thêm | Đúng | Phải hỏi lại | Hiểu sai | Sót khẩn | Khẩn nhầm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chỉ bộ luật | 0% | 47,3% | 47,0% | 5,8% | 0 | 7 |
| Luật, rồi VNPT SmartBot | 55,2% | 64,5% | 22,1% | 13,3% | 0 | 7 |
| Luật, rồi PhoBERT | 55,2% | 87,9% | 3,6% | 8,5% | 0 | 8 |
| Luật, rồi XLM-RoBERTa | 55,2% | 87,0% | 4,8% | 8,2% | 0 | 7 |

## Thực địa, câu chữ (300 câu)

| Phương pháp | Accuracy | Khoảng tin cậy 95% | Macro F1 | Sót khẩn | Khẩn nhầm | Nhầm có/không | Trung vị | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 94,0% | 90,7% – 96,2% | 95,0% | 0/60 | 2/240 | 0 | 0,4 ms | 0,9 ms |
| VNPT SmartBot | 64,7% | 59,1% – 69,9% | 77,1% | 29/60 | 8/240 | 0 | 216 ms | 298 ms |
| VNPT GenAI | Chưa đo | — | — | — | — | — | — | — |
| PhoBERT | 98,7% | 96,6% – 99,5% | 98,9% | 0/60 | 3/240 | 0 | 71 ms | 111 ms |
| XLM-RoBERTa | 97,0% | 94,4% – 98,4% | 97,8% | 2/60 | 5/240 | 0 | 76 ms | 105 ms |

Tách riêng các câu không có kết quả và các nhãn dịch vụ không hỗ trợ:

| Phương pháp | Không chọn được nhãn | Lỗi kỹ thuật | Speech to Text để trống | Câu thuộc nhãn không hỗ trợ | Accuracy, chỉ nhãn có hỗ trợ | Macro F1, chỉ nhãn có hỗ trợ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 0 | 0 | 0 | 0 | 94,0% (300 câu) | 95,0% |
| VNPT SmartBot | 82 | 0 | 0 | 0 | 64,7% (300 câu) | 77,1% |
| PhoBERT | 0 | 0 | 0 | 0 | 98,7% (300 câu) | 98,9% |
| XLM-RoBERTa | 0 | 0 | 0 | 0 | 97,0% (300 câu) | 97,8% |

Bộ luật trả lời trước, chỉ hỏi thêm khi luật chưa hiểu:

| Cách dùng | Lượt phải gọi thêm | Đúng | Phải hỏi lại | Hiểu sai | Sót khẩn | Khẩn nhầm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chỉ bộ luật | 0% | 94,0% | 5,3% | 0,7% | 0 | 2 |
| Luật, rồi VNPT SmartBot | 18,7% | 95,0% | 2,3% | 2,7% | 0 | 8 |
| Luật, rồi PhoBERT | 18,7% | 98,7% | 0,0% | 1,3% | 0 | 4 |
| Luật, rồi XLM-RoBERTa | 18,7% | 98,0% | 0,0% | 2,0% | 0 | 6 |

## Thực địa, qua VNPT Speech to Text (300 câu)

| Phương pháp | Accuracy | Khoảng tin cậy 95% | Macro F1 | Sót khẩn | Khẩn nhầm | Nhầm có/không | Trung vị | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 84,0% | 79,4% – 87,7% | 85,3% | 0/60 | 4/240 | 1 | 0,5 ms | 0,9 ms |
| VNPT SmartBot | 61,7% | 56,1% – 67,0% | 73,7% | 22/60 | 8/240 | 2 | 213 ms | 263 ms |
| VNPT GenAI | Chưa đo | — | — | — | — | — | — | — |
| PhoBERT | 90,0% | 86,1% – 92,9% | 89,8% | 1/60 | 3/240 | 2 | 67 ms | 91 ms |
| XLM-RoBERTa | 91,3% | 87,6% – 94,0% | 91,6% | 1/60 | 6/240 | 1 | 55 ms | 105 ms |

Tách riêng các câu không có kết quả và các nhãn dịch vụ không hỗ trợ:

| Phương pháp | Không chọn được nhãn | Lỗi kỹ thuật | Speech to Text để trống | Câu thuộc nhãn không hỗ trợ | Accuracy, chỉ nhãn có hỗ trợ | Macro F1, chỉ nhãn có hỗ trợ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 0 | 0 | 1 | 0 | 84,0% (300 câu) | 85,3% |
| VNPT SmartBot | 90 | 0 | 1 | 0 | 61,7% (300 câu) | 73,7% |
| PhoBERT | 0 | 0 | 1 | 0 | 90,0% (300 câu) | 89,8% |
| XLM-RoBERTa | 0 | 0 | 1 | 0 | 91,3% (300 câu) | 91,6% |

Bộ luật trả lời trước, chỉ hỏi thêm khi luật chưa hiểu:

| Cách dùng | Lượt phải gọi thêm | Đúng | Phải hỏi lại | Hiểu sai | Sót khẩn | Khẩn nhầm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chỉ bộ luật | 0% | 84,0% | 11,7% | 4,3% | 0 | 4 |
| Luật, rồi VNPT SmartBot | 23,7% | 86,3% | 6,3% | 7,3% | 0 | 9 |
| Luật, rồi PhoBERT | 23,7% | 90,3% | 2,0% | 7,7% | 0 | 6 |
| Luật, rồi XLM-RoBERTa | 23,7% | 91,0% | 1,7% | 7,3% | 0 | 7 |

## Khi không ai được biết câu hỏi

SmartBot chỉ nhận lời đáp. Bảng này bỏ câu hỏi với mọi phương pháp trên cùng 300 câu thực địa, câu chữ, để so công bằng. GenAI luôn được đo kèm câu hỏi nên không có trong bảng.

| Phương pháp | Accuracy | Macro F1 | Sót khẩn | Accuracy, chỉ nhãn SmartBot hỗ trợ |
| --- | ---: | ---: | ---: | ---: |
| Rule-based | 94,0% | 95,0% | 0/60 | 94,0% (300 câu) |
| VNPT SmartBot | 64,7% | 77,1% | 29/60 | 64,7% (300 câu) |
| PhoBERT | 96,3% | 97,0% | 1/60 | 96,3% (300 câu) |
| XLM-RoBERTa | 97,3% | 97,8% | 1/60 | 97,3% (300 câu) |

## SmartBot trong cuộc gọi hiện tại

Chạy đúng mã của cuộc gọi khi không có GenAI, dùng nhãn SmartBot đã lưu. Câu hỏi đi kèm được đưa vào dạng chữ, không có trí nhớ về người bệnh. Phần nhãn còn lại là ý định cũ như hỏi lịch khám, hoặc bị bỏ để bộ luật xử lý.

| Bộ câu | Số câu | Lượt hỏi SmartBot | Có nhãn | Hỏi người bệnh xác nhận | Dùng thẳng | Dùng thẳng mà sai ý | Câu khẩn cứu thêm | Khẩn nhầm thêm | Chuyển việc khác | Chuyển sai |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Kiểm tra ý định độc lập | 330 | 173 | 104 | 28 | 30 | 1 | 0 | 0 | 44 | 18 |
| Thực địa, câu chữ | 300 | 46 | 18 | 6 | 1 | 0 | 0 | 1 | 9 | 0 |
| Thực địa, qua VNPT Speech to Text | 300 | 64 | 26 | 11 | 3 | 0 | 0 | 0 | 11 | 0 |
| Câu mới 16.3, câu chữ | 192 | 65 | 39 | 19 | 8 | 0 | 1 | 0 | 11 | 3 |
| Câu mới 16.3, qua VNPT Speech to Text | 192 | 76 | 39 | 15 | 10 | 2 | 3 | 0 | 10 | 4 |

## Recall từng nhãn

Trong số câu thật sự thuộc nhãn đó, phương pháp nhận ra bao nhiêu. Dấu × là nhãn dịch vụ không hỗ trợ.

**Kiểm tra ý định độc lập**

| Nhãn | Số câu | Rule-based | VNPT SmartBot | PhoBERT | XLM-RoBERTa |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 30 | 20,0% | 23,3% | 100,0% | 96,7% |
| deny | 30 | 53,3% | 46,7% | 90,0% | 100,0% |
| not_done | 30 | 30,0% | 30,0% | 66,7% | 63,3% |
| better | 30 | 36,7% | 50,0% | 100,0% | 96,7% |
| same | 30 | 16,7% | 50,0% | 90,0% | 86,7% |
| worse | 30 | 6,7% | 16,7% | 86,7% | 76,7% |
| unsure | 30 | 20,0% | 46,7% | 86,7% | 90,0% |
| repeat | 30 | 86,7% | 70,0% | 100,0% | 100,0% |
| pause | 30 | 60,0% | 60,0% | 93,3% | 86,7% |
| urgent | 30 | 100,0% | 53,3% | 93,3% | 100,0% |
| other | 30 | 90,0% | 50,0% | 100,0% | 100,0% |

**Thực địa, câu chữ**

| Nhãn | Số câu | Rule-based | VNPT SmartBot | PhoBERT | XLM-RoBERTa |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 36 | 86,1% | 80,6% | 100,0% | 100,0% |
| deny | 30 | 83,3% | 63,3% | 100,0% | 93,3% |
| not_done | 30 | 96,7% | 76,7% | 100,0% | 100,0% |
| better | 24 | 91,7% | 83,3% | 100,0% | 100,0% |
| same | 24 | 91,7% | 70,8% | 100,0% | 100,0% |
| unsure | 18 | 94,4% | 77,8% | 100,0% | 100,0% |
| repeat | 18 | 100,0% | 61,1% | 94,4% | 100,0% |
| pause | 18 | 100,0% | 100,0% | 100,0% | 100,0% |
| urgent | 60 | 100,0% | 51,7% | 100,0% | 96,7% |
| other | 42 | 95,2% | 28,6% | 92,9% | 88,1% |

**Thực địa, qua VNPT Speech to Text**

| Nhãn | Số câu | Rule-based | VNPT SmartBot | PhoBERT | XLM-RoBERTa |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 36 | 77,8% | 72,2% | 91,7% | 94,4% |
| deny | 30 | 70,0% | 53,3% | 80,0% | 83,3% |
| not_done | 30 | 76,7% | 73,3% | 90,0% | 86,7% |
| better | 24 | 75,0% | 66,7% | 83,3% | 83,3% |
| same | 24 | 70,8% | 62,5% | 91,7% | 87,5% |
| unsure | 18 | 83,3% | 61,1% | 77,8% | 88,9% |
| repeat | 18 | 88,9% | 61,1% | 88,9% | 100,0% |
| pause | 18 | 94,4% | 94,4% | 100,0% | 100,0% |
| urgent | 60 | 100,0% | 63,3% | 98,3% | 98,3% |
| other | 42 | 88,1% | 31,0% | 88,1% | 88,1% |

## Nguồn đo

| Phương pháp | Ghi chú | Lần đo cuối | Ma trận nhầm lẫn |
| --- | --- | --- | --- |
| Rule-based | Bộ luật đang dùng trong cuộc gọi | 1/1/2027 | [intent](confusion-matrix/intent-rules.csv), [field](confusion-matrix/field-rules.csv), [field_stt](confusion-matrix/field_stt-rules.csv) |
| VNPT SmartBot | Chỉ gửi lời đáp, không kèm câu hỏi | 1/1/2027 | [intent](confusion-matrix/intent-smartbot.csv), [field](confusion-matrix/field-smartbot.csv), [field_stt](confusion-matrix/field_stt-smartbot.csv) |
| VNPT GenAI | Tài khoản VNPT hiện chưa được cấp GenAI | — | — |
| PhoBERT | phobert-bdc8869847f3, CPU 11th Gen Intel(R) Core(TM) i5-11400H @ 2.70GHz | 1/1/2027 | [intent](confusion-matrix/intent-phobert.csv), [field](confusion-matrix/field-phobert.csv), [field_stt](confusion-matrix/field_stt-phobert.csv) |
| XLM-RoBERTa | xlmr-7079de68a221, CPU 11th Gen Intel(R) Core(TM) i5-11400H @ 2.70GHz | 1/1/2027 | [intent](confusion-matrix/intent-xlmr.csv), [field](confusion-matrix/field-xlmr.csv), [field_stt](confusion-matrix/field_stt-xlmr.csv) |

# VNPT AI Benchmark: năm cách hiểu lời đáp của người bệnh

Tạo bằng `npm run benchmark:compare`, ngày 1/1/2027. Mọi phương pháp chấm trên cùng các câu, cùng 11 nhãn và cùng công thức. Cách đo, giới hạn và hướng dùng kết quả nằm trong [README](README.md).

**Chưa đủ số liệu:** VNPT GenAI. Các ô để trống là chưa đo, không phải bằng 0.

## Kiểm tra ý định độc lập (330 câu)

| Phương pháp | Accuracy | Khoảng tin cậy 95% | Macro F1 | Sót khẩn | Khẩn nhầm | Nhầm có/không | Trung vị | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 46,7% | 41,4% – 52,1% | 49,6% | 2/30 | 7/300 | 2 | 0,6 ms | 0,9 ms |
| VNPT SmartBot | 22,4% | 18,3% – 27,2% | 21,8% | 13/30 | 3/300 | 0 | 215 ms | 296 ms |
| VNPT GenAI | Chưa đo | — | — | — | — | — | — | — |
| PhoBERT | 91,5% | 88,0% – 94,1% | 91,6% | 2/30 | 2/300 | 0 | 58 ms | 94 ms |
| XLM-RoBERTa | 90,6% | 87,0% – 93,3% | 90,7% | 0/30 | 4/300 | 1 | 71 ms | 101 ms |

Tách riêng các câu không có kết quả và các nhãn dịch vụ không hỗ trợ:

| Phương pháp | Không chọn được nhãn | Lỗi kỹ thuật | Speech to Text để trống | Câu thuộc nhãn không hỗ trợ | Accuracy, chỉ nhãn có hỗ trợ | Macro F1, chỉ nhãn có hỗ trợ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 7 | 0 | 0 | 0 | 46,7% (330 câu) | 49,6% |
| VNPT SmartBot | 179 | 0 | 0 | 210 | 61,7% (120 câu) | 72,1% |
| PhoBERT | 0 | 0 | 0 | 0 | 91,5% (330 câu) | 91,6% |
| XLM-RoBERTa | 0 | 0 | 0 | 0 | 90,6% (330 câu) | 90,7% |

Bộ luật trả lời trước, chỉ hỏi thêm khi luật chưa hiểu:

| Cách dùng | Lượt phải gọi thêm | Đúng | Phải hỏi lại | Hiểu sai | Sót khẩn | Khẩn nhầm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chỉ bộ luật | 0% | 46,7% | 47,6% | 5,8% | 2 | 7 |
| Luật, rồi VNPT SmartBot | 55,8% | 51,5% | 39,7% | 8,8% | 2 | 8 |
| Luật, rồi PhoBERT | 55,8% | 87,6% | 3,9% | 8,5% | 1 | 8 |
| Luật, rồi XLM-RoBERTa | 55,8% | 87,0% | 4,8% | 8,2% | 0 | 7 |

## Thực địa, câu chữ (300 câu)

| Phương pháp | Accuracy | Khoảng tin cậy 95% | Macro F1 | Sót khẩn | Khẩn nhầm | Nhầm có/không | Trung vị | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 94,0% | 90,7% – 96,2% | 95,0% | 0/60 | 2/240 | 0 | 0,3 ms | 0,7 ms |
| VNPT SmartBot | 22,0% | 17,7% – 27,0% | 17,0% | 20/60 | 12/240 | 0 | 210 ms | 283 ms |
| VNPT GenAI | Chưa đo | — | — | — | — | — | — | — |
| PhoBERT | 98,7% | 96,6% – 99,5% | 98,9% | 0/60 | 3/240 | 0 | 71 ms | 111 ms |
| XLM-RoBERTa | 97,0% | 94,4% – 98,4% | 97,8% | 2/60 | 5/240 | 0 | 76 ms | 105 ms |

Tách riêng các câu không có kết quả và các nhãn dịch vụ không hỗ trợ:

| Phương pháp | Không chọn được nhãn | Lỗi kỹ thuật | Speech to Text để trống | Câu thuộc nhãn không hỗ trợ | Accuracy, chỉ nhãn có hỗ trợ | Macro F1, chỉ nhãn có hỗ trợ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 0 | 0 | 0 | 0 | 94,0% (300 câu) | 95,0% |
| VNPT SmartBot | 171 | 0 | 0 | 180 | 55,0% (120 câu) | 66,0% |
| PhoBERT | 0 | 0 | 0 | 0 | 98,7% (300 câu) | 98,9% |
| XLM-RoBERTa | 0 | 0 | 0 | 0 | 97,0% (300 câu) | 97,8% |

Bộ luật trả lời trước, chỉ hỏi thêm khi luật chưa hiểu:

| Cách dùng | Lượt phải gọi thêm | Đúng | Phải hỏi lại | Hiểu sai | Sót khẩn | Khẩn nhầm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chỉ bộ luật | 0% | 94,0% | 5,3% | 0,7% | 0 | 2 |
| Luật, rồi VNPT SmartBot | 18,7% | 91,0% | 4,7% | 4,3% | 0 | 10 |
| Luật, rồi PhoBERT | 18,7% | 98,7% | 0,0% | 1,3% | 0 | 4 |
| Luật, rồi XLM-RoBERTa | 18,7% | 98,0% | 0,0% | 2,0% | 0 | 6 |

## Thực địa, qua VNPT Speech to Text (300 câu)

| Phương pháp | Accuracy | Khoảng tin cậy 95% | Macro F1 | Sót khẩn | Khẩn nhầm | Nhầm có/không | Trung vị | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 83,3% | 78,7% – 87,1% | 84,8% | 1/60 | 4/240 | 1 | 0,4 ms | 0,8 ms |
| VNPT SmartBot | 22,0% | 17,7% – 27,0% | 16,2% | 18/60 | 12/240 | 0 | 215 ms | 294 ms |
| VNPT GenAI | Chưa đo | — | — | — | — | — | — | — |
| PhoBERT | 90,0% | 86,1% – 92,9% | 89,8% | 1/60 | 3/240 | 2 | 67 ms | 91 ms |
| XLM-RoBERTa | 91,3% | 87,6% – 94,0% | 91,6% | 1/60 | 6/240 | 1 | 55 ms | 105 ms |

Tách riêng các câu không có kết quả và các nhãn dịch vụ không hỗ trợ:

| Phương pháp | Không chọn được nhãn | Lỗi kỹ thuật | Speech to Text để trống | Câu thuộc nhãn không hỗ trợ | Accuracy, chỉ nhãn có hỗ trợ | Macro F1, chỉ nhãn có hỗ trợ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rule-based | 0 | 0 | 1 | 0 | 83,3% (300 câu) | 84,8% |
| VNPT SmartBot | 168 | 0 | 1 | 180 | 55,0% (120 câu) | 65,3% |
| PhoBERT | 0 | 0 | 1 | 0 | 90,0% (300 câu) | 89,8% |
| XLM-RoBERTa | 0 | 0 | 1 | 0 | 91,3% (300 câu) | 91,6% |

Bộ luật trả lời trước, chỉ hỏi thêm khi luật chưa hiểu:

| Cách dùng | Lượt phải gọi thêm | Đúng | Phải hỏi lại | Hiểu sai | Sót khẩn | Khẩn nhầm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chỉ bộ luật | 0% | 83,3% | 12,3% | 4,3% | 1 | 4 |
| Luật, rồi VNPT SmartBot | 24,3% | 81,7% | 11,0% | 7,3% | 1 | 9 |
| Luật, rồi PhoBERT | 24,3% | 90,0% | 2,3% | 7,7% | 0 | 6 |
| Luật, rồi XLM-RoBERTa | 24,3% | 91,0% | 1,7% | 7,3% | 0 | 7 |

## Khi không ai được biết câu hỏi

SmartBot chỉ nhận lời đáp. Bảng này bỏ câu hỏi với mọi phương pháp trên cùng 300 câu thực địa, câu chữ, để so công bằng. GenAI luôn được đo kèm câu hỏi nên không có trong bảng.

| Phương pháp | Accuracy | Macro F1 | Sót khẩn | Accuracy, chỉ nhãn SmartBot hỗ trợ |
| --- | ---: | ---: | ---: | ---: |
| Rule-based | 94,0% | 95,0% | 0/60 | 98,3% (120 câu) |
| VNPT SmartBot | 22,0% | 17,0% | 20/60 | 55,0% (120 câu) |
| PhoBERT | 96,3% | 97,0% | 1/60 | 94,2% (120 câu) |
| XLM-RoBERTa | 97,3% | 97,8% | 1/60 | 95,8% (120 câu) |

## SmartBot trong cuộc gọi hiện tại

Chạy đúng mã của cuộc gọi khi không có GenAI, dùng nhãn SmartBot đã lưu. Câu hỏi đi kèm được đưa vào dạng chữ, không có trí nhớ về người bệnh.

| Bộ câu | Số câu | Lượt hỏi SmartBot | Lượt dùng được nhãn | Câu khẩn cứu thêm | Khẩn nhầm thêm |
| --- | ---: | ---: | ---: | ---: | ---: |
| Kiểm tra ý định độc lập | 330 | 175 | 86 | 0 | 1 |
| Thực địa, câu chữ | 300 | 46 | 21 | 0 | 1 |
| Thực địa, qua VNPT Speech to Text | 300 | 66 | 23 | 0 | 1 |

## Recall từng nhãn

Trong số câu thật sự thuộc nhãn đó, phương pháp nhận ra bao nhiêu. Dấu × là nhãn dịch vụ không hỗ trợ.

**Kiểm tra ý định độc lập**

| Nhãn | Số câu | Rule-based | VNPT SmartBot | PhoBERT | XLM-RoBERTa |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 30 | 20,0% | × | 100,0% | 96,7% |
| deny | 30 | 53,3% | × | 90,0% | 100,0% |
| not_done | 30 | 30,0% | × | 66,7% | 63,3% |
| better | 30 | 36,7% | × | 100,0% | 96,7% |
| same | 30 | 16,7% | × | 90,0% | 86,7% |
| worse | 30 | 6,7% | 50,0% | 86,7% | 76,7% |
| unsure | 30 | 20,0% | × | 86,7% | 90,0% |
| repeat | 30 | 86,7% | 76,7% | 100,0% | 100,0% |
| pause | 30 | 60,0% | × | 93,3% | 86,7% |
| urgent | 30 | 93,3% | 56,7% | 93,3% | 100,0% |
| other | 30 | 90,0% | 63,3% | 100,0% | 100,0% |

**Thực địa, câu chữ**

| Nhãn | Số câu | Rule-based | VNPT SmartBot | PhoBERT | XLM-RoBERTa |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 36 | 86,1% | × | 100,0% | 100,0% |
| deny | 30 | 83,3% | × | 100,0% | 93,3% |
| not_done | 30 | 96,7% | × | 100,0% | 100,0% |
| better | 24 | 91,7% | × | 100,0% | 100,0% |
| same | 24 | 91,7% | × | 100,0% | 100,0% |
| unsure | 18 | 94,4% | × | 100,0% | 100,0% |
| repeat | 18 | 100,0% | 77,8% | 94,4% | 100,0% |
| pause | 18 | 100,0% | × | 100,0% | 100,0% |
| urgent | 60 | 100,0% | 66,7% | 100,0% | 96,7% |
| other | 42 | 95,2% | 28,6% | 92,9% | 88,1% |

**Thực địa, qua VNPT Speech to Text**

| Nhãn | Số câu | Rule-based | VNPT SmartBot | PhoBERT | XLM-RoBERTa |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 36 | 77,8% | × | 91,7% | 94,4% |
| deny | 30 | 70,0% | × | 80,0% | 83,3% |
| not_done | 30 | 76,7% | × | 90,0% | 86,7% |
| better | 24 | 75,0% | × | 83,3% | 83,3% |
| same | 24 | 70,8% | × | 91,7% | 87,5% |
| unsure | 18 | 77,8% | × | 77,8% | 88,9% |
| repeat | 18 | 88,9% | 72,2% | 88,9% | 100,0% |
| pause | 18 | 94,4% | × | 100,0% | 100,0% |
| urgent | 60 | 98,3% | 70,0% | 98,3% | 98,3% |
| other | 42 | 88,1% | 26,2% | 88,1% | 88,1% |

## Nguồn đo

| Phương pháp | Ghi chú | Lần đo cuối | Ma trận nhầm lẫn |
| --- | --- | --- | --- |
| Rule-based | Bộ luật đang dùng trong cuộc gọi | 1/1/2027 | [intent](confusion-matrix/intent-rules.csv), [field](confusion-matrix/field-rules.csv), [field_stt](confusion-matrix/field_stt-rules.csv) |
| VNPT SmartBot | Chỉ gửi lời đáp, không kèm câu hỏi | 1/1/2027 | [intent](confusion-matrix/intent-smartbot.csv), [field](confusion-matrix/field-smartbot.csv), [field_stt](confusion-matrix/field_stt-smartbot.csv) |
| VNPT GenAI | Tài khoản VNPT hiện chưa được cấp GenAI | — | — |
| PhoBERT | phobert-bdc8869847f3, CPU 11th Gen Intel(R) Core(TM) i5-11400H @ 2.70GHz | 1/1/2027 | [intent](confusion-matrix/intent-phobert.csv), [field](confusion-matrix/field-phobert.csv), [field_stt](confusion-matrix/field_stt-phobert.csv) |
| XLM-RoBERTa | xlmr-7079de68a221, CPU 11th Gen Intel(R) Core(TM) i5-11400H @ 2.70GHz | 1/1/2027 | [intent](confusion-matrix/intent-xlmr.csv), [field](confusion-matrix/field-xlmr.csv), [field_stt](confusion-matrix/field_stt-xlmr.csv) |

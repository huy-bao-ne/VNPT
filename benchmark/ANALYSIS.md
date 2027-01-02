# Phân tích chi tiết

Tạo bằng `npm run benchmark:analysis`, ngày 2/1/2027. Mọi câu qua Speech to Text là giọng máy VNPT đọc, có tiếng ồn giả lập. Chưa có giọng người thật.

## 1. SmartBot một mình (API VNPT thật)

| Bộ câu | Số câu | 344 câu, Accuracy | 554 câu, Accuracy | 1.754 câu, Accuracy | 2.754 câu, Accuracy | Macro F1, bản mới | Nhận ra câu khẩn | Báo khẩn nhầm | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Kiểm tra ý định độc lập | 330 | 22,4% | 45,2% | 59,1% | 65,2% | 73,8% | 96,7% (29/30) | 1/300 | 279 ms |
| Thực địa, câu chữ | 300 | 22,0% | 64,7% | 79,3% | 83,7% | 89,6% | 86,7% (52/60) | 2/240 | 265 ms |
| Thực địa, qua VNPT Speech to Text | 300 | 22,0% | 61,7% | 72,0% | 78,0% | 84,7% | 83,3% (50/60) | 4/240 | 255 ms |
| Câu mới 16.3, câu chữ | 192 | — | 56,3% | 74,0% | 75,0% | 80,2% | 94,4% (34/36) | 2/156 | 293 ms |
| Câu mới 16.3, qua VNPT Speech to Text | 192 | — | 52,6% | 64,1% | 67,2% | 73,5% | 88,9% (32/36) | 2/156 | 266 ms |
| Câu khẩn 16.4, câu chữ | 150 | — | 30,0% | 64,7% | 72,7% | 75,6% | 92,2% (83/90) | 10/60 | 284 ms |
| Câu khẩn 16.4, qua VNPT Speech to Text | 150 | — | 29,3% | 60,0% | 60,7% | 65,0% | 81,1% (73/90) | 11/60 | 266 ms |
| Độc lập 300 câu, câu chữ | 300 | — | — | — | 67,3% | 73,0% | 93,3% (56/60) | 4/240 | 263 ms |
| Độc lập 300 câu, qua VNPT Speech to Text | 218 | — | — | — | 61,0% | 65,4% | 86,2% (50/58) | 2/160 | 272 ms |

Dấu — là bản đó chưa đo trên bộ này. Bản cũ không còn trên console nên không đo lại được.

## 2. Từng ý định

**Thực địa, qua VNPT Speech to Text**

| Nhãn | Số câu | Precision | Recall | F1 | F1 bản 1.754 câu |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 36 | 94,1% | 88,9% | 91,4% | 86,1% |
| deny | 30 | 83,9% | 86,7% | 85,2% | 57,8% |
| not_done | 30 | 85,2% | 76,7% | 80,7% | 83,0% |
| better | 24 | 100,0% | 70,8% | 82,9% | 84,4% |
| same | 24 | 88,9% | 66,7% | 76,2% | 81,8% |
| unsure | 18 | 100,0% | 77,8% | 87,5% | 84,8% |
| repeat | 18 | 100,0% | 83,3% | 90,9% | 91,4% |
| pause | 18 | 94,1% | 88,9% | 91,4% | 97,3% |
| urgent | 60 | 92,6% | 83,3% | 87,7% | 85,3% |
| other | 42 | 92,6% | 59,5% | 72,5% | 35,7% |

**Độc lập 300 câu, câu chữ**

| Nhãn | Số câu | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: |
| confirm | 27 | 90,0% | 66,7% | 76,6% |
| deny | 33 | 81,8% | 54,5% | 65,5% |
| not_done | 24 | 84,6% | 45,8% | 59,5% |
| better | 27 | 94,4% | 63,0% | 75,6% |
| same | 24 | 100,0% | 62,5% | 76,9% |
| worse | 24 | 78,9% | 62,5% | 69,8% |
| unsure | 21 | 81,0% | 81,0% | 81,0% |
| repeat | 18 | 100,0% | 55,6% | 71,4% |
| pause | 12 | 81,8% | 75,0% | 78,3% |
| urgent | 60 | 93,3% | 93,3% | 93,3% |
| other | 30 | 57,1% | 53,3% | 55,2% |

**Độc lập 300 câu, qua VNPT Speech to Text**

| Nhãn | Số câu | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: |
| confirm | 18 | 73,3% | 61,1% | 66,7% |
| deny | 22 | 80,0% | 36,4% | 50,0% |
| not_done | 16 | 75,0% | 37,5% | 50,0% |
| better | 18 | 87,5% | 38,9% | 53,8% |
| same | 16 | 100,0% | 56,3% | 72,0% |
| worse | 16 | 90,9% | 62,5% | 74,1% |
| unsure | 14 | 85,7% | 85,7% | 85,7% |
| repeat | 12 | 100,0% | 33,3% | 50,0% |
| pause | 8 | 83,3% | 62,5% | 71,4% |
| urgent | 58 | 96,2% | 86,2% | 90,9% |
| other | 20 | 55,0% | 55,0% | 55,0% |

## 3. Theo vùng miền

| Bộ câu | Accuracy, Bắc | Accuracy, Trung | Accuracy, Nam | WER, Bắc | WER, Trung | WER, Nam |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Kiểm tra ý định độc lập | 65,5% | 64,5% | 65,5% | — | — | — |
| Thực địa, câu chữ | 86,0% | 82,0% | 83,0% | — | — | — |
| Thực địa, qua VNPT Speech to Text | 86,0% | 73,0% | 75,0% | 4,7% | 25,0% | 19,1% |
| Câu mới 16.3, câu chữ | 76,6% | 75,0% | 73,4% | — | — | — |
| Câu mới 16.3, qua VNPT Speech to Text | 67,2% | 67,2% | 67,2% | 6,3% | 27,6% | 20,4% |
| Câu khẩn 16.4, câu chữ | 72,0% | 76,0% | 70,0% | — | — | — |
| Câu khẩn 16.4, qua VNPT Speech to Text | 62,0% | 64,0% | 56,0% | 9,9% | 29,2% | 26,4% |
| Độc lập 300 câu, câu chữ | 71,0% | 62,0% | 69,0% | — | — | — |
| Độc lập 300 câu, qua VNPT Speech to Text | 69,0% | 51,0% | 72,2% | 5,8% | 22,1% | 18,1% |

## 4. Lỗi Speech to Text

WER là tỷ lệ chữ nghe sai, CER là tỷ lệ ký tự nghe sai. Cột cuối là câu khẩn mà luật bắt được trên chữ gốc nhưng không còn bắt được sau khi nghe.

| Bộ câu | Số câu | WER | CER | Không nghe ra chữ nào | Câu khẩn | Mất dấu hiệu khẩn |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Thực địa, qua VNPT Speech to Text | 300 | 16,1% | 9,4% | 1 | 60 | 0 |
| Câu mới 16.3, qua VNPT Speech to Text | 192 | 17,9% | 10,2% | 0 | 36 | 1 |
| Câu khẩn 16.4, qua VNPT Speech to Text | 150 | 21,5% | 11,6% | 0 | 90 | 17 |
| Ngữ cảnh 16.5, qua VNPT Speech to Text | 120 | 13,4% | 6,5% | 0 | 30 | 1 |
| Độc lập 300 câu, qua VNPT Speech to Text | 218 | 14,0% | 8,2% | 1 | 58 | 10 |

## 5. Cả hệ thống CareLoop sau một lượt nói

Mã thật của cuộc gọi: chuẩn hóa lời nói, ngữ cảnh, luật khẩn, SmartBot, rồi hỏi lại. “Đang hỏi lại” là chưa mở ca nhưng đã hỏi thẳng có đang nguy hiểm không. Nếu cuộc gọi dừng ở đó thì hệ thống tự mở ca cho bác sĩ.

| Bộ câu | Câu khẩn | Mở ca khẩn ngay | Ca ưu tiên, hỏi lại ngay | Ca ưu tiên | Đang hỏi lại | Bỏ qua hẳn | Câu thường bị báo khẩn |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Kiểm tra ý định độc lập | 30 | 30 | 0 | 0 | 0 | 0 | 3/300 |
| Thực địa, câu chữ | 60 | 60 | 0 | 0 | 0 | 0 | 0/240 |
| Thực địa, qua VNPT Speech to Text | 60 | 60 | 0 | 0 | 0 | 0 | 1/240 |
| Câu mới 16.3, câu chữ | 36 | 36 | 0 | 0 | 0 | 0 | 0/156 |
| Câu mới 16.3, qua VNPT Speech to Text | 36 | 35 | 1 | 0 | 0 | 0 | 0/156 |
| Câu khẩn 16.4, câu chữ | 90 | 88 | 2 | 0 | 0 | 0 | 2/60 |
| Câu khẩn 16.4, qua VNPT Speech to Text | 90 | 72 | 10 | 8 | 0 | 0 | 5/60 |
| Ngữ cảnh 16.5, câu chữ | 30 | 30 | 0 | 0 | 0 | 0 | 3/90 |
| Ngữ cảnh 16.5, qua VNPT Speech to Text | 30 | 29 | 1 | 0 | 0 | 0 | 11/90 |
| Độc lập 300 câu, câu chữ | 60 | 53 | 3 | 3 | 1 | 0 | 0/240 |
| Độc lập 300 câu, qua VNPT Speech to Text | 58 | 41 | 8 | 5 | 4 | 0 | 0/160 |

## 6. Thời gian từng thành phần (VNPT mô phỏng)

Độ trễ của VNPT trong phần này là số giả lập theo các lần đo thật, chỉ để xem máy chủ CareLoop chịu tải ra sao.

| Cuộc cùng lúc | Speech to Text, P50 / P95 | Xử lý lượt nói, P50 / P95 | Text to Speech, P50 / P95 | Tổng, P50 / P95 | Lỗi |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 631 ms / 741 ms | 39 ms / 600 ms | 424 ms / 435 ms | 1.104 ms / 1.776 ms | 0,0% |
| 10 | 622 ms / 707 ms | 13 ms / 346 ms | 4 ms / 514 ms | 864 ms / 1.201 ms | 0,0% |
| 25 | 604 ms / 712 ms | 18 ms / 331 ms | 2 ms / 402 ms | 742 ms / 1.123 ms | 0,0% |
| 50 | 602 ms / 711 ms | 19 ms / 357 ms | 3 ms / 442 ms | 764 ms / 1.179 ms | 0,0% |
| 100 | 684 ms / 1.211 ms | 76 ms / 396 ms | 24 ms / 343 ms | 929 ms / 1.396 ms | 0,0% |

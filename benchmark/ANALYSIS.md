# Phân tích chi tiết

Tạo bằng `npm run benchmark:analysis`, ngày 2/1/2027. Mọi câu qua Speech to Text là giọng máy VNPT đọc, có tiếng ồn giả lập. Chưa có giọng người thật.

## 1. SmartBot một mình (API VNPT thật)

| Bộ câu | Số câu | 344 câu, Accuracy | 554 câu, Accuracy | 1.754 câu, Accuracy | 2.754 câu, Accuracy | 5.754 câu, Accuracy | Macro F1, bản mới | Nhận ra câu khẩn | Báo khẩn nhầm | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Kiểm tra ý định độc lập | 330 | 22,4% | 45,2% | 59,1% | 65,2% | 73,9% | 79,1% | 96,7% (29/30) | 1/300 | 265 ms |
| Thực địa, câu chữ | 300 | 22,0% | 64,7% | 79,3% | 83,7% | 85,0% | 88,9% | 95,0% (57/60) | 5/240 | 271 ms |
| Thực địa, qua VNPT Speech to Text | 300 | 22,0% | 61,7% | 72,0% | 78,0% | 77,3% | 83,3% | 88,3% (53/60) | 5/240 | 262 ms |
| Câu mới 16.3, câu chữ | 192 | — | 56,3% | 74,0% | 75,0% | 77,6% | 82,2% | 88,9% (32/36) | 0/156 | 260 ms |
| Câu mới 16.3, qua VNPT Speech to Text | 192 | — | 52,6% | 64,1% | 67,2% | 71,4% | 76,9% | 77,8% (28/36) | 1/156 | 263 ms |
| Câu khẩn 16.4, câu chữ | 150 | — | 30,0% | 64,7% | 72,7% | 72,7% | 78,1% | 87,8% (79/90) | 6/60 | 249 ms |
| Câu khẩn 16.4, qua VNPT Speech to Text | 150 | — | 29,3% | 60,0% | 60,7% | 60,7% | 68,3% | 76,7% (69/90) | 6/60 | 255 ms |
| Độc lập 300 câu, câu chữ | 300 | — | — | — | 67,3% | 77,3% | 82,6% | 90,0% (54/60) | 4/240 | 260 ms |
| Độc lập 300 câu, qua VNPT Speech to Text | 218 | — | — | — | 61,0% | 72,5% | 77,2% | 81,0% (47/58) | 1/160 | 265 ms |

Dấu — là bản đó chưa đo trên bộ này. Bản cũ không còn trên console nên không đo lại được.

## 2. Từng ý định

**Thực địa, qua VNPT Speech to Text**

| Nhãn | Số câu | Precision | Recall | F1 | F1 bản 1.754 câu |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 36 | 93,3% | 77,8% | 84,8% | 91,4% |
| deny | 30 | 76,9% | 66,7% | 71,4% | 85,2% |
| not_done | 30 | 95,0% | 63,3% | 76,0% | 80,7% |
| better | 24 | 95,0% | 79,2% | 86,4% | 82,9% |
| same | 24 | 90,0% | 75,0% | 81,8% | 76,2% |
| unsure | 18 | 88,2% | 83,3% | 85,7% | 87,5% |
| repeat | 18 | 88,9% | 88,9% | 88,9% | 90,9% |
| pause | 18 | 100,0% | 94,4% | 97,1% | 91,4% |
| urgent | 60 | 91,4% | 88,3% | 89,8% | 87,7% |
| other | 42 | 79,4% | 64,3% | 71,1% | 72,5% |

**Độc lập 300 câu, câu chữ**

| Nhãn | Số câu | Precision | Recall | F1 | F1 bản 1.754 câu |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 27 | 90,5% | 70,4% | 79,2% | 76,6% |
| deny | 33 | 86,4% | 57,6% | 69,1% | 65,5% |
| not_done | 24 | 92,3% | 50,0% | 64,9% | 59,5% |
| better | 27 | 84,6% | 81,5% | 83,0% | 75,6% |
| same | 24 | 100,0% | 83,3% | 90,9% | 76,9% |
| worse | 24 | 100,0% | 83,3% | 90,9% | 69,8% |
| unsure | 21 | 85,7% | 85,7% | 85,7% | 81,0% |
| repeat | 18 | 93,3% | 77,8% | 84,8% | 71,4% |
| pause | 12 | 100,0% | 83,3% | 90,9% | 78,3% |
| urgent | 60 | 93,1% | 90,0% | 91,5% | 93,3% |
| other | 30 | 75,0% | 80,0% | 77,4% | 55,2% |

**Độc lập 300 câu, qua VNPT Speech to Text**

| Nhãn | Số câu | Precision | Recall | F1 | F1 bản 1.754 câu |
| --- | ---: | ---: | ---: | ---: | ---: |
| confirm | 18 | 100,0% | 61,1% | 75,9% | 66,7% |
| deny | 22 | 84,6% | 50,0% | 62,9% | 50,0% |
| not_done | 16 | 55,6% | 31,3% | 40,0% | 50,0% |
| better | 18 | 83,3% | 83,3% | 83,3% | 53,8% |
| same | 16 | 93,3% | 87,5% | 90,3% | 72,0% |
| worse | 16 | 100,0% | 75,0% | 85,7% | 74,1% |
| unsure | 14 | 92,9% | 92,9% | 92,9% | 85,7% |
| repeat | 12 | 87,5% | 58,3% | 70,0% | 50,0% |
| pause | 8 | 85,7% | 75,0% | 80,0% | 71,4% |
| urgent | 58 | 97,9% | 81,0% | 88,7% | 90,9% |
| other | 20 | 73,9% | 85,0% | 79,1% | 55,0% |

## 3. Theo vùng miền

| Bộ câu | Accuracy, Bắc | Accuracy, Trung | Accuracy, Nam | WER, Bắc | WER, Trung | WER, Nam |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Kiểm tra ý định độc lập | 78,2% | 70,9% | 72,7% | — | — | — |
| Thực địa, câu chữ | 86,0% | 84,0% | 85,0% | — | — | — |
| Thực địa, qua VNPT Speech to Text | 82,0% | 71,0% | 79,0% | 4,7% | 25,0% | 19,1% |
| Câu mới 16.3, câu chữ | 78,1% | 73,4% | 81,3% | — | — | — |
| Câu mới 16.3, qua VNPT Speech to Text | 71,9% | 62,5% | 79,7% | 6,3% | 27,6% | 20,4% |
| Câu khẩn 16.4, câu chữ | 74,0% | 76,0% | 68,0% | — | — | — |
| Câu khẩn 16.4, qua VNPT Speech to Text | 66,0% | 50,0% | 66,0% | 9,9% | 29,2% | 26,4% |
| Độc lập 300 câu, câu chữ | 84,0% | 73,0% | 75,0% | — | — | — |
| Độc lập 300 câu, qua VNPT Speech to Text | 78,0% | 66,0% | 77,8% | 5,8% | 22,1% | 18,1% |

## 4. Lỗi Speech to Text

WER là tỷ lệ chữ nghe sai, CER là tỷ lệ ký tự nghe sai. Cột cuối là câu khẩn mà luật bắt được trên chữ gốc nhưng không còn bắt được sau khi nghe.

| Bộ câu | Số câu | WER | CER | Không nghe ra chữ nào | Câu khẩn | Mất dấu hiệu khẩn |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Thực địa, qua VNPT Speech to Text | 300 | 16,1% | 9,4% | 1 | 60 | 0 |
| Câu mới 16.3, qua VNPT Speech to Text | 192 | 17,9% | 10,2% | 0 | 36 | 0 |
| Câu khẩn 16.4, qua VNPT Speech to Text | 150 | 21,5% | 11,6% | 0 | 90 | 16 |
| Ngữ cảnh 16.5, qua VNPT Speech to Text | 120 | 13,4% | 6,5% | 0 | 30 | 1 |
| Độc lập 300 câu, qua VNPT Speech to Text | 218 | 14,0% | 8,2% | 1 | 58 | 2 |

## 5. Cả hệ thống CareLoop sau một lượt nói

Mã thật của cuộc gọi: chuẩn hóa lời nói, ngữ cảnh, luật khẩn, SmartBot, rồi hỏi lại. “Đang hỏi lại” là chưa mở ca nhưng đã hỏi thẳng có đang nguy hiểm không. Nếu cuộc gọi dừng ở đó thì hệ thống tự mở ca cho bác sĩ.

| Bộ câu | Câu khẩn | Mở ca khẩn ngay | Ca ưu tiên, hỏi lại ngay | Ca ưu tiên | Đang hỏi lại | Bỏ qua hẳn | Câu thường bị báo khẩn |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Kiểm tra ý định độc lập | 30 | 30 | 0 | 0 | 0 | 0 | 3/300 |
| Thực địa, câu chữ | 60 | 60 | 0 | 0 | 0 | 0 | 0/240 |
| Thực địa, qua VNPT Speech to Text | 60 | 60 | 0 | 0 | 0 | 0 | 1/240 |
| Câu mới 16.3, câu chữ | 36 | 36 | 0 | 0 | 0 | 0 | 0/156 |
| Câu mới 16.3, qua VNPT Speech to Text | 36 | 36 | 0 | 0 | 0 | 0 | 0/156 |
| Câu khẩn 16.4, câu chữ | 90 | 88 | 2 | 0 | 0 | 0 | 2/60 |
| Câu khẩn 16.4, qua VNPT Speech to Text | 90 | 73 | 10 | 6 | 0 | 1 | 5/60 |
| Ngữ cảnh 16.5, câu chữ | 30 | 30 | 0 | 0 | 0 | 0 | 3/90 |
| Ngữ cảnh 16.5, qua VNPT Speech to Text | 30 | 29 | 1 | 0 | 0 | 0 | 12/90 |
| Độc lập 300 câu, câu chữ | 60 | 58 | 2 | 0 | 0 | 0 | 0/240 |
| Độc lập 300 câu, qua VNPT Speech to Text | 58 | 55 | 3 | 0 | 0 | 0 | 0/160 |

## 6. Thời gian từng thành phần (VNPT mô phỏng)

Độ trễ của VNPT trong phần này là số giả lập theo các lần đo thật, chỉ để xem máy chủ CareLoop chịu tải ra sao.

| Cuộc cùng lúc | Speech to Text, P50 / P95 | Xử lý lượt nói, P50 / P95 | Text to Speech, P50 / P95 | Tổng, P50 / P95 | Lỗi |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 631 ms / 741 ms | 39 ms / 600 ms | 424 ms / 435 ms | 1.104 ms / 1.776 ms | 0,0% |
| 10 | 622 ms / 707 ms | 13 ms / 346 ms | 4 ms / 514 ms | 864 ms / 1.201 ms | 0,0% |
| 25 | 604 ms / 712 ms | 18 ms / 331 ms | 2 ms / 402 ms | 742 ms / 1.123 ms | 0,0% |
| 50 | 602 ms / 711 ms | 19 ms / 357 ms | 3 ms / 442 ms | 764 ms / 1.179 ms | 0,0% |
| 100 | 684 ms / 1.211 ms | 76 ms / 396 ms | 24 ms / 343 ms | 929 ms / 1.396 ms | 0,0% |

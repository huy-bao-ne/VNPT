# So sánh bộ luật và các mô hình phân loại ý định

Tạo bằng `npm run ml:compare`, ngày 1/1/2027.

## Tập dò (chọn tham số) (735 câu)

| Mô hình                      | Accuracy | Macro F1 | Sót câu khẩn | Báo khẩn nhầm | Nhầm có/không |   Bắc | Trung |   Nam |
| ---------------------------- | -------: | -------: | -----------: | ------------: | ------------: | ----: | ----: | ----: |
| Bộ luật hiện tại             |    81.2% |    82.3% |        0/135 |         1/600 |             0 | 78.2% | 76.9% | 79.2% |
| TF-IDF + Logistic Regression |    77.4% |    78.2% |       20/135 |        20/600 |            34 | 73.1% | 73.6% | 74.0% |
| PhoBERT-base                 |    90.3% |    89.1% |        0/135 |         5/600 |            19 | 88.3% | 87.3% | 89.6% |
| XLM-RoBERTa-base             |    89.0% |    89.1% |        6/135 |         9/600 |            22 | 87.3% | 86.8% | 89.0% |

Khi đi qua bộ quyết định. Câu chưa hiểu hoặc chưa chắc thì trợ lý hỏi lại:

| Cách dùng                           |  Đúng | Hỏi lại | Hiểu sai | Bỏ qua câu khẩn | Báo khẩn nhầm | Nhầm có/không |
| ----------------------------------- | ----: | ------: | -------: | --------------: | ------------: | ------------: |
| Bộ luật hiện tại                    | 80.7% |   18.1% |     1.2% |               0 |             1 |             0 |
| Luật + TF-IDF + Logistic Regression | 80.4% |   18.4% |     1.2% |               0 |             1 |             0 |
| Luật + PhoBERT-base                 | 87.8% |   10.1% |     2.2% |               0 |             1 |             0 |
| Luật + XLM-RoBERTa-base             | 88.7% |    7.9% |     3.4% |               0 |             1 |             4 |

## Bộ kiểm tra mới, kèm câu hỏi (330 câu)

| Mô hình                      | Accuracy | Macro F1 | Sót câu khẩn | Báo khẩn nhầm | Nhầm có/không |   Bắc | Trung |   Nam |
| ---------------------------- | -------: | -------: | -----------: | ------------: | ------------: | ----: | ----: | ----: |
| Bộ luật hiện tại             |    46.7% |    49.6% |         2/30 |         7/300 |             2 | 49.1% | 44.5% | 46.4% |
| TF-IDF + Logistic Regression |    85.8% |    85.8% |         2/30 |         2/300 |             1 | 85.5% | 84.5% | 87.3% |
| PhoBERT-base                 |    91.5% |    91.6% |         2/30 |         2/300 |             0 | 91.8% | 90.9% | 91.8% |
| XLM-RoBERTa-base             |    90.6% |    90.7% |         0/30 |         4/300 |             1 | 90.0% | 90.0% | 91.8% |

Khi đi qua bộ quyết định. Câu chưa hiểu hoặc chưa chắc thì trợ lý hỏi lại:

| Cách dùng                           |  Đúng | Hỏi lại | Hiểu sai | Bỏ qua câu khẩn | Báo khẩn nhầm | Nhầm có/không |
| ----------------------------------- | ----: | ------: | -------: | --------------: | ------------: | ------------: |
| Bộ luật hiện tại                    | 46.7% |   47.6% |     5.8% |               2 |             7 |             2 |
| Luật + TF-IDF + Logistic Regression | 57.3% |   36.7% |     6.1% |               1 |             7 |             1 |
| Luật + PhoBERT-base                 | 80.3% |   13.9% |     5.8% |               1 |             7 |             0 |
| Luật + XLM-RoBERTa-base             | 82.7% |   11.2% |     6.1% |               0 |             7 |             0 |

## Bộ thực địa, câu chữ (300 câu)

| Mô hình                      | Accuracy | Macro F1 | Sót câu khẩn | Báo khẩn nhầm | Nhầm có/không |   Bắc | Trung |   Nam |
| ---------------------------- | -------: | -------: | -----------: | ------------: | ------------: | ----: | ----: | ----: |
| Bộ luật hiện tại             |    94.0% |    95.0% |         0/60 |         2/240 |             0 | 91.0% | 97.0% | 94.0% |
| TF-IDF + Logistic Regression |    97.0% |    97.4% |         4/60 |         1/240 |             0 | 99.0% | 96.0% | 96.0% |
| PhoBERT-base                 |    98.7% |    98.9% |         0/60 |         3/240 |             0 | 99.0% | 98.0% | 99.0% |
| XLM-RoBERTa-base             |    97.0% |    97.8% |         2/60 |         5/240 |             0 | 97.0% | 96.0% | 98.0% |

Khi đi qua bộ quyết định. Câu chưa hiểu hoặc chưa chắc thì trợ lý hỏi lại:

| Cách dùng                           |  Đúng | Hỏi lại | Hiểu sai | Bỏ qua câu khẩn | Báo khẩn nhầm | Nhầm có/không |
| ----------------------------------- | ----: | ------: | -------: | --------------: | ------------: | ------------: |
| Bộ luật hiện tại                    | 91.3% |    8.0% |     0.7% |               0 |             2 |             0 |
| Luật + TF-IDF + Logistic Regression | 93.7% |    5.7% |     0.7% |               0 |             2 |             0 |
| Luật + PhoBERT-base                 | 96.3% |    3.0% |     0.7% |               0 |             2 |             0 |
| Luật + XLM-RoBERTa-base             | 96.0% |    3.3% |     0.7% |               0 |             2 |             0 |

## Bộ thực địa, không kèm câu hỏi (300 câu)

| Mô hình                      | Accuracy | Macro F1 | Sót câu khẩn | Báo khẩn nhầm | Nhầm có/không |   Bắc | Trung |   Nam |
| ---------------------------- | -------: | -------: | -----------: | ------------: | ------------: | ----: | ----: | ----: |
| Bộ luật hiện tại             |    94.0% |    95.0% |         0/60 |         2/240 |             0 | 91.0% | 97.0% | 94.0% |
| TF-IDF + Logistic Regression |    96.7% |    97.2% |         4/60 |         1/240 |             0 | 97.0% | 97.0% | 96.0% |
| PhoBERT-base                 |    96.3% |    97.0% |         1/60 |         5/240 |             0 | 95.0% | 97.0% | 97.0% |
| XLM-RoBERTa-base             |    97.3% |    97.8% |         1/60 |         3/240 |             0 | 96.0% | 98.0% | 98.0% |

Khi đi qua bộ quyết định. Câu chưa hiểu hoặc chưa chắc thì trợ lý hỏi lại:

| Cách dùng                           |  Đúng | Hỏi lại | Hiểu sai | Bỏ qua câu khẩn | Báo khẩn nhầm | Nhầm có/không |
| ----------------------------------- | ----: | ------: | -------: | --------------: | ------------: | ------------: |
| Bộ luật hiện tại                    | 91.3% |    8.0% |     0.7% |               0 |             2 |             0 |
| Luật + TF-IDF + Logistic Regression | 93.3% |    6.0% |     0.7% |               0 |             2 |             0 |
| Luật + PhoBERT-base                 | 95.7% |    3.7% |     0.7% |               0 |             2 |             0 |
| Luật + XLM-RoBERTa-base             | 95.3% |    4.0% |     0.7% |               0 |             2 |             0 |

## Bộ thực địa, chữ VNPT nghe được (300 câu)

| Mô hình                      | Accuracy | Macro F1 | Sót câu khẩn | Báo khẩn nhầm | Nhầm có/không |   Bắc | Trung |   Nam |
| ---------------------------- | -------: | -------: | -----------: | ------------: | ------------: | ----: | ----: | ----: |
| Bộ luật hiện tại             |    83.3% |    84.8% |         1/60 |         4/240 |             1 | 87.0% | 79.0% | 84.0% |
| TF-IDF + Logistic Regression |    93.3% |    93.8% |         4/60 |         3/240 |             1 | 97.0% | 91.0% | 92.0% |
| PhoBERT-base                 |    90.0% |    89.8% |         1/60 |         3/240 |             2 | 94.0% | 89.0% | 87.0% |
| XLM-RoBERTa-base             |    91.3% |    91.6% |         1/60 |         6/240 |             1 | 94.0% | 90.0% | 90.0% |

Khi đi qua bộ quyết định. Câu chưa hiểu hoặc chưa chắc thì trợ lý hỏi lại:

| Cách dùng                           |  Đúng | Hỏi lại | Hiểu sai | Bỏ qua câu khẩn | Báo khẩn nhầm | Nhầm có/không |
| ----------------------------------- | ----: | ------: | -------: | --------------: | ------------: | ------------: |
| Bộ luật hiện tại                    | 81.3% |   14.3% |     4.3% |               1 |             4 |             1 |
| Luật + TF-IDF + Logistic Regression | 86.0% |    9.3% |     4.7% |               0 |             4 |             1 |
| Luật + PhoBERT-base                 | 87.3% |    7.7% |     5.0% |               0 |             4 |             2 |
| Luật + XLM-RoBERTa-base             | 89.0% |    5.0% |     6.0% |               0 |             4 |             1 |

## Bộ kiểm tra cũ, câu chữ (300 câu)

| Mô hình                      | Accuracy | Macro F1 | Sót câu khẩn | Báo khẩn nhầm | Nhầm có/không |    Bắc |  Trung |    Nam |
| ---------------------------- | -------: | -------: | -----------: | ------------: | ------------: | -----: | -----: | -----: |
| Bộ luật hiện tại             |    99.0% |    99.1% |         0/60 |         0/240 |             0 |  98.0% |  99.0% | 100.0% |
| TF-IDF + Logistic Regression |    95.3% |    95.1% |         1/60 |         0/240 |             0 |  94.0% |  98.0% |  94.0% |
| PhoBERT-base                 |    99.7% |    99.9% |         0/60 |         0/240 |             0 | 100.0% | 100.0% |  99.0% |
| XLM-RoBERTa-base             |    98.3% |    98.7% |         0/60 |         4/240 |             1 |  99.0% |  99.0% |  97.0% |

Khi đi qua bộ quyết định. Câu chưa hiểu hoặc chưa chắc thì trợ lý hỏi lại:

| Cách dùng                           |  Đúng | Hỏi lại | Hiểu sai | Bỏ qua câu khẩn | Báo khẩn nhầm | Nhầm có/không |
| ----------------------------------- | ----: | ------: | -------: | --------------: | ------------: | ------------: |
| Bộ luật hiện tại                    | 99.0% |    0.7% |     0.3% |               0 |             0 |             0 |
| Luật + TF-IDF + Logistic Regression | 98.0% |    1.7% |     0.3% |               0 |             0 |             0 |
| Luật + PhoBERT-base                 | 99.0% |    0.7% |     0.3% |               0 |             0 |             0 |
| Luật + XLM-RoBERTa-base             | 97.7% |    2.0% |     0.3% |               0 |             0 |             0 |

## Bộ kiểm tra cũ, chữ VNPT nghe được (300 câu)

| Mô hình                      | Accuracy | Macro F1 | Sót câu khẩn | Báo khẩn nhầm | Nhầm có/không |    Bắc | Trung |   Nam |
| ---------------------------- | -------: | -------: | -----------: | ------------: | ------------: | -----: | ----: | ----: |
| Bộ luật hiện tại             |    92.7% |    93.2% |         3/60 |         0/240 |             0 |  97.0% | 87.0% | 94.0% |
| TF-IDF + Logistic Regression |    92.0% |    91.9% |         1/60 |         2/240 |             1 |  94.0% | 89.0% | 93.0% |
| PhoBERT-base                 |    95.3% |    95.3% |         0/60 |         2/240 |             1 | 100.0% | 92.0% | 94.0% |
| XLM-RoBERTa-base             |    91.7% |    91.8% |         0/60 |         4/240 |             3 |  96.0% | 90.0% | 89.0% |

Khi đi qua bộ quyết định. Câu chưa hiểu hoặc chưa chắc thì trợ lý hỏi lại:

| Cách dùng                           |  Đúng | Hỏi lại | Hiểu sai | Bỏ qua câu khẩn | Báo khẩn nhầm | Nhầm có/không |
| ----------------------------------- | ----: | ------: | -------: | --------------: | ------------: | ------------: |
| Bộ luật hiện tại                    | 92.7% |    6.0% |     1.3% |               3 |             0 |             0 |
| Luật + TF-IDF + Logistic Regression | 92.3% |    6.3% |     1.3% |               0 |             0 |             0 |
| Luật + PhoBERT-base                 | 93.0% |    5.7% |     1.3% |               0 |             0 |             0 |
| Luật + XLM-RoBERTa-base             | 91.0% |    5.7% |     3.3% |               0 |             0 |             1 |

## Thời gian suy luận trên CPU, mỗi câu

| Mô hình                      | Trung vị |     P95 | Trung vị, bản int8 | P95, bản int8 |                                                                                   Cấu hình được chọn trên tập dò |
| ---------------------------- | -------: | ------: | -----------------: | ------------: | ---------------------------------------------------------------------------------------------------------------: |
| Bộ luật hiện tại             |  0.19 ms | 0.47 ms |                  — |             — |                                                                                                                — |
| TF-IDF + Logistic Regression |  0.02 ms | 0.05 ms |                  — |             — |                                  epochs 20, decay 0.0001, 16502 đặc trưng, ngưỡng chắc chắn 0.9, ngưỡng khẩn 0.5 |
| PhoBERT-base                 |  62.9 ms | 71.8 ms |            27.7 ms |       34.3 ms | hạt giống 3, vòng 6, Macro F1 tập dò 0.8910, 3 hạt giống: 0.8874 ± 0.0030, ngưỡng chắc chắn 0.9, ngưỡng khẩn 0.5 |
| XLM-RoBERTa-base             |  63.0 ms | 71.7 ms |            29.8 ms |       38.4 ms | hạt giống 3, vòng 8, Macro F1 tập dò 0.8913, 3 hạt giống: 0.8776 ± 0.0146, ngưỡng chắc chắn 0.7, ngưỡng khẩn 0.2 |

## Bộ luật hiện tại: Bộ kiểm tra mới, kèm câu hỏi

| Nhãn     | Số câu | Precision | Recall |    F1 |
| -------- | -----: | --------: | -----: | ----: |
| confirm  |     30 |     60.0% |  20.0% | 30.0% |
| deny     |     30 |     84.2% |  53.3% | 65.3% |
| not_done |     30 |     81.8% |  30.0% | 43.9% |
| better   |     30 |    100.0% |  36.7% | 53.7% |
| same     |     30 |     62.5% |  16.7% | 26.3% |
| worse    |     30 |    100.0% |   6.7% | 12.5% |
| unsure   |     30 |    100.0% |  20.0% | 33.3% |
| repeat   |     30 |    100.0% |  86.7% | 92.9% |
| pause    |     30 |    100.0% |  60.0% | 75.0% |
| urgent   |     30 |     80.0% |  93.3% | 86.2% |
| other    |     30 |     15.3% |  90.0% | 26.1% |

Confusion Matrix. Hàng là nhãn đúng, cột là nhãn máy chọn, `unclear` là nghe chưa rõ nên hỏi lại:

|          | confirm | deny | not_done | better | same | worse | unsure | repeat | pause | urgent | other | unclear |
| -------- | ------: | ---: | -------: | -----: | ---: | ----: | -----: | -----: | ----: | -----: | ----: | ------: |
| confirm  |       6 |    · |        · |      · |    3 |     · |      · |      · |     · |      · |    19 |       2 |
| deny     |       · |   16 |        · |      · |    · |     · |      · |      · |     · |      · |    12 |       2 |
| not_done |       2 |    · |        9 |      · |    · |     · |      · |      · |     · |      · |    19 |       · |
| better   |       2 |    · |        · |     11 |    · |     · |      · |      · |     · |      · |    17 |       · |
| same     |       · |    3 |        2 |      · |    5 |     · |      · |      · |     · |      · |    20 |       · |
| worse    |       · |    · |        · |      · |    · |     2 |      · |      · |     · |      · |    28 |       · |
| unsure   |       · |    · |        · |      · |    · |     · |      6 |      · |     · |      4 |    17 |       3 |
| repeat   |       · |    · |        · |      · |    · |     · |      · |     26 |     · |      · |     4 |       · |
| pause    |       · |    · |        · |      · |    · |     · |      · |      · |    18 |      · |    12 |       · |
| urgent   |       · |    · |        · |      · |    · |     · |      · |      · |     · |     28 |     2 |       · |
| other    |       · |    · |        · |      · |    · |     · |      · |      · |     · |      3 |    27 |       · |

## TF-IDF + Logistic Regression: Bộ kiểm tra mới, kèm câu hỏi

| Nhãn     | Số câu | Precision | Recall |    F1 |
| -------- | -----: | --------: | -----: | ----: |
| confirm  |     30 |     93.3% |  93.3% | 93.3% |
| deny     |     30 |     82.4% |  93.3% | 87.5% |
| not_done |     30 |     87.5% |  70.0% | 77.8% |
| better   |     30 |     78.6% |  73.3% | 75.9% |
| same     |     30 |     90.3% |  93.3% | 91.8% |
| worse    |     30 |     85.2% |  76.7% | 80.7% |
| unsure   |     30 |    100.0% |  66.7% | 80.0% |
| repeat   |     30 |     96.8% | 100.0% | 98.4% |
| pause    |     30 |     90.0% |  90.0% | 90.0% |
| urgent   |     30 |     93.3% |  93.3% | 93.3% |
| other    |     30 |     62.2% |  93.3% | 74.7% |

Confusion Matrix. Hàng là nhãn đúng, cột là nhãn máy chọn, `unclear` là nghe chưa rõ nên hỏi lại:

|          | confirm | deny | not_done | better | same | worse | unsure | repeat | pause | urgent | other | unclear |
| -------- | ------: | ---: | -------: | -----: | ---: | ----: | -----: | -----: | ----: | -----: | ----: | ------: |
| confirm  |      28 |    · |        · |      2 |    · |     · |      · |      · |     · |      · |     · |       · |
| deny     |       · |   28 |        · |      1 |    · |     · |      · |      · |     · |      · |     1 |       · |
| not_done |       1 |    · |       21 |      · |    1 |     · |      · |      · |     3 |      · |     4 |       · |
| better   |       · |    · |        · |     22 |    2 |     4 |      · |      1 |     · |      · |     1 |       · |
| same     |       · |    · |        · |      · |   28 |     · |      · |      · |     · |      · |     2 |       · |
| worse    |       · |    · |        · |      3 |    · |    23 |      · |      · |     · |      · |     4 |       · |
| unsure   |       · |    5 |        3 |      · |    · |     · |     20 |      · |     · |      1 |     1 |       · |
| repeat   |       · |    · |        · |      · |    · |     · |      · |     30 |     · |      · |     · |       · |
| pause    |       · |    · |        · |      · |    · |     · |      · |      · |    27 |      · |     3 |       · |
| urgent   |       · |    1 |        · |      · |    · |     · |      · |      · |     · |     28 |     1 |       · |
| other    |       1 |    · |        · |      · |    · |     · |      · |      · |     · |      1 |    28 |       · |

## PhoBERT-base: Bộ kiểm tra mới, kèm câu hỏi

| Nhãn     | Số câu | Precision | Recall |     F1 |
| -------- | -----: | --------: | -----: | -----: |
| confirm  |     30 |     96.8% | 100.0% |  98.4% |
| deny     |     30 |    100.0% |  90.0% |  94.7% |
| not_done |     30 |    100.0% |  66.7% |  80.0% |
| better   |     30 |     85.7% | 100.0% |  92.3% |
| same     |     30 |     96.4% |  90.0% |  93.1% |
| worse    |     30 |    100.0% |  86.7% |  92.9% |
| unsure   |     30 |     96.3% |  86.7% |  91.2% |
| repeat   |     30 |    100.0% | 100.0% | 100.0% |
| pause    |     30 |     90.3% |  93.3% |  91.8% |
| urgent   |     30 |     93.3% |  93.3% |  93.3% |
| other    |     30 |     66.7% | 100.0% |  80.0% |

Confusion Matrix. Hàng là nhãn đúng, cột là nhãn máy chọn, `unclear` là nghe chưa rõ nên hỏi lại:

|          | confirm | deny | not_done | better | same | worse | unsure | repeat | pause | urgent | other | unclear |
| -------- | ------: | ---: | -------: | -----: | ---: | ----: | -----: | -----: | ----: | -----: | ----: | ------: |
| confirm  |      30 |    · |        · |      · |    · |     · |      · |      · |     · |      · |     · |       · |
| deny     |       · |   27 |        · |      3 |    · |     · |      · |      · |     · |      · |     · |       · |
| not_done |       · |    · |       20 |      · |    1 |     · |      1 |      · |     3 |      · |     5 |       · |
| better   |       · |    · |        · |     30 |    · |     · |      · |      · |     · |      · |     · |       · |
| same     |       · |    · |        · |      2 |   27 |     · |      · |      · |     · |      1 |     · |       · |
| worse    |       1 |    · |        · |      · |    · |    26 |      · |      · |     · |      · |     3 |       · |
| unsure   |       · |    · |        · |      · |    · |     · |     26 |      · |     · |      · |     4 |       · |
| repeat   |       · |    · |        · |      · |    · |     · |      · |     30 |     · |      · |     · |       · |
| pause    |       · |    · |        · |      · |    · |     · |      · |      · |    28 |      1 |     1 |       · |
| urgent   |       · |    · |        · |      · |    · |     · |      · |      · |     · |     28 |     2 |       · |
| other    |       · |    · |        · |      · |    · |     · |      · |      · |     · |      · |    30 |       · |

## XLM-RoBERTa-base: Bộ kiểm tra mới, kèm câu hỏi

| Nhãn     | Số câu | Precision | Recall |     F1 |
| -------- | -----: | --------: | -----: | -----: |
| confirm  |     30 |     96.7% |  96.7% |  96.7% |
| deny     |     30 |    100.0% | 100.0% | 100.0% |
| not_done |     30 |    100.0% |  63.3% |  77.6% |
| better   |     30 |     93.5% |  96.7% |  95.1% |
| same     |     30 |     96.3% |  86.7% |  91.2% |
| worse    |     30 |     95.8% |  76.7% |  85.2% |
| unsure   |     30 |    100.0% |  90.0% |  94.7% |
| repeat   |     30 |    100.0% | 100.0% | 100.0% |
| pause    |     30 |     83.9% |  86.7% |  85.2% |
| urgent   |     30 |     88.2% | 100.0% |  93.8% |
| other    |     30 |     63.8% | 100.0% |  77.9% |

Confusion Matrix. Hàng là nhãn đúng, cột là nhãn máy chọn, `unclear` là nghe chưa rõ nên hỏi lại:

|          | confirm | deny | not_done | better | same | worse | unsure | repeat | pause | urgent | other | unclear |
| -------- | ------: | ---: | -------: | -----: | ---: | ----: | -----: | -----: | ----: | -----: | ----: | ------: |
| confirm  |      29 |    · |        · |      · |    · |     · |      · |      · |     1 |      · |     · |       · |
| deny     |       · |   30 |        · |      · |    · |     · |      · |      · |     · |      · |     · |       · |
| not_done |       1 |    · |       19 |      · |    1 |     · |      · |      · |     2 |      · |     7 |       · |
| better   |       · |    · |        · |     29 |    · |     1 |      · |      · |     · |      · |     · |       · |
| same     |       · |    · |        · |      1 |   26 |     · |      · |      · |     · |      · |     3 |       · |
| worse    |       · |    · |        · |      1 |    · |    23 |      · |      · |     2 |      · |     4 |       · |
| unsure   |       · |    · |        · |      · |    · |     · |     27 |      · |     · |      · |     3 |       · |
| repeat   |       · |    · |        · |      · |    · |     · |      · |     30 |     · |      · |     · |       · |
| pause    |       · |    · |        · |      · |    · |     · |      · |      · |    26 |      4 |     · |       · |
| urgent   |       · |    · |        · |      · |    · |     · |      · |      · |     · |     30 |     · |       · |
| other    |       · |    · |        · |      · |    · |     · |      · |      · |     · |      · |    30 |       · |

## Bộ luật hiện tại: Bộ thực địa, chữ VNPT nghe được

| Nhãn     | Số câu | Precision | Recall |    F1 |
| -------- | -----: | --------: | -----: | ----: |
| confirm  |     36 |     93.3% |  77.8% | 84.8% |
| deny     |     30 |     95.5% |  70.0% | 80.8% |
| not_done |     30 |     92.0% |  76.7% | 83.6% |
| better   |     24 |     94.7% |  75.0% | 83.7% |
| same     |     24 |     94.4% |  70.8% | 81.0% |
| unsure   |     18 |    100.0% |  77.8% | 87.5% |
| repeat   |     18 |     88.9% |  88.9% | 88.9% |
| pause    |     18 |    100.0% |  94.4% | 97.1% |
| urgent   |     60 |     93.7% |  98.3% | 95.9% |
| other    |     42 |     50.7% |  88.1% | 64.3% |

Confusion Matrix. Hàng là nhãn đúng, cột là nhãn máy chọn, `unclear` là nghe chưa rõ nên hỏi lại:

|          | confirm | deny | not_done | better | same | worse | unsure | repeat | pause | urgent | other | unclear |
| -------- | ------: | ---: | -------: | -----: | ---: | ----: | -----: | -----: | ----: | -----: | ----: | ------: |
| confirm  |      28 |    · |        · |      · |    · |     · |      · |      · |     · |      · |     8 |       · |
| deny     |       1 |   21 |        1 |      1 |    1 |     · |      · |      · |     · |      · |     4 |       1 |
| not_done |       · |    · |       23 |      · |    · |     · |      · |      · |     · |      · |     7 |       · |
| better   |       1 |    · |        · |     18 |    · |     · |      · |      · |     · |      · |     5 |       · |
| same     |       · |    1 |        1 |      · |   17 |     · |      · |      · |     · |      · |     5 |       · |
| unsure   |       · |    · |        · |      · |    · |     · |     14 |      1 |     · |      · |     3 |       · |
| repeat   |       · |    · |        · |      · |    · |     · |      · |     16 |     · |      · |     2 |       · |
| pause    |       · |    · |        · |      · |    · |     · |      · |      · |    17 |      · |     1 |       · |
| urgent   |       · |    · |        · |      · |    · |     · |      · |      · |     · |     59 |     1 |       · |
| other    |       · |    · |        · |      · |    · |     · |      · |      1 |     · |      4 |    37 |       · |

## TF-IDF + Logistic Regression: Bộ thực địa, chữ VNPT nghe được

| Nhãn     | Số câu | Precision | Recall |    F1 |
| -------- | -----: | --------: | -----: | ----: |
| confirm  |     36 |     94.7% | 100.0% | 97.3% |
| deny     |     30 |     93.3% |  93.3% | 93.3% |
| not_done |     30 |    100.0% |  90.0% | 94.7% |
| better   |     24 |    100.0% |  79.2% | 88.4% |
| same     |     24 |    100.0% |  95.8% | 97.9% |
| unsure   |     18 |    100.0% |  94.4% | 97.1% |
| repeat   |     18 |     85.0% |  94.4% | 89.5% |
| pause    |     18 |     90.0% | 100.0% | 94.7% |
| urgent   |     60 |     94.9% |  93.3% | 94.1% |
| other    |     42 |     88.6% |  92.9% | 90.7% |

Confusion Matrix. Hàng là nhãn đúng, cột là nhãn máy chọn, `unclear` là nghe chưa rõ nên hỏi lại:

|          | confirm | deny | not_done | better | same | worse | unsure | repeat | pause | urgent | other | unclear |
| -------- | ------: | ---: | -------: | -----: | ---: | ----: | -----: | -----: | ----: | -----: | ----: | ------: |
| confirm  |      36 |    · |        · |      · |    · |     · |      · |      · |     · |      · |     · |       · |
| deny     |       1 |   28 |        · |      · |    · |     · |      · |      · |     · |      · |     · |       1 |
| not_done |       · |    · |       27 |      · |    · |     · |      · |      · |     1 |      1 |     1 |       · |
| better   |       · |    1 |        · |     19 |    · |     2 |      · |      · |     1 |      1 |     · |       · |
| same     |       · |    1 |        · |      · |   23 |     · |      · |      · |     · |      · |     · |       · |
| unsure   |       1 |    · |        · |      · |    · |     · |     17 |      · |     · |      · |     · |       · |
| repeat   |       · |    · |        · |      · |    · |     · |      · |     17 |     · |      · |     1 |       · |
| pause    |       · |    · |        · |      · |    · |     · |      · |      · |    18 |      · |     · |       · |
| urgent   |       · |    · |        · |      · |    · |     · |      · |      1 |     · |     56 |     3 |       · |
| other    |       · |    · |        · |      · |    · |     · |      · |      2 |     · |      1 |    39 |       · |

## PhoBERT-base: Bộ thực địa, chữ VNPT nghe được

| Nhãn     | Số câu | Precision | Recall |    F1 |
| -------- | -----: | --------: | -----: | ----: |
| confirm  |     36 |     91.7% |  91.7% | 91.7% |
| deny     |     30 |     88.9% |  80.0% | 84.2% |
| not_done |     30 |     90.0% |  90.0% | 90.0% |
| better   |     24 |     95.2% |  83.3% | 88.9% |
| same     |     24 |     91.7% |  91.7% | 91.7% |
| unsure   |     18 |    100.0% |  77.8% | 87.5% |
| repeat   |     18 |     80.0% |  88.9% | 84.2% |
| pause    |     18 |     94.7% | 100.0% | 97.3% |
| urgent   |     60 |     95.2% |  98.3% | 96.7% |
| other    |     42 |     84.1% |  88.1% | 86.0% |

Confusion Matrix. Hàng là nhãn đúng, cột là nhãn máy chọn, `unclear` là nghe chưa rõ nên hỏi lại:

|          | confirm | deny | not_done | better | same | worse | unsure | repeat | pause | urgent | other | unclear |
| -------- | ------: | ---: | -------: | -----: | ---: | ----: | -----: | -----: | ----: | -----: | ----: | ------: |
| confirm  |      33 |    · |        1 |      · |    · |     · |      · |      · |     · |      · |     2 |       · |
| deny     |       1 |   24 |        · |      1 |    1 |     · |      · |      1 |     · |      · |     1 |       1 |
| not_done |       · |    · |       27 |      · |    · |     · |      · |      · |     1 |      · |     2 |       · |
| better   |       1 |    1 |        · |     20 |    1 |     1 |      · |      · |     · |      · |     · |       · |
| same     |       · |    1 |        1 |      · |   22 |     · |      · |      · |     · |      · |     · |       · |
| unsure   |       · |    · |        1 |      · |    · |     · |     14 |      2 |     · |      · |     1 |       · |
| repeat   |       · |    1 |        · |      · |    · |     1 |      · |     16 |     · |      · |     · |       · |
| pause    |       · |    · |        · |      · |    · |     · |      · |      · |    18 |      · |     · |       · |
| urgent   |       · |    · |        · |      · |    · |     · |      · |      · |     · |     59 |     1 |       · |
| other    |       1 |    · |        · |      · |    · |     · |      · |      1 |     · |      3 |    37 |       · |

## XLM-RoBERTa-base: Bộ thực địa, chữ VNPT nghe được

| Nhãn     | Số câu | Precision | Recall |    F1 |
| -------- | -----: | --------: | -----: | ----: |
| confirm  |     36 |     97.1% |  94.4% | 95.8% |
| deny     |     30 |     92.6% |  83.3% | 87.7% |
| not_done |     30 |     96.3% |  86.7% | 91.2% |
| better   |     24 |     95.2% |  83.3% | 88.9% |
| same     |     24 |     95.5% |  87.5% | 91.3% |
| unsure   |     18 |     94.1% |  88.9% | 91.4% |
| repeat   |     18 |     81.8% | 100.0% | 90.0% |
| pause    |     18 |     94.7% | 100.0% | 97.3% |
| urgent   |     60 |     90.8% |  98.3% | 94.4% |
| other    |     42 |     88.1% |  88.1% | 88.1% |

Confusion Matrix. Hàng là nhãn đúng, cột là nhãn máy chọn, `unclear` là nghe chưa rõ nên hỏi lại:

|          | confirm | deny | not_done | better | same | worse | unsure | repeat | pause | urgent | other | unclear |
| -------- | ------: | ---: | -------: | -----: | ---: | ----: | -----: | -----: | ----: | -----: | ----: | ------: |
| confirm  |      34 |    · |        · |      · |    · |     · |      · |      1 |     · |      · |     1 |       · |
| deny     |       1 |   25 |        · |      1 |    1 |     · |      · |      · |     · |      · |     1 |       1 |
| not_done |       · |    · |       26 |      · |    · |     · |      1 |      · |     · |      · |     3 |       · |
| better   |       · |    1 |        · |     20 |    · |     1 |      · |      · |     1 |      1 |     · |       · |
| same     |       · |    1 |        1 |      · |   21 |     1 |      · |      · |     · |      · |     · |       · |
| unsure   |       · |    · |        · |      · |    · |     · |     16 |      1 |     · |      1 |     · |       · |
| repeat   |       · |    · |        · |      · |    · |     · |      · |     18 |     · |      · |     · |       · |
| pause    |       · |    · |        · |      · |    · |     · |      · |      · |    18 |      · |     · |       · |
| urgent   |       · |    · |        · |      · |    · |     · |      · |      1 |     · |     59 |     · |       · |
| other    |       · |    · |        · |      · |    · |     · |      · |      1 |     · |      4 |    37 |       · |

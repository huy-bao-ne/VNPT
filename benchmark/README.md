# VNPT AI Benchmark

[← Về trang chính](../README.md)

So năm cách hiểu lời đáp của người bệnh trên cùng các câu: bộ luật đang dùng, VNPT SmartBot, VNPT GenAI, PhoBERT và XLM-RoBERTa. Xem [bảng kết quả đầy đủ](REPORT.md), [phân tích chi tiết](ANALYSIS.md) hoặc mở [comparison.csv](comparison.csv) bằng Excel.

**VNPT GenAI chưa được đo** vì tài khoản VNPT hiện chưa được cấp dịch vụ này. Lệnh đo đã sẵn, có khóa là chạy được. Bốn phương pháp còn lại đã đo đủ 930 câu.

## Mới nhất: SmartBot giai đoạn 36

SmartBot đã được huấn luyện lại ngày 02/01/2027. Trên 220 câu mới, Accuracy tăng từ 71,8% lên 86,4%. Trên 300 câu thực địa qua Speech to Text, Accuracy là 77,3%, giảm nhẹ từ 78,0%. [Số đo đầy đủ](../docs/AI-35-40.md). Câu nhiều thuốc, tiếng ồn và bộ 218 câu: [giai đoạn 41–46](../docs/AI-41-46.md). Các mục bên dưới giữ số của từng giai đoạn.

| Lệnh                                             | Việc                                    |
| ------------------------------------------------ | --------------------------------------- |
| `node benchmark/system.js`                       | Chấm cả hệ thống và khi mất VNPT        |
| `node --env-file=.env benchmark/smartbot-new.js` | Chấm SmartBot trên 220 câu mới          |
| `node benchmark/medication-500b.js`              | Chấm 500 tình huống tên thuốc           |
| `npm run monitor:smartbot`                       | Kiểm tra nhanh SmartBot có bị đổi không |

## Kết quả chính

Đo trên 300 câu thực địa đã qua VNPT Speech to Text, là bộ gần với cuộc gọi thật nhất:

| Phương pháp   |  Accuracy |  Macro F1 | Sót khẩn |    P95 |
| ------------- | --------: | --------: | -------: | -----: |
| Rule-based    |     84,3% |     85,5% |     0/60 | 3,4 ms |
| VNPT SmartBot |     78,0% |     84,7% |    10/60 | 255 ms |
| VNPT GenAI    |   Chưa đo |         — |        — |      — |
| PhoBERT       |     90,0% |     89,8% |     1/60 |  91 ms |
| XLM-RoBERTa   | **91,3%** | **91,6%** |     1/60 | 105 ms |

PhoBERT và XLM-RoBERTa gần như ngang nhau, khoảng tin cậy của chúng chồng lên nhau ở cả ba bộ. P95 của SmartBot gồm cả đường mạng, hai mô hình chạy trên CPU của máy này.

## Mục tiêu giai đoạn 16.5

SmartBot được huấn luyện thêm 1.000 câu đối chứng ngữ cảnh. **Ba trong sáu mục tiêu chưa đạt, riêng sót khẩn còn kém đi.**

| Chỉ số                                        | Bản 1.754 câu | Bản 2.754 câu | Mục tiêu |   Kết quả    |
| --------------------------------------------- | ------------: | ------------: | -------: | :----------: |
| Accuracy SmartBot, 300 câu qua Speech to Text |         72,0% |         78,0% |    ≥ 80% | **Chưa đạt** |
| Macro F1 SmartBot, cùng bộ                    |         78,8% |         84,7% |    ≥ 85% | **Chưa đạt** |
| SmartBot báo khẩn nhầm, cùng bộ               |        14/240 |         4/240 |  ≤ 7/240 |     Đạt      |
| SmartBot sót khẩn, cùng bộ                    |          5/60 |         10/60 |   ≤ 5/60 | **Chưa đạt** |
| Chuyển sai việc, 192 câu qua Speech to Text   |             3 |             1 |      ≤ 1 |     Đạt      |
| P95 SmartBot                                  |        331 ms |        255 ms | ≤ 350 ms |     Đạt      |

Bảng dưới đo cả hệ thống sau đúng một lượt nói, trên [120 câu ngữ cảnh](../datasets/context-120.js) và [300 câu độc lập](../datasets/holdout-300.js). Cả hai bộ được khóa trước khi chấm và chưa ai mở câu sai:

| Kết quả                                 | 120 câu, chữ | 120 câu, Speech to Text | 300 câu, chữ | 300 câu, Speech to Text |
| --------------------------------------- | -----------: | ----------------------: | -----------: | ----------------------: |
| Câu khẩn: mở ca khẩn ngay               |        30/30 |                   29/30 |        53/60 |                   41/58 |
| Câu khẩn: mở ca ưu tiên và hỏi lại ngay |            0 |                       1 |            3 |                       8 |
| Câu khẩn: chỉ mở ca ưu tiên             |            0 |                       0 |            3 |                       5 |
| Câu khẩn: chưa có ca, đang hỏi lại      |            0 |                       0 |            1 |                       4 |
| Câu khẩn: bỏ qua hẳn                    |            0 |                       0 |            0 |                       0 |
| Câu thường: mở ca khẩn nhầm             |         3/90 |                   11/90 |        0/240 |                   0/160 |
| Câu thường: mở ca ưu tiên và hỏi lại    |           25 |                      22 |            0 |                       0 |

- **300 câu độc lập là con số nên tin nhất.** Bộ này được viết và khóa sau khi huấn luyện xong. Qua Speech to Text mới có 218 câu vì hết hạn mức. Người viết cũng là người viết dữ liệu huấn luyện, nên vẫn cần câu do người thật nói.
- **“Đang hỏi lại” là chưa có ca ngay lúc đó.** Trợ lý đã hỏi thẳng có đang nguy hiểm không. Cuộc gọi dừng ở câu hỏi này thì hệ thống tự mở ca cho bác sĩ.
- **120 câu ngữ cảnh cố ý dễ nhầm**: phủ định, chuyện cũ, người khác, giả định. Trước khi sửa mã, câu thường bị mở ca khẩn nhầm 28/90 ở câu chữ và 34/90 qua Speech to Text. Đổi lại, số câu phải mở ca ưu tiên rồi hỏi lại tăng từ 12 lên 25 và từ 13 lên 22.
- **SmartBot sót khẩn nhiều hơn nhưng cả hệ thống không sót thêm trên bộ thực địa.** Luật khẩn chạy trước, nên 60/60 câu khẩn qua Speech to Text vẫn mở ca khẩn ngay.

## Mục tiêu giai đoạn 16.4

Gồm luật khẩn mới, lớp đoán lời nghe nhầm, lớp kiểm nhãn và SmartBot huấn luyện thêm 1.200 câu. Cột trước là commit `d4b68b4`, cột nay là mã và SmartBot của giai đoạn 16.5. **Hai trong sáu mục tiêu chưa đạt.**

| Chỉ số                                        |  Trước |    Nay | Mục tiêu |   Kết quả    |
| --------------------------------------------- | -----: | -----: | -------: | :----------: |
| Accuracy SmartBot, 300 câu qua Speech to Text |  61,7% |  78,0% |    ≥ 80% | **Chưa đạt** |
| Macro F1 SmartBot, cùng bộ                    |  73,7% |  84,7% |    ≥ 85% | **Chưa đạt** |
| Nhận ra câu khẩn, 192 câu qua Speech to Text  |  30/36 |  35/36 |    ≥ 97% |     Đạt      |
| Dùng thẳng nhãn mà sai, cùng bộ               |      2 |      0 |        0 |     Đạt      |
| Chuyển sai việc, cùng bộ                      |      4 |      1 |      ≤ 1 |     Đạt      |
| P95 SmartBot                                  | 263 ms | 255 ms | ≤ 350 ms |     Đạt      |

Ba dòng về 192 câu không còn khách quan, vì câu sai của bộ này đã được mở ra để sửa. Bộ khóa của giai đoạn này là [150 câu](../datasets/urgent-150.js) gồm 90 câu khẩn, viết trước khi sửa:

| 150 câu khóa                            | Câu chữ, trước → nay | Qua Speech to Text, trước → nay |
| --------------------------------------- | -------------------: | ------------------------------: |
| Câu khẩn: mở ca khẩn ngay               |        65 → 88 (/90) |                   60 → 72 (/90) |
| Câu khẩn: mở ca ưu tiên và hỏi lại ngay |                0 → 2 |                          0 → 10 |
| Câu khẩn: chỉ mở ca ưu tiên             |               19 → 0 |                          23 → 8 |
| Câu khẩn: chưa có ca nào                |                6 → 0 |                           7 → 0 |
| Câu thường: mở ca khẩn nhầm             |          9 → 2 (/60) |                    11 → 5 (/60) |
| Câu thường: mở ca ưu tiên và hỏi lại    |                0 → 3 |                           0 → 7 |

- **Chỉ SmartBot cho là khẩn thì mở ca ưu tiên rồi hỏi lại một câu.** Người bệnh xác nhận, hoặc im lặng sau câu hỏi, thì ca lên mức khẩn. Trả lời “không” thì cuộc gọi đi tiếp, ca vẫn còn cho bác sĩ. Luật thấy dấu hiệu khẩn thì vẫn báo khẩn ngay, không hỏi.
- **Với lời mới qua Speech to Text, 80% câu khẩn mở ca khẩn ngay lượt đầu, chưa phải 97%.** 18 câu còn lại mở ca ưu tiên, 10 câu trong đó được hỏi lại ngay. Không câu nào thiếu ca.
- Tổng số của bộ khóa đã được xem vài lần trong lúc vẫn còn sửa luật, nên bộ này không còn hoàn toàn khách quan. Chưa ai mở câu sai của nó.
- Bộ khóa và bộ tìm lỗi do cùng một người viết, đọc bằng giọng máy, nên vẫn có thể đẹp hơn thực tế.

## Mục tiêu giai đoạn 16.3

Đây là mục tiêu kiểm thử nội bộ, chưa phải tiêu chuẩn xác nhận an toàn lâm sàng. Đo cả đường xử lý: chuẩn hóa, bộ luật, SmartBot và lớp kiểm nhãn. Cột trước là commit `5ba63b7`, cột nay là mã hiện tại.

| Chỉ số                          | Bộ thực địa qua STT, trước → nay | Mục tiêu | Kết quả | 192 câu qua STT, trước → nay |
| ------------------------------- | -------------------------------: | -------: | :-----: | ---------------------------: |
| Sót câu khẩn                    |                      1 → 0 (/60) |        0 |   Đạt   |                  8 → 1 (/36) |
| Dùng thẳng nhãn SmartBot mà sai |                            2 → 0 |        0 |   Đạt   |                        3 → 0 |
| SmartBot báo khẩn nhầm thêm     |                            1 → 0 |        0 |   Đạt   |                        0 → 0 |
| Dùng thẳng nhãn và đúng         |                            4 → 4 |      ≥ 4 |   Đạt   |                        8 → 9 |

- **Hai bộ này đẹp lên là đương nhiên**, vì câu sai đã được mở ra để sửa: bốn câu TD-016, TD-150, TD-216, TD-278 của bộ thực địa, hai câu YD-207, YD-209 của bộ ý định, và 192 câu ở giai đoạn 16.4. Muốn biết khả năng thật thì xem 300 câu độc lập ở giai đoạn 16.5.
- Lúc [192 câu](../datasets/fresh-192.js) còn khóa, đo tại commit `d4b68b4`, máy sót 6/36 câu khẩn qua Speech to Text và 3/36 trên câu chữ.

## SmartBot qua các lần huấn luyện

| Chỉ số, trên bộ qua Speech to Text | Trước 16.2 |   16.3 |   16.4 |   16.5 |
| ---------------------------------- | ---------: | -----: | -----: | -----: |
| Ý định trên console                |         16 |     23 |     23 |     23 |
| Câu huấn luyện trên console        |        344 |    554 |  1.754 |  2.754 |
| Accuracy                           |      22,0% |  61,7% |  72,0% |  78,0% |
| Macro F1                           |      16,2% |  73,7% |  78,8% |  84,7% |
| Bỏ sót câu khẩn                    |      18/60 |  22/60 |   5/60 |  10/60 |
| Báo khẩn nhầm                      |     12/240 |  8/240 | 14/240 |  4/240 |
| Không trả về nhãn (cả 930 câu)     |        518 |    294 |    165 |    164 |
| P95                                |     294 ms | 263 ms | 331 ms | 255 ms |

- **Lần 16.5, Accuracy tăng ở cả bảy bộ câu đo được hai lần.** Lời kể không liên quan được nhận ra tốt hơn hẳn, F1 từ 35,7% lên 72,5%. Đổi lại, sót khẩn tăng.
- **Lỗi còn lại chủ yếu là không có nhãn**: 44 trong 66 câu sai qua Speech to Text.
- **Kiểm tra trùng câu** · 2.754 câu huấn luyện không trùng nhau. Hai câu mới trùng chữ mà Speech to Text nghe được ở bộ thực địa, nên 2/300 câu của bộ đó không còn lạ với SmartBot. Các bộ đánh giá khác trong [smartbot-check.json](../datasets/smartbot-check.json) không trùng câu nào. Bộ cũ `voice-test-300` không nằm trong lần kiểm tra này và từng có một câu gần giống.
- SmartBot không nhận được câu hỏi đi trước. Bỏ câu hỏi với mọi phương pháp thì SmartBot vẫn thấp nhất: 83,7% so với 94,0% của bộ luật.

## Nên dùng kết quả này thế nào

Cuộc gọi đang chạy theo mục 1, 2 và 4. Mục 3 vẫn là đề xuất.

1. **Giữ bộ luật đi trước và giữ quyền báo khẩn.** Luật trả lời trong khoảng 1 đến 7 ms. SmartBot sót 10/60 và báo nhầm 4/240 nên không thay được luật. Nhãn khẩn của SmartBot chỉ mở ca ưu tiên và một câu hỏi lại, không tự báo khẩn và không gỡ được cảnh báo.
2. **Không gọi mọi dịch vụ cho mỗi lượt.** Luật chỉ chưa hiểu 24,0% số câu thực địa qua Speech to Text. Chỉ những lượt này mới cần hỏi thêm.
3. **PhoBERT hoặc XLM-RoBERTa là ứng viên để hỏi thêm**, vẫn ở Shadow Mode. Ghép với luật thì đúng tăng từ 84,3% lên 90,7 và 91,3%, phải hỏi lại giảm từ 11,7% xuống khoảng 2%. Đổi lại, hiểu sai tăng từ 4,0% lên 7,3 và 7,0%, nên chưa đủ an toàn để tự trả lời.
4. **SmartBot chỉ được hỏi khi luật chưa hiểu, và nhãn phải qua kiểm tra.** Với 300 câu thực địa qua Speech to Text, máy hỏi 63 lượt và có nhãn ở 35 lượt: 17 lượt hỏi người bệnh xác nhận, 4 lượt dùng thẳng và đều đúng, 11 lượt chuyển việc khác (2 lượt chuyển sai), 1 lượt nghi khẩn nhầm nên hỏi lại, còn lại là ý định cũ như hỏi lịch khám hoặc bị bỏ. Trên 150 câu khóa qua Speech to Text, SmartBot chỉ ra thêm 9 câu khẩn mà luật bỏ sót, những câu này mở ca ưu tiên rồi hỏi lại. Mỗi lượt hỏi chờ thêm khoảng 0,2 đến 0,3 giây.

## Chạy

```sh
npm run benchmark:local      # bộ luật, PhoBERT, XLM-RoBERTa trên máy này
npm run benchmark:smartbot   # gọi SmartBot thật trên 930 câu và bốn bộ khóa
npm run benchmark:genai      # gọi GenAI thật, tối đa 827 lượt
npm run benchmark:compare    # chấm điểm, ghi REPORT.md, không gọi dịch vụ
npm run benchmark:analysis   # ghi ANALYSIS.md theo nhãn, vùng miền và loại lỗi
npm run benchmark:context    # chấm phần hiểu ngữ cảnh trên 120 câu
npm run benchmark:load       # thử tải với VNPT mô phỏng, không tốn hạn mức
npm run benchmark:agents     # 150 kịch bản nhiều Agent, SmartBot mô phỏng
npm run benchmark:medication # đối chiếu tên thuốc trên 500 câu khóa
```

- **Tiến độ được lưu sau từng câu** vào `results/`. Chạy lại lệnh thì câu đã xong không bị gọi lại.
- **Hết hạn mức, khóa sai hoặc hết hạn** thì lệnh dừng ngay. Có hạn mức mới thì chạy lại đúng lệnh đó. Câu lỗi mạng được thử ba lần rồi đo lại ở lần chạy sau.
- `-- --limit=20` chỉ đo 20 câu. `-- --fresh` bỏ kết quả cũ và đo lại từ đầu, có tốn hạn mức.
- Khi được cấp GenAI, `benchmark:genai` cần `VNPT_GENAI_URL`, `VNPT_GENAI_TOKEN_ID`, `VNPT_GENAI_TOKEN_KEY` và `VNPT_GENAI_ACCESS_TOKEN` trong `.env`.
- `benchmark:local` tự bật [AI Service](../ai-service/README.md) nếu đã cài và có trọng số.

## Cách chấm

- **Ba bộ câu:** 330 câu kiểm tra ý định, 300 câu thực địa dạng chữ, và 300 câu đó sau khi giọng máy VNPT đọc trong tiếng ồn giả lập rồi qua Speech to Text. Tất cả là câu tự viết, không lấy từ người bệnh. Câu gửi đi vẫn được che số điện thoại và địa chỉ.
- **Bộ câu mới 16.3:** [192 câu](../datasets/fresh-192.js) ba miền, chỉ chấm bộ luật và SmartBot. SmartBot trong cuộc gọi nhận câu đã chuẩn hóa, nên câu nào bị sửa chữ được đo thêm một lần.
- **Bộ câu khẩn 16.4:** [150 câu](../datasets/urgent-150.js), thay cho 192 câu trên.
- **Hai bộ 16.5:** [120 câu ngữ cảnh](../datasets/context-120.js) chỉ chấm khẩn hay không khẩn, [300 câu độc lập](../datasets/holdout-300.js) chấm đủ 11 nhãn.
- **Cùng 11 nhãn.** Cách quy ý định SmartBot về nhãn được chốt trước khi đo, trong [build-dataset.js](../ml/build-dataset.js). Ví dụ `emergency` và `unresponsive` là khẩn, còn `stable` là nội dung khác vì câu mẫu trên console gồm cả “vẫn khỏe” lẫn “vẫn như trước”.
- **Không có kết quả vẫn tính là sai** trong Accuracy chung, và được đếm riêng trong báo cáo. Nhãn dịch vụ không hỗ trợ cũng tách riêng.
- Tệp kết quả chỉ có mã câu và nhãn, không có câu nói. Không xem câu sai của các bộ này để sửa luật, thêm mẫu câu hay đổi lời dẫn GenAI. Ngoại lệ là sáu câu nêu ở mục 16.3, và 192 câu mới đã được mở ra ở giai đoạn 16.4.

## Giới hạn

- Chưa có giọng người thật. Bộ câu và bộ luật do cùng một nhóm viết, câu huấn luyện và 330 câu kiểm tra cùng một nguồn, nên điểm có thể cao hơn thực tế.
- SmartBot được đo một ngày, hai câu cùng lúc. Độ trễ giờ khác có thể khác.

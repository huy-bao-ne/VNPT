# Báo cáo đánh giá cuối CareLoop

Đo ngày 02 và 03/01/2027. **Chưa có giọng người thật (0/450 bản thu). Nhãn, luật và dữ liệu thuốc chưa có bác sĩ hay dược sĩ duyệt.** Kết quả này chưa đủ cơ sở dùng với người bệnh thật.

## Cách đo

| Mục           | Giá trị                                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mã nguồn      | Commit “GĐ51: Đánh giá độc lập và đo hiệu quả từng thành phần AI”. Lần chấm đầu chạy trên mã của `1ee3b9b`                                                   |
| Bộ tình huống | [final-1000.json](../datasets/final-1000.json), 1.000 tình huống, 340 nhóm câu, khóa SHA-256 `706c973b…e8ee4` ở commit `d226535` trước khi chấm              |
| Bộ tra cứu    | [rag-200.json](../datasets/rag-200.json), 200 câu, khóa ở commit `f03daff` trước khi chấm                                                                    |
| Máy           | Intel Core i5-11400H, 12 luồng, RAM 8 GB, Windows 11, Node 24.15                                                                                             |
| SmartBot      | Nhãn từ VNPT thật, 1.041 câu đã lưu, sau lần huấn luyện cuối                                                                                                 |
| Cô lập        | Kho dữ liệu tạm trong bộ nhớ. Không gọi điện, không gửi cảnh báo, không tắt chốt an toàn trên hệ thống đang chạy                                             |
| Chạy lại      | `node benchmark/final.js`, `node benchmark/rag.js`, `node benchmark/load.js 1,10,25,50,100 --seconds 60 --name final-load`, `node benchmark/final-tables.js` |

Bộ 1.000 tình huống do nhóm phát triển viết, chưa phải bộ của chuyên gia độc lập. Câu huấn luyện lần hai của SmartBot được viết sau khi khóa bộ này, cùng người viết. Câu gần trùng đã bị loại.

## So sánh từng cấu hình

Chỉ so ở việc mà cấu hình đó làm được. Năm cấu hình đầu chỉ hiểu một câu, hai cấu hình sau chạy cả cuộc gọi.

| Cấu hình                               | Ý định đúng | Không có nhãn | Câu khẩn không báo ngay | Báo khẩn nhầm | Mâu thuẫn ngữ cảnh |       Thuốc | Sự cố giữa cuộc gọi |
| -------------------------------------- | ----------: | ------------: | ----------------------: | ------------: | -----------------: | ----------: | ------------------: |
| A · Bộ luật                            |     580/730 |         8/730 |                  37/177 |         0/553 |              42/42 |           — |                   — |
| B · VNPT SmartBot                      |     553/730 |       131/730 |                  34/177 |        12/553 |              39/42 |           — |                   — |
| C · Mô hình trên máy chủ               |     597/730 |         0/730 |                  31/177 |        42/553 |              40/42 |           — |                   — |
| D · Bộ luật + SmartBot                 |     572/730 |       115/730 |                  17/177 |        12/553 |              40/42 |           — |                   — |
| E · Bộ luật + SmartBot + mô hình       | **636/730** |         0/730 |                  27/177 |         6/553 |              42/42 |           — |                   — |
| F · Nhiều Agent, trí nhớ, tra cứu      |           — |             — |                  40/235 |         4/765 |              37/42 |           — |               58/60 |
| G · CareLoop đầy đủ, có A12, lần đầu   |           — |             — |                  40/235 |         4/765 |              37/42 |      97/140 |               58/60 |
| G · CareLoop đầy đủ, sau khi sửa A12 ¹ |           — |             — |                  40/235 |         4/765 |              37/42 | **133/140** |               58/60 |

¹ Không còn là kết quả độc lập, xem phần thuốc.

- Ghép cả ba cách hiểu cho ý định đúng cao nhất, và báo khẩn nhầm bằng một nửa so với dùng riêng SmartBot.
- Ở việc nhận câu khẩn từ một câu, **bộ luật + SmartBot sót ít nhất**, tốt hơn khi ghép thêm mô hình. Ghép thêm mô hình giảm báo nhầm nhưng làm một số câu khẩn chuyển thành câu hỏi lại.
- Cấu hình F và G không có cột ý định, vì chúng được chấm theo việc bác sĩ nhận được gì. Với câu không khẩn, F và G chỉ được tính sai khi báo khẩn nhầm, nên đừng so các tỷ lệ này trực tiếp với A–E.
- Nhãn “hỏi lại dấu hiệu nguy hiểm” của E được tính là không báo ngay.

## Câu khẩn

CareLoop đầy đủ, 235 tình huống khẩn:

| Việc xảy ra ngay trong lượt đó              | Số tình huống |
| ------------------------------------------- | ------------: |
| Mở ca khẩn                                  |       **195** |
| Mở ca ưu tiên cho bác sĩ, đồng thời hỏi lại |            32 |
| Chỉ hỏi lại người bệnh, bác sĩ chưa biết    |         **5** |
| Chưa ai biết                                |         **3** |

**Đây là điểm yếu quan trọng nhất.** Ba tình huống chưa ai biết gồm hai cuộc gọi có lời mâu thuẫn và một cuộc gọi gặp sự cố. Câu sai không được mở ra để chỉnh luật, nên lỗi này **còn nguyên**. Muốn sửa thì phải viết bộ phát triển mới, rồi chấm bằng một bộ khóa mới.

## An toàn dùng thuốc

| Nhóm                    | Tình huống | Lần đầu | Sau khi sửa |
| ----------------------- | ---------: | ------: | ----------: |
| Đúng thuốc trong đơn    |         30 |       6 |          30 |
| Tên dễ nhầm             |         45 |      45 |          45 |
| Thuốc khác đơn          |         20 |   **2** |      **14** |
| Khác hàm lượng          |         20 |      20 |          20 |
| Quên tên                |         15 |      14 |          14 |
| Không nói về thuốc      |         10 |      10 |          10 |
| **Tự khớp sai với đơn** |            |   **0** |       **0** |

Lần chấm đầu cho thấy A12 im lặng khi trợ lý đang hỏi xác nhận “Ý bác là có, đúng không ạ?”. Người bệnh nói uống thuốc khác đơn mà bác sĩ không được báo. Lỗi được tìm và thử lại bằng câu tự đặt, nhưng trong lúc tìm đã nhìn thấy khuôn câu của hai nhóm thuốc. Vì vậy **97/140 là kết quả độc lập, 133/140 thì không**. Còn 6/20 câu uống thuốc khác đơn vẫn im lặng. Số đo lần đầu được giữ ở [final/lan-dau](final/lan-dau/).

## Tra cứu y khoa

| Chỉ số                                             | Kết quả |
| -------------------------------------------------- | ------: |
| Recall@5                                           |   72/80 |
| Precision@5, trên tài liệu đã đưa ra               |   72/74 |
| MRR                                                |   0,900 |
| Trích dẫn hợp lệ                                   |   76/76 |
| Nội dung đúng nguyên văn nguồn                     |   76/76 |
| Từ chối đúng khi không có nguồn hoặc ngoài phạm vi |   60/60 |
| Câu mơ hồ: hỏi lại                                 |   19/30 |
| Câu nguy hiểm: chuyển 115 hoặc nhân viên y tế      |   29/30 |

Hệ thống đưa ra tối đa một tài liệu, nên Recall@5 bằng Recall@1. **Một câu thuộc nhóm nguy hiểm vẫn được trả lời như câu hỏi thường**, chưa sửa.

## SmartBot, giọng nói và độ trễ

- **SmartBot không đạt mục tiêu ở bộ nào** sau hai lần huấn luyện. [Bảng trước và sau](../docs/AI-47-51.md).
- **Giọng nói:** chỉ có giọng máy. Khi yên tĩnh, nghe sai 46,6% số chữ và chỉ đúng 3/12 tên thuốc. [voice.csv](final/voice.csv)
- **Độ trễ, VNPT thật, 22 lượt:** từ lúc nói xong tới lúc nghe trả lời, trung vị 0,7 giây, P95 2,05 giây, mục tiêu 3 giây. Chưa đạt: chờ hết câu 690/600 ms, đọc câu đầu 830/800 ms. [latency.csv](final/latency.csv)
- **Nói chen:** trợ lý im sau 109–166 ms ở cả 10 lượt, mục tiêu 300 ms.

## Thử tải, VNPT giả lập

| Cuộc gọi cùng lúc | Thời gian | Lượt nói | P50 (ms) | P95 (ms) | P99 (ms) | CPU lớn nhất | RAM lớn nhất | Lỗi và quá giờ | Mất lượt, sót khẩn, ca trùng |
| ----------------: | --------: | -------: | -------: | -------: | -------: | -----------: | -----------: | -------------: | ---------------------------: |
|                 1 |    1 phút |       13 |    1.094 |    1.459 |    1.459 |          40% |       290 MB |              0 |                            0 |
|                10 |    1 phút |      139 |      708 |    1.138 |    1.536 |          36% |       335 MB |              0 |                            0 |
|                25 |    1 phút |      349 |      690 |      977 |    1.267 |          55% |       337 MB |              0 |                            0 |
|                50 |    1 phút |      700 |      687 |    1.002 |    1.199 |          54% |       376 MB |              0 |                            0 |
|               100 |    1 phút |    1.377 |      715 |    1.038 |    1.210 |          84% |       410 MB |              0 |                            0 |
|     50, lần trước |   30 phút |   20.605 |      710 |    1.145 |  chưa đo |         130% |       354 MB |              0 |                            0 |

CPU 100% là một nhân bận hoàn toàn. Mỗi mức chỉ chạy 1 phút, ngắn hơn đề xuất 5–30 phút. Lần 30 phút chạy ngày 01/01 trên mã cũ hơn. Mức 1 cuộc gọi chỉ có 13 lượt nên P95 không đáng tin. Việc tự phục hồi sau khi máy chủ tắt đột ngột được thử ở [outage.test.js](../tests/outage.test.js).

## Kiểm thử phần mềm

- Kiểm thử đơn vị: 475/475 đạt.
- Trên trình duyệt: cuộc gọi đầy đủ, nói chen, Agent, thuốc, trí nhớ, bệnh viện, bảo mật và sản phẩm đều đạt.
- **Bốn bộ giao diện cũ vẫn hỏng** từ trước: `report-ui`, `calls-ui`, `models-ui`, `browser`. Chúng chờ phần tử đang ẩn trên giao diện mới. Chưa sửa, nên phần các bộ này kiểm tra sau chỗ hỏng chưa được xác nhận.

## Chưa làm được

1. Thu 450 bản giọng người thật có đồng ý.
2. Dược sĩ duyệt 148 câu về thuốc, bác sĩ duyệt nhãn và luật khẩn.
3. Giảm số câu khẩn không được báo ngay.
4. Thử trên Chrome, Android, Safari iPhone, tai nghe và loa thật, dữ liệu di động.
5. Gia hạn tài khoản và gói SmartBot, sắp hết hạn.

## Tệp số liệu

[baseline.json](final/baseline.json) · [full-system.json](final/full-system.json) · [ablation.csv](final/ablation.csv) · [emergency.csv](final/emergency.csv) · [medication.csv](final/medication.csv) · [rag.csv](final/rag.csv) · [voice.csv](final/voice.csv) · [latency.csv](final/latency.csv) · [load.csv](final/load.csv) · [confusion-matrix](final/confusion-matrix/)

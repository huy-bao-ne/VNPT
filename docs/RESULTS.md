# Kiểm thử và kết quả đo

[← Về trang chính](../README.md)

## Lệnh kiểm thử

Chạy tại thư mục gốc. Các lệnh trong bảng dùng cú pháp npm phổ biến trên Linux và macOS. Trên Windows có thể dùng `npm.cmd`.

| Lệnh                         | Phạm vi                                                                                                                                                        |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                   | Chạy bộ kiểm thử tự động cho nghiệp vụ và tích hợp.                                                                                                            |
| `npm run test:eval`          | Đánh giá các kịch bản trên bộ dữ liệu mẫu.                                                                                                                     |
| `npm run test:ui`            | Kiểm tra giao diện bằng Playwright. Đặt `BROWSER_PATH` nếu cần chỉ định trình duyệt.                                                                           |
| `npm run test:calls`         | Chạy bảy tình huống mất liên lạc trên trình duyệt với micro giả lập. Nên chạy riêng, vì kịch bản đo thời gian thật nên máy bận sẽ báo lỗi.                     |
| `npm run test:models`        | Mở tab So sánh mô hình với mô hình giả, rồi tắt dịch vụ. Kiểm tra cả quyền của bác sĩ và quản trị viên.                                                        |
| `npm run test:models:live`   | Đo PhoBERT và XLM-R bằng trọng số thật, rồi tắt dịch vụ giữa cuộc gọi. Cần [AI Service](../ai-service/README.md).                                              |
| `npm run test:agents`        | Mở trang Giám sát Multi-Agent với GenAI và mô hình giả: đèn trực tiếp, hết hạn mức, câu khẩn, phát lại, mất kết nối cơ sở dữ liệu rồi lưu lại, khổ điện thoại. |
| `npm run test:memory`        | Gọi cuộc thứ ba trong demo ba ngày, rồi xem nguồn và sửa trí nhớ ở cổng bác sĩ.                                                                                |
| `npm run test:report`        | Đi hết quy trình báo cáo trên trình duyệt với dịch vụ GenAI giả lập. Thêm `-- --no-genai` để thử câu mẫu.                                                      |
| `npm run test:e2e`           | Chạy bảy kịch bản xuyên suốt cả ba cổng bằng micro giả lập và VNPT giả.                                                                                        |
| `npm run test:e2e:repeat`    | Chạy bảy kịch bản 10 lần liên tiếp, dừng ở lần lỗi đầu tiên.                                                                                                   |
| `npm run test:e2e:live`      | Chạy lại bảy kịch bản đó với VNPT thật theo `.env` và in độ trễ. Có dùng hạn mức.                                                                              |
| `npm run test:pace`          | Bốn điện thoại gọi cùng lúc trong khi bác sĩ tạo báo cáo, rồi in độ trễ từng công đoạn.                                                                        |
| `npm run test:pace:live`     | Đo lại như trên với VNPT thật. Có dùng hạn mức.                                                                                                                |
| `npm run test:barge`         | Người bệnh nói chen khi trợ lý đang đọc, với sáu kiểu phòng và tiếng loa vọng vào micro. Thêm `:live` để dùng VNPT thật.                                       |
| `npm run voice:score`        | Chấm khả năng nghe hiểu trên [bộ 300 câu thực địa](../datasets/README.md#bộ-300-câu-thực-địa). Có dùng API thật.                                               |
| `npm run test:load`          | Đo tải ứng dụng cục bộ trong môi trường thử riêng.                                                                                                             |
| `npm run test:smartbot`      | Gửi bộ câu thử tới SmartBot bằng khóa trong `.env`. Có dùng API thật.                                                                                          |
| `npm run benchmark:smartbot` | Đo SmartBot thật trên 930 câu và 192 câu mới, chạy tiếp được khi hết hạn mức. Các lệnh còn lại ở [VNPT AI Benchmark](../benchmark/README.md).                  |
| `npm run test:vnpt`          | Thử chuỗi tổng hợp giọng, nhận dạng và nhận diện ý định qua VNPT. Có dùng API thật.                                                                            |

## Đọc kết quả đúng phạm vi

- **Dữ liệu huấn luyện** · [Bộ cục bộ](../datasets/smartbot-intents.json) gồm 49 câu thuộc 7 ý định. [Bản xuất SmartBot](../datasets/smartbot-console.json) gồm 344 câu thuộc 16 ý định. Từ giai đoạn 16.4, console có 1.754 câu thuộc 23 ý định: [554 câu cũ](../datasets/smartbot-console-23.json) và [1.200 câu mới](../datasets/smartbot-train.json). Không dùng bộ nhỏ để ghi đè cấu hình trên console.
- **Nhận diện ý định** · Trong lần đo ghi tại [báo cáo đối chiếu](../CARELOOP-REVIEW.md), 12/16 câu chính trả đúng nhãn. Bốn câu thiếu nhãn được ghi riêng. Đây là kết quả trên bộ câu thử nhỏ, chưa đủ để suy rộng cho cuộc gọi thực tế.
- **Độ trễ cuộc gọi với VNPT thật** · Đo ngày 01/01/2027 trên một máy, bốn cuộc gọi cùng lúc, 20 lượt nói, trong khi bác sĩ tạo 9 báo cáo. Người nói là giọng đọc VNPT. Cột cuối là lần đo trước khi tối ưu, chỉ có 5 lượt và dùng bộ câu khác, nên chỉ để tham khảo.

  | Công đoạn                            |               Mục tiêu | Trung vị |      P95 | Trước: trung vị / P95 |
  | ------------------------------------ | ---------------------: | -------: | -------: | --------------------: |
  | Nhận diện giọng nói                  |                 800 ms |   204 ms |   602 ms |          324 / 567 ms |
  | AI xử lý hội thoại                   |               1.000 ms |   0,3 ms | 1.471 ms |        1,1 / 1.399 ms |
  | Tạo giọng đọc câu đầu                |                 800 ms |     0 ms |   804 ms |        289 / 1.924 ms |
  | Từ lúc nói xong tới lúc nghe trả lời | 1.500 ms, P95 3.000 ms |   646 ms | 1.667 ms |      1.643 / 4.845 ms |

  Tổng thời gian đạt mục tiêu. AI còn vượt mục tiêu ở những lượt phải hỏi SmartBot. Giọng đọc gần 0 ms vì câu dùng chung đã đọc sẵn, câu mới vẫn mất từ 0,5 giây.

- **Nói chen** · Với VNPT thật, người bệnh giả nói chen 5 lần trong 5 kiểu phòng: trợ lý im sau 83 đến 145 ms, cả 5 lần nghe đúng và xử lý đúng. Phát lại giọng VNPT đã lưu qua bộ nhận nói chen, trong phòng có loa vọng vừa phải, máy bỏ sót 1/465 lần, và 7.400 lượt chỉ có tiếng loa không lần nào nhầm là người bệnh. Khi loa vọng vào micro to gần bằng tiếng người bệnh, máy còn bỏ sót khoảng 12% và có lần im chậm hơn 300 ms, lúc đó dùng nút **Dừng đọc để tôi nói**. Chưa thử với loa, micro và người thật. Tivi có lời nói ở gần micro vẫn có thể bị nhận là người bệnh.

- **Nghe hiểu lời đáp ngắn** · Đo trên [bộ kiểm tra độc lập](../datasets/README.md#bộ-kiểm-tra-độc-lập-và-bộ-cải-thiện), không dùng bộ này để sửa luật.

  | Chỉ số                | Mục tiêu | Trên câu chữ | Qua VNPT Speech to Text |
  | --------------------- | -------: | -----------: | ----------------------: |
  | Hiểu đúng câu ngắn    |      97% |        98,5% |               **90,2%** |
  | Miền Bắc              |      95% |        98,5% |                   95,6% |
  | Miền Trung            |      95% |        98,5% |               **80,9%** |
  | Miền Nam              |      95% |        98,5% |               **94,1%** |
  | Nhầm “có” với “không” |        0 |            0 |                       0 |
  | Bỏ sót dấu hiệu khẩn  |        0 |         0/60 |                **3/60** |

  Cột cuối dùng giọng máy VNPT và tiếng ồn giả lập, đã chấm đủ 300 câu, và **chưa đạt** mục tiêu. Chưa có giọng người thật. Phần lớn lỗi còn lại do Speech to Text nghe sai tiếng miền Trung, ví dụ “nỏ uống” (chưa uống) thành “đã uống”. Micro cách miệng 20 cm đạt 97,2%, từ 60 cm trở ra còn khoảng 86%. Cả ba câu khẩn bị sót đều ở miền Nam. Câu chữ và bộ luật do cùng một nhóm viết nên điểm trên câu chữ có thể cao hơn thực tế.

  Lời đáp dưới 4 giây được nghe hai lần cùng lúc, hai lần trái nghĩa nhau thì trợ lý hỏi lại chứ không đoán. Cách này dùng gấp đôi lượt gọi Speech to Text. Đo lại với VNPT thật sau thay đổi này, bốn cuộc gọi cùng lúc, 19 lượt nói: trung vị 750 ms, P95 2.342 ms, vẫn đạt mục tiêu.

- **Ai đang bị trong câu khẩn** · Trợ lý phân biệt “Con tôi bảo tôi bị méo miệng” với “Vợ tôi đang đau ngực”. Cả hai đều báo khẩn, câu sau mở ca ghi rõ **Báo thay vợ** và không đưa vào nguy cơ hay trí nhớ của người bệnh. Chưa rõ người đó có đang bị không thì trợ lý hỏi lại. Đo trên [bộ thực địa](../datasets/README.md#bộ-300-câu-thực-địa), viết riêng và khóa trước khi chấm, chỉ tính câu chữ:

  | Chỉ số                | Mục tiêu | Lần đo đầu |  Hiện tại |
  | --------------------- | -------: | ---------: | --------: |
  | Sót câu khẩn          |        0 |       6/60 |  **0/60** |
  | Báo khẩn nhầm         |        0 |      5/240 | **2/240** |
  | Hiểu đúng câu ngắn    |      97% |      89,4% | **91,9%** |
  | Nhầm “có” với “không” |        0 |          1 |     **0** |

  Cũng bộ này khi giọng máy VNPT đọc trong tiếng ồn giả lập rồi qua Speech to Text thì **còn thấp hơn nhiều**:

  | Chỉ số                | Mục tiêu | Lần đo đầu |  Hiện tại |
  | --------------------- | -------: | ---------: | --------: |
  | Hiểu đúng câu ngắn    |      97% |      75,8% | **78,3%** |
  | Miền Bắc              |      95% |      77,3% | **81,8%** |
  | Miền Trung            |      95% |      71,2% | **72,7%** |
  | Miền Nam              |      95% |      78,8% | **80,3%** |
  | Nhầm “có” với “không” |        0 |          4 |     **1** |
  | Sót câu khẩn          |        0 |       2/60 |  **0/60** |
  | Báo khẩn nhầm         |        0 |      4/240 | **3/240** |

  Bốn câu thực địa bị lộ câu sai đã được chuyển sang bộ cải thiện và thay bằng câu mới, nên hai cột không cùng hẳn một bộ câu. Ở giai đoạn 16.3 thêm bốn câu TD-016, TD-150, TD-216, TD-278 được mở ra để sửa. Các câu còn lại không được dùng để sửa luật. Trên [192 câu mới](../benchmark/README.md#mục-tiêu-giai-đoạn-163), máy còn sót 6/36 câu khẩn qua Speech to Text. Giai đoạn 16.4 sửa tiếp và đo trên [150 câu khóa khác](../benchmark/README.md#mục-tiêu-giai-đoạn-164): mở ca khẩn ngay cho 88/90 câu khẩn dạng chữ và 72/90 qua Speech to Text. Những câu còn lại mở ca ưu tiên, đa số được hỏi lại ngay. Không câu nào thiếu ca. Phần lớn lỗi còn lại do Speech to Text. **Chưa đủ cơ sở dùng với người bệnh thật.**

- **Mô hình phân loại ý định** · Đang chạy đối chiếu, chưa quyết định câu trả lời nào. Trên 330 câu kiểm tra mới, bộ luật đúng 47,6%, TF-IDF 85,8%, XLM-RoBERTa 90,6% và PhoBERT 91,5%. Điểm này có thể cao giả vì câu huấn luyện và câu kiểm tra do cùng một nguồn viết. Cả ba mô hình vẫn nhầm “có” với “không” nên chưa thay được bộ luật. Cách chạy, dữ liệu và kết quả đầy đủ ở [ml/README.md](../ml/README.md).

- **Shadow Mode với trọng số thật** · Trên CPU laptop, 200 câu từ tập dò: PhoBERT trung vị 62 ms, P95 89 ms; XLM-R trung vị 61 ms, P95 94 ms; cả hai cộng đường truyền P95 195 ms. Chữ gõ, không tính giọng nói: máy chủ trả lời sau 6 ms ở trung vị dù bật hay tắt mô hình, P95 là 18 ms khi bật và 15 ms khi tắt, 32 lượt mỗi bên. Cùng lời nói cho cùng câu trả lời. Tắt AI Service giữa cuộc gọi, câu “Tự nhiên đau ngực quá” vẫn mở ca khẩn. Đây là lời nói mẫu trên một máy, chưa phải tải thật.

- **Khung Multi-Agent** · So với bản trước khi có khung, 84 cuộc gọi mẫu bằng chữ cho lời đáp giống hệt nhau. Đường khẩn: trung vị 6,0 ms và P95 7,8 ms, bản cũ 5,9 ms và 7,7 ms, 58 lượt mỗi bên. Lượt thường: P95 9,9 ms, bản cũ 10,2 ms, 360 lượt mỗi bên. Đo trên một laptop với SQLite, không gọi dịch vụ ngoài. Nhãn “API thật” mới được thử bằng GenAI giả.

- **Hiệu năng** · Phép đo SQLite với 10.000 hồ sơ và 100.000 cuộc gọi mô phỏng chỉ phản ánh tải ứng dụng cục bộ. Độ trễ tổng đài, chất lượng nhận dạng tiếng nói và thời gian nhân viên tiếp nhận cần được đo riêng.

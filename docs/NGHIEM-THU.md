# Nghiệm thu giai đoạn 16.5 đến 19

[← Về trang chính](../README.md)

Số đo ngày 02/01/2027. Mỗi dòng ghi rõ đo bằng VNPT thật hay mô phỏng. Mọi câu thử do nhóm tự viết hoặc đọc bằng giọng máy VNPT, chưa có giọng người thật.

## So với mục tiêu

| Chỉ số                                                 |     Mục tiêu |                Đạt được |   Kết quả    | Đo bằng                   |
| ------------------------------------------------------ | -----------: | ----------------------: | :----------: | ------------------------- |
| SmartBot, Accuracy trên 300 câu thực địa qua giọng nói |         ≥80% |                   77,3% | **Chưa đạt** | VNPT thật                 |
| SmartBot, Macro F1                                     |         ≥85% |                   84,7% | **Chưa đạt** | VNPT thật                 |
| SmartBot, nhận ra câu khẩn                             |         ≥95% |           83,3% (50/60) | **Chưa đạt** | VNPT thật                 |
| SmartBot, báo khẩn nhầm                                |       ≤7/240 |                   4/240 |     Đạt      | VNPT thật                 |
| SmartBot, P95                                          |      ≤350 ms |                  255 ms |     Đạt      | VNPT thật                 |
| Cả CareLoop, câu khẩn bị bỏ qua hẳn                    |            0 | 0/610 trên 11 lượt chấm |     Đạt      | Câu VNPT đã nghe, lưu lại |
| Trợ lý im khi bị nói chen                              |      ≤300 ms |          102 đến 153 ms |     Đạt      | Trình duyệt, micro giả    |
| Micro và AudioContext còn mở sau khi gác máy           |            0 |                       0 |     Đạt      | Trình duyệt, micro giả    |
| Từ lúc nói xong tới tiếng đầu tiên, 50 cuộc cùng lúc   | P95 ≤3.000ms |                1.179 ms |     Đạt      | VNPT mô phỏng             |
| 50 cuộc trong 30 phút: lỗi, mất lượt, trùng ca         |            0 |   0 trên 98.917 yêu cầu |     Đạt      | VNPT mô phỏng             |
| 150 kịch bản nhiều Agent                               |            — |                 150/150 |     Đạt      | SmartBot mô phỏng         |

SmartBot bỏ sót 10 câu khẩn vì không trả nhãn. Luật khẩn trên máy chủ chạy trước SmartBot nên cả 60 câu đó vẫn mở ca khẩn.

**Con số nên tin nhất là bộ độc lập 300 câu**, viết sau khi huấn luyện xong: luật mở ca khẩn ngay 53/60 câu chữ và 41/58 câu qua giọng nói. Các câu còn lại có ca ưu tiên hoặc đang được hỏi lại. SmartBot đúng 67,3% câu chữ và 61,0% qua giọng nói, thấp hơn các bộ cũ, nghĩa là luật và dữ liệu đã khớp quá sát các bộ cũ. Chi tiết ở [REPORT.md](../benchmark/REPORT.md) và [ANALYSIS.md](../benchmark/ANALYSIS.md).

## Thử tải

| Người gọi cùng lúc |   P50 |   P95 |   P99 | Yêu cầu mỗi giây | CPU |    RAM | Lỗi |
| -----------------: | ----: | ----: | ----: | ---------------: | --: | -----: | --: |
|                  1 | 1.104 | 1.776 | 1.776 |                1 |  8% | 325 MB |   0 |
|                 10 |   864 | 1.201 | 1.448 |             10,6 |  9% | 370 MB |   0 |
|                 25 |   742 | 1.123 | 1.402 |             26,3 | 20% | 371 MB |   0 |
|                 50 |   764 | 1.179 | 1.528 |               53 | 42% | 412 MB |   0 |
|                100 |   929 | 1.396 | 1.576 |            104,9 | 85% | 400 MB |   0 |

Thời gian tính bằng mili giây, từ lúc gửi giọng nói tới khi có tiếng trả lời. VNPT được mô phỏng nên con số cho biết sức chịu của máy chủ CareLoop, không phải của VNPT. CPU 100% là một nhân bận hoàn toàn. Chạy lại: `npm run benchmark:load -- 1,10,25,50,100 --seconds 14`.

## Kịch bản nhiều Agent

Tám nhóm: hội thoại dài 30, nhớ qua nhiều cuộc gọi 25, triệu chứng thay đổi 20, mâu thuẫn 20, khẩn giữa cuộc gọi 20, ngắt lời 15, dịch vụ AI lỗi 10, cách ly dữ liệu 10. Chạy lại: `npm run benchmark:agents`.

Lần chạy đầu đạt 144/150. Ba lỗi của hệ thống đã được sửa, một kịch bản viết chưa đúng đã được chỉnh và người bệnh ảo được phép gọi lại sau khi cuộc gọi kết thúc. Người viết kịch bản cũng là người sửa lỗi, nên 150/150 chỉ cho biết các lỗi đã thấy không quay lại.

## Trí nhớ chung

`GET /api/people/{id}/memory` trả các mục bệnh nền, thuốc, triệu chứng, nguy cơ, điều chắc và chưa chắc, câu đang hỏi, việc đang chờ. Mã ở [board.js](../src/clinical/board.js).

- Đọc thẳng từ kho, không có bản sao riêng. `version` đổi mỗi khi có lượt nói, sửa đổi hoặc ca thay đổi.
- Mỗi điều có nguồn, cuộc gọi, lượt nói và thời điểm. Triệu chứng quá 14 ngày không hỏi lại thì chuyển sang mục chưa chắc.
- Câu máy chưa chắc mình hiểu đúng không được tính là sự thật.
- Hai bác sĩ sửa cùng một điều thì người sau nhận lỗi 409 và phải tải lại.

## Khi có sự cố

| Tình huống                               | Hệ thống làm gì                                              | Kiểm thử                                              |
| ---------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------- |
| VNPT lỗi, quá giờ, hết hạn mức           | Thử lại một lần nếu đáng, ngắt mạch, dùng phương án dự phòng | [guard.test.js](../tests/guard.test.js)               |
| Gửi trùng một lượt nói                   | Một lượt, một ca                                             | [repeat-turn.test.js](../tests/repeat-turn.test.js)   |
| Máy chủ tắt giữa cuộc gọi                | Bật lại thì nói tiếp được                                    | [recovery.test.js](../tests/recovery.test.js)         |
| Hai người cùng nhận một ca               | Một người được, người kia nhận 409                           | [recovery.test.js](../tests/recovery.test.js)         |
| Không ghi được vết Agent                 | Giữ trong hàng chờ, thử lại, báo trên trang quản trị         | [outbox.test.js](../tests/outbox.test.js)             |
| Người bệnh im lặng, mất mạng, hỏng micro | Hỏi lại, mở ca cho bác sĩ, xếp lịch gọi lại                  | [call-monitor.test.js](../tests/call-monitor.test.js) |

Sao lưu kho SQLite khi máy chủ đang chạy bằng `npm run db:backup`, lệnh tự kiểm tra bản sao. Cách phục hồi ghi ở đầu tệp [backup.js](../deploy/backup.js).

Giám sát: `/health` cho biết máy chủ còn chạy, `/ready` cho biết đọc ghi được kho. Mỗi phản hồi có `X-Request-Id`, dòng nhật ký lỗi có tám ký tự đầu của mã đó.

Trong đợt này kiểm thử còn tìm ra một lỗi riêng tư: tên người vừa bị xóa hồ sơ vẫn có thể hiện trên bảng nguy cơ tối đa 5 phút. Đã sửa và có kiểm thử trong [security.test.js](../tests/security.test.js).

## Giai đoạn 35 đến 40

[Số đo, phần chưa đạt và việc cần người thật](AI-35-40.md). Mới nhất: [báo cáo đánh giá cuối](../benchmark/FINAL-REPORT.md), [giai đoạn 47–51](AI-47-51.md).

## An toàn dùng thuốc, giai đoạn 27 đến 29

Agent A12 đối chiếu tên thuốc người bệnh đọc với đơn. Nghe chưa rõ thì hỏi lại nhiều nhất hai lần, khác đơn thì mở ca cho người kiểm tra ở trang **An toàn dùng thuốc**.

| Chỉ số trên 500 câu khóa               | Mục tiêu |        Đạt được |   Kết quả    |
| -------------------------------------- | -------: | --------------: | :----------: |
| Báo ngay khi đọc tên dễ nhầm khác đơn  |     ≥98% | 89,2% (116/130) | **Chưa đạt** |
| Như trên, tính cả trường hợp hỏi lại   |        — | 99,2% (129/130) |      —       |
| Báo khi đọc thuốc khác hẳn đơn         |        — |   75,7% (53/70) |      —       |
| Cảnh báo đúng trên tổng số cảnh báo    |     ≥90% |  100% (169/169) |     Đạt      |
| Tự xác nhận nhầm thuốc                 |        0 |               0 |     Đạt      |
| Nhận ngay khi đọc đúng thuốc trong đơn |        — | 74,3% (104/140) |      —       |
| Câu khẩn bị chậm vì hỏi tên thuốc      |        0 |            0/40 |     Đạt      |
| Tự sửa đơn                             |        0 |               0 |     Đạt      |
| Thời gian đối chiếu P95                |  ≤150 ms |           11 ms |     Đạt      |

Chạy lại: `npm run benchmark:medication`.

- **Đây là điểm câu chữ.** 500 câu do nhóm tự viết, khóa trước khi viết thuật toán. Sau lần chấm đầu, thuật toán có sửa theo bộ chỉnh riêng và chấm lại: số báo khác đơn tăng từ 49 lên 53, số còn lại gần như không đổi. [Lần chấm đầu](../benchmark/results/medication-first.json) được giữ lại.
- **Qua giọng nói thì kém hơn nhiều.** VNPT Speech to Text nghe sai phần lớn tên thuốc, có tên thành từ không liên quan. Đọc đúng thuốc trong đơn bằng giọng máy, 211 lời chỉ có 14 lời được nhận ngay, 127 lời bị hỏi lại, 66 lời máy không nhận ra là đang nói tên thuốc. Đổi sang đơn khác, hơn 2.000 lượt thử không lần nào xác nhận nhầm.
- **Chưa có dược sĩ rà soát** kho thuốc, cách đọc và cặp dễ nhầm.
- Chưa có 300 bản ghi âm người thật.
- Mười ý định SmartBot mới đã kiểm tra trùng và xuất tệp, chưa import lên console.

## Chưa làm

- **Năm bài thử trình duyệt chưa theo kịp giao diện mới:** `report-ui`, `memory-ui`, `calls-ui`, `models-ui` và `browser`. Chúng tìm nội dung ở chỗ cũ nên dừng giữa chừng. Trước khi đổi giao diện, cả năm bài đều đạt.
- **Một lỗi chập chờn chưa rõ nguyên nhân.** Khi chạy cùng `recovery.test.js`, tệp `agents.test.js` hai lần thoát ngay lúc khởi động mà không in gì. Chạy lại khoảng 150 lượt không gặp nữa, không có kiểm thử nào sai kết quả.
- **Giọng người thật: đang chờ người tham gia.** Trang thu, phiếu đồng ý và cách chấm WER, CER đã sẵn sàng, chưa có bản thu nào.
- 82 trong 300 câu độc lập chưa qua Speech to Text vì hết hạn mức trong ngày.
- Chưa huấn luyện lại SmartBot để bù 10 câu khẩn không có nhãn.
- Chưa thử lỗi ổ đĩa đầy hay PostgreSQL mất kết nối giữa giao dịch. Lệnh sao lưu chỉ dành cho SQLite.
- Chưa đo tải với PostgreSQL và Redis trong đợt này.

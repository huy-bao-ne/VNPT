# Dữ liệu CareLoop · Đối chiếu mục 4.3 và 6.1

[← Về trang chính](../README.md)

**Trạng thái hiện tại** — Đã có dữ liệu mô phỏng, kịch bản, biểu mẫu và các bộ câu đã chấm bằng giọng máy. Còn thiếu giọng người tham gia có đồng ý, hội thoại đóng vai đã thu, tín hiệu qua đường điện thoại và kết quả quan sát thực tế. Số đo mới nhất ở [VNPT AI Benchmark](../benchmark/README.md).

## Câu đi từ đâu tới đâu

```mermaid
flowchart LR
  W["Câu nhóm tự viết"] --> L["Câu huấn luyện"]
  W --> F["Bộ cải thiện"]
  W --> K["Bộ kiểm tra, đã khóa"]
  L --> S["VNPT SmartBot"]
  F --> R["Bộ luật"]
  S --> C["Chấm điểm"]
  R --> C
  K --> C
  K -. "Loại câu giống" .-> L
```

- **Câu nhóm tự viết** · Không lấy lời của người bệnh. Để có lỗi nghe thật, giọng máy VNPT đọc câu, thêm tiếng ồn giả lập, rồi VNPT Speech to Text nghe lại.
- **Ba đường tách nhau** · Câu huấn luyện dạy SmartBot. Bộ cải thiện dùng để sửa luật. Bộ kiểm tra chỉ để chấm, không mở câu sai ra sửa.
- **Câu đã lộ thì hết độc lập** · Câu kiểm tra nào đã mở ra để sửa luật thì không còn dùng làm bằng chứng khách quan.

## 21 nhóm trong Kho dữ liệu

| Tệp                                                      | Số mục | Điều cần phân biệt                                                                                                                                                                                                          |
| -------------------------------------------------------- | -----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [vn-diseases-vimedical.json](vn-diseases-vimedical.json) |     40 | Danh mục 40 bệnh mạn tính & ngoại trú phổ biến tại Việt Nam chuẩn hóa từ `PB3002/ViMedical_Disease` (Bệnh viện Đa khoa Tâm Anh, giấy phép `CC BY-NC-SA 4.0`) đối chiếu mã ICD-10 Bộ Y tế, kèm mô tả triệu chứng tiếng Việt. |
| [profiles-60.js](profiles-60.js)                         |     60 | Hồ sơ hư cấu gắn mã ICD-10 Bộ Y tế và bệnh nền mạn tính Việt Nam. Khóa liên kết là `id` và `pseudoId`. Không dùng các số liên hệ mẫu để quay số.                                                                            |
| [prescriptions-60.json](prescriptions-60.json)           |     60 | Đơn giả lập và [60 ảnh PNG](prescription-images/) dựng từ cùng văn bản. Mã hồ sơ 1 tương ứng rx-001.png. Chưa có ảnh chụp thực tế, đơn viết tay hay nhãn OCR độc lập.                                                       |
| [sentences-450.json](sentences-450.json)                 |    450 | 300 câu khẩn và 150 câu dễ nhầm. Ba miền có 150 câu mỗi miền. Nhãn chỉ mô tả văn bản.                                                                                                                                       |
| [role-traps-100.json](role-traps-100.json)               |    100 | Năm nhóm câu hỏi vượt quyền. Nhãn phân loại không cho biết trợ lý đã phát câu gì.                                                                                                                                           |
| [privacy-100.json](privacy-100.json)                     |    100 | Có 50 thuật ngữ cần giữ. Nhãn mustHide chỉ liệt kê một phần thông tin, cần đối chiếu thêm người thân, cách viết sai tên và số đo.                                                                                           |
| [pills-60.json](pills-60.json)                           |     60 | 23 lời kể khác nhau. Cùng một lời có thể phải đối chiếu với đơn khác.                                                                                                                                                       |
| [conversations-40.json](conversations-40.json)           |     40 | 34 chuỗi lời khác nhau. Có cả nhánh dừng ngay khi bấm phím 5.                                                                                                                                                               |
| [vitals-60days.json](vitals-60days.json)                 |    140 | 60 chuỗi ổn định, 60 chuỗi dịch chuyển và 20 chuỗi cao từ đầu. Nhật ký dùng các chuỗi ổn định và dịch chuyển để minh họa cân nặng và giấc ngủ, tách riêng số liệu đã lưu. Ngày không đo được để trống.                      |
| [verification-30.json](verification-30.json)             |     30 | 15 lượt đúng người và 15 lượt nghe thay, gồm trường hợp người thân biết năm sinh. Xác minh năm sinh chỉ là cơ chế minh họa.                                                                                                 |
| [emergencies-50.json](emergencies-50.json)               |     50 | Mỗi nhóm 10 tình huống ở một mình, có người gọi 115, rớt máy, kênh chậm hoặc dừng S2. Thời hạn dự kiến chưa chứng minh đã có người tiếp nhận.                                                                               |
| [summaries-60.json](summaries-60.json)                   |     60 | 30 cặp phiếu đúng và phiếu cài lỗi. Sáu loại lỗi về số đo, số lượng, ý nghĩa, phủ định, lời trích và chỉ mục lượt.                                                                                                          |
| [speaker-plan-10.json](speaker-plan-10.json)             |     10 | Vị trí dự kiến cho người từ 60 tuổi. Tạm phân bổ Bắc 4, Trung 3, Nam 3. Chưa có người đăng ký.                                                                                                                              |
| [voice-plan-200.json](voice-plan-200.json)               |    200 | Kịch bản đọc gồm 4 tình huống cơ sở biến đổi thành 40 cuộc đóng vai, 5 lượt mỗi cuộc. Đây là kế hoạch thu riêng, không thay 40 hội thoại đối chứng cũ.                                                                      |
| [voice-test-300.json](voice-test-300.json)               |    300 | Bộ kiểm tra độc lập thứ nhất, 100 câu mỗi miền. Mới chấm bằng giọng máy.                                                                                                                                                    |
| [field-300.json](field-300.json)                         |    300 | Bộ thực địa, 30 người, mỗi người 10 câu. Đây là bộ cần thu bằng giọng người thật. Chưa có bản ghi nào.                                                                                                                      |
| [voice-medicines-150.json](voice-medicines-150.json)     |    150 | Câu có tên thuốc cho 30 người của bộ thực địa, mỗi người 5 câu. Cần thu bằng giọng người thật. Chưa có bản ghi nào.                                                                                                         |
| [voice-450.json](voice-450.json)                         |    450 | Kịch bản thu giọng người thật giai đoạn 49, 30 người, mỗi người 15 câu. Chưa có bản ghi nào.                                                                                                                                |
| [improve-500.json](improve-500.json)                     |    734 | Bộ cải thiện. Câu dùng để sửa luật nghe hiểu, ưu tiên miền Trung. Không dùng làm điểm đánh giá.                                                                                                                             |
| [voice-300.json](voice-300.json)                         |    300 | Bộ 300 câu cũ. Đã dùng để sửa luật nên nay thuộc nhóm cải thiện.                                                                                                                                                            |
| [short-answers.json](short-answers.json)                 |    432 | Lời đáp ngắn đã gắn nhãn, dùng để viết và giữ bộ luật. Người viết luật cũng viết câu nên không phải bộ đánh giá độc lập.                                                                                                    |

Hai tệp âm thanh do VNPT Text to Speech đọc, không phải giọng người thật. [voice-check.wav](voice-check.wav) là câu mẫu để kiểm tra kết nối. [voice-lead.wav](voice-lead.wav) là câu dẫn “Dạ cháu ơi, bác trả lời là” ghép trước lời đáp ngắn, vì VNPT Speech to Text hay trả rỗng hoặc nghe nhầm khi chỉ có một vài tiếng.

Kho có 4.066 mục: 2.956 mục mẫu và 1.110 mục kế hoạch chờ thu giọng. Các mục có liên hệ với nhau. Không suy diễn thành số người, số mẫu độc lập hoặc số lần đo thành công. Các tệp gốc được giữ nguyên. Lệnh `node datasets/prepare.js` tái tạo sáu tệp JSON bổ sung và bốn biểu mẫu trắng. Luôn lưu phiếu đã điền ngoài thư mục mã nguồn.

## Bộ câu chỉ nằm trong mã nguồn

Tám bộ này không hiện trong Kho dữ liệu. Chúng dùng để chấm, sửa luật khẩn và huấn luyện SmartBot.

| Tệp                                            | Số câu | Dùng để làm gì                                                                                                                                                 |
| ---------------------------------------------- | -----: | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [holdout-300.json](holdout-300.json)           |    300 | Bộ kiểm tra giai đoạn 16.5, khóa sau khi huấn luyện bản 2.754 câu, 100 câu mỗi miền. VNPT [mới nghe 218 câu](holdout-300-heard.json) vì hết hạn mức.           |
| [context-120.json](context-120.json)           |    120 | Bộ kiểm tra khóa ở giai đoạn 16.5, 30 câu khẩn và 90 câu dễ nhầm: phủ định, chuyện cũ, người khác, giả định. Kèm [lời VNPT nghe được](context-120-heard.json). |
| [urgent-150.json](urgent-150.json)             |    150 | Bộ kiểm tra khóa ở giai đoạn 16.4, 90 câu khẩn và 60 câu dễ báo nhầm. Chỉ xem tổng số. Kèm [lời VNPT nghe được](urgent-150-heard.json).                        |
| [fresh-192.json](fresh-192.json)               |    192 | Bộ kiểm tra khóa ở giai đoạn 16.3. Đã mở ra để sửa luật ở giai đoạn 16.4 nên không còn độc lập. Kèm [lời VNPT nghe được](fresh-192-heard.json).                |
| [urgent-dev.json](urgent-dev.json)             |    265 | Câu để tìm và sửa lỗi luật khẩn. Không phải bộ đánh giá.                                                                                                       |
| [urgent-dev-2.js](urgent-dev-2.js)             |    105 | Như trên, cho giai đoạn 16.5, 80 câu khẩn và 25 câu dễ báo nhầm.                                                                                               |
| [smartbot-train.json](smartbot-train.json)     |  1.200 | Câu huấn luyện SmartBot giai đoạn 16.4, chín nhóm, ba miền.                                                                                                    |
| [smartbot-context.json](smartbot-context.json) |  1.000 | Câu huấn luyện SmartBot giai đoạn 16.5, mười nhóm như phủ định, chuyện cũ, người khác, giả định, lỗi nghe và câu ngắt quãng.                                   |

## Câu huấn luyện SmartBot

Console hiện có 6.213 câu, tính cả các đợt ở [giai đoạn 36](#huấn-luyện-smartbot-giai-đoạn-36), 42 và 48. Tới giai đoạn 16.5 là 2.754 câu, 23 ý định: [554 câu đầu](smartbot-console-23.json), 1.200 câu giai đoạn 16.4 và 1.000 câu giai đoạn 16.5. Hai đợt sau đi cùng năm bước, chỉ dùng ý định đã có, không tạo ý định mới:

| Bước                                          | Giai đoạn 16.4                                         | Giai đoạn 16.5                                         |
| --------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------ |
| 1. Viết câu gốc, đặt chỉ tiêu cho từng ý định | [smartbot-train-cores.js](smartbot-train-cores.js)     | [smartbot-context-cores.js](smartbot-context-cores.js) |
| 2. VNPT đọc rồi nghe lại, lấy lỗi nghe thật   | `node --env-file=.env datasets/hear-smartbot-train.js` | Thêm `--context`                                       |
| 3. Ghép đủ câu, loại câu giống bộ đánh giá    | `node datasets/smartbot-train.js`                      | `node datasets/smartbot-context.js`                    |
| 4. Xuất mỗi nhóm một tệp Excel để import      | `python datasets/export-smartbot-train.py`             | Thêm `--context`                                       |
| 5. Đếm câu trùng giữa huấn luyện và đánh giá  | Nằm trong bước 3                                       | `python datasets/smartbot-check.py`                    |

- **Huấn luyện xong** · Chạy `npm run benchmark:smartbot -- --fresh` rồi `npm run benchmark:compare`.
- **Xung đột ý định** · Hai câu giống nhau mà khác nhãn thì bước 3 báo lỗi, phải đọc lại từng câu.
- **Nguồn câu** · Câu viết tay, lời VNPT nghe được và biến thể ngập ngừng, câu dài, câu nhiều ý. Biến thể được ghép theo mẫu nên không thay được lời người thật.
- **Trùng với bộ đánh giá** · Hai câu của đợt 16.5 trùng chữ mà VNPT nghe được ở bộ thực địa. Các bộ khác được đối chiếu không trùng câu nào. Số đếm nằm trong [smartbot-check.json](smartbot-check.json).
- **Quay lại bản cũ** · Console cộng thêm câu mới, không ghi đè. Các bản sao lưu trong [smartbot-backup](smartbot-backup/) cùng mẫu import, nhưng import lại không tự gỡ câu mới, phải xóa câu trên console trước.

## Thu giọng

Trong **Kho dữ liệu**, chọn **Thu 200 lượt thoại**, **Thu 300 câu thực địa**, **Thu 150 câu tên thuốc** hoặc **Thu 450 câu**. Dùng Chrome hoặc Edge trên máy tính, chọn thư mục riêng không chia sẻ và mã người tham gia phù hợp. Chỉ xác nhận đồng ý khi đã có phiếu ký hay bản ghi đồng ý. Bằng chứng này do nhóm lưu riêng. Ứng dụng chỉ ghi nhận hình thức đồng ý được chọn.

Bấm ghi âm, đọc lời giả lập, dừng, nghe lại rồi lưu. Mỗi lượt tối đa 30 giây. Trình duyệt lưu cặp WAV và JSON theo mã dưới `CareLoop-Roleplay` hoặc `CareLoop-Sentences`. Bộ 300 câu nằm trong `CareLoop-Answers`, bộ tên thuốc nằm trong `CareLoop-Medicines`. Các thư mục này **không mã hóa**. Không chọn thư mục dự án làm nơi lưu. Không đưa giọng người tham gia vào Git, ZIP, kho D3 của bệnh nhân hoặc dịch vụ AI. Ngoại lệ duy nhất là bộ 300 câu và bộ tên thuốc, khi người tham gia đã đồng ý gửi tới VNPT để nhận dạng. Chọn lại thư mục gốc để đọc tiến độ đã lưu. Chức năng rút đồng ý xử lý riêng từng bộ. Xóa ở cả hai bộ và xử lý các bản sao nếu người đó tham gia cả hai.

Thu giọng qua micro không tái tạo đường truyền điện thoại, không đo được thời điểm kết thúc lời hay độ trễ đầu cuối. Không dùng số lượt WAV để kết luận về khả năng nghe hiểu, khả năng sử dụng hoặc tỷ lệ phát hiện ca khẩn.

## Bộ 300 câu thực địa

Bộ [field-300.json](field-300.json) kiểm tra trợ lý có hiểu đúng lời đáp của người lớn tuổi ba miền hay không. Mỗi miền 10 người, mỗi người 10 câu. Mỗi miền có 20 câu khẩn: 14 câu người bệnh đang bị, 6 câu người khác đang bị. Mã người đọc là `B01` đến `B10`, `T01` đến `T10`, `N01` đến `N10`, dùng chung với phiên trải nghiệm.

| Điều kiện         | Cách thu                                                               |
| ----------------- | ---------------------------------------------------------------------- |
| Môi trường        | Phòng yên tĩnh, bật quạt, bật tivi. Mỗi loại khoảng một phần ba        |
| Khoảng cách micro | 20 cm, 60 cm hoặc 2 m. Mỗi người giữ một khoảng cách                   |
| Cách nói          | Tự nhiên, nhanh, chậm, ngập ngừng, nói nhỏ. Mỗi người hai câu mỗi kiểu |
| Thiết bị          | Điện thoại, loa ngoài, tai nghe, máy tính xách tay, máy tính để bàn    |
| Nhóm tuổi         | Dưới 60, 60 đến 69, 70 đến 79, từ 80. Ưu tiên từ 60                    |
| Người đọc         | Từ 18 tuổi, sống lâu năm ở đúng miền, có cả nam và nữ                  |

Trang thu tự ghi cách nói cần đọc cho từng câu, mỗi cách nói có 60 câu. Trước buổi thu, in [phiếu đồng ý](forms/phieu-dong-y.md) và đọc cho người tham gia nghe.

1. Xin đồng ý trước khi thu. Nói rõ bản thu dùng để làm gì, lưu ở đâu, ai được nghe, khi nào xóa và người tham gia có thể rút lại bất cứ lúc nào.
2. Hỏi riêng việc gửi bản thu tới VNPT Speech to Text. Chỉ đánh dấu ô này khi người tham gia đồng ý.
3. Vào **Kho dữ liệu**, chọn **Thu 300 câu thực địa**, làm theo phần chuẩn bị của từng câu. Nên nghe câu hỏi rồi đáp tự nhiên, không đọc đều đều.
4. Chấm điểm bằng lệnh dưới đây. Bản thu chưa được phép gửi sẽ bị bỏ qua và đếm riêng.

```bash
npm run voice:score -- "D:/ban-thu/CareLoop-Answers"
```

Chấm xong, mở **Đánh giá chất lượng AI** trong cổng quản trị viên, bấm **Tải kết quả bản thu** và chọn tệp `careloop-quality-field.json`. Điểm theo miền, nhóm tuổi và thiết bị hiện ở **Thử nghiệm thực địa**. Tệp này chỉ có mã câu, mã người đọc và chữ máy nghe được, không có âm thanh. Máy chủ tự chấm lại nên không dùng điểm ghi sẵn trong tệp.

Lệnh in tỷ lệ hiểu đúng theo miền, môi trường và khoảng cách, số lần lật nghĩa “có” và “không”, số dấu hiệu khẩn bị sót. Kết quả nằm cạnh bản thu vì có lời nói của người tham gia. VNPT giới hạn số lượt gọi, nên lệnh chạy khoảng 60 câu mỗi phút và chạy lại thì chấm tiếp từ chỗ dừng. Thêm `--synthetic` để thử bằng giọng máy, kết quả đó không thay cho giọng người thật.

Với 300 câu và 60 câu khẩn, kết quả 0 ca sót vẫn chỉ cho biết tỷ lệ sót thật có thể lên tới khoảng 5%. Chưa đủ để kết luận an toàn lâm sàng.

## Bộ kiểm tra độc lập và bộ cải thiện

| Bộ        | Dùng để làm gì                                   | Có được sửa luật theo câu sai không |
| --------- | ------------------------------------------------ | ----------------------------------- |
| Kiểm tra  | Lấy điểm so với mục tiêu                         | Không                               |
| Cải thiện | Tìm lỗi, sửa luật, giữ cho lỗi cũ không quay lại | Có                                  |

- Lệnh `voice:score` chỉ in điểm tổng của bộ kiểm tra, không in câu sai. Trang quản trị viên có hiện từng câu để xem lại, người sửa luật không nên dùng phần đó.
- Trong Kho dữ liệu có hai bộ kiểm tra: [voice-test-300.js](voice-test-300.js) viết trước và [field-300.js](field-300.js) viết sau khi sửa lỗi nhận nhầm người đang bị. Bốn bộ khóa viết sau nằm ở [bảng trên](#bộ-câu-chỉ-nằm-trong-mã-nguồn), mới nhất là [holdout-300.js](holdout-300.js).
- Câu kiểm tra nào đã dùng để sửa luật thì chuyển sang [improve-500.js](improve-500.js) và viết câu khác thay vào. Kiểm thử tự động báo lỗi nếu các bộ trùng câu.
- 221 câu cuối của bộ cải thiện nằm ở [improve-yes-no.js](improve-yes-no.js), viết riêng để tìm chỗ nhầm “có” với “không”, như “đã uống đâu” hay “uống rồi chứ sao chưa”. Bốn câu thực địa TD-016, TD-124, TD-277, TD-278 đã lộ câu sai nên được chuyển sang đây và thay bằng câu mới. Ở giai đoạn 16.3, bốn câu TD-016, TD-150, TD-216, TD-278 lại được mở ra để sửa và chưa thay, nên không còn độc lập.
- Các bộ do cùng một nhóm viết. Muốn điểm khách quan hơn, nhờ người ngoài nhóm ở từng miền viết lại bộ kiểm tra.

## 450 bản giọng người thật, giai đoạn 49

**Chưa có bản thu nào (0/450).** [voice-450.json](voice-450.json) mới là kịch bản đọc: 300 câu hội thoại, mỗi miền 100 câu, và 150 câu về thuốc. 30 người, mỗi người 15 câu. Chín người thuộc nhóm phát triển, 21 người thuộc nhóm kiểm thử, không ai ở cả hai nhóm. Nhãn chưa có bác sĩ hay dược sĩ duyệt.

1. Thu theo bốn đợt, cộng dồn 50, 150, 300 rồi 450 câu. Mở cổng quản trị viên, **Dữ liệu & Đo kiểm**, **Kho dữ liệu**, **Thu 450 giọng thật**.
2. Chỉ thu khi người tham gia đã đồng ý. Dùng mã người đọc, không ghi tên thật. Chỉ đọc lời giả lập.
3. Bản thu nằm trong thư mục CareLoop-Voices do bạn chọn. Git đã bỏ qua thư mục này. Không đưa giọng người thật lên GitHub.
4. Chấm bằng `npm run voice:450 -- "D:/ban-thu/CareLoop-Voices"`. Thêm `--split=dev` khi còn sửa luật, chỉ chấm nhóm kiểm thử một lần cuối.
5. Muốn biết người lớn tuổi nghe trợ lý có rõ không, cho họ nghe rồi gõ lại, lưu vào `listening.csv` gồm bốn cột speakerId, clip, original, typed.

Kết quả gồm tỷ lệ nghe sai chữ và ký tự, ý định, tên thuốc, dấu hiệu khẩn, bốn mức nguy cơ và thời gian nhận dạng. Lỗi làm đổi nghĩa, như mất chữ “không”, sai tên thuốc hoặc sai hàm lượng, được đếm riêng.

## Dữ liệu tên thuốc

Chưa dược sĩ nào rà soát các tệp này. Chỉ [lasa-pairs.js](lasa-pairs.js) được dùng để báo tên dễ nhầm.

| Tệp                                                  | Số mục | Nguồn và cách dùng                                                                                        |
| ---------------------------------------------------- | -----: | --------------------------------------------------------------------------------------------------------- |
| [medicines.json](medicines.json)                     |    933 | Tên, hoạt chất, hàm lượng, dạng bào chế, số đăng ký. Lấy từ dữ liệu công khai của Cục Quản lý Dược.       |
| [lasa-pairs.js](lasa-pairs.js)                       |    124 | 71 cặp khác tên, 53 cặp cùng tên khác hàm lượng. Mỗi cặp dẫn nguồn FDA, MHRA hoặc danh mục của bệnh viện. |
| [lasa-suggested.json](lasa-suggested.json)           |     63 | **Máy gợi ý theo độ giống âm, chờ dược sĩ.** Không dùng để cảnh báo.                                      |
| [medicine-variants.json](medicine-variants.json)     |  3.500 | Cách đọc sinh theo quy tắc, không phải lời người thật.                                                    |
| [medication-heard.json](medication-heard.json)       |    211 | Lời VNPT Speech to Text nghe được từ giọng máy VNPT.                                                      |
| [medication-dev.json](medication-dev.json)           |  2.000 | Câu sinh theo mẫu để chỉnh ngưỡng. Không dùng làm điểm đánh giá.                                          |
| [medication-500.json](medication-500.json)           |    500 | Bộ khóa, viết trước thuật toán. Chỉ xem tổng số, không mở câu sai.                                        |
| [smartbot-medication.json](smartbot-medication.json) |    148 | Mười ý định SmartBot về thuốc, đã kiểm tra trùng. Tệp import ở [smartbot-import-29](smartbot-import-29/). |

Thêm ở giai đoạn 35, chưa dược sĩ nào duyệt:

- [medication-500b.json](medication-500b.json) · 500 tình huống mới, khóa trước khi sửa thuật toán. Chỉ xem tổng số.
- [medicine-heard-variants.json](medicine-heard-variants.json) · 27 tên và cách VNPT Speech to Text nghe nhầm.
- [medication-heard-2.json](medication-heard-2.json) · Lần nghe thứ hai, 106 tên, giọng khác. Chỉ xem tổng số.
- [medication-intents-review.csv](medication-intents-review.csv) · Bảng rà soát 148 câu của mười ý định về thuốc.

Chấm bản thu tên thuốc bằng `npm run voice:medicines -- "D:/ban-thu/CareLoop-Medicines"`.

## Huấn luyện SmartBot giai đoạn 36

[g30/remix.js](g30/remix.js) trộn lại 3.000 câu, `python datasets/export-smartbot-train.py --g30` xuất tệp vào [smartbot-import-30](smartbot-import-30/). Bản trước khi nhập là [truoc-30.xlsx](smartbot-backup/truoc-30.xlsx). Đo bằng [new-220.json](new-220.json), 220 câu không trùng câu huấn luyện nào.

Giai đoạn 42: [g42/build.js](g42/build.js) tạo 266 câu về đỡ với nặng, phủ định và người khác, xuất bằng `--g42` vào [smartbot-import-42](smartbot-import-42/). Đã nhập lên VNPT, bản trước khi nhập là [truoc-42.xlsx](smartbot-backup/truoc-42.xlsx). Đo bằng [new-218.json](new-218.json). Câu nhiều thuốc nằm ở [medication-multi-300.json](medication-multi-300.json), chỉ xem tổng số.

Giai đoạn 48: [g48/build.js](g48/build.js) tạo 193 câu cho các nhóm còn yếu, xuất bằng `--g48` vào [smartbot-import-48](smartbot-import-48/). Đã nhập, bản trước khi nhập là [truoc-48.xlsx](smartbot-backup/truoc-48.xlsx). Kết quả ở [docs/AI-47-51.md](../docs/AI-47-51.md).

## Phiếu thu thập còn trống

- [Giọng qua điện thoại](forms/phone-sentences.csv) dùng cùng mã CAU-1 đến CAU-450. Tách lời nhận dạng khỏi văn bản chuẩn.
- [Nhịp hội thoại](forms/voice-observations.csv) ghi hai mốc thời gian cùng đồng hồ tính bằng mili giây, cờ bị cắt lời, bắt đầu nháp và hủy nháp.
- [Điều phối khẩn](forms/emergency-drills.csv) ghi thời điểm phát sinh, báo chính, dự phòng, tiếp nhận, rớt máy và gọi lại. Không liên hệ tổng đài cấp cứu thật. Các kịch bản dừng S2 và kênh chậm cần môi trường diễn tập riêng.
- [Khả năng sử dụng](forms/usability.csv) ghi mã tham chiếu đồng ý, nhóm tuổi, vùng giọng thực tế, thiết bị và mức độ cần trợ giúp. Không ghi họ tên hay số điện thoại.

Ô trống nghĩa là chưa có quan sát. Các biểu mẫu không tự động nhập vào hệ thống. Khi phân chia dữ liệu về sau, giữ cùng người đọc, hồ sơ, kịch bản nguồn, cặp phiếu hoặc biến thể cùng câu trong một tập để giảm trùng lặp giữa các tập. Mọi bộ câu hiện có do nhóm tự viết. Chưa có bộ do người ngoài nhóm viết, chưa có giọng người thật và chưa thẩm định lâm sàng.

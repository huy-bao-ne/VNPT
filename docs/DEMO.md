# Kịch bản demo

[← Về trang chính](../README.md)

Mọi hồ sơ, số đo và cuộc gọi dưới đây đều là dữ liệu giả lập. Xem [cách chạy thử](../README.md#chạy-thử) trước khi bắt đầu.

- [Theo một ca từ lúc sắp hết thuốc đến khi được hỗ trợ](#theo-một-ca-từ-lúc-sắp-hết-thuốc-đến-khi-được-hỗ-trợ)
- [Phân loại nguy cơ bốn mức](#phân-loại-nguy-cơ-bốn-mức)
- [Demo tự động xử lý khi mức nguy cơ thay đổi](#demo-tự-động-xử-lý-khi-mức-nguy-cơ-thay-đổi)
- [Demo mất phản hồi giữa cuộc gọi](#demo-mất-phản-hồi-giữa-cuộc-gọi)
- [Demo AI nhớ người bệnh qua ba ngày](#demo-ai-nhớ-người-bệnh-qua-ba-ngày)
- [Demo báo cáo sức khỏe cho bác sĩ](#demo-báo-cáo-sức-khỏe-cho-bác-sĩ)
- [Theo dõi quá tải với vai quản trị viên](#theo-dõi-quá-tải-với-vai-quản-trị-viên)
- [Demo xuyên suốt bằng giọng nói](#demo-xuyên-suốt-bằng-giọng-nói)
- [Trạng thái dịch vụ](#trạng-thái-dịch-vụ)
- [Đánh giá chất lượng AI](#đánh-giá-chất-lượng-ai)
- [So sánh mô hình AI với bộ luật](#so-sánh-mô-hình-ai-với-bộ-luật)
- [Giám sát Multi-Agent](#giám-sát-multi-agent)
- [Thử nghiệm thực địa với người thật](#thử-nghiệm-thực-địa-với-người-thật)
- [Sáu tình huống nên thử](#sáu-tình-huống-nên-thử)
- [Từ cuộc gọi đến hồ sơ theo dõi](#từ-cuộc-gọi-đến-hồ-sơ-theo-dõi)
- [Tra cứu y tế](#tra-cứu-y-tế)

## Theo một ca từ lúc sắp hết thuốc đến khi được hỗ trợ

1. **Điện thoại người bệnh** · Chọn một hồ sơ mẫu, nhận cuộc gọi hỏi thăm và xác minh bằng năm sinh hiển thị.
2. **Người bệnh** · Chọn câu về thuốc sắp hết hoặc nhập “Thuốc của bác chỉ còn hai viên”. Trả lời câu hỏi đối chiếu nếu có. Khi hệ thống mở ca, ghi lại mã ca.
3. **Cổng bác sĩ** · Vào **Tổng quan**, tìm đúng mã ca, xem lời kể và chọn **Tiếp nhận ca**. Ghi lại cách xử lý với dữ liệu mẫu.
4. **Bác sĩ** · Xem nhận định của AI, chọn **Đồng ý với AI** hoặc **Điều chỉnh**, rồi chọn **Gọi lại xác nhận**. Quay về điện thoại, nghe máy và xác minh lại.
5. **Đối chiếu kết quả** · Trả lời “Chưa” để thấy ca vẫn mở. Sau khi xử lý, gọi lại và chọn câu xác nhận đã được hỗ trợ. Kiểm tra lịch sử ở cổng bác sĩ.

## Phân loại nguy cơ bốn mức

Cổng bác sĩ xếp người bệnh vào bốn mức: 🟢 ổn định, 🟡 cần theo dõi, 🟠 cần nhân viên y tế can thiệp và 🔴 khẩn cấp. Mức được tính từ triệu chứng, bệnh nền, lịch sử hội thoại và số đo.

1. Ở **Tổng quan**, xem số người từng mức và những người cần chú ý trước. Bấm một mức để lọc danh sách.
2. Mở hồ sơ hoặc ca để xem lý do, câu nói gốc và diễn biến 7 ngày.
3. Mô phỏng một cuộc gọi, kể “Bác hơi chóng mặt” với hồ sơ tăng huyết áp rồi xem mức thay đổi.

## Demo tự động xử lý khi mức nguy cơ thay đổi

Mở cổng bác sĩ và điện thoại người bệnh ở hai cửa sổ cạnh nhau. Dùng hồ sơ **Đỗ Thị Thu** (NB-0009), đang ở mức 🟢.

1. **Bác sĩ** · Ở **Tổng quan**, tiếp nhận ca khẩn mẫu đang chờ nếu có, rồi mở hồ sơ NB-0009 để thấy mức 🟢.
2. **Người bệnh** · Mở `/patient?person=9`, nhận cuộc gọi, xác minh năm sinh mẫu **1957** rồi nói “Bác đau tức ngực, khó thở”.
3. **Bác sĩ** · Không cần tải lại trang. Thanh đỏ hiện tên người bệnh, mã ca và đồng hồ đếm ngược. Hồ sơ chuyển sang 🔴.
4. Bấm **Tiếp nhận ngay**, xử lý, rồi đóng ca kèm ghi chú.
5. Mở **Lịch sử mức nguy cơ và xử lý** trong ca hoặc hồ sơ để xem toàn bộ các bước.

Để thử **chuyển dự phòng**, lặp lại bước 2 và không tiếp nhận. Sau 45 giây, thanh đỏ báo đã chuyển người trực dự phòng. Quản trị viên đổi thời hạn ở **Ca trực & Đầu số**.

| Mức                | Hệ thống tự làm                                         |
| ------------------ | ------------------------------------------------------- |
| 🟢 Ổn định         | Giữ nguyên lịch gọi định kỳ                             |
| 🟡 Cần theo dõi    | Đề xuất gọi hỏi thăm bổ sung, bác sĩ duyệt hoặc bỏ qua  |
| 🟠 Cần can thiệp   | Mở ca và báo bác sĩ                                     |
| 🔴 Khẩn cấp        | Mở ca khẩn, báo người trực, quá hạn thì chuyển dự phòng |
| ⚪ Chưa đủ dữ liệu | Đưa vào danh sách cần gọi để thu thập thêm              |

Thông báo và liên hệ 115 đều là mô phỏng. Tiêu chí là bản nháp và [cần chuyên gia y tế thẩm định](../datasets/RISK.md) trước khi dùng với bệnh nhân thật.

## Demo mất phản hồi giữa cuộc gọi

Mở `/doctor` và `/patient?person=9` ở hai cửa sổ. Nên cấu hình VNPT SmartVoice để dùng rảnh tay. Khi chưa có, trang gọi vẫn theo dõi qua thao tác chạm và gõ chữ.

1. **Người bệnh** · Nhận cuộc gọi, xác minh **1957**, bật **trò chuyện rảnh tay** rồi nói “Bác đang thấy đau ngực, khó thở quá cháu ơi”.
2. **Bác sĩ** · Thanh đỏ báo ca khẩn ngay, không chờ đo im lặng.
3. **Người bệnh** · Im lặng. Sau khoảng 5 giây, trợ lý hỏi “Bác ơi, bác còn nghe cháu nói không ạ?”. Tiếp tục im lặng thêm 8 giây.
4. **Bác sĩ** · Thanh đỏ thêm giờ mất phản hồi, nguyên nhân và trạng thái gọi lại. Mở ca để xem lời cuối, micro, kết nối gần nhất và lịch sử cảnh báo.
5. **Người bệnh** · Sau 10 giây, máy đổ chuông gọi lại. Nghe máy và xác minh, cổng bác sĩ báo đã liên lạc lại được.

| Tình huống                              | Hệ thống làm                                                                                                |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Đang nói rồi ngừng khi chưa hết câu     | Hỏi còn nghe máy không, giữ phần đã nghe để ghép với câu tiếp theo                                          |
| Báo dấu hiệu nguy hiểm rồi mất phản hồi | Giữ ca khẩn, báo thêm cho bác sĩ, xếp gọi lại sớm                                                           |
| Im lặng ở cuộc gọi thường               | Hỏi lại hai lần rồi mới dừng, sau đó gọi lại                                                                |
| Micro bị chặn, tắt tiếng hoặc bị rút    | Báo lỗi thiết bị cho hai bên và chuyển sang nút bấm                                                         |
| Mất Internet hoặc đóng trang            | Máy chủ tự nhận ra khi hết tín hiệu, xếp gọi lại. Câu chưa gửi được gửi bù khi có mạng                      |
| Mạng đứt đúng lúc hỏi lại               | Trang gọi gửi lại tín hiệu tới khi máy chủ xác nhận, mỗi tín hiệu chỉ tính một lần, rồi hỏi lại thành tiếng |
| Người bệnh gác máy                      | Ghi nhận kết thúc, ca đang mở giữ nguyên                                                                    |

Tự gọi lại là mô phỏng trên trang web, không gọi ra số điện thoại. Quá số lần gọi, hệ thống mở ca hoặc nhắc bác sĩ liên hệ trực tiếp. Quản trị viên đổi các ngưỡng ở **Ca trực & Đầu số**. Đây là số của bản thử, [cần chuyên gia y tế thẩm định](../datasets/RISK.md#ngưỡng-giám-sát-cuộc-gọi).

## Demo AI nhớ người bệnh qua ba ngày

```bash
npm run demo:memory
```

Lệnh này dựng một kho riêng `data/demo-tri-nho.sqlite`, chạy sẵn cuộc gọi của hôm kia và hôm qua qua đúng bộ hội thoại, in lời thoại ra màn hình rồi mở máy chủ ở cổng 3220. Bạn gọi cuộc thứ ba. Kho đang dùng không bị đụng tới.

1. **Hôm kia** · Bác Thu kể “Hôm nay bác hơi chóng mặt, sáng nay bác quên uống thuốc”. Hệ thống ghi hai điều và mở ca. Bác sĩ thêm một câu cần hỏi.
2. **Hôm qua** · Sau khi xác minh, AI hỏi lại chóng mặt, rồi chuyện uống thuốc, câu của bác sĩ và câu theo bệnh nền. Bác báo đã đỡ.
3. **Hôm nay** · Mở `/patient?person=9`, thử xác minh sai để thấy AI không nhắc gì tới bệnh, rồi xác minh **1957**. AI nhớ là đã đỡ và hỏi tiếp. Trả lời “Hết hẳn rồi cháu”.
4. **Bác sĩ** · Mở hồ sơ người bệnh, phần **Điều AI ghi nhớ**. Chọn **Nguồn và lịch sử** để xem từng lần thay đổi, bấm vào cuộc gọi để tới đúng câu nói gốc. Sửa, bỏ hoặc thêm chỉ dẫn rồi gọi lại để thấy AI dùng bản mới.

| Thông tin            | AI dùng để                                                                   |
| -------------------- | ---------------------------------------------------------------------------- |
| Tuổi, giới tính      | Chọn xưng hô, bác sĩ có thể đổi                                              |
| Triệu chứng chưa hết | Hỏi lại, tối đa hai điều mỗi cuộc gọi. Dấu hiệu khẩn đứng trước              |
| Đơn thuốc            | Hỏi đã uống thuốc chưa. Hai lần liền đã uống thì ba ngày sau mới hỏi lại     |
| Bệnh nền và số đo    | Chọn câu trong phác đồ đã duyệt, kèm số đo gần nhất                          |
| Chỉ dẫn của bác sĩ   | Câu kết thúc bằng dấu hỏi thì AI hỏi, còn lại đọc nguyên văn ở cuối cuộc gọi |
| Lịch tái khám        | Nhắc khi còn từ 7 ngày trở xuống                                             |

Điều người bệnh đã nói trong ngày thì không hỏi lại, trừ dấu hiệu khẩn. Người bệnh báo đỡ không tự đóng ca. Trước khi xác minh, AI không đọc và không ghi trí nhớ. Lời kể của những lần trước và tên người bệnh không gửi tới mô hình ngôn ngữ hay dịch vụ phân tích, còn dịch vụ giọng nói nhận câu cần đọc đã bỏ tên. AI chỉ nhớ các cuộc gọi từ bản cập nhật này trở đi.

## Demo báo cáo sức khỏe cho bác sĩ

```bash
npm run demo:report
```

Lệnh này dựng một kho riêng `data/demo-bao-cao.sqlite` với 30 ngày cuộc gọi của bác Huy, chạy qua đúng bộ hội thoại, rồi mở máy chủ ở cổng 3221. Kho đang dùng không bị đụng tới.

1. **Đầu ngày** · Mở `/doctor`. **Báo cáo đầu ngày** ghi hôm nay có bao nhiêu người cần ưu tiên, vì sao, ai tăng mức so với hôm qua và bao nhiêu người đã được xem.
2. **Đọc báo cáo** · Chọn **Xem tổng hợp** ở dòng Vũ Quốc Huy. Trang có đoạn tổng hợp, nội dung cần xem xét, số liệu 7 và 30 ngày, diễn biến đáng chú ý và biểu đồ.
3. **Kiểm nguồn** · Mỗi nhận định có nút **Xem bằng chứng**, mở nguyên văn câu nói, số đo hoặc cuộc gọi gốc. Các câu gạch chân trong đoạn tổng hợp cũng bấm được.
4. **Kiểm định** · Chọn **Sửa** để viết lại hoặc bỏ một nhận định kèm lý do, rồi **Xác nhận báo cáo**. **Lịch sử báo cáo** giữ từng bản, chữ cũ, chữ mới và người sửa.
5. **Có tin mới** · Mở `/patient?person=12`, xác minh **1958** và báo còn chóng mặt. Trang bác sĩ tự có bản mới chờ xem xét, bản đã xác nhận vẫn giữ nguyên.

| Phần                                      | Cách làm                                                                                                                                                  |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Số liệu, xu hướng, bằng chứng             | Máy chủ tính từ cuộc gọi, số đo, [trí nhớ](../src/clinical/memory.js) và [mức nguy cơ](../datasets/RISK.md). Điều bác sĩ đã bỏ khỏi trí nhớ thì không đếm |
| Câu chữ                                   | VNPT GenAI chỉ nối các nhận định có sẵn thành đoạn văn                                                                                                    |
| Khi GenAI tắt, lỗi hoặc trả lời sai khuôn | Dùng câu mẫu, báo cáo vẫn đủ nội dung                                                                                                                     |
| Quyền                                     | Bác sĩ xem, sửa và xác nhận. Điều dưỡng chỉ xem. Quản trị viên không mở được báo cáo cá nhân và danh sách ưu tiên                                         |

GenAI nhận các mã như `{f1}` kèm chủ đề, ví dụ “báo chóng mặt (số lần)”. Tên, số đo và lời kể không được gửi đi. Câu trả lời chỉ được dùng khi có đủ mọi mã và mọi từ còn lại nằm trong danh sách từ nối cho phép, nên nếu GenAI thêm con số, chẩn đoán hay lời khuyên về thuốc thì hệ thống bỏ câu đó và dùng câu mẫu.

Số lần uống thuốc là theo lời người bệnh, không phải số viên đã uống. [Ngưỡng xu hướng](../datasets/RISK.md#xu-hướng-trong-báo-cáo) là bản nháp, cần chuyên gia y tế thẩm định.

## Theo dõi quá tải với vai quản trị viên

1. Mở **Cổng quản trị viên** ở `/admin`, có thể đặt cạnh cửa sổ của bác sĩ.
2. Ở **Giám sát**, so số ca đang mở với ngưỡng tiếp nhận và xem **Việc cần chú ý**.
3. Chọn **Gọi thêm bác sĩ** để nâng ngưỡng. Thông báo là mô phỏng. Chọn **Về định biên chuẩn** khi hết quá tải.

## Demo xuyên suốt bằng giọng nói

Mở `/doctor`, `/patient` và `/admin` cạnh nhau. Chỉ dùng tên và số liệu giả.

1. Bác sĩ mở **Người bệnh**, chọn **Thêm người bệnh**, điền thông tin giả rồi chọn **Tạo hồ sơ**.
2. Chọn **Gọi người bệnh**, sau đó **Mở điện thoại bác này**. Điện thoại đổ chuông. Quá 30 giây không ai nghe thì tính là cuộc gọi nhỡ.
3. Người thử đã đồng ý bấm nghe máy, chọn năm sinh, bật **trò chuyện rảnh tay** và nói vào micro: “Tôi hơi mệt”, sau đó “Hôm nay tôi đau ngực và khó thở”.
4. Cổng bác sĩ hiện cảnh báo đỏ. Chọn **Tiếp nhận ngay**, rồi mở hồ sơ để xem mức nguy cơ và báo cáo AI vừa cập nhật.
5. Quản trị viên mở **Trạng thái dịch vụ** để xem dịch vụ nào đang chạy và mỗi lượt nói mất bao lâu.

## Trạng thái dịch vụ

Mục này nằm trong cổng quản trị viên và theo dõi tám dịch vụ: Speech to Text, Text to Speech, SmartBot, GenAI, SmartReader, eKYC, Database và Medical RAG.

| Trạng thái                   | Ý nghĩa                                                               |
| ---------------------------- | --------------------------------------------------------------------- |
| Đã cấu hình, chưa kiểm tra   | Có khóa nhưng chưa gọi thử. Chưa thể kết luận là dùng được.           |
| Kết nối thành công           | Lần kiểm tra hoặc cuộc gọi gần nhất nhận được kết quả hợp lệ.         |
| Sai thông tin xác thực       | VNPT từ chối khóa.                                                    |
| Khóa hết hạn, hết hạn mức    | Chỉ hiện khi VNPT trả về thông tin này hoặc khóa có ghi ngày hết hạn. |
| Quá thời gian phản hồi       | Dịch vụ không trả lời kịp.                                            |
| Đang dùng phương án dự phòng | Chưa có khóa. Trang ghi rõ cuộc gọi đang dùng cách nào thay thế.      |

Mỗi lần **Kiểm tra** gửi một câu mẫu hoặc ảnh giả lập tới VNPT và có thể tính vào hạn mức. Trang không nhận khóa bí mật. Phần **Mỗi lượt nói mất bao lâu** tính trung vị và P95 của 7 ngày gần nhất, đồng thời chỉ ra công đoạn chậm nhất. Hệ thống chỉ lưu mã cuộc gọi và số mili giây.

## Đánh giá chất lượng AI

Mục này nằm trong cổng quản trị viên. Trang so điểm hiện tại với mục tiêu, tách theo miền và cho xem từng câu: câu gốc, chữ máy nghe được, ý định và mức nguy cơ mong đợi so với thực tế, môi trường thu, nguyên nhân sai và kết quả sau khi sửa. Lỗi được chia năm nhóm: Âm thanh, Speech to Text, Hiểu ý định, Phân loại nguy cơ và Xử lý hội thoại.

- Cột **Lần chấm đầu** là điểm trước khi sửa. Cột **Bản đang chạy** được máy chủ chấm lại bằng mã hiện tại, nên sửa luật xong là thấy ngay câu nào đúng hơn hoặc sai đi.
- Điểm so với mục tiêu lấy từ [bộ kiểm tra độc lập](../datasets/README.md#bộ-kiểm-tra-độc-lập-và-bộ-cải-thiện), không lấy từ bộ dùng để sửa luật.
- Có bản thu người thật thì bấm **Tải kết quả bản thu**. Tệp chỉ có mã câu, mã người đọc và chữ máy nghe được.

Các chỉ số này phục vụ đánh giá kỹ thuật, chưa thay thế việc thẩm định y tế.

## So sánh mô hình AI với bộ luật

Bật [AI Service](../ai-service/README.md) trước, đợi dòng trạng thái báo **Đang hoạt động**.

1. Ở cổng bệnh nhân, gọi và trả lời vài câu, thử cả cách nói địa phương như “Tui chưa uống mô”.
2. Ở cổng bác sĩ, mở **So sánh mô hình AI**. Mỗi câu có nhãn của bộ luật, PhoBERT và XLM-R, cùng đánh giá **Đồng thuận**, **Cần xem lại** hoặc **Ưu tiên xem xét**.
3. Chọn nhãn đúng rồi bấm **Xác nhận**. Bấm **Xuất** để lấy các câu đã xác nhận cho lần huấn luyện sau.
4. Ở cổng quản trị viên, mở **Đánh giá chất lượng AI → So sánh mô hình** để xem tỷ lệ đồng thuận và độ trễ. Vai này không thấy câu nói của người bệnh.
5. Tắt AI Service rồi gọi lại với câu “đau ngực quá”. Cuộc gọi vẫn mở ca khẩn, trang báo **Mất kết nối**.

## Giám sát Multi-Agent

1. Ở cổng quản trị viên, mở **Giám sát Multi-Agent**. Mở `/patient?person=9` ở cửa sổ bên cạnh.
2. Nhận cuộc gọi, xác minh bằng **1957** rồi trả lời vài câu. Sơ đồ sáng theo từng Agent ngay khi lượt nói đang chạy.
3. Xem bảng: mỗi Agent ghi rõ dùng **API thật**, **Nội bộ** hay **Dự phòng**, và mất bao lâu. PhoBERT và XLM-R nằm riêng ở phần **Shadow Mode**.
4. Nói “Tự nhiên đau ngực quá”. A3 chuyển đỏ, A11 mở ca khẩn, A2 ghi **Không cần chạy** vì câu khẩn không chờ dịch vụ ngoài.
5. Bấm **Phát lại phiên** để xem lại từ đầu. Chọn phiên cũ ở ô **Phiên gọi**.

Nếu cơ sở dữ liệu không ghi được, trang hiện **Lịch sử Agent chưa đồng bộ** kèm số lượt đang giữ tạm và nút **Thử lưu lại**.

Trang không có tên, lời nói, tên thuốc hay số đo, vì quản trị viên không có quyền đọc hồ sơ. Căn cứ được ghi ở dạng “Khớp luật dấu hiệu khẩn”. Câu nói gốc nằm trong hồ sơ ở cổng bác sĩ.

## Thử nghiệm thực địa với người thật

Mục này nằm trong cổng quản trị viên, dành cho đợt thử 30 người, mỗi miền 10 người, ưu tiên người lớn tuổi. **Hiện chưa có người tham gia nào**, nên báo cáo ghi “Chưa có dữ liệu” ở từng dòng.

1. Xin đồng ý của người tham gia rồi [thu 10 câu cho mỗi người](../datasets/README.md#bộ-300-câu-thực-địa).
2. Mở `/patient` trên điện thoại, chọn một hồ sơ mẫu. Ở **Thử nghiệm thực địa**, chọn mã người tham gia, nhập số hồ sơ đó và bấm **Mở phiên**.
3. Cho người tham gia làm ba việc: nghe cuộc gọi hỏi thăm tự động, chủ động gọi tư vấn, ngắt lời trợ lý. Bấm **Bắt đầu** trước mỗi việc và ghi kết quả sau khi gác máy.
4. Đưa máy cho người tham gia chấm sáu câu, mỗi câu từ 1 đến 5.

Hệ thống tự lấy số đo từ cuộc gọi: có hoàn thành không, mỗi lượt phản hồi mất bao lâu, ngắt lời được mấy lần. Báo cáo gồm độ chính xác theo miền, nhóm tuổi và thiết bị, tỷ lệ sót và báo nhầm câu khẩn, độ trễ trung vị và P95, tỷ lệ cuộc gọi hoàn thành, mức độ hài lòng. Giọng máy không được tính vào báo cáo này.

Phiên chỉ lưu mã như `B01`, nhóm tuổi, thiết bị, số đo và điểm chấm. **Rút đồng ý** xóa phiên và mọi câu đã chấm của mã đó. Bản thu nằm trong thư mục của bạn phải xóa riêng.

Đây là thử nghiệm kỹ thuật và trải nghiệm người dùng, chưa thay thế đánh giá lâm sàng của chuyên gia y tế.

## Sáu tình huống nên thử

| Tình huống                 | Thao tác hoặc lời thoại mẫu                                               | Điều cần quan sát                                                                                  |
| -------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Hỏi thăm định kỳ           | “Hôm nay bác vẫn khỏe.”                                                   | Câu hỏi theo hồ sơ và nhu cầu hỗ trợ tiếp theo.                                                    |
| Cuộc gọi nhỡ               | Chọn **Không bắt máy** rồi **Gọi lại phòng khám**.                        | Hệ thống yêu cầu xác minh lại trước khi tiếp tục.                                                  |
| Triệu chứng nhẹ            | “Tôi hơi mệt.”                                                            | Trợ lý hỏi thêm về thời điểm và diễn biến.                                                         |
| Tình trạng nặng hơn        | “Hôm nay tôi mệt hơn hôm qua nhiều.”                                      | Kiểm tra mức ưu tiên và lý do mở ca trên cổng.                                                     |
| Khẩn cấp hoặc mất phản hồi | Bấm **phím 5** hoặc nói “Tôi đau ngực và khó thở”, rồi để yên máy.        | Ca khẩn xuất hiện ngay, sau đó trợ lý hỏi lại và cổng bác sĩ báo mất phản hồi.                     |
| Tư vấn sức khỏe            | Chọn **Hỏi về sức khỏe**, hỏi “Đau đầu mấy hôm nay có phải do trời lạnh?” | Trợ lý hỏi về dấu hiệu nguy hiểm trước khi hướng dẫn bước tiếp theo và tránh kết luận nguyên nhân. |

Cửa sổ **Mô phỏng cuộc gọi** của bác sĩ không có micro và nhịp kết nối, nên vẫn dùng mốc minh họa 45 giây trong demo cục bộ. Im lặng chỉ là tín hiệu cần kiểm tra liên lạc, không đủ để kết luận người bệnh ngất.

## Từ cuộc gọi đến hồ sơ theo dõi

| Nghiệp vụ         | Cách CareLoop xử lý                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Điều phối         | Xem theo trạng thái hoặc theo người bệnh. Xem trước danh sách đủ điều kiện trước khi xác nhận. Vào hàng đợi chưa có nghĩa là tổng đài đã gọi. |
| Thuốc và lịch hẹn | Ước tính số thuốc còn lại theo đơn, hỏi người bệnh đếm lại và chuyển chênh lệch cho nhân viên kiểm tra.                                       |
| Nhật ký 60 ngày   | Xem diễn biến số đo theo mốc riêng từng người, so sánh các tuần và lập phiếu theo dõi.                                                        |
| Đối chiếu hồ sơ   | SmartReader đọc ảnh đơn mẫu. Nhân viên kiểm tra nội dung OCR trước khi lưu. Tóm tắt hội thoại là bản nháp để đối chiếu.                       |
| Truy vết          | Mã ca liên kết lời kể, người tiếp nhận, ghi chú, lần gọi lại và kết quả xử lý.                                                                |

## Tra cứu y tế

Trong `/patient`, mở **Tra cứu y tế · Xem nguồn** hoặc vào **Hỏi về sức khỏe** sau khi xác minh. Xem [cách thử, nguồn và giới hạn của kho tri thức](../datasets/KNOWLEDGE.md).

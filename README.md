<div align="center">

<img src="web/logo.svg" alt="" width="80" />

# CareLoop

**Trợ lý thoại tiếng Việt theo dõi sức khỏe người cao tuổi tại nhà**

VNPT AI Hackathon · Vòng 2 · Track 1 — The Dreamer · Y tế và bệnh viện  
Đội **2 Con Báo UIT**

[Chạy thử](#chạy-thử) · [Kịch bản demo](#kịch-bản-demo) · [Thử giọng nói](#thử-giọng-nói) · [Kiến trúc](#kiến-trúc) · [Kiểm thử](#kiểm-thử)

</div>

---

> “Bác còn hai viên thuốc, mà cuối tuần sau mới tới lịch khám.”

Người bệnh đã kể điều mình lo. Ai sẽ kiểm tra đơn thuốc, gọi lại và xác nhận bác đã được hỗ trợ?

CareLoop kết nối cuộc hỏi thăm sau khám với công việc của bác sĩ. Trợ lý hỏi lại khi thông tin chưa rõ, đối chiếu lời kể với hồ sơ mẫu và mở ca khi cần người xử lý. Trên cổng bác sĩ, người trực có thể xem câu nói gốc, nhận ca, ghi cách xử lý và gọi lại. Nếu người bệnh vẫn cần giúp đỡ, ca tiếp tục mở.

| Người bệnh                                                          | Bác sĩ                                                                                       | Quản trị viên                                                                                          |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Nhận cuộc gọi, trả lời bằng giọng nói hoặc chữ, gọi lại khi lỡ máy. | Kiểm định tổng hợp của AI, tiếp nhận ca, đối chiếu thuốc, gọi lại xác nhận và duyệt phác đồ. | Theo dõi quá tải và tài nguyên máy chủ, gọi thêm bác sĩ, quản lý ca trực, kết nối VNPT và khóa ghi âm. |

Mỗi vai có một cổng riêng: `/doctor`, `/admin` và `/patient`. Trang gốc `/` để chọn cổng. Mỗi cổng giữ phiên đăng nhập riêng nên có thể mở cả ba trên một trình duyệt. Quản trị viên chỉ thấy số liệu tổng hợp, không mở được hồ sơ, lời kể hay ca của người bệnh. Quyền từng API nằm trong [bảng phân quyền](src/security/policy.js).

> [!IMPORTANT]
> Đây là bản thử nghiệm với dữ liệu giả lập, chưa được thẩm định lâm sàng. Phím 5 mở ca khẩn trong ứng dụng. **CareLoop không tự gọi 115.** Kết nối tổng đài hai chiều và việc giao cảnh báo tới người trực ngoài thực tế vẫn cần xác minh.

## Chạy thử

Cần **Git** và **Node.js 24 trở lên**. Nếu đã có mã nguồn, mở thư mục chứa `package.json` và bắt đầu từ bước cài thư viện.

```sh
git clone https://github.com/huy-bao-ne/VNPT.git
cd VNPT
npm ci
npm start
```

Mở các cổng cạnh nhau để quan sát cùng một ca. Bản SQLite trên máy cá nhân cho phép thử với hồ sơ mẫu và câu trả lời có sẵn ngay cả khi chưa có khóa VNPT.

| Muốn thử                                     | Cách mở                                             | Địa chỉ                                                                                                                                                                  |
| -------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Theo dõi cả ba cổng                          | `npm start` hoặc `CareLoop.cmd` trên Windows        | [Chọn cổng](http://127.0.0.1:3210/) · [Bác sĩ](http://127.0.0.1:3210/doctor) · [Quản trị viên](http://127.0.0.1:3210/admin) · [Bệnh nhân](http://127.0.0.1:3210/patient) |
| Thử giọng nói trên Windows với dữ liệu riêng | `CareLoop-Web.cmd`                                  | [Chọn cổng](http://127.0.0.1:3215/) · [Bác sĩ](http://127.0.0.1:3215/doctor) · [Quản trị viên](http://127.0.0.1:3215/admin) · [Bệnh nhân](http://127.0.0.1:3215/patient) |
| Thử phân quyền, PostgreSQL và hàng đợi Redis | [Cụm Windows hoặc Docker Compose](deploy/README.md) | [Chọn cổng](http://127.0.0.1:3210/) · [Bác sĩ](http://127.0.0.1:3210/doctor) · [Quản trị viên](http://127.0.0.1:3210/admin) · [Bệnh nhân](http://127.0.0.1:3210/patient) |

**Các cửa sổ phải dùng cùng số cổng trong địa chỉ.** Bản web ở `3215` dùng SQLite riêng và tắt kết nối HIS, vnCallbot. Dừng máy chủ bằng `Ctrl+C` trước khi chạy chế độ khác trên cùng cổng. Trong PowerShell, có thể dùng `npm.cmd` thay cho `npm`.

## Kịch bản demo

### Theo một ca từ lúc sắp hết thuốc đến khi được hỗ trợ

1. **Điện thoại người bệnh** · Chọn một hồ sơ mẫu, nhận cuộc gọi hỏi thăm và xác minh bằng năm sinh hiển thị.
2. **Người bệnh** · Chọn câu về thuốc sắp hết hoặc nhập “Thuốc của bác chỉ còn hai viên”. Trả lời câu hỏi đối chiếu nếu có. Khi hệ thống mở ca, ghi lại mã ca.
3. **Cổng bác sĩ** · Vào **Tổng quan**, tìm đúng mã ca, xem lời kể và chọn **Tiếp nhận ca**. Ghi lại cách xử lý với dữ liệu mẫu.
4. **Bác sĩ** · Xem nhận định của AI, chọn **Đồng ý với AI** hoặc **Điều chỉnh**, rồi chọn **Gọi lại xác nhận**. Quay về điện thoại, nghe máy và xác minh lại.
5. **Đối chiếu kết quả** · Trả lời “Chưa” để thấy ca vẫn mở. Sau khi xử lý, gọi lại và chọn câu xác nhận đã được hỗ trợ. Kiểm tra lịch sử ở cổng bác sĩ.

### Phân loại nguy cơ bốn mức

Cổng bác sĩ xếp người bệnh vào bốn mức: 🟢 ổn định, 🟡 cần theo dõi, 🟠 cần nhân viên y tế can thiệp và 🔴 khẩn cấp. Mức được tính từ triệu chứng, bệnh nền, lịch sử hội thoại và số đo.

1. Ở **Tổng quan**, xem số người từng mức và những người cần chú ý trước. Bấm một mức để lọc danh sách.
2. Mở hồ sơ hoặc ca để xem lý do, câu nói gốc và diễn biến 7 ngày.
3. Mô phỏng một cuộc gọi, kể “Bác hơi chóng mặt” với hồ sơ tăng huyết áp rồi xem mức thay đổi.

### Demo tự động xử lý khi mức nguy cơ thay đổi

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

Thông báo và liên hệ 115 đều là mô phỏng. Tiêu chí là bản nháp và [cần chuyên gia y tế thẩm định](datasets/RISK.md) trước khi dùng với bệnh nhân thật.

### Demo mất phản hồi giữa cuộc gọi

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

Tự gọi lại là mô phỏng trên trang web, không gọi ra số điện thoại. Quá số lần gọi, hệ thống mở ca hoặc nhắc bác sĩ liên hệ trực tiếp. Quản trị viên đổi các ngưỡng ở **Ca trực & Đầu số**. Đây là số của bản thử, [cần chuyên gia y tế thẩm định](datasets/RISK.md#ngưỡng-giám-sát-cuộc-gọi).

### Demo AI nhớ người bệnh qua ba ngày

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

### Theo dõi quá tải với vai quản trị viên

1. Mở **Cổng quản trị viên** ở `/admin`, có thể đặt cạnh cửa sổ của bác sĩ.
2. Ở **Giám sát**, so số ca đang mở với ngưỡng tiếp nhận và xem **Việc cần chú ý**.
3. Chọn **Gọi thêm bác sĩ** để nâng ngưỡng. Thông báo là mô phỏng. Chọn **Về định biên chuẩn** khi hết quá tải.

### Demo xuyên suốt bằng giọng nói

Mở `/doctor`, `/patient` và `/admin` cạnh nhau. Chỉ dùng tên và số liệu giả.

1. Bác sĩ mở **Người bệnh**, chọn **Thêm người bệnh**, điền thông tin giả rồi chọn **Tạo hồ sơ**.
2. Chọn **Gọi người bệnh**, sau đó **Mở điện thoại bác này**. Điện thoại đổ chuông. Quá 30 giây không ai nghe thì tính là cuộc gọi nhỡ.
3. Người thử đã đồng ý bấm nghe máy, chọn năm sinh, bật **trò chuyện rảnh tay** và nói vào micro: “Tôi hơi mệt”, sau đó “Hôm nay tôi đau ngực và khó thở”.
4. Cổng bác sĩ hiện cảnh báo đỏ. Chọn **Tiếp nhận ngay**, rồi mở hồ sơ để xem mức nguy cơ và báo cáo AI vừa cập nhật.
5. Quản trị viên mở **Trạng thái dịch vụ** để xem dịch vụ nào đang chạy và mỗi lượt nói mất bao lâu.

### Trạng thái dịch vụ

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

### Đánh giá chất lượng AI

Mục này nằm trong cổng quản trị viên. Trang so điểm hiện tại với mục tiêu, tách theo miền và cho xem từng câu: câu gốc, chữ máy nghe được, ý định và mức nguy cơ mong đợi so với thực tế, môi trường thu, nguyên nhân sai và kết quả sau khi sửa. Lỗi được chia năm nhóm: Âm thanh, Speech to Text, Hiểu ý định, Phân loại nguy cơ và Xử lý hội thoại.

- Cột **Lần chấm đầu** là điểm trước khi sửa. Cột **Bản đang chạy** được máy chủ chấm lại bằng mã hiện tại, nên sửa luật xong là thấy ngay câu nào đúng hơn hoặc sai đi.
- Điểm so với mục tiêu lấy từ [bộ kiểm tra độc lập](datasets/README.md#bộ-kiểm-tra-độc-lập-và-bộ-cải-thiện), không lấy từ bộ dùng để sửa luật.
- Có bản thu người thật thì bấm **Tải kết quả bản thu**. Tệp chỉ có mã câu, mã người đọc và chữ máy nghe được.

Các chỉ số này phục vụ đánh giá kỹ thuật, chưa thay thế việc thẩm định y tế.

### Thử nghiệm thực địa với người thật

Mục này nằm trong cổng quản trị viên, dành cho đợt thử 30 người, mỗi miền 10 người, ưu tiên người lớn tuổi. **Hiện chưa có người tham gia nào**, nên báo cáo ghi “Chưa có dữ liệu” ở từng dòng.

1. Xin đồng ý của người tham gia rồi [thu 10 câu cho mỗi người](datasets/README.md#bộ-300-câu-thực-địa).
2. Mở `/patient` trên điện thoại, chọn một hồ sơ mẫu. Ở **Thử nghiệm thực địa**, chọn mã người tham gia, nhập số hồ sơ đó và bấm **Mở phiên**.
3. Cho người tham gia làm ba việc: nghe cuộc gọi hỏi thăm tự động, chủ động gọi tư vấn, ngắt lời trợ lý. Bấm **Bắt đầu** trước mỗi việc và ghi kết quả sau khi gác máy.
4. Đưa máy cho người tham gia chấm sáu câu, mỗi câu từ 1 đến 5.

Hệ thống tự lấy số đo từ cuộc gọi: có hoàn thành không, mỗi lượt phản hồi mất bao lâu, ngắt lời được mấy lần. Báo cáo gồm độ chính xác theo miền, nhóm tuổi và thiết bị, tỷ lệ sót và báo nhầm câu khẩn, độ trễ trung vị và P95, tỷ lệ cuộc gọi hoàn thành, mức độ hài lòng. Giọng máy không được tính vào báo cáo này.

Phiên chỉ lưu mã như `B01`, nhóm tuổi, thiết bị, số đo và điểm chấm. **Rút đồng ý** xóa phiên và mọi câu đã chấm của mã đó. Bản thu nằm trong thư mục của bạn phải xóa riêng.

Đây là thử nghiệm kỹ thuật và trải nghiệm người dùng, chưa thay thế đánh giá lâm sàng của chuyên gia y tế.

### Sáu tình huống nên thử

| Tình huống                 | Thao tác hoặc lời thoại mẫu                                               | Điều cần quan sát                                                                                  |
| -------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Hỏi thăm định kỳ           | “Hôm nay bác vẫn khỏe.”                                                   | Câu hỏi theo hồ sơ và nhu cầu hỗ trợ tiếp theo.                                                    |
| Cuộc gọi nhỡ               | Chọn **Không bắt máy** rồi **Gọi lại phòng khám**.                        | Hệ thống yêu cầu xác minh lại trước khi tiếp tục.                                                  |
| Triệu chứng nhẹ            | “Tôi hơi mệt.”                                                            | Trợ lý hỏi thêm về thời điểm và diễn biến.                                                         |
| Tình trạng nặng hơn        | “Hôm nay tôi mệt hơn hôm qua nhiều.”                                      | Kiểm tra mức ưu tiên và lý do mở ca trên cổng.                                                     |
| Khẩn cấp hoặc mất phản hồi | Bấm **phím 5** hoặc nói “Tôi đau ngực và khó thở”, rồi để yên máy.        | Ca khẩn xuất hiện ngay, sau đó trợ lý hỏi lại và cổng bác sĩ báo mất phản hồi.                     |
| Tư vấn sức khỏe            | Chọn **Hỏi về sức khỏe**, hỏi “Đau đầu mấy hôm nay có phải do trời lạnh?” | Trợ lý hỏi về dấu hiệu nguy hiểm trước khi hướng dẫn bước tiếp theo và tránh kết luận nguyên nhân. |

Cửa sổ **Mô phỏng cuộc gọi** của bác sĩ không có micro và nhịp kết nối, nên vẫn dùng mốc minh họa 45 giây trong demo cục bộ. Im lặng chỉ là tín hiệu cần kiểm tra liên lạc, không đủ để kết luận người bệnh ngất.

## Thử giọng nói

### Chuẩn bị API

Tạo `.env` từ [mẫu cấu hình](.env.example) nếu chưa có. Lệnh PowerShell dưới đây giữ nguyên tệp đang dùng.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

| Dịch vụ        | Cấu hình trong `.env`                                          | Cách kiểm tra                                              |
| -------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| SmartVoice STT | Bộ khóa `VNPT_STT_*` và `VNPT_STT_MODE=track1` cho gói Track 1 | Nói một câu mẫu và đối chiếu văn bản nhận được.            |
| SmartBot       | Bộ khóa `VNPT_SMARTBOT_*` và `VNPT_SMARTBOT_BOT_ID`            | Gửi một câu, xem nhãn ý định, phản hồi và thời gian xử lý. |
| SmartVoice TTS | Bộ khóa `VNPT_TTS_*` và giọng mặc định `VNPT_TTS_REGION`       | Nghe phản hồi, đổi vùng giọng hoặc tốc độ rồi so sánh.     |

Mỗi bộ khóa có `TOKEN_ID`, `TOKEN_KEY` và `ACCESS_TOKEN` riêng. Khởi động lại máy chủ sau khi sửa cấu hình. Trạng thái **Đã cấu hình** chỉ cho biết ứng dụng đã tìm thấy thông tin cần thiết. Mở **Trạng thái dịch vụ** trong cổng quản trị viên và chọn **Kiểm tra tất cả** để xác nhận quyền truy cập.

> [!CAUTION]
> Dùng câu và hồ sơ giả. Khi bật API, âm thanh hoặc văn bản có thể được gửi ra ngoài và dùng hạn mức dịch vụ. Không đưa khóa, tệp `.env`, thư mục `data/` hoặc hồ sơ thật lên GitHub.

### Chọn cách trò chuyện

- **Thử từng câu** · Tại `/patient`, mở phần **Thử hội thoại trực tiếp**. Bấm **Bấm để nói**, dừng ghi, sửa lời nhận dạng rồi chọn **Gửi SmartBot**. Chọn **Nghe bằng SmartVoice** để thử đầu ra. Mỗi câu là một lượt thử riêng, không tạo ca.
- **Thử cả cuộc gọi** · Nhận cuộc gọi, xác minh năm sinh mẫu rồi chọn **Bật trò chuyện rảnh tay**. Cho phép micro. Người bệnh có thể nói chen bất cứ lúc nào: trợ lý im ngay, nghe lời mới và bỏ câu đang đọc. **Loa ngoài · chống vọng** giúp máy không nhầm tiếng loa với tiếng người bệnh, khi dùng tai nghe thì bỏ chọn. Nút **Dừng đọc để tôi nói** vẫn dùng được. Nếu hay ngắt quãng giữa câu, chọn **Chờ lâu hơn khi tôi nói chậm**. Lời nói được gửi tự động sau khoảng nghỉ. Chọn **Tắt rảnh tay** để quay lại chế độ xem trước từng câu.
- **Thử gọi tới số di động** · Đọc [điều kiện thử tổng đài](deploy/PHONE.md) trước. Cần quyền riêng, số nhận đã đồng ý và giao diện kết nối được nhà cung cấp xác nhận. Thử giọng nói trên web không quay số.

<details>
<summary><strong>Khi không nghe được giọng hoặc không thấy ca mới</strong></summary>

| Hiện tượng                           | Kiểm tra trước                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Không bật được micro                 | Dùng địa chỉ loopback trong bảng chạy thử, cấp quyền micro và kiểm tra thiết bị đầu vào.               |
| Có lời nhận dạng nhưng chưa rõ nguồn | Khi thiếu khóa STT, trình duyệt có thể dùng dịch vụ nhận dạng riêng. Kiểm tra lại trong phần thử VNPT. |
| SmartBot không trả nhãn              | Kiểm tra Bot ID, quyền của bộ khóa và câu gửi sau khi lọc thông tin nhận dạng.                         |
| Rảnh tay tự dừng                     | Chế độ này dừng khi chuyển tab, gác máy, nhận dạng lỗi hoặc không phát hiện lời nói trong 15 giây.     |
| Cổng không có ca vừa thử             | Kiểm tra cổng, hồ sơ mẫu và mã ca. Phần thử SmartBot độc lập không ghi ca vào hàng đợi.                |

</details>

## Kiến trúc

```mermaid
flowchart TD
  A["Điện thoại người bệnh"] --> B["Nhận giọng nói hoặc văn bản"]
  B --> C{"Phím 5 hoặc tín hiệu khẩn rõ ràng?"}
  C -->|Có| D["Mở ca khẩn"]
  C -->|Không| E{"Đã xác minh?"}
  E -->|Chưa| F["Xác minh người nghe"]
  F --> A
  E -->|Rồi| G["Đánh giá rủi ro và nhận diện ý định"]
  G --> H{"Cần người trực xử lý?"}
  H -->|Không| I["Hỏi thêm hoặc kết thúc"]
  H -->|Có| J["Mở ca theo mức ưu tiên"]
  D --> K["Hàng đợi bác sĩ"]
  J --> K
  K --> L["Nhận ca và gọi lại xác nhận"]
  L --> M{"Đã được hỗ trợ?"}
  M -->|Chưa| K
  M -->|Rồi| N["Đóng ca và lưu lịch sử"]
```

**Đường xử lý khẩn** kiểm tra phím 5 và dấu hiệu rõ ràng trước khi chờ phản hồi mô hình. **Đường hội thoại** dùng quy tắc và nhãn ý định để chọn lời thoại soạn sẵn. Nhờ vậy, câu trả lời tự do trong phần thử SmartBot có thể khác lời người bệnh nghe trong cuộc gọi.

### Từ cuộc gọi đến hồ sơ theo dõi

| Nghiệp vụ         | Cách CareLoop xử lý                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Điều phối         | Xem theo trạng thái hoặc theo người bệnh. Xem trước danh sách đủ điều kiện trước khi xác nhận. Vào hàng đợi chưa có nghĩa là tổng đài đã gọi. |
| Thuốc và lịch hẹn | Ước tính số thuốc còn lại theo đơn, hỏi người bệnh đếm lại và chuyển chênh lệch cho nhân viên kiểm tra.                                       |
| Nhật ký 60 ngày   | Xem diễn biến số đo theo mốc riêng từng người, so sánh các tuần và lập phiếu theo dõi.                                                        |
| Đối chiếu hồ sơ   | SmartReader đọc ảnh đơn mẫu. Nhân viên kiểm tra nội dung OCR trước khi lưu. Tóm tắt hội thoại là bản nháp để đối chiếu.                       |
| Truy vết          | Mã ca liên kết lời kể, người tiếp nhận, ghi chú, lần gọi lại và kết quả xử lý.                                                                |

### Demo báo cáo sức khỏe cho bác sĩ

```bash
npm run demo:report
```

Lệnh này dựng một kho riêng `data/demo-bao-cao.sqlite` với 30 ngày cuộc gọi của bác Huy, chạy qua đúng bộ hội thoại, rồi mở máy chủ ở cổng 3221. Kho đang dùng không bị đụng tới.

1. **Đầu ngày** · Mở `/doctor`. **Báo cáo đầu ngày** ghi hôm nay có bao nhiêu người cần ưu tiên, vì sao, ai tăng mức so với hôm qua và bao nhiêu người đã được xem.
2. **Đọc báo cáo** · Chọn **Xem tổng hợp** ở dòng Vũ Quốc Huy. Trang có đoạn tổng hợp, nội dung cần xem xét, số liệu 7 và 30 ngày, diễn biến đáng chú ý và biểu đồ.
3. **Kiểm nguồn** · Mỗi nhận định có nút **Xem bằng chứng**, mở nguyên văn câu nói, số đo hoặc cuộc gọi gốc. Các câu gạch chân trong đoạn tổng hợp cũng bấm được.
4. **Kiểm định** · Chọn **Sửa** để viết lại hoặc bỏ một nhận định kèm lý do, rồi **Xác nhận báo cáo**. **Lịch sử báo cáo** giữ từng bản, chữ cũ, chữ mới và người sửa.
5. **Có tin mới** · Mở `/patient?person=12`, xác minh **1958** và báo còn chóng mặt. Trang bác sĩ tự có bản mới chờ xem xét, bản đã xác nhận vẫn giữ nguyên.

| Phần                                      | Cách làm                                                                                                                                            |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Số liệu, xu hướng, bằng chứng             | Máy chủ tính từ cuộc gọi, số đo, [trí nhớ](src/clinical/memory.js) và [mức nguy cơ](datasets/RISK.md). Điều bác sĩ đã bỏ khỏi trí nhớ thì không đếm |
| Câu chữ                                   | VNPT GenAI chỉ nối các nhận định có sẵn thành đoạn văn                                                                                              |
| Khi GenAI tắt, lỗi hoặc trả lời sai khuôn | Dùng câu mẫu, báo cáo vẫn đủ nội dung                                                                                                               |
| Quyền xem                                 | Chỉ bác sĩ. Quản trị viên không thấy báo cáo cá nhân và danh sách ưu tiên                                                                           |

GenAI nhận các mã như `{f1}` kèm chủ đề, ví dụ “báo chóng mặt (số lần)”. Tên, số đo và lời kể không được gửi đi. Câu trả lời chỉ được dùng khi có đủ mọi mã và mọi từ còn lại nằm trong danh sách từ nối cho phép, nên nếu GenAI thêm con số, chẩn đoán hay lời khuyên về thuốc thì hệ thống bỏ câu đó và dùng câu mẫu.

Số lần uống thuốc là theo lời người bệnh, không phải số viên đã uống. [Ngưỡng xu hướng](datasets/RISK.md#xu-hướng-trong-báo-cáo) là bản nháp, cần chuyên gia y tế thẩm định.

### Bản đồ mã nguồn

| Thành phần | Điểm bắt đầu                                                                                                                                                                                                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Giao diện  | [Chọn cổng](web/home.html) · [Bác sĩ và quản trị viên](web/app.js) · [Điện thoại](web/patient.js) · [Xử lý âm thanh](web/voice-client.js) · [Đo im lặng và kết nối](web/call-monitor.js)                                                                                                   |
| Máy chủ    | [HTTP và điều phối](server.js) · [Đặc tả OpenAPI](openapi/careloop-v1.yaml)                                                                                                                                                                                                                |
| Hội thoại  | [Quy tắc an toàn](src/dialogue.js) · [Phân loại ý định](src/assistant.js) · [Tóm tắt](src/summary.js)                                                                                                                                                                                      |
| Nghiệp vụ  | [Lịch gọi](src/clinical/scheduler.js) · [Giám sát cuộc gọi và gọi lại](src/clinical/call-monitor.js) · [Trí nhớ về người bệnh](src/clinical/memory.js) · [Báo cáo cho bác sĩ](src/clinical/report.js) · [Thuốc](src/medications.js) · [Giao dịch](src/store.js) · [Truy vấn](src/views.js) |
| Dịch vụ    | [Bộ kết nối VNPT](src/vnpt/) · [SmartVoice](src/voice.js) · [Hàng đợi](src/jobs.js)                                                                                                                                                                                                        |
| Vận hành   | [Cài đặt và phân quyền](deploy/README.md) · [Dữ liệu mẫu](datasets/README.md) · [Kiểm thử tự động](tests/)                                                                                                                                                                                 |

## Tra cứu y tế

Trong `/patient`, mở **Tra cứu y tế · Xem nguồn** hoặc vào **Hỏi về sức khỏe** sau khi xác minh. Xem [cách thử, nguồn và giới hạn của kho tri thức](datasets/KNOWLEDGE.md).

## Kiểm thử

Chạy tại thư mục gốc. Các lệnh trong bảng dùng cú pháp npm phổ biến trên Linux và macOS. Trên Windows có thể dùng `npm.cmd`.

| Lệnh                      | Phạm vi                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `npm test`                | Chạy bộ kiểm thử tự động cho nghiệp vụ và tích hợp.                                                                      |
| `npm run test:eval`       | Đánh giá các kịch bản trên bộ dữ liệu mẫu.                                                                               |
| `npm run test:ui`         | Kiểm tra giao diện bằng Playwright. Đặt `BROWSER_PATH` nếu cần chỉ định trình duyệt.                                     |
| `npm run test:calls`      | Chạy bảy tình huống mất liên lạc trên trình duyệt với micro giả lập.                                                     |
| `npm run test:memory`     | Gọi cuộc thứ ba trong demo ba ngày, rồi xem nguồn và sửa trí nhớ ở cổng bác sĩ.                                          |
| `npm run test:report`     | Đi hết quy trình báo cáo trên trình duyệt với dịch vụ GenAI giả lập. Thêm `-- --no-genai` để thử câu mẫu.                |
| `npm run test:e2e`        | Chạy sáu kịch bản xuyên suốt cả ba cổng bằng micro giả lập và VNPT giả.                                                  |
| `npm run test:e2e:repeat` | Chạy sáu kịch bản 10 lần liên tiếp, dừng ở lần lỗi đầu tiên.                                                             |
| `npm run test:e2e:live`   | Chạy lại sáu kịch bản đó với VNPT thật theo `.env` và in độ trễ. Có dùng hạn mức.                                        |
| `npm run test:pace`       | Bốn điện thoại gọi cùng lúc trong khi bác sĩ tạo báo cáo, rồi in độ trễ từng công đoạn.                                  |
| `npm run test:pace:live`  | Đo lại như trên với VNPT thật. Có dùng hạn mức.                                                                          |
| `npm run test:barge`      | Người bệnh nói chen khi trợ lý đang đọc, với sáu kiểu phòng và tiếng loa vọng vào micro. Thêm `:live` để dùng VNPT thật. |
| `npm run voice:score`     | Chấm khả năng nghe hiểu trên [bộ 300 câu thực địa](datasets/README.md#bộ-300-câu-thực-địa). Có dùng API thật.            |
| `npm run test:load`       | Đo tải ứng dụng cục bộ trong môi trường thử riêng.                                                                       |
| `npm run test:smartbot`   | Gửi bộ câu thử tới SmartBot bằng khóa trong `.env`. Có dùng API thật.                                                    |
| `npm run test:vnpt`       | Thử chuỗi tổng hợp giọng, nhận dạng và nhận diện ý định qua VNPT. Có dùng API thật.                                      |

### Đọc kết quả đúng phạm vi

- **Dữ liệu huấn luyện** · [Bộ cục bộ](datasets/smartbot-intents.json) gồm 49 câu thuộc 7 ý định. [Bản xuất SmartBot](datasets/smartbot-console.json) gồm 344 câu thuộc 16 ý định. Không dùng bộ nhỏ để ghi đè cấu hình trên console.
- **Nhận diện ý định** · Trong lần đo ghi tại [báo cáo đối chiếu](CARELOOP-REVIEW.md), 12/16 câu chính trả đúng nhãn. Bốn câu thiếu nhãn được ghi riêng. Đây là kết quả trên bộ câu thử nhỏ, chưa đủ để suy rộng cho cuộc gọi thực tế.
- **Độ trễ cuộc gọi với VNPT thật** · Đo ngày 01/01/2027 trên một máy, bốn cuộc gọi cùng lúc, 20 lượt nói, trong khi bác sĩ tạo 9 báo cáo. Người nói là giọng đọc VNPT. Cột cuối là lần đo trước khi tối ưu, chỉ có 5 lượt và dùng bộ câu khác, nên chỉ để tham khảo.

  | Công đoạn                            |               Mục tiêu | Trung vị |      P95 | Trước: trung vị / P95 |
  | ------------------------------------ | ---------------------: | -------: | -------: | --------------------: |
  | Nhận diện giọng nói                  |                 800 ms |   204 ms |   602 ms |          324 / 567 ms |
  | AI xử lý hội thoại                   |               1.000 ms |   0,3 ms | 1.471 ms |        1,1 / 1.399 ms |
  | Tạo giọng đọc câu đầu                |                 800 ms |     0 ms |   804 ms |        289 / 1.924 ms |
  | Từ lúc nói xong tới lúc nghe trả lời | 1.500 ms, P95 3.000 ms |   646 ms | 1.667 ms |      1.643 / 4.845 ms |

  Tổng thời gian đạt mục tiêu. AI còn vượt mục tiêu ở những lượt phải hỏi SmartBot. Giọng đọc gần 0 ms vì câu dùng chung đã đọc sẵn, câu mới vẫn mất từ 0,5 giây.

- **Nói chen** · Với VNPT thật, người bệnh giả nói chen 5 lần trong 5 kiểu phòng: trợ lý im sau 83 đến 145 ms, cả 5 lần nghe đúng và xử lý đúng. Phát lại giọng VNPT đã lưu qua bộ nhận nói chen, trong phòng có loa vọng vừa phải, máy bỏ sót 1/465 lần, và 7.400 lượt chỉ có tiếng loa không lần nào nhầm là người bệnh. Khi loa vọng vào micro to gần bằng tiếng người bệnh, máy còn bỏ sót khoảng 12% và có lần im chậm hơn 300 ms, lúc đó dùng nút **Dừng đọc để tôi nói**. Chưa thử với loa, micro và người thật. Tivi có lời nói ở gần micro vẫn có thể bị nhận là người bệnh.

- **Nghe hiểu lời đáp ngắn** · Đo trên [bộ kiểm tra độc lập](datasets/README.md#bộ-kiểm-tra-độc-lập-và-bộ-cải-thiện), không dùng bộ này để sửa luật.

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

- **Ai đang bị trong câu khẩn** · Trợ lý phân biệt “Con tôi bảo tôi bị méo miệng” với “Vợ tôi đang đau ngực”. Cả hai đều báo khẩn, câu sau mở ca ghi rõ **Báo thay vợ** và không đưa vào nguy cơ hay trí nhớ của người bệnh. Chưa rõ người đó có đang bị không thì trợ lý hỏi lại. Đo trên [bộ thực địa](datasets/README.md#bộ-300-câu-thực-địa), viết riêng và khóa trước khi chấm, chỉ tính câu chữ:

  | Chỉ số                | Mục tiêu | Lần đo đầu |  Hiện tại |
  | --------------------- | -------: | ---------: | --------: |
  | Sót câu khẩn          |        0 |       6/60 |  **0/60** |
  | Báo khẩn nhầm         |        0 |      5/240 | **2/240** |
  | Hiểu đúng câu ngắn    |      97% |      89,4% | **91,9%** |
  | Nhầm “có” với “không” |        0 |          1 |     **0** |

  Cũng bộ này khi giọng máy VNPT đọc trong tiếng ồn giả lập rồi qua Speech to Text thì **còn thấp hơn nhiều**:

  | Chỉ số                | Mục tiêu | Lần đo đầu |  Hiện tại |
  | --------------------- | -------: | ---------: | --------: |
  | Hiểu đúng câu ngắn    |      97% |      75,8% | **77,8%** |
  | Miền Bắc              |      95% |      77,3% | **81,8%** |
  | Miền Trung            |      95% |      71,2% | **71,2%** |
  | Miền Nam              |      95% |      78,8% | **80,3%** |
  | Nhầm “có” với “không” |        0 |          4 |     **1** |
  | Sót câu khẩn          |        0 |       2/60 |  **1/60** |
  | Báo khẩn nhầm         |        0 |      4/240 | **4/240** |

  Bốn câu thực địa bị lộ câu sai đã được chuyển sang bộ cải thiện và thay bằng câu mới, nên hai cột không cùng hẳn một bộ câu. Các câu còn lại không được dùng để sửa luật. Phần lớn lỗi còn lại do Speech to Text. **Chưa đủ cơ sở dùng với người bệnh thật.**

- **Mô hình phân loại ý định** · Đang thử, chưa nối vào cuộc gọi. TF-IDF + Logistic Regression đúng 85,8% trên 330 câu kiểm tra mới, bộ luật đúng 46,7%. Mô hình này vẫn sót câu khẩn nên chưa thay được bộ luật. PhoBERT và XLM-RoBERTa chưa huấn luyện. Cách chạy, dữ liệu và kết quả đầy đủ ở [ml/README.md](ml/README.md).

- **Hiệu năng** · Phép đo SQLite với 10.000 hồ sơ và 100.000 cuộc gọi mô phỏng chỉ phản ánh tải ứng dụng cục bộ. Độ trễ tổng đài, chất lượng nhận dạng tiếng nói và thời gian nhân viên tiếp nhận cần được đo riêng.

---

**Tài liệu liên quan** · [Đối chiếu đề án và giới hạn](CARELOOP-REVIEW.md) · [Triển khai](deploy/README.md) · [Thử tổng đài](deploy/PHONE.md) · [Danh mục dữ liệu](datasets/README.md)

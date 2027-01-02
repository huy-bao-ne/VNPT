# Thử giọng nói

[← Về trang chính](../README.md)

## Chuẩn bị API

Tạo `.env` từ [mẫu cấu hình](../.env.example) nếu chưa có. Lệnh PowerShell dưới đây giữ nguyên tệp đang dùng.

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

## Chọn cách trò chuyện

- **Thử từng câu** · Tại `/patient`, mở phần **Thử hội thoại trực tiếp**. Bấm **Bấm để nói**, dừng ghi, sửa lời nhận dạng rồi chọn **Gửi SmartBot**. Chọn **Nghe bằng SmartVoice** để thử đầu ra. Mỗi câu là một lượt thử riêng, không tạo ca. Câu trả lời tự do của SmartBot ở đây có thể khác lời người bệnh nghe trong cuộc gọi, vì cuộc gọi chỉ dùng lời thoại soạn sẵn.
- **Thử cả cuộc gọi** · Nhận cuộc gọi, xác minh năm sinh mẫu rồi chọn **Bật trò chuyện rảnh tay**. Cho phép micro. Người bệnh có thể nói chen bất cứ lúc nào: trợ lý im ngay, nghe lời mới và bỏ câu đang đọc. **Loa ngoài · chống vọng** giúp máy không nhầm tiếng loa với tiếng người bệnh, khi dùng tai nghe thì bỏ chọn. Nút **Dừng đọc để tôi nói** vẫn dùng được. Nếu hay ngắt quãng giữa câu, chọn **Chờ lâu hơn khi tôi nói chậm**. Lời nói được gửi tự động sau khoảng nghỉ. Chọn **Tắt rảnh tay** để quay lại chế độ xem trước từng câu.
- **Thử gọi tới số di động** · Đọc [điều kiện thử tổng đài](../deploy/PHONE.md) trước. Cần quyền riêng, số nhận đã đồng ý và giao diện kết nối được nhà cung cấp xác nhận. Thử giọng nói trên web không quay số.

<details>
<summary><strong>Khi không nghe được giọng hoặc không thấy ca mới</strong></summary>

| Hiện tượng                           | Kiểm tra trước                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Không bật được micro                 | Dùng địa chỉ loopback trong bảng chạy thử, cấp quyền micro và kiểm tra thiết bị đầu vào.               |
| Có lời nhận dạng nhưng chưa rõ nguồn | Khi thiếu khóa STT, trình duyệt có thể dùng dịch vụ nhận dạng riêng. Kiểm tra lại trong phần thử VNPT. |
| Rảnh tay nghe nhầm câu vừa nói       | Bấm **Sửa** để chỉnh chữ. Nếu đã sang câu khác, bấm **Trả lời lại** hoặc nói “Cháu nghe nhầm rồi”.     |
| SmartBot không trả nhãn              | Kiểm tra Bot ID, quyền của bộ khóa và câu gửi sau khi lọc thông tin nhận dạng.                         |
| Rảnh tay tự dừng                     | Chế độ này dừng khi chuyển tab, gác máy, nhận dạng lỗi hoặc không phát hiện lời nói trong 15 giây.     |
| Cổng không có ca vừa thử             | Kiểm tra cổng, hồ sơ mẫu và mã ca. Phần thử SmartBot độc lập không ghi ca vào hàng đợi.                |

</details>

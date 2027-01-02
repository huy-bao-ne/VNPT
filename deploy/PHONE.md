# Thử một cuộc gọi CareLoop

[← Về trang chính](../README.md)

## Xin quyền

[Portal vòng 2](https://hackathon.vnptai.io/round-2) của đội chưa hiển thị HIS hoặc vnCallbot khi kiểm tra. [Liên hệ BTC](https://vnptai.io/sovereign-intelligence-now) qua vnptai@vnpt.vn hoặc 088 956 1166. [VNPT SCC](https://vnpt.vn/doanh-nghiep/san-pham-dich-vu/he-thong-tong-dai-thong-minh-vnpt-vnpt-scc/) và [VNPT HIS](https://vnpt.vn/doanh-nghiep/giai-phap-cntt/dich-vu-phan-mem-quan-ly-benh-vien-vnpt-his/) có kênh tư vấn 1800 1260.

### Nội dung đề nghị gửi BTC

Kính gửi BTC VNPT AI Hackathon,

Đội 2 Con Báo UIT, Track 1, đang phát triển CareLoop. Đội đã thử được SmartVoice và SmartBot. Xin BTC cho biết đội có thể đăng ký thử vnCallbot hoặc VNPT SCC để thực hiện cuộc gọi ra một số di động của thành viên đã đồng ý không? Đội cần biết cách lấy thông tin xác thực, URL và ví dụ gọi API, đầu số hiển thị, cách đăng ký số nhận thử, mã kịch bản, hạn mức và chi phí. Xin hướng dẫn nhận trạng thái cuộc gọi và kết nối hội thoại hai chiều với SmartBot của đội.

Đội cũng muốn xin môi trường thử VNPT HIS với dữ liệu giả, tài liệu xác thực, mã cơ sở, API lịch hẹn, đơn thuốc và ghi phiếu theo dõi. Xin hướng dẫn nhận khóa qua kênh bảo mật.

Cảm ơn BTC.

## Sau khi có tài liệu

1. Xác minh kịch bản thử chỉ phát lời chào, không gọi lại, không chuyển tiếp, không ghi âm và không đưa dữ liệu người bệnh vào cuộc gọi. Đối chiếu giá với bên cấp quyền.
2. Đối chiếu [bộ kết nối](../src/vnpt/phone-trial.js) với tài liệu được cấp. **Đây là giao diện đề xuất của CareLoop, chưa được VNPT xác nhận.** Chỉ dùng nếu bên cung cấp hoặc cổng trung gian đã triển khai đúng giao diện. Nếu khác, sửa ánh xạ xác thực, nội dung và phản hồi trước khi dùng. Không gửi khóa VNPT cho một cổng bên thứ ba.
3. Điền riêng trong .env tại máy chủ, không đưa vào Git. CARELOOP_TRIAL_ENDPOINT là URL HTTPS đầy đủ, CARELOOP_TRIAL_TOKEN là token của cổng đó, CARELOOP_TRIAL_CALLER là định danh đã cấp, CARELOOP_TRIAL_SCENARIO là mã kịch bản thử và CARELOOP_TRIAL_PHONE là một số di động Việt Nam đã đồng ý. Không dùng khóa STT, TTS, SmartBot hoặc số của hồ sơ mẫu.
4. Chạy `npm run phone:check` để xem cấu hình cục bộ đã che số. Không gửi dữ liệu. Chỉ sau khi đối chiếu bước 2, chạy `npm run phone:trial` và xác nhận tương tác để gửi một POST duy nhất. Giao diện dự kiến dùng Bearer, Idempotency-Key, JSON gồm requestId, to (dạng +84), callerId, scenarioId. Cổng phải trả HTTP 2xx cùng accepted=true và callId dạng chuỗi. Người vận hành cần kiểm tra trạng thái thực tế trên tổng đài, kể cả khi gặp lỗi mạng. Không tự động thử lại.
5. Đường thử riêng không sử dụng HIS, Redis hoặc danh sách chiến dịch. Chưa có luồng âm thanh hai chiều hoặc webhook của nhà mạng. Đường chiến dịch và HIS có hợp đồng riêng trong [tài liệu triển khai](README.md). Để trống VNPT_VNCALLBOT_URL và VNPT_VNCALLBOT_TOKEN khi chỉ thử một số. Chỉ cấu hình VNPT_HIS_URL và VNPT_HIS_API_KEY cho cổng HIS tương thích đã được xác nhận.

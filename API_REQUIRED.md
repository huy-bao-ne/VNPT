# API còn thiếu cho bộ tính năng bệnh viện

[← Về trang chính](README.md)

Các hợp đồng dưới đây là đề xuất, chưa có trong máy chủ. Không dùng tham số chọn hồ sơ mẫu làm bằng chứng định danh. Giới hạn mọi truy vấn theo vai trò, cơ sở và hồ sơ đã được cấp quyền.

| Ưu tiên | Method và endpoint | Request | Response thành công | Quyền | Mục đích |
| --- | --- | --- | --- | --- | --- |
| P0 | GET /api/me/agenda | Phiên gắn với người bệnh, from, until, cursor | {medicines:[{name,times,instructions}],visits:[{at,facility,status}],calls:[{at,status}],nextCursor} | Người bệnh đã xác minh, chỉ chính mình | Lịch và lịch sử ngoài chế độ demo. Hiện chỉ cho xem lịch mẫu với CARELOOP_LOCAL_DEMO=1. |
| P0 | GET /api/people/{id}/clinical-history | from, until, cursor, q | {allergies:[{agent,reaction,verifiedAt}],encounters:[],observations:[{at,spo2,pulse,sys,dia}],notes:[],calls:[],nextCursor} | Bác sĩ được giao hồ sơ | Dị ứng, SpO₂, tiền sử, ghi chú, tìm kiếm toàn bộ thay cho nhật ký gần đây. Trả null nếu chưa được ghi nhận. |
| P1 | GET /api/staff/available | facilityId, at | {staff:[{id,displayName,role,onDuty}]} | Bác sĩ trực | Hiện chỉ chọn bác sĩ chính hoặc dự phòng từ cấu hình ca trực. Cần ID độc lập khi trùng tên. |
| P1 | POST /api/cases/{id}/follow-ups | {dueAt,staffId,note,expectedVersion,requestId} | {taskId,status,dueAt,version} hoặc 409 | Nhân viên có quyền xử lý ca | Giao việc, nhắc hạn và đồng bộ lịch. Hẹn hiện tại lưu bằng sự kiện review_due, không tự quay số. |
| P1 | GET /api/analytics/telephony | from, until, timezone | {attempts,answered,completed,callbacks,meanTalkMs,sampleCount} | Bác sĩ được phép xem tổng hợp | Số liệu tổng đài dựa trên thời điểm kết nối và kết thúc. Hiện chỉ có ước tính theo phase và call_watch. |
| P2 | GET /api/benchmark/versions | dataset, provider | {versions:[{id,measuredAt,sampleCount,accuracy,macroF1,recall,falseAlarms,p50Ms,p95Ms}]} | Bác sĩ xem thống kê | Đồng bộ phép đo mới. Giao diện đang dùng số liệu đã công bố đến 16.4, không chạy benchmark trực tiếp. Báo cáo mới nhất là 16.5. |

## Mở rộng API hiện hữu trong nhánh này

- GET /api/state?page=analytics&from=...&until=... dành cho bác sĩ. Hai mốc Unix mili giây, từ đầu ngày đến trước đầu ngày kế tiếp, tối đa 366 ngày. Trả groups cho báo cáo tổng hợp. Xuất CSV hoặc in PDF tại trình duyệt.
- GET /api/state?page=demo&scenario=1..12 dành cho bác sĩ. Trả ok, steps, actual. Từng lượt sử dụng một worker SQLite trong RAM, không dùng kết nối dữ liệu đang chạy. Mở /doctor đăng nhập trước /demo.
- POST /api/cases/{id}/note giữ trường note và nhận tùy chọn work gồm kind và value. Các loại assign và refer nhận tên trong cấu hình ca trực. review_due dùng Unix mili giây tương lai trong 365 ngày. result ghi lại kết quả. Không thay đổi điều kiện đóng ca.
- GET /api/state?page=home&dashboard=day giữ bốn vị trí đầu của calls, bổ sung số pending ở vị trí 4 tính từ 0. Gọi lại là tập con của tổng cuộc gọi.

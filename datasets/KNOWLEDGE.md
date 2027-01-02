# Kho tra cứu y tế CareLoop

[← Về trang chính](../README.md)

Dùng cho thử nghiệm với hồ sơ giả. Chưa thẩm định lâm sàng. Không dùng để loại trừ bệnh, quyết định điều trị hay điều phối cấp cứu.

## Trải nghiệm

1. Trên Windows, chạy CareLoop-Web.cmd và mở http://127.0.0.1:3215/patient. Mở **Tra cứu y tế · Xem nguồn**, nhập “Cao huyết áp là gì?” hoặc “E11.9”. Kết quả có đường dẫn tới tài liệu và mã bản ghi nếu có. Thử “Tiền tiểu đường và tiểu đường” để thấy câu hỏi làm rõ.
2. Trong **Hỏi về sức khỏe**, xác minh bằng năm sinh mẫu. Hỏi “Tiểu đường là gì?” rồi “Bệnh này có triệu chứng gì?”. Chủ đề chỉ nối từ câu trả lời ngay trước trong cùng cuộc gọi. Khi báo triệu chứng cá nhân, dùng luồng hỏi thăm và kiểm tra an toàn.
3. Thử “I67.8”, một câu xin liều thuốc và một câu chỉ nêu triệu chứng. Không có kết luận chẩn đoán. Ô tra cứu độc lập không tạo ca hoặc gọi ra ngoài.

## Phương pháp

- Danh mục [viết lại từ ViMedical](vn-diseases-vimedical.json) có 40 dòng, 34 mã và 120 câu mẫu. Giữ mã theo bản dữ liệu của dự án, chưa kiểm định ánh xạ ICD. [PB3002/ViMedical_Disease](https://huggingface.co/datasets/PB3002/ViMedical_Disease) ghi [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Giữ ghi công và rà soát quyền trước khi sử dụng ngoài phạm vi phi thương mại.
- Tra cứu cục bộ theo tên không dấu, bí danh và mã. Ưu tiên cụm đầy đủ khi tên lồng nhau. Với câu chưa có tên bệnh, đối chiếu cặp từ liên tiếp theo trọng số log(N/df) với từng câu mẫu. Mốc 4 chỉ dùng để hỏi lại, chưa hiệu chỉnh trên hội thoại thật. Không xếp hạng khả năng mắc bệnh.
- [Kho bằng chứng](medical-evidence.json) gồm các đoạn tiếng Việt do dự án biên soạn từ nguồn công khai. Mỗi hàng lần lượt chứa nhóm mã, cơ quan, đường dẫn rút gọn, tổng quan và đoạn biểu hiện nếu có. Tài liệu có thể ở cấp nhóm bệnh, chưa mô tả đầy đủ các thể bệnh. Mục I67.8 chưa ghép nguồn. Đau đầu có mục riêng. Nhánh khẩn được ưu tiên nên tên như “đau thắt ngực” có thể kích hoạt cảnh báo.
- Bộ trả lời mặc định trích đoạn theo quy tắc. Tùy chọn VNPT GenAI trong ô tra cứu chỉ áp dụng khi có cấu hình và có hai đoạn. Mô hình nhận chủ đề, trọng tâm và đoạn nguồn công khai, trả thứ tự đoạn. Máy chủ loại chỉ mục sai, đoạn trùng và nội dung tự sinh. Nếu lỗi, dùng lại kết quả cục bộ. Đây là RAG trích xuất, không dùng cơ sở dữ liệu vector. Luồng cuộc gọi vẫn sử dụng các dịch vụ thoại và phân loại theo cấu hình hiện có.
- Để bổ sung, rà soát nguồn và phạm vi mã, cập nhật JSON và kiểm thử trước khi khởi động lại. Chạy `node --test tests/knowledge.test.js`. Kiểm thử kỹ thuật không đánh giá độ chính xác lâm sàng.

## Nguồn đối chiếu

Các liên kết dưới đây dẫn tới bài gốc. Nội dung tiếng Việt là bản tóm lược của dự án, không phải bản dịch chính thức.

| Mã theo danh mục | Tài liệu |
| --- | --- |
| I10 | [WHO · hypertension](<https://www.who.int/news-room/fact-sheets/detail/hypertension>) |
| I50.9 I50.0 | [NHS · heart-failure](<https://www.nhs.uk/conditions/heart-failure/>) |
| I25.1 | [NHS · coronary-heart-disease](<https://www.nhs.uk/conditions/coronary-heart-disease/>) |
| I20.9 | [NHS · angina](<https://www.nhs.uk/conditions/angina/>) |
| I21.4 | [NHS · heart-attack](<https://www.nhs.uk/conditions/heart-attack/>) |
| I34.0 | [NHS · heart-valve-disease](<https://www.nhs.uk/conditions/heart-valve-disease/>) |
| I49.9 | [NHS · arrhythmia](<https://www.nhs.uk/conditions/arrhythmia/>) |
| I70.9 | [NHS · atherosclerosis](<https://www.nhs.uk/conditions/atherosclerosis/>) |
| I83.9 | [NHS · varicose-veins](<https://www.nhs.uk/conditions/varicose-veins/>) |
| E11.9 | [WHO · diabetes](<https://www.who.int/news-room/fact-sheets/detail/diabetes>) |
| R73.0 | [CDC · prevention-type-2/prediabetes-prevent-type-2](<https://www.cdc.gov/diabetes/prevention-type-2/prediabetes-prevent-type-2.html>) |
| E11.5 E11.4 | [CDC · diabetes-complications/diabetes-and-your-feet](<https://www.cdc.gov/diabetes/diabetes-complications/diabetes-and-your-feet.html>) |
| E11.3 | [NHS · diabetic-retinopathy](<https://www.nhs.uk/conditions/diabetic-retinopathy/>) |
| E78.5 | [NHS · high-cholesterol](<https://www.nhs.uk/conditions/high-cholesterol/>) |
| E04.2 | [NHS · goitre](<https://www.nhs.uk/conditions/goitre/>) |
| J44.9 | [WHO · chronic-obstructive-pulmonary-disease-(copd)](<https://www.who.int/news-room/fact-sheets/detail/chronic-obstructive-pulmonary-disease-(copd)>) |
| J45.9 | [WHO · asthma](<https://www.who.int/news-room/fact-sheets/detail/asthma>) |
| J42 | [NHS · bronchitis](<https://www.nhs.uk/conditions/bronchitis/>) |
| I64 I63.9 | [NHS · stroke](<https://www.nhs.uk/conditions/stroke/>) |
| H81.9 | [NHS · vertigo](<https://www.nhs.uk/conditions/vertigo/>) |
| M15.9 | [WHO · osteoarthritis](<https://www.who.int/news-room/fact-sheets/detail/osteoarthritis>) |
| M81.9 | [NHS · osteoporosis](<https://www.nhs.uk/conditions/osteoporosis/>) |
| M10.9 M10.0 | [NHS · gout](<https://www.nhs.uk/conditions/gout/>) |
| K21.9 | [NHS · heartburn-and-acid-reflux](<https://www.nhs.uk/conditions/heartburn-and-acid-reflux/>) |
| K25.9 | [NHS · stomach-ulcer](<https://www.nhs.uk/conditions/stomach-ulcer/>) |
| K76.0 | [NHS · non-alcoholic-fatty-liver-disease](<https://www.nhs.uk/conditions/non-alcoholic-fatty-liver-disease/>) |
| B18.1 | [WHO · hepatitis-b](<https://www.who.int/news-room/fact-sheets/detail/hepatitis-b>) |
| N18.9 | [NHS · kidney-disease](<https://www.nhs.uk/conditions/kidney-disease/>) |
| N40 | [NHS · prostate-enlargement](<https://www.nhs.uk/conditions/prostate-enlargement/>) |
| headache | [NHS · headaches](<https://www.nhs.uk/symptoms/headaches/>) |

# AI Service: PhoBERT và XLM-R chạy đối chiếu

[← Về trang chính](../README.md)

Dịch vụ Python nhận một câu hỏi và một lời đáp, trả về nhãn của từng mô hình. CareLoop gọi dịch vụ này **sau khi đã trả lời người bệnh**, chỉ để so sánh với bộ luật.

## Cài và chạy

Cần Python 3.11 và khoảng 2 GB bộ nhớ trống. Chạy tại thư mục gốc:

```powershell
py -3.11 -m venv ai-service/.venv
ai-service/.venv/Scripts/python -m pip install -r ai-service/requirements.txt
ai-service/.venv/Scripts/python ai-service/main.py
```

Trên Linux và macOS, thay `Scripts` bằng `bin`. Sau đó đặt trong `.env` rồi khởi động lại CareLoop:

```ini
AI_SERVICE_URL=http://127.0.0.1:8001
AI_INFERENCE_ENABLED=true
AI_SHADOW_MODE=true
AI_TIMEOUT_MS=500
```

## Trọng số

Trọng số **không nằm trên GitHub** vì nặng 540 MB và 1,1 GB. Chạy [notebook huấn luyện](../ml/careloop-intent.ipynb) trên Kaggle rồi tải thư mục `models` trong mục Output về đúng chỗ:

| Thư mục          | Tệp cần có                                                                                                 |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| `models/phobert` | `model.safetensors`, `config.json`, `tokenizer_config.json`, `vocab.txt`, `bpe.codes`, `added_tokens.json` |
| `models/xlmr`    | `model.safetensors`, `config.json`, `tokenizer_config.json`, `tokenizer.json`                              |

Kiểm tra trọng số có cho đúng kết quả như trên Kaggle không. Lệnh chỉ in số tổng, không in câu nào:

```powershell
ai-service/.venv/Scripts/python ai-service/verify.py phobert 300
ai-service/.venv/Scripts/python ai-service/verify.py xlmr 300
```

Thiếu một mô hình thì mô hình kia vẫn chạy. Thiếu cả hai thì cuộc gọi vẫn bình thường, chỉ không có số liệu so sánh.

## API

| Đường dẫn             | Việc                                                           |
| --------------------- | -------------------------------------------------------------- |
| `GET /health`         | `ok`, `loading` hoặc `degraded`, kèm mô hình đã sẵn sàng       |
| `GET /models`         | Tên, phiên bản và trạng thái từng mô hình                      |
| `POST /predict`       | Một câu, một mô hình: `{"model","question","answer"}`          |
| `POST /predict/batch` | Tối đa 64 câu cho một mô hình                                  |
| `POST /compare`       | Một câu qua mọi mô hình đang sẵn sàng. CareLoop dùng đường này |

Phiên bản có dạng `phobert-bdc8869847f3`, phần sau là mã băm của tệp trọng số. Đổi trọng số thì phiên bản tự đổi.

## An toàn và riêng tư

- **Không ảnh hưởng người bệnh** · CareLoop không chờ dịch vụ và không dùng nhãn của mô hình để trả lời hay phân loại nguy cơ. Dịch vụ chậm, lỗi hoặc tắt thì cuộc gọi vẫn chạy.
- **Che thông tin cá nhân** · CareLoop che tên, số điện thoại, địa chỉ và ngày sinh trước khi gửi. Câu xác minh danh tính không được gửi, trừ khi có dấu hiệu khẩn.
- **Không ghi câu nói vào nhật ký** · Kể cả khi yêu cầu bị từ chối vì sai định dạng.
- **Chỉ nghe trên máy này** · Dịch vụ không có đăng nhập, nên không mở cổng ra mạng ngoài.

## Độ trễ

Đo trên CPU laptop, 2 luồng, 200 câu từ tập dò, chạy `npm run test:models:live`:

| Lượt đo                      | Trung vị |    P95 | Mục tiêu P95 |
| ---------------------------- | -------: | -----: | -----------: |
| PhoBERT                      |    62 ms |  89 ms |       200 ms |
| XLM-R                        |    61 ms |  94 ms |       200 ms |
| Cả hai, tính cả đường truyền |   125 ms | 195 ms |       200 ms |

Cả hai mô hình cộng lại sát mức 200 ms, máy yếu hơn hoặc đang bận có thể vượt. Người bệnh không phải chờ phần này.

**Không dùng bản int8** dù nhanh hơn khoảng hai lần: khi thử trên máy này, bản nén mặc định đổi nhãn khoảng 16% số câu, bản nén kỹ hơn đổi khoảng 9%. Bản đầy đủ cho nhãn giống hệt Kaggle.

## Kiểm thử

```powershell
ai-service/.venv/Scripts/python -m pip install pytest httpx
ai-service/.venv/Scripts/python -m pytest ai-service -q
npm.cmd run test:models
npm.cmd run test:models:live
```

Hai lệnh đầu thử dịch vụ. `test:models` thử tab So sánh mô hình bằng mô hình giả, hiện [đang hỏng](../docs/RESULTS.md#lệnh-kiểm-thử). `test:models:live` cần trọng số thật: đo độ trễ rồi tắt dịch vụ giữa cuộc gọi.

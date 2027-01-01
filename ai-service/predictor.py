"""Nạp trọng số thật và chạy mô hình trên CPU."""

import gc
import hashlib
import threading
import time

import torch

from config import LABELS, MODELS, MODELS_DIR
from preprocessing import encode, segmenter

WEIGHTS = "model.safetensors"
WARM_UP = [("Hôm nay bác còn thấy chóng mặt không ạ?", "Bác đỡ rồi"), ("", "Ừ")]


def fingerprint(file):
    """Mã phiên bản lấy từ chính tệp trọng số, nên đổi trọng số là đổi phiên bản."""
    digest = hashlib.sha256()
    with open(file, "rb") as f:
        while block := f.read(1 << 22):
            digest.update(block)
    return digest.hexdigest()[:12]


class Predictor:
    def __init__(self, key):
        from transformers import AutoModelForSequenceClassification, AutoTokenizer

        folder = MODELS_DIR / key
        if not (folder / WEIGHTS).exists():
            raise FileNotFoundError("Chưa có trọng số")
        self.key = key
        self.title = MODELS[key]
        self.tokenizer = AutoTokenizer.from_pretrained(folder, local_files_only=True)
        self.segment = segmenter(key)
        # Giữ độ chính xác đầy đủ. Đã thử nén int8: nhanh hơn nhưng khoảng 10% số câu bị đổi nhãn.
        model = AutoModelForSequenceClassification.from_pretrained(
            folder, local_files_only=True, dtype=torch.float32
        ).eval()
        if model.config.num_labels != len(LABELS):
            raise ValueError("Trọng số không đúng số nhãn")
        self.model = model
        self.version = f"{key}-{fingerprint(folder / WEIGHTS)}"
        # Mỗi lúc một câu, để các luồng không tranh CPU và làm chậm lẫn nhau.
        self.lock = threading.Lock()
        gc.collect()
        for _ in range(3):
            self.predict(WARM_UP)

    def scores(self, rows):
        ids = encode(self.tokenizer, self.segment, rows)
        pad = self.tokenizer.pad_token_id
        width = max(map(len, ids))
        full = torch.tensor([x + [pad] * (width - len(x)) for x in ids])
        mask = torch.tensor([[1] * len(x) + [0] * (width - len(x)) for x in ids])
        with torch.inference_mode():
            logits = self.model(input_ids=full, attention_mask=mask).logits
        return torch.softmax(logits.float(), -1).tolist()

    def predict(self, rows):
        """Thời gian tính cả tách từ và lúc chờ tới lượt, vì đó là thời gian nơi gọi phải đợi."""
        start = time.perf_counter()
        with self.lock:
            scores = self.scores(rows)
        ms = (time.perf_counter() - start) * 1000
        return [self.answer(p) for p in scores], round(ms, 1)

    def answer(self, p):
        best = max(range(len(LABELS)), key=p.__getitem__)
        return {
            "intent": LABELS[best],
            "confidence": round(p[best], 4),
            "urgent": round(p[LABELS.index("urgent")], 4),
        }

    def info(self):
        return {"key": self.key, "name": self.title, "version": self.version, "ready": True}

"""Cấu hình của AI Inference Service, đọc từ biến môi trường."""

import os
from pathlib import Path

HERE = Path(__file__).resolve().parent
HOST = os.environ.get("AI_HOST", "127.0.0.1")
PORT = int(os.environ.get("AI_PORT", "8001"))
MODELS_DIR = Path(os.environ.get("AI_MODELS_DIR", HERE / "models"))
THREADS = int(os.environ.get("AI_THREADS", "2"))
MAX_BATCH = int(os.environ.get("AI_MAX_BATCH", "64"))
MAX_CHARS = 500

# Thứ tự nhãn phải giống ml/train_transformer.py, đổi thứ tự là sai toàn bộ kết quả.
LABELS = "confirm deny not_done better same worse unsure repeat pause urgent other".split()
MAX_LENGTH = 96
MODELS = {"phobert": "PhoBERT-base", "xlmr": "XLM-RoBERTa-base"}

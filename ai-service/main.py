"""AI Inference Service: PhoBERT và XLM-RoBERTa phân loại ý định lời đáp.

Dịch vụ chỉ trả lời, không lưu và không ghi câu nói ra nhật ký. Kết quả chỉ để đối chiếu.
Chạy: python ai-service/main.py
"""

import logging
import threading
from contextlib import asynccontextmanager
from typing import Annotated, Literal

import torch
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from config import HOST, LABELS, MAX_BATCH, MAX_CHARS, MODELS, PORT, THREADS
from predictor import Predictor

log = logging.getLogger("uvicorn.error")
ready: dict[str, Predictor] = {}
failed: dict[str, str] = {}
loading = threading.Event()


def load():
    """Nạp lần lượt để không cần RAM cho hai mô hình cùng lúc. Một mô hình hỏng thì mô hình kia vẫn chạy."""
    for key in MODELS:
        try:
            ready[key] = Predictor(key)
            log.info("Đã nạp %s", ready[key].version)
        except FileNotFoundError:
            failed[key] = "Chưa có trọng số"
            log.warning("%s: chưa có trọng số trong thư mục models", key)
        except Exception as error:
            failed[key] = "Không nạp được"
            log.error("%s: không nạp được, %s", key, type(error).__name__)
    loading.clear()


@asynccontextmanager
async def lifespan(_):
    torch.set_num_threads(THREADS)
    loading.set()
    threading.Thread(target=load, daemon=True).start()
    yield


app = FastAPI(title="CareLoop AI Inference Service", version="1.0.0", lifespan=lifespan)
Text = Annotated[str, Field(max_length=MAX_CHARS)]
Spoken = Annotated[str, Field(min_length=1, max_length=MAX_CHARS)]


class Turn(BaseModel):
    question: Text = ""
    answer: Spoken


class PredictIn(Turn):
    model: Literal["phobert", "xlmr"] = "phobert"


class BatchIn(BaseModel):
    model: Literal["phobert", "xlmr"] = "phobert"
    items: Annotated[list[Turn], Field(min_length=1, max_length=MAX_BATCH)]


@app.exception_handler(RequestValidationError)
async def invalid(_, error):
    """Lỗi mặc định của FastAPI chép lại nguyên câu vừa gửi, nên chỉ trả vị trí sai."""
    where = [".".join(map(str, e["loc"][1:])) for e in error.errors()]
    return JSONResponse({"detail": "Dữ liệu không hợp lệ", "fields": where}, 422)


def need(key):
    if key not in ready:
        raise HTTPException(503, f"{MODELS[key]} chưa sẵn sàng")
    return ready[key]


@app.get("/health")
def health():
    status = "ok" if len(ready) == len(MODELS) else "loading" if loading.is_set() else "degraded"
    return {"status": status, "ready": list(ready), "failed": failed}


@app.get("/models")
def models():
    rest = [
        {"key": k, "name": name, "version": None, "ready": False}
        for k, name in MODELS.items()
        if k not in ready
    ]
    return {
        "labels": LABELS,
        "models": [m.info() for m in ready.values()] + rest,
    }


@app.post("/predict")
def predict(body: PredictIn):
    model = need(body.model)
    [result], ms = model.predict([(body.question, body.answer)])
    return {"model": model.key, "version": model.version, "ms": ms, **result}


@app.post("/predict/batch")
def predict_batch(body: BatchIn):
    model = need(body.model)
    results, ms = model.predict([(x.question, x.answer) for x in body.items])
    return {"model": model.key, "version": model.version, "ms": ms, "results": results}


@app.post("/compare")
def compare(body: Turn):
    """Chạy mọi mô hình đang sẵn sàng trên cùng một câu."""
    if not ready:
        raise HTTPException(503, "Chưa có mô hình nào sẵn sàng")
    out = {}
    for key, model in list(ready.items()):
        [result], ms = model.predict([(body.question, body.answer)])
        out[key] = {"version": model.version, "ms": ms, **result}
    answers = {x["intent"] for x in out.values()}
    return {"models": out, "agree": len(answers) == 1 if len(out) > 1 else None}


if __name__ == "__main__":
    uvicorn.run(app, host=HOST, port=PORT, access_log=False)

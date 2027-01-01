"""Kiểm thử API không cần trọng số: python -m pytest ai-service -q (cần thêm pytest và httpx)."""

import pytest
from fastapi.testclient import TestClient

import main
from config import LABELS
from predictor import Predictor


class Fake:
    """Thay mô hình thật, trả đúng hình dạng kết quả."""

    def __init__(self, key, intent):
        self.key, self.title, self.version = key, main.MODELS[key], f"{key}-thu"
        self.p = [0.9 if k == intent else 0.01 for k in LABELS]

    def predict(self, rows):
        return [Predictor.answer(self, self.p) for _ in rows], 1.5

    info = Predictor.info


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main, "Predictor", lambda key: Fake(key, "better"))
    main.ready.clear()
    main.failed.clear()
    with TestClient(main.app) as c:
        while main.loading.is_set():
            pass
        yield c


def test_health_and_models(client):
    assert client.get("/health").json() == {
        "status": "ok",
        "ready": ["phobert", "xlmr"],
        "failed": {},
    }
    body = client.get("/models").json()
    assert body["labels"] == LABELS and len(LABELS) == 11
    assert [m["version"] for m in body["models"]] == ["phobert-thu", "xlmr-thu"]


def test_predict_batch_compare(client):
    turn = {"question": "Hôm nay bác còn thấy mệt không ạ?", "answer": "Đỡ rồi"}
    one = client.post("/predict", json={"model": "xlmr", **turn}).json()
    assert one == {
        "model": "xlmr",
        "version": "xlmr-thu",
        "ms": 1.5,
        "intent": "better",
        "confidence": 0.9,
        "urgent": 0.01,
    }
    many = client.post("/predict/batch", json={"items": [turn, turn]}).json()
    assert len(many["results"]) == 2
    both = client.post("/compare", json=turn).json()
    assert list(both["models"]) == ["phobert", "xlmr"] and both["agree"] is True
    main.ready["xlmr"] = Fake("xlmr", "same")
    assert client.post("/compare", json=turn).json()["agree"] is False


def test_one_model_missing(client):
    main.ready.pop("xlmr")
    main.failed["xlmr"] = "Chưa có trọng số"
    assert client.get("/health").json()["status"] == "degraded"
    assert client.post("/predict", json={"model": "xlmr", "answer": "Ừ"}).status_code == 503
    both = client.post("/compare", json={"answer": "Ừ"}).json()
    assert list(both["models"]) == ["phobert"] and both["agree"] is None
    main.ready.clear()
    assert client.post("/compare", json={"answer": "Ừ"}).status_code == 503


@pytest.mark.parametrize(
    "body",
    [{"answer": ""}, {"answer": "bí mật " * 200}, {"answer": "bí mật", "model": "khác"}],
)
def test_errors_never_repeat_the_sentence(client, body):
    r = client.post("/predict", json=body)
    assert r.status_code == 422
    assert "bí mật" not in r.text and r.json()["fields"]
    assert client.post("/predict/batch", json={"items": [{"answer": "a"}] * 65}).status_code == 422

"""So dự đoán của dịch vụ với kết quả Kaggle: python ai-service/verify.py phobert

Chỉ in số tổng, không in câu nào, để các bộ kiểm tra độc lập không bị lộ.
"""

import json
import sys
from pathlib import Path

import torch

from config import LABELS, THREADS
from predictor import Predictor

ML = Path(__file__).resolve().parent.parent / "ml"


def quantile(values, q):
    return sorted(values)[int((len(values) - 1) * q)]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    torch.set_num_threads(THREADS)
    key = sys.argv[1] if len(sys.argv) > 1 else "phobert"
    limit = int(sys.argv[2]) if len(sys.argv) > 2 else None
    rows = json.loads((ML / "corpus" / "eval-sets.json").read_text(encoding="utf-8"))
    past = json.loads((ML / "predictions" / f"{key}.json").read_text(encoding="utf-8"))
    kaggle = {(r["set"], r["id"]): r["p"] for r in past["rows"]}
    assert past["labels"] == LABELS
    model = Predictor(key)
    if limit:
        rows = rows[:: max(1, len(rows) // limit)]
    same, gap, times = 0, [], []
    for r in rows:
        [got], ms = model.predict([(r["question"], r["answer"])])
        p = kaggle[r["set"], r["id"]]
        best = max(range(len(LABELS)), key=p.__getitem__)
        same += got["intent"] == LABELS[best]
        gap.append(abs(got["urgent"] - p[LABELS.index("urgent")]))
        times.append(ms)
    print(f"{model.version}: cùng nhãn với Kaggle {same}/{len(rows)}")
    print(f"Xác suất khẩn lệch trung bình {sum(gap) / len(gap):.4f}, lớn nhất {max(gap):.4f}")
    print(
        f"CPU {THREADS} luồng: "
        f"P50 {quantile(times, 0.5):.1f} ms, P95 {quantile(times, 0.95):.1f} ms"
    )


if __name__ == "__main__":
    main()

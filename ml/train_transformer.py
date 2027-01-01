"""Huấn luyện PhoBERT-base hoặc XLM-RoBERTa-base để phân loại ý định của lời đáp.

Trên Kaggle (GPU T4) dùng ml/careloop-intent.ipynb. Trên máy riêng:
  python ml/train_transformer.py --model phobert --data ml/corpus --out ml/predictions

Tham số và số vòng chỉ được chọn trên tập dò (split = dev). Ba bộ kiểm tra chỉ dùng để ghi dự đoán,
điểm do ml/evaluate.js tính để mọi mô hình được chấm bằng cùng một cách.
"""

import argparse
import json
import random
import statistics
import sys
import time
from pathlib import Path

LABELS = "confirm deny not_done better same worse unsure repeat pause urgent other".split()
MODELS = {
    "phobert": ("PhoBERT-base", "vinai/phobert-base"),
    "xlmr": ("XLM-RoBERTa-base", "FacebookAI/xlm-roberta-base"),
}
MAX_LENGTH = 96


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def macro_f1(gold, got):
    scores = []
    for k in set(gold):
        hit = sum(g == k and p == k for g, p in zip(gold, got))
        said = sum(p == k for p in got)
        count = sum(g == k for g in gold)
        scores.append(2 * hit / (said + count) if hit else 0.0)
    return sum(scores) / len(scores)


def quantile(values, q):
    return sorted(values)[int((len(values) - 1) * q)]


def segmenter(key):
    """PhoBERT học trên chữ đã tách từ (“chóng_mặt”), XLM-R dùng chữ thường."""
    if key != "phobert":
        return lambda text: text
    from pyvi import ViTokenizer

    return lambda text: ViTokenizer.tokenize(text) if text else ""


def encode(tokenizer, segment, rows):
    """Câu hỏi và lời đáp là hai đoạn. Câu hỏi trống thì chỉ đưa lời đáp."""
    out = []
    for r in rows:
        answer = segment(r["answer"]) or "..."
        pair = (segment(r["question"]), answer) if r["question"] else (answer,)
        out.append(tokenizer(*pair, truncation=True, max_length=MAX_LENGTH)["input_ids"])
    return out


def batch_of(torch, ids, pad, device):
    width = max(map(len, ids))
    full = torch.tensor([x + [pad] * (width - len(x)) for x in ids], device=device)
    mask = torch.tensor([[1] * len(x) + [0] * (width - len(x)) for x in ids], device=device)
    return full, mask


def predict(torch, model, ids, pad, device, size=64):
    model.eval()
    out = []
    with torch.inference_mode():
        for i in range(0, len(ids), size):
            full, mask = batch_of(torch, ids[i : i + size], pad, device)
            logits = model(input_ids=full, attention_mask=mask).logits
            out += torch.softmax(logits.float(), -1).cpu().tolist()
    return out


def fit(torch, args, name, train, dev, pad, device, seed):
    from transformers import AutoModelForSequenceClassification, get_linear_schedule_with_warmup

    random.seed(seed)
    torch.manual_seed(seed)
    model = AutoModelForSequenceClassification.from_pretrained(name, num_labels=len(LABELS))
    if args.freeze_embeddings:
        for p in model.base_model.embeddings.parameters():
            p.requires_grad = False
    model.to(device)
    ids, gold = train
    counts = [max(1, gold.count(k)) for k in range(len(LABELS))]
    weight = torch.tensor([(len(gold) / (len(LABELS) * n)) ** 0.5 for n in counts], device=device)
    loss_of = torch.nn.CrossEntropyLoss(weight=weight, label_smoothing=0.05)
    wanted = [p for p in model.parameters() if p.requires_grad]
    optimizer = torch.optim.AdamW(wanted, lr=args.rate, weight_decay=0.01)
    steps = args.epochs * ((len(ids) + args.batch - 1) // args.batch)
    schedule = get_linear_schedule_with_warmup(optimizer, steps // 10, steps)
    half = device == "cuda"
    scaler = torch.amp.GradScaler("cuda", enabled=half)
    best = (-1.0, 0, None)
    for epoch in range(1, args.epochs + 1):
        model.train()
        order = random.sample(range(len(ids)), len(ids))
        for i in range(0, len(order), args.batch):
            chosen = order[i : i + args.batch]
            full, mask = batch_of(torch, [ids[j] for j in chosen], pad, device)
            target = torch.tensor([gold[j] for j in chosen], device=device)
            with torch.autocast(device, dtype=torch.float16, enabled=half):
                logits = model(input_ids=full, attention_mask=mask).logits
            loss = loss_of(logits.float(), target)
            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            torch.nn.utils.clip_grad_norm_(wanted, 1.0)
            scaler.step(optimizer)
            scaler.update()
            schedule.step()
            optimizer.zero_grad(set_to_none=True)
        probs = predict(torch, model, dev[0], pad, device)
        f1 = macro_f1(dev[1], [p.index(max(p)) for p in probs])
        print(f"  hạt giống {seed}, vòng {epoch}: Macro F1 trên tập dò {f1:.4f}", flush=True)
        if f1 > best[0]:
            best = (f1, epoch, {k: v.detach().cpu().clone() for k, v in model.state_dict().items()})
    model.load_state_dict(best[2])
    return model, best[0], best[1]


def cpu_latency(torch, model, tokenizer, segment, rows, pad):
    """Thời gian một câu trên CPU, tính cả tách từ. Đo bản thường và bản nén int8."""
    torch.set_num_threads(2)
    model = model.to("cpu").float().eval()
    nets = [("", model)]
    try:
        quantize = torch.ao.quantization.quantize_dynamic
        nets.append(("_int8", quantize(model, {torch.nn.Linear}, dtype=torch.qint8)))
    except Exception as error:  # Bản PyTorch mới có thể bỏ cách nén này, không được làm mất kết quả.
        print("Không đo được bản int8:", error, flush=True)
    out = {}
    for key, net in nets:
        times = []
        for r in rows[:220]:
            start = time.perf_counter()
            predict(torch, net, encode(tokenizer, segment, [r]), pad, "cpu")
            times.append((time.perf_counter() - start) * 1000)
        times = times[20:]  # Bỏ các lượt khởi động.
        out["p50" + key] = quantile(times, 0.5)
        out["p95" + key] = quantile(times, 0.95)
    return out


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", choices=MODELS, required=True)
    parser.add_argument("--data", default="ml/corpus")
    parser.add_argument("--out", default="ml/predictions")
    parser.add_argument("--save", default="", help="thư mục lưu trọng số, để trống thì không lưu")
    parser.add_argument("--seeds", type=int, default=3)
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--rate", type=float, default=2e-5)
    parser.add_argument("--freeze-embeddings", action="store_true", help="khi GPU ít bộ nhớ")
    args = parser.parse_args()

    import torch
    from transformers import AutoTokenizer

    title, name = MODELS[args.model]
    device = "cuda" if torch.cuda.is_available() else "cpu"
    data = read(Path(args.data) / "intent-train.json")
    tests = read(Path(args.data) / "eval-sets.json")
    tokenizer = AutoTokenizer.from_pretrained(name)
    segment = segmenter(args.model)
    pad = tokenizer.pad_token_id

    def part(split):
        rows = [r for r in data if r["split"] == split]
        return encode(tokenizer, segment, rows), [LABELS.index(r["intent"]) for r in rows]

    train, dev = part("train"), part("dev")
    print(f"{title} trên {device}: {len(train[0])} câu huấn luyện, {len(dev[0])} câu dò", flush=True)
    chosen, scores = None, []
    for seed in range(1, args.seeds + 1):
        model, f1, epoch = fit(torch, args, name, train, dev, pad, device, seed)
        scores.append(f1)
        if chosen is None or f1 > chosen[1]:
            chosen = (model.to("cpu"), f1, epoch, seed)
        del model
        if device == "cuda":
            torch.cuda.empty_cache()
    model, f1, epoch, seed = chosen
    probs = predict(torch, model.to(device), encode(tokenizer, segment, tests), pad, device)
    latency = cpu_latency(torch, model, tokenizer, segment, tests, pad)
    spread = statistics.pstdev(scores)
    note = (
        f"hạt giống {seed}, vòng {epoch}, Macro F1 tập dò {f1:.4f}, "
        f"{args.seeds} hạt giống: {statistics.mean(scores):.4f} ± {spread:.4f}"
    )
    rows = [
        {"set": r["set"], "id": r["id"], "p": [round(x, 6) for x in p]}
        for r, p in zip(tests, probs)
    ]
    result = {"model": title, "labels": LABELS, "latency": latency, "note": note, "rows": rows}
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    file = out / f"{args.model}.json"
    file.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    if args.save:
        folder = Path(args.save) / args.model
        model.save_pretrained(folder)
        tokenizer.save_pretrained(folder)
    print(note)
    print("CPU, mili giây mỗi câu:", {k: round(v, 1) for k, v in latency.items()})
    print("Đã ghi", file)


if __name__ == "__main__":
    main()

"""Đối chiếu câu huấn luyện trên VNPT SmartBot với dữ liệu trong dự án.

python datasets/smartbot-check.py [tệp Export từ console.xlsx]

Kiểm tra trùng nguyên văn, trùng sau chuẩn hóa, xung đột ý định và rò rỉ sang các bộ kiểm thử.
Không in câu nào của bộ kiểm thử, chỉ in số đếm và mã câu huấn luyện.
"""
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
import json
import re
import sys
import unicodedata
from openpyxl import load_workbook

sys.stdout.reconfigure(encoding="utf-8")
root = Path(__file__).resolve().parent
clean = lambda text: unicodedata.normalize("NFC", str(text)).strip()


def fold(text):
    """Bỏ dấu câu, chữ hoa và khoảng trắng thừa. Giữ dấu thanh, vì “bác đỡ” khác “bác đó”."""
    return " ".join(re.sub(r"[^\w\s]", " ", clean(text).lower()).split())


def bare(text):
    """Bỏ cả dấu thanh, dùng để tìm câu gần như giống nhau giữa huấn luyện và kiểm thử."""
    flat = unicodedata.normalize("NFD", fold(text).replace("đ", "d"))
    return "".join(c for c in flat if not unicodedata.combining(c))


def sheet(path):
    rows = load_workbook(path, read_only=True).worksheets[0].iter_rows(min_row=2, values_only=True)
    return [(r[1], clean(r[2])) for r in rows if r[1] and r[2] and clean(r[2])]


def load(name):
    return json.loads((root / name).read_text(encoding="utf-8"))


def digest(rows):
    by = defaultdict(list)
    for intent, text in rows:
        by[intent].append(text)
    return {k: f"{len(v)}:{sha256(chr(10).join(sorted(v)).encode()).hexdigest()[:12]}" for k, v in sorted(by.items())}


before = sheet(root / "smartbot-backup" / "console-1754.xlsx")
added = [(r["intent"], clean(r["text"])) for r in load("smartbot-context.json")]
rows = before + added
report = {"before": len(before), "added": len(added), "total": len(rows), "intents": len({i for i, _ in rows})}

if len(sys.argv) > 1:
    console = sheet(sys.argv[1])
    a, b = Counter(console), Counter(rows)
    report["console"] = {"total": len(console), "missing": sum((b - a).values()), "extra": sum((a - b).values())}

exact = Counter(t for _, t in rows)
report["exactDuplicates"] = sum(n - 1 for n in exact.values())
groups = defaultdict(set)
count = Counter()
for intent, text in rows:
    groups[fold(text)].add(intent)
    count[fold(text)] += 1
report["foldedDuplicates"] = sum(n - 1 for n in count.values())
report["newFoldedDuplicates"] = len({fold(t) for _, t in before} & {fold(t) for _, t in added}) + len(added) - len({fold(t) for _, t in added})
report["intentConflicts"] = sorted(k for k, v in groups.items() if len(v) > 1)

# Bộ kiểm thử: trùng cả dấu là rò rỉ, trùng khi bỏ dấu thì đếm riêng.
tests = {}
def add(name, texts):
    tests[name] = [t for t in texts if t and t.strip()]
def heard(name):
    data = load(name)["heard"]
    return [v if isinstance(v, str) else v.get("text", "") for v in data.values()]
for name in ("intent", "field", "field_stt"):
    eval_rows = json.loads((root.parent / "ml/corpus/eval-sets.json").read_text(encoding="utf-8"))
    eval_rows = eval_rows if isinstance(eval_rows, list) else eval_rows["rows"]
    add(name, [r["answer"] for r in eval_rows if r["set"] == name])
SETS = [("fresh-192", "fresh-192"), ("urgent-150", "urgent-150"), ("context-120", "context-120")]
if (root / "holdout-300.json").exists():
    SETS.append(("holdout-300", "holdout-300"))
for name, file in SETS:
    add(name, [r["text"] for r in load(file + ".json")])
    if (root / (file + "-heard.json")).exists():
        add(name + "-stt", heard(file + "-heard.json"))
mine, mine_bare = {fold(t) for _, t in rows}, {bare(t) for _, t in rows}
new, new_bare = {fold(t) for _, t in added}, {bare(t) for _, t in added}
report["leaks"] = {
    name: {
        "rows": len(texts),
        "same": sum(fold(t) in mine for t in texts),
        "sameNoTone": sum(bare(t) in mine_bare for t in texts),
        "sameFromNew": sum(fold(t) in new for t in texts),
        "sameNoToneFromNew": sum(bare(t) in new_bare for t in texts),
    }
    for name, texts in tests.items()
}
report["digest"] = digest(rows)
(root / "smartbot-check.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps(report, ensure_ascii=False, indent=1))

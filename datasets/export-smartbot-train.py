"""Xuất câu huấn luyện SmartBot thành tệp Excel theo mẫu import, mỗi nhóm một tệp.

python datasets/export-smartbot-train.py            1.200 câu giai đoạn 16.4
python datasets/export-smartbot-train.py --context  1.000 câu giai đoạn 16.5
python datasets/export-smartbot-train.py --g30      3.000 câu giai đoạn 30, bản đã trộn lại câu đệm
python datasets/export-smartbot-train.py --medication  mười ý định về thuốc, giai đoạn 29.1
python datasets/export-smartbot-train.py --g42      266 câu giai đoạn 42: đỡ với nặng, phủ định, người khác
python datasets/export-smartbot-train.py --g48      193 câu giai đoạn 48: các nhóm còn yếu
"""
from pathlib import Path
import json
import sys
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill

root = Path(__file__).resolve().parent
CONTEXT = "--context" in sys.argv
MEDICATION = "--medication" in sys.argv
G42 = "--g42" in sys.argv
G48 = "--g48" in sys.argv
G30 = "--g30" in sys.argv or G42 or G48
source = "smartbot-medication.json" if MEDICATION else "smartbot-context.json" if CONTEXT else "smartbot-train.json"
rows = json.loads((root / source).read_text(encoding="utf-8"))
# Mỗi tệp của giai đoạn 30 gồm hai ý định, để import lần lượt.
PAIRS = {
    "1-khan-tro-nang": ["emergency", "worsening", "unresponsive"], "2-khong-co": ["deny", "confirm"],
    "3-chua-chac": ["not_done", "unsure"], "4-dien-bien": ["better", "same"],
    "5-goi-lai-cho": ["repeat", "pause"], "6-trieu-chung-tu-van": ["symptom", "health_advice"],
    "7-chuyen-khac": ["stable", "identity", "human", "appointment", "missed_call"],
}
if G30:
    lines = (root / ("g48/train.jsonl" if G48 else "g42/train.jsonl" if G42 else "g30/train-mixed.jsonl")).read_text(encoding="utf-8").splitlines()
    owner = {intent: name for name, intents in PAIRS.items() for intent in intents}
    rows = [r | {"group": owner[r["intent"]]} for r in map(json.loads, lines)]
out = root / ("smartbot-import-48" if G48 else "smartbot-import-42" if G42 else "smartbot-import-30" if G30 else "smartbot-import-29" if MEDICATION else "smartbot-import-165" if CONTEXT else "smartbot-import")
out.mkdir(exist_ok=True)
FILES = {name: name for name in PAIRS} if G30 else {
    r["group"]: f"{i}-{r['group'].replace('_', '-')}"
    for i, r in enumerate({r["group"]: r for r in rows}.values(), 1)
} if MEDICATION else {
    "negation": "1-phu-dinh", "past": "2-qua-khu", "other": "3-nguoi-khac",
    "hypothetical": "4-gia-dinh-tu-van", "everyday": "5-doi-thuong", "mixed": "6-nhieu-y-trai-nguoc",
    "urgent": "7-khan-that", "multi": "8-da-ngu-canh", "stt": "9-loi-nghe", "cut": "10-ngat-quang",
} if CONTEXT else {
    "urgent": "1-khan-cap", "worse": "2-tro-nang", "mild": "3-trieu-chung-nhe",
    "yesno": "4-phu-dinh-xac-nhan", "medicine": "5-thuoc", "trend": "6-dien-bien",
    "pause": "7-tam-dung-goi-lai", "vague": "8-mo-ho", "advice": "9-tu-van",
}
# Giữ nguyên mô tả đang có trên console, vì import có thể ghi đè.
backup = load_workbook(root / "smartbot-backup" / "truoc-16.4.xlsx", read_only=True).worksheets[0]
DESCRIPTIONS = {r[1]: r[3] for r in backup.iter_rows(min_row=2, values_only=True) if r[1]}
# Mười ý định mới chưa có trên console nên mô tả viết ở đây.
DESCRIPTIONS |= {
    "medication_name": "Người bệnh đọc tên thuốc đang uống",
    "medication_unknown": "Không nhớ hoặc không đọc được tên thuốc",
    "medication_mismatch": "Tên trên hộp khác với đơn hoặc khác lần trước",
    "medication_confusion": "Lẫn lộn giữa các hộp, các viên thuốc",
    "medication_correction": "Sửa lại tên thuốc vừa nói",
    "medication_dose_confusion": "Không rõ liều, số viên hoặc giờ uống",
    "medication_missing": "Thiếu một loại thuốc hoặc tìm không thấy thuốc",
    "medication_possible_error": "Nghi đã uống nhầm hoặc uống trùng",
    "medication_side_effect": "Kể chuyện khó chịu sau khi dùng thuốc",
    "medication_multiple": "Đang dùng nhiều loại thuốc cùng lúc",
}
HEADER = ["STT", "Ý định (Tên intent bắt buộc chỉ chứa các chữ cái thường, số và gạch chân)", "Câu mẫu", "Mô tả"]
for group, name in FILES.items():
    picked = sorted((r for r in rows if r["group"] == group), key=lambda r: r["intent"])
    if not picked:
        continue
    book = Workbook()
    sheet = book.active
    sheet.title = "Intent"
    sheet.append(HEADER)
    for i, r in enumerate(picked, 1):
        sheet.append([i, r["intent"], r["text"], DESCRIPTIONS[r["intent"]]])
    for cell in sheet[1]:
        cell.fill = PatternFill("solid", fgColor="194675")
        cell.font = Font(color="FFFFFF", bold=True)
    for line in sheet.iter_rows():
        for cell in line:
            cell.alignment = Alignment(wrap_text=True, vertical="center")
    for column, width in zip("ABCD", [8, 48, 60, 48]):
        sheet.column_dimensions[column].width = width
    sheet.row_dimensions[1].height = 52
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = f"A1:D{len(picked) + 1}"
    book.save(out / f"{name}.xlsx")
    print(name, len(picked))

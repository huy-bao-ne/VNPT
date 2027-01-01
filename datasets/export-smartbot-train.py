"""Xuất câu huấn luyện SmartBot thành tệp Excel theo mẫu import, mỗi nhóm một tệp.

python datasets/export-smartbot-train.py            1.200 câu giai đoạn 16.4
python datasets/export-smartbot-train.py --context  1.000 câu giai đoạn 16.5
"""
from pathlib import Path
import json
import sys
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill

root = Path(__file__).resolve().parent
CONTEXT = "--context" in sys.argv
source = "smartbot-context.json" if CONTEXT else "smartbot-train.json"
rows = json.loads((root / source).read_text(encoding="utf-8"))
out = root / ("smartbot-import-165" if CONTEXT else "smartbot-import")
out.mkdir(exist_ok=True)
FILES = {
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
HEADER = ["STT", "Ý định (Tên intent bắt buộc chỉ chứa các chữ cái thường, số và gạch chân)", "Câu mẫu", "Mô tả"]
for group, name in FILES.items():
    picked = sorted((r for r in rows if r["group"] == group), key=lambda r: r["intent"])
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

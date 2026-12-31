"""Generate the VNPT SmartBot Intent import workbook locally, without credentials."""
from pathlib import Path
import json
import xlsxwriter

root = Path(__file__).resolve().parent
source = json.loads((root / "smartbot-intents.json").read_text(encoding="utf-8"))
descriptions = {
    "repeat": "Đề nghị nhắc lại hoặc nói chậm hơn",
    "identity": "Hỏi người gọi và lý do liên hệ",
    "appointment": "Đề nghị hỗ trợ lịch tái khám",
    "medicine": "Báo lượng thuốc còn ít",
    "human": "Đề nghị nhân viên y tế liên hệ",
    "dose": "Câu hỏi vượt phạm vi trợ lý, cần nhân viên y tế",
    "symptom": "Kể về thay đổi sức khỏe",
}

with xlsxwriter.Workbook(root / "CareLoop-Intent.xlsx", {"strings_to_formulas": False, "strings_to_urls": False}) as book:
    sheet = book.add_worksheet("Intent")
    sheet.freeze_panes(1, 0)
    for i, width in enumerate([8, 48, 54, 54]):
        sheet.set_column(i, i, width)
    title = book.add_format({"bg_color": "#194675", "font_color": "white", "bold": True,
                             "text_wrap": True, "valign": "vcenter", "indent": 1})
    sheet.set_row(0, 52)
    sheet.write_row(0, 0, ["STT", "Ý định \nTên intent bắt buộc chỉ chứa các chữ cái thường, số và gạch chân", "Câu mẫu", "Mô tả"], title)
    styles = [book.add_format({"bg_color": color, "font_color": "#143456",
                               "valign": "vcenter", "indent": 1, "text_wrap": True})
              for color in ("#EDF5FC", "#FFFFFF")]
    row = 0
    for group, (intent, phrases) in enumerate(source.items()):
        for phrase in phrases:
            row += 1
            sheet.set_row(row, 31)
            sheet.write_row(row, 0, [row, intent, phrase, descriptions[intent]], styles[group % 2])
    sheet.autofilter(0, 0, row, 3)
    sheet.set_landscape()
    sheet.fit_to_pages(1, 0)
    sheet.repeat_rows(0)
print(f"{len(source)} intents, {row} phrases")

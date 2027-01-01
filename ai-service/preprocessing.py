"""Chuẩn bị câu cho mô hình, giống từng bước với ml/train_transformer.py."""

from config import MAX_LENGTH


def segmenter(key):
    """PhoBERT học trên chữ đã tách từ (“chóng_mặt”), XLM-R dùng chữ thường."""
    if key != "phobert":
        return lambda text: text
    from pyvi import ViTokenizer

    return lambda text: ViTokenizer.tokenize(text) if text else ""


def encode(tokenizer, segment, rows):
    """Câu hỏi và lời đáp là hai đoạn. Câu hỏi trống thì chỉ đưa lời đáp."""
    out = []
    for question, answer in rows:
        answer = segment(answer) or "..."
        pair = (segment(question), answer) if question else (answer,)
        out.append(tokenizer(*pair, truncation=True, max_length=MAX_LENGTH)["input_ids"])
    return out

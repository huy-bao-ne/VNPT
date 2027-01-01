FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY main.py config.py predictor.py preprocessing.py ./
RUN useradd --system app
USER app
# Trọng số không nằm trong ảnh. Gắn thư mục models vào /app/models khi chạy.
ENV AI_HOST=0.0.0.0
EXPOSE 8001
CMD ["python", "main.py"]

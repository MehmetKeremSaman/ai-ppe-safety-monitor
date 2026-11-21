FROM python:3.10-slim

WORKDIR /app

# Gerekli sistem kütüphaneleri
RUN apt-get update && apt-get install -y libgl1 libglib2.0-0

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# BEYİN BÜYÜTÜLDÜ: YOLOv8 Small modelini önceden indir
RUN python -c "from ultralytics import YOLO; YOLO('yolov8s.pt')"

COPY . .

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
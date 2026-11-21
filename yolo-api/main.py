from fastapi import FastAPI, File, UploadFile, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from ultralytics import YOLO
import cv2
import numpy as np
import pika
import json
from datetime import datetime

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

print("[BİLGİ] Yapay Zeka Modelleri Yükleniyor...")
model_baret = YOLO('best.pt') 
model_insan = YOLO('yolov8n.pt') 

# --- RABBITMQ MESAJ MOTORU (Arka planda çalışacak) ---
def rabbitmq_mesaj_gonder():
    try:
        # Docker içinde olduğumuz için host='rabbitmq'
        connection = pika.BlockingConnection(pika.ConnectionParameters(host='rabbitmq', port=5672))
        channel = connection.channel()
        channel.queue_declare(queue='ihlal_kuyrugu')
        
        mesaj_verisi = {
            "kamera": "Fotograf-Analiz-Sistemi",
            "olay": "BARETSIZ_ISCI",
            "tarih": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        }
        
        channel.basic_publish(exchange='', routing_key='ihlal_kuyrugu', body=json.dumps(mesaj_verisi))
        connection.close()
        print("[ALARM] RabbitMQ Kuyruğuna İhlal Mesajı Fırlatıldı!")
    except Exception as e:
        print("[HATA] RabbitMQ'ya bağlanılamadı:", e)

@app.post("/detect")
async def detect_objects(file: UploadFile = File(...), background_tasks: BackgroundTasks = BackgroundTasks()):
    contents = await file.read()
    nparr = np.frombuffer(contents, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    # Görüntünün boyutlarını alıyoruz
    img_h, img_w = img.shape[:2]
    
    detections = []
    baret_listesi = []
    insan_listesi = []

    # --- BARET TESPİTİ ---
    results_baret = model_baret(img, conf=0.50)
    for result in results_baret:
        for box in result.boxes:
            cls_id = int(box.cls[0].item())
            conf = box.conf[0].item()
            if cls_id == 0:
                x1, y1, x2, y2 = box.xyxy[0].tolist()
                baret_listesi.append([x1, y1, x2, y2])
                detections.append({
                    "class": "Baret",
                    "score": conf,
                    "box": [x1, y1, x2 - x1, y2 - y1]
                })

    # --- İNSAN TESPİTİ ---
    results_insan = model_insan(img, conf=0.65)
    for result in results_insan:
        for box in result.boxes:
            cls_id = int(box.cls[0].item())
            conf = box.conf[0].item()
            if cls_id == 0:
                x1, y1, x2, y2 = box.xyxy[0].tolist()
                
                # BOYUT FİLTRESİ
                box_w = x2 - x1
                box_h = y2 - y1
                box_area = box_w * box_h
                img_area = img_w * img_h
                
                # Sadece ekranın %1'inden büyük olanlara İnsan de (FİLTRE GÜNCELLENDİ)
                if (box_area / img_area) > 0.01:
                    insan_listesi.append([x1, y1, x2, y2])
                    detections.append({
                        "class": "Insan",
                        "score": conf,
                        "box": [x1, y1, x2 - x1, y2 - y1]
                    })
                    
    # --- İHLAL ALGORİTMASI VE ALARM ---
    ihlal_var = False
    
    for ix1, iy1, ix2, iy2 in insan_listesi:
        baret_takiyor = False
        
        for bx1, by1, bx2, by2 in baret_listesi:
            baret_merkez_x = (bx1 + bx2) / 2
            baret_merkez_y = (by1 + by2) / 2
            
            if (ix1 - 20) <= baret_merkez_x <= (ix2 + 20) and (iy1 - 20) <= baret_merkez_y <= iy2:
                baret_takiyor = True
                break
        
        if not baret_takiyor:
            ihlal_var = True
            break # Ekranda bir tane bile baretsiz varsa alarm vermek için yeterli
            
    # Eğer fotoğrafta baretsiz biri varsa, mesaj atma görevini arka plana gönder
    if ihlal_var:
        background_tasks.add_task(rabbitmq_mesaj_gonder)

    # RETURN TAM BURADA, 'contents' İLE AYNI HİZADA
    return {"predictions": detections}
@app.get("/test-rabbit")
def test_rabbit():
    try:
        connection = pika.BlockingConnection(pika.ConnectionParameters(host='rabbitmq', port=5672))
        channel = connection.channel()
        channel.queue_declare(queue='ihlal_kuyrugu')
        channel.basic_publish(exchange='', routing_key='ihlal_kuyrugu', body='{"mesaj": "Test Alarm"}')
        connection.close()
        return {"durum": "BAŞARILI! RabbitMQ'ya bağlanıldı ve mesaj atıldı."}
    except Exception as e:
        return {"hata": f"RabbitMQ Bağlantı Sorunu: {str(e)}"}
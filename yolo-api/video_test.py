import cv2
from ultralytics import YOLO

print("[BİLGİ] İki beyin de sisteme yükleniyor...")
model_baret = YOLO('best.pt') 
model_insan = YOLO('yolov8n.pt') 

cap = cv2.VideoCapture('test_video.mp4')
width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
fps = int(cap.get(cv2.CAP_PROP_FPS))
toplam_kare = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

fourcc = cv2.VideoWriter_fourcc(*'mp4v')
out = cv2.VideoWriter('sonuc.mp4', fourcc, fps, (width, height))

print(f"[BİLGİ] Toplam {toplam_kare} kare işlenecek. Ameliyat başlıyor...")
kare_sayaci = 0

while cap.isOpened():
    ret, frame = cap.read()
    if not ret:
        break
        
    kare_sayaci += 1
    if kare_sayaci % 30 == 0:
        print(f"İşleme durumu: %{int((kare_sayaci/toplam_kare)*100)} tamamlandı")
        
    # 1. ORİJİNAL BEYİN (Geniş açıda insanları bulur)
    res_insan = model_insan(frame, conf=0.35, verbose=False)
    for r in res_insan:
        for box in r.boxes:
            if int(box.cls[0].item()) == 0: # 0 = person
                x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
                cv2.rectangle(frame, (x1, y1), (x2, y2), (255, 0, 0), 2) # Mavi Kutu
                cv2.putText(frame, "Insan", (x1, y1-10), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 0, 0), 2)

    # 2. UZMAN BEYİN (İşçilerin kafasındaki bareti bulur)
    res_baret = model_baret(frame, conf=0.45, verbose=False)
    for r in res_baret:
        for box in r.boxes:
            if int(box.cls[0].item()) == 0: # 0 = Baret
                x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
                cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 255, 0), 2) # Yeşil Kutu
                cv2.putText(frame, "Baret", (x1, y1-10), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)

    out.write(frame)

cap.release()
out.release()
print("[BAŞARILI] İşlem tamamlandı! 'sonuc.mp4' dosyası hazır.")
import cv2
from ultralytics import YOLO

print("[BİLGİ] İş Güvenliği Uzmanı Yapay Zeka yükleniyor (İhlal Testi)...")
model_baret = YOLO('best.pt') 
model_insan = YOLO('yolov8n.pt') 

# VİDEO İSMİ GÜNCELLENDİ
cap = cv2.VideoCapture('ihlal_video.mp4')
width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
fps = int(cap.get(cv2.CAP_PROP_FPS))
toplam_kare = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

fourcc = cv2.VideoWriter_fourcc(*'mp4v')
# ÇIKTI İSMİ GÜNCELLENDİ
out = cv2.VideoWriter('ihlal_sonuc.mp4', fourcc, fps, (width, height))

kare_sayaci = 0

while cap.isOpened():
    ret, frame = cap.read()
    if not ret:
        break
        
    kare_sayaci += 1
    if kare_sayaci % 30 == 0:
        print(f"Analiz ediliyor: %{int((kare_sayaci/toplam_kare)*100)} tamamlandı")
        
    insan_listesi = []
    baret_listesi = []
    
    # BÜTÜN İNSANLARI BUL
    res_insan = model_insan(frame, conf=0.35, verbose=False)
    for r in res_insan:
        for box in r.boxes:
            if int(box.cls[0].item()) == 0: # 0 = person
                insan_listesi.append(list(map(int, box.xyxy[0].tolist())))
                
    # BÜTÜN BARETLERİ BUL
    res_baret = model_baret(frame, conf=0.45, verbose=False)
    for r in res_baret:
        for box in r.boxes:
            if int(box.cls[0].item()) == 0: # 0 = Baret
                baret_listesi.append(list(map(int, box.xyxy[0].tolist())))

    ihlal_sayisi = 0
    
    # MANTIK ALGORİTMASI: Her insan için baret var mı kontrol et
    for ix1, iy1, ix2, iy2 in insan_listesi:
        baret_takiyor = False
        
        for bx1, by1, bx2, by2 in baret_listesi:
            baret_merkez_x = (bx1 + bx2) / 2
            baret_merkez_y = (by1 + by2) / 2
            
            # Baretin merkezi bu insanın sınırları içinde mi? (Biraz esneme payıyla)
            if (ix1 - 20) <= baret_merkez_x <= (ix2 + 20) and (iy1 - 20) <= baret_merkez_y <= iy2:
                baret_takiyor = True
                break
        
        if baret_takiyor:
            # GÜVENLİ: Yeşil Kutu
            cv2.rectangle(frame, (ix1, iy1), (ix2, iy2), (0, 255, 0), 2)
            cv2.putText(frame, "Guvenli", (ix1, iy1-10), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 0), 2)
        else:
            # İHLAL: Kırmızı Kutu ve Alarm!
            ihlal_sayisi += 1
            cv2.rectangle(frame, (ix1, iy1), (ix2, iy2), (0, 0, 255), 3)
            cv2.putText(frame, "IHLAL: BARET YOK!", (ix1, iy1-10), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)

    # Ekrana Genel Uyarı Bas
    if ihlal_sayisi > 0:
        cv2.putText(frame, f"DIKKAT: {ihlal_sayisi} KISI BARETSIZ!", (30, 50), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 255), 3)
        
    out.write(frame)

cap.release()
out.release()
print("[BAŞARILI] İşlem tamamlandı! 'ihlal_sonuc.mp4' hazır.")
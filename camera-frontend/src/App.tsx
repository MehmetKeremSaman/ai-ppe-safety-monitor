import { useEffect, useState, useRef } from 'react';
import * as signalR from '@microsoft/signalr';
import * as XLSX from 'xlsx';

export interface Camera {
  id: number;
  brand: string;
  ipAddress: string;
  location: string;
  isActive: boolean;
}

export interface Log {
  id: number;
  username: string;
  action: string;
  details: string;
  date: string;
}

export interface Ihlal {
  kamera?: string;
  Kamera?: string;
  olay?: string;
  Olay?: string;
  tarih?: string;
  Tarih?: string;
}

function App() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authUsername, setAuthUsername] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authRole, setAuthRole] = useState("Viewer");

  const [isDarkMode, setIsDarkMode] = useState(false);

  const getUserRole = () => {
    if (!token) return "";
    try {
      const base64Url = token.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(atob(base64).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
      const parsed = JSON.parse(jsonPayload);
      return parsed["http://schemas.microsoft.com/ws/2008/06/identity/claims/role"] || parsed["role"] || "Viewer";
    } catch {
      return "Viewer";
    }
  };

  const isAdmin = getUserRole() === "Admin";

  const [cameras, setCameras] = useState<Camera[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [successMsg, setSuccessMsg] = useState<string>("");
  
  const [activeStream, setActiveStream] = useState<Camera | null>(null);
  const [managingCamera, setManagingCamera] = useState<Camera | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [showLogsModal, setShowLogsModal] = useState(false);

  const [alarmlar, setAlarmlar] = useState<Ihlal[]>([]);

  const [brand, setBrand] = useState("");
  const [ipAddress, setIpAddress] = useState("");
  const [location, setLocation] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<'id' | 'brand'>('id');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [aiStatus, setAiStatus] = useState<string>("Sistem Hazır");
  const detectIntervalRef = useRef<any>(null);

  useEffect(() => {
    let currentStream: MediaStream | null = null;
    if (activeStream) {
      setAiStatus("📷 Kamera Bağlanıyor...");
      navigator.mediaDevices.getUserMedia({ video: true })
        .then((stream) => {
          currentStream = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            setAiStatus("✅ Kamera Hazır - YOLO Bekleniyor");
          }
        })
        .catch((err) => {
          console.error("Kamera izni hatası:", err);
          setAiStatus("❌ Kamera İzni Reddedildi");
        });
    }
    return () => {
      if (currentStream) currentStream.getTracks().forEach(track => track.stop());
      if (detectIntervalRef.current) clearInterval(detectIntervalRef.current);
    };
  }, [activeStream]);

  const handleVideoPlay = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    setAiStatus("🔍 YOLOv8 Nesne Taraması Aktif");
    const ctx = canvas.getContext('2d');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const sendFrameToYOLO = async () => {
      if (video.readyState === 4 && !video.paused && !video.ended) {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx?.drawImage(video, 0, 0, tempCanvas.width, tempCanvas.height);
        
        tempCanvas.toBlob(async (blob) => {
          if (blob) {
            const formData = new FormData();
            formData.append("file", blob, "frame.jpg");
            try {
              const response = await fetch("http://localhost:8000/detect", { method: "POST", body: formData });
              const data = await response.json();
              if (ctx) {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                data.predictions.forEach((prediction: any) => {
                  const [x, y, width, height] = prediction.box;
                  const text = `${prediction.class.toUpperCase()} (%${Math.round(prediction.score * 100)})`;
                  ctx.strokeStyle = '#00FF00'; ctx.lineWidth = 4; ctx.strokeRect(x, y, width, height);
                  ctx.fillStyle = '#00FF00'; const textWidth = ctx.measureText(text).width;
                  ctx.fillRect(x, y - 25, textWidth + 10, 25);
                  ctx.fillStyle = '#000000'; ctx.font = 'bold 16px monospace'; ctx.fillText(text, x + 5, y - 8);
                });
              }
            } catch (err) {}
          }
        }, 'image/jpeg', 0.8);
      }
    };
    detectIntervalRef.current = setInterval(sendFrameToYOLO, 333);
  };

  const fetchCameras = async () => {
    try {
      const response = await fetchWithAuth('http://localhost:5157/api/cameras');
      if (!response.ok) throw new Error("Yetki hatası.");
      const data = await response.json();
      if (Array.isArray(data)) setCameras(data);
      setLoading(false); setErrorMsg(""); 
    } catch {
      setErrorMsg("Arka uca bağlanılamadı."); setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    const connection = new signalR.HubConnectionBuilder()
        .withUrl("http://localhost:5157/camerahub")
        .withAutomaticReconnect()
        .build();
        
    connection.start()
        .then(() => console.log("🚀 SignalR Canlı Bağlantısı Kuruldu!"))
        .catch(err => console.error("SignalR Hatası: ", err));
        
    connection.on("ReceiveCameraUpdate", () => fetchCameras());
    
    connection.on("CameraStatusChanged", (brandName: string, status: boolean) => {
      const durumText = status ? "Aktif edildi 🟢" : "Pasif edildi 🔴";
      setSuccessMsg(`⚠️ Canlı Bildirim: '${brandName}' kamerası ${durumText}`);
      setTimeout(() => setSuccessMsg(""), 5000);
    });

    connection.on("YeniIhlalGeldi", (ihlal: Ihlal) => {
      setAlarmlar(oncekiAlarmlar => [ihlal, ...oncekiAlarmlar]);
    });

    return () => { connection.stop(); };
  }, [token]);

  const fetchWithAuth = async (url: string, options: RequestInit = {}) => {
    let currentToken = localStorage.getItem('token');
    options.headers = { ...options.headers, 'Authorization': `Bearer ${currentToken}`, 'Content-Type': 'application/json' };
    let response = await fetch(url, options);

    if (response.status === 401) {
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) {
        const refreshRes = await fetch('http://localhost:5157/api/auth/refresh-token', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken })
        });
        if (refreshRes.ok) {
          const data = await refreshRes.json();
          localStorage.setItem('token', data.token); localStorage.setItem('refreshToken', data.refreshToken);
          setToken(data.token);
          options.headers = { ...options.headers, 'Authorization': `Bearer ${data.token}` };
          response = await fetch(url, options);
        } else { handleLogout(); }
      } else { handleLogout(); }
    }
    return response;
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const endpoint = authMode === 'login' ? 'login' : 'register';
    const bodyData = authMode === 'login' ? { username: authUsername, password: authPassword } : { username: authUsername, password: authPassword, role: authRole };
    try {
      const res = await fetch(`http://localhost:5157/api/auth/${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bodyData) });
      if (!res.ok) throw new Error(await res.text() || "İşlem başarısız.");
      if (authMode === 'register') { alert("Kayıt başarılı!"); setAuthMode('login'); } 
      else { const data = await res.json(); localStorage.setItem('token', data.token); localStorage.setItem('refreshToken', data.refreshToken); setToken(data.token); }
    } catch (err: any) { alert(err.message); }
  };

  const handleLogout = () => { localStorage.removeItem('token'); localStorage.removeItem('refreshToken'); setToken(null); };

  useEffect(() => { if (token) fetchCameras(); }, [token]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchWithAuth('http://localhost:5157/api/cameras', { method: 'POST', body: JSON.stringify({ brand, ipAddress, location, isActive }) })
      .then((res) => { if (!res.ok) throw new Error("Yetkiniz yok."); setBrand(""); setIpAddress(""); setLocation(""); setIsActive(true); fetchCameras(); })
      .catch((err) => alert(err.message));
  };

  const handleDelete = (id: number) => {
    if (window.confirm("Bu kamerayı silmek istediğinize emin misiniz?")) {
      fetchWithAuth(`http://localhost:5157/api/cameras/${id}`, { method: 'DELETE' }).then((res) => { if (!res.ok) throw new Error("Yetkiniz yok."); fetchCameras(); }).catch((err) => alert(err.message));
    }
  };

  const handleToggleStatus = (id: number) => {
    fetchWithAuth(`http://localhost:5157/api/cameras/${id}/toggle`, { method: 'PATCH' }).then((res) => { if (!res.ok) throw new Error("Yetkiniz yok."); fetchCameras(); }).catch((err) => alert(err.message));
  };

  const handleCheckWeather = async (camLocation: string) => {
    const targetCity = window.prompt(`'${camLocation}' kamerası için şehir girin:`, "Uşak");
    if (!targetCity) return; 
    try {
      const response = await fetch(`https://wttr.in/${targetCity}?format=j1`);
      if (!response.ok) throw new Error("Bulunamadı.");
      const data = await response.json();
      alert(`📍 ${targetCity.toUpperCase()}\n🌡️ Sıcaklık: ${data.current_condition[0].temp_C}°C\n☁️ Durum: ${data.current_condition[0].weatherDesc[0].value}`);
    } catch { alert("Hava durumu çekilemedi."); }
  };

  const fetchLogs = async () => {
    try {
      const response = await fetchWithAuth('http://localhost:5157/api/logs');
      if (response.ok) { setLogs(await response.json()); setShowLogsModal(true); } else { alert("Yetkiniz yok."); }
    } catch { alert("Hata oluştu."); }
  };

  const sendCommand = async (command: string) => {
    if (!managingCamera) return;
    try {
      const res = await fetchWithAuth(`http://localhost:5157/api/cameras/${managingCamera.id}/command/${command}`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        alert(data.message);
        setManagingCamera(null);
      } else {
        alert("Yetkiniz yok veya komut başarısız.");
      }
    } catch {
      alert("Bağlantı hatası.");
    }
  };

  const exportToExcel = () => {
    if (cameras.length === 0) return alert("Veri yok.");
    const excelData = cameras.map(cam => ({ "ID": cam.id, "Marka": cam.brand, "IP": cam.ipAddress, "Konum": cam.location, "Durum": cam.isActive ? "Aktif" : "Pasif" }));
    const worksheet = XLSX.utils.json_to_sheet(excelData); const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Kameralar"); XLSX.writeFile(workbook, "Guvenlik_Raporu.xlsx");
  };

  const theme = {
    bg: isDarkMode ? '#121212' : '#f4f7f6',
    panelBg: isDarkMode ? '#1e1e1e' : '#ffffff',
    text: isDarkMode ? '#e0e0e0' : '#2c3e50',
    border: isDarkMode ? '#333333' : '#dee2e6',
    inputBg: isDarkMode ? '#2c2c2c' : '#ffffff',
    inputText: isDarkMode ? '#ffffff' : '#000000',
    tableHeader: isDarkMode ? '#2a2a2a' : '#e9ecef',
    tableRow: isDarkMode ? '#1e1e1e' : '#ffffff'
  };

  if (!token) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', backgroundColor: theme.bg, fontFamily: 'sans-serif' }}>
        <div style={{ backgroundColor: theme.panelBg, padding: '40px', borderRadius: '10px', boxShadow: '0 4px 15px rgba(0,0,0,0.1)', width: '100%', maxWidth: '400px' }}>
          <h2 style={{ textAlign: 'center', color: theme.text, marginBottom: '30px' }}>{authMode === 'login' ? 'Sisteme Giriş' : 'Yönetici Kaydı'}</h2>
          <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
            <input type="text" placeholder="Kullanıcı Adı" value={authUsername} onChange={(e) => setAuthUsername(e.target.value)} required style={{ padding: '12px', borderRadius: '5px', border: `1px solid ${theme.border}`, backgroundColor: theme.inputBg, color: theme.inputText }} />
            <input type="password" placeholder="Şifre" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} required style={{ padding: '12px', borderRadius: '5px', border: `1px solid ${theme.border}`, backgroundColor: theme.inputBg, color: theme.inputText }} />
            {authMode === 'register' && (
              <select value={authRole} onChange={(e) => setAuthRole(e.target.value)} style={{ padding: '10px', borderRadius: '5px', border: `1px solid ${theme.border}`, backgroundColor: theme.inputBg, color: theme.inputText }}>
                <option value="Viewer">Gözlemci (Viewer)</option>
                <option value="Admin">Süper Yönetici (Admin)</option>
              </select>
            )}
            <button type="submit" style={{ padding: '12px', backgroundColor: authMode === 'login' ? '#007bff' : '#28a745', color: 'white', border: 'none', borderRadius: '5px', fontWeight: 'bold', cursor: 'pointer' }}>{authMode === 'login' ? 'Giriş Yap' : 'Kayıt Ol'}</button>
          </form>
          <p style={{ textAlign: 'center', marginTop: '20px', fontSize: '14px', color: '#007bff', cursor: 'pointer', fontWeight: 'bold' }} onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}>
            {authMode === 'login' ? 'Yeni Kullanıcı Kaydet' : 'Giriş Yap'}
          </p>
        </div>
      </div>
    );
  }

  const handleSort = (field: 'id' | 'brand') => {
    if (sortField === field) setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDirection('asc'); }
  };

  const filteredCameras = cameras.filter((cam) => cam.location.toLowerCase().includes(searchTerm.toLowerCase()) || cam.brand.toLowerCase().includes(searchTerm.toLowerCase())).sort((a, b) => {
    let compA = typeof a[sortField] === 'string' ? (a[sortField] as string).toLowerCase() : a[sortField];
    let compB = typeof b[sortField] === 'string' ? (b[sortField] as string).toLowerCase() : b[sortField];
    if (compA < compB) return sortDirection === 'asc' ? -1 : 1;
    if (compA > compB) return sortDirection === 'asc' ? 1 : -1;
    return 0;
  });

  return (
    <div style={{ minHeight: '100vh', backgroundColor: theme.bg, transition: 'background-color 0.3s ease' }}>
      <div style={{ padding: '20px', fontFamily: 'sans-serif', maxWidth: '1300px', margin: '0 auto', color: theme.text }}>
        
        {activeStream && (
          <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'rgba(0,0,0,0.9)', zIndex: 9999, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
            <div style={{ width: '85%', maxWidth: '1000px', backgroundColor: '#222', borderRadius: '10px', overflow: 'hidden', border: '2px solid #555' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '15px', backgroundColor: '#111', color: '#00ff00', borderBottom: '1px solid #333' }}>
                <span style={{ fontWeight: 'bold', fontFamily: 'monospace' }}>{aiStatus} | {activeStream.location}</span>
                <button onClick={() => setActiveStream(null)} style={{ background: '#dc3545', color: 'white', border: 'none', padding: '5px 15px', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold' }}>X KAPAT</button>
              </div>
              <div style={{ width: '100%', aspectRatio: '16/9', backgroundColor: 'black', position: 'relative' }}>
                <video ref={videoRef} autoPlay muted playsInline onPlay={handleVideoPlay} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'cover', zIndex: 1 }} />
                <canvas ref={canvasRef} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'cover', zIndex: 5 }} />
              </div>
            </div>
          </div>
        )}

        {managingCamera && (
          <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'rgba(0,0,0,0.8)', zIndex: 9999, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
            <div style={{ width: '90%', maxWidth: '400px', backgroundColor: theme.panelBg, borderRadius: '10px', padding: '25px', border: `1px solid ${theme.border}` }}>
              <h3 style={{ margin: '0 0 15px 0', color: theme.text }}>⚙️ {managingCamera.brand} Yönetimi</h3>
              <p style={{ color: theme.text, marginBottom: '20px' }}>Hedef IP: {managingCamera.ipAddress}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <button onClick={() => sendCommand('reboot')} style={{ padding: '12px', backgroundColor: '#ffc107', color: '#000', border: 'none', borderRadius: '5px', fontWeight: 'bold', cursor: 'pointer' }}>🔄 Cihazı Yeniden Başlat</button>
                <button onClick={() => sendCommand('nightvision')} style={{ padding: '12px', backgroundColor: '#343a40', color: '#fff', border: 'none', borderRadius: '5px', fontWeight: 'bold', cursor: 'pointer' }}>🌙 Gece Görüşü Aç</button>
                <button onClick={() => sendCommand('format')} style={{ padding: '12px', backgroundColor: '#dc3545', color: '#fff', border: 'none', borderRadius: '5px', fontWeight: 'bold', cursor: 'pointer' }}>💾 SD Kartı Formatla</button>
                <button onClick={() => setManagingCamera(null)} style={{ padding: '12px', backgroundColor: '#6c757d', color: '#fff', border: 'none', borderRadius: '5px', fontWeight: 'bold', cursor: 'pointer', marginTop: '10px' }}>❌ İptal</button>
              </div>
            </div>
          </div>
        )}

        {showLogsModal && (
          <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'rgba(0,0,0,0.8)', zIndex: 9999, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
            <div style={{ width: '90%', maxWidth: '800px', backgroundColor: theme.panelBg, borderRadius: '10px', padding: '25px', border: `1px solid ${theme.border}`, maxHeight: '80vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <h2 style={{ margin: 0, color: theme.text }}>📜 Sistem Geçmişi</h2>
                <button onClick={() => setShowLogsModal(false)} style={{ background: '#dc3545', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>Kapat</button>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', color: theme.text }}>
                <thead>
                  <tr style={{ backgroundColor: theme.tableHeader, textAlign: 'left' }}>
                    <th style={{ padding: '12px', borderBottom: `1px solid ${theme.border}` }}>Tarih</th>
                    <th style={{ padding: '12px', borderBottom: `1px solid ${theme.border}` }}>Kullanıcı</th>
                    <th style={{ padding: '12px', borderBottom: `1px solid ${theme.border}` }}>İşlem</th>
                    <th style={{ padding: '12px', borderBottom: `1px solid ${theme.border}` }}>Detay</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ padding: '12px', borderBottom: `1px solid ${theme.border}` }}>{new Date(log.date).toLocaleString('tr-TR')}</td>
                      <td style={{ padding: '12px', borderBottom: `1px solid ${theme.border}` }}>{log.username}</td>
                      <td style={{ padding: '12px', borderBottom: `1px solid ${theme.border}` }}><strong>{log.action}</strong></td>
                      <td style={{ padding: '12px', borderBottom: `1px solid ${theme.border}` }}>{log.details}</td>
                    </tr>
                  ))}
                  {logs.length === 0 && <tr><td colSpan={4} style={{ padding: '15px', textAlign: 'center' }}>Henüz kayıt yok.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', marginBottom: '20px', gap: '15px' }}>
          <h1 style={{ color: isDarkMode ? '#4db8ff' : '#2c3e50', margin: 0, fontSize: 'clamp(1.5rem, 2.5vw, 2.2rem)', fontWeight: 'bold', lineHeight: '1.2' }}>
            Güvenlik Kamerası - Profesyonel YOLOv8 🚀
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <button onClick={() => setIsDarkMode(!isDarkMode)} style={{ padding: '8px 15px', backgroundColor: isDarkMode ? '#f39c12' : '#34495e', color: '#fff', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '5px' }}>
              {isDarkMode ? '☀️ Gündüz' : '🌙 Gece'}
            </button>
            {isAdmin && <button onClick={fetchLogs} style={{ padding: '8px 15px', backgroundColor: '#fd7e14', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>📜 Geçmiş</button>}
            <button onClick={exportToExcel} style={{ padding: '8px 15px', backgroundColor: '#198754', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>📥 Excel</button>
            <span style={{ padding: '8px 12px', borderRadius: '5px', backgroundColor: isAdmin ? '#d4edda' : '#cce5ff', color: isAdmin ? '#155724' : '#004085', fontWeight: 'bold', fontSize: '14px' }}>
              {isAdmin ? "👑 Admin" : "👀 Viewer"}
            </span>
            <button onClick={handleLogout} style={{ padding: '8px 15px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>🚪 Çıkış</button>
          </div>
        </div>

        {successMsg && <div style={{ backgroundColor: '#d4edda', color: '#155724', padding: '12px', borderRadius: '5px', marginBottom: '15px', fontWeight: 'bold' }}>{successMsg}</div>}
        {errorMsg && <div style={{ backgroundColor: '#f8d7da', color: '#721c24', padding: '12px', borderRadius: '5px', marginBottom: '15px' }}>{errorMsg}</div>}

        <div style={{ backgroundColor: theme.panelBg, padding: '20px', borderRadius: '10px', marginBottom: '25px', border: `1px solid ${theme.border}`, boxShadow: '0 2px 10px rgba(0,0,0,0.05)' }}>
          <h3 style={{ margin: '0 0 15px 0', color: '#dc3545', display: 'flex', alignItems: 'center', gap: '10px' }}>
            🚨 Canlı İhlal Monitörü
          </h3>
          {alarmlar.length === 0 ? (
            <p style={{ color: theme.text, margin: 0, fontWeight: 'bold' }}>Şu an için ihlal yok, saha güvenli. ✅</p>
          ) : (
            <ul style={{ listStyleType: 'none', padding: 0, margin: 0, maxHeight: '200px', overflowY: 'auto' }}>
              {alarmlar.map((alarm, index) => {
                const kamName = alarm.Kamera || alarm.kamera || "Bilinmeyen Kamera";
                const olayName = alarm.Olay || alarm.olay || "Bilinmeyen Olay";
                const tarihStr = alarm.Tarih || alarm.tarih || new Date().toISOString();

                return (
                  <li key={index} style={{ padding: '10px', borderBottom: `1px solid ${theme.border}`, color: '#dc3545', fontWeight: 'bold', backgroundColor: isDarkMode ? '#2a1215' : '#fff3f3', borderRadius: '5px', marginBottom: '5px' }}>
                    🔴 {kamName} | ⚠️️ {olayName} | 🕒 {new Date(tarihStr).toLocaleTimeString('tr-TR')}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {isAdmin && (
          <div style={{ backgroundColor: theme.panelBg, padding: '20px', borderRadius: '10px', marginBottom: '25px', border: `1px solid ${theme.border}`, boxShadow: '0 2px 10px rgba(0,0,0,0.05)' }}>
            <form onSubmit={handleSubmit} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input type="text" placeholder="Marka" value={brand} onChange={(e) => setBrand(e.target.value)} required style={{ padding: '10px', flex: '1', minWidth: '150px', borderRadius: '5px', border: `1px solid ${theme.border}`, backgroundColor: theme.inputBg, color: theme.inputText }} />
              <input type="text" placeholder="IP Adresi" value={ipAddress} onChange={(e) => setIpAddress(e.target.value)} required style={{ padding: '10px', flex: '1', minWidth: '150px', borderRadius: '5px', border: `1px solid ${theme.border}`, backgroundColor: theme.inputBg, color: theme.inputText }} />
              <input type="text" placeholder="Konum" value={location} onChange={(e) => setLocation(e.target.value)} required style={{ padding: '10px', flex: '1', minWidth: '150px', borderRadius: '5px', border: `1px solid ${theme.border}`, backgroundColor: theme.inputBg, color: theme.inputText }} />
              <button type="submit" style={{ padding: '10px 20px', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', whiteSpace: 'nowrap' }}>+ Ekle</button>
            </form>
          </div>
        )}

        <div style={{ marginBottom: '15px' }}>
          <input 
            type="text" 
            placeholder="🔍 Marka veya Konuma göre ara..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ width: '100%', padding: '12px', borderRadius: '8px', border: `1px solid ${theme.border}`, fontSize: '16px', boxSizing: 'border-box', backgroundColor: theme.inputBg, color: theme.inputText }}
          />
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table border={1} cellPadding={12} style={{ width: '100%', minWidth: '800px', textAlign: 'left', borderCollapse: 'collapse', backgroundColor: theme.tableRow, borderRadius: '8px', overflow: 'hidden' }}>
            <thead>
              <tr style={{ backgroundColor: theme.tableHeader, color: theme.text }}>
                <th onClick={() => handleSort('id')} style={{ cursor: 'pointer', padding: '15px' }}>ID</th>
                <th onClick={() => handleSort('brand')} style={{ cursor: 'pointer', padding: '15px' }}>Marka</th>
                <th style={{ padding: '15px' }}>IP Adresi</th>
                <th style={{ padding: '15px' }}>Konum</th>
                <th style={{ padding: '15px' }}>Durum</th>
                <th style={{ textAlign: 'center', padding: '15px' }}>İşlemler</th>
              </tr>
            </thead>
            <tbody>
              {filteredCameras.map((cam) => (
                <tr key={cam.id} style={{ borderBottom: `1px solid ${theme.border}`, color: theme.text }}>
                  <td style={{ padding: '15px' }}><strong>#{cam.id}</strong></td>
                  <td style={{ padding: '15px' }}>{cam.brand}</td>
                  <td style={{ padding: '15px' }}>{cam.ipAddress}</td>
                  <td style={{ padding: '15px' }}>{cam.location}</td>
                  <td style={{ padding: '15px' }}>
                    <span style={{ padding: '6px 12px', borderRadius: '15px', fontSize: '13px', fontWeight: 'bold', backgroundColor: cam.isActive ? 'rgba(40, 167, 69, 0.2)' : 'rgba(220, 53, 69, 0.2)', color: cam.isActive ? '#28a745' : '#dc3545', border: `1px solid ${cam.isActive ? '#28a745' : '#dc3545'}` }}>
                      {cam.isActive ? "🟢 Aktif" : "🔴 Pasif"}
                    </span>
                  </td>
                  <td style={{ textAlign: 'center', padding: '15px', display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' }}>
                    <button onClick={() => setActiveStream(cam)} disabled={!cam.isActive} style={{ padding: '8px 12px', backgroundColor: cam.isActive ? '#0d6efd' : '#6c757d', color: 'white', border: 'none', borderRadius: '5px', cursor: cam.isActive ? 'pointer' : 'not-allowed', fontWeight: 'bold' }}>🎥 İzle</button>
                    <button onClick={() => handleCheckWeather(cam.location)} style={{ padding: '8px 12px', backgroundColor: '#17a2b8', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>🌤️ Hava</button>
                    
                    {isAdmin && (
                      <>
                        <button onClick={() => setManagingCamera(cam)} disabled={!cam.isActive} style={{ padding: '8px 12px', backgroundColor: cam.isActive ? '#6f42c1' : '#6c757d', color: 'white', border: 'none', borderRadius: '5px', cursor: cam.isActive ? 'pointer' : 'not-allowed', fontWeight: 'bold' }}>⚙️ Yönet</button>
                        <button onClick={() => handleToggleStatus(cam.id)} style={{ padding: '8px 12px', backgroundColor: '#ffc107', color: '#000', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>🔄</button>
                        <button onClick={() => handleDelete(cam.id)} style={{ padding: '8px 12px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>🗑️</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default App;
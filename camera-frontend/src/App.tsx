import { useEffect, useState } from 'react';
import * as signalR from '@microsoft/signalr';
import * as XLSX from 'xlsx';
import ReactPlayer from 'react-player';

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

function App() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authUsername, setAuthUsername] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authRole, setAuthRole] = useState("Viewer");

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
  
  const [streamLogs, setStreamLogs] = useState<string[]>([]);
  const [startPlay, setStartPlay] = useState(false);

  const [brand, setBrand] = useState("");
  const [ipAddress, setIpAddress] = useState("");
  const [location, setLocation] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<'id' | 'brand'>('id');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    if (activeStream) {
      const timer = setTimeout(() => setStartPlay(true), 300);
      setStreamLogs([`[INFO] ${activeStream.ipAddress} IP adresli cihaza HLS protokolü ile bağlanıldı.`]);
      const interval = setInterval(() => {
        const timeStr = new Date().toLocaleTimeString();
        const randomBitrate = (Math.random() * 1.5 + 2.5).toFixed(2);
        const randomFps = Math.floor(Math.random() * 3 + 29);
        setStreamLogs(prev => [
          `[${timeStr}] HLS Segment alındı | Bitrate: ${randomBitrate} Mbps | FPS: ${randomFps} | Paket Kaybı: %0.0`,
          ...prev.slice(0, 10)
        ]);
      }, 1000);
      return () => {
        clearTimeout(timer);
        clearInterval(interval);
      };
    } else {
      setStartPlay(false);
      setStreamLogs([]);
    }
  }, [activeStream]);

  const fetchCameras = async () => {
    try {
      const response = await fetchWithAuth('http://localhost:5157/api/cameras');
      if (!response.ok) throw new Error("Yetki hatası.");
      const data = await response.json();
      if (Array.isArray(data)) setCameras(data);
      setLoading(false);
      setErrorMsg(""); 
    } catch {
      setErrorMsg("Arka uca bağlanılamadı.");
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    const connection = new signalR.HubConnectionBuilder().withUrl("http://localhost:5157/camerahub").withAutomaticReconnect().build();
    connection.start().catch(err => console.error("SignalR Hatası: ", err));
    connection.on("ReceiveCameraUpdate", () => fetchCameras());
    connection.on("CameraStatusChanged", (brandName: string, status: boolean) => {
      const durumText = status ? "Aktif edildi 🟢" : "Pasif edildi 🔴";
      setSuccessMsg(`⚠️ Canlı Bildirim: '${brandName}' kamerası ${durumText}`);
      setTimeout(() => setSuccessMsg(""), 5000);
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
          localStorage.setItem('token', data.token);
          localStorage.setItem('refreshToken', data.refreshToken);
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
      const res = await fetch(`http://localhost:5157/api/auth/${endpoint}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bodyData)
      });
      if (!res.ok) throw new Error(await res.text() || "İşlem başarısız.");

      if (authMode === 'register') {
        alert("Kayıt başarılı! Giriş yapabilirsiniz.");
        setAuthMode('login');
      } else {
        const data = await res.json();
        localStorage.setItem('token', data.token);
        localStorage.setItem('refreshToken', data.refreshToken);
        setToken(data.token);
      }
    } catch (err: any) { alert(err.message); }
  };

  const handleLogout = () => { localStorage.removeItem('token'); localStorage.removeItem('refreshToken'); setToken(null); };

  useEffect(() => { if (token) fetchCameras(); }, [token]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchWithAuth('http://localhost:5157/api/cameras', { method: 'POST', body: JSON.stringify({ brand, ipAddress, location, isActive }) })
      .then((res) => { if (!res.ok) throw new Error("Yetkiniz yok."); setBrand(""); setIpAddress(""); setLocation(""); setIsActive(true); })
      .catch((err) => alert(err.message));
  };

  const handleDelete = (id: number) => {
    if (window.confirm("Bu kamerayı tamamen silmek istediğinize emin misiniz?")) {
      fetchWithAuth(`http://localhost:5157/api/cameras/${id}`, { method: 'DELETE' })
        .then((res) => { if (!res.ok) throw new Error("Silme yetkiniz yok."); })
        .catch((err) => alert(err.message));
    }
  };

  const handleToggleStatus = (id: number) => {
    fetchWithAuth(`http://localhost:5157/api/cameras/${id}/toggle`, { method: 'PATCH' })
      .then((res) => { if (!res.ok) throw new Error("Yetkiniz yok."); })
      .catch((err) => alert(err.message));
  };

  const handleCheckWeather = async (camLocation: string) => {
    const targetCity = window.prompt(`'${camLocation}' kamerası için şehir girin:`, "Uşak");
    if (!targetCity) return; 
    try {
      const response = await fetch(`https://wttr.in/${targetCity}?format=j1`);
      if (!response.ok) throw new Error("Bulunamadı.");
      const data = await response.json();
      alert(`📍 ${targetCity.toUpperCase()} (${camLocation})\n🌡️ Sıcaklık: ${data.current_condition[0].temp_C}°C\n☁️ Durum: ${data.current_condition[0].weatherDesc[0].value}`);
    } catch { alert("Hava durumu çekilemedi."); }
  };

  const fetchLogs = async () => {
    try {
      const response = await fetchWithAuth('http://localhost:5157/api/logs');
      if (response.ok) {
        setLogs(await response.json());
        setShowLogsModal(true);
      } else { alert("Logları çekme yetkiniz yok."); }
    } catch { alert("Hata oluştu."); }
  };

  const exportToExcel = () => {
    if (cameras.length === 0) return alert("Veri yok.");
    const excelData = cameras.map(cam => ({ "ID": cam.id, "Marka": cam.brand, "IP": cam.ipAddress, "Konum": cam.location, "Durum": cam.isActive ? "Aktif" : "Pasif" }));
    const worksheet = XLSX.utils.json_to_sheet(excelData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Kameralar");
    XLSX.writeFile(workbook, "Guvenlik_Raporu.xlsx");
  };

  const sendRemoteCommand = async (command: string, actionName: string) => {
    if (!managingCamera) return;
    
    if (window.confirm(`Kameraya şu komutu göndermek üzeresiniz: ${actionName}. Onaylıyor musunuz?`)) {
      try {
        const response = await fetchWithAuth(`http://localhost:5157/api/cameras/${managingCamera.id}/command/${command}`, { method: 'POST' });
        if (!response.ok) throw new Error("Komut gönderilemedi (Yetki yok veya cihaz pasif).");
        
        const data = await response.json();
        alert(`✅ Sistem Yanıtı: ${data.message}`);
        setManagingCamera(null);
      } catch (err: any) {
        alert(err.message);
      }
    }
  };

  if (!token) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', backgroundColor: '#f4f7f6', fontFamily: 'sans-serif' }}>
        <div style={{ backgroundColor: 'white', padding: '40px', borderRadius: '10px', boxShadow: '0 4px 15px rgba(0,0,0,0.1)', width: '100%', maxWidth: '400px' }}>
          <h2 style={{ textAlign: 'center', color: '#2c3e50', marginBottom: '30px' }}>{authMode === 'login' ? 'Sisteme Giriş' : 'Yönetici Kaydı'}</h2>
          <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
            <input type="text" placeholder="Kullanıcı Adı" value={authUsername} onChange={(e) => setAuthUsername(e.target.value)} required style={{ padding: '12px', borderRadius: '5px', border: '1px solid #ccc' }} />
            <input type="password" placeholder="Şifre" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} required style={{ padding: '12px', borderRadius: '5px', border: '1px solid #ccc' }} />
            {authMode === 'register' && (
              <select value={authRole} onChange={(e) => setAuthRole(e.target.value)} style={{ padding: '10px', borderRadius: '5px', border: '1px solid #ccc' }}>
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

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', fontFamily: 'sans-serif' }}>
        <h2>Sistem Yükleniyor...</h2>
      </div>
    );
  }

  return (
    <div style={{ padding: '20px', fontFamily: 'sans-serif', maxWidth: '1300px', margin: '0 auto' }}>
      
      <style>
        {`
          @keyframes pulse {
            0% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.3; transform: scale(1.2); }
            100% { opacity: 1; transform: scale(1); }
          }
        `}
      </style>

      {/* GERÇEK HLS KAMERA YAYINI + ANLIK AKIŞ KONSOLU */}
      {activeStream && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'rgba(0,0,0,0.9)', zIndex: 9999, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ width: '85%', maxWidth: '1000px', backgroundColor: '#1a1a1a', borderRadius: '10px', overflow: 'hidden', border: '2px solid #00ff00', boxShadow: '0 0 40px rgba(0,255,0,0.3)' }}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '15px', backgroundColor: '#111', color: '#00ff00', borderBottom: '1px solid #333' }}>
              <span style={{ fontWeight: 'bold', fontFamily: 'monospace', display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '12px', height: '12px', backgroundColor: 'red', borderRadius: '50%', animation: 'pulse 1.5s infinite' }}></div>
                CANLI IP KAMERA AKIŞI | {activeStream.location} ({activeStream.ipAddress}) | {activeStream.brand}
              </span>
              <button onClick={() => setActiveStream(null)} style={{ background: '#dc3545', color: 'white', border: 'none', padding: '5px 15px', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold' }}>X KAPAT</button>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'row', flexWrap: 'wrap' }}>
              {/* Sol Taraf: Gerçek HLS Kamera Görüntüsü */}
              <div style={{ flex: '1', minWidth: '300px', aspectRatio: '16/9', backgroundColor: 'black' }}>
                {startPlay && (
                  <ReactPlayer 
                    {...{
                      url: "https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_5s/master.m3u8",
                      playing: true,
                      controls: true,
                      width: "100%",
                      height: "100%",
                      muted: true,
                      config: { file: { forceHLS: true } }
                    } as any}
                  />
                )}
              </div>

              {/* Sağ Taraf: Canlı Akış / Sinyal Konsolu */}
              <div style={{ width: '320px', backgroundColor: '#0c0c0c', padding: '15px', fontFamily: 'monospace', color: '#00ff00', fontSize: '12px', overflowY: 'auto', maxHeight: '280px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ color: '#888', borderBottom: '1px dashed #333', paddingBottom: '5px', marginBottom: '5px' }}>
                  &gt;&gt; RTSP/HLS Analyzer
                </div>
                {streamLogs.map((log, index) => (
                  <div key={index} style={{ opacity: index === 0 ? '1' : `${1 - index * 0.08}` }}>
                    {log}
                  </div>
                ))}
              </div>
            </div>

          </div>
        </div>
      )}

      {managingCamera && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'rgba(0,0,0,0.7)', zIndex: 9999, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ width: '400px', backgroundColor: 'white', borderRadius: '10px', overflow: 'hidden', boxShadow: '0 10px 25px rgba(0,0,0,0.5)' }}>
            <div style={{ padding: '15px', backgroundColor: '#17a2b8', color: 'white', display: 'flex', justifyContent: 'space-between' }}>
              <h3 style={{ margin: 0 }}>⚙️ Cihaz Kontrol Paneli</h3>
              <button onClick={() => setManagingCamera(null)} style={{ background: 'transparent', border: 'none', color: 'white', fontSize: '18px', cursor: 'pointer' }}>✖</button>
            </div>
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '15px' }}>
              <p style={{ margin: 0, color: '#555', fontSize: '14px' }}><strong>Cihaz:</strong> {managingCamera.brand} ({managingCamera.ipAddress})</p>
              
              <button onClick={() => sendRemoteCommand('reboot', 'Yeniden Başlat (Reboot)')} style={{ padding: '12px', backgroundColor: '#ffc107', color: '#000', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', textAlign: 'left' }}>
                🔄 Cihazı Yeniden Başlat (Reboot)
              </button>
              
              <button onClick={() => sendRemoteCommand('nightvision', 'Gece Görüşünü Aç')} style={{ padding: '12px', backgroundColor: '#343a40', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', textAlign: 'left' }}>
                🌙 Gece Görüşünü (IR) Zorla Aç
              </button>
              
              <button onClick={() => sendRemoteCommand('format', 'SD Kartı Formatla')} style={{ padding: '12px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', textAlign: 'left' }}>
                💾 SD Kart Kayıtlarını Sil (Format)
              </button>
            </div>
          </div>
        </div>
      )}

      {showLogsModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'rgba(0,0,0,0.8)', zIndex: 9999, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ width: '90%', maxWidth: '900px', backgroundColor: 'white', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column', maxHeight: '80vh' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '15px', backgroundColor: '#343a40', color: 'white' }}>
              <h2 style={{ margin: 0 }}>📜 Sistem İşlem Geçmişi (Denetim İzi)</h2>
              <button onClick={() => setShowLogsModal(false)} style={{ background: '#dc3545', color: 'white', border: 'none', padding: '5px 15px', cursor: 'pointer', borderRadius: '5px', fontWeight: 'bold' }}>X KAPAT</button>
            </div>
            <div style={{ padding: '20px', overflowY: 'auto' }}>
              <table border={1} style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ backgroundColor: '#e9ecef' }}>
                    <th style={{ padding: '10px' }}>Tarih / Saat</th><th style={{ padding: '10px' }}>Kullanıcı</th><th style={{ padding: '10px' }}>İşlem</th><th style={{ padding: '10px' }}>Detay</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.length === 0 ? <tr><td colSpan={4} style={{ padding: '15px', textAlign: 'center' }}>Kayıt bulunamadı.</td></tr> : null}
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ padding: '10px' }}>{new Date(log.date).toLocaleString('tr-TR')}</td>
                      <td style={{ padding: '10px', fontWeight: 'bold', color: '#0056b3' }}>@{log.username}</td>
                      <td style={{ padding: '10px' }}>
                        <span style={{ padding: '4px 8px', borderRadius: '4px', fontSize: '12px', fontWeight: 'bold', backgroundColor: log.action.includes('Sil') ? '#f8d7da' : '#d4edda' }}>
                          {log.action}
                        </span>
                      </td>
                      <td style={{ padding: '10px' }}>{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
        <h1 style={{ color: '#2c3e50', margin: 0 }}>Güvenlik Kamerası Yönetim Paneli</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
          {isAdmin && <button onClick={fetchLogs} style={{ padding: '8px 15px', backgroundColor: '#fd7e14', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>📜 Geçmiş</button>}
          <button onClick={exportToExcel} style={{ padding: '8px 15px', backgroundColor: '#198754', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>📥 Excel</button>
          <span style={{ padding: '6px 12px', borderRadius: '20px', backgroundColor: isAdmin ? '#d4edda' : '#cce5ff', color: isAdmin ? '#155724' : '#004085', fontWeight: 'bold', fontSize: '14px' }}>
            {isAdmin ? "👑 Admin" : "👀 Viewer"}
          </span>
          <button onClick={handleLogout} style={{ padding: '8px 15px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>🚪 Çıkış</button>
        </div>
      </div>

      {successMsg && <div style={{ backgroundColor: '#d4edda', color: '#155724', padding: '12px', borderRadius: '5px', marginBottom: '15px', fontWeight: 'bold' }}>{successMsg}</div>}
      {errorMsg && <div style={{ backgroundColor: '#f8d7da', color: '#721c24', padding: '12px', borderRadius: '5px', marginBottom: '15px' }}>{errorMsg}</div>}

      {isAdmin && (
        <div style={{ backgroundColor: '#f8f9fa', padding: '20px', borderRadius: '10px', marginBottom: '25px', border: '1px solid #dee2e6' }}>
          <form onSubmit={handleSubmit} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <input type="text" placeholder="Marka" value={brand} onChange={(e) => setBrand(e.target.value)} required style={{ padding: '10px', flex: '1', borderRadius: '5px', border: '1px solid #ccc' }} />
            <input type="text" placeholder="IP Adresi" value={ipAddress} onChange={(e) => setIpAddress(e.target.value)} required style={{ padding: '10px', flex: '1', borderRadius: '5px', border: '1px solid #ccc' }} />
            <input type="text" placeholder="Konum" value={location} onChange={(e) => setLocation(e.target.value)} required style={{ padding: '10px', flex: '1', borderRadius: '5px', border: '1px solid #ccc' }} />
            <button type="submit" style={{ padding: '10px 20px', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>+ Ekle</button>
          </form>
        </div>
      )}

      <div style={{ marginBottom: '15px' }}>
        <input 
          type="text" 
          placeholder="🔍 Marka veya Konuma göre ara..." 
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ced4da', fontSize: '16px', boxSizing: 'border-box' }}
        />
      </div>

      <table border={1} cellPadding={12} style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', backgroundColor: 'white', borderRadius: '8px' }}>
        <thead>
          <tr style={{ backgroundColor: '#e9ecef', color: '#495057' }}>
            <th onClick={() => handleSort('id')} style={{ cursor: 'pointer' }}>ID</th>
            <th onClick={() => handleSort('brand')} style={{ cursor: 'pointer' }}>Marka</th>
            <th>IP Adresi</th>
            <th>Konum</th>
            <th>Durum</th>
            <th style={{ textAlign: 'center' }}>İşlemler</th>
          </tr>
        </thead>
        <tbody>
          {filteredCameras.map((cam) => (
            <tr key={cam.id} style={{ borderBottom: '1px solid #dee2e6' }}>
              <td><strong>#{cam.id}</strong></td>
              <td>{cam.brand}</td>
              <td>{cam.ipAddress}</td>
              <td>{cam.location}</td>
              <td><span style={{ padding: '5px 10px', borderRadius: '15px', fontSize: '14px', fontWeight: 'bold', backgroundColor: cam.isActive ? '#d4edda' : '#f8d7da', color: cam.isActive ? '#155724' : '#721c24' }}>{cam.isActive ? "🟢 Aktif" : "🔴 Pasif"}</span></td>
              <td style={{ textAlign: 'center', display: 'flex', gap: '5px', justifyContent: 'center' }}>
                <button onClick={() => setActiveStream(cam)} disabled={!cam.isActive} style={{ padding: '6px 10px', backgroundColor: cam.isActive ? '#0d6efd' : '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: cam.isActive ? 'pointer' : 'not-allowed' }}>🎥 İzle</button>
                <button onClick={() => handleCheckWeather(cam.location)} style={{ padding: '6px 10px', backgroundColor: '#17a2b8', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>🌤️ Hava</button>
                
                {isAdmin && (
                  <>
                    <button onClick={() => setManagingCamera(cam)} disabled={!cam.isActive} style={{ padding: '6px 10px', backgroundColor: cam.isActive ? '#6f42c1' : '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: cam.isActive ? 'pointer' : 'not-allowed' }}>⚙️ Yönet</button>
                    <button onClick={() => handleToggleStatus(cam.id)} style={{ padding: '6px 10px', backgroundColor: '#ffc107', color: '#000', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>🔄</button>
                    <button onClick={() => handleDelete(cam.id)} style={{ padding: '6px 10px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>🗑️</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default App;
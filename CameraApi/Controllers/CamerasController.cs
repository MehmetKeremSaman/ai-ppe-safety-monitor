using CameraApi.Data;
using CameraApi.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authorization; 
using System.Security.Claims;
using Microsoft.AspNetCore.SignalR; // YENİ: SignalR için
using CameraApi.Hubs; // YENİ: Kendi yazdığımız Hub için

namespace CameraApi.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class CamerasController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IHubContext<CameraHub> _hubContext; // YENİ: Canlı yayın merkezi

        // Kurucu metoda Hub'ı dahil ediyoruz
        public CamerasController(AppDbContext context, IHubContext<CameraHub> hubContext)
        {
            _context = context;
            _hubContext = hubContext;
        }

        private string GetCurrentUsername()
        {
            return User.Identity?.Name ?? "Bilinmeyen Kullanıcı";
        }

        // HERKESE AÇIK: (Sadece giriş yapan Viewer ve Admin görebilir)
        [Authorize]
        [HttpGet]
        public async Task<ActionResult<IEnumerable<Camera>>> GetCameras()
        {
            return await _context.Cameras.OrderBy(c => c.Id).ToListAsync();
        }

        // SADECE "ADMIN" ROLÜ OLANLAR: Ekleme
        [Authorize(Roles = "Admin")] 
        [HttpPost]
        public async Task<ActionResult<Camera>> PostCamera(Camera camera)
        {
            _context.Cameras.Add(camera);
            
            var log = new Log { Username = GetCurrentUsername(), Action = "Kamera Eklendi", Details = $"{camera.Brand} marka kamera eklendi." };
            _context.Logs.Add(log);
            await _context.SaveChangesAsync();

            // YENİ: React'e "Sistemde yeni veri var, ekranı yenile" diye canlı bağır!
            await _hubContext.Clients.All.SendAsync("ReceiveCameraUpdate");

            return CreatedAtAction(nameof(GetCameras), new { id = camera.Id }, camera);
        }

        // SADECE "ADMIN" ROLÜ OLANLAR: Silme
        [Authorize(Roles = "Admin")] 
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteCamera(int id)
        {
            var camera = await _context.Cameras.FindAsync(id);
            if (camera == null) return NotFound();

            _context.Cameras.Remove(camera);
            
            var log = new Log { Username = GetCurrentUsername(), Action = "Kamera Silindi", Details = $"ID: {id} silindi." };
            _context.Logs.Add(log);
            await _context.SaveChangesAsync();

            // YENİ: React'e canlı bildir
            await _hubContext.Clients.All.SendAsync("ReceiveCameraUpdate");

            return NoContent();
        }

        // SADECE "ADMIN" ROLÜ OLANLAR: Durum Değiştirme
        [Authorize(Roles = "Admin")] 
        [HttpPatch("{id}/toggle")]
        public async Task<IActionResult> ToggleCameraStatus(int id)
        {
            var camera = await _context.Cameras.FindAsync(id);
            if (camera == null) return NotFound();

            camera.IsActive = !camera.IsActive;

            var log = new Log { Username = GetCurrentUsername(), Action = "Durum Değiştirildi", Details = $"{camera.Brand} kamerası durumu değişti." };
            _context.Logs.Add(log);
            await _context.SaveChangesAsync();

            // YENİ: React'e "Şu isimli kameranın durumu değişti" diye canlı özel mesaj at!
            await _hubContext.Clients.All.SendAsync("CameraStatusChanged", camera.Brand, camera.IsActive);
            // Listeyi güncellemesi için de tetikle
            await _hubContext.Clients.All.SendAsync("ReceiveCameraUpdate");

            return NoContent();
        }// =========================================================================
        // YENİ: UZAKTAN CİHAZ YÖNETİMİ (ONVIF SİMÜLASYONU)
        // =========================================================================
        [HttpPost("{id}/command/{commandType}")]
        [Authorize(Roles = "Admin")] // Sadece yetkililer cihaz komutu gönderebilir
        public async Task<IActionResult> ExecuteCommand(int id, string commandType)
        {
            var camera = await _context.Cameras.FindAsync(id);
            if (camera == null) return NotFound("Kamera bulunamadı.");
            if (!camera.IsActive) return BadRequest("Pasif kameraya komut gönderilemez. Önce cihazı aktif edin.");

            string actionText = "";
            switch (commandType.ToLower())
            {
                case "reboot": actionText = "Uzaktan Yeniden Başlatıldı (Reboot)"; break;
                case "format": actionText = "SD Kart Kayıtları Silindi (Format)"; break;
                case "nightvision": actionText = "Gece Görüşü (IR) Zorunlu Aktif Edildi"; break;
                default: return BadRequest("Geçersiz komut.");
            }

            // Yapılan işlemi Log tablomuza şak diye kaydediyoruz!
            var username = User.Identity?.Name ?? "Bilinmeyen Yönetici";
            var log = new Log
            {
                Username = username,
                Action = "Cihaz Yönetimi",
                Details = $"[{camera.Brand} - {camera.IpAddress}] kamerasına komut iletildi: {actionText}",
                Date = DateTime.UtcNow
            };
            
            _context.Logs.Add(log);
            await _context.SaveChangesAsync();

            return Ok(new { message = $"Başarılı: {actionText}" });
        }
    }
}
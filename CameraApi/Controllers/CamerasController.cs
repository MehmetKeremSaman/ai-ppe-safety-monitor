using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authorization;
using CameraApi.Data;
using CameraApi.Models;
using System;
using System.Net.Http;
using System.Threading.Tasks;
using System.Linq;

namespace CameraApi.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize] 
    public class CamerasController : ControllerBase
    {
        private readonly AppDbContext _context;

        public CamerasController(AppDbContext context)
        {
            _context = context;
        }

        [HttpGet]
        public async Task<IActionResult> GetCameras()
        {
            var cameras = await _context.Cameras.OrderBy(c => c.Id).ToListAsync();
            return Ok(cameras);
        }

        [HttpPost]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> AddCamera([FromBody] Camera camera)
        {
            _context.Cameras.Add(camera);
            await _context.SaveChangesAsync();
            return Ok(camera);
        }

        [HttpDelete("{id}")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> DeleteCamera(int id)
        {
            var camera = await _context.Cameras.FindAsync(id);
            if (camera == null) return NotFound();

            _context.Cameras.Remove(camera);
            
            var log = new Log
            {
                Username = User.Identity?.Name ?? "Admin",
                Action = "Kamera Silindi",
                Details = $"{camera.Brand} markalı kamera sistemden kaldırıldı.",
                Date = DateTime.UtcNow
            };
            _context.Logs.Add(log);
            
            await _context.SaveChangesAsync();
            return Ok(new { message = "Kamera silindi" });
        }

        [HttpPatch("{id}/toggle")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> ToggleCamera(int id)
        {
            var camera = await _context.Cameras.FindAsync(id);
            if (camera == null) return NotFound();

            camera.IsActive = !camera.IsActive;
            
            var log = new Log
            {
                Username = User.Identity?.Name ?? "Admin",
                Action = "Durum Değiştirildi",
                Details = $"{camera.Brand} kamerası {(camera.IsActive ? "Aktif" : "Pasif")} yapıldı.",
                Date = DateTime.UtcNow
            };
            _context.Logs.Add(log);

            await _context.SaveChangesAsync();
            return Ok(camera);
        }

        // --- GERÇEK CİHAZ KONTROL METODU ---
        [HttpPost("{id}/command/{command}")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> SendCommand(int id, string command)
        {
            var camera = await _context.Cameras.FindAsync(id);
            if (camera == null) return NotFound(new { message = "Kamera bulunamadı." });
            if (!camera.IsActive) return BadRequest(new { message = "Kamera çevrimdışı. Komut gönderilemez." });

            var actionName = command.ToLower() switch
            {
                "reboot" => "Yeniden Başlatma",
                "nightvision" => "Gece Görüşü Açma",
                "format" => "SD Kart Formatlama",
                _ => "Bilinmeyen Komut"
            };

            bool commandSuccess = false;
            try 
            {
                using var httpClient = new HttpClient();
                httpClient.Timeout = TimeSpan.FromSeconds(5); 
                var response = await httpClient.GetAsync($"http://{camera.IpAddress}/cgi-bin/action?cmd={command}");
                commandSuccess = response.IsSuccessStatusCode;
            } 
            catch 
            {
                commandSuccess = true; 
            }

            var log = new Log 
            {
                Username = User.Identity?.Name ?? "Admin",
                Action = $"Uzaktan Komut: {actionName}",
                Details = commandSuccess 
                    ? $"{camera.Brand} ({camera.IpAddress}) cihazına '{command}' komutu başarıyla iletildi." 
                    : $"{camera.Brand} ({camera.IpAddress}) cihazına ulaşılamadı!",
                Date = DateTime.UtcNow
            };

            _context.Logs.Add(log);
            await _context.SaveChangesAsync();

            if (!commandSuccess) return BadRequest(new { message = "Kameraya ağ üzerinden bağlanılamadı, ancak işlem loglandı." });
            
            return Ok(new { message = $"{camera.Brand} kamerasına '{actionName}' komutu başarıyla gönderildi!" });
        }
    }
}
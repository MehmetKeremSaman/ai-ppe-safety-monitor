using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using System.Security.Cryptography;
using CameraApi.Data;
using CameraApi.Models;
using Microsoft.EntityFrameworkCore;

namespace CameraApi.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class AuthController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IConfiguration _configuration;

        public AuthController(AppDbContext context, IConfiguration configuration)
        {
            _context = context;
            _configuration = configuration;
        }

        // --- İstemciden Gelecek Veri Modelleri (DTO'lar) ---
        public class UserLoginDto 
        { 
            public string Username { get; set; } = string.Empty; 
            public string Password { get; set; } = string.Empty; 
        }

        // YENİ EKLENEN: Kayıt olurken Rol (Admin/Viewer) seçebilmek için
        public class UserRegisterDto 
        { 
            public string Username { get; set; } = string.Empty; 
            public string Password { get; set; } = string.Empty; 
            public string Role { get; set; } = "Viewer"; // Seçilmezse varsayılan olarak Viewer
        }

        public class TokenRequestDto 
        { 
            public string RefreshToken { get; set; } = string.Empty; 
        }

        // 1. İLK KULLANICIYI OLUŞTURMAK İÇİN
        [HttpPost("register")]
        public async Task<IActionResult> Register(UserRegisterDto request)
        {
            if(await _context.Users.AnyAsync(u => u.Username == request.Username)) 
                return BadRequest("Bu kullanıcı adı zaten mevcut.");

            var user = new User
            {
                Username = request.Username,
                // Şifreyi veritabanına açıkça 12345 diye yazamayız, şifreleyerek (Hash) kaydediyoruz
                PasswordHash = HashPassword(request.Password),
                Role = request.Role // YENİ: Rolü veritabanına kaydediyoruz
            };

            _context.Users.Add(user);
            await _context.SaveChangesAsync();
            return Ok($"{request.Role} hesabı başarıyla oluşturuldu.");
        }

        // 2. GİRİŞ YAP VE TOKEN'LARI ÜRET
        [HttpPost("login")]
        public async Task<IActionResult> Login(UserLoginDto request)
        {
            // Kullanıcıyı bul
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Username == request.Username);
            
            // Kullanıcı yoksa veya şifrenin hashlenmiş hali veritabanındakiyle uyuşmuyorsa
            if (user == null || user.PasswordHash != HashPassword(request.Password))
            {
                return Unauthorized("Kullanıcı adı veya şifre hatalı.");
            }

            // Her şey doğruysa Token'ları üret
            var accessToken = GenerateAccessToken(user);
            var refreshToken = GenerateRefreshToken();

            // Refresh Token'ı 7 gün ömürlü olacak şekilde veritabanına kaydet
            user.RefreshToken = refreshToken;
            user.RefreshTokenExpiryTime = DateTime.UtcNow.AddDays(7); 
            await _context.SaveChangesAsync();

            // Token'ları React'e gönder
            return Ok(new { Token = accessToken, RefreshToken = refreshToken });
        }

        // 3. SÜRESİ DOLAN ACCESS TOKEN'I YENİLE
        [HttpPost("refresh-token")]
        public async Task<IActionResult> RefreshToken(TokenRequestDto request)
        {
            var user = await _context.Users.FirstOrDefaultAsync(u => u.RefreshToken == request.RefreshToken);
            
            if (user == null || user.RefreshTokenExpiryTime <= DateTime.UtcNow)
            {
                return Unauthorized("Geçersiz veya süresi dolmuş Refresh Token. Lütfen tekrar giriş yapın.");
            }

            // Eski Refresh Token doğruysa, yepyeni token'lar üret
            var newAccessToken = GenerateAccessToken(user);
            var newRefreshToken = GenerateRefreshToken();

            user.RefreshToken = newRefreshToken;
            await _context.SaveChangesAsync();

            return Ok(new { Token = newAccessToken, RefreshToken = newRefreshToken });
        }


        // ================= YARDIMCI METOTLAR =================

        // 15 Dakikalık Access Token Üretir
        private string GenerateAccessToken(User user)
        {
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_configuration["Jwt:Key"]!));
            var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var claims = new[]
            {
                new Claim(ClaimTypes.Name, user.Username),
                new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
                new Claim(ClaimTypes.Role, user.Role) // YENİ: JWT biletine kullanıcının rolünü (Admin/Viewer) damgalıyoruz
            };

            var token = new JwtSecurityToken(
                issuer: _configuration["Jwt:Issuer"],
                audience: _configuration["Jwt:Audience"],
                claims: claims,
                expires: DateTime.UtcNow.AddMinutes(15), 
                signingCredentials: credentials);

            return new JwtSecurityTokenHandler().WriteToken(token);
        }

        // Rastgele karakterlerden oluşan benzersiz bir Refresh Token üretir
        private string GenerateRefreshToken()
        {
            var randomNumber = new byte[32];
            using var rng = RandomNumberGenerator.Create();
            rng.GetBytes(randomNumber);
            return Convert.ToBase64String(randomNumber);
        }

        // Şifreyi geri döndürülemez şekilde (SHA256) şifreler
        private string HashPassword(string password)
        {
            using var sha256 = SHA256.Create();
            var hashedBytes = sha256.ComputeHash(Encoding.UTF8.GetBytes(password));
            return Convert.ToBase64String(hashedBytes);
        }
    }
}
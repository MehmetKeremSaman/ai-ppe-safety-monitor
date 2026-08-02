namespace CameraApi.Models
{
    public class User
    {
        public int Id { get; set; }
        public string Username { get; set; } = string.Empty;
        
        // Şifreyi asla açık metin tutmayacağız, şifrelenmiş (Hash) halini tutacağız
        public string PasswordHash { get; set; } = string.Empty;
        public string Role { get; set; } = "Viewer";
        // Refresh Token bilgileri
        public string? RefreshToken { get; set; }
        public DateTime RefreshTokenExpiryTime { get; set; }
    }
}
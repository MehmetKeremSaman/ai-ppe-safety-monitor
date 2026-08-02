using System;

namespace CameraApi.Models
{
    public class Log
    {
        public int Id { get; set; }
        
        public string Username { get; set; } = string.Empty;
        
        public string Action { get; set; } = string.Empty;
        
        public string Details { get; set; } = string.Empty;
        
        // Hata veren kısım burasıydı, Date sütununu buraya ekledik!
        public DateTime Date { get; set; }
    }
}
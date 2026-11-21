using System.ComponentModel.DataAnnotations;

namespace CameraApi.Models
{
    public class Ihlal
    {
        [Key]
        public int Id { get; set; }
        public string? Kamera { get; set; }
        public string? Olay { get; set; }
        public DateTime Tarih { get; set; }
    }
}
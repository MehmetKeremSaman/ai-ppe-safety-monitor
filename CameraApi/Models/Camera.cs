namespace CameraApi.Models
{
    public class Camera
    {
        public int Id { get; set; }
        public string Brand { get; set; } = string.Empty; // Kameranın markası
        public string IpAddress { get; set; } = string.Empty; // IP adresi
        public string Location { get; set; } = string.Empty; // Takıldığı yer
        public bool IsActive { get; set; } // YENİ EKLENDİ: Kameranın aktiflik durumu
    }
}
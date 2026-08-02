using CameraApi.Models;
using Microsoft.EntityFrameworkCore;

namespace CameraApi.Data
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
        {
        }

        // Mevcut Kameralar tablomuz
        public DbSet<Camera> Cameras { get; set; }
        
        // YENİ EKLENEN: Kullanıcılar tablomuz
        public DbSet<User> Users { get; set; }
        public DbSet<Log> Logs { get; set; }
    }
}
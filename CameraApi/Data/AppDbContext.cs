using Microsoft.EntityFrameworkCore;
using CameraApi.Models;

namespace CameraApi.Data
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

        public DbSet<Camera> Cameras { get; set; }
        public DbSet<User> Users { get; set; } 
        public DbSet<Log> Logs { get; set; } 
        
        // --- YENİ EKLENEN KISIM: RabbitMQ'dan gelen alarmlar ---
        public DbSet<Ihlal> Ihlaller { get; set; } 
    }
}
using System.Text;
using System.Text.Json;
using System.Collections.Concurrent;
using CameraApi.Data;
using CameraApi.Models;
using CameraApi.Hubs; 
using Microsoft.AspNetCore.SignalR; 
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;

namespace CameraApi
{
    // --- YENİ: JSON Okuyucuyu kandırmak için "Düz Yazı" modelli sahte sınıf ---
    public class GelenIhlal
    {
        public string Kamera { get; set; }
        public string Olay { get; set; }
        public string Tarih { get; set; } // Tarihi DateTime değil String yapıyoruz ki okurken çökmesin!
    }

    public class RabbitMqListener : BackgroundService
    {
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly IHubContext<CameraHub> _hubContext; 
        private static readonly ConcurrentDictionary<string, DateTime> _sonAlarmlar = new();

        public RabbitMqListener(IServiceScopeFactory scopeFactory, IHubContext<CameraHub> hubContext) 
        {
            _scopeFactory = scopeFactory;
            _hubContext = hubContext;
        }

        protected override Task ExecuteAsync(CancellationToken stoppingToken)
        {
            var factory = new ConnectionFactory() { HostName = "rabbitmq" };
            
            try 
            {
                var connection = factory.CreateConnection();
                var channel = connection.CreateModel();

                channel.QueueDeclare(queue: "ihlal_kuyrugu", durable: false, exclusive: false, autoDelete: false, arguments: null);

                var consumer = new EventingBasicConsumer(channel);
                
                consumer.Received += async (model, ea) => 
                {
                    var body = ea.Body.ToArray();
                    var message = Encoding.UTF8.GetString(body);
                    
                    Console.WriteLine($"\n🚨 [ALARM YAKALANDI] {message}");

                    var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
                    
                    // Veriyi gerçek modele değil, çökme riski sıfır olan sahte modele (GelenIhlal) çözümlüyoruz
                    var gelenVeri = JsonSerializer.Deserialize<GelenIhlal>(message, options);

                    if (gelenVeri != null && !string.IsNullOrEmpty(gelenVeri.Kamera))
                    {
                        if (_sonAlarmlar.TryGetValue(gelenVeri.Kamera, out DateTime sonAlarmZamani))
                        {
                            var gecenSure = (DateTime.Now - sonAlarmZamani).TotalSeconds;
                            
                            if (gecenSure < 10) 
                            {
                                Console.WriteLine($"⏳ [SPAM ENGELLENDİ] {gelenVeri.Kamera} kamerasından gelen ardışık bildirim yoksayıldı.");
                                return; 
                            }
                        }
                        
                        _sonAlarmlar[gelenVeri.Kamera] = DateTime.Now;

                        // Şimdi veriyi gerçek formata çeviriyoruz ve saati zorla C# UTC yapıyoruz (Postgres bayram edecek)
                        var gercekIhlal = new Ihlal
                        {
                            Kamera = gelenVeri.Kamera,
                            Olay = gelenVeri.Olay,
                            Tarih = DateTime.UtcNow 
                        };

                        using (var scope = _scopeFactory.CreateScope())
                        {
                            var dbContext = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                            dbContext.Ihlaller.Add(gercekIhlal);
                            dbContext.SaveChanges();
                            
                            Console.WriteLine("✅ [BAŞARILI] İhlal veritabanına kaydedildi!");
                        }

                        await _hubContext.Clients.All.SendAsync("YeniIhlalGeldi", gercekIhlal);
                        Console.WriteLine("🚀 [SIGNALR] Canlı bildirim React'a fırlatıldı!\n");
                    }
                };

                channel.BasicConsume(queue: "ihlal_kuyrugu", autoAck: true, consumer: consumer);
                Console.WriteLine("[BİLGİ] .NET Nöbetçisi RabbitMQ'yu dinliyor (Kurşun Geçirmez Kalkan Aktif)...");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[HATA] RabbitMQ Dinleyicisi Başlatılamadı: {ex.Message}");
            }

            return Task.CompletedTask;
        }
    }
}
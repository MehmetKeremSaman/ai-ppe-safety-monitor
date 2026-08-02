using CameraApi.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using System.Text;
using CameraApi.Hubs; // YENİ: SignalR Hub için gerekli

var builder = WebApplication.CreateBuilder(args);

// 1. CORS Ayarı (SignalR WebSockets için .AllowCredentials() ve kesin origin eklendi)
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowReactApp",
        policy => policy.WithOrigins("http://localhost:5173")
                        .AllowAnyHeader()
                        .AllowAnyMethod()
                        .AllowCredentials()); // YENİ: SignalR bilet/çerez değişimi için şart!
});

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// YENİ: SignalR Servisini sisteme kaydediyoruz
builder.Services.AddSignalR();

// 2. PostgreSQL Veritabanı Bağlantısı
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

// =========================================================================
// JWT (JSON Web Token) Ayarları
// =========================================================================
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = builder.Configuration["Jwt:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"]!))
        };
    });

var app = builder.Build();

app.UseSwagger();
app.UseSwaggerUI();

app.UseCors("AllowReactApp");

// =========================================================================
// KİMLİK KONTROLÜ (Sırası çok önemlidir!)
// =========================================================================
app.UseAuthentication(); 
app.UseAuthorization();  

app.MapControllers();

// YENİ: SignalR Hub yolunu (Endpoint) haritalandırıyoruz
app.MapHub<CameraHub>("/camerahub");

// =========================================================================
// Veritabanı tablolarını otomatik oluşturma (Sabırlı Versiyon)
// =========================================================================
using (var scope = app.Services.CreateScope())
{
    var dbContext = scope.ServiceProvider.GetRequiredService<CameraApi.Data.AppDbContext>();
    
    int retries = 5;
    while (retries > 0)
    {
        try
        {
            dbContext.Database.EnsureCreated();
            Console.WriteLine("Veritabanı bağlantısı BAŞARILI ve tablolar hazır!");
            break; 
        }
        catch (Exception)
        {
            Console.WriteLine($"Veritabanı henüz uyanmadı, 2 saniye bekleniyor... Kalan deneme hakkı: {retries}");
            System.Threading.Thread.Sleep(2000); 
            retries--;
        }
    }
}

app.Run();
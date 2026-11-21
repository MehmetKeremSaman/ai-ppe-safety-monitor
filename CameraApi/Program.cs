using CameraApi.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using System.Text;
using CameraApi;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowAll",
        policy => policy
            .SetIsOriginAllowed(_ => true) 
            .AllowAnyMethod()
            .AllowAnyHeader()
            .AllowCredentials()); 
});

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

var keyString = builder.Configuration["Jwt:Key"] ?? "super_secret_key_8k_guvenlik_projesi_2026_gizli_anahtar";
var key = Encoding.ASCII.GetBytes(keyString);

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(key),
            ValidateIssuer = false,
            ValidateAudience = false
        };
    });

builder.Services.AddControllers();
builder.Services.AddSignalR(); 

// --- YENİ EKLENEN KISIM: RabbitMQ Nöbetçisini API'ye Tanıtıyoruz ---
builder.Services.AddHostedService<RabbitMqListener>();
// -------------------------------------------------------------------

var app = builder.Build();

app.UseCors("AllowAll");
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

 app.MapHub<CameraApi.Hubs.CameraHub>("/camerahub"); 

using (var scope = app.Services.CreateScope())
{
    var services = scope.ServiceProvider;
    var context = services.GetRequiredService<AppDbContext>();
    context.Database.EnsureCreated(); 
    
    // EF Core tembellik yapıp tabloyu eklemediği için SQL ile biz zorla ekliyoruz:
    context.Database.ExecuteSqlRaw(@"
        CREATE TABLE IF NOT EXISTS ""Ihlaller"" (
            ""Id"" SERIAL PRIMARY KEY,
            ""Kamera"" TEXT,
            ""Olay"" TEXT,
            ""Tarih"" TIMESTAMP NOT NULL
        );
    ");
}

app.Run();
using CameraApi.Data;
using CameraApi.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CameraApi.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize(Roles = "Admin")] // ÇOK ÖNEMLİ: Logları sadece Adminler görebilir!
    public class LogsController : ControllerBase
    {
        private readonly AppDbContext _context;

        public LogsController(AppDbContext context)
        {
            _context = context;
        }

        [HttpGet]
        public async Task<ActionResult<IEnumerable<Log>>> GetLogs()
        {
            // En son yapılan işlem en üstte gelsin diye tersten sıralayıp son 50 kaydı alıyoruz
            return await _context.Logs.OrderByDescending(l => l.Id).Take(50).ToListAsync();
        }
    }
}
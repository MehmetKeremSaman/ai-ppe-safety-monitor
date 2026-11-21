using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authorization;
using CameraApi.Data;
using System.Threading.Tasks;
using System.Linq;

namespace CameraApi.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize]
    public class LogsController : ControllerBase
    {
        private readonly AppDbContext _context;

        public LogsController(AppDbContext context)
        {
            _context = context;
        }

        [HttpGet]
        public async Task<IActionResult> GetLogs()
        {
            var logs = await _context.Logs
                                     .OrderByDescending(l => l.Date)
                                     .Take(50)
                                     .ToListAsync();
            return Ok(logs);
        }
    }
}
using System.Security.Claims;
using System.Text.Json;
using MELIO.Api.Data;
using MELIO.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MELIO.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/preferences")]
public sealed class PreferencesController(AppDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        if (!TryUser(out var userId)) return Unauthorized();
        var item = await db.UserPreferences.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == userId, ct);
        if (item is null) return Ok(new { appearance = new { theme = "paper", textSize = "standard", reduceMotion = false },
            notifications = new { taskReminders = true, studyNudges = true, rewardUpdates = true } });
        return Ok(new {
            appearance = JsonSerializer.Deserialize<JsonElement>(item.AppearanceJson),
            notifications = JsonSerializer.Deserialize<JsonElement>(item.NotificationsJson)
        });
    }

    [HttpPut]
    public async Task<IActionResult> Put(PreferenceRequest request, CancellationToken ct)
    {
        if (!TryUser(out var userId)) return Unauthorized();
        if (request.Appearance.ValueKind != JsonValueKind.Object || request.Notifications.ValueKind != JsonValueKind.Object)
            return BadRequest(new { message = "Preference payload is invalid." });
        var appearance = request.Appearance;
        var notifications = request.Notifications;
        var theme = appearance.TryGetProperty("theme", out var themeValue) ? themeValue.GetString() : null;
        var textSize = appearance.TryGetProperty("textSize", out var sizeValue) ? sizeValue.GetString() : null;
        if (theme is not ("paper" or "rose" or "mint") || textSize is not ("standard" or "large"))
            return BadRequest(new { message = "Appearance preferences are not supported." });
        var appearanceJson = JsonSerializer.Serialize(appearance);
        var notificationsJson = JsonSerializer.Serialize(notifications);
        if (appearanceJson.Length > 2000 || notificationsJson.Length > 2000)
            return BadRequest(new { message = "Preference payload is too large." });

        var item = await db.UserPreferences.SingleOrDefaultAsync(x => x.UserId == userId, ct);
        if (item is null) { item = new UserPreference { UserId = userId }; db.UserPreferences.Add(item); }
        item.AppearanceJson = appearanceJson;
        item.NotificationsJson = notificationsJson;
        item.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return Ok(new { appearance, notifications });
    }

    private bool TryUser(out Guid id) => Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id);
}

public sealed record PreferenceRequest(JsonElement Appearance, JsonElement Notifications);

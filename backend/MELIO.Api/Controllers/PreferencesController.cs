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
        if (item is null)
        {
            var account = await db.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Id == userId, ct);
            return Ok(new { profile = new { name = account?.Name ?? "", email = account?.Email ?? "" }, appearance = new { theme = "paper", textSize = "standard", reduceMotion = false },
            notifications = new { taskReminders = true, studyNudges = true, rewardUpdates = true } });
        }
        var storedProfile = JsonSerializer.Deserialize<JsonElement>(item.ProfileJson);
        var storedName = storedProfile.ValueKind == JsonValueKind.Object &&
            storedProfile.TryGetProperty("name", out var storedNameValue)
            ? storedNameValue.GetString()
            : null;
        var accountDetails = await db.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Id == userId, ct);
        return Ok(new {
            profile = new { name = string.IsNullOrWhiteSpace(storedName) ? accountDetails?.Name ?? "" : storedName, email = accountDetails?.Email ?? "" },
            appearance = JsonSerializer.Deserialize<JsonElement>(item.AppearanceJson),
            notifications = JsonSerializer.Deserialize<JsonElement>(item.NotificationsJson)
        });
    }

    [HttpPut]
    public async Task<IActionResult> Put(PreferenceRequest request, CancellationToken ct)
    {
        if (!TryUser(out var userId)) return Unauthorized();
        if (request.Profile.ValueKind != JsonValueKind.Object || request.Appearance.ValueKind != JsonValueKind.Object || request.Notifications.ValueKind != JsonValueKind.Object)
            return BadRequest(new { message = "Preference payload is invalid." });
        var profile = request.Profile;
        var profileName = profile.TryGetProperty("name", out var nameValue) ? nameValue.GetString() : null;
        var profileEmail = profile.TryGetProperty("email", out var emailValue) ? emailValue.GetString() : null;
        if (string.IsNullOrWhiteSpace(profileName) || profileName.Trim().Length > 40 || (profileEmail?.Length ?? 0) > 254)
            return BadRequest(new { message = "Profile details are invalid." });
        var appearance = request.Appearance;
        var notifications = request.Notifications;
        var theme = appearance.TryGetProperty("theme", out var themeValue) ? themeValue.GetString() : null;
        var textSize = appearance.TryGetProperty("textSize", out var sizeValue) ? sizeValue.GetString() : null;
        if (theme is not ("paper" or "rose" or "mint") || textSize is not ("standard" or "large") ||
            !appearance.TryGetProperty("reduceMotion", out var reduceMotion) ||
            reduceMotion.ValueKind is not (JsonValueKind.True or JsonValueKind.False) ||
            !HasBoolean(notifications, "taskReminders") ||
            !HasBoolean(notifications, "studyNudges") ||
            !HasBoolean(notifications, "rewardUpdates"))
            return BadRequest(new { message = "Appearance or notification preferences are not supported." });
        var profileJson = JsonSerializer.Serialize(new { name = profileName.Trim(), email = profileEmail?.Trim() ?? string.Empty });
        var appearanceJson = JsonSerializer.Serialize(appearance);
        var notificationsJson = JsonSerializer.Serialize(notifications);
        if (profileJson.Length > 1000 || appearanceJson.Length > 2000 || notificationsJson.Length > 2000)
            return BadRequest(new { message = "Preference payload is too large." });

        var account = await db.Users.SingleOrDefaultAsync(x => x.Id == userId, ct);
        if (account is null) return Unauthorized();
        account.Name = profileName.Trim();
        if (!string.Equals(profileEmail?.Trim(), account.Email, StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { message = "Email changes require a separate verified account flow and cannot be changed in Settings." });
        var item = await db.UserPreferences.SingleOrDefaultAsync(x => x.UserId == userId, ct);
        if (item is null) { item = new UserPreference { UserId = userId }; db.UserPreferences.Add(item); }
        item.ProfileJson = profileJson;
        item.AppearanceJson = appearanceJson;
        item.NotificationsJson = notificationsJson;
        item.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return Ok(new { profile = JsonSerializer.Deserialize<JsonElement>(profileJson), appearance, notifications });
    }

    private static bool HasBoolean(JsonElement element, string property) =>
        element.TryGetProperty(property, out var value) &&
        value.ValueKind is JsonValueKind.True or JsonValueKind.False;

    private bool TryUser(out Guid id) => Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id);
}

public sealed record PreferenceRequest(JsonElement Profile, JsonElement Appearance, JsonElement Notifications);

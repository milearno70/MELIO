using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Serialization;
using MELIO.Api.Data;
using MELIO.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MELIO.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/pet")]
public sealed class PetStateController(AppDbContext db) : ControllerBase
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    { Converters = { new JsonStringEnumConverter() } };

    [HttpGet("state")]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        if (!TryUser(out var userId)) return Unauthorized();
        var item = await db.UserPetStates.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == userId, ct);
        return item is null ? NoContent() : Content(item.StateJson, "application/json");
    }

    [HttpPut("state")]
    public async Task<IActionResult> Put([FromBody] JsonElement state, CancellationToken ct)
    {
        if (!TryUser(out var userId)) return Unauthorized();
        if (state.ValueKind != JsonValueKind.Object ||
            !state.TryGetProperty("name", out var name) || name.ValueKind != JsonValueKind.String ||
            string.IsNullOrWhiteSpace(name.GetString()) || name.GetString()!.Trim().Length > 20 ||
            !HasBoundedInteger(state, "happiness", 0, 100) ||
            !HasBoundedInteger(state, "energy", 0, 100) ||
            !HasBoundedInteger(state, "xp", 0, 99) ||
            !HasBoundedInteger(state, "level", 1, 999) ||
            !HasBoundedInteger(state, "treats", 0, 99) ||
            !HasBoundedInteger(state, "feedCount", 0, 9999) ||
            !state.TryGetProperty("look", out var look) || look.ValueKind != JsonValueKind.Object ||
            !state.TryGetProperty("awardedFocusSessionIds", out var awarded) || awarded.ValueKind != JsonValueKind.Array ||
            awarded.GetArrayLength() > 2000 ||
            !state.TryGetProperty("claimedRewards", out var rewards) || rewards.ValueKind != JsonValueKind.Array ||
            rewards.GetArrayLength() > 100)
            return BadRequest(new { message = "Pet state is invalid." });

        var json = JsonSerializer.Serialize(state, JsonOptions);
        if (json.Length > 30000) return BadRequest(new { message = "Pet state is too large." });
        var item = await db.UserPetStates.SingleOrDefaultAsync(x => x.UserId == userId, ct);
        if (item is null)
        {
            item = new UserPetState { UserId = userId };
            db.UserPetStates.Add(item);
        }
        item.StateJson = json;
        item.AdoptionDeferred = false;
        item.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return Content(item.StateJson, "application/json");
    }

    [HttpGet("adoption-deferred")]
    public async Task<IActionResult> GetAdoptionDeferred(CancellationToken ct)
    {
        if (!TryUser(out var userId)) return Unauthorized();
        var item = await db.UserPetStates.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == userId, ct);
        return Ok(new { deferred = item?.AdoptionDeferred ?? false });
    }

    [HttpPut("adoption-deferred")]
    public async Task<IActionResult> SetAdoptionDeferred([FromBody] AdoptionDeferredRequest request, CancellationToken ct)
    {
        if (!TryUser(out var userId)) return Unauthorized();
        var item = await db.UserPetStates.SingleOrDefaultAsync(x => x.UserId == userId, ct);
        if (item is null) { item = new UserPetState { UserId = userId }; db.UserPetStates.Add(item); }
        item.AdoptionDeferred = request.Deferred;
        item.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return Ok(new { deferred = item.AdoptionDeferred });
    }

    [HttpDelete("state")]
    public async Task<IActionResult> Delete(CancellationToken ct)
    {
        if (!TryUser(out var userId)) return Unauthorized();
        var item = await db.UserPetStates.SingleOrDefaultAsync(x => x.UserId == userId, ct);
        if (item is null) return NoContent();
        db.UserPetStates.Remove(item);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private static bool HasBoundedInteger(JsonElement element, string property, int minimum, int maximum) =>
        element.TryGetProperty(property, out var value) &&
        value.ValueKind == JsonValueKind.Number &&
        value.TryGetInt32(out var number) &&
        number >= minimum && number <= maximum;

    private bool TryUser(out Guid id) => Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id);
}

public sealed record AdoptionDeferredRequest(bool Deferred);

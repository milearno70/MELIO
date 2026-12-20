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

    private static readonly HashSet<string> RewardIds =
        ["focus-friend", "gentle-care", "happy-heart"];

    [HttpGet("state")]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        if (!TryUser(out var userId)) return Unauthorized();
        var item = await db.UserPetStates.SingleOrDefaultAsync(x => x.UserId == userId, ct);
        if (item is null) return NoContent();

        using var document = JsonDocument.Parse(item.StateJson);
        var progress = await GetVerifiedProgress(userId, ct);
        var canonical = BuildCanonicalState(document.RootElement, progress.Count, progress.SessionIds);
        var json = JsonSerializer.Serialize(canonical, JsonOptions);
        if (!string.Equals(json, item.StateJson, StringComparison.Ordinal))
        {
            item.StateJson = json;
            item.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
        }
        return Content(json, "application/json");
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
            !HasBoundedInteger(state, "feedCount", 0, 9999) ||
            !state.TryGetProperty("look", out var look) || look.ValueKind != JsonValueKind.Object ||
            !state.TryGetProperty("claimedRewards", out var requestedRewards) ||
            requestedRewards.ValueKind != JsonValueKind.Array ||
            requestedRewards.GetArrayLength() > RewardIds.Count)
        {
            return BadRequest(new { message = "Pet state is invalid." });
        }

        var item = await db.UserPetStates.SingleOrDefaultAsync(x => x.UserId == userId, ct);
        JsonElement? previous = null;
        JsonDocument? previousDocument = null;
        if (item is not null)
        {
            previousDocument = JsonDocument.Parse(item.StateJson);
            previous = previousDocument.RootElement;
        }

        try
        {
            var feedCount = ReadInteger(state, "feedCount");
            var happiness = ReadInteger(state, "happiness");
            var energy = ReadInteger(state, "energy");
            var oldFeedCount = previous.HasValue ? ReadInteger(previous.Value, "feedCount") : 0;
            var oldHappiness = previous.HasValue ? ReadInteger(previous.Value, "happiness") : 100;
            var oldEnergy = previous.HasValue ? ReadInteger(previous.Value, "energy") : 100;
            var oldClaims = previous.HasValue
                ? ReadRewardIds(previous.Value)
                : new HashSet<string>(StringComparer.Ordinal);

            if (!IsValidCareTransition(previous.HasValue, oldFeedCount, oldHappiness, oldEnergy,
                    feedCount, happiness, energy))
            {
                return BadRequest(new { message = "Pet care values must come from one valid care action." });
            }

            var progress = await GetVerifiedProgress(userId, ct);
            oldClaims.RemoveWhere(id => id switch
            {
                "focus-friend" => progress.Count < 3,
                "gentle-care" => oldFeedCount < 3,
                "happy-heart" => oldHappiness < 90,
                _ => true
            });

            var currentTreats = Math.Clamp(4 + oldClaims.Count - oldFeedCount, 0, 99);
            if (feedCount > oldFeedCount && currentTreats == 0)
            {
                return BadRequest(new { message = "Your study buddy has no treats left." });
            }

            var claims = new HashSet<string>(oldClaims, StringComparer.Ordinal);
            foreach (var reward in requestedRewards.EnumerateArray())
            {
                if (reward.ValueKind != JsonValueKind.String ||
                    !RewardIds.Contains(reward.GetString() ?? string.Empty))
                {
                    return BadRequest(new { message = "A requested reward is not recognized." });
                }

                var rewardId = reward.GetString()!;
                if (claims.Contains(rewardId)) continue;
                var eligible = rewardId switch
                {
                    "focus-friend" => progress.Count >= 3,
                    "gentle-care" => feedCount >= 3,
                    "happy-heart" => happiness >= 90,
                    _ => false
                };
                if (!eligible)
                {
                    return BadRequest(new { message = "This reward has not been earned yet." });
                }
                claims.Add(rewardId);
            }

            var message = state.TryGetProperty("message", out var messageValue) &&
                messageValue.ValueKind == JsonValueKind.String
                ? messageValue.GetString()
                : null;
            var canonical = new
            {
                name = name.GetString()!.Trim(),
                look,
                happiness,
                energy,
                xp = (int)((long)progress.Count * 10 % 100),
                level = (int)Math.Min(999, (long)progress.Count * 10 / 100 + 1),
                awardedFocusSessionIds = progress.SessionIds,
                treats = Math.Clamp(4 + claims.Count - feedCount, 0, 99),
                feedCount,
                claimedRewards = claims.OrderBy(value => value, StringComparer.Ordinal).ToArray(),
                message = string.IsNullOrWhiteSpace(message)
                    ? $"{name.GetString()!.Trim()} is happy you’re here. What shall you do together?"
                    : message.Trim()[..Math.Min(message.Trim().Length, 180)]
            };
            var json = JsonSerializer.Serialize(canonical, JsonOptions);
            if (json.Length > 30000) return BadRequest(new { message = "Pet state is too large." });

            if (item is null)
            {
                item = new UserPetState { UserId = userId };
                db.UserPetStates.Add(item);
            }
            item.StateJson = json;
            item.AdoptionDeferred = false;
            item.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
            return Content(json, "application/json");
        }
        finally
        {
            previousDocument?.Dispose();
        }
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

    private async Task<(int Count, string[] SessionIds)> GetVerifiedProgress(Guid userId, CancellationToken ct)
    {
        var query = db.StudySessions.AsNoTracking().Where(session =>
            session.UserId == userId &&
            session.Type == StudySessionType.Focus &&
            session.Completed &&
            !session.Skipped &&
            session.ServerVerified &&
            session.FocusedSeconds >= 60);

        var count = await query.CountAsync(ct);
        var idValues = await query.OrderByDescending(session => session.EndedAt)
            .Take(2000)
            .Select(session => session.Id)
            .ToListAsync(ct);
        return (count, idValues.Select(id => id.ToString()).ToArray());
    }

    private static object BuildCanonicalState(JsonElement state, int completedFocusSessions, string[] sessionIds)
    {
        var claims = ReadRewardIds(state);
        var feedCount = ReadInteger(state, "feedCount");
        var happiness = ReadInteger(state, "happiness");
        claims.RemoveWhere(id => id switch
        {
            "focus-friend" => completedFocusSessions < 3,
            "gentle-care" => feedCount < 3,
            "happy-heart" => happiness < 90,
            _ => true
        });
        return new
        {
            name = state.GetProperty("name").GetString(),
            look = state.GetProperty("look"),
            happiness,
            energy = ReadInteger(state, "energy"),
            xp = (int)((long)completedFocusSessions * 10 % 100),
            level = (int)Math.Min(999, (long)completedFocusSessions * 10 / 100 + 1),
            awardedFocusSessionIds = sessionIds,
            treats = Math.Clamp(4 + claims.Count - feedCount, 0, 99),
            feedCount,
            claimedRewards = claims.OrderBy(value => value, StringComparer.Ordinal).ToArray(),
            message = state.TryGetProperty("message", out var value) && value.ValueKind == JsonValueKind.String
                ? value.GetString()
                : string.Empty
        };
    }

    private static HashSet<string> ReadRewardIds(JsonElement state)
    {
        var result = new HashSet<string>(StringComparer.Ordinal);
        if (state.TryGetProperty("claimedRewards", out var rewards) && rewards.ValueKind == JsonValueKind.Array)
        {
            foreach (var reward in rewards.EnumerateArray())
            {
                if (reward.ValueKind == JsonValueKind.String &&
                    RewardIds.Contains(reward.GetString() ?? string.Empty))
                    result.Add(reward.GetString()!);
            }
        }
        return result;
    }

    private static bool IsValidCareTransition(
        bool hasPrevious, int oldFeedCount, int oldHappiness, int oldEnergy,
        int feedCount, int happiness, int energy)
    {
        if (!hasPrevious)
            return feedCount == 0 && happiness == 100 && energy == 100;

        if (feedCount == oldFeedCount && happiness == oldHappiness && energy == oldEnergy)
            return true;

        var feed = feedCount == oldFeedCount + 1 &&
            happiness == Math.Min(100, oldHappiness + 12) &&
            energy == Math.Min(100, oldEnergy + 4);
        var play = feedCount == oldFeedCount &&
            happiness == Math.Min(100, oldHappiness + 15) &&
            energy == Math.Max(0, oldEnergy - 12);
        var rest = feedCount == oldFeedCount &&
            happiness == Math.Min(100, oldHappiness + 2) &&
            energy == Math.Min(100, oldEnergy + 25);
        return feed || play || rest;
    }

    private static int ReadInteger(JsonElement element, string property) =>
        element.TryGetProperty(property, out var value) &&
        value.ValueKind == JsonValueKind.Number &&
        value.TryGetInt32(out var number)
            ? number
            : 0;

    private static bool HasBoundedInteger(JsonElement element, string property, int minimum, int maximum) =>
        element.TryGetProperty(property, out var value) &&
        value.ValueKind == JsonValueKind.Number &&
        value.TryGetInt32(out var number) &&
        number >= minimum && number <= maximum;

    private bool TryUser(out Guid id) => Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id);
}

public sealed record AdoptionDeferredRequest(bool Deferred);

using System.Security.Claims;
using System.Text.Json;
using MELIO.Api.Controllers;
using MELIO.Api.Data;
using MELIO.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace MELIO.Api.Tests;

public sealed class PetStateControllerTests
{
    [Fact]
    public async Task PetXpLevelAndAwardedSessionsAreCalculatedFromPersistedFocusSessions()
    {
        await using var db = CreateDb();
        var userId = Guid.NewGuid();
        AddUser(db, userId);
        var now = DateTimeOffset.UtcNow;
        for (var index = 0; index < 2; index++)
        {
            db.StudySessions.Add(new StudySession
            {
                Id = Guid.NewGuid(), UserId = userId, Type = StudySessionType.Focus,
                Subject = "Programming", StartedAt = now.AddMinutes(-40 + index * 2),
                EndedAt = now.AddMinutes(-15 + index * 2), FocusedSeconds = 1500,
                Completed = true, Skipped = false, ServerVerified = true
            });
        }
        await db.SaveChangesAsync();

        var controller = ControllerFor(new PetStateController(db), userId);
        using var payload = JsonDocument.Parse("""
        {
          "name":"Mochi","look":{"skin":1,"clothes":1,"face":1,"hairStyle":2,"hairColor":"brown"},
          "happiness":100,"energy":100,"xp":99,"level":999,"treats":99,"feedCount":0,
          "awardedFocusSessionIds":["fake-session-id"],"claimedRewards":[],"message":"hello"
        }
        """);

        var response = Assert.IsType<ContentResult>(
            await controller.Put(payload.RootElement, CancellationToken.None));
        using var saved = JsonDocument.Parse(response.Content!);
        Assert.Equal(20, saved.RootElement.GetProperty("xp").GetInt32());
        Assert.Equal(1, saved.RootElement.GetProperty("level").GetInt32());
        Assert.Equal(4, saved.RootElement.GetProperty("treats").GetInt32());
        Assert.Equal(2, saved.RootElement.GetProperty("awardedFocusSessionIds").GetArrayLength());
        Assert.DoesNotContain("fake-session-id", saved.RootElement
            .GetProperty("awardedFocusSessionIds").EnumerateArray()
            .Select(value => value.GetString()));
    }

    [Fact]
    public async Task PetCannotClaimFocusRewardBeforeThreeCompletedSessions()
    {
        await using var db = CreateDb();
        var userId = Guid.NewGuid();
        AddUser(db, userId);
        await db.SaveChangesAsync();

        var controller = ControllerFor(new PetStateController(db), userId);
        using var payload = JsonDocument.Parse("""
        {
          "name":"Mochi","look":{"skin":1},"happiness":100,"energy":100,
          "xp":0,"level":1,"treats":99,"feedCount":0,
          "awardedFocusSessionIds":[],"claimedRewards":["focus-friend"]
        }
        """);

        Assert.IsType<BadRequestObjectResult>(
            await controller.Put(payload.RootElement, CancellationToken.None));
        Assert.Empty(await db.UserPetStates.ToListAsync());
    }

    private static AppDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static void AddUser(AppDbContext db, Guid id) =>
        db.Users.Add(new User
        {
            Id = id, Name = "Learner", Email = $"{id:N}@example.test",
            PasswordHash = "hash", CreatedAt = DateTime.UtcNow
        });

    private static T ControllerFor<T>(T controller, Guid userId) where T : ControllerBase
    {
        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(
                    [new Claim(ClaimTypes.NameIdentifier, userId.ToString())], "test"))
            }
        };
        return controller;
    }
}

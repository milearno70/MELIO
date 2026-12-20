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

public sealed class PreferencesControllerTests
{
    [Fact]
    public async Task PreferencesAreStoredAndReturnedPerAuthenticatedAccount()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var firstId = Guid.NewGuid();
        var secondId = Guid.NewGuid();
        db.Users.AddRange(
            CreateUser(firstId, "first@example.test", "First"),
            CreateUser(secondId, "second@example.test", "Second"));
        await db.SaveChangesAsync();

        using var profile = JsonDocument.Parse("""{"name":"First profile","email":"first@example.test"}""");
        using var appearance = JsonDocument.Parse("""{"theme":"mint","textSize":"large","reduceMotion":true}""");
        using var notifications = JsonDocument.Parse("""{"taskReminders":false,"studyNudges":true,"rewardUpdates":false}""");

        var first = ControllerFor(new PreferencesController(db), firstId);
        var save = await first.Put(new PreferenceRequest(
            profile.RootElement.Clone(), appearance.RootElement.Clone(), notifications.RootElement.Clone()),
            CancellationToken.None);
        Assert.IsType<OkObjectResult>(save);

        var second = ControllerFor(new PreferencesController(db), secondId);
        var result = Assert.IsType<OkObjectResult>(await second.Get(CancellationToken.None));
        var json = JsonSerializer.SerializeToElement(result.Value);
        Assert.Equal("Second", json.GetProperty("profile").GetProperty("name").GetString());
        Assert.Equal("paper", json.GetProperty("appearance").GetProperty("theme").GetString());
        Assert.Equal(1, await db.UserPreferences.CountAsync());
    }

    private static User CreateUser(Guid id, string email, string name) => new()
    {
        Id = id, Name = name, Email = email, PasswordHash = "hash", CreatedAt = DateTime.UtcNow
    };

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

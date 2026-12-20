using System.Security.Claims;
using MELIO.Api.Controllers;
using MELIO.Api.Data;
using MELIO.Api.DTOs;
using MELIO.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace MELIO.Api.Tests;

public sealed class StudySessionsControllerTests
{
    [Fact]
    public async Task CompletedSessionIsIdempotentAndVisibleOnlyToItsOwner()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var ownerId = Guid.NewGuid();
        var otherId = Guid.NewGuid();
        db.Users.AddRange(CreateUser(ownerId), CreateUser(otherId));
        await db.SaveChangesAsync();

        var now = DateTimeOffset.UtcNow;
        var request = new CreateStudySessionRequest
        {
            Id = Guid.NewGuid(), Type = StudySessionType.Focus, Subject = "Mathematics",
            StartedAt = now.AddMinutes(-25), EndedAt = now, FocusedSeconds = 1500,
            Completed = true, Skipped = false
        };
        var owner = ControllerFor(new StudySessionsController(db), ownerId);
        var created = await owner.Create(request, CancellationToken.None);
        Assert.IsType<CreatedAtActionResult>(created.Result);

        var duplicate = await owner.Create(request, CancellationToken.None);
        Assert.IsType<OkObjectResult>(duplicate.Result);

        var other = ControllerFor(new StudySessionsController(db), otherId);
        Assert.IsType<NotFoundResult>((await other.GetById(request.Id, CancellationToken.None)).Result);
        Assert.Single(await db.StudySessions.ToListAsync());
    }

    [Fact]
    public async Task FocusedSecondsCannotExceedElapsedSessionTime()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var userId = Guid.NewGuid();
        db.Users.Add(CreateUser(userId));
        await db.SaveChangesAsync();
        var now = DateTimeOffset.UtcNow;

        var controller = ControllerFor(new StudySessionsController(db), userId);
        var response = await controller.Create(new CreateStudySessionRequest
        {
            Id = Guid.NewGuid(), Type = StudySessionType.Focus, Subject = "English",
            StartedAt = now.AddMinutes(-1), EndedAt = now, FocusedSeconds = 600,
            Completed = true, Skipped = false
        }, CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(response.Result);
        Assert.Empty(await db.StudySessions.ToListAsync());
    }


    [Fact]
    public async Task ServerTimerUsesServerTimeAndPauseDurationInsteadOfClientTimestamps()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var userId = Guid.NewGuid();
        db.Users.Add(CreateUser(userId));
        await db.SaveChangesAsync();

        var controller = ControllerFor(new StudySessionsController(db), userId);
        var id = Guid.NewGuid();
        var started = await controller.Start(new StartStudySessionRequest
        {
            Id = id, Type = StudySessionType.Focus, Subject = "Programming"
        }, CancellationToken.None);
        Assert.IsType<CreatedAtActionResult>(started.Result);

        var row = await db.StudySessions.SingleAsync();
        Assert.True(row.ServerVerified);
        row.StartedAt = DateTimeOffset.UtcNow.AddMinutes(-3);
        row.PausedSeconds = 60;

        var completed = await controller.Complete(id, CancellationToken.None);
        var result = Assert.IsType<OkObjectResult>(completed.Result);
        var response = Assert.IsType<StudySessionResponse>(result.Value);
        Assert.True(response.Completed);
        Assert.InRange(response.FocusedSeconds, 119, 121);
        Assert.True(row.ServerVerified);
    }

    [Fact]
    public async Task LegacyClientSubmittedSessionIsNotServerVerified()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var userId = Guid.NewGuid();
        db.Users.Add(CreateUser(userId));
        await db.SaveChangesAsync();

        var now = DateTimeOffset.UtcNow;
        var controller = ControllerFor(new StudySessionsController(db), userId);
        var response = await controller.Create(new CreateStudySessionRequest
        {
            Id = Guid.NewGuid(), Type = StudySessionType.Focus, Subject = "Programming",
            StartedAt = now.AddHours(-2), EndedAt = now, FocusedSeconds = 7200,
            Completed = true, Skipped = false
        }, CancellationToken.None);
        Assert.IsType<CreatedAtActionResult>(response.Result);
        Assert.False((await db.StudySessions.SingleAsync()).ServerVerified);
    }

    [Fact]
    public async Task TimerCannotBeCompletedWhilePausedOrByAnotherAccount()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var userId = Guid.NewGuid();
        var otherId = Guid.NewGuid();
        db.Users.AddRange(CreateUser(userId), CreateUser(otherId));
        await db.SaveChangesAsync();

        var id = Guid.NewGuid();
        var owner = ControllerFor(new StudySessionsController(db), userId);
        await owner.Start(new StartStudySessionRequest
        {
            Id = id, Type = StudySessionType.Focus, Subject = "English"
        }, CancellationToken.None);
        await owner.Pause(id, CancellationToken.None);

        var pausedComplete = await owner.Complete(id, CancellationToken.None);
        Assert.IsType<ConflictObjectResult>(pausedComplete.Result);

        var other = ControllerFor(new StudySessionsController(db), otherId);
        Assert.IsType<NotFoundResult>((await other.Complete(id, CancellationToken.None)).Result);
    }

    private static User CreateUser(Guid id) => new()
    {
        Id = id, Name = "Learner", Email = $"{id:N}@example.test",
        PasswordHash = "hash", CreatedAt = DateTime.UtcNow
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

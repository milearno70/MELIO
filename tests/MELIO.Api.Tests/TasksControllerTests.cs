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

public sealed class TasksControllerTests
{
    [Fact]
    public async Task PlannerTaskSupportsCreateUpdateDeadlineClearAndOwnerOnlyDelete()
    {
        await using var db = CreateDb();
        var ownerId = Guid.NewGuid();
        var otherId = Guid.NewGuid();
        AddUsers(db, ownerId, otherId);
        await db.SaveChangesAsync();

        var owner = ControllerFor(new TasksController(db), ownerId);
        var create = await owner.Create(new CreateTaskRequest
        {
            Title = "  Finish SQL assignment  ",
            Description = "Write joins and subqueries",
            Category = "Database Systems",
            Priority = "high",
            DueDate = new DateOnly(2026, 12, 22)
        }, CancellationToken.None);

        var created = Assert.IsType<CreatedAtActionResult>(create.Result);
        var task = Assert.IsType<TaskResponse>(created.Value);
        Assert.Equal("Finish SQL assignment", task.Title);
        Assert.Equal("Write joins and subqueries", task.Description);
        Assert.Equal("high", task.Priority);
        Assert.Equal(new DateOnly(2026, 12, 22), task.DueDate);

        var update = await owner.Update(task.Id, new UpdateTaskRequest
        {
            Title = "Finish MELIO report",
            DueDate = "",
            IsCompleted = true
        }, CancellationToken.None);
        var updated = Assert.IsType<TaskResponse>(Assert.IsType<OkObjectResult>(update.Result).Value);
        Assert.Equal("Finish MELIO report", updated.Title);
        Assert.Null(updated.DueDate);
        Assert.True(updated.IsCompleted);

        var other = ControllerFor(new TasksController(db), otherId);
        Assert.IsType<NotFoundResult>((await other.GetById(task.Id, CancellationToken.None)).Result);
        Assert.IsType<NotFoundResult>(await other.Delete(task.Id, CancellationToken.None));
        Assert.IsType<NoContentResult>(await owner.Delete(task.Id, CancellationToken.None));
        Assert.Empty(await db.Tasks.ToListAsync());
    }

    [Fact]
    public async Task PlannerRejectsInvalidPriorityAndEmptyPatch()
    {
        await using var db = CreateDb();
        var userId = Guid.NewGuid();
        AddUsers(db, userId);
        await db.SaveChangesAsync();
        var controller = ControllerFor(new TasksController(db), userId);

        var invalidCreate = await controller.Create(new CreateTaskRequest
        {
            Title = "Read chapter",
            Category = "English",
            Priority = "urgent"
        }, CancellationToken.None);
        Assert.IsType<BadRequestObjectResult>(invalidCreate.Result);

        var task = new TaskItem
        {
            Id = Guid.NewGuid(), UserId = userId, Title = "Read chapter",
            Category = "English", Description = "", Priority = "medium",
            CreatedAt = DateTimeOffset.UtcNow
        };
        db.Tasks.Add(task);
        await db.SaveChangesAsync();

        var emptyPatch = await controller.Update(task.Id, new UpdateTaskRequest(), CancellationToken.None);
        Assert.IsType<BadRequestObjectResult>(emptyPatch.Result);
    }

    private static AppDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static void AddUsers(AppDbContext db, params Guid[] ids)
    {
        foreach (var id in ids)
            db.Users.Add(new User
            {
                Id = id, Name = "Learner", Email = $"{id:N}@example.test",
                PasswordHash = "hash", CreatedAt = DateTime.UtcNow
            });
    }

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

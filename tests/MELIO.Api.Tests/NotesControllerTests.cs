using System.Security.Claims;
using System.Text.Json;
using MELIO.Api.Controllers;
using MELIO.Api.Data;
using MELIO.Api.DTOs;
using MELIO.Api.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MELIO.Api.Tests;

public sealed class NotesControllerTests
{
    [Fact]
    public async Task NoteIsPersistedAndOnlyVisibleToItsOwner()
    {
        await using var db = CreateDb();
        var ownerId = Guid.NewGuid();
        var otherUserId = Guid.NewGuid();
        db.Users.AddRange(
            new User { Id = ownerId, Name = "Owner", Email = "owner@example.test", PasswordHash = "hash", CreatedAt = DateTime.UtcNow },
            new User { Id = otherUserId, Name = "Other", Email = "other@example.test", PasswordHash = "hash", CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();

        var noteId = Guid.NewGuid();
        var ownerController = ControllerFor(new NotesController(db), ownerId);
        var save = await ownerController.Upsert(noteId,
            new NoteRequest("SQL joins", "Database Systems", "INNER JOIN notes", ["sql", "exam"], true),
            CancellationToken.None);
        Assert.IsType<OkObjectResult>(save);

        var ownNotes = await ownerController.Get(CancellationToken.None);
        var ownResult = Assert.IsType<OkObjectResult>(ownNotes.Result);
        var ownList = Assert.IsAssignableFrom<IReadOnlyList<object>>(ownResult.Value);
        Assert.Single(ownList);

        var otherController = ControllerFor(new NotesController(db), otherUserId);
        var otherNotes = await otherController.Get(CancellationToken.None);
        var otherResult = Assert.IsType<OkObjectResult>(otherNotes.Result);
        Assert.Empty(Assert.IsAssignableFrom<IReadOnlyList<object>>(otherResult.Value));

        var forbiddenDelete = await otherController.Delete(noteId, CancellationToken.None);
        Assert.IsType<NotFoundResult>(forbiddenDelete);
    }

    [Fact]
    public async Task InvalidNotePayloadIsRejected()
    {
        await using var db = CreateDb();
        var userId = Guid.NewGuid();
        db.Users.Add(new User { Id = userId, Name = "Learner", Email = "learner@example.test", PasswordHash = "hash", CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();

        var controller = ControllerFor(new NotesController(db), userId);
        var result = await controller.Upsert(Guid.NewGuid(),
            new NoteRequest("", "Unknown subject", new string('x', 10001), [], false),
            CancellationToken.None);

        Assert.IsType<BadRequestObjectResult>(result);
    }

    private static AppDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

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

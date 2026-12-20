using System.Globalization;
using System.Security.Claims;
using MELIO.Api.Data;
using MELIO.Api.DTOs;
using MELIO.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MELIO.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/tasks")]
public sealed class TasksController(AppDbContext dbContext) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<IReadOnlyList<TaskResponse>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<TaskResponse>>> GetAll(CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var tasks = await dbContext.Tasks.AsNoTracking()
            .Where(task => task.UserId == userId)
            .OrderByDescending(task => task.CreatedAt)
            .Select(task => ToResponse(task))
            .ToListAsync(cancellationToken);
        return Ok(tasks);
    }

    [HttpGet("{id:guid}", Name = nameof(GetById))]
    [ProducesResponseType<TaskResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<TaskResponse>> GetById(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var task = await dbContext.Tasks.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        return task is null ? NotFound() : Ok(ToResponse(task));
    }

    [HttpPost]
    [ProducesResponseType<TaskResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<TaskResponse>> Create(
        CreateTaskRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        if (string.IsNullOrWhiteSpace(request.Title) ||
            string.IsNullOrWhiteSpace(request.Category) ||
            !IsValidPriority(request.Priority))
        {
            return BadRequest(new { message = "Task title, category, and priority are invalid." });
        }

        var task = new TaskItem
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Title = request.Title.Trim(),
            Description = request.Description?.Trim() ?? string.Empty,
            Category = request.Category.Trim(),
            Priority = request.Priority,
            DueDate = request.DueDate,
            CreatedAt = DateTimeOffset.UtcNow
        };
        dbContext.Tasks.Add(task);
        await dbContext.SaveChangesAsync(cancellationToken);

        return CreatedAtAction(nameof(GetById), new { id = task.Id }, ToResponse(task));
    }

    [HttpPatch("{id:guid}")]
    [ProducesResponseType<TaskResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<TaskResponse>> Update(
        Guid id,
        UpdateTaskRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var task = await dbContext.Tasks
            .SingleOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (task is null) return NotFound();

        var hasUpdate = request.Title is not null ||
            request.Description is not null ||
            request.Category is not null ||
            request.Priority is not null ||
            request.DueDate is not null ||
            request.IsCompleted.HasValue;
        if (!hasUpdate ||
            (request.Title is not null && string.IsNullOrWhiteSpace(request.Title)) ||
            (request.Category is not null && string.IsNullOrWhiteSpace(request.Category)) ||
            (request.Priority is not null && !IsValidPriority(request.Priority)) ||
            (request.DueDate is not null && request.DueDate.Length > 0 &&
                !DateOnly.TryParseExact(request.DueDate, "yyyy-MM-dd", CultureInfo.InvariantCulture,
                    DateTimeStyles.None, out _)))
        {
            return BadRequest(new { message = "Provide at least one valid task field to update." });
        }

        if (request.Title is not null) task.Title = request.Title.Trim();
        if (request.Description is not null) task.Description = request.Description.Trim();
        if (request.Category is not null) task.Category = request.Category.Trim();
        if (request.Priority is not null) task.Priority = request.Priority;
        if (request.DueDate is not null)
            task.DueDate = request.DueDate.Length == 0
                ? null
                : DateOnly.ParseExact(request.DueDate, "yyyy-MM-dd", CultureInfo.InvariantCulture);
        if (request.IsCompleted.HasValue) task.IsCompleted = request.IsCompleted.Value;

        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(ToResponse(task));
    }

    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var task = await dbContext.Tasks
            .SingleOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (task is null) return NotFound();

        dbContext.Tasks.Remove(task);
        await dbContext.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    private bool TryGetUserId(out Guid userId) =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);

    private static bool IsValidPriority(string? priority) =>
        priority is "low" or "medium" or "high";

    private static TaskResponse ToResponse(TaskItem task) =>
        new(task.Id, task.Title, task.Description, task.Category, task.Priority,
            task.DueDate, task.IsCompleted, task.CreatedAt);
}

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
[Route("api/notes")]
public sealed class NotesController(AppDbContext db) : ControllerBase
{
    private static readonly HashSet<string> Subjects = new(StringComparer.Ordinal)
        { "Database Systems", "Calculus", "English", "Computer Science", "Other" };

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<object>>> Get(CancellationToken ct)
    {
        if (!TryUser(out var userId)) return Unauthorized();
        var notes = await db.StudyNotes.AsNoTracking()
            .Where(x => x.UserId == userId)
            .OrderByDescending(x => x.IsPinned).ThenByDescending(x => x.UpdatedAt)
            .ToListAsync(ct);
        return Ok(notes.Select(ToResponse).ToList());
    }

    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Upsert(Guid id, NoteRequest request, CancellationToken ct)
    {
        if (!TryUser(out var userId)) return Unauthorized();
        var title = request.Title?.Trim();
        var subject = request.Subject?.Trim();
        if (string.IsNullOrWhiteSpace(title) || title.Length > 100 ||
            string.IsNullOrWhiteSpace(subject) || !Subjects.Contains(subject) ||
            (request.Content?.Length ?? 0) > 10000 ||
            request.Tags is null || request.Tags.Count > 12 ||
            request.Tags.Any(x => string.IsNullOrWhiteSpace(x) || x.Trim().Length > 24))
            return BadRequest(new { message = "Note fields are invalid." });

        var note = await db.StudyNotes.SingleOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);
        var now = DateTimeOffset.UtcNow;
        if (note is null)
        {
            note = new StudyNote { Id = id, UserId = userId, CreatedAt = now };
            db.StudyNotes.Add(note);
        }
        note.Title = title;
        note.Subject = subject;
        note.Content = request.Content ?? string.Empty;
        note.TagsJson = JsonSerializer.Serialize(request.Tags.Select(x => x.Trim().TrimStart('#')).Distinct(StringComparer.OrdinalIgnoreCase).ToArray());
        note.IsPinned = request.Pinned;
        note.UpdatedAt = now;
        await db.SaveChangesAsync(ct);
        return Ok(ToResponse(note));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        if (!TryUser(out var userId)) return Unauthorized();
        var note = await db.StudyNotes.SingleOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);
        if (note is null) return NotFound();
        db.StudyNotes.Remove(note);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private bool TryUser(out Guid id) => Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id);
    private static object ToResponse(StudyNote x) => new {
        id = x.Id.ToString(), x.Title, x.Subject, x.Content,
        tags = JsonSerializer.Deserialize<string[]>(x.TagsJson) ?? [],
        pinned = x.IsPinned, updatedAt = x.UpdatedAt.ToUnixTimeMilliseconds()
    };
}

public sealed record NoteRequest(string? Title, string? Subject, string? Content, List<string>? Tags, bool Pinned);

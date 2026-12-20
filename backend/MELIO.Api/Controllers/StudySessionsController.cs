using System.Security.Claims;
using MELIO.Api.Data;
using MELIO.Api.DTOs;
using MELIO.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace MELIO.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/study-sessions")]
public sealed class StudySessionsController(AppDbContext dbContext) : ControllerBase
{
    [HttpGet]
    [EndpointSummary("List study sessions")]
    [EndpointDescription("Returns the authenticated user's sessions in the requested date range.")]
    [ProducesResponseType<IReadOnlyList<StudySessionResponse>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<IReadOnlyList<StudySessionResponse>>> GetAll(
        [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to,
        [FromQuery] int limit = 500,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        if (limit is < 1 or > 1000 || (from.HasValue && to.HasValue &&
            (from.Value >= to.Value || to.Value - from.Value > TimeSpan.FromDays(366))))
        {
            return BadRequest(new { message = "Use a limit from 1 to 1000 and a valid date range no longer than 366 days." });
        }

        var query = dbContext.StudySessions.AsNoTracking()
            .Where(session => session.UserId == userId && (session.Completed || session.Skipped));
        if (from.HasValue) query = query.Where(session => session.StartedAt >= from.Value);
        if (to.HasValue) query = query.Where(session => session.StartedAt < to.Value);

        var sessions = await query
            .OrderByDescending(session => session.StartedAt)
            .Take(limit)
            .Select(session => ToResponse(session))
            .ToListAsync(cancellationToken);
        return Ok(sessions);
    }

    [HttpGet("{id:guid}", Name = "GetStudySessionById")]
    [EndpointSummary("Get a study session")]
    [EndpointDescription("Returns one study session only when it belongs to the authenticated user.")]
    [ProducesResponseType<StudySessionResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<StudySessionResponse>> GetById(
        Guid id,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var session = await dbContext.StudySessions.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        return session is null ? NotFound() : Ok(ToResponse(session));
    }

    [HttpPost]
    [EndpointSummary("Record a study session")]
    [EndpointDescription("Stores a completed or skipped session. Repeating the same session ID is safe.")]
    [ProducesResponseType<StudySessionResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<StudySessionResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<StudySessionResponse>> Create(
        CreateStudySessionRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var existing = await dbContext.StudySessions.AsNoTracking()
            .SingleOrDefaultAsync(session => session.Id == request.Id && session.UserId == userId, cancellationToken);
        if (existing is not null) return Ok(ToResponse(existing));

        if (request.Id == Guid.Empty ||
            !Enum.IsDefined(request.Type) ||
            string.IsNullOrWhiteSpace(request.Subject) ||
            request.Completed == request.Skipped)
        {
            return BadRequest(new { message = "Provide a valid session ID, type, subject, and exactly one outcome." });
        }

        var startedAt = request.StartedAt.ToUniversalTime();
        var endedAt = request.EndedAt.ToUniversalTime();
        var elapsed = endedAt - startedAt;
        if (request.StartedAt == default ||
            request.EndedAt == default ||
            startedAt > DateTimeOffset.UtcNow.AddMinutes(5) ||
            endedAt > DateTimeOffset.UtcNow.AddMinutes(5) ||
            elapsed < TimeSpan.Zero ||
            elapsed > TimeSpan.FromDays(1) ||
            request.FocusedSeconds > elapsed.TotalSeconds ||
            (request.Type != StudySessionType.Focus && request.FocusedSeconds != 0))
        {
            return BadRequest(new { message = "Session dates and focused time are outside the allowed range." });
        }

        TaskItem? task = null;
        if (request.TaskId.HasValue)
        {
            task = await dbContext.Tasks.AsNoTracking()
                .SingleOrDefaultAsync(item => item.Id == request.TaskId.Value && item.UserId == userId, cancellationToken);
            if (task is null)
            {
                return BadRequest(new { message = "The selected task is unavailable for this account." });
            }
        }

        if (await dbContext.StudySessions.AnyAsync(session => session.Id == request.Id, cancellationToken))
        {
            return Conflict(new { message = "This session ID is already in use." });
        }

        var session = new StudySession
        {
            Id = request.Id,
            UserId = userId,
            TaskId = task?.Id,
            TaskTitle = task?.Title,
            TaskCategory = task?.Category,
            Type = request.Type,
            Subject = request.Subject.Trim(),
            StartedAt = startedAt,
            EndedAt = endedAt,
            FocusedSeconds = request.FocusedSeconds,
            Completed = request.Completed,
            Skipped = request.Skipped,
            FocusNotes = NormalizeNote(request.FocusNotes),
            DistractionNotes = NormalizeNote(request.DistractionNotes)
        };
        dbContext.StudySessions.Add(session);

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            var repeatedSession = await dbContext.StudySessions.AsNoTracking()
                .SingleOrDefaultAsync(item => item.Id == request.Id && item.UserId == userId, cancellationToken);
            return repeatedSession is not null
                ? Ok(ToResponse(repeatedSession))
                : Conflict(new { message = "This session ID is already in use." });
        }

        return CreatedAtAction(nameof(GetById), new { id = session.Id }, ToResponse(session));
    }

    [HttpPost("start")]
    [EndpointSummary("Start a server-timed study session")]
    [ProducesResponseType<StudySessionResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<StudySessionResponse>> Start(
        StartStudySessionRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        if (request.Id == Guid.Empty || !Enum.IsDefined(request.Type) ||
            string.IsNullOrWhiteSpace(request.Subject) || request.Subject.Trim().Length > 80)
            return BadRequest(new { message = "Provide a valid session ID, type, and subject." });

        var existing = await dbContext.StudySessions.AsNoTracking()
            .SingleOrDefaultAsync(session => session.Id == request.Id, cancellationToken);
        if (existing is not null)
        {
            if (existing.UserId == userId && existing.ServerVerified && !existing.Completed && !existing.Skipped)
                return Ok(ToResponse(existing));
            return Conflict(new { message = "This session ID is already in use." });
        }

        TaskItem? task = null;
        if (request.TaskId.HasValue)
        {
            task = await dbContext.Tasks.AsNoTracking().SingleOrDefaultAsync(
                item => item.Id == request.TaskId.Value && item.UserId == userId, cancellationToken);
            if (task is null) return BadRequest(new { message = "The selected task is unavailable for this account." });
        }

        var now = DateTimeOffset.UtcNow;
        var session = new StudySession
        {
            Id = request.Id, UserId = userId, TaskId = task?.Id,
            TaskTitle = task?.Title, TaskCategory = task?.Category,
            Type = request.Type, Subject = request.Subject.Trim(),
            StartedAt = now, EndedAt = now, FocusedSeconds = 0,
            Completed = false, Skipped = false, ServerVerified = true,
            FocusNotes = NormalizeNote(request.FocusNotes),
            DistractionNotes = NormalizeNote(request.DistractionNotes)
        };
        dbContext.StudySessions.Add(session);
        await dbContext.SaveChangesAsync(cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = session.Id }, ToResponse(session));
    }

    [HttpPost("{id:guid}/pause")]
    public async Task<ActionResult<StudySessionResponse>> Pause(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var session = await dbContext.StudySessions.SingleOrDefaultAsync(
            item => item.Id == id && item.UserId == userId, cancellationToken);
        if (session is null) return NotFound();
        if (!session.ServerVerified || session.Completed || session.Skipped)
            return Conflict(new { message = "This session is not active." });
        if (session.PausedAt is null) session.PausedAt = DateTimeOffset.UtcNow;
        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(ToResponse(session));
    }

    [HttpPost("{id:guid}/resume")]
    public async Task<ActionResult<StudySessionResponse>> Resume(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var session = await dbContext.StudySessions.SingleOrDefaultAsync(
            item => item.Id == id && item.UserId == userId, cancellationToken);
        if (session is null) return NotFound();
        if (!session.ServerVerified || session.Completed || session.Skipped)
            return Conflict(new { message = "This session is not active." });
        if (session.PausedAt is { } pausedAt)
        {
            var pausedDuration = Math.Max(0, (int)Math.Floor((DateTimeOffset.UtcNow - pausedAt).TotalSeconds));
            session.PausedSeconds = Math.Min(86400, session.PausedSeconds + pausedDuration);
            session.PausedAt = null;
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        return Ok(ToResponse(session));
    }

    [HttpPost("{id:guid}/complete")]
    public async Task<ActionResult<StudySessionResponse>> Complete(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var session = await dbContext.StudySessions.SingleOrDefaultAsync(
            item => item.Id == id && item.UserId == userId, cancellationToken);
        if (session is null) return NotFound();
        if (!session.ServerVerified) return Conflict(new { message = "This session was not started by the server timer." });
        if (session.Skipped) return Conflict(new { message = "A skipped session cannot be completed." });
        if (session.Completed) return Ok(ToResponse(session));
        if (session.PausedAt is not null)
            return Conflict(new { message = "Resume the timer before completing the session." });

        var now = DateTimeOffset.UtcNow;
        var elapsed = (int)Math.Floor((now - session.StartedAt).TotalSeconds) - session.PausedSeconds;
        if (elapsed < 60 || elapsed > 86400)
            return BadRequest(new { message = "A session must run for at least 60 seconds and no longer than 24 hours." });

        session.EndedAt = now;
        session.FocusedSeconds = session.Type == StudySessionType.Focus ? elapsed : 0;
        session.Completed = true;
        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(ToResponse(session));
    }

    [HttpPost("{id:guid}/skip")]
    public async Task<ActionResult<StudySessionResponse>> Skip(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var session = await dbContext.StudySessions.SingleOrDefaultAsync(
            item => item.Id == id && item.UserId == userId, cancellationToken);
        if (session is null) return NotFound();
        if (!session.ServerVerified) return Conflict(new { message = "This session was not started by the server timer." });
        if (session.Completed) return Conflict(new { message = "A completed session cannot be skipped." });
        if (!session.Skipped)
        {
            session.EndedAt = DateTimeOffset.UtcNow;
            session.Skipped = true;
            session.PausedAt = null;
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        return Ok(ToResponse(session));
    }

    [HttpGet("summary")]
    [EndpointSummary("Get study statistics")]
    [EndpointDescription("Returns UTC daily focus totals, completed focus counts, and daily goal progress.")]
    [ProducesResponseType<StudySummaryResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<StudySummaryResponse>> GetSummary(
        [FromQuery] int days = 7,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        if (days is not (7 or 30)) return BadRequest(new { message = "The summary period must be 7 or 30 days." });

        var dailyGoalMinutes = await dbContext.Users.AsNoTracking()
            .Where(user => user.Id == userId)
            .Select(user => (int?)user.DailyStudyGoalMinutes)
            .SingleOrDefaultAsync(cancellationToken);
        if (!dailyGoalMinutes.HasValue) return Unauthorized();

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var firstDay = today.AddDays(-(days - 1));
        var rangeStart = new DateTimeOffset(firstDay.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var rangeEnd = new DateTimeOffset(today.AddDays(1).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var sessions = await dbContext.StudySessions.AsNoTracking()
            .Where(session => session.UserId == userId &&
                session.Type == StudySessionType.Focus &&
                session.StartedAt >= rangeStart &&
                session.StartedAt < rangeEnd)
            .Select(session => new
            {
                session.StartedAt,
                session.FocusedSeconds,
                session.Completed,
                session.Skipped
            })
            .ToListAsync(cancellationToken);

        var byDay = sessions
            .GroupBy(session => DateOnly.FromDateTime(session.StartedAt.UtcDateTime))
            .ToDictionary(
                group => group.Key,
                group => new StudyDaySummaryResponse(
                    group.Key,
                    group.Sum(session => session.FocusedSeconds),
                    group.Count(session => session.Completed && !session.Skipped)));
        var daySummaries = Enumerable.Range(0, days)
            .Select(offset =>
            {
                var date = firstDay.AddDays(offset);
                return byDay.TryGetValue(date, out var summary)
                    ? summary
                    : new StudyDaySummaryResponse(date, 0, 0);
            })
            .ToArray();
        var todaySummary = byDay.TryGetValue(today, out var todayValue)
            ? todayValue
            : new StudyDaySummaryResponse(today, 0, 0);
        var todayGoalSeconds = dailyGoalMinutes.Value * 60;

        return Ok(new StudySummaryResponse(
            dailyGoalMinutes.Value,
            todaySummary.FocusedSeconds,
            todaySummary.CompletedFocusSessions,
            todayGoalSeconds == 0
                ? 0
                : Math.Min(100, (int)Math.Round(todaySummary.FocusedSeconds * 100d / todayGoalSeconds)),
            daySummaries.Sum(day => day.FocusedSeconds),
            daySummaries.Sum(day => day.CompletedFocusSessions),
            daySummaries.Count(day => day.FocusedSeconds > 0),
            daySummaries));
    }

    [HttpPut("daily-goal")]
    [EndpointSummary("Update the daily study goal")]
    [EndpointDescription("Saves the daily focus-time goal for the authenticated user.")]
    [ProducesResponseType<DailyStudyGoalResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<DailyStudyGoalResponse>> UpdateDailyGoal(
        UpdateDailyStudyGoalRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        if (request.DailyGoalMinutes % 5 != 0)
        {
            return BadRequest(new { message = "The daily goal must be in 5-minute increments." });
        }

        var user = await dbContext.Users
            .SingleOrDefaultAsync(item => item.Id == userId, cancellationToken);
        if (user is null) return Unauthorized();

        user.DailyStudyGoalMinutes = request.DailyGoalMinutes;
        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(new DailyStudyGoalResponse(user.DailyStudyGoalMinutes));
    }

    private bool TryGetUserId(out Guid userId) =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);

    private static StudySessionResponse ToResponse(StudySession session) =>
        new(
            session.Id,
            session.TaskId,
            session.TaskTitle,
            session.TaskCategory,
            session.Type,
            session.Subject,
            session.StartedAt,
            session.EndedAt,
            session.FocusedSeconds,
            session.Completed,
            session.Skipped,
            session.FocusNotes,
            session.DistractionNotes);

    private static string? NormalizeNote(string? note)
    {
        var normalized = note?.Trim();
        return string.IsNullOrEmpty(normalized) ? null : normalized;
    }

    private static bool IsUniqueViolation(DbUpdateException exception) =>
        exception.InnerException is SqlException { Number: 2601 or 2627 };
}

using System.ComponentModel.DataAnnotations;
using MELIO.Api.Models;

namespace MELIO.Api.DTOs;

/// <summary>Payload for recording a completed or skipped study timer session.</summary>
public sealed record CreateStudySessionRequest
{
    [Required]
    public required Guid Id { get; init; }

    [Required]
    public required StudySessionType Type { get; init; }

    [Required]
    [StringLength(80, MinimumLength = 1)]
    public required string Subject { get; init; }

    public Guid? TaskId { get; init; }

    [Required]
    public required DateTimeOffset StartedAt { get; init; }

    [Required]
    public required DateTimeOffset EndedAt { get; init; }

    [Range(0, 86400)]
    public required int FocusedSeconds { get; init; }

    [Required]
    public required bool Completed { get; init; }

    [Required]
    public required bool Skipped { get; init; }

    [StringLength(2000)]
    public string? FocusNotes { get; init; }

    [StringLength(2000)]
    public string? DistractionNotes { get; init; }
}

/// <summary>A recorded study session belonging to the authenticated user.</summary>
public sealed record StudySessionResponse(
    Guid Id,
    Guid? TaskId,
    string? TaskTitle,
    string? TaskCategory,
    StudySessionType Type,
    string Subject,
    DateTimeOffset StartedAt,
    DateTimeOffset EndedAt,
    int FocusedSeconds,
    bool Completed,
    bool Skipped,
    string? FocusNotes,
    string? DistractionNotes);

/// <summary>Daily focused-time totals and completed focus-session counts.</summary>
public sealed record StudyDaySummaryResponse(
    DateOnly Date,
    int FocusedSeconds,
    int CompletedFocusSessions);

/// <summary>Study totals, daily goal progress, and day-by-day statistics.</summary>
public sealed record StudySummaryResponse(
    int DailyGoalMinutes,
    int TodayFocusedSeconds,
    int TodayCompletedFocusSessions,
    int TodayProgressPercent,
    int TotalFocusedSeconds,
    int CompletedFocusSessions,
    int ActiveDays,
    IReadOnlyList<StudyDaySummaryResponse> Days);

/// <summary>Payload for updating a user's daily study goal.</summary>
public sealed record UpdateDailyStudyGoalRequest
{
    [Range(5, 720)]
    public required int DailyGoalMinutes { get; init; }
}

/// <summary>The authenticated user's daily study goal.</summary>
public sealed record DailyStudyGoalResponse(int DailyGoalMinutes);

/// <summary>Request to create a server-timed session.</summary>
public sealed record StartStudySessionRequest
{
    [Required]
    public required Guid Id { get; init; }

    [Required]
    public required StudySessionType Type { get; init; }

    [Required]
    [StringLength(80, MinimumLength = 1)]
    public required string Subject { get; init; }

    public Guid? TaskId { get; init; }

    [StringLength(2000)]
    public string? FocusNotes { get; init; }

    [StringLength(2000)]
    public string? DistractionNotes { get; init; }
}

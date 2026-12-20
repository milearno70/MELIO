namespace MELIO.Api.Models;

public enum StudySessionType
{
    Focus,
    ShortBreak,
    LongBreak
}

public sealed class StudySession
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid? TaskId { get; set; }
    public string? TaskTitle { get; set; }
    public string? TaskCategory { get; set; }
    public StudySessionType Type { get; set; }
    public string Subject { get; set; } = string.Empty;
    public DateTimeOffset StartedAt { get; set; }
    public DateTimeOffset EndedAt { get; set; }
    public int FocusedSeconds { get; set; }
    public bool Completed { get; set; }
    public bool Skipped { get; set; }
    public bool ServerVerified { get; set; }
    public DateTimeOffset? PausedAt { get; set; }
    public int PausedSeconds { get; set; }
    public string? FocusNotes { get; set; }
    public string? DistractionNotes { get; set; }
}

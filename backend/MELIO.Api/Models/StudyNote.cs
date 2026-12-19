namespace MELIO.Api.Models;

public sealed class StudyNote
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string Title { get; set; } = "Untitled note";
    public string Subject { get; set; } = "Other";
    public string Content { get; set; } = string.Empty;
    public string TagsJson { get; set; } = "[]";
    public bool IsPinned { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

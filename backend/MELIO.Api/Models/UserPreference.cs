namespace MELIO.Api.Models;

public sealed class UserPreference
{
    public Guid UserId { get; set; }
    public string ProfileJson { get; set; } = "{}";
    public string AppearanceJson { get; set; } = "{}";
    public string NotificationsJson { get; set; } = "{}";
    public DateTimeOffset UpdatedAt { get; set; }
}

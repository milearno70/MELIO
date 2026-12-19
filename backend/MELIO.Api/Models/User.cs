namespace MELIO.Api.Models;

public sealed class User
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public int DailyStudyGoalMinutes { get; set; } = 120;
    public bool LibraryCollectionsInitialized { get; set; }
}

namespace MELIO.Api.Models;

public sealed class UserPetState
{
    public Guid UserId { get; set; }
    public bool AdoptionDeferred { get; set; }
    public string StateJson { get; set; } = "{}";
    public DateTimeOffset UpdatedAt { get; set; }
}

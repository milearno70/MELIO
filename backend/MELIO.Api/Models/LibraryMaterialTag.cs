namespace MELIO.Api.Models;

public sealed class LibraryMaterialTag
{
    public Guid UserId { get; set; }
    public Guid MaterialId { get; set; }
    public Guid TagId { get; set; }
}

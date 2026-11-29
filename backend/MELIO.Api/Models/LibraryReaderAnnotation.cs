namespace MELIO.Api.Models;

public sealed class LibraryReaderAnnotation
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid MaterialId { get; set; }
    public LibraryReaderAnnotationKind Kind { get; set; }
    public int PageNumber { get; set; }
    public string? Text { get; set; }
    public string? BoundsJson { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

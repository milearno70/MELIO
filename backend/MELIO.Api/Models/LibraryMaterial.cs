namespace MELIO.Api.Models;

public sealed class LibraryMaterial
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid? CollectionId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Author { get; set; }
    public string Description { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public LibraryReadingStatus Status { get; set; } = LibraryReadingStatus.ToRead;
    public int ProgressPercent { get; set; }
    public bool IsFavorite { get; set; }
    public string? LegacyId { get; set; }
    public string? OriginalFileName { get; set; }
    public string? StoredFileName { get; set; }
    public string? ContentType { get; set; }
    public long? FileSizeBytes { get; set; }
    public LibraryCoverType CoverType { get; set; } = LibraryCoverType.Default;
    public string? CoverTemplateId { get; set; }
    public string? CoverStoredFileName { get; set; }
    public string? CoverContentType { get; set; }
    public int? LastReadPage { get; set; }
    public int? TotalPages { get; set; }
    public DateTimeOffset? LastOpenedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

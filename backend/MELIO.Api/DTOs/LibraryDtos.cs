using System.ComponentModel.DataAnnotations;
using MELIO.Api.Models;
using Microsoft.AspNetCore.Http;

namespace MELIO.Api.DTOs;

/// <summary>Metadata and file for a new library material.</summary>
public sealed record CreateLibraryMaterialRequest
{
    [Required, StringLength(200, MinimumLength = 1)]
    public required string Title { get; init; }

    [StringLength(160)]
    public string? Author { get; init; }

    [StringLength(2000)]
    public string? Description { get; init; }

    [Required, StringLength(60, MinimumLength = 1)]
    public required string Category { get; init; }

    public LibraryReadingStatus Status { get; init; } = LibraryReadingStatus.ToRead;

    [Range(0, 100)]
    public int ProgressPercent { get; init; }

    public Guid? CollectionId { get; init; }

    public List<string> Tags { get; init; } = [];

    [Required]
    public required IFormFile File { get; init; }
}

/// <summary>Updated metadata and tags for a library material.</summary>
public sealed record UpdateLibraryMaterialRequest
{
    [Required, StringLength(200, MinimumLength = 1)]
    public required string Title { get; init; }

    [StringLength(160)]
    public string? Author { get; init; }

    [StringLength(2000)]
    public string? Description { get; init; }

    [Required, StringLength(60, MinimumLength = 1)]
    public required string Category { get; init; }

    public LibraryReadingStatus Status { get; init; }

    [Range(0, 100)]
    public int ProgressPercent { get; init; }

    public Guid? CollectionId { get; init; }

    public List<string> Tags { get; init; } = [];
}

/// <summary>Replacement file for an existing library material.</summary>
public sealed record ReplaceLibraryFileRequest
{
    [Required]
    public required IFormFile File { get; init; }
}

/// <summary>Image file used as a material's custom cover.</summary>
public sealed record ReplaceLibraryCoverRequest
{
    [Required]
    public required IFormFile File { get; init; }
}

/// <summary>Default or built-in cover choice for a library material.</summary>
public sealed record SetLibraryCoverRequest
{
    public LibraryCoverType CoverType { get; init; }

    [StringLength(80)]
    public string? TemplateId { get; init; }
}

/// <summary>Favorite state for a library material.</summary>
public sealed record SetLibraryFavoriteRequest
{
    public bool IsFavorite { get; init; }
}

/// <summary>Reading position and total page count for a PDF material.</summary>
public sealed record UpdateLibraryReadingProgressRequest
{
    [Range(1, 1000000)]
    public int CurrentPage { get; init; }

    [Range(1, 1000000)]
    public int TotalPages { get; init; }
}

/// <summary>A bookmark, text highlight, or personal note in a library reader.</summary>
public sealed record CreateLibraryReaderAnnotationRequest
{
    public LibraryReaderAnnotationKind Kind { get; init; }

    [Range(1, 1000000)]
    public int PageNumber { get; init; }

    [StringLength(2000)]
    public string? Text { get; init; }

    [StringLength(4000)]
    public string? BoundsJson { get; init; }
}

/// <summary>Replacement text for a personal reader note.</summary>
public sealed record UpdateLibraryReaderAnnotationRequest
{
    [Required, StringLength(2000, MinimumLength = 1)]
    public required string Text { get; init; }
}

/// <summary>Metadata for one item imported from the legacy browser library.</summary>
public sealed record LegacyLibraryMaterialRequest
{
    [Required, StringLength(100)]
    public required string Id { get; init; }

    [Required, StringLength(200, MinimumLength = 1)]
    public required string Title { get; init; }

    [StringLength(160)]
    public string? Author { get; init; }

    [StringLength(2000)]
    public string? Summary { get; init; }

    [StringLength(60)]
    public string? Category { get; init; }

    [StringLength(32)]
    public string? Status { get; init; }

    [Range(0, 100)]
    public int Progress { get; init; }
}

/// <summary>Batch of existing browser-library records to import without deleting the source data.</summary>
public sealed record ImportLegacyLibraryRequest
{
    [Required, MinLength(1), MaxLength(500)]
    public required List<LegacyLibraryMaterialRequest> Materials { get; init; }
}

/// <summary>New collection name.</summary>
public sealed record CreateLibraryCollectionRequest
{
    [Required, StringLength(100, MinimumLength = 1)]
    public required string Name { get; init; }
}

/// <summary>Updated collection name.</summary>
public sealed record UpdateLibraryCollectionRequest
{
    [Required, StringLength(100, MinimumLength = 1)]
    public required string Name { get; init; }
}

/// <summary>A library collection owned by the authenticated user.</summary>
public sealed record LibraryCollectionResponse(
    Guid Id,
    string Name,
    bool IsDefault,
    DateTimeOffset CreatedAt);

/// <summary>A library material and its safe metadata.</summary>
public sealed record LibraryMaterialResponse(
    Guid Id,
    Guid? CollectionId,
    string Title,
    string? Author,
    string Description,
    string Category,
    LibraryReadingStatus Status,
    int ProgressPercent,
    bool IsFavorite,
    string? OriginalFileName,
    string? ContentType,
    long? FileSizeBytes,
    bool HasFile,
    IReadOnlyList<string> Tags,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    LibraryCoverType CoverType,
    string? CoverTemplateId,
    int? LastReadPage,
    int? TotalPages,
    DateTimeOffset? LastOpenedAt);

/// <summary>A saved reader annotation belonging to one library material.</summary>
public sealed record LibraryReaderAnnotationResponse(
    Guid Id,
    LibraryReaderAnnotationKind Kind,
    int PageNumber,
    string? Text,
    string? BoundsJson,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

/// <summary>Result of an explicit import from the previous browser-based library.</summary>
public sealed record ImportLegacyLibraryResponse(int ImportedCount, int AlreadyImportedCount);

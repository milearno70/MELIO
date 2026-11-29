using MELIO.Api.DTOs;
using MELIO.Api.Models;

namespace MELIO.Api.Services;

public interface ILibraryService
{
    Task<IReadOnlyList<LibraryMaterialResponse>> GetMaterialsAsync(
        Guid userId,
        string? search,
        LibraryReadingStatus? status,
        Guid? collectionId,
        string? tag,
        bool? favorite,
        CancellationToken cancellationToken);

    Task<LibraryMaterialResponse?> GetMaterialAsync(Guid userId, Guid id, CancellationToken cancellationToken);

    Task<LibraryMaterialResponse> CreateMaterialAsync(
        Guid userId,
        CreateLibraryMaterialRequest request,
        CancellationToken cancellationToken);

    Task<LibraryMaterialResponse?> UpdateMaterialAsync(
        Guid userId,
        Guid id,
        UpdateLibraryMaterialRequest request,
        CancellationToken cancellationToken);

    Task<LibraryMaterialResponse?> ReplaceFileAsync(
        Guid userId,
        Guid id,
        ReplaceLibraryFileRequest request,
        CancellationToken cancellationToken);

    Task<LibraryMaterialResponse?> SetCoverAsync(
        Guid userId,
        Guid id,
        SetLibraryCoverRequest request,
        CancellationToken cancellationToken);

    Task<LibraryMaterialResponse?> ReplaceCoverAsync(
        Guid userId,
        Guid id,
        ReplaceLibraryCoverRequest request,
        CancellationToken cancellationToken);

    Task<LibraryMaterialResponse?> SetFavoriteAsync(
        Guid userId,
        Guid id,
        SetLibraryFavoriteRequest request,
        CancellationToken cancellationToken);

    Task<LibraryMaterialResponse?> UpdateReadingProgressAsync(
        Guid userId,
        Guid id,
        UpdateLibraryReadingProgressRequest request,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<LibraryReaderAnnotationResponse>?> GetReaderAnnotationsAsync(
        Guid userId,
        Guid materialId,
        CancellationToken cancellationToken);

    Task<LibraryReaderAnnotationResponse?> GetReaderAnnotationAsync(
        Guid userId,
        Guid materialId,
        Guid annotationId,
        CancellationToken cancellationToken);

    Task<LibraryReaderAnnotationResponse?> CreateReaderAnnotationAsync(
        Guid userId,
        Guid materialId,
        CreateLibraryReaderAnnotationRequest request,
        CancellationToken cancellationToken);

    Task<LibraryReaderAnnotationResponse?> UpdateReaderAnnotationAsync(
        Guid userId,
        Guid materialId,
        Guid annotationId,
        UpdateLibraryReaderAnnotationRequest request,
        CancellationToken cancellationToken);

    Task<bool> DeleteReaderAnnotationAsync(
        Guid userId,
        Guid materialId,
        Guid annotationId,
        CancellationToken cancellationToken);

    Task<bool> DeleteMaterialAsync(Guid userId, Guid id, CancellationToken cancellationToken);
    Task<LibraryFileResponse?> GetFileAsync(Guid userId, Guid id, CancellationToken cancellationToken);
    Task<LibraryFileResponse?> GetPreviewFileAsync(Guid userId, Guid id, CancellationToken cancellationToken);
    Task<LibraryFileResponse?> GetCoverFileAsync(Guid userId, Guid id, CancellationToken cancellationToken);

    Task<IReadOnlyList<LibraryCollectionResponse>> GetCollectionsAsync(
        Guid userId,
        CancellationToken cancellationToken);

    Task<LibraryCollectionResponse?> GetCollectionAsync(
        Guid userId,
        Guid id,
        CancellationToken cancellationToken);

    Task<LibraryCollectionResponse> CreateCollectionAsync(
        Guid userId,
        CreateLibraryCollectionRequest request,
        CancellationToken cancellationToken);

    Task<LibraryCollectionResponse?> UpdateCollectionAsync(
        Guid userId,
        Guid id,
        UpdateLibraryCollectionRequest request,
        CancellationToken cancellationToken);

    Task<bool> DeleteCollectionAsync(Guid userId, Guid id, CancellationToken cancellationToken);

    Task<ImportLegacyLibraryResponse> ImportLegacyAsync(
        Guid userId,
        ImportLegacyLibraryRequest request,
        CancellationToken cancellationToken);
}

public sealed record LibraryFileResponse(Stream Stream, string FileName, string ContentType);

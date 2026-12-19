using Microsoft.AspNetCore.Http;

namespace MELIO.Api.Services;

public interface ILibraryFileStorage
{
    Task<StoredLibraryFile> SaveAsync(Guid userId, IFormFile file, CancellationToken cancellationToken);
    Task<StoredLibraryFile> SaveCoverAsync(Guid userId, IFormFile file, CancellationToken cancellationToken);
    Stream OpenRead(Guid userId, string storedFileName);
    Task DeleteAsync(Guid userId, string storedFileName, CancellationToken cancellationToken);
}

public sealed record StoredLibraryFile(
    string OriginalFileName,
    string StoredFileName,
    string ContentType,
    long SizeBytes);

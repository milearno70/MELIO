using System.Data;
using MELIO.Api.Data;
using MELIO.Api.DTOs;
using MELIO.Api.Models;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace MELIO.Api.Services;

public sealed class LibraryService(
    AppDbContext dbContext,
    ILibraryFileStorage fileStorage,
    ILogger<LibraryService> logger) : ILibraryService
{
    private static readonly string[] DefaultCollectionNames =
    [
        "Programming",
        "Web Development",
        "English & IELTS",
        "UI/UX Design",
        "University Materials",
        "Personal Resources"
    ];

    public async Task<IReadOnlyList<LibraryMaterialResponse>> GetMaterialsAsync(
        Guid userId,
        string? search,
        LibraryReadingStatus? status,
        Guid? collectionId,
        string? tag,
        bool? favorite,
        CancellationToken cancellationToken)
    {
        if (search is { Length: > 200 } || search?.Any(char.IsControl) == true)
        {
            throw new LibraryValidationException("Search text must be 200 characters or fewer and contain no control characters.");
        }

        var query = dbContext.LibraryMaterials.AsNoTracking()
            .Where(material => material.UserId == userId);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var searchText = search.Trim();
            query = query.Where(material =>
                material.Title.Contains(searchText) ||
                dbContext.LibraryMaterialTags.Any(link =>
                    link.UserId == userId &&
                    link.MaterialId == material.Id &&
                    dbContext.LibraryTags.Any(item =>
                        item.UserId == userId &&
                        item.Id == link.TagId &&
                        item.Name.Contains(searchText))));
        }

        if (status.HasValue)
        {
            if (!Enum.IsDefined(status.Value))
            {
                throw new LibraryValidationException("The reading status is not supported.");
            }
            query = query.Where(material => material.Status == status.Value);
        }

        if (collectionId.HasValue)
        {
            query = query.Where(material => material.CollectionId == collectionId.Value);
        }

        if (!string.IsNullOrWhiteSpace(tag))
        {
            var normalizedTag = NormalizeTag(tag);
            query = query.Where(material =>
                dbContext.LibraryMaterialTags.Any(link =>
                    link.UserId == userId &&
                    link.MaterialId == material.Id &&
                    dbContext.LibraryTags.Any(item =>
                        item.UserId == userId &&
                        item.Id == link.TagId &&
                        item.NormalizedName == normalizedTag)));
        }

        if (favorite.HasValue)
        {
            query = query.Where(material => material.IsFavorite == favorite.Value);
        }

        var materials = await query
            .OrderByDescending(material => material.UpdatedAt)
            .ToListAsync(cancellationToken);
        return await MapMaterialsAsync(userId, materials, cancellationToken);
    }

    public async Task<LibraryMaterialResponse?> GetMaterialAsync(
        Guid userId,
        Guid id,
        CancellationToken cancellationToken)
    {
        var material = await dbContext.LibraryMaterials.AsNoTracking()
            .SingleOrDefaultAsync(
                item => item.Id == id && item.UserId == userId,
                cancellationToken);
        if (material is null)
        {
            return null;
        }

        var response = await MapMaterialsAsync(userId, [material], cancellationToken);
        return response[0];
    }

    public async Task<LibraryMaterialResponse> CreateMaterialAsync(
        Guid userId,
        CreateLibraryMaterialRequest request,
        CancellationToken cancellationToken)
    {
        ValidateStatus(request.Status);
        ValidateProgress(request.ProgressPercent);
        await ValidateCollectionAsync(userId, request.CollectionId, cancellationToken);

        var tags = NormalizeTags(request.Tags);
        var storedFile = await fileStorage.SaveAsync(userId, request.File, cancellationToken);
        var now = DateTimeOffset.UtcNow;
        var material = new LibraryMaterial
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            CollectionId = request.CollectionId,
            Title = NormalizeRequiredText(request.Title, 200, "Title"),
            Author = NormalizeOptionalText(request.Author),
            Description = NormalizeOptionalText(request.Description) ?? string.Empty,
            Category = NormalizeRequiredText(request.Category, 60, "Category"),
            Status = request.Status,
            ProgressPercent = request.ProgressPercent,
            OriginalFileName = storedFile.OriginalFileName,
            StoredFileName = storedFile.StoredFileName,
            ContentType = storedFile.ContentType,
            FileSizeBytes = storedFile.SizeBytes,
            CreatedAt = now,
            UpdatedAt = now
        };

        var saved = false;
        try
        {
            dbContext.LibraryMaterials.Add(material);
            await ReplaceTagsAsync(userId, material, tags, cancellationToken);
            await dbContext.SaveChangesAsync(cancellationToken);
            saved = true;
            return (await MapMaterialsAsync(userId, [material], cancellationToken))[0];
        }
        finally
        {
            if (!saved)
            {
                await fileStorage.DeleteAsync(userId, storedFile.StoredFileName, CancellationToken.None);
            }
        }
    }

    public async Task<LibraryMaterialResponse?> UpdateMaterialAsync(
        Guid userId,
        Guid id,
        UpdateLibraryMaterialRequest request,
        CancellationToken cancellationToken)
    {
        var material = await dbContext.LibraryMaterials
            .SingleOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (material is null)
        {
            return null;
        }

        ValidateStatus(request.Status);
        ValidateProgress(request.ProgressPercent);
        await ValidateCollectionAsync(userId, request.CollectionId, cancellationToken);

        material.CollectionId = request.CollectionId;
        material.Title = NormalizeRequiredText(request.Title, 200, "Title");
        material.Author = NormalizeOptionalText(request.Author);
        material.Description = NormalizeOptionalText(request.Description) ?? string.Empty;
        material.Category = NormalizeRequiredText(request.Category, 60, "Category");
        material.Status = request.Status;
        material.ProgressPercent = request.ProgressPercent;
        material.UpdatedAt = DateTimeOffset.UtcNow;

        await ReplaceTagsAsync(userId, material, NormalizeTags(request.Tags), cancellationToken);
        await dbContext.SaveChangesAsync(cancellationToken);
        return (await MapMaterialsAsync(userId, [material], cancellationToken))[0];
    }

    public async Task<LibraryMaterialResponse?> ReplaceFileAsync(
        Guid userId,
        Guid id,
        ReplaceLibraryFileRequest request,
        CancellationToken cancellationToken)
    {
        var material = await dbContext.LibraryMaterials
            .SingleOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (material is null)
        {
            return null;
        }

        var replacement = await fileStorage.SaveAsync(userId, request.File, cancellationToken);
        var previousFileName = material.StoredFileName;
        material.OriginalFileName = replacement.OriginalFileName;
        material.StoredFileName = replacement.StoredFileName;
        material.ContentType = replacement.ContentType;
        material.FileSizeBytes = replacement.SizeBytes;
        material.UpdatedAt = DateTimeOffset.UtcNow;

        var saved = false;
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
            saved = true;
        }
        finally
        {
            if (!saved)
            {
                await fileStorage.DeleteAsync(userId, replacement.StoredFileName, CancellationToken.None);
            }
        }

        if (previousFileName is not null)
        {
            try
            {
                await fileStorage.DeleteAsync(userId, previousFileName, cancellationToken);
            }
            catch (IOException exception)
            {
                logger.LogError(
                    exception,
                    "Could not remove the replaced private file for library material {MaterialId}, user {UserId}.",
                    id,
                    userId);
                throw;
            }
        }

        return (await MapMaterialsAsync(userId, [material], cancellationToken))[0];
    }

    public async Task<LibraryMaterialResponse?> SetFavoriteAsync(
        Guid userId,
        Guid id,
        SetLibraryFavoriteRequest request,
        CancellationToken cancellationToken)
    {
        var material = await dbContext.LibraryMaterials
            .SingleOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (material is null)
        {
            return null;
        }

        material.IsFavorite = request.IsFavorite;
        material.UpdatedAt = DateTimeOffset.UtcNow;
        await dbContext.SaveChangesAsync(cancellationToken);
        return (await MapMaterialsAsync(userId, [material], cancellationToken))[0];
    }

    public async Task<bool> DeleteMaterialAsync(
        Guid userId,
        Guid id,
        CancellationToken cancellationToken)
    {
        var material = await dbContext.LibraryMaterials
            .SingleOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (material is null)
        {
            return false;
        }

        dbContext.LibraryMaterials.Remove(material);
        await dbContext.SaveChangesAsync(cancellationToken);
        if (material.StoredFileName is not null)
        {
            try
            {
                await fileStorage.DeleteAsync(userId, material.StoredFileName, cancellationToken);
            }
            catch (IOException exception)
            {
                logger.LogError(
                    exception,
                    "Could not remove private file for library material {MaterialId}, user {UserId}.",
                    id,
                    userId);
                throw;
            }
        }

        return true;
    }

    public async Task<LibraryFileResponse?> GetFileAsync(
        Guid userId,
        Guid id,
        CancellationToken cancellationToken)
    {
        var material = await dbContext.LibraryMaterials.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (material?.StoredFileName is null ||
            material.OriginalFileName is null ||
            material.ContentType is null)
        {
            return null;
        }

        var stream = fileStorage.OpenRead(userId, material.StoredFileName);
        return new LibraryFileResponse(stream, material.OriginalFileName, material.ContentType);
    }

    public async Task<IReadOnlyList<LibraryCollectionResponse>> GetCollectionsAsync(
        Guid userId,
        CancellationToken cancellationToken)
    {
        await EnsureDefaultCollectionsAsync(userId, cancellationToken);
        return await dbContext.LibraryCollections.AsNoTracking()
            .Where(collection => collection.UserId == userId)
            .OrderBy(collection => collection.Name)
            .Select(collection => new LibraryCollectionResponse(
                collection.Id,
                collection.Name,
                collection.IsDefault,
                collection.CreatedAt))
            .ToListAsync(cancellationToken);
    }

    public async Task<LibraryCollectionResponse?> GetCollectionAsync(
        Guid userId,
        Guid id,
        CancellationToken cancellationToken)
    {
        return await dbContext.LibraryCollections.AsNoTracking()
            .Where(collection => collection.UserId == userId && collection.Id == id)
            .Select(collection => new LibraryCollectionResponse(
                collection.Id,
                collection.Name,
                collection.IsDefault,
                collection.CreatedAt))
            .SingleOrDefaultAsync(cancellationToken);
    }

    public async Task<LibraryCollectionResponse> CreateCollectionAsync(
        Guid userId,
        CreateLibraryCollectionRequest request,
        CancellationToken cancellationToken)
    {
        await EnsureDefaultCollectionsAsync(userId, cancellationToken);
        var (name, normalizedName) = NormalizeCollectionName(request.Name);
        if (await dbContext.LibraryCollections.AnyAsync(
                item => item.UserId == userId && item.NormalizedName == normalizedName,
                cancellationToken))
        {
            throw new LibraryConflictException("A collection with this name already exists.");
        }

        var collection = new LibraryCollection
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Name = name,
            NormalizedName = normalizedName,
            CreatedAt = DateTimeOffset.UtcNow
        };
        dbContext.LibraryCollections.Add(collection);
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            throw new LibraryConflictException("A collection with this name already exists.");
        }

        return new LibraryCollectionResponse(
            collection.Id,
            collection.Name,
            collection.IsDefault,
            collection.CreatedAt);
    }

    public async Task<LibraryCollectionResponse?> UpdateCollectionAsync(
        Guid userId,
        Guid id,
        UpdateLibraryCollectionRequest request,
        CancellationToken cancellationToken)
    {
        await EnsureDefaultCollectionsAsync(userId, cancellationToken);
        var collection = await dbContext.LibraryCollections
            .SingleOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (collection is null)
        {
            return null;
        }

        var (name, normalizedName) = NormalizeCollectionName(request.Name);
        if (await dbContext.LibraryCollections.AnyAsync(
                item => item.UserId == userId &&
                    item.Id != id &&
                    item.NormalizedName == normalizedName,
                cancellationToken))
        {
            throw new LibraryConflictException("A collection with this name already exists.");
        }

        collection.Name = name;
        collection.NormalizedName = normalizedName;
        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            throw new LibraryConflictException("A collection with this name already exists.");
        }

        return new LibraryCollectionResponse(
            collection.Id,
            collection.Name,
            collection.IsDefault,
            collection.CreatedAt);
    }

    public async Task<bool> DeleteCollectionAsync(
        Guid userId,
        Guid id,
        CancellationToken cancellationToken)
    {
        await EnsureDefaultCollectionsAsync(userId, cancellationToken);
        var collection = await dbContext.LibraryCollections
            .SingleOrDefaultAsync(item => item.Id == id && item.UserId == userId, cancellationToken);
        if (collection is null)
        {
            return false;
        }

        var materials = await dbContext.LibraryMaterials
            .Where(material => material.UserId == userId && material.CollectionId == id)
            .ToListAsync(cancellationToken);
        foreach (var material in materials)
        {
            material.CollectionId = null;
        }

        dbContext.LibraryCollections.Remove(collection);
        await dbContext.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task<ImportLegacyLibraryResponse> ImportLegacyAsync(
        Guid userId,
        ImportLegacyLibraryRequest request,
        CancellationToken cancellationToken)
    {
        var uniqueItems = request.Materials
            .GroupBy(item => item.Id.Trim(), StringComparer.OrdinalIgnoreCase)
            .Select(group => group.First())
            .ToArray();
        var legacyIds = uniqueItems.Select(item => item.Id.Trim()).ToArray();
        if (legacyIds.Any(id => id.Length is < 1 or > 100 || id.Any(char.IsControl)))
        {
            throw new LibraryValidationException("Legacy item IDs must be 1 to 100 characters and contain no control characters.");
        }
        var importedIds = await dbContext.LibraryMaterials.AsNoTracking()
            .Where(material => material.UserId == userId &&
                material.LegacyId != null &&
                legacyIds.Contains(material.LegacyId))
            .Select(material => material.LegacyId!)
            .ToListAsync(cancellationToken);
        var existingIds = importedIds.ToHashSet(StringComparer.OrdinalIgnoreCase);
        var newItems = uniqueItems
            .Where(item => !existingIds.Contains(item.Id.Trim()))
            .ToArray();
        var now = DateTimeOffset.UtcNow;

        foreach (var item in newItems)
        {
            var status = item.Status?.Trim().ToLowerInvariant() switch
            {
                "reading" => LibraryReadingStatus.Reading,
                "finished" or "completed" => LibraryReadingStatus.Completed,
                _ => LibraryReadingStatus.ToRead
            };
            dbContext.LibraryMaterials.Add(new LibraryMaterial
            {
                Id = Guid.NewGuid(),
                UserId = userId,
                LegacyId = item.Id.Trim(),
                Title = NormalizeRequiredText(item.Title, 200, "Title"),
                Author = NormalizeOptionalText(item.Author),
                Description = NormalizeOptionalText(item.Summary) ?? string.Empty,
                Category = string.IsNullOrWhiteSpace(item.Category)
                    ? "Other"
                    : NormalizeRequiredText(item.Category, 60, "Category"),
                Status = status,
                ProgressPercent = item.Progress,
                CreatedAt = now,
                UpdatedAt = now
            });
        }

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            var nowImportedIds = await dbContext.LibraryMaterials.AsNoTracking()
                .Where(material => material.UserId == userId &&
                    material.LegacyId != null &&
                    legacyIds.Contains(material.LegacyId))
                .Select(material => material.LegacyId!)
                .ToListAsync(cancellationToken);
            if (nowImportedIds.Count < legacyIds.Length)
            {
                throw;
            }

            return new ImportLegacyLibraryResponse(0, uniqueItems.Length);
        }

        return new ImportLegacyLibraryResponse(newItems.Length, uniqueItems.Length - newItems.Length);
    }

    private async Task EnsureDefaultCollectionsAsync(Guid userId, CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            IsolationLevel.Serializable,
            cancellationToken);
        var user = await dbContext.Users.SingleOrDefaultAsync(
            item => item.Id == userId,
            cancellationToken);
        if (user is null || user.LibraryCollectionsInitialized)
        {
            await transaction.CommitAsync(cancellationToken);
            return;
        }

        dbContext.LibraryCollections.AddRange(DefaultCollectionNames.Select(name => new LibraryCollection
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Name = name,
            NormalizedName = name.ToUpperInvariant(),
            IsDefault = true,
            CreatedAt = DateTimeOffset.UtcNow
        }));
        user.LibraryCollectionsInitialized = true;
        await dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    private async Task ValidateCollectionAsync(
        Guid userId,
        Guid? collectionId,
        CancellationToken cancellationToken)
    {
        if (!collectionId.HasValue)
        {
            return;
        }

        var exists = await dbContext.LibraryCollections.AnyAsync(
            collection => collection.Id == collectionId.Value && collection.UserId == userId,
            cancellationToken);
        if (!exists)
        {
            throw new LibraryValidationException("The selected collection is unavailable.");
        }
    }

    private async Task ReplaceTagsAsync(
        Guid userId,
        LibraryMaterial material,
        IReadOnlyList<(string Name, string NormalizedName)> tags,
        CancellationToken cancellationToken)
    {
        var existingLinks = await dbContext.LibraryMaterialTags
            .Where(link => link.UserId == userId && link.MaterialId == material.Id)
            .ToListAsync(cancellationToken);
        dbContext.LibraryMaterialTags.RemoveRange(existingLinks);

        if (tags.Count == 0)
        {
            return;
        }

        var normalizedNames = tags.Select(tag => tag.NormalizedName).ToArray();
        var existingTags = await dbContext.LibraryTags
            .Where(tag => tag.UserId == userId && normalizedNames.Contains(tag.NormalizedName))
            .ToListAsync(cancellationToken);
        var tagsByName = existingTags.ToDictionary(tag => tag.NormalizedName, StringComparer.Ordinal);
        foreach (var (name, normalizedName) in tags)
        {
            if (!tagsByName.TryGetValue(normalizedName, out var existingTag))
            {
                existingTag = new LibraryTag
                {
                    Id = Guid.NewGuid(),
                    UserId = userId,
                    Name = name,
                    NormalizedName = normalizedName
                };
                tagsByName.Add(normalizedName, existingTag);
                dbContext.LibraryTags.Add(existingTag);
            }

            dbContext.LibraryMaterialTags.Add(new LibraryMaterialTag
            {
                UserId = userId,
                MaterialId = material.Id,
                TagId = existingTag.Id
            });
        }
    }

    private async Task<IReadOnlyList<LibraryMaterialResponse>> MapMaterialsAsync(
        Guid userId,
        IReadOnlyCollection<LibraryMaterial> materials,
        CancellationToken cancellationToken)
    {
        if (materials.Count == 0)
        {
            return [];
        }

        var materialIds = materials.Select(material => material.Id).ToArray();
        var materialTags = await (
                from link in dbContext.LibraryMaterialTags.AsNoTracking()
                join tag in dbContext.LibraryTags.AsNoTracking()
                    on new { link.UserId, link.TagId } equals new { tag.UserId, TagId = tag.Id }
                where link.UserId == userId && materialIds.Contains(link.MaterialId) && tag.UserId == userId
                select new { link.MaterialId, tag.Name })
            .ToListAsync(cancellationToken);
        var tagsByMaterial = materialTags
            .GroupBy(item => item.MaterialId)
            .ToDictionary(group => group.Key, group => (IReadOnlyList<string>)group
                .Select(item => item.Name)
                .OrderBy(name => name)
                .ToArray());

        return materials.Select(material => new LibraryMaterialResponse(
            material.Id,
            material.CollectionId,
            material.Title,
            material.Author,
            material.Description,
            material.Category,
            material.Status,
            material.ProgressPercent,
            material.IsFavorite,
            material.OriginalFileName,
            material.ContentType,
            material.FileSizeBytes,
            material.StoredFileName is not null,
            tagsByMaterial.GetValueOrDefault(material.Id) ?? Array.Empty<string>(),
            material.CreatedAt,
            material.UpdatedAt)).ToArray();
    }

    private static IReadOnlyList<(string Name, string NormalizedName)> NormalizeTags(
        IEnumerable<string>? tags)
    {
        var normalized = (tags ?? [])
            .Select(tag => tag?.Trim() ?? string.Empty)
            .Where(tag => tag.Length > 0)
            .Select(tag =>
            {
                if (tag.Length > 50 || tag.Any(char.IsControl))
                {
                    throw new LibraryValidationException("Tags must be 50 characters or fewer and contain no control characters.");
                }
                return (Name: tag, NormalizedName: NormalizeTag(tag));
            })
            .GroupBy(tag => tag.NormalizedName, StringComparer.Ordinal)
            .Select(group => group.First())
            .ToArray();
        if (normalized.Length > 20)
        {
            throw new LibraryValidationException("A material can have at most 20 tags.");
        }
        return normalized;
    }

    private static string NormalizeTag(string tag)
    {
        var normalized = tag.Trim();
        if (normalized.Length > 50 || normalized.Any(char.IsControl))
        {
            throw new LibraryValidationException("Tags must be 50 characters or fewer and contain no control characters.");
        }
        return normalized.ToUpperInvariant();
    }

    private static string NormalizeRequiredText(string value, int maxLength, string fieldName)
    {
        var normalized = value.Trim();
        if (normalized.Length is < 1 || normalized.Length > maxLength || normalized.Any(char.IsControl))
        {
            throw new LibraryValidationException(
                $"{fieldName} must be 1 to {maxLength} characters and contain no control characters.");
        }
        return normalized;
    }

    private static (string Name, string NormalizedName) NormalizeCollectionName(string value)
    {
        var name = value.Trim();
        if (name.Length is < 1 or > 100 || name.Any(char.IsControl))
        {
            throw new LibraryValidationException("Collection names must be 1 to 100 characters and contain no control characters.");
        }
        return (name, name.ToUpperInvariant());
    }

    private static string? NormalizeOptionalText(string? value)
    {
        var normalized = value?.Trim();
        return string.IsNullOrEmpty(normalized) ? null : normalized;
    }

    private static void ValidateStatus(LibraryReadingStatus status)
    {
        if (!Enum.IsDefined(status))
        {
            throw new LibraryValidationException("The reading status is not supported.");
        }
    }

    private static void ValidateProgress(int progress)
    {
        if (progress is < 0 or > 100)
        {
            throw new LibraryValidationException("Progress must be between 0 and 100.");
        }
    }

    private static bool IsUniqueViolation(DbUpdateException exception) =>
        exception.InnerException is SqlException { Number: 2601 or 2627 };
}

using System.Security.Claims;
using MELIO.Api.DTOs;
using MELIO.Api.Models;
using MELIO.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MELIO.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/library")]
public sealed class LibraryController(ILibraryService libraryService) : ControllerBase
{
    [HttpGet("materials")]
    [EndpointSummary("List library materials")]
    [EndpointDescription("Returns only the authenticated user's library materials, optionally filtered by title, tag, status, collection, or favorite state.")]
    [ProducesResponseType<IReadOnlyList<LibraryMaterialResponse>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<IReadOnlyList<LibraryMaterialResponse>>> GetMaterials(
        [FromQuery] string? search,
        [FromQuery] LibraryReadingStatus? status,
        [FromQuery] Guid? collectionId,
        [FromQuery] string? tag,
        [FromQuery] bool? favorite,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        try
        {
            var materials = await libraryService.GetMaterialsAsync(
                userId,
                search,
                status,
                collectionId,
                tag,
                favorite,
                cancellationToken);
            return Ok(materials);
        }
        catch (LibraryValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }

    [HttpGet("materials/{id:guid}", Name = nameof(GetMaterial))]
    [EndpointSummary("Get a library material")]
    [EndpointDescription("Returns a material only when it belongs to the authenticated user.")]
    [ProducesResponseType<LibraryMaterialResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LibraryMaterialResponse>> GetMaterial(
        Guid id,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var material = await libraryService.GetMaterialAsync(userId, id, cancellationToken);
        return material is null ? NotFound() : Ok(material);
    }

    [HttpPost("materials")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(LibraryFileStorage.MaxFileSizeBytes + 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = LibraryFileStorage.MaxFileSizeBytes + 1024 * 1024)]
    [EndpointSummary("Upload a library material")]
    [EndpointDescription("Stores an allowed material file outside the public web root and attaches it to the authenticated user's library.")]
    [ProducesResponseType<LibraryMaterialResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<LibraryMaterialResponse>> CreateMaterial(
        [FromForm] CreateLibraryMaterialRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        try
        {
            var material = await libraryService.CreateMaterialAsync(userId, request, cancellationToken);
            return CreatedAtAction(nameof(GetMaterial), new { id = material.Id }, material);
        }
        catch (LibraryFileValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
        catch (LibraryValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }

    [HttpPut("materials/{id:guid}")]
    [EndpointSummary("Update library material metadata")]
    [EndpointDescription("Updates an owned material and its tags without changing its uploaded file.")]
    [ProducesResponseType<LibraryMaterialResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LibraryMaterialResponse>> UpdateMaterial(
        Guid id,
        UpdateLibraryMaterialRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        try
        {
            var material = await libraryService.UpdateMaterialAsync(userId, id, request, cancellationToken);
            return material is null ? NotFound() : Ok(material);
        }
        catch (LibraryValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }

    [HttpPut("materials/{id:guid}/file")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(LibraryFileStorage.MaxFileSizeBytes + 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = LibraryFileStorage.MaxFileSizeBytes + 1024 * 1024)]
    [EndpointSummary("Replace a material file")]
    [EndpointDescription("Replaces an owned material file after validating its allowed type, declared content type, size, and signature.")]
    [ProducesResponseType<LibraryMaterialResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LibraryMaterialResponse>> ReplaceFile(
        Guid id,
        [FromForm] ReplaceLibraryFileRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        try
        {
            var material = await libraryService.ReplaceFileAsync(userId, id, request, cancellationToken);
            return material is null ? NotFound() : Ok(material);
        }
        catch (LibraryFileValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }

    [HttpPatch("materials/{id:guid}/cover")]
    [EndpointSummary("Set a material cover")]
    [EndpointDescription("Sets the default or a built-in cover on a material owned by the authenticated user and removes any prior custom cover file.")]
    [ProducesResponseType<LibraryMaterialResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LibraryMaterialResponse>> SetCover(
        Guid id,
        SetLibraryCoverRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        try
        {
            var material = await libraryService.SetCoverAsync(userId, id, request, cancellationToken);
            return material is null ? NotFound() : Ok(material);
        }
        catch (LibraryValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }

    [HttpPut("materials/{id:guid}/cover")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(LibraryFileStorage.MaxCoverSizeBytes + 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = LibraryFileStorage.MaxCoverSizeBytes + 1024 * 1024)]
    [EndpointSummary("Upload or replace a custom material cover")]
    [EndpointDescription("Stores a JPG, PNG, or WEBP cover outside the public web root, scoped to the authenticated user's material.")]
    [ProducesResponseType<LibraryMaterialResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LibraryMaterialResponse>> ReplaceCover(
        Guid id,
        [FromForm] ReplaceLibraryCoverRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        try
        {
            var material = await libraryService.ReplaceCoverAsync(userId, id, request, cancellationToken);
            return material is null ? NotFound() : Ok(material);
        }
        catch (LibraryFileValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }

    [HttpGet("materials/{id:guid}/cover")]
    [EndpointSummary("Get a custom material cover")]
    [EndpointDescription("Streams a custom cover only when its material belongs to the authenticated user.")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCover(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var cover = await libraryService.GetCoverFileAsync(userId, id, cancellationToken);
        if (cover is null)
        {
            return NotFound();
        }

        Response.Headers["X-Content-Type-Options"] = "nosniff";
        Response.Headers["Cache-Control"] = "private, no-store";
        return new FileStreamResult(cover.Stream, cover.ContentType);
    }

    [HttpPatch("materials/{id:guid}/favorite")]
    [EndpointSummary("Set a material's favorite state")]
    [EndpointDescription("Updates the favorite flag only on a material owned by the authenticated user.")]
    [ProducesResponseType<LibraryMaterialResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LibraryMaterialResponse>> SetFavorite(
        Guid id,
        SetLibraryFavoriteRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var material = await libraryService.SetFavoriteAsync(userId, id, request, cancellationToken);
        return material is null ? NotFound() : Ok(material);
    }

    [HttpPatch("materials/{id:guid}/reading-progress")]
    [EndpointSummary("Save a PDF reading position")]
    [EndpointDescription("Stores the authenticated user's last PDF page and calculates reading progress from the total page count.")]
    [ProducesResponseType<LibraryMaterialResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LibraryMaterialResponse>> UpdateReadingProgress(
        Guid id,
        UpdateLibraryReadingProgressRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        try
        {
            var material = await libraryService.UpdateReadingProgressAsync(
                userId,
                id,
                request,
                cancellationToken);
            return material is null ? NotFound() : Ok(material);
        }
        catch (LibraryValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }

    [HttpGet("materials/{id:guid}/reader-annotations")]
    [EndpointSummary("List saved PDF reader annotations")]
    [EndpointDescription("Returns only the authenticated user's bookmarks, text highlights, and notes for an owned material.")]
    [ProducesResponseType<IReadOnlyList<LibraryReaderAnnotationResponse>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IReadOnlyList<LibraryReaderAnnotationResponse>>> GetReaderAnnotations(
        Guid id,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        try
        {
            var annotations = await libraryService.GetReaderAnnotationsAsync(userId, id, cancellationToken);
            return annotations is null ? NotFound() : Ok(annotations);
        }
        catch (LibraryValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }

    [HttpGet("materials/{id:guid}/reader-annotations/{annotationId:guid}", Name = nameof(GetReaderAnnotation))]
    [EndpointSummary("Get a saved PDF reader annotation")]
    [ProducesResponseType<LibraryReaderAnnotationResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LibraryReaderAnnotationResponse>> GetReaderAnnotation(
        Guid id,
        Guid annotationId,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var annotation = await libraryService.GetReaderAnnotationAsync(
            userId,
            id,
            annotationId,
            cancellationToken);
        return annotation is null ? NotFound() : Ok(annotation);
    }

    [HttpPost("materials/{id:guid}/reader-annotations")]
    [EndpointSummary("Create a PDF reader annotation")]
    [EndpointDescription("Creates a user-owned bookmark, selectable-text highlight, or personal note for an owned material.")]
    [ProducesResponseType<LibraryReaderAnnotationResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LibraryReaderAnnotationResponse>> CreateReaderAnnotation(
        Guid id,
        CreateLibraryReaderAnnotationRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        try
        {
            var annotation = await libraryService.CreateReaderAnnotationAsync(
                userId,
                id,
                request,
                cancellationToken);
            return annotation is null
                ? NotFound()
                : CreatedAtAction(
                    nameof(GetReaderAnnotation),
                    new { id, annotationId = annotation.Id },
                    annotation);
        }
        catch (LibraryValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }

    [HttpPut("materials/{id:guid}/reader-annotations/{annotationId:guid}")]
    [EndpointSummary("Update a PDF reader note")]
    [EndpointDescription("Updates the text of an owned personal note. Bookmarks and highlights cannot be edited.")]
    [ProducesResponseType<LibraryReaderAnnotationResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LibraryReaderAnnotationResponse>> UpdateReaderAnnotation(
        Guid id,
        Guid annotationId,
        UpdateLibraryReaderAnnotationRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        try
        {
            var annotation = await libraryService.UpdateReaderAnnotationAsync(
                userId,
                id,
                annotationId,
                request,
                cancellationToken);
            return annotation is null ? NotFound() : Ok(annotation);
        }
        catch (LibraryValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }

    [HttpDelete("materials/{id:guid}/reader-annotations/{annotationId:guid}")]
    [EndpointSummary("Delete a PDF reader annotation")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteReaderAnnotation(
        Guid id,
        Guid annotationId,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var deleted = await libraryService.DeleteReaderAnnotationAsync(
            userId,
            id,
            annotationId,
            cancellationToken);
        return deleted ? NoContent() : NotFound();
    }

    [HttpDelete("materials/{id:guid}")]
    [EndpointSummary("Delete a library material")]
    [EndpointDescription("Deletes an owned material, its tags, and its private file when present.")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteMaterial(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var deleted = await libraryService.DeleteMaterialAsync(userId, id, cancellationToken);
        return deleted ? NoContent() : NotFound();
    }

    [HttpGet("materials/{id:guid}/content")]
    [EndpointSummary("Open a library material")]
    [EndpointDescription("Streams safe preview types inline, forces Office documents to download, and records when the owned material was opened.")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetContent(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var file = await libraryService.GetPreviewFileAsync(userId, id, cancellationToken);
        if (file is null)
        {
            return NotFound();
        }

        Response.Headers["X-Content-Type-Options"] = "nosniff";
        if (!CanPreviewInline(file.ContentType))
        {
            return File(file.Stream, file.ContentType, file.FileName, enableRangeProcessing: true);
        }

        Response.Headers.ContentDisposition =
            $"inline; filename*=UTF-8''{Uri.EscapeDataString(file.FileName)}";
        return new FileStreamResult(file.Stream, file.ContentType)
        {
            EnableRangeProcessing = true
        };
    }

    [HttpGet("materials/{id:guid}/download")]
    [EndpointSummary("Download a library material")]
    [EndpointDescription("Downloads an owned material as an attachment.")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Download(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var file = await libraryService.GetFileAsync(userId, id, cancellationToken);
        return file is null
            ? NotFound()
            : File(file.Stream, file.ContentType, file.FileName, enableRangeProcessing: true);
    }

    [HttpGet("collections")]
    [EndpointSummary("List library collections")]
    [EndpointDescription("Returns the authenticated user's collections and initializes that user's defaults once.")]
    [ProducesResponseType<IReadOnlyList<LibraryCollectionResponse>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<LibraryCollectionResponse>>> GetCollections(
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        return Ok(await libraryService.GetCollectionsAsync(userId, cancellationToken));
    }

    [HttpGet("collections/{id:guid}", Name = nameof(GetCollection))]
    [EndpointSummary("Get a library collection")]
    [EndpointDescription("Returns a collection only when it belongs to the authenticated user.")]
    [ProducesResponseType<LibraryCollectionResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LibraryCollectionResponse>> GetCollection(
        Guid id,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var collection = await libraryService.GetCollectionAsync(userId, id, cancellationToken);
        return collection is null ? NotFound() : Ok(collection);
    }

    [HttpPost("collections")]
    [EndpointSummary("Create a library collection")]
    [EndpointDescription("Creates a collection owned by the authenticated user.")]
    [ProducesResponseType<LibraryCollectionResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<LibraryCollectionResponse>> CreateCollection(
        CreateLibraryCollectionRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        try
        {
            var collection = await libraryService.CreateCollectionAsync(userId, request, cancellationToken);
            return CreatedAtAction(nameof(GetCollection), new { id = collection.Id }, collection);
        }
        catch (LibraryConflictException exception)
        {
            return Conflict(new { message = exception.Message });
        }
        catch (LibraryValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }

    [HttpPut("collections/{id:guid}")]
    [EndpointSummary("Rename a library collection")]
    [EndpointDescription("Renames a collection only when it belongs to the authenticated user.")]
    [ProducesResponseType<LibraryCollectionResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<LibraryCollectionResponse>> UpdateCollection(
        Guid id,
        UpdateLibraryCollectionRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        try
        {
            var collection = await libraryService.UpdateCollectionAsync(userId, id, request, cancellationToken);
            return collection is null ? NotFound() : Ok(collection);
        }
        catch (LibraryConflictException exception)
        {
            return Conflict(new { message = exception.Message });
        }
        catch (LibraryValidationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }

    [HttpDelete("collections/{id:guid}")]
    [EndpointSummary("Delete a library collection")]
    [EndpointDescription("Deletes an owned collection and leaves its materials in the library without a collection.")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteCollection(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var deleted = await libraryService.DeleteCollectionAsync(userId, id, cancellationToken);
        return deleted ? NoContent() : NotFound();
    }

    [HttpPost("materials/import-legacy")]
    [RequestSizeLimit(2 * 1024 * 1024)]
    [EndpointSummary("Import the legacy browser library")]
    [EndpointDescription("Imports existing book metadata idempotently and does not clear or modify the browser's localStorage copy.")]
    [ProducesResponseType<ImportLegacyLibraryResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<ImportLegacyLibraryResponse>> ImportLegacy(
        ImportLegacyLibraryRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        return Ok(await libraryService.ImportLegacyAsync(userId, request, cancellationToken));
    }

    private bool TryGetUserId(out Guid userId) =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);

    private static bool CanPreviewInline(string contentType) =>
        contentType == "application/pdf" ||
        contentType == "text/plain" ||
        contentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase);
}

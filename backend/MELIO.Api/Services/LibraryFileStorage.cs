using System.IO.Compression;
using System.Text;
using MELIO.Api.Models;
using Microsoft.AspNetCore.Http;

namespace MELIO.Api.Services;

public sealed class LibraryFileStorage : ILibraryFileStorage
{
    public const long MaxFileSizeBytes = 25 * 1024 * 1024;
    public const long MaxCoverSizeBytes = 5 * 1024 * 1024;
    private const long MaxOfficeArchiveExpandedBytes = 100 * 1024 * 1024;
    private const int MaxOfficeArchiveEntries = 2048;
    private static readonly IReadOnlyDictionary<string, string> AllowedTypes =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            [".pdf"] = "application/pdf",
            [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            [".pptx"] = "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            [".txt"] = "text/plain",
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".png"] = "image/png",
            [".webp"] = "image/webp"
        };
    private static readonly IReadOnlyDictionary<string, string> AllowedCoverTypes =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".png"] = "image/png",
            [".webp"] = "image/webp"
        };

    private readonly string _rootPath;
    private readonly ILogger<LibraryFileStorage> _logger;

    public LibraryFileStorage(
        IWebHostEnvironment environment,
        IConfiguration configuration,
        ILogger<LibraryFileStorage> logger)
    {
        _logger = logger;
        var configuredPath = configuration["LibraryStorage:RootPath"];
        var rootPath = string.IsNullOrWhiteSpace(configuredPath)
            ? Path.Combine(environment.ContentRootPath, "App_Data", "LibraryFiles")
            : Path.IsPathRooted(configuredPath)
                ? configuredPath
                : Path.Combine(environment.ContentRootPath, configuredPath);
        _rootPath = Path.GetFullPath(rootPath);

        var webRootPath = Path.GetFullPath(
            environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot"));
        var relativeToWebRoot = Path.GetRelativePath(webRootPath, _rootPath);
        if (relativeToWebRoot == "." ||
            (!relativeToWebRoot.Equals("..", StringComparison.Ordinal) &&
             !relativeToWebRoot.StartsWith($"..{Path.DirectorySeparatorChar}", StringComparison.Ordinal)))
        {
            throw new InvalidOperationException("Library storage must be outside the public web root.");
        }
    }

    public async Task<StoredLibraryFile> SaveAsync(
        Guid userId,
        IFormFile file,
        CancellationToken cancellationToken)
    {
        return await SaveValidatedAsync(
            userId,
            file,
            AllowedTypes,
            MaxFileSizeBytes,
            "Files must be between 1 byte and 25 MiB.",
            cancellationToken);
    }

    public async Task<StoredLibraryFile> SaveCoverAsync(
        Guid userId,
        IFormFile file,
        CancellationToken cancellationToken)
    {
        return await SaveValidatedAsync(
            userId,
            file,
            AllowedCoverTypes,
            MaxCoverSizeBytes,
            "Covers must be between 1 byte and 5 MiB.",
            cancellationToken);
    }

    private async Task<StoredLibraryFile> SaveValidatedAsync(
        Guid userId,
        IFormFile file,
        IReadOnlyDictionary<string, string> allowedTypes,
        long maxSizeBytes,
        string sizeError,
        CancellationToken cancellationToken)
    {
        if (file.Length is <= 0 || file.Length > maxSizeBytes)
        {
            throw new LibraryFileValidationException(sizeError);
        }

        if (string.IsNullOrWhiteSpace(file.FileName))
        {
            throw new LibraryFileValidationException("A filename is required.");
        }

        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (!allowedTypes.TryGetValue(extension, out var expectedContentType))
        {
            throw new LibraryFileValidationException("This file type is not supported.");
        }
        if (!string.Equals(file.ContentType, expectedContentType, StringComparison.OrdinalIgnoreCase))
        {
            throw new LibraryFileValidationException("The file extension and content type do not match.");
        }

        var userDirectory = GetUserDirectory(userId);
        Directory.CreateDirectory(userDirectory);
        var storedFileName = $"{Guid.NewGuid():N}{extension}";
        var destinationPath = Path.Combine(userDirectory, storedFileName);
        var saved = false;

        try
        {
            await using (var source = file.OpenReadStream())
            await using (var destination = new FileStream(
                destinationPath,
                FileMode.CreateNew,
                FileAccess.Write,
                FileShare.None,
                81920,
                FileOptions.Asynchronous | FileOptions.SequentialScan))
            {
                await source.CopyToAsync(destination, cancellationToken);
                if (destination.Length is <= 0 || destination.Length > maxSizeBytes)
                {
                    throw new LibraryFileValidationException(sizeError);
                }
            }

            await ValidateSignatureAsync(destinationPath, extension, cancellationToken);
            saved = true;
            return new StoredLibraryFile(
                SanitizeOriginalFileName(file.FileName, extension),
                storedFileName,
                expectedContentType,
                new FileInfo(destinationPath).Length);
        }
        finally
        {
            if (!saved && File.Exists(destinationPath))
            {
                File.Delete(destinationPath);
            }
        }
    }

    public Stream OpenRead(Guid userId, string storedFileName)
    {
        var path = GetStoredFilePath(userId, storedFileName);
        return new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, FileOptions.Asynchronous);
    }

    public Task DeleteAsync(Guid userId, string storedFileName, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var path = GetStoredFilePath(userId, storedFileName);
        if (!File.Exists(path))
        {
            _logger.LogWarning("A library material's private file was already missing for user {UserId}.", userId);
            return Task.CompletedTask;
        }

        File.Delete(path);
        return Task.CompletedTask;
    }

    private string GetUserDirectory(Guid userId) =>
        Path.Combine(_rootPath, userId.ToString("N"));

    private string GetStoredFilePath(Guid userId, string storedFileName)
    {
        if (storedFileName.Length is < 34 or > 37 ||
            !Guid.TryParseExact(Path.GetFileNameWithoutExtension(storedFileName), "N", out _) ||
            !AllowedTypes.ContainsKey(Path.GetExtension(storedFileName)))
        {
            throw new InvalidOperationException("The stored library file identifier is invalid.");
        }

        return Path.Combine(GetUserDirectory(userId), storedFileName);
    }

    private static string SanitizeOriginalFileName(string originalName, string extension)
    {
        var name = Path.GetFileName(originalName.Replace('\\', '/'));
        var safeName = new string(name.Select(character =>
            char.IsControl(character) ? '_' : character).ToArray()).Trim();
        if (string.IsNullOrWhiteSpace(safeName))
        {
            safeName = $"material{extension}";
        }
        return safeName.Length <= 255 ? safeName : safeName[..255];
    }

    private static async Task ValidateSignatureAsync(
        string path,
        string extension,
        CancellationToken cancellationToken)
    {
        switch (extension)
        {
            case ".pdf":
                await RequirePrefixAsync(path, "%PDF-"u8.ToArray(), cancellationToken);
                return;
            case ".jpg":
            case ".jpeg":
                await RequirePrefixAsync(path, [0xff, 0xd8, 0xff], cancellationToken);
                return;
            case ".png":
                await RequirePrefixAsync(path, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], cancellationToken);
                return;
            case ".webp":
                await RequireWebpSignatureAsync(path, cancellationToken);
                return;
            case ".docx":
                ValidateOfficeArchive(path, "word/document.xml");
                return;
            case ".pptx":
                ValidateOfficeArchive(path, "ppt/presentation.xml");
                return;
            case ".txt":
                await ValidateTextAsync(path, cancellationToken);
                return;
            default:
                throw new LibraryFileValidationException("This file type is not supported.");
        }
    }

    private static async Task RequirePrefixAsync(
        string path,
        byte[] expectedPrefix,
        CancellationToken cancellationToken)
    {
        var actualPrefix = new byte[expectedPrefix.Length];
        await using var stream = File.OpenRead(path);
        var bytesRead = await stream.ReadAsync(actualPrefix, cancellationToken);
        if (bytesRead != expectedPrefix.Length || !actualPrefix.SequenceEqual(expectedPrefix))
        {
            throw new LibraryFileValidationException("The file contents do not match the selected file type.");
        }
    }

    private static async Task RequireWebpSignatureAsync(string path, CancellationToken cancellationToken)
    {
        var header = new byte[12];
        await using var stream = File.OpenRead(path);
        var bytesRead = await stream.ReadAsync(header, cancellationToken);
        if (bytesRead != header.Length ||
            !header.AsSpan(0, 4).SequenceEqual("RIFF"u8) ||
            !header.AsSpan(8, 4).SequenceEqual("WEBP"u8))
        {
            throw new LibraryFileValidationException("The file contents do not match the selected file type.");
        }
    }

    private static void ValidateOfficeArchive(string path, string requiredDocumentPath)
    {
        try
        {
            using var stream = File.OpenRead(path);
            using var archive = new ZipArchive(stream, ZipArchiveMode.Read);
            if (archive.Entries.Count is 0 or > MaxOfficeArchiveEntries ||
                archive.GetEntry("[Content_Types].xml") is null ||
                archive.GetEntry(requiredDocumentPath) is null ||
                archive.Entries.Any(entry => entry.FullName.EndsWith("vbaProject.bin", StringComparison.OrdinalIgnoreCase)))
            {
                throw new LibraryFileValidationException("The Office file is incomplete or exceeds the archive safety limits.");
            }

            var expandedBytes = 0L;
            foreach (var entry in archive.Entries)
            {
                if (entry.Length > MaxOfficeArchiveExpandedBytes - expandedBytes)
                {
                    throw new LibraryFileValidationException("The Office file is incomplete or exceeds the archive safety limits.");
                }
                expandedBytes += entry.Length;
            }
        }
        catch (InvalidDataException exception)
        {
            throw new LibraryFileValidationException($"The Office file is not a valid package: {exception.Message}");
        }
    }

    private static async Task ValidateTextAsync(string path, CancellationToken cancellationToken)
    {
        try
        {
            using var reader = new StreamReader(
                path,
                new UTF8Encoding(false, true),
                detectEncodingFromByteOrderMarks: true);
            var buffer = new char[4096];
            while (await reader.ReadAsync(buffer, cancellationToken) is > 0)
            {
            }
        }
        catch (DecoderFallbackException)
        {
            throw new LibraryFileValidationException("Text files must contain valid UTF-8 text.");
        }
    }
}

using System.Text;
using MELIO.Api.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Logging;
using Xunit;

namespace MELIO.Api.Tests;

public sealed class LibraryFileStorageTests
{
    [Fact]
    public async Task ValidTextFileIsStoredPrivatelyAndScopedToItsOwner()
    {
        var root = CreateTempRoot();
        try
        {
            var storage = CreateStorage(root);
            var ownerId = Guid.NewGuid();
            var otherId = Guid.NewGuid();
            var file = CreateFile("study-notes.txt", "text/plain", Encoding.UTF8.GetBytes("MELIO study notes"));

            var saved = await storage.SaveAsync(ownerId, file, CancellationToken.None);
            Assert.Equal("study-notes.txt", saved.OriginalFileName);
            Assert.Equal("text/plain", saved.ContentType);
            Assert.Equal(16, saved.SizeBytes);
            Assert.NotEqual("study-notes.txt", saved.StoredFileName);

            await using (var stream = storage.OpenRead(ownerId, saved.StoredFileName))
            using (var reader = new StreamReader(stream))
            {
                Assert.Equal("MELIO study notes", await reader.ReadToEndAsync());
            }

            Assert.Throws<FileNotFoundException>(() => storage.OpenRead(otherId, saved.StoredFileName));
            await storage.DeleteAsync(ownerId, saved.StoredFileName, CancellationToken.None);
            Assert.Throws<FileNotFoundException>(() => storage.OpenRead(ownerId, saved.StoredFileName));
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public async Task FileWithPdfExtensionButInvalidSignatureIsRejectedAndRemoved()
    {
        var root = CreateTempRoot();
        try
        {
            var storage = CreateStorage(root);
            var userId = Guid.NewGuid();
            var file = CreateFile("forged.pdf", "application/pdf", Encoding.UTF8.GetBytes("not a PDF"));

            await Assert.ThrowsAsync<LibraryFileValidationException>(
                () => storage.SaveAsync(userId, file, CancellationToken.None));

            var userDirectory = Path.Combine(root, "private-library", userId.ToString("N"));
            Assert.True(Directory.Exists(userDirectory));
            Assert.Empty(Directory.GetFiles(userDirectory));
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }

    private static LibraryFileStorage CreateStorage(string root)
    {
        var contentRoot = Path.Combine(root, "content");
        var webRoot = Path.Combine(contentRoot, "wwwroot");
        Directory.CreateDirectory(webRoot);
        var storageRoot = Path.Combine(root, "private-library");
        var environment = new TestWebHostEnvironment
        {
            ContentRootPath = contentRoot,
            WebRootPath = webRoot
        };
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["LibraryStorage:RootPath"] = storageRoot
            })
            .Build();
        using var loggerFactory = LoggerFactory.Create(_ => { });
        return new LibraryFileStorage(environment, configuration, loggerFactory.CreateLogger<LibraryFileStorage>());
    }

    private static FormFile CreateFile(string name, string contentType, byte[] bytes)
    {
        var file = new FormFile(new MemoryStream(bytes), 0, bytes.Length, "file", name)
        {
            Headers = new HeaderDictionary(),
            ContentType = contentType
        };
        return file;
    }

    private static string CreateTempRoot()
    {
        var path = Path.Combine(Path.GetTempPath(), $"melio-library-tests-{Guid.NewGuid():N}");
        Directory.CreateDirectory(path);
        return path;
    }

    private sealed class TestWebHostEnvironment : IWebHostEnvironment
    {
        public string ApplicationName { get; set; } = "MELIO.Api.Tests";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
        public string ContentRootPath { get; set; } = string.Empty;
        public string EnvironmentName { get; set; } = "Development";
        public string WebRootPath { get; set; } = string.Empty;
        public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
    }
}

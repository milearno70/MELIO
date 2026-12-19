namespace MELIO.Api.Services;

public sealed class LibraryFileValidationException(string message) : Exception(message);

public sealed class LibraryValidationException(string message) : Exception(message);

public sealed class LibraryConflictException(string message) : Exception(message);

using System.ComponentModel.DataAnnotations;

namespace MELIO.Api.DTOs;

/// <summary>Payload for creating a planner task.</summary>
public sealed record CreateTaskRequest
{
    [Required]
    [StringLength(120, MinimumLength = 1)]
    public required string Title { get; init; }

    [StringLength(500)]
    public string Description { get; init; } = string.Empty;

    [Required]
    [StringLength(60, MinimumLength = 1)]
    public required string Category { get; init; }

    [RegularExpression("^(low|medium|high)$")]
    public string Priority { get; init; } = "medium";

    public DateOnly? DueDate { get; init; }
}

/// <summary>Partial update payload. Any supplied field is updated.</summary>
public sealed record UpdateTaskRequest
{
    [StringLength(120, MinimumLength = 1)]
    public string? Title { get; init; }

    [StringLength(500)]
    public string? Description { get; init; }

    [StringLength(60, MinimumLength = 1)]
    public string? Category { get; init; }

    [RegularExpression("^(low|medium|high)$")]
    public string? Priority { get; init; }

    public DateOnly? DueDate { get; init; }

    public bool? IsCompleted { get; init; }
}

/// <summary>A planner task belonging to the authenticated user.</summary>
public sealed record TaskResponse(
    Guid Id,
    string Title,
    string Description,
    string Category,
    string Priority,
    DateOnly? DueDate,
    bool IsCompleted,
    DateTimeOffset CreatedAt);

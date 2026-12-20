using MELIO.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace MELIO.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<StudyNote> StudyNotes => Set<StudyNote>();
    public DbSet<UserPetState> UserPetStates => Set<UserPetState>();
    public DbSet<UserPreference> UserPreferences => Set<UserPreference>();
    public DbSet<TaskItem> Tasks => Set<TaskItem>();
    public DbSet<StudySession> StudySessions => Set<StudySession>();
    public DbSet<LibraryMaterial> LibraryMaterials => Set<LibraryMaterial>();
    public DbSet<LibraryCollection> LibraryCollections => Set<LibraryCollection>();
    public DbSet<LibraryTag> LibraryTags => Set<LibraryTag>();
    public DbSet<LibraryMaterialTag> LibraryMaterialTags => Set<LibraryMaterialTag>();
    public DbSet<LibraryReaderAnnotation> LibraryReaderAnnotations => Set<LibraryReaderAnnotation>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {

        var note = modelBuilder.Entity<StudyNote>();
        note.HasKey(entity => entity.Id);
        note.Property(entity => entity.Title).IsRequired().HasMaxLength(100);
        note.Property(entity => entity.Subject).IsRequired().HasMaxLength(40);
        note.Property(entity => entity.Content).IsRequired().HasMaxLength(10000);
        note.Property(entity => entity.TagsJson).IsRequired().HasMaxLength(4000);
        note.Property(entity => entity.CreatedAt).IsRequired();
        note.Property(entity => entity.UpdatedAt).IsRequired();
        note.HasOne<User>().WithMany().HasForeignKey(entity => entity.UserId).OnDelete(DeleteBehavior.Cascade);
        note.HasIndex(entity => new { entity.UserId, entity.IsPinned, entity.UpdatedAt });

        var petState = modelBuilder.Entity<UserPetState>();
        petState.HasKey(entity => entity.UserId);
        petState.Property(entity => entity.AdoptionDeferred).IsRequired().HasDefaultValue(false);
        petState.Property(entity => entity.StateJson).IsRequired().HasMaxLength(30000);
        petState.Property(entity => entity.UpdatedAt).IsRequired();
        petState.HasOne<User>().WithMany().HasForeignKey(entity => entity.UserId).OnDelete(DeleteBehavior.Cascade);

        var preference = modelBuilder.Entity<UserPreference>();
        preference.HasKey(entity => entity.UserId);
        preference.Property(entity => entity.ProfileJson).IsRequired().HasMaxLength(1000);
        preference.Property(entity => entity.AppearanceJson).IsRequired().HasMaxLength(2000);
        preference.Property(entity => entity.NotificationsJson).IsRequired().HasMaxLength(2000);
        preference.Property(entity => entity.UpdatedAt).IsRequired();
        preference.HasOne<User>().WithMany().HasForeignKey(entity => entity.UserId).OnDelete(DeleteBehavior.Cascade);

        var user = modelBuilder.Entity<User>();
        user.HasKey(entity => entity.Id);
        user.Property(entity => entity.Name).IsRequired().HasMaxLength(100);
        user.Property(entity => entity.Email).IsRequired().HasMaxLength(254).UseCollation("SQL_Latin1_General_CP1_CI_AS");
        user.HasIndex(entity => entity.Email).IsUnique();
        user.Property(entity => entity.PasswordHash).IsRequired();
        user.Property(entity => entity.CreatedAt).IsRequired();
        user.Property(entity => entity.DailyStudyGoalMinutes).IsRequired().HasDefaultValue(120);
        user.Property(entity => entity.LibraryCollectionsInitialized).IsRequired().HasDefaultValue(false);

        var task = modelBuilder.Entity<TaskItem>();
        task.HasKey(entity => entity.Id);
        task.Property(entity => entity.Title).IsRequired().HasMaxLength(120);
        task.Property(entity => entity.Category).IsRequired().HasMaxLength(60);
        task.Property(entity => entity.Description).IsRequired().HasMaxLength(500);
        task.Property(entity => entity.Priority).IsRequired().HasMaxLength(10);
        task.Property(entity => entity.DueDate);
        task.Property(entity => entity.CreatedAt).IsRequired();
        task.HasOne<User>()
            .WithMany()
            .HasForeignKey(entity => entity.UserId)
            .OnDelete(DeleteBehavior.Cascade);
        task.HasIndex(entity => new { entity.UserId, entity.CreatedAt });

        var studySession = modelBuilder.Entity<StudySession>();
        studySession.HasKey(entity => entity.Id);
        studySession.Property(entity => entity.Id).ValueGeneratedNever();
        studySession.Property(entity => entity.Type).HasConversion<string>().HasMaxLength(20).IsRequired();
        studySession.Property(entity => entity.Subject).IsRequired().HasMaxLength(80);
        studySession.Property(entity => entity.TaskTitle).HasMaxLength(120);
        studySession.Property(entity => entity.TaskCategory).HasMaxLength(60);
        studySession.Property(entity => entity.FocusNotes).HasMaxLength(2000);
        studySession.Property(entity => entity.DistractionNotes).HasMaxLength(2000);
        studySession.Property(entity => entity.StartedAt).IsRequired();
        studySession.Property(entity => entity.EndedAt).IsRequired();
        studySession.Property(entity => entity.ServerVerified).IsRequired().HasDefaultValue(false);
        studySession.Property(entity => entity.PausedAt);
        studySession.Property(entity => entity.PausedSeconds).IsRequired().HasDefaultValue(0);
        studySession.HasOne<User>()
            .WithMany()
            .HasForeignKey(entity => entity.UserId)
            .OnDelete(DeleteBehavior.Cascade);
        studySession.HasIndex(entity => new { entity.UserId, entity.StartedAt });
        studySession.HasIndex(entity => new { entity.UserId, entity.TaskId });

        var collection = modelBuilder.Entity<LibraryCollection>();
        collection.HasKey(entity => entity.Id);
        collection.HasAlternateKey(entity => new { entity.UserId, entity.Id });
        collection.Property(entity => entity.Name).IsRequired().HasMaxLength(100);
        collection.Property(entity => entity.NormalizedName).IsRequired().HasMaxLength(100);
        collection.Property(entity => entity.CreatedAt).IsRequired();
        collection.HasIndex(entity => new { entity.UserId, entity.NormalizedName }).IsUnique();
        collection.HasOne<User>()
            .WithMany()
            .HasForeignKey(entity => entity.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        var material = modelBuilder.Entity<LibraryMaterial>();
        material.HasKey(entity => entity.Id);
        material.HasAlternateKey(entity => new { entity.UserId, entity.Id });
        material.Property(entity => entity.Title).IsRequired().HasMaxLength(200);
        material.Property(entity => entity.Author).HasMaxLength(160);
        material.Property(entity => entity.Description).IsRequired().HasMaxLength(2000);
        material.Property(entity => entity.Category).IsRequired().HasMaxLength(60);
        material.Property(entity => entity.Status).HasConversion<string>().HasMaxLength(20).IsRequired();
        material.Property(entity => entity.OriginalFileName).HasMaxLength(255);
        material.Property(entity => entity.StoredFileName).HasMaxLength(64);
        material.Property(entity => entity.ContentType).HasMaxLength(128);
        material.Property(entity => entity.CoverType)
            .HasConversion<string>()
            .HasMaxLength(20)
            .HasDefaultValue(LibraryCoverType.Default)
            .IsRequired();
        material.Property(entity => entity.CoverTemplateId).HasMaxLength(80);
        material.Property(entity => entity.CoverStoredFileName).HasMaxLength(64);
        material.Property(entity => entity.CoverContentType).HasMaxLength(128);
        material.Property(entity => entity.LastReadPage);
        material.Property(entity => entity.TotalPages);
        material.Property(entity => entity.LastOpenedAt);
        material.Property(entity => entity.LegacyId).HasMaxLength(100);
        material.Property(entity => entity.CreatedAt).IsRequired();
        material.Property(entity => entity.UpdatedAt).IsRequired();
        material.ToTable(table => table.HasCheckConstraint(
            "CK_LibraryMaterials_ProgressPercent",
            "[ProgressPercent] >= 0 AND [ProgressPercent] <= 100"));
        material.HasIndex(entity => new { entity.UserId, entity.CreatedAt });
        material.HasIndex(entity => new { entity.UserId, entity.LegacyId })
            .IsUnique()
            .HasFilter("[LegacyId] IS NOT NULL");
        material.HasOne<User>()
            .WithMany()
            .HasForeignKey(entity => entity.UserId)
            .OnDelete(DeleteBehavior.Cascade);
        material.HasOne<LibraryCollection>()
            .WithMany()
            .HasForeignKey(entity => new { entity.UserId, entity.CollectionId })
            .HasPrincipalKey(entity => new { entity.UserId, entity.Id })
            .OnDelete(DeleteBehavior.NoAction);

        var tag = modelBuilder.Entity<LibraryTag>();
        tag.HasKey(entity => entity.Id);
        tag.HasAlternateKey(entity => new { entity.UserId, entity.Id });
        tag.Property(entity => entity.Name).IsRequired().HasMaxLength(50);
        tag.Property(entity => entity.NormalizedName).IsRequired().HasMaxLength(50);
        tag.HasIndex(entity => new { entity.UserId, entity.NormalizedName }).IsUnique();
        tag.HasOne<User>()
            .WithMany()
            .HasForeignKey(entity => entity.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        var materialTag = modelBuilder.Entity<LibraryMaterialTag>();
        materialTag.HasKey(entity => new { entity.UserId, entity.MaterialId, entity.TagId });
        materialTag.HasOne<LibraryMaterial>()
            .WithMany()
            .HasForeignKey(entity => new { entity.UserId, entity.MaterialId })
            .HasPrincipalKey(entity => new { entity.UserId, entity.Id })
            .OnDelete(DeleteBehavior.Cascade);
        materialTag.HasOne<LibraryTag>()
            .WithMany()
            .HasForeignKey(entity => new { entity.UserId, entity.TagId })
            .HasPrincipalKey(entity => new { entity.UserId, entity.Id })
            .OnDelete(DeleteBehavior.NoAction);

        var readerAnnotation = modelBuilder.Entity<LibraryReaderAnnotation>();
        readerAnnotation.HasKey(entity => entity.Id);
        readerAnnotation.Property(entity => entity.Kind)
            .HasConversion<string>()
            .HasMaxLength(20)
            .IsRequired();
        readerAnnotation.Property(entity => entity.Text).HasMaxLength(2000);
        readerAnnotation.Property(entity => entity.BoundsJson).HasMaxLength(4000);
        readerAnnotation.Property(entity => entity.CreatedAt).IsRequired();
        readerAnnotation.Property(entity => entity.UpdatedAt).IsRequired();
        readerAnnotation.ToTable(table => table.HasCheckConstraint(
            "CK_LibraryReaderAnnotations_PageNumber",
            "[PageNumber] > 0"));
        readerAnnotation.HasIndex(entity => new { entity.UserId, entity.MaterialId, entity.PageNumber });
        readerAnnotation.HasOne<LibraryMaterial>()
            .WithMany()
            .HasForeignKey(entity => new { entity.UserId, entity.MaterialId })
            .HasPrincipalKey(entity => new { entity.UserId, entity.Id })
            .OnDelete(DeleteBehavior.Cascade);
    }
}

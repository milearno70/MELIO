using MELIO.Api.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MELIO.Api.Data.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261219120000_AddAccountWorkspaceData")]
public partial class AddAccountWorkspaceData : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "StudyNotes",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                Title = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                Subject = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                Content = table.Column<string>(type: "nvarchar(max)", maxLength: 10000, nullable: false),
                TagsJson = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                IsPinned = table.Column<bool>(type: "bit", nullable: false),
                CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_StudyNotes", x => x.Id);
                table.ForeignKey("FK_StudyNotes_Users_UserId", x => x.UserId, "Users", "Id", onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "UserPetStates",
            columns: table => new
            {
                UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                AdoptionDeferred = table.Column<bool>(type: "bit", nullable: false, defaultValue: false),
                StateJson = table.Column<string>(type: "nvarchar(max)", maxLength: 30000, nullable: false),
                UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_UserPetStates", x => x.UserId);
                table.ForeignKey("FK_UserPetStates_Users_UserId", x => x.UserId, "Users", "Id", onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "UserPreferences",
            columns: table => new
            {
                UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                ProfileJson = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                AppearanceJson = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                NotificationsJson = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_UserPreferences", x => x.UserId);
                table.ForeignKey("FK_UserPreferences_Users_UserId", x => x.UserId, "Users", "Id", onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_StudyNotes_UserId_IsPinned_UpdatedAt",
            table: "StudyNotes",
            columns: new[] { "UserId", "IsPinned", "UpdatedAt" });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "StudyNotes");
        migrationBuilder.DropTable(name: "UserPetStates");
        migrationBuilder.DropTable(name: "UserPreferences");
    }
}

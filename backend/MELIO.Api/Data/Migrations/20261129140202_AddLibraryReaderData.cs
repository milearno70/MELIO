using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MELIO.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddLibraryReaderData : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "LastReadPage",
                table: "LibraryMaterials",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "TotalPages",
                table: "LibraryMaterials",
                type: "int",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "LibraryReaderAnnotations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    MaterialId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Kind = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    PageNumber = table.Column<int>(type: "int", nullable: false),
                    Text = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    BoundsJson = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LibraryReaderAnnotations", x => x.Id);
                    table.CheckConstraint("CK_LibraryReaderAnnotations_PageNumber", "[PageNumber] > 0");
                    table.ForeignKey(
                        name: "FK_LibraryReaderAnnotations_LibraryMaterials_UserId_MaterialId",
                        columns: x => new { x.UserId, x.MaterialId },
                        principalTable: "LibraryMaterials",
                        principalColumns: new[] { "UserId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_LibraryReaderAnnotations_UserId_MaterialId_PageNumber",
                table: "LibraryReaderAnnotations",
                columns: new[] { "UserId", "MaterialId", "PageNumber" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "LibraryReaderAnnotations");

            migrationBuilder.DropColumn(
                name: "LastReadPage",
                table: "LibraryMaterials");

            migrationBuilder.DropColumn(
                name: "TotalPages",
                table: "LibraryMaterials");
        }
    }
}

using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MELIO.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddLibraryMaterialCovers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CoverContentType",
                table: "LibraryMaterials",
                type: "nvarchar(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CoverStoredFileName",
                table: "LibraryMaterials",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CoverTemplateId",
                table: "LibraryMaterials",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CoverType",
                table: "LibraryMaterials",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Default");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CoverContentType",
                table: "LibraryMaterials");

            migrationBuilder.DropColumn(
                name: "CoverStoredFileName",
                table: "LibraryMaterials");

            migrationBuilder.DropColumn(
                name: "CoverTemplateId",
                table: "LibraryMaterials");

            migrationBuilder.DropColumn(
                name: "CoverType",
                table: "LibraryMaterials");
        }
    }
}

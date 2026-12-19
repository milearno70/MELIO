using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MELIO.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddLibraryMaterialLastOpenedAt : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "LastOpenedAt",
                table: "LibraryMaterials",
                type: "datetimeoffset",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "LastOpenedAt",
                table: "LibraryMaterials");
        }
    }
}

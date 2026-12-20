using MELIO.Api.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MELIO.Api.Data.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261220180000_AddServerTimedStudySessions")]
public partial class AddServerTimedStudySessions : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "ServerVerified", table: "StudySessions",
            type: "bit", nullable: false, defaultValue: false);
        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "PausedAt", table: "StudySessions",
            type: "datetimeoffset", nullable: true);
        migrationBuilder.AddColumn<int>(
            name: "PausedSeconds", table: "StudySessions",
            type: "int", nullable: false, defaultValue: 0);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "ServerVerified", table: "StudySessions");
        migrationBuilder.DropColumn(name: "PausedAt", table: "StudySessions");
        migrationBuilder.DropColumn(name: "PausedSeconds", table: "StudySessions");
    }
}

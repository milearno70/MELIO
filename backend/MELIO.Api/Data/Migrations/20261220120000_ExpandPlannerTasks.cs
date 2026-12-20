using MELIO.Api.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MELIO.Api.Data.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261220120000_ExpandPlannerTasks")]
public partial class ExpandPlannerTasks : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "Description",
            table: "Tasks",
            type: "nvarchar(500)",
            maxLength: 500,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "Priority",
            table: "Tasks",
            type: "nvarchar(10)",
            maxLength: 10,
            nullable: true);

        migrationBuilder.AddColumn<DateTime>(
            name: "DueDate",
            table: "Tasks",
            type: "date",
            nullable: true);

        migrationBuilder.Sql("UPDATE [Tasks] SET [Description] = N'', [Priority] = N'medium' WHERE [Description] IS NULL OR [Priority] IS NULL;");

        migrationBuilder.AlterColumn<string>(
            name: "Description",
            table: "Tasks",
            type: "nvarchar(500)",
            maxLength: 500,
            nullable: false,
            oldClrType: typeof(string),
            oldType: "nvarchar(500)",
            oldMaxLength: 500,
            oldNullable: true);

        migrationBuilder.AlterColumn<string>(
            name: "Priority",
            table: "Tasks",
            type: "nvarchar(10)",
            maxLength: 10,
            nullable: false,
            oldClrType: typeof(string),
            oldType: "nvarchar(10)",
            oldMaxLength: 10,
            oldNullable: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "Description", table: "Tasks");
        migrationBuilder.DropColumn(name: "Priority", table: "Tasks");
        migrationBuilder.DropColumn(name: "DueDate", table: "Tasks");
    }
}

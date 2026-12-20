/*
  MELIO planner task extension.
  Apply after the core Tasks table exists. Safe to re-run.
  EF migration ID: 20261220120000_ExpandPlannerTasks
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.Tasks', N'U') IS NULL
    THROW 51000, 'The dbo.Tasks table must exist before applying this migration.', 1;

IF COL_LENGTH(N'dbo.Tasks', N'Description') IS NULL
    ALTER TABLE dbo.Tasks ADD Description nvarchar(500) NULL;

IF COL_LENGTH(N'dbo.Tasks', N'Priority') IS NULL
    ALTER TABLE dbo.Tasks ADD Priority nvarchar(10) NULL;

IF COL_LENGTH(N'dbo.Tasks', N'DueDate') IS NULL
    ALTER TABLE dbo.Tasks ADD DueDate date NULL;

UPDATE dbo.Tasks
SET Description = COALESCE(Description, N''),
    Priority = COALESCE(Priority, N'medium')
WHERE Description IS NULL OR Priority IS NULL;

ALTER TABLE dbo.Tasks ALTER COLUMN Description nvarchar(500) NOT NULL;
ALTER TABLE dbo.Tasks ALTER COLUMN Priority nvarchar(10) NOT NULL;

IF OBJECT_ID(N'dbo.__EFMigrationsHistory', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.__EFMigrationsHistory
    (
        MigrationId nvarchar(150) NOT NULL CONSTRAINT PK___EFMigrationsHistory PRIMARY KEY,
        ProductVersion nvarchar(32) NOT NULL
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory
               WHERE MigrationId = N'20261220120000_ExpandPlannerTasks')
BEGIN
    INSERT INTO dbo.__EFMigrationsHistory (MigrationId, ProductVersion)
    VALUES (N'20261220120000_ExpandPlannerTasks', N'10.0.13');
END;

COMMIT TRANSACTION;

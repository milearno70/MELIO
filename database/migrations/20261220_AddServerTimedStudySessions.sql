/*
  Server-authoritative Pomodoro session lifecycle.
  Existing client-submitted historical sessions remain unverified and cannot grant pet XP.
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF COL_LENGTH(N'dbo.StudySessions', N'ServerVerified') IS NULL
    ALTER TABLE dbo.StudySessions ADD ServerVerified bit NOT NULL
        CONSTRAINT DF_StudySessions_ServerVerified DEFAULT (0);
IF COL_LENGTH(N'dbo.StudySessions', N'PausedAt') IS NULL
    ALTER TABLE dbo.StudySessions ADD PausedAt datetimeoffset NULL;
IF COL_LENGTH(N'dbo.StudySessions', N'PausedSeconds') IS NULL
    ALTER TABLE dbo.StudySessions ADD PausedSeconds int NOT NULL
        CONSTRAINT DF_StudySessions_PausedSeconds DEFAULT (0);

IF OBJECT_ID(N'dbo.__EFMigrationsHistory', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.__EFMigrationsHistory
    (
        MigrationId nvarchar(150) NOT NULL CONSTRAINT PK___EFMigrationsHistory PRIMARY KEY,
        ProductVersion nvarchar(32) NOT NULL
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory
               WHERE MigrationId = N'20261220180000_AddServerTimedStudySessions')
    INSERT INTO dbo.__EFMigrationsHistory (MigrationId, ProductVersion)
    VALUES (N'20261220180000_AddServerTimedStudySessions', N'10.0.13');

COMMIT TRANSACTION;

/*
  MELIO account workspace persistence migration.
  Apply this script to the existing MELIO SQL Server database after the core
  Users table has been created. Safe to re-run: each table is guarded by OBJECT_ID.
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.StudyNotes', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.StudyNotes
    (
        Id uniqueidentifier NOT NULL CONSTRAINT PK_StudyNotes PRIMARY KEY,
        UserId uniqueidentifier NOT NULL,
        Title nvarchar(100) NOT NULL,
        Subject nvarchar(40) NOT NULL,
        Content nvarchar(max) NOT NULL,
        TagsJson nvarchar(4000) NOT NULL CONSTRAINT DF_StudyNotes_TagsJson DEFAULT N'[]',
        IsPinned bit NOT NULL CONSTRAINT DF_StudyNotes_IsPinned DEFAULT 0,
        CreatedAt datetimeoffset NOT NULL,
        UpdatedAt datetimeoffset NOT NULL,
        CONSTRAINT FK_StudyNotes_Users_UserId FOREIGN KEY (UserId)
            REFERENCES dbo.Users(Id) ON DELETE CASCADE
    );
    CREATE INDEX IX_StudyNotes_UserId_IsPinned_UpdatedAt
        ON dbo.StudyNotes(UserId, IsPinned, UpdatedAt DESC);
END;

IF OBJECT_ID(N'dbo.UserPetStates', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.UserPetStates
    (
        UserId uniqueidentifier NOT NULL CONSTRAINT PK_UserPetStates PRIMARY KEY,
        AdoptionDeferred bit NOT NULL CONSTRAINT DF_UserPetStates_AdoptionDeferred DEFAULT 0,
        StateJson nvarchar(max) NOT NULL CONSTRAINT DF_UserPetStates_StateJson DEFAULT N'{}',
        UpdatedAt datetimeoffset NOT NULL,
        CONSTRAINT FK_UserPetStates_Users_UserId FOREIGN KEY (UserId)
            REFERENCES dbo.Users(Id) ON DELETE CASCADE
    );
END
ELSE IF COL_LENGTH(N'dbo.UserPetStates', N'AdoptionDeferred') IS NULL
BEGIN
    ALTER TABLE dbo.UserPetStates ADD AdoptionDeferred bit NOT NULL
        CONSTRAINT DF_UserPetStates_AdoptionDeferred DEFAULT 0;
END;

IF OBJECT_ID(N'dbo.UserPreferences', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.UserPreferences
    (
        UserId uniqueidentifier NOT NULL CONSTRAINT PK_UserPreferences PRIMARY KEY,
        ProfileJson nvarchar(1000) NOT NULL CONSTRAINT DF_UserPreferences_ProfileJson DEFAULT N'{}',
        AppearanceJson nvarchar(2000) NOT NULL CONSTRAINT DF_UserPreferences_AppearanceJson DEFAULT N'{"theme":"paper","textSize":"standard","reduceMotion":false}',
        NotificationsJson nvarchar(2000) NOT NULL CONSTRAINT DF_UserPreferences_NotificationsJson DEFAULT N'{"taskReminders":true,"studyNudges":true,"rewardUpdates":true}',
        UpdatedAt datetimeoffset NOT NULL,
        CONSTRAINT FK_UserPreferences_Users_UserId FOREIGN KEY (UserId)
            REFERENCES dbo.Users(Id) ON DELETE CASCADE
    );
END
ELSE IF COL_LENGTH(N'dbo.UserPreferences', N'ProfileJson') IS NULL
BEGIN
    ALTER TABLE dbo.UserPreferences ADD ProfileJson nvarchar(1000) NOT NULL
        CONSTRAINT DF_UserPreferences_ProfileJson DEFAULT N'{}';
END;

IF OBJECT_ID(N'dbo.__EFMigrationsHistory', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.__EFMigrationsHistory
    (
        MigrationId nvarchar(150) NOT NULL CONSTRAINT PK___EFMigrationsHistory PRIMARY KEY,
        ProductVersion nvarchar(32) NOT NULL
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory
               WHERE MigrationId = N'20261219120000_AddAccountWorkspaceData')
BEGIN
    INSERT INTO dbo.__EFMigrationsHistory (MigrationId, ProductVersion)
    VALUES (N'20261219120000_AddAccountWorkspaceData', N'10.0.13');
END;

COMMIT TRANSACTION;

# MELIO

MELIO is a student study workspace built with a static HTML/CSS/Vanilla JavaScript frontend and an ASP.NET Core 10 Web API backed by SQL Server and Entity Framework Core.

## Current application modules

- Account registration, login, JWT authentication, and authenticated profile lookup.
- Dashboard and task CRUD.
- Pomodoro timer, study-session recording, daily study goals, and activity summaries.
- Personal library with collections, tags, reading status, favorites, file uploads, covers, reader progress, and annotations.
- Notes, study buddy/pet state and adoption preference, profile display name, appearance, and notification preferences are persisted through authenticated SQL Server APIs and synchronized across devices.

## Requirements

- .NET SDK 10.0
- SQL Server 2022 or a compatible SQL Server instance
- Node.js 22+ (for JavaScript syntax checks only; the frontend has no build step)
- A modern browser

## Backend setup (Windows)

1. Create a database named `MELIO` in SQL Server. The existing core migrations create the original schema; the new workspace migration adds Notes, Pet state, and Preferences.
2. Configure the connection string with .NET user-secrets:

   ```powershell
   cd backend/MELIO.Api
   dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Server=localhost;Database=MELIO;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=True"
   dotnet user-secrets set "Jwt:Key" "<a-random-secret-at-least-32-bytes>"
   dotnet user-secrets set "Cors:AllowedOrigins:0" "http://localhost:5500"
   ```

3. Apply migrations and start the API. Use the EF migration command below (recommended):

   ```powershell
   dotnet tool install --global dotnet-ef --version 10.0.13
   dotnet ef database update
   dotnet run
   ```

The API uses SQL Server. Do not use SQLite connection strings with this project.

The command above applies the workspace-data migration too. If you prefer SSMS or `sqlcmd`, use the equivalent idempotent script below instead of running the new migration manually first (the script also registers its migration ID in `__EFMigrationsHistory`):

```powershell
sqlcmd -S localhost -d MELIO -E -b -i ../../database/migrations/20261219_AddAccountWorkspaceData.sql
```

If you use SSMS, open and execute `database/migrations/20261219_AddAccountWorkspaceData.sql` against the `MELIO` database. The script creates the Notes, Pet state, and Preferences tables and can be re-run safely. It assumes the existing core `dbo.Users` table and the existing MELIO schema are already present.

## Docker setup

For a containerized SQL Server, API, and frontend stack, see [docs/deployment.md](docs/deployment.md):

```bash
cp .env.example .env
# Set Jwt__Key and MSSQL_SA_PASSWORD in .env
docker compose up --build -d
curl http://localhost:5500/api/health
```

The Compose default uses SQL Server Developer edition for development and testing only. Production requires a properly licensed SQL Server edition and HTTPS termination at a trusted reverse proxy or Cloudflare Tunnel.

## Frontend setup

Serve the `frontend` directory from a local static web server. The default local API URL is `https://localhost:7259`; update `frontend/js/config.js` if your ASP.NET Core HTTPS launch URL differs. The configured frontend origin must match one of the API's `Cors:AllowedOrigins` entries.

## Build checks

GitHub Actions restores and builds the .NET 10 API, checks the EF Core model snapshot against migrations, runs API controller tests, validates Docker Compose configuration, and checks the syntax of all application JavaScript modules. These checks do not replace a live SQL Server deployment test or browser end-to-end test.

## Important release gaps

Before calling this production-ready, complete and verify:
- Expand automated API tests beyond Notes to cover authentication, task ownership, study sessions, Library upload/download, and cross-user isolation; add browser end-to-end tests.
- Configure the production domain, HTTPS termination, licensed SQL Server, secret management, monitoring, and off-host backups.
- Run the full stack against a real SQL Server instance and verify migrations, backup/restore, file persistence, and browser flows on a clean database and an existing database backup.
- Define password reset delivery and notification delivery; the current UI preferences are not a delivery service.

Never commit secrets, production JWT keys, database passwords, user data, or uploaded library files.

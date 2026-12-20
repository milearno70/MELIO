# MELIO

MELIO is a student study workspace built with a static HTML/CSS/Vanilla JavaScript frontend and an ASP.NET Core 10 Web API backed by SQL Server and Entity Framework Core.

## Application modules

- Account registration, login, JWT authentication, and authenticated profile lookup.
- Dashboard and a SQL Server-backed task planner with create, read, edit, complete, delete, category, priority, and due-date support.
- Pomodoro timer, study-session recording, daily study goals, and activity summaries.
- Personal library with collections, tags, reading status, favorites, file uploads, covers, reader progress, and annotations.
- Notes, study buddy/pet state, adoption preference, account profile, appearance, and reminder preferences.

## Requirements

- .NET SDK 10.0
- SQL Server 2022 or a compatible SQL Server instance
- Node.js 22+
- A modern browser
- Windows 10/11 x64 for the optional desktop installer

## Backend setup (Windows)

1. Create a database named `MELIO` in SQL Server.
2. Configure the connection string and JWT key with .NET user-secrets:

   ```powershell
   cd backend/MELIO.Api
   dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Server=localhost;Database=MELIO;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=True"
   dotnet user-secrets set "Jwt:Key" "<a-random-secret-at-least-32-bytes>"
   dotnet user-secrets set "Cors:AllowedOrigins:0" "http://localhost:4173"
   dotnet user-secrets set "Cors:AllowedOrigins:1" "http://127.0.0.1:4173"
   ```

3. Apply all EF Core migrations and start the API:

   ```powershell
   dotnet tool install --global dotnet-ef --version 10.0.13
   dotnet ef database update
   dotnet run
   ```

The API uses SQL Server. Do not use SQLite connection strings with this project.

For manual SSMS/sqlcmd deployment, apply the idempotent scripts in order after the original core schema exists:
- `database/migrations/20261219_AddAccountWorkspaceData.sql`
- `database/migrations/20261220_ExpandPlannerTasks.sql`
- `database/migrations/20261220_AddServerTimedStudySessions.sql`

Prefer `dotnet ef database update` for new installations so EF migration history remains aligned with the model.

## Docker deployment

For the containerized SQL Server, API, and frontend stack, see [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md):

```bash
cp .env.example .env
# Set Jwt__Key and MSSQL_SA_PASSWORD in .env
docker compose up --build -d
curl http://localhost:5500/api/health
```

The Compose default uses SQL Server Developer edition for development and testing only. Production requires a properly licensed SQL Server edition and HTTPS termination at a trusted reverse proxy or Cloudflare Tunnel.

## Frontend development

Serve the `frontend` directory from a local static web server on `http://localhost:4173`. The default local API URL is `https://localhost:7259`; update `frontend/js/config.js` only if your ASP.NET Core HTTPS launch URL differs. The configured frontend origin must match one of the API's `Cors:AllowedOrigins` entries. Docker Compose serves the frontend and proxies the API on the same origin at `http://localhost:5500`.

## Windows desktop app

A lightweight Electron wrapper is available. It packages the existing frontend; the ASP.NET Core API and SQL Server remain separate services.

```powershell
npm install
$env:MELIO_API_BASE_URL = "https://localhost:7259"
npm run desktop:start
```

The desktop host serves the app from `http://127.0.0.1:5500`; configure that exact origin in the API CORS allow-list. To build the x64 NSIS installer:

```powershell
npm run desktop:build:win
```

See [desktop/README.md](desktop/README.md). GitHub Actions builds the Windows x64 installer, silently installs it on a Windows runner, launches the installed executable, and verifies its local frontend server. The artifact is unsigned; the workflow does not verify connection to a student's own deployed API.

## Automated checks

- API tests cover authentication, Tasks, Pet State, Preferences, Study Sessions, Library file-storage validation/ownership, and Notes. Most controller tests use EF Core InMemory, not SQL Server.
- Playwright launches Chromium and checks the planner's create/edit/complete/delete workflow. Its API is mocked, so this verifies the browser UI but not the full backend/database stack.
- GitHub Actions checks JavaScript syntax, .NET build, EF model snapshot drift, API tests, Docker/SQL Server smoke test, browser workflow, and Windows installer packaging.

## Known release gaps

- Legacy session imports still accept client-submitted timestamps, but are explicitly marked unverified and cannot grant pet XP. The Pomodoro UI now uses server-owned start/pause/resume/complete/skip endpoints; the server computes active elapsed time and only server-verified completed focus sessions contribute to Mochi progress.
- Library coverage can still be expanded for collections, custom covers, and file replacement. Full-stack tests now cover upload/download, metadata, progress, annotations, and cross-account isolation.
- Full-stack browser coverage currently focuses on Tasks, Pomodoro, Library, and pet rewards; Notes, pet care actions, and Settings need additional end-to-end scenarios.
- Password reset email delivery and reminder notification delivery are not implemented.
- Production requires a real domain, TLS, managed secrets, licensed SQL Server, monitoring, and off-host backups.

Never commit secrets, production JWT keys, database passwords, user data, or uploaded library files.

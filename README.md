# MELIO

MELIO is a student study workspace with a static HTML/CSS/Vanilla JavaScript frontend, an ASP.NET Core 10 Web API, Entity Framework Core, and SQL Server.

## Application modules

- Registration, login, JWT authentication, and account profile.
- SQL Server-backed dashboard and task planner with create, view, edit, complete, and delete.
- Pomodoro timer, server-recorded study sessions, daily goals, and activity summaries.
- Personal library with collections, tags, reading status, favorites, file uploads, covers, reader progress, and annotations.
- Notes, Mochi study companion, adoption preference, profile, appearance, and reminder preferences.

## Requirements

- .NET SDK 10
- SQL Server 2022 or compatible SQL Server
- Node.js 22+
- Modern browser
- Windows 10/11 x64 for optional desktop wrapper

## Backend setup (Windows)

1. Create a database named `MELIO` in SQL Server.
2. Configure connection and JWT secrets with .NET user-secrets:

   ```powershell
   cd backend/MELIO.Api
   dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Server=localhost;Database=MELIO;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=True"
   dotnet user-secrets set "Jwt:Key" "<a-random-secret-at-least-32-bytes>"
   dotnet user-secrets set "Cors:AllowedOrigins:0" "http://localhost:4173"
   dotnet user-secrets set "Cors:AllowedOrigins:1" "http://127.0.0.1:4173"
   ```

3. Apply migrations and start the API:

   ```powershell
   dotnet tool install --global dotnet-ef --version 10.0.13
   dotnet ef database update
   dotnet run
   ```

The API uses SQL Server; do not configure SQLite. For manual SQL deployment, use the ordered scripts in `database/migrations`. Prefer EF migrations so `__EFMigrationsHistory` stays aligned.

## Docker deployment

See [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md).

```bash
cp .env.example .env
# Set unique Jwt__Key and MSSQL_SA_PASSWORD values in .env
docker compose up --build -d
curl --fail http://localhost:5500/api/health
```

The Compose SQL Server Developer edition is for development/testing only. Production needs a properly licensed SQL Server edition, HTTPS, managed secrets, monitoring, and off-host backups.

## Frontend development

Serve `frontend` on `http://localhost:4173`. The default API URL is `https://localhost:7259`; change `frontend/js/config.js` only if your API launch URL differs. The origin must be included in the API CORS allow-list. Docker Compose serves frontend and API on `http://localhost:5500`.

## Windows desktop wrapper

The Electron wrapper packages the web frontend; ASP.NET Core API and SQL Server remain separate services.

```powershell
npm install
$env:MELIO_API_BASE_URL = "https://localhost:7259"
npm run desktop:start
npm run desktop:build:win
```

See [desktop/README.md](desktop/README.md). Windows CI built the unsigned x64 installer, silently installed it, launched it, and verified the local frontend server. The smoke test does not verify connectivity to your own deployed API or your personal Windows PC.

## Automated verification

Latest branch CI: [run #193 — all four jobs passed](https://github.com/milearno70/MELIO/actions/runs/50665252737).

- .NET 10 restore/build, EF model snapshot check, and 16 API tests.
- JavaScript syntax checks.
- Mocked Chromium UI workflows.
- Docker Compose deployment, SQL Server migrations/API smoke test, and four full-stack Chromium scenarios covering Tasks ownership/CRUD, Pomodoro server timer lifecycle, Library file/reader workflows and ownership, and Mochi anti-spoofing.
- Windows installer install/launch smoke test: [Windows run #19](https://github.com/milearno70/MELIO/actions/runs/50663777052).

See [docs/TEST_REPORT.md](docs/TEST_REPORT.md) for scope and evidence.

## Known release limitations

- Legacy study-session imports remain available for compatibility but are marked unverified and cannot grant Mochi XP. Pomodoro uses server-owned timer endpoints; elapsed time is verified, not human attention.
- Additional full-stack scenarios for Notes, pet-care actions, and Settings, plus Library collection/cover/file-replacement edge cases, are not yet covered.
- Password-reset email and actual reminder delivery require an external provider and a secure token/notification lifecycle; neither is implemented.
- A Windows runner has passed installation/launch, but target-PC installation and connection to a real deployed API require the deployment environment.
- Production domain/TLS, licensed SQL Server, managed secrets, monitoring, backups, and restore drills remain deployment responsibilities.

Never commit secrets, production JWT keys, database passwords, user data, or uploaded library files.

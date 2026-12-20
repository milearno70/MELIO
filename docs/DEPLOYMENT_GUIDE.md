# MELIO Deployment Guide

## Supported deployment targets

### Web deployment

Docker Compose runs:
- SQL Server 2022 Developer (development/testing only)
- EF Core migration bundle
- ASP.NET Core 10 Web API
- Nginx static frontend

### Windows desktop wrapper

An Electron shell packages the existing frontend and serves it from a loopback HTTP origin. It does not bundle the API, SQL Server, or secrets. See [desktop/README.md](../desktop/README.md). GitHub Actions builds an unsigned x64 NSIS installer, silently installs and launches it on a Windows runner, verifies the local frontend server, and uploads it as the `MELIO-Windows-x64` artifact. This CI smoke test does not verify the user's own API deployment.

## Requirements

- Docker Engine and Docker Compose plugin for the containerized stack
- A host capable of running SQL Server 2022 containers
- Windows 10/11 x64 and Node.js 22+ to build/run the desktop wrapper
- For production: licensed SQL Server, HTTPS domain/reverse proxy, managed secrets, monitoring, and off-host backups

## Local web deployment

1. Copy the example environment file:
   ```bash
   cp .env.example .env
   ```
2. Set strong unique values for `Jwt__Key` (at least 32 bytes) and `MSSQL_SA_PASSWORD` in `.env`. Do not commit `.env`.
3. Start services:
   ```bash
   docker compose up --build -d
   docker compose ps
   docker compose logs migrate
   curl --fail http://localhost:5500/api/health
   ```
4. Open `http://localhost:5500`.

## Local Windows desktop

1. Start the ASP.NET Core API over HTTPS and make sure it can connect to SQL Server. Trust the local ASP.NET Core development certificate on the Windows machine.
2. Add the desktop origin to API CORS:
   ```powershell
   dotnet user-secrets set "Cors:AllowedOrigins:0" "http://127.0.0.1:5500"
   ```
3. From the repository root, install dependencies and start the wrapper:
   ```powershell
   npm install
   $env:MELIO_API_BASE_URL = "https://localhost:7259"
   npm run desktop:start
   ```
4. To build the x64 installer:
   ```powershell
   npm run desktop:build:win
   ```

If the local API uses a different HTTPS URL, set `MELIO_API_BASE_URL`. If port 5500 is occupied, set `MELIO_DESKTOP_PORT` and add the corresponding `http://127.0.0.1:<port>` CORS origin.

## Database migrations

For a new database, apply all EF migrations:
```powershell
dotnet ef database update
```

The planner extension is migration `20261220120000_ExpandPlannerTasks`. The server-timed Pomodoro lifecycle is migration `20261220180000_AddServerTimedStudySessions`. Idempotent SQL Server scripts are provided at `database/migrations/20261220_ExpandPlannerTasks.sql` and `database/migrations/20261220_AddServerTimedStudySessions.sql`. Apply them after the original core schema and account-workspace migration exist. Prefer EF migrations or the migration bundle so `__EFMigrationsHistory` remains aligned.

## Stop and preserve data

```bash
docker compose down
```

Named SQL and Library volumes are preserved. Do not use `docker compose down -v` unless intentionally deleting all local database and uploaded-file data.

## Production notes

- Use `ASPNETCORE_ENVIRONMENT=Production`.
- Set the frontend origin to the exact HTTPS origin.
- Terminate TLS at a trusted reverse proxy or tunnel.
- Do not expose SQL Server or the API directly to the public internet.
- Configure licensed SQL Server, backups, restore drills, monitoring, and secret rotation.
- Reminder preferences are stored, but no email/push delivery provider is implemented.
- Password reset delivery is not implemented.
- The Electron desktop wrapper requires a reachable HTTPS API and matching CORS allow-list entry.

# MELIO Deployment Guide

## Current supported deployment
The repository currently provides a web deployment using Docker Compose:
- SQL Server 2022 Developer (development only)
- EF Core migration bundle
- ASP.NET Core 10 Web API
- Nginx static frontend

There is no standalone Windows desktop application or installer in the current repository.

## Requirements
- Docker Engine and Docker Compose plugin
- A host capable of running SQL Server 2022 containers
- For production: licensed SQL Server, real HTTPS domain/reverse proxy, managed secrets, monitoring, and off-host backups

## Local deployment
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

## Stop and preserve data
```bash
docker compose down
```
Named SQL and Library volumes are preserved. Do not use `docker compose down -v` unless intentionally deleting all local database and uploaded-file data.

## Production notes
- Use `ASPNETCORE_ENVIRONMENT=Production`.
- Set `MELIO_FRONTEND_ORIGIN` to the exact HTTPS origin.
- Terminate TLS at a trusted reverse proxy or tunnel.
- Do not expose SQL Server or the API directly to the public internet.
- Configure licensed SQL Server, backups, restore drills, monitoring, and secret rotation.
- Reminder preferences are stored, but no email/push delivery provider is implemented.
- Password reset delivery is not implemented.

For additional operational detail, backup/restore instructions, and migration notes, see `docs/deployment.md`.

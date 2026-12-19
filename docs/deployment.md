# MELIO Docker deployment

This Compose stack uses SQL Server 2022, the ASP.NET Core 10 API, and the static Vanilla JavaScript frontend served by Nginx. The frontend proxies `/api/*` to the API, so browser requests remain same-origin.

## Services and ports

| Service | Host port | Purpose |
|---|---:|---|
| frontend | 5500 | Nginx static frontend and same-origin API proxy |
| api | internal 5030 | ASP.NET Core 10 Web API |
| sqlserver | 127.0.0.1:1433 | SQL Server 2022 Developer |
| migrate | none | One-shot EF Core migration bundle |

## First run

1. Copy `.env.example` to `.env`.
2. Set `Jwt__Key` to a cryptographically random value of at least 32 bytes.
3. Set `MSSQL_SA_PASSWORD` to a strong SQL Server password (uppercase, lowercase, digits, symbols; at least 8 characters).
4. For local use, keep `ASPNETCORE_ENVIRONMENT=Development` (the Compose default) and `MELIO_FRONTEND_ORIGIN=http://localhost:5500`.
5. Start the stack:

```bash
docker compose up --build -d
docker compose ps
docker compose logs migrate
curl http://localhost:5500/api/health
```

Open [http://localhost:5500](http://localhost:5500).

## Production

For production, terminate TLS at a trusted reverse proxy or Cloudflare Tunnel, set:

- `ASPNETCORE_ENVIRONMENT=Production`
- `MELIO_FRONTEND_ORIGIN=https://your-real-domain.example`
- A strong unique `Jwt__Key` and `MSSQL_SA_PASSWORD`

Do not expose the API or SQL Server directly to the public internet. The SQL Server port is bound to loopback only; the API is internal to the Compose network. Configure the external proxy to forward HTTPS traffic to the frontend service.

The API validates that production CORS origins are HTTPS origins. The frontend container uses a same-origin API base URL and Nginx proxies API paths internally.

## Persistent data

- SQL Server data: named volume `melio-sql-data`.
- Uploaded Library files: named volume `melio-library-data`.
- SQL Server backups: copied to the host `backups/` directory by the backup script.

Volumes survive `docker compose down` and image rebuilds. **`docker compose down -v` deletes the database and uploaded files. Do not use it for normal updates.**

## Migrations

The `migrate` service builds and runs the EF Core migration bundle before the API starts. The API waits for SQL Server health and successful migration completion. If migration fails, the API does not start; inspect `docker compose logs migrate`.

The repository contains the core schema migrations and the `AddAccountWorkspaceData` migration for notes, pet state, and preferences.

## Backup and restore

Run a consistent SQL Server backup:

```bash
sh scripts/backup.sh
```

Backups are written to `backups/` and contain student account data and password hashes. Restrict access and never commit or share these files.

Restore procedure (replace the file name):

```bash
docker compose cp backups/melio-YYYY-MM-DD-HHMMSS.bak sqlserver:/var/opt/mssql/data/restore.bak
docker compose exec -T sqlserver /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P "$MSSQL_SA_PASSWORD" -Q "RESTORE DATABASE [MELIO] FROM DISK=N'/var/opt/mssql/data/restore.bak' WITH REPLACE" -b
```

Set `MSSQL_SA_PASSWORD` in your shell before running the restore command, or load it from `.env`. Always test backups by restoring them to a separate test database before relying on them.

## Operational notes

- Use one API deployment initially; scale only after testing file storage, migrations, and database connection capacity.
- Library files are stored outside the public web root and need persistent storage.
- Configure real HTTPS, monitoring, log retention, and off-host backups before production launch.
- Notification preferences are persisted, but email/push notification delivery is not implemented.
- Automated API/browser end-to-end tests still need to be added and run.

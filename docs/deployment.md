# MELIO deployment guide

## Services and ports

| Service  | Host port | Notes |
|----------|-----------|-------|
| frontend | 5500      | nginx, static files. Must stay 5500: API CORS allows only http://localhost:5500 and http://127.0.0.1:5500 |
| api      | 5030      | ASP.NET Core. Frontend pages call http://localhost:5030 |
| migrate  | none      | One-shot job. Applies EF migrations, then exits |

## First run

```bash
cp .env.example .env
# edit .env and set Jwt__Key to a random value of at least 32 characters
# example: echo "Jwt__Key=$(openssl rand -base64 32)" > .env
docker compose up --build -d
docker compose ps
curl http://localhost:5030/api/health
```

Open http://localhost:5500 (not 127.0.0.1 if you test CORS with localhost).

## Environment variables

| Variable | Required | Purpose |
|----------|----------|---------|
| Jwt__Key | yes | JWT signing key, at least 32 bytes. The API refuses to start without it |
| ConnectionStrings__DefaultConnection | no | Defaults to `Data Source=/data/melio.db` |

Jwt:Issuer, Jwt:Audience and Jwt:ExpiresMinutes come from appsettings.json. Never commit `.env`.

## Database and persistence

SQLite lives in the named volume `melio-data`, mounted at `/data`.
The volume survives `docker compose down` and image rebuilds.
`docker compose down -v` DELETES the database. Do not use `-v`.
SQLite allows one writer: always run a single `api` instance.

## Migrations

The API does not apply migrations itself. The `migrate` service runs an EF migration bundle
before the API starts (`depends_on: service_completed_successfully`).
If `migrate` fails, the API does not start. Check: `docker compose logs migrate`.

Safe update procedure:

1. Back up (see below).
2. `git pull`
3. `docker compose up --build -d` (migrate runs first, then the API restarts)
4. `docker compose logs migrate` and `curl http://localhost:5030/api/health`

## Backup

Use the script. It runs a throwaway container on the same volume, and `.backup`
gives a consistent copy even while the API is running.

```bash
sh scripts/backup.sh
```

Backups are written to `~/melio-backups` (outside the repo) as `melio-YYYY-MM-DD-HHMM.db`.
Override with `BACKUP_DIR=/path` and `VOLUME=name`. The default volume name is
`melio_melio-data` (check with `docker volume ls`).
Files are owned by root because the container wrote them. Backups contain user data
and password hashes: never commit them or share them.
Run a backup before every update that includes a new migration.


## Restore

```bash
docker compose stop api
docker run --rm -v melio_melio-data:/data -v "$PWD/backups":/backup alpine:3.20 \
  sh -c "cp /backup/FILE.db /data/melio.db && chown 1654:1654 /data/melio.db"
docker compose start api
```

Replace FILE.db with the backup name. 1654 is the default `app` user id in the .NET images.

## Known issues (need code changes by the team)

- Two branches have different InitialCreate migrations (auth-tasks and database). Resolve before merging.
- Production domain: CORS origins in Program.cs and the api-base-url meta tags are hardcoded.
- `UseHttpsRedirection` logs a warning in the container (no HTTPS port). Harmless.
- ASP.NET data protection keys are not persisted. Not used for JWT, but cookies/antiforgery would break on restart.
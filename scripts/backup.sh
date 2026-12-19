#!/bin/sh
set -eu

BACKUP_DIR="${BACKUP_DIR:-$PWD/backups}"
STAMP="$(date +%F-%H%M%S)"
FILE="melio-$STAMP.bak"
mkdir -p "$BACKUP_DIR"

if [ -z "${MSSQL_SA_PASSWORD:-}" ] && [ -f .env ]; then
  MSSQL_SA_PASSWORD="$(sed -n 's/^MSSQL_SA_PASSWORD=//p' .env | tail -n 1)"
  export MSSQL_SA_PASSWORD
fi
if [ -z "${MSSQL_SA_PASSWORD:-}" ]; then
  echo "MSSQL_SA_PASSWORD is required (set it in .env)." >&2
  exit 1
fi

docker compose exec -T sqlserver /opt/mssql-tools18/bin/sqlcmd \
  -C -S localhost -U sa -P "$MSSQL_SA_PASSWORD" \
  -Q "BACKUP DATABASE [MELIO] TO DISK = N'/var/opt/mssql/data/$FILE' WITH INIT, COMPRESSION" -b
docker compose cp "sqlserver:/var/opt/mssql/data/$FILE" "$BACKUP_DIR/$FILE"

echo "Backup created: $BACKUP_DIR/$FILE"

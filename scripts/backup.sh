#!/bin/sh
set -eu
VOLUME="${VOLUME:-melio_melio-data}"
DIR="${BACKUP_DIR:-$HOME/melio-backups}"
STAMP=$(date +%F-%H%M)
mkdir -p "$DIR"
docker run --rm -v "$VOLUME":/data -v "$DIR":/backup alpine:3.20 \
  sh -c "apk add --no-cache sqlite >/dev/null && sqlite3 /data/melio.db \".backup '/backup/melio-$STAMP.db'\""
ls -la "$DIR"
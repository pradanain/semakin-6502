#!/usr/bin/env bash
set -euo pipefail

CONTAINER="${1:-mysql}"
OUT_DIR="${2:-backups}"

if ! command -v docker >/dev/null 2>&1; then
  echo "docker not found in PATH" >&2
  exit 1
fi

if ! docker ps --format '{{.Names}}' | grep -qx "$CONTAINER"; then
  echo "Container '$CONTAINER' not running. Start with: docker compose up -d" >&2
  exit 1
fi

DB_NAME="$(docker exec "$CONTAINER" sh -lc 'printf %s "$MYSQL_DATABASE"')"
DB_NAME="${DB_NAME:-database}"

mkdir -p "$OUT_DIR"
TS="$(date +%Y%m%d_%H%M%S)"
TMP="/tmp/backup.sql"
DEST="$OUT_DIR/mysql_${DB_NAME}_${TS}.sql"

echo "Creating dump inside '$CONTAINER' for database '$DB_NAME'..."
docker exec "$CONTAINER" sh -lc 'mysqldump -u root -p"$MYSQL_ROOT_PASSWORD" --single-transaction --routines --events --triggers --set-gtid-purged=OFF --default-character-set=utf8mb4 "$MYSQL_DATABASE" > /tmp/backup.sql'

echo "Copying dump to host: $DEST"
docker cp "$CONTAINER:$TMP" "$DEST"
docker exec "$CONTAINER" sh -lc "rm -f $TMP"

echo "Backup created: $DEST"


#!/usr/bin/env bash
set -eu

: "${MYSQL_APP_USER:?MYSQL_APP_USER is required}"
: "${MYSQL_APP_PASSWORD:?MYSQL_APP_PASSWORD is required}"
: "${MYSQL_MIGRATION_USER:?MYSQL_MIGRATION_USER is required}"
: "${MYSQL_MIGRATION_PASSWORD:?MYSQL_MIGRATION_PASSWORD is required}"
: "${MYSQL_ROOT_PASSWORD:?MYSQL_ROOT_PASSWORD is required}"
: "${DATABASE_URL:?DATABASE_URL must use the runtime application user}"
: "${MIGRATION_DATABASE_URL:?MIGRATION_DATABASE_URL is required for schema deployment}"

compose=(docker compose -f docker-compose.prod.yml)
"${compose[@]}" config --quiet
"${compose[@]}" pull

# Provisioning is idempotent and is also required for pre-existing MySQL volumes,
# because /docker-entrypoint-initdb.d only runs when the data directory is empty.
"${compose[@]}" up -d mysql redis
until "${compose[@]}" exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqladmin ping -h 127.0.0.1 -u root --silent'; do
  sleep 2
done
"${compose[@]}" exec -T mysql bash /docker-entrypoint-initdb.d/10-create-app-user.sh

# Run additive migrations with a separate DDL credential. The URL override is
# scoped to this one-shot container and is not inherited by the backend service.
"${compose[@]}" run --rm --no-deps \
  -e DATABASE_URL="$MIGRATION_DATABASE_URL" \
  backend npx prisma migrate deploy

"${compose[@]}" up -d backend frontend

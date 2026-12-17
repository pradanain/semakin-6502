#!/bin/bash
set -eu

: "${MYSQL_ROOT_PASSWORD:?MYSQL_ROOT_PASSWORD is required}"
: "${MYSQL_DATABASE:?MYSQL_DATABASE is required}"
: "${MYSQL_APP_USER:?MYSQL_APP_USER is required}"
: "${MYSQL_APP_PASSWORD:?MYSQL_APP_PASSWORD is required}"
: "${MYSQL_MIGRATION_USER:?MYSQL_MIGRATION_USER is required}"
: "${MYSQL_MIGRATION_PASSWORD:?MYSQL_MIGRATION_PASSWORD is required}"

case "$MYSQL_DATABASE" in
  *[!A-Za-z0-9_]*) echo "MYSQL_DATABASE contains unsupported characters" >&2; exit 1 ;;
esac

case "$MYSQL_APP_USER" in
  *[!A-Za-z0-9_]*) echo "MYSQL_APP_USER contains unsupported characters" >&2; exit 1 ;;
esac

case "$MYSQL_MIGRATION_USER" in
  *[!A-Za-z0-9_]*) echo "MYSQL_MIGRATION_USER contains unsupported characters" >&2; exit 1 ;;
esac

escaped_app_password=$(printf '%s' "$MYSQL_APP_PASSWORD" | sed -e 's/\\/\\\\/g' -e "s/'/''/g")
escaped_migration_password=$(printf '%s' "$MYSQL_MIGRATION_PASSWORD" | sed -e 's/\\/\\\\/g' -e "s/'/''/g")
export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"

mysql --protocol=socket -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`${MYSQL_DATABASE}\`;
CREATE USER IF NOT EXISTS '${MYSQL_APP_USER}'@'%' IDENTIFIED BY '${escaped_app_password}';
ALTER USER '${MYSQL_APP_USER}'@'%' IDENTIFIED BY '${escaped_app_password}';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM '${MYSQL_APP_USER}'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON \`${MYSQL_DATABASE}\`.* TO '${MYSQL_APP_USER}'@'%';
CREATE USER IF NOT EXISTS '${MYSQL_MIGRATION_USER}'@'%' IDENTIFIED BY '${escaped_migration_password}';
ALTER USER '${MYSQL_MIGRATION_USER}'@'%' IDENTIFIED BY '${escaped_migration_password}';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM '${MYSQL_MIGRATION_USER}'@'%';
GRANT ALL PRIVILEGES ON \`${MYSQL_DATABASE}\`.* TO '${MYSQL_MIGRATION_USER}'@'%';
FLUSH PRIVILEGES;
SQL

unset MYSQL_PWD escaped_app_password escaped_migration_password
echo "Runtime DML user and deployment-only migration user provisioned"

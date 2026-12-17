Param(
  [string]$Container = "mysql",
  [string]$OutputDir = "backups"
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Error "docker not found in PATH. Install Docker Desktop/CLI first."
}

# Ensure container is running
$isRunning = docker ps --format "{{.Names}}" | Where-Object { $_ -eq $Container }
if (-not $isRunning) {
  Write-Error "Container '$Container' not running. Start your stack (docker compose up -d)."
}

# Get DB name from container env; fallback if empty
$dbName = (docker exec $Container sh -lc 'printf %s "$MYSQL_DATABASE"' 2>$null)
if ([string]::IsNullOrWhiteSpace($dbName)) { $dbName = "database" }

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$ts   = Get-Date -Format "yyyyMMdd_HHmmss"
$tmp  = "/tmp/backup.sql"
$dest = Join-Path $OutputDir ("mysql_{0}_{1}.sql" -f $dbName, $ts)

Write-Host "Creating dump inside '$Container' for database '$dbName'..."

# Create dump inside container using env MYSQL_ROOT_PASSWORD/MYSQL_DATABASE
$dumpCmd = 'mysqldump -u root -p"$MYSQL_ROOT_PASSWORD" --single-transaction --routines --events --triggers --set-gtid-purged=OFF --default-character-set=utf8mb4 "$MYSQL_DATABASE" > /tmp/backup.sql'
docker exec $Container sh -lc $dumpCmd | Out-Null

Write-Host "Copying dump to host: $dest"
docker cp "$Container:$tmp" "$dest" | Out-Null

# Cleanup temp file in container
docker exec $Container sh -lc "rm -f $tmp" | Out-Null

Write-Host "Backup created: " (Resolve-Path $dest)


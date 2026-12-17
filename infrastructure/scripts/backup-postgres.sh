#!/usr/bin/env bash
set -euo pipefail

# Usage: DATABASE_URL=postgresql://... ./backup-postgres.sh [output_dir]
BACKUP_DIR="${1:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_FILE="${BACKUP_DIR}/invoice_app_${TIMESTAMP}.dump"

if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: DATABASE_URL is not set." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
echo "Creating compressed PostgreSQL backup at ${BACKUP_FILE}..."
pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" -f "$BACKUP_FILE"

sha256sum "$BACKUP_FILE" > "${BACKUP_FILE}.sha256"
echo "Backup created and checksummed: ${BACKUP_FILE}"

# Prune backups older than RETENTION_DAYS
find "$BACKUP_DIR" -type f -name "invoice_app_*.dump*" -mtime +"$RETENTION_DAYS" -delete
echo "Retention cleanup completed (${RETENTION_DAYS} days)."

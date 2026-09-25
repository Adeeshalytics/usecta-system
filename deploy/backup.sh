#!/usr/bin/env bash
# Weekly backup: database dump + uploaded files, kept for BACKUP_KEEP_DAYS.
# Cron (as root, server clock in UTC): Saturday 23:30 Sri Lanka time =
#   0 18 * * 6  bash /home/ubuntu/usecta-app/deploy/backup.sh >> /var/log/usecta-backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

DEST="${BACKUP_DIR:-/var/backups/usecta}"
KEEP="${BACKUP_KEEP_DAYS:-56}"
STAMP="$(date +%Y-%m-%d_%H%M)"
COMPOSE="docker compose -f docker-compose.prod.yml"
mkdir -p "$DEST"

$COMPOSE exec -T postgres pg_dump -U "${POSTGRES_USER:-spmc}" -d "${POSTGRES_DB:-spmc_tender}" -Fc \
  > "$DEST/db_$STAMP.dump"
$COMPOSE run --rm --no-deps -T -v "$DEST":/backup --entrypoint tar backend \
  czf "/backup/uploads_$STAMP.tar.gz" -C /app uploads

# Refuse to keep an empty dump (and fail loudly so cron mails / logs show it).
[ -s "$DEST/db_$STAMP.dump" ] || { echo "backup FAILED: empty dump"; exit 1; }
find "$DEST" -type f \( -name 'db_*.dump' -o -name 'uploads_*.tar.gz' \) -mtime +"$KEEP" -delete
echo "$(date -Is) backup ok: db_$STAMP.dump uploads_$STAMP.tar.gz"

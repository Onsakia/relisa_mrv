#!/usr/bin/env bash
# Nightly database + media backup, kept 14 days. Install with:  crontab -e  →  30 2 * * * /opt/relisamrv/deploy/backup.sh
set -euo pipefail
cd /opt/relisamrv
mkdir -p backups
stamp=$(date +%F)
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "backups/db_$stamp.dump"
docker run --rm -v relisamrv_media:/media -v "$PWD/backups":/out alpine tar czf "/out/media_$stamp.tgz" -C /media .
find backups -type f -mtime +14 -delete

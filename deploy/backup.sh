#!/usr/bin/env bash
# Резервна копія бази PostgreSQL у /var/backups/pygarden (зберігаються 14 днів).
#   deploy/backup.sh          — звичайна копія
#   deploy/backup.sh daily    — мітка в назві файлу (щоденна, перед деплоєм тощо)
# Щодня о 03:30 за UTC її запускає cron (/etc/cron.d/pygarden-backup), а також
# deploy/update.sh перед кожним оновленням. Щоденна копія ще й шифрується й
# відправляється в Cloudflare R2 (deploy/offsite-backup.sh) — на випадок, якщо
# пропаде сам сервер. Як відновити — див. deploy/README.md.
set -euo pipefail

main() {
  cd /opt/pygarden
  local dir=/var/backups/pygarden
  mkdir -p "$dir"
  chmod 700 "$dir"

  local file
  file="$dir/pygarden-$(date -u +%Y-%m-%d_%H%M)${1:+-$1}.dump"
  # -Fc: стиснутий формат PostgreSQL, відновлюється командою pg_restore
  docker compose exec -T db pg_dump -U pygarden -d pygarden -Fc >"$file.tmp"
  mv "$file.tmp" "$file"

  find "$dir" -name 'pygarden-*.dump' -mtime +14 -delete
  echo "$(date -u '+%F %T') backup: $file ($(du -h "$file" | cut -f1))"

  if [ "${1:-}" = daily ]; then
    deploy/offsite-backup.sh "$file"
  fi
}

main "$@"

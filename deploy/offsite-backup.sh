#!/usr/bin/env bash
# Відправити копію бази за межі сервера: зашифрувати й завантажити в Cloudflare R2.
#   deploy/offsite-backup.sh /var/backups/pygarden/<файл>.dump
# Щоночі його викликає deploy/backup.sh для щоденної копії.
#
# Шифрування — age (https://age-encryption.org). На сервері лежить лише публічний
# ключ (/etc/pygarden/backup.pub): ним можна зашифрувати, але не розшифрувати.
# Приватний ключ зберігається поза сервером (у менеджері паролів) — без нього
# копію в R2 не прочитати нікому, навіть Cloudflare.
#
# Налаштування R2 — у /etc/pygarden/r2.env (не в Git). Якщо файлу немає,
# скрипт тихо нічого не робить. Як відновити з R2 — див. deploy/README.md.
set -euo pipefail

KEEP_DAYS=30

main() {
  local file=$1
  local config=/etc/pygarden/r2.env
  local public_key=/etc/pygarden/backup.pub
  if [ ! -f "$config" ] || [ ! -f "$public_key" ]; then
    echo "offsite: R2 не налаштовано — пропускаю"
    return 0
  fi
  # Змінні RCLONE_CONFIG_R2_* описують сховище для rclone, R2_BUCKET — назва бакета
  set -a
  # shellcheck source=/dev/null
  . "$config"
  set +a

  local encrypted
  encrypted="$(mktemp)"
  trap 'rm -f "$encrypted"' RETURN
  age -R "$public_key" -o "$encrypted" "$file"

  local name
  name="$(basename "$file").age"
  rclone copyto "$encrypted" "r2:$R2_BUCKET/$name"
  # Старі копії в R2 прибираємо, щоб не накопичувались
  rclone delete --min-age "${KEEP_DAYS}d" "r2:$R2_BUCKET"
  echo "$(date -u '+%F %T') offsite: $name → R2 ($R2_BUCKET)"
}

main "$@"

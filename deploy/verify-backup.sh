#!/usr/bin/env bash
# Перевірити, що найсвіжішу копію з R2 можна розшифрувати приватним ключем.
# Ключ вводиться вручну, зберігається лише в тимчасовому файлі й одразу видаляється.
set -euo pipefail
umask 077
work=$(mktemp -d)
trap "rm -rf $work" EXIT
set -a; . /etc/pygarden/r2.env; set +a
latest=$(rclone lsf r2:$R2_BUCKET 2>/dev/null | sort | tail -1)
echo "Найсвіжіша копія в R2: $latest"
rclone copyto "r2:$R2_BUCKET/$latest" "$work/backup.age" 2>/dev/null
read -rsp "Встав приватний ключ (AGE-SECRET-KEY-1..., не відображається): " key
echo
printf "%s\n" "$key" > "$work/key"
unset key
age -d -i "$work/key" -o "$work/backup.dump" "$work/backup.age"
cd /opt/pygarden
tables=$(docker compose exec -T db pg_restore --list < "$work/backup.dump" | grep -c "TABLE DATA")
echo "Розшифровано успішно ✅ Таблиць із даними в копії: $tables"
echo "Ключ і розшифрований файл видалено."

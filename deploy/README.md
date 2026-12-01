# Сервер бекенду (api.pygarden.com)

Бекенд працює на VPS у Hetzner Cloud (Гельсінкі, CPX02, Ubuntu 26.04).
Там три контейнери Docker:

```
інтернет → caddy (HTTPS, порти 80/443) → api (FastAPI) → db (PostgreSQL)
```

- `docker-compose.yml` — спільне для локальної розробки й сервера;
- `docker-compose.prod.yml` — лише для сервера: Caddy, секрети, API не видно назовні;
- `deploy/Caddyfile` — налаштування Caddy (домен і куди пересилати запити).

## Що вже налаштовано на сервері

- вхід по SSH лише за ключем (паролі вимкнено), `fail2ban` блокує підбір;
- firewall `ufw`: відкриті лише 22 (SSH), 80 і 443;
- автоматичні оновлення безпеки (`unattended-upgrades`);
- swap 2 ГБ (пам'яті лише 1 ГБ);
- Docker із обмеженням розміру логів;
- щоденна резервна копія бази (див. нижче);
- автоматичне оновлення бекенду після push у `main` (див. нижче).

## Секрети

Лежать на сервері у файлі `/opt/pygarden/.env` (його немає в Git):

```
COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml
POSTGRES_PASSWORD=...
PASSWORD_ENCRYPTION_KEY=...
RESEND_API_KEY=...
```

**Збережи копію `PASSWORD_ENCRYPTION_KEY` у менеджері паролів.** Якщо ключ
загубиться, вчителі більше не побачать паролі учнів (входити учні зможуть).

## Листи (відновлення пароля, повідомлення вчителів)

Листи «Забули пароль?» і повідомлення вчителів із кабінету («Написати нам»; приходять на
`pygardenlessons@gmail.com`, іншу адресу можна задати змінною `FEEDBACK_TO`) надсилає сервіс [Resend](https://resend.com) (безкоштовно —
100 листів на день) від адреси `noreply@pygarden.com`. Для цього:

1. У Resend домен `pygarden.com` додано й підтверджено (DNS-записи в Cloudflare).
2. API-ключ Resend лежить у `/opt/pygarden/.env` як `RESEND_API_KEY`.

Без ключа відновлення пароля працює, але листи не надсилаються, а лише пишуться
в лог API (`docker compose logs api`). Записати або замінити ключ:

```powershell
ssh -t root@5.222.43.225 'cd /opt/pygarden && read -rsp "RESEND_API_KEY: " k && echo && sed -i "/^RESEND_API_KEY=/d" .env && echo "RESEND_API_KEY=$k" >> .env && docker compose up -d api'
```

## Підключитися

```bash
ssh root@5.222.43.225
cd /opt/pygarden
```

## Оновлення бекенду (автоматично)

```
git push у main → GitHub Actions: тести → deploy → сервер: deploy/update.sh
```

Після кожного push у `main`, якщо всі тести пройшли, GitHub Actions підключається
до сервера й запускає `deploy/update.sh`. Скрипт:

1. робить резервну копію бази;
2. забирає код із GitHub (`git reset --hard origin/main`);
3. перезбирає й перезапускає контейнери (міграції бази застосовуються самі);
4. перевіряє, що API відповідає, — інакше крок deploy в Actions стає червоним.

Для цього в GitHub (Settings → Secrets and variables → Actions) збережено секрет
`DEPLOY_SSH_KEY` — окремий SSH-ключ. На сервері в `~/.ssh/authorized_keys` він
обмежений командою `command="/opt/pygarden/deploy/update.sh",restrict`: навіть
якщо ключ украдуть, ним можна лише запустити оновлення, а не керувати сервером.

Оновити вручну (наприклад, якщо Actions не спрацював):

```bash
ssh root@5.222.43.225 /opt/pygarden/deploy/update.sh
```

## Резервні копії бази

- Щодня о 03:30 UTC cron (`/etc/cron.d/pygarden-backup`) запускає `deploy/backup.sh`;
  також копія робиться перед кожним оновленням.
- Копії лежать у `/var/backups/pygarden/` і зберігаються 14 днів. Журнал —
  `/var/log/pygarden-backup.log`.
- **Копія поза сервером:** щоденна копія ще й шифрується (`age`) і відправляється
  в Cloudflare R2, бакет `pygarden-backups` у ЄС (`deploy/offsite-backup.sh`).
  Там копії зберігаються 30 днів. Це рятує, навіть якщо пропаде сам сервер.
  - На сервері лише **публічний** ключ `/etc/pygarden/backup.pub` — ним можна
    зашифрувати, але не розшифрувати. **Приватний ключ** (`AGE-SECRET-KEY-1…`)
    зберігається в менеджері паролів — без нього копії з R2 не прочитати.
  - Доступ до R2 — у `/etc/pygarden/r2.env` (не в Git). Записати чи замінити:
    `ssh -t root@5.222.43.225 /opt/pygarden/deploy/set-r2.sh`. Токен R2 — Account API
    token з правами Object Read & Write лише на `pygarden-backups`, **без** обмеження
    за IP (сервер ходить у R2 і через IPv6).
  - Перевірити, що свіжу копію з R2 можна розшифрувати (попросить приватний ключ і
    одразу його видалить): `ssh -t root@5.222.43.225 /opt/pygarden/deploy/verify-backup.sh`.
- Можна ще й завантажити копію собі на комп'ютер:

```powershell
scp "root@5.222.43.225:/var/backups/pygarden/*daily.dump" .
```

Відновити базу з копії (усі нинішні дані буде замінено!):

```bash
cd /opt/pygarden
docker compose stop api
docker compose exec -T db pg_restore -U pygarden -d pygarden --clean --if-exists   < /var/backups/pygarden/pygarden-2026-12-01_0330-daily.dump
docker compose start api
```

Відновити з R2 (якщо сервер пропав — спершу підняти новий за цим README):

```bash
# 1. Приватний ключ із менеджера паролів — у файл (лише на час відновлення)
umask 077 && nano /root/backup.key
# 2. Подивитися, які копії є, і завантажити потрібну
set -a; . /etc/pygarden/r2.env; set +a
rclone ls r2:pygarden-backups
rclone copyto r2:pygarden-backups/pygarden-2026-12-01_0330-daily.dump.age /tmp/restore.dump.age
# 3. Розшифрувати й відновити (команди — як вище), потім прибрати ключ
age -d -i /root/backup.key -o /tmp/restore.dump /tmp/restore.dump.age
rm /root/backup.key /tmp/restore.dump.age
```

## Корисне

```bash
docker compose ps                  # що запущено
docker compose logs -f api         # логи API (Ctrl+C — вийти)
docker compose logs caddy          # логи Caddy (наприклад, про сертифікат)
docker compose exec db psql -U pygarden -d pygarden   # зазирнути в базу
ls -lh /var/backups/pygarden       # резервні копії
```

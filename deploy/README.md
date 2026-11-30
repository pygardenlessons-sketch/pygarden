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

## Листи (відновлення пароля вчителя)

Листи «Забули пароль?» надсилає сервіс [Resend](https://resend.com) (безкоштовно —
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
- Копії лежать на тому самому сервері: вони рятують від невдалої міграції чи
  випадкового видалення, але не від втрати сервера. Від цього — Hetzner Backups
  (знімки всього диска, +20% до ціни) або періодично завантажуй копію собі:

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

## Корисне

```bash
docker compose ps                  # що запущено
docker compose logs -f api         # логи API (Ctrl+C — вийти)
docker compose logs caddy          # логи Caddy (наприклад, про сертифікат)
docker compose exec db psql -U pygarden -d pygarden   # зазирнути в базу
ls -lh /var/backups/pygarden       # резервні копії
```

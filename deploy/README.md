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
- Docker із обмеженням розміру логів.

## Секрети

Лежать на сервері у файлі `/opt/pygarden/.env` (його немає в Git):

```
COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml
POSTGRES_PASSWORD=...
PASSWORD_ENCRYPTION_KEY=...
```

**Збережи копію `PASSWORD_ENCRYPTION_KEY` у менеджері паролів.** Якщо ключ
загубиться, вчителі більше не побачать паролі учнів (входити учні зможуть).

## Підключитися

```bash
ssh root@5.222.43.225
cd /opt/pygarden
```

## Оновити бекенд після push

```bash
cd /opt/pygarden
git pull
docker compose up -d --build
```

Міграції бази застосовуються самі під час запуску API.

## Корисне

```bash
docker compose ps                  # що запущено
docker compose logs -f api         # логи API (Ctrl+C — вийти)
docker compose logs caddy          # логи Caddy (наприклад, про сертифікат)
docker compose exec db psql -U pygarden -d pygarden   # зазирнути в базу
```

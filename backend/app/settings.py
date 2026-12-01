"""Налаштування з змінних оточення (з розумними значеннями для локальної розробки)."""

import os

# Де лежить база. У Docker — PostgreSQL (див. docker-compose.yml).
# Без Docker за замовчуванням — файл SQLite у папці data/ (нічого не треба встановлювати).
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./data/pygarden.db")

# На сервері з HTTPS має бути true: тоді cookie сесії передається лише через HTTPS.
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"

# Скільки днів діє вхід, перш ніж доведеться увійти знову.
SESSION_DAYS = int(os.getenv("SESSION_DAYS", "30"))

# Сайти, яким дозволено звертатися до API з браузера (через кому).
# Локально не потрібно: Vite пересилає запити /api на бекенд сам.
ALLOWED_ORIGINS = [origin for origin in os.getenv("ALLOWED_ORIGINS", "").split(",") if origin]

# Адреса самої гри: туди веде головна сторінка API (api.pygarden.com → pygarden.com).
SITE_URL = os.getenv("SITE_URL", "https://pygarden.com")

# Відправка листів (відновлення пароля вчителя) через сервіс Resend: https://resend.com
# Без ключа листи не надсилаються, а виводяться в лог сервера — зручно локально й у тестах.
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "")
MAIL_FROM = os.getenv("MAIL_FROM", "PyGarden <noreply@pygarden.com>")

# Куди приходять повідомлення вчителів із кабінету (кнопка «Написати нам»)
FEEDBACK_TO = os.getenv("FEEDBACK_TO", "pygardenlessons@gmail.com")

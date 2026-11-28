"""Як Alembic підключається до бази.

Адреса бази — та сама, що й у сервера (app/db.py). Схему таблиць Alembic бере
з моделей SQLModel (app/models.py) і порівнює з базою, коли створює міграцію.
"""

from logging.config import fileConfig

from alembic import context
from sqlmodel import SQLModel

from app import models  # noqa: F401 — щоб SQLModel знав про всі таблиці
from app.db import engine as app_engine

config = context.config

# Логи налаштовуємо лише під час запуску з командного рядка (alembic upgrade …).
# Коли міграції запускає сам сервер, він передає з'єднання і логи не чіпаємо.
if config.config_file_name is not None and "connection" not in config.attributes:
    fileConfig(config.config_file_name)


def run_migrations(connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=SQLModel.metadata,
        # SQLite не вміє змінювати колонки напряму — Alembic перебудує таблицю
        render_as_batch=connection.dialect.name == "sqlite",
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


connection = config.attributes.get("connection")
if connection is not None:
    run_migrations(connection)
else:
    with app_engine.connect() as connection:
        run_migrations(connection)

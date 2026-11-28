"""Підключення до бази даних і міграції."""

from collections.abc import Iterator
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import Engine
from sqlmodel import Session, create_engine

from app import models  # noqa: F401 — щоб SQLModel знав про всі таблиці
from app.settings import DATABASE_URL

BACKEND_DIR = Path(__file__).resolve().parent.parent


def make_engine(url: str) -> Engine:
    if url.startswith("sqlite:///"):
        # Створити папку для файлу бази, якщо її ще немає
        Path(url.removeprefix("sqlite:///")).parent.mkdir(parents=True, exist_ok=True)
        # FastAPI обробляє запити в різних потоках — SQLite треба про це сказати
        return create_engine(url, connect_args={"check_same_thread": False})
    # postgresql://… → драйвер psycopg 3 (SQLAlchemy за замовчуванням шукає старий psycopg2)
    if url.startswith(("postgres://", "postgresql://")):
        url = "postgresql+psycopg://" + url.split("://", 1)[1]
    # pool_pre_ping: перевірити з'єднання перед запитом — якщо база перезапускалась,
    # сервер тихо перепідключиться замість помилки 500
    return create_engine(url, pool_pre_ping=True)


engine = make_engine(DATABASE_URL)


def alembic_config() -> Config:
    return Config(BACKEND_DIR / "alembic.ini")


def init_db(target: Engine = engine) -> None:
    """Довести схему бази до останньої версії (застосувати нові міграції з migrations/)."""
    config = alembic_config()
    with target.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")


def get_session() -> Iterator[Session]:
    """Сесія бази на один запит. У тестах її підміняють на тестову базу."""
    with Session(engine) as session:
        yield session

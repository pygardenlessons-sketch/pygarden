"""Підключення до бази даних."""

from collections.abc import Iterator
from pathlib import Path

from sqlalchemy import Engine, inspect, text
from sqlmodel import Session, SQLModel, create_engine

from app import models  # noqa: F401 — щоб SQLModel знав про всі таблиці
from app.settings import DATABASE_URL


def make_engine(url: str) -> Engine:
    if url.startswith("sqlite:///"):
        # Створити папку для файлу бази, якщо її ще немає
        Path(url.removeprefix("sqlite:///")).parent.mkdir(parents=True, exist_ok=True)
        # FastAPI обробляє запити в різних потоках — SQLite треба про це сказати
        return create_engine(url, connect_args={"check_same_thread": False})
    return create_engine(url)


engine = make_engine(DATABASE_URL)


def init_db(target: Engine = engine) -> None:
    """Створити таблиці, яких ще немає, і додати нові колонки до наявних.

    Це найпростіша «міграція»: вона вміє лише додавати колонки, що можуть бути
    порожніми. Коли знадобиться більше (перейменування, зміна типів) — перейдемо на Alembic.
    """
    SQLModel.metadata.create_all(target)
    _add_missing_columns(target)


def _add_missing_columns(target: Engine) -> None:
    inspector = inspect(target)
    with target.begin() as connection:
        for table in SQLModel.metadata.sorted_tables:
            existing = {column["name"] for column in inspector.get_columns(table.name)}
            for column in table.columns:
                if column.name not in existing and column.nullable:
                    column_type = column.type.compile(target.dialect)
                    connection.execute(
                        text(f'ALTER TABLE "{table.name}" ADD COLUMN "{column.name}" {column_type}')
                    )


def get_session() -> Iterator[Session]:
    """Сесія бази на один запит. У тестах її підміняють на тестову базу."""
    with Session(engine) as session:
        yield session

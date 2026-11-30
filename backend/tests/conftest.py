"""Спільне для тестів: окрема чиста база для кожного тесту.

За замовчуванням — SQLite у пам'яті (швидко, нічого не треба встановлювати).
Щоб прогнати тести на PostgreSQL, задай TEST_DATABASE_URL, наприклад:
    TEST_DATABASE_URL=postgresql://pygarden:pygarden@localhost:5432/pygarden_test pytest
Увага: усі таблиці в цій базі видаляються, тож не вказуй робочу базу!
"""

import os
from collections.abc import Iterator

from cryptography.fernet import Fernet

# Тимчасовий ключ шифрування паролів, щоб тести не створювали файл ключа на диску
os.environ.setdefault("PASSWORD_ENCRYPTION_KEY", Fernet.generate_key().decode())

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.db import get_session, init_db, make_engine
from app.rate_limit import ALL_LIMITERS
from main import app

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")


def drop_everything(engine: Engine) -> None:
    SQLModel.metadata.drop_all(engine)
    with engine.begin() as connection:
        connection.execute(text("DROP TABLE IF EXISTS alembic_version"))


@pytest.fixture(autouse=True)
def reset_rate_limits() -> Iterator[None]:
    """Кожен тест починає з чистими лічильниками спроб входу."""
    for limiter in ALL_LIMITERS:
        limiter.clear()
    yield


@pytest.fixture
def engine() -> Iterator[Engine]:
    """Порожня база, схему якої створено міграціями — так само, як на сервері."""
    if TEST_DATABASE_URL:
        engine = make_engine(TEST_DATABASE_URL)
        drop_everything(engine)  # на випадок, якщо попередній прогін упав посередині
    else:
        # StaticPool: усі з'єднання бачать ту саму базу в пам'яті
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
    init_db(engine)
    yield engine
    if TEST_DATABASE_URL:
        drop_everything(engine)
    engine.dispose()


@pytest.fixture
def client(engine: Engine) -> Iterator[TestClient]:
    def test_session() -> Iterator[Session]:
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = test_session
    yield TestClient(app)
    app.dependency_overrides.clear()


def register_teacher(client: TestClient, email: str = "olena@school.ua") -> TestClient:
    response = client.post(
        "/api/auth/teacher/register",
        json={"email": email, "name": "Олена Петрівна", "password": "teacher-pass"},
    )
    assert response.status_code == 201, response.text
    return client


def create_class_with_student(
    client: TestClient, username: str = "taras", password: str = "sad123"
) -> int:
    """Вчитель (уже увійшов) створює клас і учня. Повертає id класу."""
    classroom = client.post("/api/classes", json={"name": "5-А"}).json()
    response = client.post(
        f"/api/classes/{classroom['id']}/students",
        json={"display_name": "Тарас Шевчук", "username": username, "password": password},
    )
    assert response.status_code == 201, response.text
    return classroom["id"]

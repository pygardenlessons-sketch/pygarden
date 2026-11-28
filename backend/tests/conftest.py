"""Спільне для тестів: окрема база в пам'яті для кожного тесту."""

import os
from collections.abc import Iterator

from cryptography.fernet import Fernet

# Тимчасовий ключ шифрування паролів, щоб тести не створювали файл ключа на диску
os.environ.setdefault("PASSWORD_ENCRYPTION_KEY", Fernet.generate_key().decode())

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.db import get_session
from main import app


@pytest.fixture
def client() -> Iterator[TestClient]:
    # StaticPool: усі з'єднання бачать ту саму базу в пам'яті
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    SQLModel.metadata.create_all(engine)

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

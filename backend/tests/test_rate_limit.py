"""Обмеження спроб входу й реєстрації (app/rate_limit.py)."""

from fastapi.testclient import TestClient

from app import rate_limit
from app.rate_limit import RateLimiter
from tests.conftest import create_class_with_student, register_teacher


def login(client: TestClient, password: str, username: str = "taras"):
    return client.post("/api/auth/student/login", json={"username": username, "password": password})


def test_student_is_blocked_after_too_many_wrong_passwords(client: TestClient):
    register_teacher(client)
    create_class_with_student(client, username="taras", password="sad123")

    for _ in range(10):
        assert login(client, "wrong-pass").status_code == 401
    blocked = login(client, "sad123")  # навіть правильний пароль — зачекай
    assert blocked.status_code == 429
    assert "Забагато спроб" in blocked.json()["detail"]
    assert int(blocked.headers["Retry-After"]) > 0


def test_other_student_from_same_address_can_still_log_in(client: TestClient):
    register_teacher(client)
    class_id = create_class_with_student(client, username="taras", password="sad123")
    client.post(
        f"/api/classes/{class_id}/students",
        json={"display_name": "Леся Українка", "username": "lesia", "password": "kvit42"},
    )
    for _ in range(10):
        login(client, "wrong-pass")
    assert login(client, "kvit42", username="lesia").status_code == 200


def test_successful_login_resets_the_counter(client: TestClient):
    register_teacher(client)
    create_class_with_student(client, username="taras", password="sad123")
    for _ in range(9):
        login(client, "wrong-pass")
    assert login(client, "sad123").status_code == 200
    for _ in range(9):
        assert login(client, "wrong-pass").status_code == 401


def test_teacher_login_is_limited_too(client: TestClient):
    register_teacher(client, email="olena@school.ua")
    for _ in range(10):
        response = client.post(
            "/api/auth/teacher/login", json={"email": "olena@school.ua", "password": "nope-nope"}
        )
        assert response.status_code == 401
    response = client.post(
        "/api/auth/teacher/login", json={"email": "olena@school.ua", "password": "teacher-pass"}
    )
    assert response.status_code == 429


def test_registrations_are_limited(client: TestClient):
    for number in range(10):
        register_teacher(TestClient(client.app), email=f"t{number}@school.ua")
    response = client.post(
        "/api/auth/teacher/register",
        json={"email": "spam@school.ua", "name": "Спам", "password": "teacher-pass"},
    )
    assert response.status_code == 429


def test_limiter_forgets_old_attempts(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(rate_limit.time, "monotonic", lambda: now[0])
    limiter = RateLimiter(limit=2, window=60)
    limiter.hit("ip")
    limiter.hit("ip")
    assert limiter.retry_after("ip") == 60
    now[0] += 61
    assert limiter.retry_after("ip") == 0

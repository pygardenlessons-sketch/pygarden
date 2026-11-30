from fastapi.testclient import TestClient

from app.security import hash_password, verify_password
from tests.conftest import create_class_with_student, register_teacher


def test_password_hash_is_salted_and_verifiable():
    first, second = hash_password("sad123"), hash_password("sad123")
    assert first != second  # різна сіль — різні хеші
    assert "sad123" not in first
    assert verify_password("sad123", first)
    assert not verify_password("wrong", first)
    assert not verify_password("sad123", "garbage")


def test_teacher_registers_and_is_logged_in(client: TestClient):
    response = client.post(
        "/api/auth/teacher/register",
        json={"email": " Olena@School.UA ", "name": "Олена", "password": "teacher-pass"},
    )
    assert response.status_code == 201
    assert response.json() == {
        "role": "teacher",
        "id": 1,
        "name": "Олена",
        "login": "olena@school.ua",
    }

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["role"] == "teacher"


def test_session_cookie_is_http_only(client: TestClient):
    response = client.post(
        "/api/auth/teacher/register",
        json={"email": "a@b.ua", "name": "А", "password": "teacher-pass"},
    )
    cookie = response.headers["set-cookie"]
    assert "pygarden_session=" in cookie
    assert "HttpOnly" in cookie
    assert "samesite=lax" in cookie.lower()


def test_duplicate_teacher_email_rejected(client: TestClient):
    register_teacher(client)
    response = client.post(
        "/api/auth/teacher/register",
        json={"email": "olena@school.ua", "name": "Інша", "password": "teacher-pass"},
    )
    assert response.status_code == 409


def test_short_teacher_password_rejected(client: TestClient):
    response = client.post(
        "/api/auth/teacher/register",
        json={"email": "a@b.ua", "name": "А", "password": "short"},
    )
    assert response.status_code == 422


def test_teacher_login_and_logout(client: TestClient):
    register_teacher(client)
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").json() is None

    wrong = client.post(
        "/api/auth/teacher/login", json={"email": "olena@school.ua", "password": "nope-nope"}
    )
    assert wrong.status_code == 401
    assert wrong.json()["detail"] == "Невірний логін або пароль"

    ok = client.post(
        "/api/auth/teacher/login", json={"email": "olena@school.ua", "password": "teacher-pass"}
    )
    assert ok.status_code == 200
    assert client.get("/api/auth/me").json()["role"] == "teacher"


def test_student_login(client: TestClient):
    register_teacher(client)
    create_class_with_student(client, username="taras", password="sad123")
    client.post("/api/auth/logout")

    # Логін не залежить від регістру й пробілів по краях
    response = client.post(
        "/api/auth/student/login", json={"username": " Taras ", "password": "sad123"}
    )
    assert response.status_code == 200
    assert response.json() == {"role": "student", "id": 1, "name": "Тарас Шевчук", "login": "taras"}


def test_student_wrong_password_and_unknown_user_look_the_same(client: TestClient):
    register_teacher(client)
    create_class_with_student(client)
    client.post("/api/auth/logout")

    wrong_password = client.post(
        "/api/auth/student/login", json={"username": "taras", "password": "xxxxxx"}
    )
    unknown_user = client.post(
        "/api/auth/student/login", json={"username": "nobody", "password": "xxxxxx"}
    )
    assert wrong_password.status_code == unknown_user.status_code == 401
    assert wrong_password.json() == unknown_user.json()


def test_me_without_login(client: TestClient):
    assert client.get("/api/auth/me").json() is None


def test_forged_cookie_is_rejected(client: TestClient):
    client.cookies.set("pygarden_session", "made-up-token")
    assert client.get("/api/auth/me").json() is None


def test_guest_gets_null_instead_of_error(client: TestClient):
    """Гість — звичайний стан, тож /me відповідає 200 і null, а не помилкою 401."""
    response = client.get("/api/auth/me")
    assert response.status_code == 200
    assert response.json() is None

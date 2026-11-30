"""Вчитель видаляє свій акаунт."""

from fastapi.testclient import TestClient

from tests.conftest import create_class_with_student, register_teacher

URL = "/api/auth/teacher/delete-account"


def test_teacher_deletes_account_with_all_classes_and_students(client: TestClient):
    register_teacher(client, email="olena@school.ua")
    create_class_with_student(client, username="taras", password="sad123")
    student = TestClient(client.app)
    student.post("/api/auth/student/login", json={"username": "taras", "password": "sad123"})

    assert client.post(URL, json={"password": "teacher-pass"}).status_code == 204

    assert client.get("/api/auth/me").json() is None  # вийшов
    assert student.get("/api/auth/me").json() is None  # учень теж
    login = {"email": "olena@school.ua", "password": "teacher-pass"}
    assert client.post("/api/auth/teacher/login", json=login).status_code == 401
    # Пошту й логін учня можна використати знову
    register_teacher(client, email="olena@school.ua")
    create_class_with_student(client, username="taras")


def test_wrong_password_keeps_account(client: TestClient):
    register_teacher(client, email="olena@school.ua")
    class_id = create_class_with_student(client)

    response = client.post(URL, json={"password": "wrong-password"})

    assert response.status_code == 403
    assert client.get(f"/api/classes/{class_id}").status_code == 200


def test_other_teachers_are_untouched(client: TestClient):
    register_teacher(client, email="olena@school.ua")
    other = TestClient(client.app)
    register_teacher(other, email="petro@school.ua")
    other_class = create_class_with_student(other, username="lesia")

    client.post(URL, json={"password": "teacher-pass"})

    assert other.get(f"/api/classes/{other_class}").json()["students"][0]["username"] == "lesia"


def test_students_and_guests_cannot_delete_teacher_accounts(client: TestClient):
    register_teacher(client)
    create_class_with_student(client, username="taras", password="sad123")
    student = TestClient(client.app)
    student.post("/api/auth/student/login", json={"username": "taras", "password": "sad123"})

    assert student.post(URL, json={"password": "sad123"}).status_code == 403
    assert TestClient(client.app).post(URL, json={"password": "x"}).status_code == 401

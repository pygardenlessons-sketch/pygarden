"""Редагування й видалення учнів."""

from fastapi.testclient import TestClient

from tests.conftest import create_class_with_student, register_teacher


def setup_class(client: TestClient) -> tuple[int, int]:
    """Вчителька з класом і учнем taras / sad123. Повертає (id класу, id учня)."""
    register_teacher(client)
    class_id = create_class_with_student(client, username="taras", password="sad123")
    student_id = client.get(f"/api/classes/{class_id}").json()["students"][0]["id"]
    return class_id, student_id


def student_login(client: TestClient, username: str, password: str) -> int:
    device = TestClient(client.app)
    return device.post(
        "/api/auth/student/login", json={"username": username, "password": password}
    ).status_code


def test_rename_student(client: TestClient):
    class_id, student_id = setup_class(client)
    response = client.patch(
        f"/api/classes/{class_id}/students/{student_id}", json={"display_name": "  Тарас Г.  "}
    )
    assert response.status_code == 200
    row = response.json()
    assert row["display_name"] == "Тарас Г."
    assert row["username"] == "taras"  # не вказано — не змінюється
    assert row["password"] == "sad123"


def test_change_username(client: TestClient):
    class_id, student_id = setup_class(client)
    response = client.patch(
        f"/api/classes/{class_id}/students/{student_id}", json={"username": "Taras.Sh"}
    )
    assert response.json()["username"] == "taras.sh"
    assert student_login(client, "taras", "sad123") == 401
    assert student_login(client, "taras.sh", "sad123") == 200


def test_keeping_own_username_is_not_a_conflict(client: TestClient):
    class_id, student_id = setup_class(client)
    response = client.patch(
        f"/api/classes/{class_id}/students/{student_id}",
        json={"username": "taras", "display_name": "Тарас"},
    )
    assert response.status_code == 200


def test_username_taken_by_another_student(client: TestClient):
    class_id, student_id = setup_class(client)
    client.post(
        f"/api/classes/{class_id}/students",
        json={"display_name": "Анна", "username": "anna", "password": "flower1"},
    )
    response = client.patch(
        f"/api/classes/{class_id}/students/{student_id}", json={"username": "anna"}
    )
    assert response.status_code == 409


def test_change_password_logs_student_out(client: TestClient):
    class_id, student_id = setup_class(client)
    device = TestClient(client.app)
    device.post("/api/auth/student/login", json={"username": "taras", "password": "sad123"})

    response = client.patch(
        f"/api/classes/{class_id}/students/{student_id}", json={"password": "kvit777"}
    )
    assert response.json()["password"] == "kvit777"
    assert device.get("/api/auth/me").status_code == 401
    assert student_login(client, "taras", "kvit777") == 200


def test_invalid_edit_rejected(client: TestClient):
    class_id, student_id = setup_class(client)
    url = f"/api/classes/{class_id}/students/{student_id}"
    assert client.patch(url, json={"username": "тарас"}).status_code == 422
    assert client.patch(url, json={"password": "123"}).status_code == 422
    assert client.patch(url, json={"display_name": "   "}).status_code == 422


def test_delete_student_with_progress(client: TestClient):
    class_id, student_id = setup_class(client)
    device = TestClient(client.app)
    device.post("/api/auth/student/login", json={"username": "taras", "password": "sad123"})
    device.put("/api/progress", json={"completed": ["print-hello"], "answers": {}, "unlocked": []})

    assert client.delete(f"/api/classes/{class_id}/students/{student_id}").status_code == 204
    assert client.get(f"/api/classes/{class_id}").json()["students"] == []
    assert client.get("/api/classes").json()[0]["student_count"] == 0
    # Учня розлогінено, увійти більше не вийде
    assert device.get("/api/auth/me").status_code == 401
    assert student_login(client, "taras", "sad123") == 401

    # Логін звільнився — його можна дати новому учню
    response = client.post(
        f"/api/classes/{class_id}/students",
        json={"display_name": "Новий Тарас", "username": "taras", "password": "sad123"},
    )
    assert response.status_code == 201
    assert response.json()["stars"] == 0  # прогрес старого учня не успадковується


def test_other_teacher_cannot_edit_or_delete(client: TestClient):
    class_id, student_id = setup_class(client)
    client.post("/api/auth/logout")
    register_teacher(client, email="other@school.ua")
    url = f"/api/classes/{class_id}/students/{student_id}"
    assert client.patch(url, json={"display_name": "Хакер"}).status_code == 404
    assert client.delete(url).status_code == 404


def test_student_from_another_class_of_same_teacher(client: TestClient):
    class_id, student_id = setup_class(client)
    other_class = client.post("/api/classes", json={"name": "6-В"}).json()
    url = f"/api/classes/{other_class['id']}/students/{student_id}"
    assert client.patch(url, json={"display_name": "Хтось"}).status_code == 404

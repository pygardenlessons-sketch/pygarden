"""Перейменування й видалення класу."""

from fastapi.testclient import TestClient

from tests.conftest import create_class_with_student, register_teacher


def test_teacher_renames_class(client: TestClient):
    register_teacher(client)
    class_id = create_class_with_student(client)

    response = client.patch(f"/api/classes/{class_id}", json={"name": "  6-А  "})

    assert response.status_code == 200
    assert response.json() == {"id": class_id, "name": "6-А", "student_count": 1}
    assert client.get(f"/api/classes/{class_id}").json()["name"] == "6-А"


def test_class_name_cannot_be_empty(client: TestClient):
    register_teacher(client)
    class_id = create_class_with_student(client)
    assert client.patch(f"/api/classes/{class_id}", json={"name": "   "}).status_code == 422


def test_deleting_class_removes_students_progress_and_logins(client: TestClient):
    register_teacher(client)
    class_id = create_class_with_student(client, username="taras", password="sad123")
    other_class = client.post("/api/classes", json={"name": "5-Б"}).json()["id"]
    client.post(
        f"/api/classes/{other_class}/students",
        json={"display_name": "Леся", "username": "lesia", "password": "kvit42"},
    )

    # Учень увійшов і пограв
    student = TestClient(client.app)
    student.post("/api/auth/student/login", json={"username": "taras", "password": "sad123"})
    student.put("/api/progress", json={"completed": ["print-hello"], "answers": {}, "unlocked": []})

    assert client.delete(f"/api/classes/{class_id}").status_code == 204

    assert client.get(f"/api/classes/{class_id}").status_code == 404
    assert [c["name"] for c in client.get("/api/classes").json()] == ["5-Б"]
    assert student.get("/api/auth/me").json() is None  # вхід учня скасовано
    login = {"username": "taras", "password": "sad123"}
    assert client.post("/api/auth/student/login", json=login).status_code == 401
    # Учень іншого класу не постраждав
    assert client.get(f"/api/classes/{other_class}").json()["students"][0]["username"] == "lesia"


def test_deleted_students_login_can_be_reused(client: TestClient):
    register_teacher(client)
    class_id = create_class_with_student(client, username="taras")
    client.delete(f"/api/classes/{class_id}")
    create_class_with_student(client, username="taras")  # логін знову вільний


def test_teacher_cannot_touch_another_teachers_class(client: TestClient):
    register_teacher(client, email="olena@school.ua")
    class_id = create_class_with_student(client)

    intruder = TestClient(client.app)
    register_teacher(intruder, email="petro@school.ua")
    assert intruder.patch(f"/api/classes/{class_id}", json={"name": "Хакнуто"}).status_code == 404
    assert intruder.delete(f"/api/classes/{class_id}").status_code == 404
    assert client.get(f"/api/classes/{class_id}").json()["name"] == "5-А"

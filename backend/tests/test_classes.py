from fastapi.testclient import TestClient

from tests.conftest import create_class_with_student, register_teacher


def test_teacher_creates_classes(client: TestClient):
    register_teacher(client)
    assert client.post("/api/classes", json={"name": "5-А"}).status_code == 201
    assert client.post("/api/classes", json={"name": "  5-Б  "}).status_code == 201
    assert client.get("/api/classes").json() == [
        {"id": 1, "name": "5-А", "student_count": 0},
        {"id": 2, "name": "5-Б", "student_count": 0},
    ]


def test_empty_class_name_rejected(client: TestClient):
    register_teacher(client)
    assert client.post("/api/classes", json={"name": "   "}).status_code == 422


def test_teacher_adds_students_and_sees_their_stars(client: TestClient):
    register_teacher(client)
    class_id = create_class_with_student(client, username="taras", password="sad123")
    client.post(
        f"/api/classes/{class_id}/students",
        json={"display_name": "Анна Коваль", "username": "anna", "password": "flower1"},
    )
    assert client.get("/api/classes").json()[0]["student_count"] == 2

    # Тарас грає й заробляє дві зірочки
    client.post("/api/auth/logout")
    client.post("/api/auth/student/login", json={"username": "taras", "password": "sad123"})
    client.put(
        "/api/progress",
        json={"completed": ["print-hello", "print-command"], "answers": {}, "unlocked": []},
    )

    # Вчителька бачить таблицю класу (учні за алфавітом)
    client.post("/api/auth/logout")
    client.post(
        "/api/auth/teacher/login", json={"email": "olena@school.ua", "password": "teacher-pass"}
    )
    detail = client.get(f"/api/classes/{class_id}").json()
    assert detail["name"] == "5-А"
    rows = {row["username"]: row for row in detail["students"]}
    assert [row["display_name"] for row in detail["students"]] == ["Анна Коваль", "Тарас Шевчук"]
    assert rows["taras"]["stars"] == 2
    assert rows["taras"]["completed"] == ["print-hello", "print-command"]
    assert rows["taras"]["updated_at"] is not None
    assert rows["anna"]["stars"] == 0
    assert rows["anna"]["updated_at"] is None


def test_username_must_be_unique_across_site(client: TestClient):
    register_teacher(client)
    create_class_with_student(client, username="taras")
    client.post("/api/auth/logout")

    register_teacher(client, email="other@school.ua")
    other_class = client.post("/api/classes", json={"name": "6-В"}).json()
    response = client.post(
        f"/api/classes/{other_class['id']}/students",
        json={"display_name": "Ще один Тарас", "username": "TARAS", "password": "sad123"},
    )
    assert response.status_code == 409


def test_invalid_username_rejected(client: TestClient):
    register_teacher(client)
    classroom = client.post("/api/classes", json={"name": "5-А"}).json()
    for username in ["ta", "тарас", "taras petrenko", "a" * 31]:
        response = client.post(
            f"/api/classes/{classroom['id']}/students",
            json={"display_name": "Учень", "username": username, "password": "sad123"},
        )
        assert response.status_code == 422, username


def test_teacher_cannot_see_other_teachers_class(client: TestClient):
    register_teacher(client)
    class_id = create_class_with_student(client)
    client.post("/api/auth/logout")

    register_teacher(client, email="other@school.ua")
    assert client.get("/api/classes").json() == []
    assert client.get(f"/api/classes/{class_id}").status_code == 404
    response = client.post(
        f"/api/classes/{class_id}/students",
        json={"display_name": "Чужий", "username": "intruder", "password": "sad123"},
    )
    assert response.status_code == 404


def test_students_cannot_use_teacher_pages(client: TestClient):
    register_teacher(client)
    create_class_with_student(client)
    client.post("/api/auth/logout")
    client.post("/api/auth/student/login", json={"username": "taras", "password": "sad123"})
    assert client.get("/api/classes").status_code == 403
    assert client.post("/api/classes", json={"name": "Хакери"}).status_code == 403


def test_classes_require_login(client: TestClient):
    assert client.get("/api/classes").status_code == 401


def test_teacher_sees_student_password(client: TestClient):
    register_teacher(client)
    class_id = create_class_with_student(client, username="taras", password="sad123")
    row = client.get(f"/api/classes/{class_id}").json()["students"][0]
    assert row["password"] == "sad123"


def test_password_is_not_stored_in_plain_text(client: TestClient):
    from sqlmodel import select

    from app.db import get_session
    from app.models import Student
    from main import app

    register_teacher(client)
    create_class_with_student(client, username="taras", password="sad123")
    session = next(app.dependency_overrides[get_session]())
    student = session.exec(select(Student)).one()
    assert "sad123" not in student.password_hash
    assert student.password_encrypted is not None
    assert "sad123" not in student.password_encrypted


def test_teacher_resets_student_password(client: TestClient):
    register_teacher(client)
    class_id = create_class_with_student(client, username="taras", password="sad123")
    student_id = client.get(f"/api/classes/{class_id}").json()["students"][0]["id"]

    # Учень увійшов на іншому пристрої
    student_device = TestClient(client.app)
    student_device.post("/api/auth/student/login", json={"username": "taras", "password": "sad123"})
    assert student_device.get("/api/auth/me").status_code == 200

    response = client.post(
        f"/api/classes/{class_id}/students/{student_id}/password", json={"password": "kvit777"}
    )
    assert response.status_code == 200
    assert response.json()["password"] == "kvit777"

    # Старий вхід скасовано, старий пароль не працює, новий — працює
    assert student_device.get("/api/auth/me").status_code == 401
    old = student_device.post(
        "/api/auth/student/login", json={"username": "taras", "password": "sad123"}
    )
    assert old.status_code == 401
    new = student_device.post(
        "/api/auth/student/login", json={"username": "taras", "password": "kvit777"}
    )
    assert new.status_code == 200


def test_cannot_reset_password_of_other_teachers_student(client: TestClient):
    register_teacher(client)
    class_id = create_class_with_student(client)
    student_id = client.get(f"/api/classes/{class_id}").json()["students"][0]["id"]
    client.post("/api/auth/logout")

    register_teacher(client, email="other@school.ua")
    own_class = client.post("/api/classes", json={"name": "6-В"}).json()
    for url in [
        f"/api/classes/{class_id}/students/{student_id}/password",
        f"/api/classes/{own_class['id']}/students/{student_id}/password",
    ]:
        assert client.post(url, json={"password": "hacked1"}).status_code == 404


def test_missing_columns_are_added_to_old_database(tmp_path):
    """Стара база без колонки password_encrypted оновлюється при запуску."""
    from sqlalchemy import inspect, text

    from app.db import init_db, make_engine

    engine = make_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with engine.begin() as connection:
        connection.execute(
            text(
                "CREATE TABLE student (id INTEGER PRIMARY KEY, classroom_id INTEGER, "
                "username VARCHAR, display_name VARCHAR, password_hash VARCHAR, "
                "created_at DATETIME)"
            )
        )
    init_db(engine)
    columns = {c["name"] for c in inspect(engine).get_columns("student")}
    assert "password_encrypted" in columns

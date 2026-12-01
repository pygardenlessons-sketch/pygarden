from fastapi.testclient import TestClient

from tests.conftest import create_class_with_student, register_teacher


def login_as_student(client: TestClient) -> TestClient:
    register_teacher(client)
    create_class_with_student(client, username="taras", password="sad123")
    client.post("/api/auth/logout")
    client.post("/api/auth/student/login", json={"username": "taras", "password": "sad123"})
    return client


def test_new_student_has_empty_progress(client: TestClient):
    login_as_student(client)
    assert client.get("/api/progress").json() == {"completed": [], "answers": {}, "unlocked": []}


def test_progress_is_saved_and_loaded(client: TestClient):
    login_as_student(client)
    progress = {
        "completed": ["print-hello", "print-command"],
        "answers": {"print-hello": '"Привіт, сад!"', "print-command": "print"},
        "unlocked": ["gate-sign"],
    }
    assert client.put("/api/progress", json=progress).status_code == 200
    assert client.get("/api/progress").json() == progress


def test_progress_survives_new_login(client: TestClient):
    login_as_student(client)
    client.put("/api/progress", json={"completed": ["print-hello"], "answers": {}, "unlocked": []})
    client.post("/api/auth/logout")
    client.post("/api/auth/student/login", json={"username": "taras", "password": "sad123"})
    assert client.get("/api/progress").json()["completed"] == ["print-hello"]


def test_progress_requires_login(client: TestClient):
    assert client.get("/api/progress").status_code == 401
    assert client.put("/api/progress", json={}).status_code == 401


def test_teacher_has_no_game_progress(client: TestClient):
    register_teacher(client)
    assert client.get("/api/progress").status_code == 403


def test_progress_size_is_limited(client: TestClient):
    login_as_student(client)
    huge = {"completed": [f"q{i}" for i in range(2000)], "answers": {}, "unlocked": []}
    assert client.put("/api/progress", json=huge).status_code == 422


def test_old_tab_does_not_erase_progress_from_another_tab(client: TestClient):
    """Дві вкладки: друга (стара) зберігає свою версію — квести з першої не губляться."""
    student = login_as_student(client)
    first_tab = {
        "completed": ["print-hello", "print-command"],
        "answers": {"print-hello": "a", "print-command": "b"},
        "unlocked": ["gate-sign"],
    }
    old_tab = {
        "completed": ["print-hello", "print-two-lines"],
        "answers": {"print-two-lines": "c"},
        "unlocked": [],
    }

    student.put("/api/progress", json=first_tab)
    saved = student.put("/api/progress", json=old_tab).json()

    assert saved == {
        "completed": ["print-hello", "print-command", "print-two-lines"],
        "answers": {"print-hello": "a", "print-command": "b", "print-two-lines": "c"},
        "unlocked": ["gate-sign"],
    }
    assert student.get("/api/progress").json() == saved


def test_made_up_quests_and_spots_are_dropped(client: TestClient):
    """Вигадані квести не дають зірочок, а вигадані ділянки не зберігаються."""
    student = login_as_student(client)
    fake = {
        "completed": ["print-hello", *[f"fake-{i}" for i in range(500)]],
        "answers": {"print-hello": "print", "fake-1": "x"},
        "unlocked": ["no-such-spot"],
    }
    saved = student.put("/api/progress", json=fake).json()
    assert saved == {
        "completed": ["print-hello"],
        "answers": {"print-hello": "print"},
        "unlocked": [],
    }


def test_spots_need_enough_stars(client: TestClient):
    """Ділянок не більше, ніж вистачає зірочок: решта (відновлені пізніше) відкидається."""
    student = login_as_student(client)
    progress = {
        "completed": ["print-hello", "print-command"],
        "answers": {},
        # gate-sign і gate-lantern коштують по 1, gate-door — 2: на неї зірочок уже нема
        "unlocked": ["gate-sign", "gate-door", "gate-lantern"],
    }
    saved = student.put("/api/progress", json=progress).json()
    assert saved["unlocked"] == ["gate-sign", "gate-lantern"]


def test_teacher_sees_only_real_stars(client: TestClient):
    student = login_as_student(client)
    student.put(
        "/api/progress", json={"completed": ["print-hello", "fake"], "answers": {}, "unlocked": []}
    )
    student.post("/api/auth/logout")
    student.post(
        "/api/auth/teacher/login", json={"email": "olena@school.ua", "password": "teacher-pass"}
    )
    class_id = student.get("/api/classes").json()[0]["id"]
    row = student.get(f"/api/classes/{class_id}").json()["students"][0]
    assert row["stars"] == 1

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
    first_tab = {"completed": ["q1", "q2"], "answers": {"q1": "a", "q2": "b"}, "unlocked": ["s1"]}
    old_tab = {"completed": ["q1", "q3"], "answers": {"q3": "c"}, "unlocked": []}

    student.put("/api/progress", json=first_tab)
    saved = student.put("/api/progress", json=old_tab).json()

    assert saved == {
        "completed": ["q1", "q2", "q3"],
        "answers": {"q1": "a", "q2": "b", "q3": "c"},
        "unlocked": ["s1"],
    }
    assert student.get("/api/progress").json() == saved

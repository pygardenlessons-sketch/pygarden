"""«Забули пароль?» для вчителя."""

import re
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlmodel import Session, select

from app import mailer, settings
from app.models import PasswordResetToken, utcnow
from app.rate_limit import registrations
from tests.conftest import register_teacher

EMAIL = "olena@school.ua"


@pytest.fixture
def outbox(monkeypatch) -> list[dict[str, str]]:
    """Замість справжньої відправки складаємо листи сюди."""
    sent: list[dict[str, str]] = []
    monkeypatch.setattr(
        "app.routers.password_reset.send_email",
        lambda to, subject, text: sent.append({"to": to, "subject": subject, "text": text}),
    )
    return sent


def request_link(client: TestClient, email: str = EMAIL):
    return client.post("/api/auth/teacher/forgot-password", json={"email": email})


def token_from(letter: dict[str, str]) -> str:
    match = re.search(r"/#reset/(\S+)", letter["text"])
    assert match, letter["text"]
    return match.group(1)


def test_teacher_gets_link_and_sets_new_password(client: TestClient, outbox):
    register_teacher(client, email=EMAIL)
    client.post("/api/auth/logout")

    assert request_link(client, " Olena@School.UA ").status_code == 202
    assert len(outbox) == 1
    letter = outbox[0]
    assert letter["to"] == EMAIL
    assert f"{settings.SITE_URL}/#reset/" in letter["text"]
    assert "Олена Петрівна" in letter["text"]

    response = client.post(
        "/api/auth/teacher/reset-password",
        json={"token": token_from(letter), "password": "new-secret-pass"},
    )
    assert response.status_code == 200
    assert response.json()["role"] == "teacher"  # одразу увійшов
    assert client.get("/api/auth/me").json()["login"] == EMAIL

    login = {"email": EMAIL, "password": "new-secret-pass"}
    assert client.post("/api/auth/teacher/login", json=login).status_code == 200
    old = {"email": EMAIL, "password": "teacher-pass"}
    assert client.post("/api/auth/teacher/login", json=old).status_code == 401


def test_unknown_email_gets_same_answer_and_no_letter(client: TestClient, outbox):
    register_teacher(client, email=EMAIL)
    known = request_link(client, EMAIL)
    unknown = request_link(client, "nobody@school.ua")
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert [letter["to"] for letter in outbox] == [EMAIL]


def test_link_works_only_once(client: TestClient, outbox):
    register_teacher(client, email=EMAIL)
    request_link(client)
    token = token_from(outbox[0])
    body = {"token": token, "password": "new-secret-pass"}
    assert client.post("/api/auth/teacher/reset-password", json=body).status_code == 200
    again = client.post("/api/auth/teacher/reset-password", json=body)
    assert again.status_code == 400
    assert "недійсне" in again.json()["detail"]


def test_only_the_latest_link_works(client: TestClient, outbox):
    register_teacher(client, email=EMAIL)
    request_link(client)
    request_link(client)
    first, second = token_from(outbox[0]), token_from(outbox[1])
    url = "/api/auth/teacher/reset-password"
    assert client.post(url, json={"token": first, "password": "new-secret-pass"}).status_code == 400
    assert (
        client.post(url, json={"token": second, "password": "new-secret-pass"}).status_code == 200
    )


def test_expired_link_is_rejected(client: TestClient, engine: Engine, outbox):
    register_teacher(client, email=EMAIL)
    request_link(client)
    with Session(engine) as db:
        record = db.exec(select(PasswordResetToken)).one()
        record.expires_at = utcnow() - timedelta(minutes=1)
        db.add(record)
        db.commit()
    body = {"token": token_from(outbox[0]), "password": "new-secret-pass"}
    assert client.post("/api/auth/teacher/reset-password", json=body).status_code == 400


def test_reset_logs_out_other_devices(client: TestClient, outbox):
    register_teacher(client, email=EMAIL)  # цей пристрій увійшов при реєстрації
    other_device = TestClient(client.app)
    request_link(other_device)
    body = {"token": token_from(outbox[0]), "password": "new-secret-pass"}
    other_device.post("/api/auth/teacher/reset-password", json=body)

    assert client.get("/api/auth/me").json() is None
    assert other_device.get("/api/auth/me").json()["role"] == "teacher"


def test_new_password_must_be_long_enough(client: TestClient, outbox):
    register_teacher(client, email=EMAIL)
    request_link(client)
    body = {"token": token_from(outbox[0]), "password": "short"}
    assert client.post("/api/auth/teacher/reset-password", json=body).status_code == 422


def test_too_many_letters_to_one_address_are_blocked(client: TestClient, outbox):
    register_teacher(client, email=EMAIL)
    for _ in range(3):
        assert request_link(client).status_code == 202
    blocked = request_link(client)
    assert blocked.status_code == 429
    assert len(outbox) == 3


def test_guessing_tokens_is_blocked(client: TestClient):
    url = "/api/auth/teacher/reset-password"
    for number in range(10):
        body = {"token": f"guess-token-{number}", "password": "new-secret-pass"}
        assert client.post(url, json=body).status_code == 400
    body = {"token": "guess-token-x", "password": "new-secret-pass"}
    assert client.post(url, json=body).status_code == 429


def test_mailer_without_key_only_logs(monkeypatch, caplog):
    monkeypatch.setattr(settings, "RESEND_API_KEY", "")
    with caplog.at_level("WARNING", logger="pygarden.mail"):
        mailer.send_email("olena@school.ua", "Тема", "Текст листа")
    assert "Текст листа" in caplog.text


def test_mailer_sends_request_to_resend(monkeypatch):
    captured = {}

    class FakeResponse:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def fake_urlopen(request, timeout):
        captured["url"] = request.full_url
        captured["auth"] = request.get_header("Authorization")
        captured["body"] = request.data
        return FakeResponse()

    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_test_key")
    monkeypatch.setattr(mailer.urllib.request, "urlopen", fake_urlopen)
    mailer.send_email("olena@school.ua", "Тема", "Текст")

    assert captured["url"] == "https://api.resend.com/emails"
    assert captured["auth"] == "Bearer re_test_key"
    assert b'"to": ["olena@school.ua"]' in captured["body"]


def test_one_address_gets_at_most_ten_letters_a_day(client: TestClient, outbox, monkeypatch):
    now = [1000.0]
    monkeypatch.setattr("app.rate_limit.time.monotonic", lambda: now[0])
    emails = [f"t{number}@school.ua" for number in range(11)]
    for email in emails:
        register_teacher(TestClient(client.app), email=email)
        registrations.clear()  # тут перевіряємо листи, а не ліміт реєстрацій

    for email in emails[:5]:
        assert request_link(client, email).status_code == 202
    assert request_link(client, emails[5]).status_code == 429  # 5 на годину

    now[0] += 61 * 60  # минула година
    for email in emails[5:10]:
        assert request_link(client, email).status_code == 202
    now[0] += 61 * 60  # ще година — але за добу вже 10
    assert request_link(client, emails[10]).status_code == 429
    assert len(outbox) == 10


def test_daily_total_of_letters_is_capped(client: TestClient, outbox, monkeypatch):
    monkeypatch.setattr("app.rate_limit.reset_emails_total_daily.limit", 2)
    for number in range(3):
        register_teacher(TestClient(client.app), email=f"t{number}@school.ua")

    answers = [request_link(client, f"t{number}@school.ua") for number in range(3)]

    # Відповідь та сама (не підказуємо, що ліміт вичерпано), але третій лист не пішов
    assert [a.status_code for a in answers] == [202, 202, 202]
    assert len({a.json()["detail"] for a in answers}) == 1
    assert [letter["to"] for letter in outbox] == ["t0@school.ua", "t1@school.ua"]


def test_unknown_emails_do_not_use_up_the_daily_total(client: TestClient, outbox, monkeypatch):
    monkeypatch.setattr("app.rate_limit.reset_emails_total_daily.limit", 1)
    register_teacher(client, email=EMAIL)
    request_link(client, "nobody@school.ua")
    request_link(client, EMAIL)
    assert [letter["to"] for letter in outbox] == [EMAIL]

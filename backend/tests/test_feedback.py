"""«Написати нам»: повідомлення вчителя авторам."""

import pytest
from fastapi.testclient import TestClient

from app import settings
from tests.conftest import register_teacher

EMAIL = "olena@school.ua"


@pytest.fixture
def outbox(monkeypatch) -> list[dict[str, str | None]]:
    """Замість справжньої відправки складаємо листи сюди."""
    sent: list[dict[str, str | None]] = []

    def fake_send(to: str, subject: str, text: str, reply_to: str | None = None) -> None:
        sent.append({"to": to, "subject": subject, "text": text, "reply_to": reply_to})

    monkeypatch.setattr("app.routers.feedback.send_email", fake_send)
    return sent


def send(client: TestClient, text: str = "Чи буде розділ про класи?"):
    return client.post("/api/feedback", json={"text": text})


def test_teacher_message_reaches_us_with_reply_to_teacher(client: TestClient, outbox):
    register_teacher(client, email=EMAIL)
    assert send(client, "  Чи буде розділ про класи?  ").status_code == 202
    assert outbox == [
        {
            "to": settings.FEEDBACK_TO,
            "subject": "PyGarden: повідомлення від Олена Петрівна",
            "text": outbox[0]["text"],
            "reply_to": EMAIL,
        }
    ]
    assert "Олена Петрівна <olena@school.ua>" in outbox[0]["text"]
    assert "\nЧи буде розділ про класи?\n" in outbox[0]["text"]


def test_only_teachers_can_write(client: TestClient, outbox):
    assert send(client).status_code == 401
    assert outbox == []


@pytest.mark.parametrize("text", ["", "   ", "я" * 5001])
def test_empty_or_huge_message_is_rejected(client: TestClient, outbox, text: str):
    register_teacher(client)
    assert send(client, text).status_code == 422
    assert outbox == []


def test_teacher_cannot_flood_our_inbox(client: TestClient, outbox):
    register_teacher(client)
    for _ in range(5):
        assert send(client).status_code == 202
    assert send(client).status_code == 429
    assert len(outbox) == 5

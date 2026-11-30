"""Таблиці бази даних.

Вчитель (Teacher) створює класи (Classroom), у класи додає учнів (Student).
У кожного учня — один запис прогресу (Progress). AuthSession — хто зараз увійшов.
PasswordResetToken — посилання «Забули пароль?», надіслане вчителю на пошту.
"""

from datetime import UTC, datetime

from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    """Поточний час у UTC (з часовим поясом — так дати однозначні)."""
    return datetime.now(UTC)


class Teacher(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    email: str = Field(unique=True, index=True)
    name: str
    password_hash: str
    created_at: datetime = Field(default_factory=utcnow)


class Classroom(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    teacher_id: int = Field(foreign_key="teacher.id", index=True)
    name: str
    created_at: datetime = Field(default_factory=utcnow)


class Student(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    classroom_id: int = Field(foreign_key="classroom.id", index=True)
    # Логін унікальний на весь сайт: учень входить лише за логіном і паролем
    username: str = Field(unique=True, index=True)
    display_name: str
    password_hash: str
    # Зашифрована копія пароля, щоб вчитель міг його бачити (див. app/password_box.py)
    password_encrypted: str | None = None
    created_at: datetime = Field(default_factory=utcnow)


class Progress(SQLModel, table=True):
    student_id: int = Field(foreign_key="student.id", primary_key=True)
    # Прогрес гри як JSON: {"completed": [...], "answers": {...}, "unlocked": [...]}
    data: str = "{}"
    # Скільки зірочок зароблено (кількість пройдених квестів) — для таблиці вчителя
    stars: int = 0
    updated_at: datetime = Field(default_factory=utcnow)


class AuthSession(SQLModel, table=True):
    # Зберігаємо не сам токен, а його хеш: якщо базу вкрадуть, увійти за ним не вийде
    token_hash: str = Field(primary_key=True)
    role: str  # "teacher" або "student"
    user_id: int = Field(index=True)
    expires_at: datetime


class PasswordResetToken(SQLModel, table=True):
    """Одноразове посилання для нового пароля вчителя. Як і для сесій — зберігаємо лише хеш."""

    token_hash: str = Field(primary_key=True)
    teacher_id: int = Field(foreign_key="teacher.id", index=True)
    expires_at: datetime

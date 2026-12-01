"""Що API приймає й повертає. Pydantic сам перевіряє дані й повертає помилку 422."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field, StringConstraints


def _normalize_login(value: object) -> object:
    """Логін і пошту порівнюємо без урахування регістру й пробілів по краях."""
    return value.strip().lower() if isinstance(value, str) else value


# Обрізаємо пробіли по краях; повідомлення про помилки показує фронтенд
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Email = Annotated[
    str,
    BeforeValidator(_normalize_login),
    StringConstraints(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"),
]
# Логін учня: латинські літери, цифри, крапка, дефіс, підкреслення — від 3 до 30 символів
Username = Annotated[
    str,
    BeforeValidator(_normalize_login),
    StringConstraints(pattern=r"^[a-z0-9._-]{3,30}$"),
]
TeacherPassword = Annotated[str, StringConstraints(min_length=8, max_length=200)]
# Учням (часто дітям) — коротший мінімум; пароль їм видає вчитель
StudentPassword = Annotated[str, StringConstraints(min_length=6, max_length=200)]


# ---------- Вхід ----------


class TeacherRegister(BaseModel):
    email: Email
    name: Name
    password: TeacherPassword


class TeacherLogin(BaseModel):
    email: Email
    password: str


class DeleteAccount(BaseModel):
    password: str


class ForgotPassword(BaseModel):
    email: Email


class ResetPassword(BaseModel):
    token: Annotated[str, StringConstraints(min_length=10, max_length=200)]
    password: TeacherPassword


class TeacherMessage(BaseModel):
    """Повідомлення вчителя авторам PyGarden."""

    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]


class StudentLogin(BaseModel):
    username: Username
    password: str


class Me(BaseModel):
    role: Literal["teacher", "student"]
    id: int
    name: str
    # Для вчителя — пошта, для учня — логін
    login: str


# ---------- Прогрес ----------


class ProgressData(BaseModel):
    """Те саме, що зберігає гра у браузері (див. frontend/src/game/progress.ts)."""

    completed: list[Annotated[str, StringConstraints(max_length=100)]] = Field(
        default_factory=list, max_length=1000
    )
    answers: dict[str, Annotated[str, StringConstraints(max_length=10_000)]] = Field(
        default_factory=dict, max_length=1000
    )
    unlocked: list[Annotated[str, StringConstraints(max_length=100)]] = Field(
        default_factory=list, max_length=1000
    )


# ---------- Класи й учні ----------


class ClassroomCreate(BaseModel):
    name: Name


class ClassroomSummary(BaseModel):
    id: int
    name: str
    student_count: int


class StudentCreate(BaseModel):
    display_name: Name
    username: Username
    password: StudentPassword


class StudentRow(BaseModel):
    """Рядок у таблиці вчителя."""

    id: int
    display_name: str
    username: str
    # Пароль бачить лише вчитель; None — якщо його не збережено (учень створений раніше)
    password: str | None
    stars: int
    completed: list[str]
    updated_at: datetime | None


class StudentUpdate(BaseModel):
    """Що змінити в учні. Не вказане поле лишається як було."""

    display_name: Name | None = None
    username: Username | None = None
    password: StudentPassword | None = None


class PasswordReset(BaseModel):
    password: StudentPassword


class ClassroomDetail(BaseModel):
    id: int
    name: str
    students: list[StudentRow]

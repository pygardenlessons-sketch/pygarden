"""Сесії: вхід, вихід і визначення, хто робить запит.

Після входу браузер отримує cookie з випадковим токеном. Cookie httpOnly —
JavaScript на сторінці його не бачить, тож украсти його через шкідливий скрипт складно.
"""

from dataclasses import dataclass
from datetime import timedelta
from typing import Annotated, Literal

from fastapi import Cookie, Depends, HTTPException, Response, status
from sqlmodel import Session, delete

from app.db import get_session
from app.models import AuthSession, Student, Teacher, utcnow
from app.security import new_token, token_hash
from app.settings import COOKIE_SECURE, SESSION_DAYS

COOKIE_NAME = "pygarden_session"

Role = Literal["teacher", "student"]
DbSession = Annotated[Session, Depends(get_session)]


def start_session(db: Session, response: Response, role: Role, user_id: int) -> None:
    token = new_token()
    db.add(
        AuthSession(
            token_hash=token_hash(token),
            role=role,
            user_id=user_id,
            expires_at=utcnow() + timedelta(days=SESSION_DAYS),
        )
    )
    db.commit()
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=SESSION_DAYS * 24 * 3600,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
    )


def end_session(db: Session, response: Response, token: str | None) -> None:
    if token:
        db.exec(delete(AuthSession).where(AuthSession.token_hash == token_hash(token)))
        db.commit()
    response.delete_cookie(COOKIE_NAME)


@dataclass
class CurrentUser:
    role: Role
    user: Teacher | Student


def _not_logged_in() -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, "Потрібно увійти")


def find_current_user(
    db: DbSession,
    pygarden_session: Annotated[str | None, Cookie()] = None,
) -> CurrentUser | None:
    """Хто робить запит; None — гість (не входив або вхід уже недійсний)."""
    if not pygarden_session:
        return None
    session = db.get(AuthSession, token_hash(pygarden_session))
    if session is None or session.expires_at < utcnow():
        return None

    model = Teacher if session.role == "teacher" else Student
    user = db.get(model, session.user_id)
    if user is None:
        return None
    return CurrentUser(role=session.role, user=user)  # type: ignore[arg-type]


def get_current_user(
    current: Annotated[CurrentUser | None, Depends(find_current_user)],
) -> CurrentUser:
    if current is None:
        raise _not_logged_in()
    return current


def require_teacher(current: Annotated[CurrentUser, Depends(get_current_user)]) -> Teacher:
    if current.role != "teacher":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Це доступно лише вчителям")
    return current.user  # type: ignore[return-value]


def require_student(current: Annotated[CurrentUser, Depends(get_current_user)]) -> Student:
    if current.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Прогрес гри зберігається лише для учнів")
    return current.user  # type: ignore[return-value]


CurrentTeacher = Annotated[Teacher, Depends(require_teacher)]
CurrentStudent = Annotated[Student, Depends(require_student)]

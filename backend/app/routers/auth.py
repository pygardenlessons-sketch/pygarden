"""Реєстрація вчителя, вхід учня й вчителя, вихід."""

from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from sqlmodel import select

from app.auth import (
    COOKIE_NAME,
    CurrentUser,
    DbSession,
    end_session,
    find_current_user,
    start_session,
)
from app.models import Student, Teacher
from app.rate_limit import (
    check,
    client_ip,
    failed_logins,
    failed_logins_per_ip,
    registrations,
)
from app.schemas import Me, StudentLogin, TeacherLogin, TeacherRegister
from app.security import DUMMY_HASH, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["Вхід"])

WRONG_CREDENTIALS = "Невірний логін або пароль"


class LoginGuard:
    """Обмеження невдалих спроб входу (див. app/rate_limit.py)."""

    def __init__(self, request: Request, login: str) -> None:
        self.ip = client_ip(request)
        self.key = f"{self.ip}|{login}"
        check(failed_logins_per_ip, self.ip)
        check(failed_logins, self.key)

    def failed(self) -> HTTPException:
        failed_logins.hit(self.key)
        failed_logins_per_ip.hit(self.ip)
        return HTTPException(status.HTTP_401_UNAUTHORIZED, WRONG_CREDENTIALS)

    def succeeded(self) -> None:
        failed_logins.reset(self.key)


def me_of(role: str, user: Teacher | Student) -> Me:
    if isinstance(user, Teacher):
        return Me(role="teacher", id=user.id, name=user.name, login=user.email)  # type: ignore[arg-type]
    return Me(role="student", id=user.id, name=user.display_name, login=user.username)  # type: ignore[arg-type]


@router.post("/teacher/register", status_code=status.HTTP_201_CREATED)
def register_teacher(
    data: TeacherRegister, db: DbSession, request: Request, response: Response
) -> Me:
    ip = client_ip(request)
    check(registrations, ip)
    registrations.hit(ip)
    if db.exec(select(Teacher).where(Teacher.email == data.email)).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Вчитель із такою поштою вже зареєстрований")
    teacher = Teacher(email=data.email, name=data.name, password_hash=hash_password(data.password))
    db.add(teacher)
    db.commit()
    db.refresh(teacher)
    start_session(db, response, "teacher", teacher.id)  # type: ignore[arg-type]
    return me_of("teacher", teacher)


@router.post("/teacher/login")
def login_teacher(data: TeacherLogin, db: DbSession, request: Request, response: Response) -> Me:
    guard = LoginGuard(request, data.email)
    teacher = db.exec(select(Teacher).where(Teacher.email == data.email)).first()
    # Перевіряємо пароль навіть для неіснуючої пошти — щоб вхід тривав однаково довго
    if not verify_password(data.password, teacher.password_hash if teacher else DUMMY_HASH):
        raise guard.failed()
    assert teacher is not None
    guard.succeeded()
    start_session(db, response, "teacher", teacher.id)  # type: ignore[arg-type]
    return me_of("teacher", teacher)


@router.post("/student/login")
def login_student(data: StudentLogin, db: DbSession, request: Request, response: Response) -> Me:
    guard = LoginGuard(request, data.username)
    student = db.exec(select(Student).where(Student.username == data.username)).first()
    if not verify_password(data.password, student.password_hash if student else DUMMY_HASH):
        raise guard.failed()
    assert student is not None
    guard.succeeded()
    start_session(db, response, "student", student.id)  # type: ignore[arg-type]
    return me_of("student", student)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    db: DbSession,
    response: Response,
    pygarden_session: Annotated[str | None, Cookie(alias=COOKIE_NAME)] = None,
) -> None:
    end_session(db, response, pygarden_session)


@router.get("/me")
def me(current: Annotated[CurrentUser | None, Depends(find_current_user)]) -> Me | None:
    """Хто зараз увійшов. Для гостя — null (це не помилка: гість теж грає)."""
    return me_of(current.role, current.user) if current else None

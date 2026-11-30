"""Кабінет вчителя: класи, учні та їхній прогрес."""

import json

from fastapi import APIRouter, HTTPException, status
from sqlmodel import Session, delete, func, select

from app.auth import CurrentTeacher, DbSession
from app.models import AuthSession, Classroom, Progress, Student, Teacher
from app.password_box import decrypt_password, encrypt_password
from app.schemas import (
    ClassroomCreate,
    ClassroomDetail,
    ClassroomSummary,
    PasswordReset,
    StudentCreate,
    StudentRow,
    StudentUpdate,
)
from app.security import hash_password

router = APIRouter(prefix="/api/classes", tags=["Класи"])


def own_classroom(db: Session, teacher: Teacher, classroom_id: int) -> Classroom:
    """Клас цього вчителя. Чужий клас — так само «не знайдено», щоб не підказувати, що він існує."""
    classroom = db.get(Classroom, classroom_id)
    if classroom is None or classroom.teacher_id != teacher.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Клас не знайдено")
    return classroom


@router.get("")
def list_classes(teacher: CurrentTeacher, db: DbSession) -> list[ClassroomSummary]:
    rows = db.exec(
        select(Classroom, func.count(Student.id))  # type: ignore[arg-type]
        .join(Student, isouter=True)
        .where(Classroom.teacher_id == teacher.id)
        .group_by(Classroom.id)  # type: ignore[arg-type]
        .order_by(Classroom.created_at)  # type: ignore[arg-type]
    ).all()
    return [
        ClassroomSummary(id=c.id, name=c.name, student_count=count)  # type: ignore[arg-type]
        for c, count in rows
    ]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_class(data: ClassroomCreate, teacher: CurrentTeacher, db: DbSession) -> ClassroomSummary:
    classroom = Classroom(teacher_id=teacher.id, name=data.name)  # type: ignore[arg-type]
    db.add(classroom)
    db.commit()
    db.refresh(classroom)
    return ClassroomSummary(id=classroom.id, name=classroom.name, student_count=0)  # type: ignore[arg-type]


@router.get("/{classroom_id}")
def get_class(classroom_id: int, teacher: CurrentTeacher, db: DbSession) -> ClassroomDetail:
    classroom = own_classroom(db, teacher, classroom_id)
    rows = db.exec(
        select(Student, Progress)
        .join(Progress, isouter=True)
        .where(Student.classroom_id == classroom.id)
        .order_by(Student.display_name)  # type: ignore[arg-type]
    ).all()
    students = [student_row(student, progress) for student, progress in rows]
    return ClassroomDetail(id=classroom.id, name=classroom.name, students=students)  # type: ignore[arg-type]


@router.patch("/{classroom_id}")
def rename_class(
    classroom_id: int, data: ClassroomCreate, teacher: CurrentTeacher, db: DbSession
) -> ClassroomSummary:
    """Перейменувати клас."""
    classroom = own_classroom(db, teacher, classroom_id)
    classroom.name = data.name
    db.add(classroom)
    db.commit()
    count = db.exec(
        select(func.count(Student.id)).where(Student.classroom_id == classroom.id)  # type: ignore[arg-type]
    ).one()
    return ClassroomSummary(id=classroom.id, name=classroom.name, student_count=count)  # type: ignore[arg-type]


@router.delete("/{classroom_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_class(classroom_id: int, teacher: CurrentTeacher, db: DbSession) -> None:
    """Видалити клас разом з усіма його учнями, їхнім прогресом і входами. Скасувати не можна."""
    remove_classroom(db, own_classroom(db, teacher, classroom_id))
    db.commit()


def remove_classroom(db: Session, classroom: Classroom) -> None:
    """Видалити клас, його учнів, їхній прогрес і входи (без commit — його робить виклик)."""
    student_ids = db.exec(select(Student.id).where(Student.classroom_id == classroom.id)).all()
    if student_ids:
        db.exec(
            delete(AuthSession).where(
                AuthSession.role == "student",
                AuthSession.user_id.in_(student_ids),  # type: ignore[union-attr]
            )
        )
        db.exec(delete(Progress).where(Progress.student_id.in_(student_ids)))  # type: ignore[union-attr]
        db.exec(delete(Student).where(Student.classroom_id == classroom.id))
    db.delete(classroom)


@router.post("/{classroom_id}/students", status_code=status.HTTP_201_CREATED)
def create_student(
    classroom_id: int, data: StudentCreate, teacher: CurrentTeacher, db: DbSession
) -> StudentRow:
    classroom = own_classroom(db, teacher, classroom_id)
    if db.exec(select(Student).where(Student.username == data.username)).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Такий логін уже зайнятий — придумай інший")
    student = Student(
        classroom_id=classroom.id,  # type: ignore[arg-type]
        username=data.username,
        display_name=data.display_name,
        password_hash=hash_password(data.password),
        password_encrypted=encrypt_password(data.password),
    )
    db.add(student)
    db.commit()
    db.refresh(student)
    return student_row(student, None)


def own_student(db: Session, teacher: Teacher, classroom_id: int, student_id: int) -> Student:
    """Учень із класу цього вчителя — або 404."""
    classroom = own_classroom(db, teacher, classroom_id)
    student = db.get(Student, student_id)
    if student is None or student.classroom_id != classroom.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Учня не знайдено")
    return student


def set_password(db: Session, student: Student, password: str) -> None:
    """Новий пароль учня. Усі старі входи учня скасовуються — доведеться увійти з новим."""
    student.password_hash = hash_password(password)
    student.password_encrypted = encrypt_password(password)
    for session in db.exec(
        select(AuthSession).where(AuthSession.role == "student", AuthSession.user_id == student.id)
    ):
        db.delete(session)


@router.patch("/{classroom_id}/students/{student_id}")
def update_student(
    classroom_id: int,
    student_id: int,
    data: StudentUpdate,
    teacher: CurrentTeacher,
    db: DbSession,
) -> StudentRow:
    """Змінити ім'я, логін і/або пароль учня. Поля, яких немає в запиті, не змінюються."""
    student = own_student(db, teacher, classroom_id, student_id)
    if data.username is not None and data.username != student.username:
        taken = db.exec(select(Student).where(Student.username == data.username)).first()
        if taken:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Такий логін уже зайнятий — придумай інший"
            )
        student.username = data.username
    if data.display_name is not None:
        student.display_name = data.display_name
    if data.password is not None:
        set_password(db, student, data.password)
    db.add(student)
    db.commit()
    db.refresh(student)
    return student_row(student, db.get(Progress, student.id))


@router.post("/{classroom_id}/students/{student_id}/password")
def reset_password(
    classroom_id: int,
    student_id: int,
    data: PasswordReset,
    teacher: CurrentTeacher,
    db: DbSession,
) -> StudentRow:
    """Задати учню новий пароль (наприклад, якщо забув). Старі входи учня скасовуються."""
    student = own_student(db, teacher, classroom_id, student_id)
    set_password(db, student, data.password)
    db.add(student)
    db.commit()
    return student_row(student, db.get(Progress, student.id))


@router.delete("/{classroom_id}/students/{student_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_student(
    classroom_id: int, student_id: int, teacher: CurrentTeacher, db: DbSession
) -> None:
    """Видалити учня разом із прогресом і входами. Скасувати це не можна."""
    student = own_student(db, teacher, classroom_id, student_id)
    db.exec(
        delete(AuthSession).where(AuthSession.role == "student", AuthSession.user_id == student.id)
    )
    db.exec(delete(Progress).where(Progress.student_id == student.id))
    db.delete(student)
    db.commit()


def student_row(student: Student, progress: Progress | None) -> StudentRow:
    completed = json.loads(progress.data).get("completed", []) if progress else []
    return StudentRow(
        id=student.id,  # type: ignore[arg-type]
        display_name=student.display_name,
        username=student.username,
        password=decrypt_password(student.password_encrypted),
        stars=progress.stars if progress else 0,
        completed=completed,
        updated_at=progress.updated_at if progress else None,
    )

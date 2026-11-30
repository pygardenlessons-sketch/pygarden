"""«Забули пароль?» для вчителя: лист із посиланням → новий пароль.

1. Вчитель вводить пошту → якщо такий вчитель є, надсилаємо лист із посиланням
   https://pygarden.com/#reset/<токен>. Відповідь однакова, є така пошта чи ні,
   щоб сторонні не могли перевіряти, хто зареєстрований.
2. За посиланням вчитель задає новий пароль → його старі входи скасовуються,
   а сам він одразу входить із новим паролем.

Посилання одноразове й діє 1 годину. У базі зберігається лише хеш токена.
Скільки листів можна попросити — див. ліміти «Забули пароль?» в app/rate_limit.py.
"""

import logging
from datetime import timedelta

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response, status
from sqlmodel import delete, select

from app import settings
from app.auth import DbSession, start_session
from app.mailer import send_email
from app.models import AuthSession, PasswordResetToken, Teacher, utcnow
from app.rate_limit import (
    check,
    client_ip,
    failed_resets,
    reset_emails_total_daily,
    reset_requests_per_email,
    reset_requests_per_email_daily,
    reset_requests_per_ip,
    reset_requests_per_ip_daily,
)
from app.routers.auth import me_of
from app.schemas import ForgotPassword, Me, ResetPassword
from app.security import hash_password, new_token, token_hash

router = APIRouter(prefix="/api/auth/teacher", tags=["Вхід"])
logger = logging.getLogger("pygarden.mail")

GLOBAL_KEY = "all"

TOKEN_LIFETIME = timedelta(hours=1)
LINK_INVALID = "Посилання недійсне або застаріло. Попроси новий лист на сторінці входу."


def reset_email_text(name: str, link: str) -> str:
    return (
        f"Вітаємо, {name}!\n\n"
        "Хтось (сподіваємось, ви) попросив змінити пароль до кабінету вчителя в PyGarden.\n"
        "Щоб задати новий пароль, відкрийте посилання (воно діє 1 годину):\n\n"
        f"{link}\n\n"
        "Якщо ви не просили змінити пароль — просто проігноруйте цей лист,\n"
        "ваш нинішній пароль працюватиме як і раніше.\n\n"
        "— PyGarden 🌱"
    )


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(
    data: ForgotPassword, db: DbSession, request: Request, background: BackgroundTasks
) -> dict[str, str]:
    ip = client_ip(request)
    per_ip = (reset_requests_per_ip, reset_requests_per_ip_daily)
    per_email = (reset_requests_per_email, reset_requests_per_email_daily)
    for limiter in per_ip:
        check(limiter, ip)
    for limiter in per_email:
        check(limiter, data.email)
    for limiter in per_ip:
        limiter.hit(ip)
    for limiter in per_email:
        limiter.hit(data.email)

    teacher = db.exec(select(Teacher).where(Teacher.email == data.email)).first()
    if teacher is not None and reset_emails_total_daily.retry_after(GLOBAL_KEY):
        # Загальний денний ліміт листів вичерпано. Відповідаємо як завжди (щоб не
        # підказувати, чи є така пошта), але лист не надсилаємо.
        logger.warning("Денний ліміт листів «Забули пароль?» вичерпано — лист не надіслано")
        teacher = None
    if teacher is not None:
        reset_emails_total_daily.hit(GLOBAL_KEY)
        # Діє лише останнє посилання — попередні скасовуємо
        db.exec(delete(PasswordResetToken).where(PasswordResetToken.teacher_id == teacher.id))
        token = new_token()
        db.add(
            PasswordResetToken(
                token_hash=token_hash(token),
                teacher_id=teacher.id,  # type: ignore[arg-type]
                expires_at=utcnow() + TOKEN_LIFETIME,
            )
        )
        db.commit()
        link = f"{settings.SITE_URL}/#reset/{token}"
        # Лист надсилаємо вже після відповіді: так відповідь приходить однаково швидко,
        # є така пошта чи ні
        background.add_task(
            send_email,
            teacher.email,
            "PyGarden: новий пароль",
            reset_email_text(teacher.name, link),
        )

    return {"detail": "Якщо ця пошта зареєстрована в PyGarden, ми надіслали на неї лист."}


@router.post("/reset-password")
def reset_password(data: ResetPassword, db: DbSession, request: Request, response: Response) -> Me:
    ip = client_ip(request)
    check(failed_resets, ip)

    record = db.get(PasswordResetToken, token_hash(data.token))
    teacher = db.get(Teacher, record.teacher_id) if record else None
    if record is None or teacher is None or record.expires_at < utcnow():
        failed_resets.hit(ip)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, LINK_INVALID)

    teacher.password_hash = hash_password(data.password)
    db.add(teacher)
    # Посилання одноразове, а старі входи (можливо, чужі) більше не діють
    db.exec(delete(PasswordResetToken).where(PasswordResetToken.teacher_id == teacher.id))
    db.exec(
        delete(AuthSession).where(AuthSession.role == "teacher", AuthSession.user_id == teacher.id)
    )
    db.commit()

    start_session(db, response, "teacher", teacher.id)  # type: ignore[arg-type]
    return me_of("teacher", teacher)

"""«Написати нам»: вчитель надсилає авторам PyGarden питання чи повідомлення.

Лист іде на settings.FEEDBACK_TO, а «Відповісти» в поштовій скриньці відповідає
одразу вчителю (reply_to — його пошта). Писати можуть лише зареєстровані вчителі,
і не частіше, ніж дозволяють ліміти в app/rate_limit.py.
"""

from fastapi import APIRouter, BackgroundTasks, HTTPException, status

from app import settings
from app.auth import CurrentTeacher
from app.mailer import send_email
from app.rate_limit import (
    check,
    messages_per_teacher,
    messages_per_teacher_daily,
    messages_total_daily,
)
from app.schemas import TeacherMessage

router = APIRouter(prefix="/api/feedback", tags=["Повідомлення"])

GLOBAL_KEY = "all"


def message_text(name: str, email: str, text: str) -> str:
    return f"Від: {name} <{email}>\n\n{text}\n\n— Надіслано з кабінету вчителя PyGarden"


@router.post("", status_code=status.HTTP_202_ACCEPTED)
def send_message(
    data: TeacherMessage, teacher: CurrentTeacher, background: BackgroundTasks
) -> dict[str, str]:
    key = str(teacher.id)
    for limiter in (messages_per_teacher, messages_per_teacher_daily):
        check(limiter, key)
    if messages_total_daily.retry_after(GLOBAL_KEY):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Сьогодні вже надіслано забагато повідомлень. Спробуй завтра "
            f"або напиши на {settings.FEEDBACK_TO}.",
        )
    for limiter in (messages_per_teacher, messages_per_teacher_daily):
        limiter.hit(key)
    messages_total_daily.hit(GLOBAL_KEY)

    background.add_task(
        send_email,
        settings.FEEDBACK_TO,
        f"PyGarden: повідомлення від {teacher.name}",
        message_text(teacher.name, teacher.email, data.text),
        reply_to=teacher.email,
    )
    return {"detail": "Повідомлення надіслано. Відповідь прийде на твою пошту."}

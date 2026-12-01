"""Прогрес гри учня: завантажити й зберегти."""

import json

from fastapi import APIRouter, HTTPException, status
from pydantic import ValidationError

from app.auth import CurrentStudent, DbSession
from app.course import clean_progress
from app.models import Progress, utcnow
from app.schemas import ProgressData

router = APIRouter(prefix="/api/progress", tags=["Прогрес"])


@router.get("")
def get_progress(student: CurrentStudent, db: DbSession) -> ProgressData:
    progress = db.get(Progress, student.id)
    if progress is None:
        return ProgressData()
    return ProgressData.model_validate(json.loads(progress.data))


def merge(saved: ProgressData, incoming: ProgressData) -> ProgressData:
    """Об'єднати збережений прогрес із новим.

    Прогрес у грі лише росте: пройдений квест не «скасовується», відновлена ділянка
    не заростає знову. Тому нічого не викидаємо, а додаємо нове до збереженого.
    Так стара вкладка (чи другий пристрій) не затре квести, пройдені деінде.
    """

    def union(first: list[str], second: list[str]) -> list[str]:
        return list(dict.fromkeys([*first, *second]))  # без повторів, порядок зберігається

    # Квести й ділянки, яких у грі немає (або ділянки без зірочок на них), відкидаємо:
    # інакше одним запитом можна «заробити» скільки завгодно зірочок
    completed, answers, unlocked = clean_progress(
        union(saved.completed, incoming.completed),
        {**saved.answers, **incoming.answers},
        union(saved.unlocked, incoming.unlocked),
    )
    return ProgressData.model_construct(completed=completed, answers=answers, unlocked=unlocked)


@router.put("")
def save_progress(data: ProgressData, student: CurrentStudent, db: DbSession) -> ProgressData:
    """Зберегти прогрес (об'єднавши зі збереженим). Повертає те, що тепер на сервері."""
    progress = db.get(Progress, student.id) or Progress(student_id=student.id)  # type: ignore[arg-type]
    saved = ProgressData.model_validate(json.loads(progress.data or "{}"))
    merged = merge(saved, data)
    try:
        ProgressData.model_validate(merged.model_dump())  # ті самі обмеження розміру
    except ValidationError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Прогрес завеликий") from error

    progress.data = merged.model_dump_json()
    progress.stars = len(merged.completed)
    progress.updated_at = utcnow()
    db.add(progress)
    db.commit()
    return merged

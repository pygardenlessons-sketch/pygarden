"""Прогрес гри учня: завантажити й зберегти."""

import json

from fastapi import APIRouter

from app.auth import CurrentStudent, DbSession
from app.models import Progress, utcnow
from app.schemas import ProgressData

router = APIRouter(prefix="/api/progress", tags=["Прогрес"])


@router.get("")
def get_progress(student: CurrentStudent, db: DbSession) -> ProgressData:
    progress = db.get(Progress, student.id)
    if progress is None:
        return ProgressData()
    return ProgressData.model_validate(json.loads(progress.data))


@router.put("")
def save_progress(data: ProgressData, student: CurrentStudent, db: DbSession) -> ProgressData:
    progress = db.get(Progress, student.id) or Progress(student_id=student.id)  # type: ignore[arg-type]
    progress.data = data.model_dump_json()
    progress.stars = len(set(data.completed))
    progress.updated_at = utcnow()
    db.add(progress)
    db.commit()
    return data

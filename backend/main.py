import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.auth import DbSession
from app.db import init_db
from app.routers import auth, classes, feedback, password_reset, progress
from app.settings import ALLOWED_ORIGINS, SITE_URL


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    init_db()  # створити таблиці при першому запуску
    yield


app = FastAPI(title="PyGarden API", lifespan=lifespan)

if ALLOWED_ORIGINS:
    # Дозволити сайту з іншої адреси (наприклад, pygarden.com) звертатися до API з cookie
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

app.include_router(auth.router)
app.include_router(password_reset.router)
app.include_router(progress.router)
app.include_router(classes.router)
app.include_router(feedback.router)


@app.get("/", include_in_schema=False)
def home() -> RedirectResponse:
    """Сама гра живе на pygarden.com, а тут лише API — відправляємо туди."""
    return RedirectResponse(SITE_URL)


@app.get("/api/health")
def health(db: DbSession, response: Response) -> dict[str, str]:
    """Чи живий сервер і чи відповідає база. Сюди дивляться монітор і deploy/update.sh."""
    try:
        db.exec(text("SELECT 1"))  # type: ignore[call-overload]
    except SQLAlchemyError:
        logging.getLogger("pygarden").exception("Health check: база даних не відповідає")
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return {"status": "error", "database": "unavailable"}
    return {"status": "ok"}

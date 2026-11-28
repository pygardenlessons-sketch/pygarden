from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse

from app.db import init_db
from app.routers import auth, classes, progress
from app.settings import ALLOWED_ORIGINS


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
app.include_router(progress.router)
app.include_router(classes.router)


@app.get("/", response_class=HTMLResponse)
def home() -> str:
    return """
    <!DOCTYPE html>
    <html lang="uk">
    <head>
        <meta charset="UTF-8">
        <title>PyGarden</title>
    </head>
    <body style="font-family: sans-serif; text-align: center; margin-top: 20vh;">
        <h1>Привіт! 🌱</h1>
        <p>Тут скоро виросте сад, який навчить тебе Python.</p>
    </body>
    </html>
    """


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}

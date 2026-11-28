# Базовий образ: офіційний Python, полегшена версія
FROM python:3.13-slim

# Не створювати .pyc-файли та одразу виводити логи (без буферизації)
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# Робоча папка всередині контейнера
WORKDIR /app

# Спершу лише залежності: Docker закешує цей шар,
# і при зміні коду пакети не перевстановлюватимуться
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Тепер решта коду
COPY . .

# Запускаємо не від root — так безпечніше
RUN useradd --create-home appuser \
    && mkdir -p /app/data \
    && chown appuser /app/data
USER appuser

# Тут лежить ключ шифрування паролів (password.key) або файл SQLite, якщо
# сервер запущено без PostgreSQL. У docker-compose сюди підключено том,
# щоб дані не зникали при перезбиранні контейнера
VOLUME /app/data

EXPOSE 8000

# 0.0.0.0 — щоб сервер був доступний ззовні контейнера
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

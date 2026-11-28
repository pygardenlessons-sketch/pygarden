"""Зашифроване зберігання паролів учнів — щоб вчитель міг їх бачити.

Для входу пароль, як і раніше, перевіряється за хешем (Student.password_hash).
Окремо зберігається його зашифрована копія (Student.password_encrypted), яку
може розшифрувати лише сервер із ключем. Ключ лежить НЕ в базі: якщо колись
витече лише база, паролів у ній не прочитати.

Звідки береться ключ:
  - змінна оточення PASSWORD_ENCRYPTION_KEY (на сервері — так);
  - інакше файл password.key поруч із базою (створюється сам — зручно локально).
"""

import os
from functools import cache
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

from app.settings import DATABASE_URL


def _key_file() -> Path:
    db_path = (
        DATABASE_URL.removeprefix("sqlite:///")
        if DATABASE_URL.startswith("sqlite:///")
        else "data/x"
    )
    return Path(db_path).parent / "password.key"


@cache
def _fernet() -> Fernet:
    key = os.getenv("PASSWORD_ENCRYPTION_KEY")
    if not key:
        path = _key_file()
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(Fernet.generate_key())
        key = path.read_text().strip()
    return Fernet(key)


def encrypt_password(password: str) -> str:
    return _fernet().encrypt(password.encode()).decode()


def decrypt_password(token: str | None) -> str | None:
    """None — якщо пароль не збережено (учень створений раніше) або ключ змінився."""
    if not token:
        return None
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken:
        return None

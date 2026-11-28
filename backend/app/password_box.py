"""Зашифроване зберігання паролів учнів — щоб вчитель міг їх бачити.

Для входу пароль, як і раніше, перевіряється за хешем (Student.password_hash).
Окремо зберігається його зашифрована копія (Student.password_encrypted), яку
може розшифрувати лише сервер із ключем. Ключ лежить НЕ в базі: якщо колись
витече лише база, паролів у ній не прочитати.

Звідки береться ключ:
  - змінна оточення PASSWORD_ENCRYPTION_KEY (на сервері — так);
  - інакше файл data/password.key (створюється сам — зручно локально;
    у Docker папка data/ лежить у томі pygarden-data).
"""

import os
from functools import cache
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

KEY_FILE = Path("data/password.key")


@cache
def _fernet() -> Fernet:
    key = os.getenv("PASSWORD_ENCRYPTION_KEY")
    if not key:
        path = KEY_FILE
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

"""Паролі й токени сесій.

Паролі хешуються алгоритмом scrypt зі стандартної бібліотеки Python: він навмисно
повільний і вимагає багато пам'яті, тож підбирати паролі перебором дуже дорого.
"""

import hashlib
import hmac
import secrets

# Параметри scrypt (рекомендовані значення для інтерактивного входу)
_N, _R, _P = 2**14, 8, 1
_SALT_BYTES = 16


def hash_password(password: str) -> str:
    """Хеш пароля у форматі scrypt$сіль$хеш (сіль — випадкова для кожного пароля)."""
    salt = secrets.token_bytes(_SALT_BYTES)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algorithm, salt_hex, digest_hex = stored.split("$")
    except ValueError:
        return False
    if algorithm != "scrypt":
        return False
    digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt_hex), n=_N, r=_R, p=_P)
    # Порівняння за сталий час — щоб за швидкістю відповіді не можна було нічого вгадати
    return hmac.compare_digest(digest.hex(), digest_hex)


# Хеш, з яким порівнюємо пароль, коли такого користувача немає: так вхід із
# неіснуючим логіном триває стільки ж, скільки з існуючим.
DUMMY_HASH = hash_password("dummy-password")


def new_token() -> str:
    """Випадковий токен сесії, який зберігається в cookie браузера."""
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()

"""Обмеження кількості спроб: щоб пароль не можна було підбирати перебором.

Лічильники живуть у пам'яті сервера. Нам цього достатньо: працює один процес API.
Після перезапуску сервера лічильники обнуляються — це не страшно.

Учні одного класу часто сидять за однією IP-адресою школи, тому ліміти на IP
щедрі, а суворий ліміт — на пару «IP + логін»: так один учень, який помиляється
з паролем, не заблокує вхід усьому класу.
"""

import math
import time
from collections import deque
from threading import Lock

from fastapi import HTTPException, Request, status


class RateLimiter:
    """Не більше `limit` подій за `window` секунд для кожного ключа."""

    def __init__(self, limit: int, window: float) -> None:
        self.limit = limit
        self.window = window
        self._events: dict[str, deque[float]] = {}
        self._lock = Lock()

    def _recent(self, key: str, now: float) -> deque[float]:
        events = self._events.setdefault(key, deque())
        while events and events[0] <= now - self.window:
            events.popleft()
        return events

    def retry_after(self, key: str) -> int:
        """Скільки секунд чекати, якщо ліміт вичерпано; 0 — можна."""
        now = time.monotonic()
        with self._lock:
            events = self._recent(key, now)
            if len(events) < self.limit:
                return 0
            return max(1, math.ceil(events[0] + self.window - now))

    def hit(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            self._recent(key, now).append(now)
            if len(self._events) > 10_000:
                self._forget_old(now)

    def reset(self, key: str) -> None:
        with self._lock:
            self._events.pop(key, None)

    def clear(self) -> None:
        with self._lock:
            self._events.clear()

    def _forget_old(self, now: float) -> None:
        for key in list(self._events):
            if not self._recent(key, now):
                del self._events[key]


MINUTE = 60

# Невдалі входи: 10 за 15 хвилин для одного логіна з однієї адреси,
# 100 за 15 хвилин з однієї адреси загалом (цілий клас за одним роутером)
failed_logins = RateLimiter(limit=10, window=15 * MINUTE)
failed_logins_per_ip = RateLimiter(limit=100, window=15 * MINUTE)
# Реєстрації вчителів: 10 на годину з однієї адреси
registrations = RateLimiter(limit=10, window=60 * MINUTE)

DAY = 24 * 60 * MINUTE

# «Забули пароль?» — щоб сайт не можна було використати для засипання чужої скриньки
# листами і щоб ніхто не вичерпав безкоштовні 100 листів Resend на день:
#   з однієї адреси — 5 запитів на годину і 10 на добу;
#   на одну пошту — 3 листи на годину і 5 на добу;
#   усього — не більше 50 листів на добу (решта ліміту Resend лишається про запас).
reset_requests_per_ip = RateLimiter(limit=5, window=60 * MINUTE)
reset_requests_per_ip_daily = RateLimiter(limit=10, window=DAY)
reset_requests_per_email = RateLimiter(limit=3, window=60 * MINUTE)
reset_requests_per_email_daily = RateLimiter(limit=5, window=DAY)
reset_emails_total_daily = RateLimiter(limit=50, window=DAY)
# Повідомлення вчителів авторам: одному вчителю — 5 на годину і 20 на добу,
# усім разом — 30 на добу (разом із 50 листами «Забули пароль?» — у межах 100 від Resend)
messages_per_teacher = RateLimiter(limit=5, window=60 * MINUTE)
messages_per_teacher_daily = RateLimiter(limit=20, window=DAY)
messages_total_daily = RateLimiter(limit=30, window=DAY)
# Невдалі спроби з неправильним посиланням відновлення
failed_resets = RateLimiter(limit=10, window=15 * MINUTE)

ALL_LIMITERS = (
    failed_logins,
    failed_logins_per_ip,
    registrations,
    reset_requests_per_ip,
    reset_requests_per_ip_daily,
    reset_requests_per_email,
    reset_requests_per_email_daily,
    reset_emails_total_daily,
    failed_resets,
    messages_per_teacher,
    messages_per_teacher_daily,
    messages_total_daily,
)


def client_ip(request: Request) -> str:
    # За Caddy справжню адресу підставляє uvicorn із заголовка X-Forwarded-For
    return request.client.host if request.client else "unknown"


def too_many_attempts(seconds: int) -> HTTPException:
    minutes = max(1, math.ceil(seconds / MINUTE))
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        f"Забагато спроб. Спробуй ще раз через {minutes} хв.",
        headers={"Retry-After": str(seconds)},
    )


def check(limiter: RateLimiter, key: str) -> None:
    if seconds := limiter.retry_after(key):
        raise too_many_attempts(seconds)

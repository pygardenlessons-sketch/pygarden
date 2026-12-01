"""Відправка листів через Resend (https://resend.com/docs/api-reference/emails/send-email).

Без RESEND_API_KEY лист не надсилається, а пишеться в лог — так можна перевірити
відновлення пароля локально, нікуди нічого не відправляючи.
"""

import json
import logging
import urllib.error
import urllib.request

from app import settings

logger = logging.getLogger("pygarden.mail")

RESEND_URL = "https://api.resend.com/emails"


def send_email(to: str, subject: str, text: str, reply_to: str | None = None) -> None:
    """Надіслати лист. reply_to — кому піде відповідь, якщо натиснути «Відповісти»."""
    if not settings.RESEND_API_KEY:
        logger.warning(
            "RESEND_API_KEY не задано — лист не надіслано.\nКому: %s\nТема: %s\n\n%s",
            to,
            subject,
            text,
        )
        return

    letter = {"from": settings.MAIL_FROM, "to": [to], "subject": subject, "text": text}
    if reply_to:
        letter["reply_to"] = reply_to
    body = json.dumps(letter).encode()
    request = urllib.request.Request(
        RESEND_URL,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {settings.RESEND_API_KEY}",
            "Content-Type": "application/json",
            "User-Agent": "pygarden-api",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            logger.info("Лист «%s» надіслано (%s)", subject, response.status)
    except urllib.error.URLError as error:
        # Лист не пішов — пишемо в лог; користувач просто попросить посилання ще раз
        details = (
            error.read().decode(errors="replace")
            if isinstance(error, urllib.error.HTTPError)
            else ""
        )
        logger.error("Не вдалося надіслати лист «%s»: %s %s", subject, error, details)

"""Які квести й ділянки є в грі — щоб не приймати вигаданий прогрес.

Список генерує фронтенд із файлів розділів (`npm run export-ids` у frontend/),
бо питання, відповіді й перевірка живуть там. Сервер лише відсіює те, чого в грі немає.
"""

import json
from functools import cache
from pathlib import Path

COURSE_IDS = Path(__file__).with_name("course_ids.json")


@cache
def course() -> tuple[frozenset[str], dict[str, int]]:
    """(id квестів, {id ділянки: ціна в зірочках})."""
    data = json.loads(COURSE_IDS.read_text(encoding="utf-8"))
    return frozenset(data["quests"]), dict(data["spots"])


def clean_progress(completed: list[str], answers: dict[str, str], unlocked: list[str]):
    """Лишає тільки справжні квести й ділянки, і ділянок — не більше, ніж вистачає зірочок.

    Порядок зберігається: якщо зірочок забракло, відкидаються ділянки, відновлені пізніше.
    """
    quests, spots = course()
    completed = [quest for quest in completed if quest in quests]
    answers = {quest: answer for quest, answer in answers.items() if quest in quests}
    budget = len(completed)
    kept = []
    for spot in unlocked:
        cost = spots.get(spot)
        if cost is not None and cost <= budget:
            kept.append(spot)
            budget -= cost
    return completed, answers, kept

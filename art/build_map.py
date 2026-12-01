"""Збирає намальовані зони в одну велику карту саду для гри.

Що робить:
  1. знаходить на кожній картинці зони ділянки з землею (темно-коричневі плями);
  2. ставить 12 зон «змійкою» сіткою 4 × 3 у порядку розділів, краї зон м'яко
     зливаються, а проміжки й поле довкола заповнює кущами з тих самих картинок;
  3. ріже карту на плитки WebP двох розмірів (для телефона й для великого екрана)
     і робить маленьке прев'ю, яке гра показує, поки вантажаться плитки;
  4. зіставляє ділянки з картинок із ділянками гри (за їхніми x/y у розділах)
     і записує координати у frontend/src/garden/map-layout.ts.

Запуск (потрібні Pillow і numpy):
    pip install pillow numpy
    python art/build_map.py
"""

from __future__ import annotations

import itertools
import json
import random
import re
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ZONES_DIR = ROOT / "art" / "zones"
OBJECTS_DIR = ROOT / "art" / "objects"
CHAPTERS_DIR = ROOT / "frontend" / "src" / "data" / "chapters"
PUBLIC_DIR = ROOT / "frontend" / "public" / "garden"
LAYOUT_TS = ROOT / "frontend" / "src" / "garden" / "map-layout.ts"
CHECK_DIR = ROOT / "art" / "build"  # картинки для перевірки очима (не для гри)

ZONE_W, ZONE_H = 1536, 1024
COLUMNS = 4
OVERLAP_X = 210  # на скільки сусідні зони заходять одна на одну
OVERLAP_Y = 180
FEATHER = 190  # ширина м'якого краю зони
MARGIN = 420  # кущі довкола карти
TILE = 1024
QUALITY = 82

# Ділянки, яких пошук не знайшов (зливаються з чимось коричневим): x, y, w, h
EXTRA_PLOTS = {
    "08-workshop": [(1136, 516, 256, 144)],
}


# ---------- Пошук ділянок ----------


def components(mask: np.ndarray) -> list[np.ndarray]:
    h, w = mask.shape
    seen = np.zeros_like(mask)
    result = []
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or seen[y, x]:
                continue
            queue = deque([(y, x)])
            seen[y, x] = True
            points = []
            while queue:
                cy, cx = queue.popleft()
                points.append((cy, cx))
                for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        queue.append((ny, nx))
            result.append(np.array(points))
    return result


def find_plots(image: Image.Image, name: str) -> list[tuple[int, int, int, int]]:
    """Ділянки землі: (центр x, центр y, ширина, висота) у пікселях картинки."""
    k = 4  # шукаємо на зменшеній вчетверо — швидко й без дрібного шуму
    small = np.asarray(image.resize((ZONE_W // k, ZONE_H // k), Image.BOX)).astype(int)
    r, g, b = small[..., 0], small[..., 1], small[..., 2]
    soil = (r > 60) & (r < 175) & (g > 30) & (g < 110) & (b < 75) & (r - g > 28) & (g - b > 8)
    grown = soil.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            grown |= np.roll(np.roll(soil, dy, 0), dx, 1)
    plots = []
    for points in components(grown):
        ys, xs = points[:, 0], points[:, 1]
        bw, bh = xs.max() - xs.min() + 1, ys.max() - ys.min() + 1
        if len(points) > 500 and len(points) / (bw * bh) > 0.5 and 0.9 < bw / bh < 4.5:
            plots.append((int(xs.mean() * k), int(ys.mean() * k), int(bw * k), int(bh * k)))
    plots += EXTRA_PLOTS.get(name, [])
    return plots


# ---------- Ділянки гри ----------


def game_spots() -> list[list[dict]]:
    """Ділянки кожного розділу: id, cost і x/y у відсотках (з файлів розділів)."""
    pattern = re.compile(r'id: "([\w-]+)".*?cost: (\d+), x: (\d+), y: (\d+)')
    chapters = []
    for path in sorted(CHAPTERS_DIR.glob("[0-9][0-9]-*.ts")):
        spots = [
            {"id": m[1], "cost": int(m[2]), "x": int(m[3]), "y": int(m[4])}
            for m in pattern.finditer(path.read_text(encoding="utf-8"))
        ]
        chapters.append(spots)
    return chapters


def match(spots: list[dict], plots: list[tuple[int, int, int, int]]) -> list[int]:
    """Яка ділянка з картинки дістається кожній ділянці гри (найближче розташування)."""
    if len(spots) != len(plots):
        raise SystemExit(f"ділянок у грі {len(spots)}, а на картинці {len(plots)}: {spots[0]['id']}")
    want = [(s["x"] / 100, s["y"] / 100) for s in spots]
    have = [(p[0] / ZONE_W, p[1] / ZONE_H) for p in plots]
    best, best_cost = None, float("inf")
    for perm in itertools.permutations(range(len(plots))):
        cost = sum((want[i][0] - have[j][0]) ** 2 + (want[i][1] - have[j][1]) ** 2 for i, j in enumerate(perm))
        if cost < best_cost:
            best, best_cost = perm, cost
    assert best is not None
    return list(best)


# ---------- Карта ----------


def zone_origin(index: int) -> tuple[int, int]:
    row, in_row = divmod(index, COLUMNS)
    column = in_row if row % 2 == 0 else COLUMNS - 1 - in_row
    return (
        MARGIN + column * (ZONE_W - OVERLAP_X),
        MARGIN + row * (ZONE_H - OVERLAP_Y),
    )


def feather_mask(w: int, h: int, size: int) -> Image.Image:
    """Прозорість: 0 на краю, плавно до 1 на відстані size від краю."""
    x = np.minimum(np.arange(w), np.arange(w)[::-1]) / size
    y = np.minimum(np.arange(h), np.arange(h)[::-1]) / size
    t = np.clip(np.minimum.outer(y, x), 0, 1)
    t = t * t * (3 - 2 * t)
    return Image.fromarray((t * 255).astype(np.uint8))


def round_mask(size: int) -> Image.Image:
    c = (size - 1) / 2
    yy, xx = np.mgrid[:size, :size]
    d = np.hypot(xx - c, yy - c) / c
    t = np.clip((1 - d) / 0.45, 0, 1)
    t = t * t * (3 - 2 * t)
    return Image.fromarray((t * 255).astype(np.uint8))


def bush_stamps(zones: list[Image.Image]) -> list[Image.Image]:
    """Круглі шматки кущів із кутів зон — ними заповнюємо ліс між зонами."""
    size = 320
    mask = round_mask(size)
    weight = np.asarray(mask) > 60
    stamps = []
    # Лише вздовж країв зон — там густі кущі й дерева, а не галявина
    spots = [(x, 0) for x in range(0, ZONE_W - size + 1, 152)]
    spots += [(x, ZONE_H - size) for x in range(0, ZONE_W - size + 1, 152)]
    spots += [(0, y) for y in range(160, ZONE_H - size - 159, 120)]
    spots += [(ZONE_W - size, y) for y in range(160, ZONE_H - size - 159, 120)]
    for zone in zones:
        for x, y in spots:
            stamp = zone.crop((x, y, x + size, y + size))
            a = np.asarray(stamp).astype(int)[weight]
            r, g, b = a[:, 0], a[:, 1], a[:, 2]
            soil = ((r - g > 28) & (g - b > 8) & (r < 140) & (g < 90)).mean()  # темна земля, не стовбури
            path = ((r > 190) & (g > 150) & (b > 90) & (r - b > 40) & (r - g < 50)).mean()
            roof = ((r > 170) & (g < 110) & (b < 90)).mean()  # черепиця (рожеві квіти — ні)
            lawn = ((g > 165) & (r > 120) & (b < 70)).mean()  # світла трава галявини
            if soil < 0.04 and path < 0.03 and roof < 0.03 and lawn < 0.35:
                stamp = stamp.convert("RGBA")
                stamp.putalpha(mask)
                stamps.append(stamp)
    print(f"кущів для лісу: {len(stamps)}")
    return stamps


def build_world(zones: list[Image.Image]) -> Image.Image:
    rows = (len(zones) + COLUMNS - 1) // COLUMNS
    width = 2 * MARGIN + COLUMNS * ZONE_W - (COLUMNS - 1) * OVERLAP_X
    height = 2 * MARGIN + rows * ZONE_H - (rows - 1) * OVERLAP_Y
    world = Image.new("RGBA", (width, height), (38, 78, 30, 255))

    # Ліс: багато «штампів» кущів у випадкових місцях, трохи темніших за зони
    rng = random.Random(7)
    stamps = bush_stamps(zones)
    darker = [
        Image.merge("RGBA", (*s.convert("RGB").point(lambda v: int(v * 0.8)).split(), s.getchannel("A")))
        for s in stamps
    ]
    step = 150
    for y in range(-170, height, step):
        for x in range(-170, width, step):
            stamp = rng.choice(darker)
            if rng.random() < 0.5:
                stamp = stamp.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            world.alpha_composite(stamp, (x + rng.randint(-60, 60), y + rng.randint(-60, 60)))

    # Зони з м'якими краями
    mask = feather_mask(ZONE_W, ZONE_H, FEATHER)
    for index, zone in enumerate(zones):
        layer = zone.convert("RGBA")
        layer.putalpha(mask)
        world.alpha_composite(layer, zone_origin(index))
    return world.convert("RGB")


def save_tiles(world: Image.Image, level: str, scale: float) -> dict:
    image = world.resize((round(world.width * scale), round(world.height * scale)), Image.LANCZOS)
    folder = PUBLIC_DIR / level
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("*.webp"):
        old.unlink()
    columns = (image.width + TILE - 1) // TILE
    rows = (image.height + TILE - 1) // TILE
    for row in range(rows):
        for column in range(columns):
            box = (column * TILE, row * TILE, min(image.width, (column + 1) * TILE), min(image.height, (row + 1) * TILE))
            image.crop(box).save(folder / f"{column}-{row}.webp", quality=QUALITY, method=6)
    return {"scale": scale, "columns": columns, "rows": rows}


def save_objects() -> list[str]:
    """Малюнки об'єктів (art/objects/<id ділянки>.png або .webp) — обрізані й зменшені для гри.

    Повертає id ділянок, для яких малюнок є; решта ділянок у грі поки з емодзі.
    """
    folder = PUBLIC_DIR / "objects"
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("*.webp"):
        old.unlink()
    names = []
    for path in sorted([*OBJECTS_DIR.glob("*.png"), *OBJECTS_DIR.glob("*.webp")]):
        pixels = np.array(Image.open(path).convert("RGBA"))
        # Генератор лишає навколо об'єкта ледь видимий серпанок — прибираємо його,
        # інакше обрізка бере майже весь кадр і об'єкт на ділянці виходить дрібним.
        alpha = pixels[..., 3]
        alpha[alpha < 48] = 0
        image = Image.fromarray(pixels)
        image = image.crop(image.getbbox())
        image.thumbnail((512, 512), Image.LANCZOS)
        image.save(folder / f"{path.stem}.webp", quality=88, method=6)
        if not path.stem.startswith("overgrown-"):
            names.append(path.stem)
    return names


def main() -> None:
    files = sorted(ZONES_DIR.glob("[0-9][0-9]-*.webp"))
    zones = [Image.open(f).convert("RGB") for f in files]
    chapters = game_spots()
    if len(files) != len(chapters):
        raise SystemExit(f"зон {len(files)}, а розділів {len(chapters)}")

    CHECK_DIR.mkdir(exist_ok=True)
    layout_zones = []
    for index, (path, zone, spots) in enumerate(zip(files, zones, chapters)):
        plots = find_plots(zone, path.stem)
        chosen = match(spots, plots)
        ox, oy = zone_origin(index)
        layout_zones.append(
            {
                "x": ox,
                "y": oy,
                "spots": {
                    spot["id"]: [ox + plots[j][0], oy + plots[j][1], plots[j][2], plots[j][3]]
                    for spot, j in zip(spots, chosen)
                },
            }
        )
        # Перевірка очима: рамки й назви ділянок
        check = zone.copy()
        draw = ImageDraw.Draw(check)
        for spot, j in zip(spots, chosen):
            x, y, w, h = plots[j]
            draw.rectangle((x - w // 2, y - h // 2, x + w // 2, y + h // 2), outline=(255, 0, 255), width=5)
            draw.text((x - w // 2 + 8, y - 8), spot["id"], fill=(255, 255, 255))
        check.resize((768, 512)).save(CHECK_DIR / f"{path.stem}.png")

    world = build_world(zones)
    world.resize((world.width // 4, world.height // 4), Image.LANCZOS).save(CHECK_DIR / "world.png")

    levels = {
        "low": save_tiles(world, "low", 0.5),
        "high": save_tiles(world, "high", 1.0),
    }
    preview = world.resize((world.width // 8, world.height // 8), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1))
    preview.save(PUBLIC_DIR / "preview.webp", quality=70, method=6)
    objects = save_objects()

    data = {
        "width": world.width,
        "height": world.height,
        "zoneWidth": ZONE_W,
        "zoneHeight": ZONE_H,
        "tile": TILE,
        "levels": levels,
        "objects": objects,
        "zones": layout_zones,
    }
    LAYOUT_TS.write_text(
        "// Створено скриптом art/build_map.py — не редагуй вручну.\n"
        "// Розміри карти, плитки й де на карті кожна зона та ділянка ([x, y, ширина, висота]).\n\n"
        f"export const MAP = {json.dumps(data, indent=2)} as const;\n",
        encoding="utf-8",
    )
    print(f"карта {world.width}×{world.height}, плитки: {levels}")


if __name__ == "__main__":
    main()

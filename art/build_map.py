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


# ---------- Стежки між зонами ----------
#
# Кожна зона намальована окремо, і її стежка виходить за край у своєму місці, тож на
# швах дві напівпрозорі стежки не сходились. Тому кінці стежок біля країв зон
# замальовуємо травою, а між зонами малюємо власну стежку з плитняку — від кінця
# стежки однієї зони до початку стежки наступної, одною лінією «змійкою» через увесь сад.

CUT = 250  # де (від краю зони) обрізаємо намальовану стежку й починаємо нашу
STONE = 34  # приблизний розмір плитки
# Ряди, з яких «змійка» стежки спускається в наступний ряд дугою збоку.
# Між другим і третім рядом не спускаємось: у Майстерні зліва тісно між ділянками.
LOOP_ROWS = (0,)
# Стежки всередині зон, де намальовані — це окремі тупики з боків:
#   ("left", "right", прогин) — дуга від лівого кінця до правого (у Городі — під грядками);
#   (бік, (x, y)) — від кінця стежки до точки в зоні (в Альтанці — до помосту).
INNER = {
    "03-vegetables": [("left", "right", 300)],
    "04-gazebo": [("left", (430, 615)), ("right", (1110, 615))],
}

# Будиночки під самим верхнім краєм зони: м'який край стер би їм дах. У цих рамках
# (x0, y0, x1, y1 на картинці зони) зона не тане й лягає поверх сусідньої згори.
SOLID = {
    "01-gate": [(470, 0, 1060, 330)],
    "07-pantry": [(440, 0, 1080, 400)],
    "08-workshop": [(740, 0, 1460, 420)],
}
# Скільки пікселів зверху рамки розчиняти. Дахи Комори й Майстерні обрізані краєм
# малюнка — їм довше; арка Хвіртки вміщається цілою — їй ледь-ледь, щоб не було шва.
SOLID_TOP_FADE = {"01-gate": 14}


def zone_mask(name: str) -> Image.Image:
    mask = feather_mask(ZONE_W, ZONE_H, FEATHER)
    boxes = SOLID.get(name)
    if not boxes:
        return mask
    solid = Image.new("L", (ZONE_W, ZONE_H), 0)
    draw = ImageDraw.Draw(solid)
    for x0, y0, x1, y1 in boxes:
        draw.rounded_rectangle((x0, y0 - 100, x1, y1), radius=60, fill=255)
    solid = np.asarray(solid.filter(ImageFilter.GaussianBlur(24))).astype(np.float32)
    # Верхній край малюнка розчиняємо, щоб не було рівної лінії
    top = np.clip(np.arange(ZONE_H, dtype=np.float32) / SOLID_TOP_FADE.get(name, 70), 0, 1)
    top = top * top * (3 - 2 * top)
    solid *= top[:, None]
    return Image.fromarray(np.maximum(np.asarray(mask), solid).astype(np.uint8))


def path_mask(pixels: np.ndarray) -> np.ndarray:
    """Пісочні плитки стежок (і камінці довкола ділянок — їх відсіює пошук від краю)."""
    r, g, b = pixels[..., 0], pixels[..., 1], pixels[..., 2]
    return (r > 205) & (g > 150) & (g < 225) & (b > 95) & (b < 185) & (r - b > 45) & (r - g > 15) & (r - g < 70)


def dilate(mask: np.ndarray, radius: int) -> np.ndarray:
    image = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(radius * 2 + 1))
    return np.asarray(image) > 127


PATH_WIDTH = 64  # ширина нашої стежки — як у намальованих
EDGE = 120  # стежка вважається «до краю», якщо заходить ближче за це


def stub(mask: np.ndarray, side: str) -> dict | None:
    """Де стежка зони виходить до лівого чи правого краю: точка на відстані CUT від краю
    і напрям назовні. Беремо лише стежку, що справді доходить до краю зони."""
    k = 2  # шукаємо на зменшеній удвічі
    small = dilate(mask, 4)[::k, ::k]
    w = small.shape[1]
    best = None
    for points in components(small):
        if len(points) < 300:
            continue
        xs = points[:, 1]
        near_edge = (xs < EDGE // k) if side == "left" else (xs >= w - EDGE // k)
        if near_edge.sum() < 10:
            continue
        if best is None or near_edge.sum() > best[1]:
            best = (points, near_edge.sum())
    if best is None:
        return None
    points = best[0] * k
    sign = 1 if side == "right" else -1
    # Деякі стежки закінчуються ближче до краю, ніж CUT, — тоді беремо їхній кінець
    if side == "right":
        x0 = max(ZONE_W - CUT, int(points[:, 1].min()) + 16)
    else:
        x0 = min(CUT, int(points[:, 1].max()) - 16)

    def centre(x: int) -> float | None:
        ys = points[np.abs(points[:, 1] - x) <= 4][:, 0]
        return None if len(ys) == 0 else float(np.median(ys))

    here = centre(x0)
    if here is None:
        return None
    inner = centre(x0 - sign * 50)
    dy = 0.0 if inner is None else here - inner
    direction = np.array([sign * 50.0, dy])
    direction /= np.linalg.norm(direction)
    return {"x": x0, "y": here, "dir": direction, "width": PATH_WIDTH}


def erase_stubs(zone: Image.Image, stubs: dict[str, dict]) -> Image.Image:
    """Замальовує травою намальовану стежку між точкою обрізу й краєм зони."""
    pixels = np.asarray(zone).astype(np.float32)
    mask = path_mask(pixels)
    band = dilate(mask, 4)
    erase = np.zeros_like(mask)
    for side, info in stubs.items():
        # Заливка від точки обрізу назовні — лише по цій стежці, не по камінцях ділянок
        region = np.zeros_like(mask)
        if side == "right":
            region[:, info["x"] :] = True
        else:
            region[:, : info["x"] + 1] = True
        allowed = band & region
        seed_y = int(info["y"])
        seeds = [(y, info["x"]) for y in range(seed_y - 20, seed_y + 21) if allowed[y, info["x"]]]
        seen = np.zeros_like(mask)
        queue = deque(seeds)
        for y, x in seeds:
            seen[y, x] = True
        while queue:
            cy, cx = queue.popleft()
            for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                if 0 <= ny < ZONE_H and 0 <= nx < ZONE_W and allowed[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    queue.append((ny, nx))
        erase |= seen
    erase = dilate(erase, 6)
    if not erase.any():
        return zone
    # Трава довкола, розмита в дірку (нормована згортка)
    keep = (~erase).astype(np.float32)
    keep_rgb = Image.fromarray((pixels * keep[..., None]).astype(np.uint8))
    keep_l = Image.fromarray((keep * 255).astype(np.uint8))
    filled = np.zeros_like(pixels)
    done = np.zeros(keep.shape, bool)
    # Спершу дрібне розмиття (більше деталей), а де трави поруч замало — ширше
    for radius in (18, 45, 120):
        blur = ImageFilter.GaussianBlur(radius)
        weight = np.asarray(keep_l.filter(blur)).astype(np.float32) / 255
        layer = np.asarray(keep_rgb.filter(blur)).astype(np.float32)
        good = (weight > 0.25) & ~done
        filled[good] = layer[good] / weight[good][..., None]
        done |= good
    filled[~done] = pixels[~done]
    soft = np.asarray(Image.fromarray((erase * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)))
    soft = (soft.astype(np.float32) / 255)[..., None]
    result = pixels * (1 - soft) + filled * soft
    return Image.fromarray(np.clip(result, 0, 255).astype(np.uint8))


def bezier(p0, p1, p2, p3, count: int) -> np.ndarray:
    t = np.linspace(0, 1, count)[:, None]
    return (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t**2 * p2 + t**3 * p3


def draw_path(world: Image.Image, start: dict, end: dict, colors: dict, rng: random.Random) -> None:
    """Стежка з плитняку від start до end (точки у світі з напрямом назовні)."""
    p0, p3 = np.array(start["pos"], float), np.array(end["pos"], float)
    # Починаємо трохи всередині намальованої стежки, щоб шов сховався під нашою
    p0 -= start["dir"] * 40
    p3 -= end["dir"] * 40
    reach = start.get("reach") or max(120.0, np.linalg.norm(p3 - p0) / 2.2)
    curve = bezier(p0, p0 + start["dir"] * reach, p3 + end["dir"] * reach, p3, 400)
    steps = np.linalg.norm(np.diff(curve, axis=0), axis=1)
    length = np.concatenate([[0], np.cumsum(steps)])
    total = length[-1]
    half = np.interp(length / total, [0, 1], [start["width"] / 2, end["width"] / 2])

    pad = int(half.max()) + 12
    x0, y0 = (curve.min(axis=0) - pad).astype(int)
    x1, y1 = (curve.max(axis=0) + pad).astype(int)
    x0, y0 = max(x0, 0), max(y0, 0)
    x1, y1 = min(x1, world.width), min(y1, world.height)
    w, h = x1 - x0, y1 - y0
    ys, xs = np.mgrid[y0:y1, x0:x1].astype(np.float32)

    # Відстань до осі стежки й де на ній найближча точка
    dist = np.full((h, w), np.inf, np.float32)
    along = np.zeros((h, w), np.float32)
    width = np.zeros((h, w), np.float32)
    for i in range(0, len(curve), 20):
        part = curve[i : i + 20]
        d = np.sqrt((xs[..., None] - part[:, 0]) ** 2 + (ys[..., None] - part[:, 1]) ** 2)
        k = d.argmin(axis=-1)
        best = np.take_along_axis(d, k[..., None], -1)[..., 0]
        closer = best < dist
        dist[closer] = best[closer]
        along[closer] = length[i + k][closer]
        width[closer] = half[i + k][closer]

    # Плитки: комірки Вороного на сітці з розкидом
    cols, rows = w // STONE + 3, h // STONE + 3
    seeds = (np.stack(np.mgrid[0:rows, 0:cols][::-1], -1) + 0.5 + np.array(
        [[[rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35)] for _ in range(cols)] for _ in range(rows)]
    )) * STONE - STONE
    tint = np.array([[rng.uniform(0.92, 1.06) for _ in range(cols)] for _ in range(rows)], np.float32)
    lx, ly = xs - x0 + STONE, ys - y0 + STONE
    gx, gy = (lx // STONE).astype(int), (ly // STONE).astype(int)
    d1 = np.full((h, w), np.inf, np.float32)
    d2 = np.full((h, w), np.inf, np.float32)
    cell_tint = np.ones((h, w), np.float32)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            cy, cx = np.clip(gy + oy, 0, rows - 1), np.clip(gx + ox, 0, cols - 1)
            seed = seeds[cy, cx]
            d = np.hypot(lx - seed[..., 0], ly - seed[..., 1])
            nearer = d < d1
            d2 = np.where(nearer, d1, np.minimum(d2, d))
            cell_tint = np.where(nearer, tint[cy, cx], cell_tint)
            d1 = np.where(nearer, d, d1)
    edge = d2 - d1  # 0 на межі двох плиток

    inset = np.clip((width - 2 - dist) / 4, 0, 1)  # 0 на краю стежки, 1 углибині
    base, light, grout = (np.array(colors[k], np.float32) for k in ("base", "light", "grout"))
    # Плитка: темніша біля країв, світліша посередині; між плитками й по краю — шов
    body = np.clip(edge / 10, 0, 1)
    stone = base * (cell_tint * (0.84 + 0.16 * body))[..., None] + (light - base) * (body**3)[..., None] * 0.7
    joint = np.clip((edge - 2.5) / 2, 0, 1) * inset
    # Трохи розмиваємо шви — кути плиток стають круглішими, як на малюнках
    joint = np.asarray(Image.fromarray((joint * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6)))
    joint = (np.clip((joint.astype(np.float32) / 255 - 0.5) * 2.5 + 0.5, 0, 1))[..., None]
    color = grout + (stone - grout) * joint
    color += np.random.default_rng(rng.randint(0, 1 << 30)).normal(0, 4, (h, w, 1))

    # Прозорість: край стежки м'який, кінці плавно зникають у намальованій стежці
    alpha = np.clip((width + 1.5 - dist) / 3, 0, 1)
    ends = np.clip(np.minimum(along, total - along) / 35, 0, 1)
    alpha *= ends
    # Легка тінь у траві вздовж краю
    shade = np.clip(1 - (dist - width) / 10, 0, 1) * (dist >= width) * 0.28 * ends

    area = np.asarray(world.crop((x0, y0, x1, y1))).astype(np.float32)
    area *= 1 - shade[..., None] * 0.6
    area = area * (1 - alpha[..., None]) + color * alpha[..., None]
    world.paste(Image.fromarray(np.clip(area, 0, 255).astype(np.uint8)), (x0, y0))


def path_colors(zones: list[Image.Image]) -> dict:
    stones = np.concatenate([np.asarray(z)[path_mask(np.asarray(z).astype(int))] for z in zones]).astype(np.float32)
    base = np.median(stones, axis=0) * np.array([0.98, 0.94, 0.9])  # трохи тепліше й темніше
    light = np.percentile(stones, 90, axis=0)
    return {"base": base, "light": light, "grout": base * np.array([0.74, 0.6, 0.47])}


def path_links(stubs: list[dict[str, dict]]) -> list[tuple[tuple[int, str], tuple[int, str]]]:
    """Які кінці стежок з'єднуємо: сусідів у ряду і ряди між собою по краях «змійки»."""
    count = len(stubs)
    rows = (count + COLUMNS - 1) // COLUMNS
    at = {}
    for index in range(count):
        row, in_row = divmod(index, COLUMNS)
        at[(row, in_row if row % 2 == 0 else COLUMNS - 1 - in_row)] = index
    links = []
    for row in range(rows):
        for column in range(COLUMNS - 1):
            if (row, column) in at and (row, column + 1) in at:
                links.append(((at[(row, column)], "right"), (at[(row, column + 1)], "left")))
        if row + 1 < rows and row in LOOP_ROWS:
            side = "right" if row % 2 == 0 else "left"
            column = COLUMNS - 1 if side == "right" else 0
            if (row + 1, column) in at:
                links.append(((at[(row, column)], side), (at[(row + 1, column)], side)))
    return [link for link in links if all(stubs[i].get(s) for i, s in link)]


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


def build_world(zones: list[Image.Image], names: list[str]) -> Image.Image:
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

    # Де стежки виходять до країв зон і які з них з'єднуємо
    stubs = []
    for zone in zones:
        mask = path_mask(np.asarray(zone).astype(int))
        stubs.append({side: stub(mask, side) for side in ("left", "right")})
    links = path_links(stubs)
    used: dict[int, dict[str, dict]] = {}
    for (a, side_a), (b, side_b) in links:
        used.setdefault(a, {})[side_a] = stubs[a][side_a]
        used.setdefault(b, {})[side_b] = stubs[b][side_b]

    # Зони з м'якими краями (кінці стежок, які з'єднуємо, — замальовані травою)
    for index, zone in enumerate(zones):
        layer = erase_stubs(zone, used.get(index, {})).convert("RGBA")
        layer.putalpha(zone_mask(names[index]))
        world.alpha_composite(layer, zone_origin(index))
    world = world.convert("RGB")

    # Стежки між зонами
    colors = path_colors(zones)
    path_rng = random.Random(11)
    for (a, side_a), (b, side_b) in links:
        ends = []
        for index, side in ((a, side_a), (b, side_b)):
            info = stubs[index][side]
            ox, oy = zone_origin(index)
            ends.append({"pos": (ox + info["x"], oy + info["y"]), "dir": info["dir"], "width": info["width"]})
        draw_path(world, ends[0], ends[1], colors, path_rng)
    # Стежки всередині зон
    for index, name in enumerate(names):
        ox, oy = zone_origin(index)
        for item in INNER.get(name, []):
            info = stubs[index][item[0]]
            if info is None:
                continue
            inward = -info["dir"]
            start = {"pos": (ox + info["x"], oy + info["y"]), "dir": inward, "width": PATH_WIDTH}
            if isinstance(item[1], str):
                other = stubs[index][item[1]]
                if other is None:
                    continue
                start["dir"] = np.array([0.8, 0.6])
                start["reach"] = item[2]
                end = {"pos": (ox + other["x"], oy + other["y"]), "dir": np.array([-0.8, 0.6]), "width": PATH_WIDTH}
            else:
                x, y = item[1]
                end = {"pos": (ox + x, oy + y), "dir": -np.sign(inward[0]) * np.array([1.0, 0.0]), "width": PATH_WIDTH}
            draw_path(world, start, end, colors, path_rng)
    missing = [(i, s) for i, z in enumerate(stubs) for s, v in z.items() if v is None]
    print(f"стежок між зонами: {len(links)}; краї без стежки: {missing}")
    return world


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

    world = build_world(zones, [f.stem for f in files])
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

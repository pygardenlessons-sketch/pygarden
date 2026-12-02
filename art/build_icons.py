"""Значок сайту: паросток на зеленому колі.

Малюємо фігурами (а не емодзі-текстом), щоб значок однаково виглядав скрізь —
і в браузері, і в пошуку Google, який рендерить SVG без шрифтів з емодзі.
Пише у frontend/public/: favicon.svg, favicon.ico, icon-192.png, apple-touch-icon.png.

    python art/build_icons.py   (потрібен Pillow)
"""

import math
from pathlib import Path

from PIL import Image, ImageDraw

PUBLIC = Path(__file__).resolve().parent.parent / "frontend" / "public"

SIZE = 100  # координати фігур — у квадраті 100×100
BACKGROUND = "#2f6b3c"
STEM = "#cdeb8b"
LEAF_LEFT = "#9ad15a"
LEAF_RIGHT = "#b9e36f"


def leaf(base, tip, width, steps=24):
    """Листок між base і tip: дві дуги, найширший посередині."""
    (bx, by), (tx, ty) = base, tip
    length = math.hypot(tx - bx, ty - by)
    nx, ny = -(ty - by) / length, (tx - bx) / length  # перпендикуляр
    side_a, side_b = [], []
    for i in range(steps + 1):
        t = i / steps
        bulge = width * math.sin(math.pi * t) ** 0.8
        x, y = bx + (tx - bx) * t, by + (ty - by) * t
        side_a.append((x + nx * bulge, y + ny * bulge))
        side_b.append((x - nx * bulge * 0.35, y - ny * bulge * 0.35))
    return side_a + side_b[::-1]


SHAPES = [
    # (колір, точки многокутника)
    (LEAF_LEFT, leaf((50, 56), (20, 34), 11)),
    (LEAF_RIGHT, leaf((50, 46), (82, 24), 12)),
]
STEM_LINE = [(50, 80), (50, 62), (50, 46)]
STEM_WIDTH = 7


def svg() -> str:
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}">',
        f'<circle cx="50" cy="50" r="50" fill="{BACKGROUND}"/>',
        f'<path d="M50 80V46" stroke="{STEM}" stroke-width="{STEM_WIDTH}" stroke-linecap="round"/>',
    ]
    for color, points in SHAPES:
        d = "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in points) + "Z"
        parts.append(f'<path d="{d}" fill="{color}"/>')
    parts.append("</svg>")
    return "".join(parts) + "\n"


def raster(size: int, round_background: bool = True) -> Image.Image:
    scale = size * 8 / SIZE  # малюємо у 8 разів більше й зменшуємо — гладкі краї
    big = Image.new("RGBA", (size * 8, size * 8), (0, 0, 0, 0))
    draw = ImageDraw.Draw(big)
    if round_background:
        draw.ellipse((0, 0, size * 8 - 1, size * 8 - 1), fill=BACKGROUND)
    else:
        draw.rectangle((0, 0, size * 8, size * 8), fill=BACKGROUND)
    stem = [(x * scale, y * scale) for x, y in STEM_LINE]
    width = round(STEM_WIDTH * scale)
    draw.line(stem, fill=STEM, width=width)
    for x, y in (stem[0], stem[-1]):
        draw.ellipse((x - width / 2, y - width / 2, x + width / 2, y + width / 2), fill=STEM)
    for color, points in SHAPES:
        draw.polygon([(x * scale, y * scale) for x, y in points], fill=color)
    return big.resize((size, size), Image.LANCZOS)


def main() -> None:
    (PUBLIC / "favicon.svg").write_text(svg(), encoding="utf-8")
    raster(48).save(PUBLIC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    raster(192).save(PUBLIC / "icon-192.png", optimize=True)
    # iPhone сам заокруглює кути, тож тут квадрат без прозорості
    raster(180, round_background=False).save(PUBLIC / "apple-touch-icon.png", optimize=True)
    print("Значки записано в", PUBLIC)


if __name__ == "__main__":
    main()

"""Shrink hand-drawn 48px unit art to the 32px board cell, so a tamed unit does not cover its neighbours.

    python art/units/b8-shrink-to-cell.py

Reads the originals kept next to this script (b8-<id>-original.png) and writes
packages/client/public/sprites/<id>.png. The lane boss keeps its own art in sprites/enemy/.

The drawing is box-averaged with premultiplied alpha, alpha is cut hard (pixel art has no
half-transparent edge), and every colour is snapped back to the original drawing's palette.
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
OUT = ROOT / 'packages' / 'client' / 'public' / 'sprites'
CELL = 32
ALPHA_CUT = 110
IDS = ['jinegaksi', 'baekbalbaneulgaksi']


def shrink(src: Path, n: int) -> Image.Image:
    im = Image.open(src).convert('RGBA')
    pixels = list(im.get_flattened_data())
    palette = sorted({p[:3] for p in pixels if p[3]})
    pm = Image.new('RGBA', im.size)
    pm.putdata([(r * a // 255, g * a // 255, b * a // 255, a) for r, g, b, a in pixels])
    small = pm.resize((n, n), Image.BOX)
    data = []
    for r, g, b, a in small.get_flattened_data():
        if a < ALPHA_CUT:
            data.append((0, 0, 0, 0))
            continue
        r, g, b = r * 255 // a, g * 255 // a, b * 255 // a
        c = min(palette, key=lambda q: (q[0] - r) ** 2 + (q[1] - g) ** 2 + (q[2] - b) ** 2)
        data.append((*c, 255))
    out = Image.new('RGBA', (n, n))
    out.putdata(data)
    return out


if __name__ == '__main__':
    for unit in IDS:
        shrink(HERE / f'b8-{unit}-original.png', CELL).save(OUT / f'{unit}.png')
        print(unit, CELL)

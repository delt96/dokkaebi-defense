"""b8-g7-big: grade 7 unit sprite (2x2 cells, 64px) -> packages/client/public/sprites/<id>.png, sheet -> art/units/b8-g7-big-sheet.png"""
import sys, os, math
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))).replace(os.sep, '/') + '/'
sys.path.insert(0, ROOT + 'art/samples/v3')
import kit
from kit import Spr, RAMPS, OUT, FLAMES, FLAME_ART, BOARD
from make import fit, ENEMY_OUT
from PIL import Image, ImageDraw, ImageFont

RAMPS.setdefault('brass', ['#3a2a10', '#6a4c18', '#9a7424', '#c89a3a', '#ecc868'])
FLAMES.setdefault(7, ['#1aa89a', '#5ef0e0', '#b4fff4', '#ffffff'])
FLAME_ART.setdefault(7, [
    '.....A.....',
    '....ANA....',
    '.A..ANA..A.',
    'ANA.ANA.ANA',
    'ANAAANZAANA',
    'ANANZNZNANA',
    'ANNZZXZZNNA',
    'ANZZXXXZZNA',
    '.ANZXXXZNA.',
    '..ANZXZNA..',
    '...AAAAA...'])

SIZE = 64
BATCH = os.path.splitext(os.path.basename(__file__))[0]
OUTDIR = os.environ.get('SPRITE_OUT', ROOT + 'packages/client/public/sprites/')
SHEET = os.environ.get('SHEET_OUT', ROOT + f'art/units/{BATCH}-sheet.png')
SPRITES, META = {}, {}


def sprite(id_, name, grade, size=SIZE):
    def deco(fn):
        def build():
            s = Spr(size, size, grade)
            fn(s)
            return s.image()
        SPRITES[id_] = build
        META[id_] = (name, grade, False)
        return fn
    return deco


def reg(s, *names):
    return {(x, y) for y in range(s.h) for x in range(s.w) if s.mat[y][x] and s.mat[y][x][1] in names}


def hsh(x, y, n):
    return ((x * 73856093) ^ (y * 19349663) ^ 0x5bd1e995) % n


@sprite('cheonhadaejanggun', '천하대장군', 7)
def cheonhadaejanggun(s):
    # earth mound and stone footing
    s.ellipse(32, 57, 25, 3.5, ('earth', 'mound', 'cyl', 2))
    s.rect(16, 52, 47, 58, ('stone', 'foot', 'flat', 2))
    s.poly([(14, 52), (49, 52), (46, 49), (17, 49)], ('stone', 'footTop', 'flat', 3))
    # pole body, slightly wider at the shoulders
    s.rect(20, 17, 43, 49, ('wood', 'pole', 'cyl', 3))
    s.rect(18, 15, 45, 19, ('wood', 'chin', 'cyl', 3))
    # tall hat: brim, crown and ear flaps
    s.poly([(12, 16), (51, 16), (47, 11), (16, 11)], ('char', 'brim', 'flat', 2))
    s.rect(23, 2, 40, 11, ('char', 'crown', 'cyl', 2))
    s.rect(22, 9, 41, 11, ('brass', 'band', 'flat', 3))
    s.rect(8, 13, 12, 16, ('char', 'wing', 'flat', 2))
    s.rect(51, 13, 55, 16, ('char', 'wing', 'flat', 2))
    # inscription plaque
    s.rect(27, 35, 36, 48, ('red', 'plaque', 'flat', 2))
    s.shade()
    for x, y in reg(s, 'pole', 'chin'):
        if (x * 2 + hsh(x, y // 6, 3)) % 7 == 0 and y % 5 != 0:
            s.c(x, y, RAMPS['wood'][1])
        elif hsh(x, y, 23) == 0:
            s.c(x, y, RAMPS['wood'][4])
    for x, y in reg(s, 'foot'):
        k = hsh(x, y, 9)
        s.c(x, y, RAMPS['stone'][1] if k == 0 else RAMPS['stone'][4] if k == 1 else s.col[y][x])
    for x, y in reg(s, 'crown'):
        if x % 3 == 0:
            s.c(x, y, RAMPS['char'][3])
    for x, y in reg(s, 'band'):
        if x % 4 == 0:
            s.c(x, y, RAMPS['brass'][1])
    s.stamp(30, 4, ['.YY.', 'YyyY', '.YY.'], {'Y': 'brass:4', 'y': 'brass:2'})
    # face: bulging eyes under heavy brows, big nose, grinning teeth, beard
    s.stamp(23, 20, [
        'oooooo......oooooo',
        '.oooooo....oooooo.',
        '.oWWWWo....oWWWWo.',
        '.oWKKWo.oo.oWKKWo.',
        '.oWWWWo.oo.oWWWWo.',
        '..oooo..oo..oooo..',
        '........oo........',
        '......ooooo.......',
        '.....oooooooo.....',
        '..oorrrrrrrrrroo..',
        '..oRWWRWWRWWRWWo..',
        '...orrrrrrrrrro...',
        '....oooooooooo....',
    ])
    s.stamp(24, 32, ['KK', 'K.'])
    s.stamp(38, 32, ['KK', '.K'])
    # inscription columns on the plaque
    for gx, gy in [(29, 37), (29, 42), (33, 37), (33, 42)]:
        s.stamp(gx, gy, ['WWW', '.W.', 'WWW', 'W.W'])
    s.stamp(31, 46, ['WW'])
    # cord with paper strips round the neck
    for x in range(20, 44):
        s.c(x, 50, s.colour('R' if x % 2 else 'r'))
    for x in (24, 31, 38):
        s.stamp(x, 51, ['W', 'W', 'W'])
    s.outline()
    for x, y in reg(s, 'crown', 'brim'):
        if y > 0 and s.col[y - 1][x] == OUT:
            s.c(x, y, FLAMES[7][1])
    s.flame(10, 22)
    s.flame(53, 22)
    for k, (x, y) in enumerate([(5, 8), (58, 7), (3, 30), (60, 32), (20, 4), (44, 4)]):
        s.c(x, y, s.colour('N' if k % 2 else 'Z'))


def contact_sheet(ids, refs=('cheonnyeonmaetbangseok', 'jipsin')):
    f1 = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 16)
    f2 = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 12)
    SC, CW, CH = 6, 64 * 6 + 20, 64 * 6 + 70
    rows = [(i, *META[i][:2], OUTDIR + f'{i}.png') for i in ids]
    rows += [(r, '(기존 참고)', '?', ROOT + f'packages/client/public/sprites/{r}.png') for r in refs]
    W = Image.new('RGBA', (len(rows) * CW + 20, CH + 130), (22, 18, 30, 255))
    d = ImageDraw.Draw(W)
    ims = []
    for k, (id_, name, grade, path) in enumerate(rows):
        im = Image.open(path).convert('RGBA'); ims.append(im)
        cx, cy = 10 + k * CW, 10
        d.rectangle([cx + 4, cy + 4, cx + CW - 4, cy + CH - 4], fill=BOARD)
        big = im.resize((im.width * SC, im.height * SC), Image.NEAREST)
        W.alpha_composite(big, (cx + (CW - big.width) // 2, cy + 10 + (64 * SC - big.height)))
        d.text((cx + 12, cy + CH - 48), name, fill=(240, 228, 200), font=f1)
        d.text((cx + 12, cy + CH - 26), f'{id_} · {grade}등급 · {im.width}px', fill=(170, 160, 190), font=f2)
    y0 = CH + 20
    d.text((14, y0), '실제 크기 1배 (판 색 위)', fill=(170, 160, 190), font=f2)
    x = 14
    for im in ims:
        W.alpha_composite(im, (x, y0 + 20 + 64 - im.height)); x += im.width + 8
    os.makedirs(os.path.dirname(SHEET), exist_ok=True)
    W.save(SHEET)
    print('sheet', SHEET, W.size)


if __name__ == '__main__':
    args = sys.argv[1:]
    ids = [a for a in args if a in SPRITES] or list(SPRITES)
    for i in ids:
        im = fit(SPRITES[i](), OUT)
        print(i, im.size)
        im.save(OUTDIR + f'{i}.png')
    contact_sheet([i for i in SPRITES if os.path.exists(OUTDIR + f'{i}.png')])

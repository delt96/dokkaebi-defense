"""b9-g5g6-v7-new: unit sprites -> packages/client/public/sprites/<id>.png, sheet -> art/units/b9-g5g6-v7-new-sheet.png"""
import sys, os, math
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))).replace(os.sep, '/') + '/'
sys.path.insert(0, ROOT + 'art/samples/v3')
import kit
from kit import Spr, RAMPS, SINGLE, OUT, FLAMES, FLAME_ART, BOARD
from make import club, tube, separate, rim, fit, L, ENEMY_OUT   # helpers only; make's own sprites are not built
from PIL import Image, ImageDraw, ImageFont

# ---- shared additions, identical in every batch (in-memory only; kit.py is not edited)
RAMPS.setdefault('brass', ['#3a2a10', '#6a4c18', '#9a7424', '#c89a3a', '#ecc868'])
RAMPS.setdefault('gourd', ['#4a2410', '#7a3e18', '#b0602a', '#d88a44', '#f0b070'])
FLAMES.setdefault(5, ['#a01828', '#ff4a3a', '#ffa08a', '#fff0e8'])
FLAMES.setdefault(6, ['#c8901a', '#ffe35a', '#fff8c8', '#ffffff'])
FLAME_ART.setdefault(5, [
    '.A...A...A.',
    'ANA.ANA.ANA',
    'ANAAANAAANA',
    'ANANANZNANA',
    'ANNZNZNZNNA',
    '.ANZZXZZNA.',
    '..ANZXZNA..',
    '...ANZNA...',
    '....AAA....'])
FLAME_ART.setdefault(6, [
    '.....A.....',
    '.A..ANA..A.',
    'ANA.ANA.ANA',
    'ANAAANZAANA',
    'ANANZNZNANA',
    'ANNZZXZZNNA',
    'ANZZXXXZZNA',
    '.ANZXXXZNA.',
    '..ANZXZNA..',
    '...AAAAA...'])

BATCH = os.path.splitext(os.path.basename(__file__))[0]
OUTDIR = os.environ.get('SPRITE_OUT', ROOT + 'packages/client/public/sprites/')
SHEET = os.environ.get('SHEET_OUT', ROOT + f'art/units/{BATCH}-sheet.png')
SPRITES, META = {}, {}


def sprite(id_, name, grade, size=32, hidden=False):
    def deco(fn):
        def build():
            s = Spr(size, size, grade)
            fn(s)
            return s.image()
        SPRITES[id_] = build
        META[id_] = (name, grade, hidden)
        return fn
    return deco


# ======== batch helpers (copied from b5 and b6)
HAIR = {'h': 'char:3', 'H': 'char:2', 'j': 'char:1'}


def hsh(x, y, n):
    return ((x * 73856093) ^ (y * 19349663) ^ 0x5bd1e995) % n


def reg(s, *names):
    return {(x, y) for y in range(s.h) for x in range(s.w) if s.mat[y][x] and s.mat[y][x][1] in names}


def recolor(s, names, fn):
    """fn(x, y) -> colour or None (keep)."""
    names = {names} if isinstance(names, str) else set(names)
    for y in range(s.h):
        for x in range(s.w):
            m = s.mat[y][x]
            if m and m[1] in names and s.col[y][x] is not None:
                c = fn(x, y)
                if c:
                    s.c(x, y, s.colour(c) if not c.startswith('#') else c)


def glint(s, names, colour=None):
    """Grade-6 reflection on objects: the top edge pixel of the given regions takes the flame colour. Call after outline."""
    colour = colour or FLAMES[6][1]
    pts = []
    for x, y in reg(s, *names):
        if y > 0 and s.col[y - 1][x] == OUT and (s.mat[y - 1][x] is None or s.mat[y - 1][x][0] == '_'):
            ramp = s.mat[y][x][0]
            if ramp in RAMPS and s.col[y][x] in RAMPS[ramp]:
                pts.append((x, y))
    for x, y in pts:
        s.c(x, y, colour)


def topglow(s, names, depth=1, x0=0, x1=31):
    """Grade-6 reflection on figures: flame colour on the top 1-2 px of the named regions. Call before outline."""
    names = set(names)
    for x in range(x0, x1 + 1):
        for y in range(s.h):
            m = s.mat[y][x]
            if s.col[y][x] is not None and m and m[0] != '_':
                if m[1] in names:
                    for k in range(depth):
                        if y + k < s.h and s.mat[y + k][x] and s.mat[y + k][x][1] in names:
                            s.c(x, y + k, s.colour('N' if k == 0 else 'f:0'))
                break


def eyes(s, x, y, gap=2, brow=True):
    """Bulging eyes: brow, 2px whites, pupil turned inward."""
    g = '.' * gap
    rows = (['oo' + g + 'oo'] if brow else []) + ['WW' + g + 'WW', 'Wo' + g + 'oW']
    s.stamp(x, y, rows)


def sep(s, front, colour=OUT):
    """Outline-coloured seam on the pixels of other parts that touch the front part."""
    front = set(front)
    hits = set()
    for x, y in front:
        for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q = (x + a, y + b)
            if q not in front and s.filled(*q) and s.col[q[1]][q[0]] != colour:
                hits.add(q)
    for x, y in hits:
        s.c(x, y, colour)


def sparks(s, pts):
    for k, (x, y) in enumerate(pts):
        if s.col[y][x] is None:
            s.c(x, y, s.colour('N' if k % 2 else 'Z'))


# ======================================================================= grade 5

@sprite('dasikpan', '다식판', 5)
def dasikpan(s):
    # two clamped planks seen from above the front: the top plank is cut through with a row of round cups
    s.poly([(7, 10), (25, 10), (28, 17), (4, 17)], ('wood', 'top', 'flat', 3))
    s.rect(4, 17, 27, 19, ('wood', 'upper', 'flat', 3))
    s.rect(4, 21, 27, 23, ('wood', 'lower', 'flat', 2))
    # a short handle sticking out of each end of the lower plank
    s.rect(2, 21, 3, 22, ('wood', 'hL', 'flat', 3))
    s.rect(28, 21, 29, 22, ('wood', 'hR', 'flat', 2))
    s.shade()
    # three carved cups: dark hollow, lit far wall, a flower printed in the floor
    cup = ['.kkkk.', 'kddddk', 'dddddd', 'ldfddl', '.llll.']
    for x0 in (6, 13, 20):
        s.stamp(x0, 11, cup, {'k': 'wood:0', 'd': 'wood:1', 'l': 'wood:4', 'f': 'wood:2'})
    # the right cup has just been knocked out: its pine-pollen cake sits on the board beside it
    s.stamp(21, 11, ['cCCc', 'CXCc', 'cCcc'], {'c': 'straw:3', 'C': 'straw:4', 'X': '#fff0b0'})
    # grain on the plank fronts
    recolor(s, ('upper', 'lower'), lambda x, y: 'wood:2' if (y == 18 and (x * 5) % 7 < 3) or (y == 22 and (x * 3) % 8 < 2) else None)
    # gap between the planks is the mouth
    s.stamp(4, 20, ['oooooooooooooooooooooooo'])
    s.stamp(12, 20, ['oKWKKWKo'])
    s.stamp(13, 21, ['oooooo'])
    # face across the upper plank
    s.stamp(8, 16, [
        '.oo.........oo.',
        'oWWo.......oWWo',
        'oWoo.......ooWo',
    ])
    # iron clamp pins at both ends
    s.stamp(5, 18, ['i', 'i', 'i', 'j'], {'i': 'iron:3', 'j': 'iron:4'})
    s.stamp(26, 18, ['i', 'i', 'i', 'j'], {'i': 'iron:2', 'j': 'iron:3'})
    # a row of pressed cakes in front: pine pollen, mugwort, omija, black sesame
    cakes = [(6, ['#8a6428', '#d4ac5c', '#f4dc8a', '#fff4c0']),
             (12, ['#2e5232', '#5a8a48', '#86b864', '#bce08a']),
             (18, ['#7a2430', '#c8506a', '#ec8a9a', '#ffd0d4']),
             (24, ['#141012', '#322a2a', '#5e5250', '#8a807a'])]
    for cx, (a, b, c, d) in cakes:
        s.stamp(cx - 2, 26, ['.bbb.', 'bcdcb', 'bdcdb', 'abcba', '.aaa.'], {'a': a, 'b': b, 'c': c, 'd': d})
    s.outline()
    sparks(s, [(4, 6), (26, 4), (27, 8)])
    s.flame(15, 10)


@sprite('seongjudanji', '성주단지', 5)
def seongjudanji(s):
    # shelf board under the beam the jar is kept on
    s.rect(2, 27, 29, 28, ('wood', 'shelf', 'flat', 3))
    s.rect(4, 29, 5, 29, ('wood', 'legL', 'flat', 2))
    s.rect(26, 29, 27, 29, ('wood', 'legR', 'flat', 1))
    # danji: broad shoulders tapering to a narrow foot, short neck and rolled lip
    s.poly([(10, 14), (21, 14), (25, 16), (26, 19), (24, 23), (21, 26), (10, 26), (7, 23), (5, 19), (6, 16)], ('glaze', 'body', 'cyl', 3))
    s.rect(11, 12, 20, 13, ('glaze', 'neck', 'cyl', 2))
    # hanji cover over the mouth: flat top, tied round the neck, the skirt flaring out
    s.poly([(10, 9), (21, 9), (22, 10), (24, 13), (7, 13), (9, 10)], ('hanji', 'cover', 'flat', 3))
    s.shade()
    # glossy shoulder, unglazed clay showing at the foot
    for x, y in [(8, 16), (9, 15), (10, 15), (7, 17)]:
        s.c(x, y, RAMPS['glaze'][4])
    for x, y in reg(s, 'body'):
        if y >= 25 - (1 if x % 4 == 1 else 0):
            s.c(x, y, RAMPS['onggi'][3] if x < 16 else RAMPS['onggi'][2])
    # finger-drawn grass band low on the belly
    for x in range(8, 24):
        if s.mat[24][x] and s.mat[24][x][1] == 'body':
            s.c(x, 24 - (x % 2), RAMPS['onggi'][4] if x < 16 else RAMPS['onggi'][3])
    # skirt folds, white cotton thread round the neck and the knot's tails
    for x in range(8, 24):
        if x % 3 == 1:
            s.c(x, 12, RAMPS['hanji'][2])
    for x in range(9, 23):
        s.c(x, 11, s.colour('W') if x % 2 else RAMPS['hanji'][2])
    s.stamp(22, 11, ['WW', '.Wh', '.hW', '..W'], {'h': 'hanji:2'})
    # rice grains showing through the paper
    for x, y in [(12, 10), (15, 10), (18, 10), (20, 10)]:
        s.c(x, y, RAMPS['hanji'][2])
    # face on the belly
    s.stamp(9, 18, [
        '.oo......oo.',
        'oWWo....oWWo',
        'oWoo....ooWo',
        '.oo......oo.',
        '....oKKo....',
        '....oooo....',
    ])
    # grain marks on the shelf, a few spilt grains on it
    for x in range(3, 29):
        if x % 5 == 1:
            s.c(x, 28, RAMPS['wood'][2])
    for x in (8, 23, 25):
        s.c(x, 27, RAMPS['hanji'][4])
    s.outline()
    # a scatter of new rice flying up from the cover
    for x, y in [(5, 8), (3, 10), (7, 5), (26, 7), (28, 10), (25, 4)]:
        s.c(x, y, RAMPS['hanji'][4])
    for x, y in [(4, 7), (27, 9)]:
        s.c(x, y, RAMPS['hanji'][2])
    s.flame(15, 9)


# ======================================================================= grade 6

@sprite('yeongdeunghalmang', '영등할망', 6)
def yeongdeunghalmang(s):
    # indigo skirt blown out to the left by her own wind
    s.poly([(10, 18), (18, 18), (21, 24), (22, 29), (6, 29), (2, 27), (4, 25), (7, 22)], ('blue', 'skirt', 'flat', 3))
    # white jeogori and sleeves: the left arm raised into the wind, the right one holding the tewak
    s.poly([(10, 14), (17, 14), (19, 19), (8, 19)], ('hanji', 'coat', 'flat', 3))
    s.line(10, 15, 6, 11, ('hanji', 'sleeveL', 'flat', 3), 2)
    s.line(17, 15, 20, 19, ('hanji', 'sleeveR', 'flat', 2), 2)
    s.rect(4, 9, 5, 10, ('pwood', 'handL', 'flat', 3))
    # tewak: round orange gourd float with its net bag hanging below
    s.ellipse(24.5, 21.5, 4.5, 4, ('gourd', 'tewak', 'sphere', 3))
    s.poly([(21, 25), (28, 25), (26, 29), (23, 29)], ('straw', 'mangsari', 'flat', 2))
    s.rect(20, 19, 21, 21, ('pwood', 'handR', 'flat', 3))
    # head, white hair, bun with a long pin
    s.rect(12, 13, 15, 14, ('pwood', 'neck', 'flat', 2))
    s.ellipse(13.5, 9.5, 4, 3.5, ('pwood', 'head', 'sphere', 3))
    s.ellipse(13.5, 6.5, 4.5, 2, ('porc', 'hair', 'sphere', 3))
    s.ellipse(18.5, 5.5, 2.2, 2, ('porc', 'bun', 'sphere', 3))
    s.shade()
    # grey hair combed back from a centre parting, loose strands blown left, a long brass pin through the bun
    recolor(s, 'hair', lambda x, y: 'porc:1' if (x == 13 and y < 8) or (y == 7 and x % 3 == 0) else None)
    s.stamp(7, 6, ['.p', 'pp', 'p.'], {'p': 'porc:2'})
    s.stamp(17, 5, ['yYYYYy'])
    # white brows over bright eyes, wrinkled cheeks, a smile
    s.stamp(11, 8, ['pp..pp'], {'p': 'porc:4'})
    eyes(s, 11, 9, gap=2, brow=False)
    s.stamp(11, 12, ['oKKo'])
    s.c(10, 11, RAMPS['pwood'][1]); s.c(17, 11, RAMPS['pwood'][1])
    # red ribbon (goreum) streaming left, collar
    s.stamp(12, 15, ['WW', '.W'])
    s.stamp(8, 16, ['RRRR', 'r.Rr', '...R'])
    # skirt hem and folds, a patch
    recolor(s, 'skirt', lambda x, y: 'blue:1' if (x - y // 2) % 5 == 0 and y > 20 else None)
    for x in range(3, 23):
        if s.mat[28][x] and s.mat[28][x][1] == 'skirt':
            s.c(x, 28, s.colour('W') if x % 3 else RAMPS['hanji'][2])
    # tewak net and a sea-mark tie
    recolor(s, 'mangsari', lambda x, y: 'straw:0' if (x + y) % 2 == 0 else None)
    s.stamp(23, 18, ['.ww', 'w..'], {'w': 'gourd:4'})
    for x in range(21, 29):
        s.c(x, 25, RAMPS['straw'][3])
    topglow(s, {'hair', 'bun', 'tewak', 'sleeveL'})
    s.outline()
    # wind curl round the raised hand, rain drops falling on the right
    for x, y in [(3, 4), (2, 5), (1, 6), (1, 7), (2, 8), (5, 3), (6, 3), (7, 4), (6, 6), (5, 6)]:
        s.c(x, y, RAMPS['porc'][4] if y < 6 else RAMPS['blue'][4])
    for x, y in [(29, 12), (29, 13), (27, 15), (30, 17), (30, 18)]:
        s.c(x, y, RAMPS['blue'][4] if y % 2 else RAMPS['blue'][3])
    s.flame(25, 10)
    sparks(s, [(19, 2), (17, 1)])


@sprite('cheonnyeondeungjan', '천년 등잔', 6)
def cheonnyeondeungjan(s):
    # old wooden lamp stand: round foot, tall post, a brass drip tray half way up
    s.rect(7, 27, 24, 28, ('pwood', 'foot', 'flat', 2))
    s.ellipse(15.5, 26.5, 7.5, 1.2, ('pwood', 'foottop', 'flat', 3))
    s.rect(15, 17, 16, 26, ('pwood', 'post', 'cyl', 3))
    s.ellipse(15.5, 22, 5, 0.8, ('brass', 'tray', 'flat', 3))
    # white porcelain oil dish on top, the face on its belly
    s.ellipse(15.5, 13.5, 9, 4.5, ('porc', 'dish', 'sphere', 3))
    for y in range(0, 11):
        for x in range(32):
            if s.mat[y][x] and s.mat[y][x][1] == 'dish':
                s.mat[y][x] = None
    s.ellipse(15.5, 11, 8.5, 1.2, ('porc', 'rim', 'flat', 3))
    s.ellipse(15.5, 11, 6.5, 0.6, ('brass', 'oil', 'flat', 2))
    s.shade()
    sep(s, reg(s, 'tray'))
    # wick and the oil it drinks
    for x in range(10, 22):
        if s.mat[11][x] and s.mat[11][x][1] == 'oil':
            s.c(x, 11, RAMPS['brass'][2] if x % 3 else RAMPS['brass'][3])
    s.c(16, 11, RAMPS['char'][1]); s.c(16, 10, RAMPS['char'][2])
    # cobalt dots under the rim and an old crack mended with a brass staple
    for x in range(9, 23, 3):
        s.c(x, 12, s.colour('B'))
    s.stamp(21, 14, ['o.', '.o', 'yo'], {'y': 'brass:4'})
    s.stamp(9, 13, [
        '.oo.....oo.',
        'oWWo...oWWo',
        'oWoo...ooWo',
        '.oo.....oo.',
        '...oKWKo...',
        '....ooo....',
    ])
    # brass rim on the foot, verdigris on the tray, worn wood, a red thread tied round the post
    for x in range(7, 25):
        s.c(x, 28, RAMPS['brass'][2] if x % 4 else RAMPS['brass'][3])
    for x, y in [(12, 22), (19, 22)]:
        s.c(x, y, SINGLE['G'])
    for x, y in [(10, 27), (21, 27)]:
        s.c(x, y, RAMPS['pwood'][1])
    s.stamp(14, 19, ['RRRR', '.r..'])
    # oil running from the lip down onto the tray
    for x, y in [(24, 13), (24, 14), (24, 15), (23, 16), (22, 21)]:
        s.c(x, y, RAMPS['brass'][3])
    s.outline()
    glint(s, ['rim', 'tray'])
    # flame on the wick, its light flaring out on both sides
    s.flame(16, 10)
    for x, y in [(6, 3), (7, 4), (25, 3), (24, 4), (3, 9), (4, 9), (28, 9), (27, 9), (5, 15), (26, 15)]:
        s.c(x, y, s.colour('N' if (x + y) % 2 else 'Z'))


def contact_sheet(ids, refs=('byeoru', 'dwiju', 'jumadeung', 'tewak', 'jangdok', 'gireumteul', 'gireumbyeong', 'cheonnyeontteoksal')):
    f1 = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 16)
    f2 = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 12)
    SC, CW, CH, COLS = 6, 230, 260, 6
    rows = [(i, *META[i][:2], OUTDIR + f'{i}.png') for i in ids]
    rows += [(r, '(기존 참고)', '?', ROOT + f'packages/client/public/sprites/{r}.png') for r in refs]
    R = (len(rows) + COLS - 1) // COLS
    W = Image.new('RGBA', (COLS * CW + 20, R * CH + 140), (22, 18, 30, 255))
    d = ImageDraw.Draw(W)
    ims = []
    for k, (id_, name, grade, path) in enumerate(rows):
        im = Image.open(path).convert('RGBA'); ims.append(im)
        cx, cy = 10 + (k % COLS) * CW, 10 + (k // COLS) * CH
        d.rectangle([cx + 4, cy + 4, cx + CW - 4, cy + CH - 4], fill=BOARD)
        big = im.resize((im.width * SC, im.height * SC), Image.NEAREST)
        W.alpha_composite(big, (cx + (CW - big.width) // 2, cy + 10))
        d.text((cx + 12, cy + CH - 48), name, fill=(240, 228, 200), font=f1)
        d.text((cx + 12, cy + CH - 26), f'{id_} · {grade}등급 · {im.width}px', fill=(170, 160, 190), font=f2)
    y0 = 10 + R * CH
    d.text((14, y0), '실제 크기 1배 / 2배 (판 색 위)', fill=(170, 160, 190), font=f2)
    x = 14
    for im in ims:
        W.alpha_composite(im, (x, y0 + 20 + 48 - im.height)); x += im.width + 6
    x = 14
    for im in ims:
        if x + im.width * 2 > W.width - 10:
            break
        W.alpha_composite(im.resize((im.width * 2, im.height * 2), Image.NEAREST), (x, y0 + 72 + 96 - im.height * 2 - 30)); x += im.width * 2 + 6
    os.makedirs(os.path.dirname(SHEET), exist_ok=True)
    W.save(SHEET)
    print('sheet', SHEET, W.size)


if __name__ == '__main__':
    args = sys.argv[1:]
    ids = [a for a in args if a in SPRITES] or list(SPRITES)
    for i in ids:
        im = fit(SPRITES[i](), ENEMY_OUT if META[i][2] else OUT)
        a = im.split()[3]
        Wd, H = im.size
        edge = [(x, y) for x in range(Wd) for y in range(H) if a.getpixel((x, y)) and (x in (0, Wd - 1) or y in (0, H - 1))]
        print(i, im.size, 'touches edge' if edge else 'ok')
        im.save(OUTDIR + f'{i}.png')
    contact_sheet([i for i in SPRITES if os.path.exists(OUTDIR + f'{i}.png')])

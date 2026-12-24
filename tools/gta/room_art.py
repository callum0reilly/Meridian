"""The insides of buildings, from ROOMS in js/games/gta/rooms.js.

carves() says what to cut out of the city before it is modelled; build() then
lines each hole with walls, a floor and a ceiling, puts a shopfront in it, and
furnishes it. Each room is its own set of objects, named city_room-<id>_<mat>,
so world.js can stop drawing the ones you're nowhere near.
"""
import math
import random

from kit import WHITE, srgb, shade, put_text

WALL, KERB, CEIL, HEAD = 10, 1.2, 46, 27      # HEAD: top of a doorway
FLOOR = KERB + .3
IRON, STEEL, CREAM, WOOD, DARKWOOD = (srgb(c) for c in ('#1b1d21', '#b4b9be', '#efe9dc', '#9a6a40', '#4a2e1b'))
SERIF = '/System/Library/Fonts/Supplemental/Georgia Bold.ttf'

# walls (material, colour), floor (material, colour), dado colour, lamp material
LOOK = {
    'guns': (('brick', '#8b7a6a'), ('planks', '#7d6a55'), '#3a332c', 'lamp'),
    'food': (('tiles', '#f1efe8'), ('tiles', '#a9a49a'), '#c65a1e', 'daylight'),
    'pub': (('render', '#b98a4e'), ('planks', '#7a4a2a'), '#4a2616', 'lamp'),
    'clothes': (('render', '#f0ece4'), ('planks', '#c9a87c'), '#d9d2c4', 'daylight'),
    'mart': (('render', '#e8ece8'), ('tiles', '#d5d5cf'), '#1d6b45', 'daylight'),
    'flat': (('render', '#c9d2cc'), ('planks', '#a87c52'), '#ece8dd', 'lamp'),
    'garage': (('render', '#9aa3a8'), ('concrete', '#8b8d8c'), '#d1a01f', 'daylight'),
    'bank': (('ashlar', '#ddd6c6'), ('tiles', '#cfc6b2'), '#8a6d3f', 'lamp'),
    'hall': (('ashlar', '#e4dcc8'), ('tiles', '#b7ab94'), '#7a5a34', 'lamp'),
    'station': (('render', '#c7d2dc'), ('tiles', '#8f979c'), '#0b3a8a', 'daylight'),
    'ward': (('render', '#eef3f1'), ('tiles', '#dfe7e6'), '#7fb6ae', 'daylight'),
    'works': (('brick', '#a08a78'), ('concrete', '#7b7c7a'), '#5a5148', 'lamp'),
    'club': (('render', '#2a2233'), ('tiles', '#1d1a24'), '#120d18', 'pink'),
    'arcade': (('render', '#3a2c55'), ('tiles', '#4b3a63'), '#c04b8a', 'cyan'),
}
OUT = {'N': (0, -1), 'S': (0, 1), 'E': (1, 0), 'W': (-1, 0)}


def face_line(r, d, C):
    """How far the street face of the building is from the room, on this side."""
    s = d['side']
    for b in C['BUILDINGS']:
        if b['x'] <= r['x'] and b['y'] <= r['y'] and b['x'] + b['w'] >= r['x'] + r['w'] and b['y'] + b['h'] >= r['y'] + r['h']:
            return {'N': r['y'] - b['y'], 'S': b['y'] + b['h'] - r['y'] - r['h'], 'W': r['x'] - b['x'], 'E': b['x'] + b['w'] - r['x'] - r['w']}[s]
    return WALL


def box_out(r, side, u0, u1, o0, o1, z0, z1):
    """A box on one side of the room: u along the wall, o outward from the room's edge."""
    if side == 'N':
        return (u0, r['y'] - o1, z0, u1, r['y'] - o0, z1)
    if side == 'S':
        return (u0, r['y'] + r['h'] + o0, z0, u1, r['y'] + r['h'] + o1, z1)
    if side == 'W':
        return (r['x'] - o1, u0, z0, r['x'] - o0, u1, z1)
    return (r['x'] + r['w'] + o0, u0, z0, r['x'] + r['w'] + o1, u1, z1)


def span(r, side):
    return (r['x'], r['x'] + r['w']) if side in 'NS' else (r['y'], r['y'] + r['h'])


def has_front(r):
    return bool(r.get('sign')) and r['kind'] != 'garage'


def carves(C):
    out = []
    for r in C['ROOMS']:
        z = KERB + .05
        out.append((r['x'] - .2, r['y'] - .2, z, r['x'] + r['w'] + .2, r['y'] + r['h'] + .2, CEIL + .2))
        for d in r['doors']:
            u0, u1 = d['at'] - d['w'] / 2, d['at'] + d['w'] / 2
            head = HEAD if d['w'] < 40 else 36
            out.append(box_out(r, d['side'], u0, u1, 0, WALL + 13, z, head))
            if has_front(r):          # the whole shopfront is rebuilt
                a, b = span(r, d['side'])
                out.append(box_out(r, d['side'], a - 4, b + 4, 0, WALL + 13, z, 31.2))
    return out


class Wall:
    """A run of wall seen from inside or out: u along it, o outward from the room."""

    def __init__(self, m, r, side):
        self.m, self.r, self.side = m, r, side
        self.lo, self.hi = span(r, side)

    def p(self, u, o):
        r, s = self.r, self.side
        return (u, r['y'] - o) if s == 'N' else (u, r['y'] + r['h'] + o) if s == 'S' else (r['x'] - o, u) if s == 'W' else (r['x'] + r['w'] + o, u)

    def quad(self, mat, u0, u1, o, z0, z1, col, outward, uv=None):
        if u1 - u0 < .01 or z1 - z0 < .01:
            return
        flip = (self.side in 'SW') != outward
        a, b = (u1, u0) if flip else (u0, u1)
        self.m.wall(mat, *self.p(a, o), *self.p(b, o), z0, z1, col, 1 / 32, uv, a if not flip else -a)

    def pierced(self, mat, o, z0, z1, col, outward, holes, lo=None, hi=None):
        u, end = self.lo if lo is None else lo, self.hi if hi is None else hi
        for a, b, h0, h1 in sorted(holes):
            self.quad(mat, u, a, o, z0, z1, col, outward)
            self.quad(mat, a, b, o, z0, min(h0, z1), col, outward)
            self.quad(mat, a, b, o, max(h1, z0), z1, col, outward)
            u = b
        self.quad(mat, u, end, o, z0, z1, col, outward)

    def box(self, mat, u0, u1, o0, o1, z0, z1, col, bottom=True):
        b = box_out(self.r, self.side, u0, u1, o0, o1, z0, z1)
        self.m.box(mat, b[0], b[1], b[2], b[3], b[4], b[5], col, bottom=bottom)

    def reveal(self, u0, u1, o0, o1, z0, z1, mat, col, sill=True):
        """The four inner faces of a hole through the wall."""
        t = .02
        o0 -= .12                    # proud of the wall, or the two faces flicker
        self.box(mat, u0 - t, u0, o0, o1, z0, z1, col)
        self.box(mat, u1, u1 + t, o0, o1, z0, z1, col)
        self.box(mat, u0, u1, o0, o1, z1, z1 + t, shade(col, .7))
        if sill:
            self.box(mat, u0, u1, o0, o1, z0 - .4, z0, col)

    def text(self, mat, s, u, o, z, size, col, outward, maxw, font=SERIF):
        d = (1, 0) if self.side in 'NS' else (0, 1)
        k = -1 if (self.side in 'NE') == outward else 1
        put_text(self.m, mat, s, *self.p(u, o), z, d[0] * k, d[1] * k, size, col, font, maxw)


def shopfront(w, d, face, r, holes):
    m, c = w.m, srgb(r['color'])
    a, b = w.lo - 4, w.hi + 4
    f = face
    w.pierced('paint', f, KERB, 23.5, c, True, holes, a, b)
    for u in (a, b):
        w.box('paint', u - 1.4 if u == b else u, u if u == b else u + 1.4, f - .5, f + 1.6, KERB, 23.5, shade(c, 1.2))
    w.box('paint', a, b, f - 1, f + 2.2, 23.5, 30.2, c)
    w.box('paint', a, b, f - 1, f + 3.2, 30.2, 31.3, shade(c, 1.5))
    w.text('sign', r['sign'], (a + b) / 2, f + 2.35, 26.9, 5.4, WHITE, True, b - a - 8)
    for h0, h1, z0, z1 in holes:
        if z0 > KERB + 1:             # a window: frame, glazing bars, glass
            for u in (h0, h1 - .8, (h0 + h1) / 2 - .3):
                w.box('paint', u, u + (.8 if u != (h0 + h1) / 2 - .3 else .6), f - 1.6, f - .4, z0, z1, shade(c, .7))
            w.box('paint', h0, h1, f - 1.6, f - .4, z0, z0 + .8, shade(c, .7))
            w.quad('glass', h0, h1, f - 1, z0, z1, WHITE, True)
            w.quad('glass', h0, h1, f - 1, z0, z1, WHITE, False)


def room(m, r, C, rng):
    (wmat, wcol), (fmat, fcol), dado, lamp = LOOK[r['kind']]
    wc, fc, dc = srgb(wcol), srgb(fcol), srgb(dado)
    x0, y0, x1, y1 = r['x'], r['y'], r['x'] + r['w'], r['y'] + r['h']
    m.tag = ('room-' + r['id'],)
    m.quad_h(fmat, x0, y0, x1, y1, FLOOR, fc, 1 / 26)
    cc = shade(wc, .62) if r['kind'] not in ('club', 'arcade') else shade(wc, .5)
    m.add('render', [(x0, y0, CEIL), (x1, y0, CEIL), (x1, y1, CEIL), (x0, y1, CEIL)], [(x0 / 32, y0 / 32), (x1 / 32, y0 / 32), (x1 / 32, y1 / 32), (x0 / 32, y1 / 32)], cc)

    for side in 'NSEW':
        w = Wall(m, r, side)
        holes = []
        for d in (q for q in r['doors'] if q['side'] == side):
            u0, u1 = d['at'] - d['w'] / 2, d['at'] + d['w'] / 2
            head = HEAD if d['w'] < 40 else 36
            f = face_line(r, d, C)
            if has_front(r):
                head = 23
                for a, b in ((w.lo + 5, u0 - 4), (u1 + 4, w.hi - 5)):
                    if b - a > 14:
                        holes.append((a, b, 7, 22))
                        w.reveal(a, b, 0, f, 7, 22, 'paint', shade(srgb(r['color']), .8))
            holes.append((u0, u1, KERB, head))
            jamb = srgb(r['color']) if has_front(r) else shade(wc, .8)
            w.reveal(u0, u1, 0, f, KERB, head, 'paint', jamb, sill=False)
            fl = box_out(r, side, u0, u1, 0, f + 1.5, 0, 0)
            m.quad_h(fmat, fl[0], fl[1], fl[3], fl[4], FLOOR, shade(fc, .8), 1 / 26)
            if has_front(r):
                shopfront(w, d, f, r, holes)
            elif d['w'] > 40:           # roller shutter, rolled up, in a steel frame
                for u in (u0, u1 - 1.4):
                    w.box('steel', u, u + 1.4, f - .6, f + 1, KERB, head, STEEL)
                w.box('steel', u0, u1, f - 4, f + 1.8, head - 4, head + 3, STEEL)
                for k in range(3):
                    w.box('paint', u0 + 2, u1 - 2, f - 2, f - 1.4, head - 6 - k * 1.6, head - 4.8 - k * 1.6, shade(STEEL, .8))
                if r.get('sign'):
                    w.box('paint', u0 - 6, u1 + 6, f, f + 1.4, head + 3, head + 12, srgb(r['color']))
                    w.text('sign', r['sign'], d['at'], f + 1.6, head + 7.4, 6.4, WHITE, True, d['w'] + 4)
                if r['id'] == 'warehouse':
                    w.box('paint', u0 - 14, u1 + 14, f, f + 1.2, head + 5, head + 17, srgb('#d1a01f'))
                    w.text('paint', 'BERTH 9', d['at'], f + 1.4, head + 11, 9, IRON, True, 70, None)
            else:                       # a public building: stone frame, open double doors
                for u in (u0 - 2.4, u1):
                    w.box('ashlar', u, u + 2.4, f - 1, f + 1.6, KERB, head + 2.4, srgb('#e4ddcd'))
                w.box('ashlar', u0 - 3, u1 + 3, f - 1, f + 2.2, head, head + 3.4, srgb('#ece5d6'))
                for u in (u0 + .3, u1 - 1.3):
                    w.box('paint', u, u + 1, -10.5, 1, KERB + .4, head - .6, DARKWOOD)
                    w.box('gold', u - .3, u + 1.3, -9.6, -8.9, 12, 15, srgb('#e2b84f'))
        w.pierced(wmat, 0, KERB, CEIL, wc, False, holes)
        # Skirting and a coloured dado, stopping at the holes.
        u = w.lo
        for a, b, z0, _ in sorted(holes) + [(w.hi, w.hi, 0, 0)]:
            if a - u > 1:
                w.box('paint', u, a, -.7, 0, KERB, 3.6, shade(dc, .7))
                if r['kind'] in ('pub', 'bank', 'hall', 'station', 'ward', 'food', 'mart'):
                    w.quad('paint', u, a, -.15, 3.6, 13, dc, False)
                    w.box('paint', u, a, -.6, 0, 13, 13.8, shade(dc, 1.3))
            u = b
        w.box('render', w.lo, w.hi, -1.4, 0, CEIL - 2, CEIL, shade(wc, 1.05))

    lights(m, r, lamp)
    for k, x, y, w_, h_ in r['items']:
        ITEMS[k](m, x, y, x + w_, y + h_, r, rng)
    EXTRA.get(r['kind'], lambda *a: None)(m, r, rng)
    m.tag = None


def lights(m, r, mat):
    nx, ny = max(1, round(r['w'] / 60)), max(1, round(r['h'] / 60))
    for i in range(nx):
        for j in range(ny):
            x, y = r['x'] + (i + .5) * r['w'] / nx, r['y'] + (j + .5) * r['h'] / ny
            if mat == 'lamp':
                m.cyl('paint', x, y, 37, CEIL, .25, .25, 6, IRON, cap=False)
                m.cyl('paint', x, y, 34.5, 37.5, 4.2, 1, 14, srgb('#23382f'))
                m.cyl('lamp', x, y, 33.4, 34.9, 1.5, 1.9, 10)
                m.add('lamp', [(x + 3.6 * math.cos(a), y + 3.6 * math.sin(a), 34.5) for a in (k * math.pi / 6 for k in range(12))])
            else:
                L = r['w'] / nx * .32
                m.box('paint', x - L - .5, y - 2.4, CEIL - 1.6, x + L + .5, y + 2.4, CEIL, srgb('#d6d8d8'), bottom=True)
                m.add(mat, [(x - L, y - 1.7, CEIL - 1.7), (x + L, y - 1.7, CEIL - 1.7), (x + L, y + 1.7, CEIL - 1.7), (x - L, y + 1.7, CEIL - 1.7)])


# ---- furniture --------------------------------------------------------------------
# Every function gets the rectangle you collide with, and fills it.

Z = FLOOR


def along(x0, y0, x1, y1, step, pad=0):
    """Points down the long axis of a rectangle: (x, y, runs along x?)."""
    ax = x1 - x0 >= y1 - y0
    L = (x1 - x0 if ax else y1 - y0) - 2 * pad
    n = max(1, int(L / step))
    for i in range(n):
        t = pad + (i + .5) * L / n
        yield (x0 + t, (y0 + y1) / 2, ax) if ax else ((x0 + x1) / 2, y0 + t, ax)


def bottle(m, x, y, z, rng, k=1.0):
    c = srgb(rng.choice(['#2f6b3a', '#7a4316', '#c9d6d2', '#b98a2a', '#5a1f1a', '#1d4e6b']))
    m.cyl('paint', x, y, z, z + 2.6 * k, .55 * k, .55 * k, 7, c)
    m.cyl('paint', x, y, z + 2.6 * k, z + 4 * k, .5 * k, .2 * k, 7, c)


def counter(m, x0, y0, x1, y1, r, rng, col=None, top=None):
    c = col or {'guns': DARKWOOD, 'food': srgb('#d8dcdc'), 'bank': srgb('#6b4a2c'), 'hall': srgb('#6b4a2c'), 'station': srgb('#2c4a74'), 'ward': srgb('#dfe9e7'),
                'arcade': srgb('#7a2f66')}.get(r['kind'], WOOD)
    m.box('paint', x0 + .8, y0 + .8, Z, x1 - .8, y1 - .8, 12, c)
    m.box('planks' if r['kind'] in ('pub', 'guns', 'clothes') else 'paint', x0, y0, 12, x1, y1, 13.2, top or shade(c, 1.35), bottom=True)
    for px, py, ax in along(x0, y0, x1, y1, 14, 2):
        s = ((x1 - x0) if ax else (y1 - y0)) / 2
        for q in (y0 + .7, y1 - .7) if ax else (x0 + .7, x1 - .7):
            b = (px - 5, q - .15, px + 5, q + .15) if ax else (q - .15, py - 5, q + .15, py + 5)
            m.box('paint', b[0], b[1], 4, b[2], b[3], 10.4, shade(c, .78))
    # A till at one end, so you can see what you're robbing.
    if r.get('till'):
        sx, sy = r['spot']['x'], r['spot']['y']
        ax = x1 - x0 >= y1 - y0
        tx, ty = (min(max(sx + 9, x0 + 4), x1 - 4), (y0 + y1) / 2) if ax else ((x0 + x1) / 2, min(max(sy + 9, y0 + 4), y1 - 4))
        m.box('paint', tx - 2.4, ty - 2.2, 13.2, tx + 2.4, ty + 2.2, 15, IRON)
        m.box('cyan', tx - 1.8, ty - .4, 15, tx + 1.8, ty + .4, 17.6)
    if r['kind'] in ('food',):
        for i, (px, py, ax) in enumerate(along(x0, y0, x1, y1, 16, 8)):
            m.cyl('paint', px, py, 13.2, 15.6, .8, .7, 8, srgb('#c8262c' if i % 2 else '#e8b820'))


def bar(m, x0, y0, x1, y1, r, rng):
    counter(m, x0, y0, x1, y1, r, rng, DARKWOOD if r['kind'] == 'pub' else srgb('#1a1424'))
    for i, (px, py, ax) in enumerate(along(x0, y0, x1, y1, 9, 3)):
        m.cyl('gold', px, py, 13.2, 17.5, .32, .32, 7, srgb('#e2b84f'))
        m.box('paint', px - .5, py - .5, 17, px + .5, py + .5, 20, srgb(('#1b1d20', '#b3261e', '#e8b820')[i % 3]))
    if r['kind'] == 'club':
        m.box('pink', x0 - .1, y0, 11, x1 + .1, y1, 11.6)
        bx = r['x']
        for k in range(4):
            m.box('paint', bx, y0, 14 + k * 6, bx + 4, y1, 14.6 + k * 6, IRON)
            for y in range(int(y0) + 3, int(y1) - 2, 5):
                bottle(m, bx + 2, y, 14.6 + k * 6, rng, 1.1)
        m.box('cyan', bx, y0, 38.5, bx + .6, y1, 39.4)


def shelf(m, x0, y0, x1, y1, r, rng):
    m.box('paint', x0, y0, Z, x1, y1, 3, srgb('#5d6266'))
    ax = x1 - x0 >= y1 - y0
    top = 28
    mid = ((x0 + x1) / 2, (y0 + y1) / 2)
    if ax:
        m.box('paint', x0, mid[1] - .3, 3, x1, mid[1] + .3, top, srgb('#b9bfc2'))
    else:
        m.box('paint', mid[0] - .3, y0, 3, mid[0] + .3, y1, top, srgb('#b9bfc2'))
    pal = ['#c8262c', '#e8b820', '#1f6f9a', '#2f8a4a', '#e9e6dc', '#d86a1e', '#6a3a86', '#8a5a34']
    for k in range(4):
        z = 3 + k * 6.2
        m.box('paint', x0, y0, z, x1, y1, z + .5, srgb('#d6dadb'), bottom=True)
        for px, py, _ in along(x0, y0, x1, y1, 2.7, .6):
            for s in (-1, 1):
                d = min(x1 - x0, y1 - y0) / 4
                qx, qy = (px, py + s * d) if ax else (px + s * d, py)
                h, c = rng.uniform(2.4, 4.8), srgb(rng.choice(pal))
                if r['kind'] == 'mart' and k == 3 or rng.random() < .25:
                    m.cyl('paint', qx, qy, z + .5, z + .5 + h * .8, .95, .95, 7, c)
                else:
                    m.box('paint', qx - 1.1, qy - 1.1, z + .5, qx + 1.1, qy + 1.1, z + .5 + h, c)


def fridge(m, x0, y0, x1, y1, r, rng):
    m.box('paint', x0, y0, Z, x1, y1, 31, srgb('#30363b'))
    top = y0 <= r['y'] + 1
    y = y1 + .15 if top else y0 - .15
    n = max(1, int((x1 - x0) / 15))
    for i in range(n):
        a, b = x0 + 1 + i * (x1 - x0 - 2) / n, x0 + (i + 1) * (x1 - x0 - 2) / n
        q = (a, y, b, y) if top else (b, y, a, y)
        m.wall('daylight', *q, 4, 28.5)
        for k in range(4):
            z = 4.6 + k * 6
            for j in range(int((b - a) / 2)):
                x, c = a + 1.2 + j * 2, srgb(rng.choice(['#c8262c', '#1f7a45', '#e8b820', '#1b1d20', '#d86a1e', '#4aa8d8']))
                yy = y + (.7 if top else -.7)
                m.cyl('paint', x, yy, z, z + 3.6, .75, .6, 7, c)
            m.box('steel', a, min(y, y + (1.6 if top else -1.6)), z - .5, b, max(y, y + (1.6 if top else -1.6)), z, STEEL, bottom=True)


def gunrack(m, x0, y0, x1, y1, r, rng):
    m.box('planks', x0, y0, Z, x1, y1, 34, shade(WOOD, .6))
    ax = x1 - x0 >= y1 - y0
    near = (y0 if y0 > r['spot']['y'] else y1) if ax else (x0 if x0 > r['spot']['x'] else x1)
    s = -1 if (near > (r['spot']['y'] if ax else r['spot']['x'])) else 1
    for k in range(3):
        for px, py, _ in along(x0, y0, x1, y1, 17, 3):
            z = 14 + k * 6.6
            L = rng.uniform(4.6, 7.4)
            q = near + s * .5
            def b(mat, a, c, z0, z1, col, t=.35):
                if ax:
                    m.box(mat, px + a, q - t, z0, px + c, q + t, z1, col, bottom=True)
                else:
                    m.box(mat, q - t, py + a, z0, q + t, py + c, z1, col, bottom=True)
            b('steel', -1, L, z + .7, z + 1.4, srgb('#5a5f66'))
            b('paint', -2.4, 1.6, z, z + 1.7, IRON, .5)
            b('paint', -L * .9, -2.2, z - 1.1, z + .9, DARKWOOD, .45)
            b('paint', .4, 1.3, z - 2.4, z, IRON)


def crates(m, x0, y0, x1, y1, r, rng):
    s = 11
    nx, ny = max(1, round((x1 - x0) / s)), max(1, round((y1 - y0) / s))
    dx, dy = (x1 - x0) / nx, (y1 - y0) / ny
    for i in range(nx):
        for j in range(ny):
            for k in range(rng.choice((2, 3, 3))):
                a, b, z = x0 + i * dx, y0 + j * dy, Z + k * 9
                c = shade(srgb('#b08650'), rng.uniform(.75, 1.15))
                m.box('planks', a + .3, b + .3, z, a + dx - .3, b + dy - .3, z + 8.8, c)
                for q in (z + .1, z + 7.6):
                    m.box('planks', a, b, q, a + dx, b + dy, q + 1.2, shade(c, .8), bottom=True)


def table(m, x0, y0, x1, y1, r, rng):
    cx, cy, w = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2
    c = DARKWOOD if r['kind'] in ('pub', 'club') else srgb('#d9d4c8') if r['kind'] == 'food' else WOOD
    m.cyl('paint', cx, cy, Z, Z + .7, 3.2, 3.2, 12, IRON)
    m.cyl('paint', cx, cy, Z, 10, .6, .6, 8, IRON, cap=False)
    m.cyl('planks', cx, cy, 10, 11, w * .72, w * .72, 18, shade(c, 1.2))
    for a in (0, 2.1, 4.2):
        x, y = cx + math.cos(a) * w * .84, cy + math.sin(a) * w * .84
        m.cyl('paint', x, y, Z, 6, .4, .4, 6, IRON, cap=False)
        m.cyl('paint', x, y, 6, 7.2, 1.9, 1.9, 10, srgb('#7d1f2a'))
    for a in (1, 3.4):
        x, y = cx + math.cos(a) * w * .35, cy + math.sin(a) * w * .35
        if r['kind'] in ('pub', 'club', 'works'):
            m.cyl('paint', x, y, 11, 13, .55, .7, 8, srgb('#1a0e08'))
            m.cyl('paint', x, y, 13, 13.6, .7, .72, 8, srgb('#f3e6c4'))
        else:
            m.cyl('paint', x, y, 11, 11.5, 1.6, 1.8, 10, WHITE)


def sofa(m, x0, y0, x1, y1, r, rng):
    c = srgb('#3f6b66') if r['kind'] == 'flat' else srgb('#7fb6ae')
    m.box('paint', x0, y0, Z, x1, y1, 6, shade(c, .8))
    back = y1 if y1 > r['y'] + r['h'] / 2 else y0
    b0, b1 = (back - 3, back) if back == y1 else (back, back + 3)
    m.box('paint', x0, b0, 6, x1, b1, 12.5, c)
    for x in (x0, x1 - 2.4):
        m.box('paint', x, y0, 6, x + 2.4, y1, 9, c)
    n = max(2, int((x1 - x0) / 13))
    for i in range(n):
        a = x0 + 2.8 + i * (x1 - x0 - 5.6) / n
        m.box('paint', a, y0 + .6, 6, a + (x1 - x0 - 5.6) / n - .5, y1 - 3.2 if back == y1 else y1 - .6, 7.4, shade(c, 1.2))


def bed(m, x0, y0, x1, y1, r, rng):
    m.box('planks', x0, y0, Z, x1, y1, 4.5, DARKWOOD)
    m.box('planks', x0, y0, 4.5, x0 + 1.4, y1, 13, DARKWOOD)
    m.box('paint', x0 + 1.4, y0 + .8, 4.5, x1 - .6, y1 - .8, 7.6, CREAM)
    m.box('paint', x0 + 12, y0 + .3, 5, x1 - .3, y1 - .3, 8.3, srgb('#28457c'))
    m.box('paint', x0 + 11, y0 + .3, 8, x0 + 14, y1 - .3, 8.7, CREAM)
    for y in (y0 + 3, (y0 + y1) / 2 + 1):
        m.box('paint', x0 + 2.4, y, 7.6, x0 + 8.4, y + 9, 9.4, WHITE)


def cot(m, x0, y0, x1, y1, r, rng):
    m.box('steel', x0, y0, 5, x1, y1, 6, STEEL, bottom=True)
    for x in (x0 + 1, x1 - 1):
        for y in (y0 + 1, y1 - 1):
            m.cyl('steel', x, y, Z, 5, .35, .35, 6, STEEL, cap=False)
    m.box('paint', x0 + .5, y0 + .6, 6, x1 - .5, y1 - .6, 8, WHITE)
    m.box('paint', x0 + .3, y0 + 11, 6.4, x1 - .3, y1 - .4, 8.5, srgb('#8fc4d8'))
    m.box('paint', x0 + 2, y0 + 1.4, 8, x1 - 2, y0 + 7, 9.4, WHITE)
    m.box('steel', x0, y0, 6, x1, y0 + .6, 12, STEEL)
    m.box('cyan', x1 + 1, y0 + .4, 20, x1 + 7, y0 + 1, 24)


def tv(m, x0, y0, x1, y1, r, rng):
    m.box('planks', x0, y0, Z, x1, y1, 6.5, DARKWOOD)
    cy = (y0 + y1) / 2
    m.box('paint', x0 + 2, cy - .5, 7.4, x1 - 2, cy + .5, 19, IRON, bottom=True)
    m.wall('cyan', x0 + 3, cy + .6, x1 - 3, cy + .6, 8.2, 18.2)
    m.box('paint', (x0 + x1) / 2 - 2, cy - 1, 6.5, (x0 + x1) / 2 + 2, cy + 1, 7.4, IRON)


def kitchen(m, x0, y0, x1, y1, r, rng):
    c = srgb('#c9cfd2') if r['kind'] == 'food' else srgb('#e6e2d6')
    mat = 'steel' if r['kind'] == 'food' else 'paint'
    m.box(mat, x0, y0, Z, x1, y1, 13, c)
    ax = x1 - x0 >= y1 - y0
    m.box('paint', x0, y0, 13, x1, y1, 14, IRON if r['kind'] != 'food' else srgb('#e9ecee'), bottom=True)
    wall_n = (y0 <= r['y'] + 1) if ax else (x0 <= r['x'] + 1)
    for i, (px, py, _) in enumerate(along(x0, y0, x1, y1, 16, 2)):
        if r['kind'] == 'food' and i % 2 == 0:       # fryers, with a hood over them
            m.box('gold', px - 4, py - 2.4, 14, px + 4, py + 2.4, 14.3, srgb('#d9a02a'))
            m.box('steel', px - 5, py - 3, 14.2, px + 5, py - 2.4, 16, STEEL)
        elif i % 3 == 1:
            m.cyl('steel', px, py, 14, 17, 1.8, 1.8, 12, STEEL)
    if ax:
        a, b = (y0, y0 + 5) if wall_n else (y1 - 5, y1)
        m.box(mat, x0, a, 26, x1, b, 36, c, bottom=True)
        if r['kind'] == 'food':                       # the menu, lit up over the range
            y = b + .15 if wall_n else a - .15
            n = max(1, int((x1 - x0) / 30))
            for i in range(n):
                p, q = x0 + 2 + i * (x1 - x0) / n, x0 + (i + 1) * (x1 - x0) / n - 2
                m.wall('daylight', *((p, y, q, y) if wall_n else (q, y, p, y)), 27, 35)
                yy = y + (.15 if wall_n else -.15)
                for k in range(5):
                    e = p + 1.5 + rng.uniform(.35, .6) * (q - p)
                    m.wall('paint', *((p + 1.5, yy, e, yy) if wall_n else (e, yy, p + 1.5, yy)), 28 + k * 1.35, 28.6 + k * 1.35, srgb('#5a1a12'))
                    m.wall('paint', *((q - 5, yy, q - 1.5, yy) if wall_n else (q - 1.5, yy, q - 5, yy)), 28 + k * 1.35, 28.6 + k * 1.35, srgb('#5a1a12'))
    else:
        a, b = (x0, x0 + 5) if wall_n else (x1 - 5, x1)
        m.box(mat, a, y0, 26, b, y1, 36, c, bottom=True)


def rails(m, x0, y0, x1, y1, r, rng):
    cx = (x0 + x1) / 2
    for z in (17, 33):
        m.box('steel', cx - .3, y0, z, cx + .3, y1, z + .6, STEEL, bottom=True)
        y = y0 + 1
        while y < y1 - 2:
            c = srgb(rng.choice(['#1f4f8f', '#7d1f2a', '#1b1d21', '#c9b28a', '#5b6b52', '#e6e2d6', '#a8562a', '#4a4f57']))
            for _ in range(rng.randint(3, 6)):
                if y > y1 - 2:
                    break
                w, L = 3.6, rng.uniform(9, 12)
                m.box('paint', cx - w, y, z - L, cx + w, y + 1, z - 1.6, shade(c, rng.uniform(.85, 1.2)), bottom=True)
                m.box('paint', cx - w * .5, y + .2, z - 1.6, cx + w * .5, y + .8, z - .4, shade(c, .8))
                y += 1.35
            y += 2.4
    for y in (y0 + .4, y1 - .4):
        m.box('steel', cx - .4, y - .4, Z, cx + .4, y + .4, 34, STEEL)
    m.box('planks', x0, y0, Z, x1, y1, 3, srgb('#d8c09a'))


def wall_(m, x0, y0, x1, y1, r, rng):
    mat, col = LOOK[r['kind']][0]
    m.box(mat, x0, y0, KERB, x1, y1, CEIL, shade(srgb(col), .95), top=False)


def vault(m, x0, y0, x1, y1, r, rng):
    cy = (y0 + y1) / 2
    m.box('steel', x0, y0, Z, x1, y1, 38, srgb('#8f979e'))
    for k, (rad, c) in enumerate(((17, '#c3c9ce'), (14.5, '#9aa2a9'), (12, '#d2d7db'))):
        o = x0 - 1 - k * .8
        ring = [(o, cy + rad * math.cos(a), 20 + rad * math.sin(a)) for a in (i * math.pi / 16 for i in range(32))]
        m.add('steel', ring[::-1], None, srgb(c))
        m.add('steel', ring, None, srgb(c))
        for p, q in zip(ring, ring[1:] + ring[:1]):
            m.add('steel', [p, q, (x0, q[1], q[2]), (x0, p[1], p[2])], None, srgb(c))
            m.add('steel', [q, p, (x0, p[1], p[2]), (x0, q[1], q[2])], None, srgb(c))
    for i in range(5):
        a = i * math.tau / 5
        m.box('gold', x0 - 4.4, cy + 6 * math.cos(a) - .8, 20 + 6 * math.sin(a) - .8, x0 - 2.6, cy + 6 * math.cos(a) + .8, 20 + 6 * math.sin(a) + .8, srgb('#e2b84f'), bottom=True)
        m.add('gold', [(x0 - 3.4, cy - .5, 20), (x0 - 3.4, cy + .5, 20), (x0 - 3.4, cy + 6 * math.cos(a) + .4, 20 + 6 * math.sin(a)), (x0 - 3.4, cy + 6 * math.cos(a) - .4, 20 + 6 * math.sin(a))], None, srgb('#e2b84f'))


def desk(m, x0, y0, x1, y1, r, rng):
    m.box('planks', x0, y0, 10, x1, y1, 11, WOOD, bottom=True)
    for x in (x0, x1 - 6):
        m.box('paint', x, y0 + .5, Z, x + 6, y1 - .5, 10, srgb('#7d868c'))
    m.box('paint', x0 + 9, y0 + 3, 12.4, x0 + 19, y0 + 3.8, 18.6, IRON, bottom=True)
    m.wall('cyan', x0 + 9.6, y0 + 3.9, x0 + 18.4, y0 + 3.9, 13, 18)
    m.box('paint', x0 + 21, y0 + 4, 11, x0 + 27, y0 + 10, 11.6, WHITE)


def lockers(m, x0, y0, x1, y1, r, rng):
    m.box('paint', x0, y0, Z, x1, y1, 30, srgb('#4d6a8c'))
    n = int((x1 - x0) / 7.5)
    for i in range(n):
        a = x0 + i * (x1 - x0) / n
        m.box('paint', a + .4, y1, 2.4, a + (x1 - x0) / n - .4, y1 + .5, 29, srgb('#5f81a8'))
        m.box('steel', a + 5, y1 + .5, 15, a + 5.6, y1 + 1, 17.4, STEEL)
        for k in range(3):
            m.box('paint', a + 2, y1 + .5, 24 + k * 1.2, a + 5.4, y1 + .6, 24.5 + k * 1.2, IRON)


def vat(m, x0, y0, x1, y1, r, rng):
    cx, cy, w = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2
    c = srgb('#d08a52')
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        m.cyl('steel', cx + math.cos(a) * w * .7, cy + math.sin(a) * w * .7, Z, 8, .9, .9, 8, STEEL, cap=False)
    m.cyl('copper_', cx, cy, 6, 9, w * .5, w * .94, 28, c, cap=False)
    m.cyl('copper_', cx, cy, 9, 30, w * .94, w * .94, 28, c, cap=False)
    m.dome('copper_', cx, cy, 30, w * .94, 9, 28, 6, c)
    m.cyl('copper_', cx, cy, 38, CEIL, 2, 1.6, 12, c, cap=False)
    for z in (12, 27):
        m.cyl('gold', cx, cy, z, z + 1, w * .97, w * .97, 28, srgb('#e2b84f'), cap=False)


def bench(m, x0, y0, x1, y1, r, rng):
    m.box('planks', x0, y0, 9, x1, y1, 10.4, WOOD, bottom=True)
    m.box('paint', x0 + .5, y0 + .5, Z, x1 - .5, y1 - .5, 5, srgb('#b3261e'))
    for px, py, ax in along(x0, y0, x1, y1, 9, 2):
        k = rng.random()
        if k < .45:
            m.cyl('paint', px, py, 10.4, 13.6, 1.4, 1.4, 10, srgb(rng.choice(['#d8352c', '#1f6fb0', '#e8b820', '#2f8a4a', '#e9e6dc', '#ff5a00'])))
        elif k < .75:
            m.box('steel', px - 2, py - .6, 10.4, px + 2, py + .6, 11.4, STEEL)


def tyres(m, x0, y0, x1, y1, r, rng):
    w = min(x1 - x0, y1 - y0) / 2
    for px, py, ax in along(x0, y0, x1, y1, 2 * w, 0):
        for k in range(rng.choice((3, 4, 5))):
            m.cyl('paint', px, py, Z + k * 3.2, Z + k * 3.2 + 3, w * .92, w * .92, 18, shade(IRON, rng.uniform(.6, 1.1)))
            m.cyl('steel', px, py, Z + k * 3.2 + 3, Z + k * 3.2 + 3.1, w * .5, w * .5, 12, shade(STEEL, .6))


def arcade(m, x0, y0, x1, y1, r, rng):
    left = x0 < r['x'] + r['w'] / 2
    n = int((y1 - y0) / 11)
    pal = ['#c8262c', '#1f6fb0', '#e8b820', '#2f8a4a', '#8a3a9a', '#d86a1e']
    for i in range(n):
        a, b = y0 + i * (y1 - y0) / n + .5, y0 + (i + 1) * (y1 - y0) / n - .5
        c = srgb(pal[i % len(pal)])
        bx = (x0, x0 + 8) if left else (x1 - 8, x1)
        m.box('paint', bx[0], a, Z, bx[1], b, 27, c)
        px = (x0 + 8, x1) if left else (x0, x1 - 8)
        m.box('paint', px[0], a, Z, px[1], b, 11, shade(c, .8))
        x = x0 + 8.15 if left else x1 - 8.15
        s = 1 if left else -1
        q = (x, b - .8, x, a + .8) if left else (x, a + .8, x, b - .8)
        m.wall('cyan' if i % 2 else 'pink', *q, 13, 21)
        m.wall('sign', *(q[0], q[1], q[2], q[3]), 22.6, 26.4)
        for k in range(3):
            m.cyl('paint', x + s * 2.6, a + 2.4 + k * 2.2, 11, 11.8, .6, .6, 7, srgb(pal[(i + k + 1) % 6]))


def dj(m, x0, y0, x1, y1, r, rng):
    m.box('paint', x0, y0, Z, x1, y1, 12, srgb('#0f0c14'))
    m.box('cyan', x0, y1, 4, x1, y1 + .3, 5)
    m.box('pink', x0, y1, 8, x1, y1 + .3, 9)
    for x in (x0 + 10, x1 - 10):
        m.cyl('steel', x, (y0 + y1) / 2, 12, 13, 4.4, 4.4, 20, STEEL)
        m.cyl('paint', x, (y0 + y1) / 2, 13, 13.3, 4, 4, 20, IRON)
    for x in (x0 - 13, x1 + 1):
        m.box('paint', x, y0, Z, x + 12, y0 + 11, 32, srgb('#141118'))
        for z in (9, 17, 25):
            ring = [(x + 6 + 3.4 * math.cos(a), y0 + 11.2, z + 3.4 * math.sin(a)) for a in (i * math.pi / 8 for i in range(16))]
            m.add('steel', ring, None, srgb('#4a4d55'))
            m.add('steel', ring[::-1], None, srgb('#4a4d55'))


ITEMS = dict(counter=counter, bar=bar, shelf=shelf, fridge=fridge, gunrack=gunrack, crates=crates, table=table, sofa=sofa, bed=bed, cot=cot, tv=tv, kitchen=kitchen,
             rails=rails, vault=vault, desk=desk, lockers=lockers, vat=vat, bench=bench, tyres=tyres, arcade=arcade, dj=dj)
ITEMS['wall'] = wall_


# ---- what belongs to the room rather than to any one thing in it ----

def picture(m, r, side, u, z, w, h, col, frame=DARKWOOD):
    k = Wall(m, r, side)
    k.box('paint', u - w / 2 - .8, u + w / 2 + .8, -.7, 0, z - .8, z + h + .8, frame)
    k.quad('paint', u - w / 2, u + w / 2, -.8, z, z + h, col, False)
    k.quad('paint', u - w / 2, u + w / 2, -.85, z, z + h * .4, shade(col, .55), False)


def free(r, side):
    """Stretches of wall with neither a door nor a window in them."""
    if any(d['side'] == side for d in r['doors']):
        return []
    lo, hi = span(r, side)
    n = max(1, int((hi - lo) / 38))
    return [lo + (i + .5) * (hi - lo) / n for i in range(n)]


def pub_extra(m, r, rng):
    for side in 'NSEW':
        for u in free(r, side):
            picture(m, r, side, u, 20, rng.uniform(8, 13), rng.uniform(7, 10), srgb(rng.choice(['#4f7a52', '#8a5a34', '#3a5f86', '#a8842f', '#7d1f2a'])), srgb('#a07a2c'))
    x = r['x']
    for k in range(3):
        m.box('planks', x, r['y'] + 4, 17 + k * 6, x + 3.4, r['y'] + r['h'] - 4, 17.6 + k * 6, DARKWOOD, bottom=True)
        for y in range(int(r['y']) + 6, int(r['y'] + r['h']) - 5, 3):
            bottle(m, x + 1.8, y, 17.6 + k * 6, rng)
    for u in (r['x'] + 22, r['x'] + r['w'] - 24):       # beams
        m.box('planks', u, r['y'], CEIL - 5, u + 3, r['y'] + r['h'], CEIL - .2, DARKWOOD, bottom=True)


def food_extra(m, r, rng):
    for side in 'EW':
        for u in free(r, side):
            picture(m, r, side, u, 18, 12, 14, srgb(rng.choice(['#e8b820', '#d86a1e', '#c8262c'])), srgb('#f1efe8'))


def flat_extra(m, r, rng):
    cx, cy = r['spot']['x'], r['spot']['y']
    m.quad_h('paint', cx - 24, cy - 16, cx + 24, cy + 16, FLOOR + .15, srgb('#7d2f38'))
    m.quad_h('paint', cx - 21, cy - 13, cx + 21, cy + 13, FLOOR + .25, srgb('#c9a56a'))
    m.quad_h('paint', cx - 17, cy - 9, cx + 17, cy + 9, FLOOR + .35, srgb('#7d2f38'))
    for side in 'NSEW':
        for u in free(r, side)[::2]:
            picture(m, r, side, u, 19, 13, 9, srgb(rng.choice(['#3a5f86', '#4f7a52', '#c98a4a'])))


def garage_extra(m, r, rng):
    x, y = r['spot']['x'], r['spot']['y']
    for s in (-1, 1):
        m.box('steel', x - 26, y + s * 11 - 2.5, Z, x + 26, y + s * 11 + 2.5, Z + .5, STEEL)
    for i in range(0, 56, 8):
        m.quad_h('paint', x - 28 + i, y - 21, x - 24 + i, y - 19.4, FLOOR + .1, srgb('#e8b820'))
        m.quad_h('paint', x - 28 + i, y + 19.4, x - 24 + i, y + 21, FLOOR + .1, srgb('#e8b820'))


def bank_extra(m, r, rng):
    x0, x1, y = r['x'] + 14, 1650, r['spot']['y']
    m.quad_h('paint', x0 - 14, y - 9, x1, y + 9, FLOOR + .15, srgb('#7d1f2a'))
    for s in (-1, 1):
        m.quad_h('gold', x0 - 14, y + s * 8 - .5, x1, y + s * 8 + .5, FLOOR + .2, srgb('#e2b84f'))
        for x in (x0 + 6, x0 + 28, x0 + 50):
            m.cyl('gold', x, y + s * 12, Z, 11, .5, .5, 8, srgb('#e2b84f'))
            m.dome('gold', x, y + s * 12, 11, .9, .9, 8, 3, srgb('#e2b84f'))
        for x in (x0 + 17, x0 + 39):
            m.box('paint', x - 11, y + s * 12 - .3, 9.4, x + 11, y + s * 12 + .3, 10.2, srgb('#7d1f2a'), bottom=True)


def station_extra(m, r, rng):
    w = Wall(m, r, 'N')
    w.box('paint', 2280, 2344, -.6, 0, 24, 40, srgb('#0b3a8a'))
    w.text('sign', 'GARDA', 2312, -.8, 32, 9, WHITE, False, 54)
    for x in range(2212, 2234, 4):            # a cell
        m.cyl('steel', x, 740, Z, CEIL, .5, .5, 7, STEEL, cap=False)


def ward_extra(m, r, rng):
    w = Wall(m, r, 'N')
    c = r['x'] + 90
    w.box('stop_', c - 6, c + 6, -.6, 0, 28.5, 31.5, srgb('#c8262c'))
    w.box('stop_', c - 1.5, c + 1.5, -.7, 0, 24, 36, srgb('#c8262c'))


def works_extra(m, r, rng):
    for u in range(int(r['x']) + 40, int(r['x'] + r['w']) - 20, 55):       # roof trusses
        m.box('steel', u, r['y'], CEIL - 4, u + 1.6, r['y'] + r['h'], CEIL - .1, srgb('#6b7278'), bottom=True)
    x0, x1, y0, y1 = r['x'], r['x'] + r['w'], r['y'], r['y'] + r['h']
    for i in range(0, int(x1 - x0) - 20, 12):
        m.quad_h('paint', x0 + 10 + i, (y0 + y1) / 2 - .6, x0 + 17 + i, (y0 + y1) / 2 + .6, FLOOR + .1, srgb('#e8b820'))


def club_extra(m, r, rng):
    x0, y0 = 2780, 1300
    pal = ['pink', 'cyan', 'paint', 'paint']
    for i in range(7):
        for j in range(4):
            k = pal[(i * 3 + j * 5) % 4]
            m.quad_h(k, x0 + i * 18 + .4, y0 + j * 18 + .4, x0 + i * 18 + 17.6, y0 + j * 18 + 17.6, FLOOR + .15, srgb('#17121f') if k == 'paint' else WHITE)
    m.cyl('steel', x0 + 63, y0 + 36, 36, CEIL, .2, .2, 5, STEEL, cap=False)
    m.dome('steel', x0 + 63, y0 + 36, 33, 4.4, 4.4, 14, 6, WHITE)
    m.cyl('steel', x0 + 63, y0 + 36, 29, 33, 1, 4.4, 14, WHITE, cap=False)
    for side in 'NE':
        w = Wall(m, r, side)
        for z, k in ((20, 'pink'), (26, 'cyan'), (32, 'pink')):
            w.box(k, w.lo + 3, w.hi - 3, -.5, 0, z, z + .7, WHITE)


def arcade_extra(m, r, rng):
    for side in 'EWS':
        w = Wall(m, r, side)
        w.box('pink', w.lo + 2, w.hi - 2, -.5, 0, 33, 33.8, WHITE)
        w.box('cyan', w.lo + 2, w.hi - 2, -.5, 0, 36, 36.8, WHITE)
    m.cyl('gold', r['x'] + 50, r['y'] + 46, Z, 8, 6, 6, 8, srgb('#e2b84f'))
    for k in range(8):                         # a two-penny pusher
        a, b = k * math.pi / 4, (k + 1) * math.pi / 4


EXTRA = dict(pub=pub_extra, food=food_extra, flat=flat_extra, garage=garage_extra, bank=bank_extra, station=station_extra, ward=ward_extra,
             works=works_extra, club=club_extra, arcade=arcade_extra)


def build(m, C):
    rng = random.Random(404)
    for r in C['ROOMS']:
        room(m, r, C, rng)

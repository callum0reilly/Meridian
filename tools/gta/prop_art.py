"""Street furniture, guns, pickups and the Garda helicopter.

Everything here is drawn as instances or clones, so each thing is one small
model at the origin, standing on z=0 and facing +x. Names are an interface:
world.js looks for prop_*, gun_*, item_* and heli_*.
"""
import math
from mathutils import Vector
from kit import Mesh, WHITE, material, srgb, shade, put_text

GREEN, BLACK, STEEL = srgb('#1d7a45'), srgb('#17191c'), srgb('#aab0b5')


def mats():
    return {
        'paint': material('paint', rough=.45),
        'steel': material('steel', rough=.28, metal=1.0),
        'glass': material('glass', (.02, .03, .035), .05, vcol=False),
        'lamp': material('lamp', color=(1, .8, .5), rough=.4, emit=(1, .72, .38), vcol=False),
        'ad': material('ad', rough=.3, emit=(1, 1, 1), emit_str=.4),
        'gun': material('gun', (.03, .03, .035), .35, .8, vcol=False),
        'go': material('go', color=(.05, .5, .15), rough=.3, emit=(.05, 1, .3), vcol=False),
        'stop': material('stop', color=(.5, .04, .03), rough=.3, emit=(1, .06, .03), vcol=False),
        'strobe': material('strobe', color=(.05, .15, 1), rough=.2, emit=(.05, .22, 1), vcol=False),
    }


def tube(m, mat, a, b, r0, r1=None, n=8, col=WHITE, cap=True):
    """A cylinder between any two points."""
    r1 = r0 if r1 is None else r1
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    u = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))).normalized()
    w = d.cross(u)
    ring = [(math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)) for i in range(n)]
    P = lambda c, r, k: tuple(c + (u * ring[k % n][0] + w * ring[k % n][1]) * r)
    for i in range(n):
        m.add(mat, [P(a, r0, i + 1), P(a, r0, i), P(b, r1, i), P(b, r1, i + 1)], None, col)
    if cap:
        m.add(mat, [P(a, r0, i) for i in range(n)], None, col)
        m.add(mat, [P(b, r1, n - 1 - i) for i in range(n)], None, col)


def prism(m, mat, outline, y0, y1, col=WHITE):
    """Extrude an (x, z) outline, listed anticlockwise seen from +y south, along y."""
    n = len(outline)
    area = sum(outline[i][0] * outline[(i + 1) % n][1] - outline[(i + 1) % n][0] * outline[i][1] for i in range(n))
    o = outline if area > 0 else outline[::-1]
    m.add(mat, [(x, y1, z) for x, z in o], None, col)
    m.add(mat, [(x, y0, z) for x, z in o[::-1]], None, col)
    for i in range(n):
        (xa, za), (xb, zb) = o[i], o[(i + 1) % n]
        m.add(mat, [(xa, y0, za), (xb, y0, zb), (xb, y1, zb), (xa, y1, za)], None, shade(col, .92))


# ---- the street ---------------------------------------------------------------

def bin_(m):
    m.cyl('paint', 0, 0, 0, 1, 2.3, 2.3, 14, BLACK)
    m.cyl('paint', 0, 0, 1, 9.5, 2.1, 2.4, 14, srgb('#24503a'), cap=False)
    for k in range(7):
        a = k * math.pi * 2 / 7
        tube(m, 'paint', (math.cos(a) * 2.35, math.sin(a) * 2.35, 1.4), (math.cos(a) * 2.6, math.sin(a) * 2.6, 9), .16, n=4, col=srgb('#1a3b2b'))
    m.cyl('paint', 0, 0, 9.5, 10.2, 2.7, 2.7, 14, BLACK)
    m.cyl('paint', 0, 0, 12.2, 13.4, 2.7, .6, 14, BLACK)
    for a in (0, 2.1, 4.2):
        tube(m, 'paint', (math.cos(a) * 2.3, math.sin(a) * 2.3, 10), (math.cos(a) * 2.3, math.sin(a) * 2.3, 12.4), .22, n=5, col=BLACK)


def bench(m):
    wood = srgb('#8a5a33')
    for y in (-7, 7):
        prism(m, 'paint', [(-2.2, 0), (-1.5, 0), (-1.2, 5), (2, 5), (2.2, 0), (2.9, 0), (2.6, 5.9), (-1.3, 5.9), (-2.6, 11.4), (-3.2, 11.2)], y - .35, y + .35, BLACK)
    for x in (-.9, .5, 1.9):
        m.box('paint', x - .6, -8.4, 5.9, x + .6, 8.4, 6.4, wood, bottom=True)
    for z, x in ((7.6, -1.9), (9.2, -2.3), (10.7, -2.7)):
        m.box('paint', x - .15, -8.4, z - .55, x + .35, 8.4, z + .55, wood, bottom=True)


def bollard(m):
    m.cyl('paint', 0, 0, 0, 1.2, 1.35, 1.2, 10, BLACK, cap=False)
    m.cyl('paint', 0, 0, 1.2, 9, 1.0, .8, 10, BLACK, cap=False)
    m.cyl('paint', 0, 0, 7.2, 8.1, 1.02, 1.0, 10, srgb('#e9e9e2'), cap=False)
    m.dome('paint', 0, 0, 9, 1.05, 1.3, 10, 4, BLACK)


def postbox(m):
    m.cyl('paint', 0, 0, 0, 1.4, 3.0, 2.8, 18, BLACK, cap=False)
    m.cyl('paint', 0, 0, 1.4, 14.5, 2.55, 2.55, 18, GREEN, cap=False)
    m.cyl('paint', 0, 0, 14.5, 15.4, 3.05, 3.05, 18, GREEN)
    m.dome('paint', 0, 0, 15.4, 2.9, 1.4, 18, 4, GREEN)
    m.box('paint', 2.4, -1.4, 12.2, 2.75, 1.4, 12.9, BLACK)
    m.box('paint', 2.42, -1.2, 8.4, 2.68, 1.2, 10.9, srgb('#efe9d6'))
    put_text(m, 'paint', 'POST', 2.75, 0, 11.5, 0, -1, 1.1, srgb('#e2b84f'))


def bike(m, col=srgb('#d8352c')):
    R = 2.9
    for cx in (-4.2, 4.2):
        ring = [(cx + R * math.cos(a * math.pi / 9), R + .2 + R * math.sin(a * math.pi / 9)) for a in range(18)]
        for (xa, za), (xb, zb) in zip(ring, ring[1:] + ring[:1]):
            tube(m, 'paint', (xa, 0, za), (xb, 0, zb), .2, n=4, col=BLACK, cap=False)
        for a in range(6):
            t = a * math.pi / 6
            tube(m, 'steel', (cx - 2.8 * math.cos(t), 0, 3.1 - 2.8 * math.sin(t)), (cx + 2.8 * math.cos(t), 0, 3.1 + 2.8 * math.sin(t)), .05, n=3, cap=False)
    bb, seat, headt, headb = (-.4, 0, 3), (-1.9, 0, 7.4), (2.9, 0, 7.6), (3.2, 0, 6.6)
    for a, b, r in ((bb, seat, .28), (bb, headb, .32), (seat, headt, .26), ((-4.2, 0, 3.1), bb, .2), ((-4.2, 0, 3.1), seat, .2), ((4.2, 0, 3.1), headt, .24)):
        tube(m, 'paint', a, b, r, n=6, col=col)
    tube(m, 'steel', seat, (-2.2, 0, 8.4), .18, n=5)
    m.box('paint', -3.4, -.6, 8.3, -1, .6, 8.9, BLACK, bottom=True)
    tube(m, 'steel', headt, (2.7, 0, 9), .18, n=5)
    tube(m, 'paint', (2.9, -2, 9), (2.9, 2, 9), .22, n=5, col=BLACK)
    m.cyl('steel', bb[0], .4, 2.4, 3.6, .3, .3, 6)


def rack(m):
    for y in (-7.5, 0, 7.5):
        pts = [(-3, y, 0), (-3, y, 6), (-2, y, 7.4), (2, y, 7.4), (3, y, 6), (3, y, 0)]
        for a, b in zip(pts, pts[1:]):
            tube(m, 'steel', a, b, .32, n=7)


def table(m, brolly=srgb('#c8262c')):
    m.cyl('paint', 0, 0, 0, .5, 2.2, 2.2, 14, BLACK)
    tube(m, 'steel', (0, 0, .5), (0, 0, 19), .28, n=6)
    m.cyl('paint', 0, 0, 7.2, 7.7, 4, 4, 18, srgb('#d9cdb6'))
    m.cyl('paint', 0, 0, 6.8, 7.2, .4, 4, 18, BLACK, cap=False)
    n = 8
    for i in range(n):
        a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        c = brolly if i % 2 else srgb('#f1ece0')
        p, q = (9.5 * math.cos(a), 9.5 * math.sin(a)), (9.5 * math.cos(b), 9.5 * math.sin(b))
        m.add('paint', [(*q, 17), (*p, 17), (0, 0, 21)], None, c)
        m.add('paint', [(*p, 17), (*q, 17), (0, 0, 20.8)], None, shade(c, .5))
        m.add('paint', [(*q, 15.6), (*p, 15.6), (*p, 17), (*q, 17)], None, shade(c, .9))
    for sx, sy in ((5.6, 0), (-5.6, 0), (0, 5.6)):
        for lx in (-1.2, 1.2):
            for ly in (-1.2, 1.2):
                tube(m, 'steel', (sx + lx, sy + ly, 0), (sx + lx * .9, sy + ly * .9, 4.7), .12, n=4)
        m.box('paint', sx - 1.5, sy - 1.5, 4.6, sx + 1.5, sy + 1.5, 5, srgb('#7a4a2c'), bottom=True)
        dx, dy = (sx > 0) - (sx < 0), (sy > 0) - (sy < 0)
        m.box('paint', *((sx + dx * 1.4 - .15, sy - 1.5) if dx else (sx - 1.5, sy + 1.25)), 5, *((sx + dx * 1.4 + .15, sy + 1.5) if dx else (sx + 1.5, sy + 1.55)), 9.6, srgb('#7a4a2c'), bottom=True)


def planter(m):
    m.box('paint', -4, -8, 0, 4, 8, 5.4, srgb('#3a3f45'), top=False)
    m.box('paint', -4.4, -8.4, 5.4, 4.4, 8.4, 6.2, srgb('#4a5057'), bottom=True)
    import random
    r = random.Random(4)
    for _ in range(26):
        x, y, h = r.uniform(-3, 3), r.uniform(-7, 7), r.uniform(1.5, 4.5)
        m.cyl('paint', x, y, 6, 6 + h, .5, 1.6, 6, shade(srgb('#3f7a35'), r.uniform(.6, 1.2)))
    for _ in range(22):
        x, y = r.uniform(-3.2, 3.2), r.uniform(-7.2, 7.2)
        m.cyl('paint', x, y, 8.5, 10 + r.random() * 1.5, .3, .9, 6, srgb(r.choice(['#e8434f', '#f2c230', '#ffffff', '#c04bd0', '#f39ac0'])))


def cone(m):
    m.box('paint', -1.9, -1.9, 0, 1.9, 1.9, .5, srgb('#26282b'))
    for z0, z1, r0, r1, c in ((.5, 3.2, 1.4, .98, '#ec5b1c'), (3.2, 4.8, .98, .73, '#f2f0ea'), (4.8, 7.4, .73, .3, '#ec5b1c')):
        m.cyl('paint', 0, 0, z0, z1, r0, r1, 12, srgb(c), cap=z1 > 7)


def signal(m):
    m.cyl('paint', 0, 0, 0, 1.5, 1.4, 1.1, 10, BLACK, cap=False)
    m.cyl('paint', 0, 0, 1.5, 34, .7, .6, 10, BLACK)
    m.cyl('paint', 0, 0, 8, 10, .72, .72, 10, srgb('#f2c230'), cap=False)
    m.box('paint', .4, -1.7, 24, 2.4, 1.7, 33.6, BLACK, bottom=True)
    m.box('paint', .2, -2.5, 23.3, .5, 2.5, 34.3, srgb('#e8e8e2'), bottom=True)
    for z, k in ((32, 'stop'), (28.8, None), (25.6, 'go')):
        tube(m, k or 'paint', (2.4, 0, z), (2.62, 0, z), 1.15, n=14, col=srgb('#5a3a08'))
        prism(m, 'paint', [(2.4, z + 1.2), (4, z + 1.35), (4, z + 1.6), (2.4, z + 1.6)], -1.3, 1.3, BLACK)
    m.box('paint', -.3, -1.4, 15, 1.1, 1.4, 18.4, srgb('#d9b51c'), bottom=True)


def lamppost(m, twin=False):
    c = srgb('#1d2a26')
    m.cyl('paint', 0, 0, 0, 1.2, 2.3, 2.0, 12, c, cap=False)
    m.cyl('paint', 0, 0, 1.2, 5.5, 1.5, 1.1, 12, c, cap=False)
    m.cyl('paint', 0, 0, 5.5, 6.3, 1.5, 1.4, 12, c)
    m.cyl('paint', 0, 0, 6.3, 40, .72, .5, 10, c)
    m.cyl('paint', 0, 0, 30, 31, .95, .95, 10, c)
    tube(m, 'paint', (0, -3, 35.5), (0, 3, 35.5), .22, n=6, col=c)
    m.cyl('paint', 0, 0, 39.5, 40.4, 1.6, 1.8, 8, c)
    m.cyl('lamp', 0, 0, 40.4, 44, 1.3, 2.0, 8)
    m.cyl('paint', 0, 0, 44, 46.2, 2.35, .6, 8, c)
    m.cyl('paint', 0, 0, 46.2, 47.6, .3, .1, 6, c)


def shelter(m):
    """Bus stop: back to the wall, open side +x."""
    f = srgb('#2b2f34')
    for y in (-15, 0, 15):
        m.box('paint', -4, y - .4, 0, -3.2, y + .4, 24, f)
    m.box('paint', -4.4, -16, 23.6, 6, 16, 24.6, f, bottom=True)
    for y0, y1 in ((-14.4, -.6), (.6, 14.4)):
        m.box('glass', -3.75, y0, 3, -3.55, y1, 22.5, bottom=True)
    m.box('paint', -2.6, -10, 5.4, .2, 10, 6, srgb('#c0392b'), bottom=True)
    for y in (-8, 8):
        tube(m, 'steel', (-1.2, y, 0), (-1.2, y, 5.4), .3, n=6)
    m.box('paint', -3.6, 15, 1.5, 3.4, 15.9, 22.6, f, bottom=True)
    # The lit advert, both faces.
    m.wall('ad', -3, 16, 2.8, 16, 3, 21.5, srgb('#154a37'))
    m.wall('ad', 2.8, 14.9, -3, 14.9, 3, 21.5, srgb('#154a37'))
    put_text(m, 'ad', 'pint?', -.1, 16.15, 12, 1, 0, 1.9, srgb('#f3e6c4'))
    put_text(m, 'ad', 'pint?', -.1, 14.75, 12, -1, 0, 1.9, srgb('#f3e6c4'))
    m.cyl('paint', 6.5, -14, 0, 27, .5, .5, 8, f)
    m.box('paint', 6.3, -16.2, 22.4, 6.7, -11.8, 27.2, srgb('#f2c230'), bottom=True)
    put_text(m, 'paint', 'BUS', 6.85, -14, 24.8, 0, -1, 1.7, srgb('#15307a'))


def kiosk(m):
    c = srgb('#1f5a3e')
    m.box('paint', -4, -4, 0, 4, 4, 2, BLACK, top=False)
    m.box('paint', -3.7, -3.7, 2, 3.7, 3.7, 24, shade(c, .5), top=False)
    for x in (-3.7, 3.1):
        for y in (-3.7, 3.1):
            m.box('paint', x - .2, y - .2, 0, x + .8, y + .8, 25, c)
    for s in ((-3, 3.9, 3, 3.9), (3, -3.9, -3, -3.9), (3.9, 3, 3.9, -3), (-3.9, -3, -3.9, 3)):
        m.wall('glass', *s, 6, 21)
    m.box('paint', -4.3, -4.3, 22, 4.3, 4.3, 26, c, bottom=True)
    m.box('paint', -3.4, -3.4, 26, 3.4, 3.4, 27.4, c)
    put_text(m, 'paint', 'TELEFÓN', 0, 4.45, 24, 1, 0, 1.7, srgb('#f3ead2'))
    put_text(m, 'paint', 'TELEFÓN', 4.45, 0, 24, 0, -1, 1.7, srgb('#f3ead2'))


def crate(m):
    m.box('paint', -4, -4, 0, 4, 4, 7, srgb('#8b6a3e'), bottom=True)
    for z in (0, 6):
        m.box('paint', -4.3, -4.3, z, 4.3, 4.3, z + 1.1, srgb('#6f5230'), bottom=True)


PROPS = dict(bin=bin_, bench=bench, bollard=bollard, postbox=postbox, bike=bike, rack=rack, table=table, planter=planter,
             cone=cone, signal=signal, lamp=lamppost, shelter=shelter, kiosk=kiosk)


# ---- guns: grip at the origin, barrel along +x ----------------------------------

def pistol(m):
    prism(m, 'gun', [(-.5, .1), (3.1, .1), (3.1, .95), (-.7, .95)], -.28, .28)
    prism(m, 'gun', [(-.4, .1), (.65, .1), (.2, -1.75), (-.8, -1.75)], -.24, .24)
    tube(m, 'gun', (.6, 0, -.05), (1.5, 0, -.45), .08, n=4)
    tube(m, 'gun', (1.5, 0, -.45), (1.6, 0, .1), .08, n=4)


def smg(m):
    prism(m, 'gun', [(-1, .1), (3.9, .1), (3.9, 1.35), (-1, 1.35)], -.38, .38)
    prism(m, 'gun', [(-.3, .1), (.7, .1), (.3, -1.7), (-.7, -1.7)], -.27, .27)
    prism(m, 'gun', [(1.9, .1), (2.7, .1), (3.1, -2.9), (2.2, -2.9)], -.22, .22)
    tube(m, 'gun', (3.9, 0, .8), (6, 0, .8), .22, n=8)
    prism(m, 'gun', [(-1, 1), (-3.8, .8), (-3.8, -.9), (-3.4, -.9), (-3.3, .5), (-1, .6)], -.16, .16)
    prism(m, 'gun', [(.4, 1.35), (.9, 1.35), (.8, 1.8), (.5, 1.8)], -.12, .12)


def shotgun(m):
    wood = srgb('#5d3a20')
    prism(m, 'gun', [(-.6, 0), (2.6, .1), (2.6, 1.1), (-.6, 1.1)], -.36, .36)
    prism(m, 'paint', [(-.6, 1), (-1.6, .5), (-5.4, -.1), (-5.4, -1.8), (-1.2, -.6), (-.4, -.9), (0, .1)], -.32, .32, wood)
    tube(m, 'gun', (2.6, 0, .85), (9.4, 0, .85), .24, n=8)
    tube(m, 'gun', (2.6, 0, .35), (8.2, 0, .35), .2, n=8)
    tube(m, 'paint', (4.3, 0, .35), (6.7, 0, .35), .42, n=8, col=wood)


def rifle(m):
    prism(m, 'gun', [(-1.2, .1), (3.6, .1), (3.6, 1.3), (-1.2, 1.3)], -.34, .34)
    prism(m, 'gun', [(-.4, .1), (.6, .1), (.1, -1.7), (-.8, -1.7)], -.26, .26)
    prism(m, 'gun', [(1.5, .1), (2.6, .1), (3.3, -2.4), (2.3, -2.7)], -.22, .22)
    prism(m, 'paint', [(3.6, .2), (6.6, .3), (6.6, 1.1), (3.6, 1.2)], -.4, .4, srgb('#3b4034'))
    tube(m, 'gun', (6.6, 0, .8), (10, 0, .8), .2, n=8)
    prism(m, 'gun', [(9.2, .8), (9.6, .8), (9.5, 1.7), (9.3, 1.7)], -.1, .1)
    prism(m, 'paint', [(-1.2, 1.1), (-5.2, .9), (-5.2, -1.2), (-4.4, -1.2), (-3.2, .1), (-1.2, .2)], -.28, .28, srgb('#3b4034'))
    tube(m, 'gun', (.2, 0, 1.75), (2.8, 0, 1.75), .34, n=10)


def hurl(m):
    """Ash, a metre long, with a flat broad heel and a band round it."""
    ash = srgb('#d8b483')
    prism(m, 'paint', [(-2, -.3), (7.4, -.32), (9.4, -.9), (11.6, -.7), (12.2, .6), (11, 1.5), (9, 1), (7.4, .32), (-2, .3)], -.2, .2, ash)
    prism(m, 'paint', [(-2.2, -.36), (1.6, -.36), (1.6, .36), (-2.2, .36)], -.28, .28, srgb('#1d7a45'))
    prism(m, 'steel', [(9.7, -.98), (10.3, -.95), (10.3, 1.36), (9.7, 1.22)], -.23, .23)


def rpg(m):
    olive = srgb('#55603a')
    tube(m, 'paint', (-6.5, 0, 1.6), (4.2, 0, 1.6), .62, n=12, col=olive)
    tube(m, 'paint', (-8, 0, 1.6), (-6.5, 0, 1.6), 1.05, .62, 12, olive)
    tube(m, 'paint', (-1.8, 0, 1.6), (2, 0, 1.6), .78, n=12, col=srgb('#6e4a2a'))
    prism(m, 'gun', [(-.4, 1), (.5, 1), (.2, -1.5), (-.7, -1.5)], -.25, .25)
    prism(m, 'gun', [(1.6, 1), (2.2, 1), (2, -1.1), (1.4, -1.1)], -.22, .22)
    prism(m, 'gun', [(.6, 2.2), (1.2, 2.2), (1.2, 3.4), (.6, 3.4)], -.15, .15)
    warhead(m, 4.2, 1.6)


def warhead(m, x=0.0, z=0.0):
    olive = srgb('#49562f')
    tube(m, 'paint', (x, 0, z), (x + 1.4, 0, z), .4, 1.05, 12, olive, cap=False)
    tube(m, 'paint', (x + 1.4, 0, z), (x + 2.6, 0, z), 1.05, 1.0, 12, olive, cap=False)
    tube(m, 'paint', (x + 2.6, 0, z), (x + 5, 0, z), 1.0, .12, 12, olive, cap=False)


def rocket(m):
    warhead(m, 1.5)
    tube(m, 'paint', (-4, 0, 0), (1.5, 0, 0), .38, n=8, col=srgb('#777d72'))
    for k in range(4):
        a = k * math.pi / 2
        m.add('paint', [(-4, 0, 0), (-1.8, 0, 0), (-4, math.cos(a) * 1.7, math.sin(a) * 1.7)], None, BLACK)
        m.add('paint', [(-4, math.cos(a) * 1.7, math.sin(a) * 1.7), (-1.8, 0, 0), (-4, 0, 0)], None, BLACK)


# ---- pickups --------------------------------------------------------------------

def medkit(m):
    m.box('paint', -2.2, -3.2, 0, 2.2, 3.2, 4.6, srgb('#f1f1ec'), bottom=True)
    m.box('paint', -.5, -1.2, 4.6, .5, 1.2, 5.6, BLACK)
    for s in (2.25, -2.25):
        d = -1 if s > 0 else 1
        m.wall('stop', s, -.6 * d, s, .6 * d, .8, 3.8)
        m.wall('stop', s, -1.5 * d, s, 1.5 * d, 1.7, 2.9)


def vest(m):
    c = srgb('#1c2b4a')
    prism(m, 'paint', [(-1.1, 0), (1.1, 0), (1.3, 3), (1, 6.4), (-1, 6.4), (-1.3, 3)], -2.6, 2.6, c)
    for y in (-2, 2):
        prism(m, 'paint', [(-.8, 6.3), (.8, 6.3), (.6, 8), (-.6, 8)], y - .7, y + .7, c)
    m.box('paint', 1, -2.2, 3.4, 1.5, 2.2, 4.6, srgb('#e9f02a'), bottom=True)
    m.box('paint', -1.5, -2.2, 3.4, -1, 2.2, 4.6, srgb('#e9f02a'), bottom=True)


def cash(m):
    for i, (x, y, r) in enumerate(((-.4, .3, .2), (.5, -.4, -.3), (0, .2, .1))):
        z = i * .75
        c = [(-1.5, -.75), (1.5, -.75), (1.5, .75), (-1.5, .75)]
        p = [(x + a * math.cos(r) - b * math.sin(r), y + a * math.sin(r) + b * math.cos(r)) for a, b in c]
        g = srgb('#7fae6a')
        m.add('paint', [(*q, z + .7) for q in p[::-1]], None, g)
        for k in range(4):
            m.add('paint', [(*p[(k + 1) % 4], z), (*p[k], z), (*p[k], z + .7), (*p[(k + 1) % 4], z + .7)], None, shade(g, .75))
    m.box('paint', -.35, -1.1, 2.2, .35, 1.1, 2.3, srgb('#f2efe2'))


# ---- the Garda helicopter ---------------------------------------------------------

def helicopter():
    m = Mesh()
    navy, white, yel = srgb('#10295e'), srgb('#eef1f3'), srgb('#e9f02a')
    prof = [(-13, 2.2, 14.5, 1.6), (-9, 5.2, 13, 4.2), (-3, 7.6, 12, 6.2), (5, 7.8, 11.6, 6.4), (11, 6.6, 11, 5.4), (15.5, 4, 10, 3.4), (18, .6, 9.2, .5)]
    n = 18
    P = lambda k, i: (prof[k][0], prof[k][1] * math.cos(2 * math.pi * i / n), prof[k][2] + prof[k][3] * math.sin(2 * math.pi * i / n))
    for k in range(len(prof) - 1):
        for i in range(n):
            a = 2 * math.pi * (i + .5) / n
            up, front = math.sin(a), k >= 3
            mat = 'glass' if (front and up > .1) or (k == 2 and .1 < up < .85) else 'paint'
            col = yel if -.35 < up < .1 and k < 4 else (navy if up < -.35 else white)
            m.add(mat, [P(k, i + 1), P(k, i), P(k + 1, i), P(k + 1, i + 1)][::-1], None, col)
    tube(m, 'paint', (-10, 0, 15), (-42, 0, 18.5), 2.6, .9, 12, navy)
    prism(m, 'paint', [(-40, 18), (-44, 18), (-48, 28), (-45, 28)], -.35, .35, white)
    m.box('paint', -39, -7, 18, -36, 7, 18.5, navy, bottom=True)
    m.box('paint', -8, -2.6, 17.5, 4, 2.6, 21, white)
    m.cyl('paint', -1, 0, 21, 24.5, .9, .7, 10, BLACK)
    for s in (-1, 1):
        tube(m, 'paint', (-10, s * 7.5, .6), (14, s * 7.5, .6), .5, n=8, col=BLACK)
        for x in (-5, 7):
            tube(m, 'paint', (x, s * 7.5, .6), (x, s * 5, 7.4), .38, n=6, col=BLACK)
        put_text(m, 'paint', 'GARDA', -25, s * 3.4, 17.2, s, 0, 2.6, white)
    m.cyl('strobe', 2, 0, 5, 6, .8, .8, 8)
    m.cyl('strobe', -45.5, 0, 28, 28.8, .5, .5, 8)
    m.cyl('gun', 12, 0, 4.6, 7, 1.6, 1.6, 12)
    out = m.build('heli_body', MATS)
    r = Mesh()
    for k in range(4):
        a = k * math.pi / 2 + .3
        c, s = math.cos(a), math.sin(a)
        q = [(1, -.9), (44, -.9), (44, .9), (1, .9)]
        pts = [(x * c - y * s, x * s + y * c, 0) for x, y in q]
        r.add('paint', pts[::-1], None, srgb('#2a2d31'))
        r.add('paint', pts, None, srgb('#2a2d31'))
    r.cyl('paint', 0, 0, -.6, .6, 1.8, 1.8, 10, BLACK)
    out += r.build('heli_rotor', MATS)
    t = Mesh()
    for k in range(3):
        a = k * 2 * math.pi / 3
        t.add('paint', [(0, 0, 0), (6 * math.cos(a), 0, 6 * math.sin(a)), (6 * math.cos(a + .2), 0, 6 * math.sin(a + .2))], None, BLACK)
        t.add('paint', [(6 * math.cos(a + .2), 0, 6 * math.sin(a + .2)), (6 * math.cos(a), 0, 6 * math.sin(a)), (0, 0, 0)], None, BLACK)
    return out + t.build('heli_tail', MATS)


MATS = {}


def build():
    MATS.update(mats())
    out = []
    groups = [(PROPS, 'prop_'), (dict(pistol=pistol, smg=smg, shotgun=shotgun, rpg=rpg, rifle=rifle, hurl=hurl, rocket=rocket), 'gun_'),
              (dict(health=medkit, armour=vest, cash=cash, crate=crate), 'item_')]
    for fns, prefix in groups:
        for name, fn in fns.items():
            m = Mesh()
            fn(m)
            out += m.build(prefix + name, MATS, smooth=('steel',))
    return out + helicopter()

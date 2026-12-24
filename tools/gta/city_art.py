"""Dublin, modelled from city.js rectangles. See kit.py for the coordinates."""
import math
import random
import numpy as np
import room_art
from kit import (Mesh, WHITE, srgb, shade, noise, normal_from_height, blocks_pattern,
                 image, grey, material, put_text)

SERIF = '/System/Library/Fonts/Supplemental/Georgia Bold.ttf'
HT = 1.5            # city.js heights are map-scale; this makes them storeys
KERB = 1.2          # pavement height over the road; index.js has the same number
WATER_Z = -14
GROUND = 30         # ground-floor height

GRANITE = srgb('#b9b6ae')
PORTLAND = srgb('#ddd6c6')
TRIM = srgb('#ece8dd')
SLATE = srgb('#7d838c')
COPPER = srgb('#5f9c84')
GOLD = srgb('#e2b84f')
DOORS = [srgb(c) for c in ('#b3261e', '#1f4f8f', '#1d6b45', '#e0b021', '#5b2a6e', '#161a1f', '#0f6f78', '#c65a1e')]
STUCCO = [srgb(c) for c in ('#e8dcc0', '#d9c7a4', '#c9d3d6', '#e6d3cf', '#cfd8c3', '#f0ead9')]
SHOPS = ['Byrne & Sons', 'The Copper Kettle', 'Liffey Books', 'Moore Records', 'Nolan Shoes', 'Quay Barbers',
         'Tiger Tattoo', 'O\'Dowd Butchers', 'Gael Bakery', 'Anna\'s Flowers', 'Northside Vapes', 'Dolan Opticians',
         'Pearse Pharmacy', 'Spud Shack', 'Kavanagh Tailors', 'Hatch Coffee', 'Phoenix Bikes', 'Molloy Jewellers',
         'Rí-Rá Chipper', 'Lucky Bookies', 'Emerald Phones', 'Swift Travel', 'Joyce & Co', 'The Yarn Room']
PUBNAMES = ['The Black Stag', 'Fitzgerald\'s', 'The Harp & Hound', 'Mulligan\'s Rest', 'The Snug', 'The Liffey Swan',
            'O\'Hara\'s', 'The Tin Whistle']


def materials():
    n = 512
    # Brick: 36 courses x 12 bricks per 32-unit tile, which is brick-sized next
    # to a 22-unit person. Greyscale-ish; vertex colour tints.
    N = 1024
    r, j = blocks_pattern(N, 36, 12, 1.9, 1)
    g, broad = noise(N, 32, 2), noise(N, 4, 40)
    v = (0.70 + 0.46 * r) * (0.86 + 0.28 * g) * (0.88 + 0.24 * broad)
    mortar = np.array([0.80, 0.77, 0.72])
    brick = grey(v) * j[..., None] + mortar * (1 - j[..., None])
    b_n = normal_from_height(j * 1.0 + g * 0.3, 1.5)
    # Ashlar granite: 6 courses x 3 blocks.
    r2, j2 = blocks_pattern(n, 6, 3, 2.0, 3)
    sp = np.random.default_rng(4).random((n, n))
    a = (0.86 + 0.14 * r2) * (0.90 + 0.12 * noise(n, 8, 5)) * (0.95 + 0.08 * sp)
    ashlar = grey(a * (0.72 + 0.28 * j2))
    a_n = normal_from_height(j2 * 0.9 + sp * 0.12, 1.5)
    # Painted render.
    p = 0.90 + 0.12 * noise(n, 6, 6, 5)
    p_n = normal_from_height(noise(n, 64, 7, 3), 0.8)
    # Tarmac: aggregate, patches, faint cracks.
    sp2 = np.random.default_rng(8).random((n, n))
    crack = np.clip(np.abs(noise(n, 5, 9, 4) - 0.5) * 110, 0, 1)
    t = (0.20 + 0.06 * noise(n, 6, 10) + 0.08 * sp2) * (0.91 + 0.09 * crack)
    t_n = normal_from_height(sp2 * 0.5 + noise(n, 64, 11, 2), 1.1)
    # Granite paving flags and stone setts.
    r3, j3 = blocks_pattern(n, 6, 4, 2.4, 12)
    pv = (0.50 + 0.12 * r3) * (0.9 + 0.16 * noise(n, 16, 13)) * (0.70 + 0.30 * j3) * (0.95 + 0.09 * sp)
    pv_n = normal_from_height(j3 + sp * 0.12, 1.3)
    r4, j4 = blocks_pattern(n, 14, 10, 4.5, 14)
    st = (0.36 + 0.20 * r4) * (0.55 + 0.45 * j4) * (0.9 + 0.15 * sp)
    st_n = normal_from_height(np.sqrt(j4) * 1.6 + sp * 0.1, 2.0)
    # Slates.
    r5, j5 = blocks_pattern(n, 14, 10, 1.6, 15)
    y = (np.mgrid[0:n, 0:n][0] / n * 14) % 1
    sl = (0.62 + 0.30 * r5) * (0.75 + 0.25 * j5) * (0.82 + 0.18 * (1 - y))
    sl_n = normal_from_height((1 - y) * 0.9 + j5 * 0.4, 1.4)
    # Grass.
    gr = noise(n, 8, 16, 6) * 0.5 + np.random.default_rng(17).random((n, n)) * 0.5
    grass = np.dstack([0.16 + 0.16 * gr, 0.33 + 0.22 * gr, 0.10 + 0.08 * gr])

    # Floorboards, floor tiles, poured concrete.
    r6, j6 = blocks_pattern(n, 8, 2, 1.8, 21)
    grain = noise(n, 4, 22, 3)
    streak = np.repeat(np.random.default_rng(23).random((n, 1)), n, axis=1)
    pk = (0.66 + 0.30 * r6) * (0.80 + 0.14 * grain + 0.10 * streak) * (0.45 + 0.55 * j6)
    pk_n = normal_from_height(j6 * 0.8 + streak * 0.15, 1.0)
    r7, j7 = blocks_pattern(n, 6, 6, 2.2, 24, 0.0)
    tl = (0.86 + 0.12 * r7) * (0.62 + 0.38 * j7)
    tl_n = normal_from_height(j7, 1.0)
    cn = 0.74 + 0.22 * noise(n, 5, 25, 5) + 0.05 * sp

    img = lambda nm, d, nr=None: (image(nm, d), image(nm + '_n', nr, 'Non-Color') if nr is not None else None)
    br, brn = img('brick', brick, b_n)
    ash, ashn = img('ashlar', ashlar, a_n)
    ren, renn = img('render', grey(p), p_n)
    tar, tarn = img('tarmac', np.dstack([t * 1.0, t, t * 1.02]), t_n)
    pav, pavn = img('paving', np.dstack([pv * 1.02, pv, pv * 0.96]), pv_n)
    sett, settn = img('setts', np.dstack([st * 1.0, st, st * 1.04]), st_n)
    sla, slan = img('slate', grey(sl), sl_n)
    gra, _ = img('grass', grass)
    win, wine = window_atlas()
    plk, plkn = img('planks', grey(pk), pk_n)
    til, tiln = img('tiles', grey(tl), tl_n)
    con, _ = img('concrete', grey(cn))
    return {
        'brick': material('brick', rough=0.88, tex=br, nrm=brn),
        'ashlar': material('ashlar', rough=0.80, tex=ash, nrm=ashn),
        'render': material('render', rough=0.78, tex=ren, nrm=renn, nstr=0.6),
        'tarmac': material('tarmac', rough=0.90, tex=tar, nrm=tarn, nstr=0.8),
        'paving': material('paving', rough=0.82, tex=pav, nrm=pavn),
        'setts': material('setts', rough=0.72, tex=sett, nrm=settn),
        'slate': material('slate', rough=0.62, tex=sla, nrm=slan),
        'grass': material('grass', rough=0.95, tex=gra),
        'window': material('window', rough=0.12, tex=win, emit_tex=wine),
        'paint': material('paint', rough=0.45),
        'marking': material('marking', rough=0.7),
        'steel': material('steel', rough=0.22, metal=1.0),
        'copper': material('copper', rough=0.6),
        'gold': material('gold', rough=0.3, metal=0.9),
        'lamp': material('lamp', color=(1, .8, .5), rough=0.4, emit=(1, 0.72, 0.38), vcol=False),
        'neon': material('neon', rough=0.4, emit=(1, 0.16, 0.12), vcol=False),
        'bluelamp': material('bluelamp', color=(.1, .25, 1), rough=0.3, emit=(0.08, 0.25, 1.0), vcol=False),
        'bark': material('bark', rough=0.95),
        'leaves': material('leaves', rough=0.8, tex=leaf_image(), alpha=True, double=True),
        'water': material('water', color=(0.03, 0.09, 0.10), rough=0.08, vcol=False),
        'hills': material('hills', rough=1.0),
        'planks': material('planks', rough=.55, tex=plk, nrm=plkn, nstr=.6),
        'tiles': material('tiles', rough=.28, tex=til, nrm=tiln, nstr=.5),
        'concrete': material('concrete', rough=.7, tex=con),
        'glass': material('glass', color=(.55, .7, .72), rough=.05, vcol=False, clear=.16),
        'curtain': material('curtain', rough=.08, metal=.75, tex=win, emit_tex=wine, emit_str=.8),
        'daylight': material('daylight', color=(.95, .97, 1), rough=.4, emit=(.95, .97, 1), vcol=False),
        'pink': material('pink', color=(.6, .05, .35), rough=.4, emit=(1, .1, .55), vcol=False),
        'cyan': material('cyan', color=(.05, .4, .5), rough=.4, emit=(.1, .75, 1), vcol=False),
        'sign': material('sign', color=(.93, .91, .85), rough=.6, emit=(1, .93, .78), emit_str=.35, vcol=False),
        'copper_': material('copper_', rough=.25, metal=.95),
        'stop_': material('stop_', rough=.4),
    }


# ---- window atlas: 4 x 4 cells of 256px ------------------------------------
# row 0 (bottom): sash dark / curtains / blind / dim; row 1: books, door,
# fanlight, modern; rows 2 and 3: the other shop windows, see DISPLAYS

def window_atlas():
    S = 256
    col = np.zeros((4 * S, 4 * S, 3))
    emi = np.zeros_like(col)
    yy, xx = np.mgrid[0:S, 0:S] / S
    frame, glass = np.array([0.90, 0.89, 0.85]), np.array([0.07, 0.10, 0.13])
    warm = np.array([1.0, 0.70, 0.36])

    def cell(cx, cy, c, e):
        col[cy * S:(cy + 1) * S, cx * S:(cx + 1) * S] = c
        emi[cy * S:(cy + 1) * S, cx * S:(cx + 1) * S] = e

    def bars(nx, ny, t, border):
        m = (xx < border) | (xx > 1 - border) | (yy < border) | (yy > 1 - border)
        for i in range(1, nx):
            m |= np.abs(xx - i / nx) < t
        for i in range(1, ny):
            m |= np.abs(yy - i / ny) < t
        return m | (np.abs(yy - 0.5) < t * 1.9)

    sky = glass * (0.8 + 1.5 * yy[..., None])
    for i in range(4):
        c, e = sky.copy(), np.zeros((S, S, 3))
        if i == 1:
            cur = (np.abs(xx - 0.5) > 0.24 + 0.05 * yy)
            fold = 0.75 + 0.2 * np.sin(xx * 95)
            c[cur] = (np.array([0.62, 0.52, 0.42]) * fold[..., None])[cur]
            e = warm * (0.55 + 0.45 * cur * fold)[..., None]
        if i == 2:
            bl = yy > 0.45
            c[bl] = (np.array([0.74, 0.70, 0.60]) * (0.9 + 0.1 * np.sin(yy * 190))[..., None])[bl]
            e = warm * np.where(bl, 0.85, 0.45)[..., None]
        if i == 3:
            e = np.array([0.45, 0.62, 0.9]) * (0.22 + 0.2 * (1 - yy))[..., None]
        f = bars(3, 4, 0.012, 0.055)
        c[f], e[f] = frame, 0
        cell(i, 0, c, e)

    # Shop display: shelves of coloured stock under warm light.
    rng = np.random.default_rng(21)
    c = np.ones((S, S, 3)) * np.array([0.20, 0.17, 0.14])
    for sh in range(3):
        y0 = 0.08 + sh * 0.27
        x = 0.05
        while x < 0.92:
            w, h = rng.uniform(0.03, 0.09), rng.uniform(0.07, 0.19)
            m = (xx > x) & (xx < x + w) & (yy > y0) & (yy < y0 + h)
            c[m] = rng.uniform(0.2, 0.9, 3)
            x += w + 0.015
        c[(yy > y0 - 0.02) & (yy < y0)] = (0.5, 0.42, 0.3)
    e = c * warm * (0.7 + 0.8 * yy[..., None])
    f = (xx < 0.025) | (xx > 0.975) | (yy < 0.03) | (yy > 0.97)
    c = c * 0.75 + sky * 0.5
    c[f], e[f] = (0.12, 0.12, 0.13), 0
    cell(0, 1, c, e)
    # Panelled door: near-white so the vertex colour paints it.
    c = np.ones((S, S, 3)) * 0.92
    for px in (0.12, 0.56):
        for y0, y1 in ((0.06, 0.30), (0.36, 0.62), (0.68, 0.93)):
            o = (xx > px) & (xx < px + 0.32) & (yy > y0) & (yy < y1)
            k = (xx > px + 0.03) & (xx < px + 0.29) & (yy > y0 + 0.025) & (yy < y1 - 0.025)
            c[o & ~k] = 0.45
    c[(xx - 0.5) ** 2 + (yy - 0.64) ** 2 < 0.0011] = (1.0, 0.85, 0.4)
    c[(np.abs(xx - 0.5) < 0.09) & (np.abs(yy - 0.33) < 0.013)] = (1.0, 0.85, 0.4)
    cell(1, 1, c, np.zeros((S, S, 3)))
    # Fanlight.
    rr, th = np.hypot((xx - 0.5) * 2, yy), np.arctan2(yy, (xx - 0.5) * 2)
    c, e = sky.copy(), np.ones((S, S, 3)) * warm * 0.9
    f = (rr > 0.93) | (rr < 0.16) | (np.abs(rr - 0.55) < 0.025) | (np.abs((th / math.pi * 7) % 1 - 0.5) > 0.45)
    c[f], e[f] = frame, 0
    cell(2, 1, c, e)
    # Modern ribbon window.
    c, e = sky * 1.5, np.ones((S, S, 3)) * np.array([0.85, 0.92, 1.0]) * 0.75
    f = (xx < 0.03) | (xx > 0.97) | (yy < 0.03) | (yy > 0.97) | (np.abs(xx - 0.5) < 0.015)
    c[f], e[f] = (0.25, 0.27, 0.30), 0
    cell(3, 1, c, e)
    # The rest of the high street. Each is a lit back wall with things in front.
    def scene(back, light, draw, lip=(0.12, 0.12, 0.13)):
        c = np.ones((S, S, 3)) * np.array(back) * (0.75 + 0.35 * yy[..., None])
        glow = np.array(light) * np.ones((S, S, 3))

        def rect(x0, y0, x1, y1, k, bright=1.0):
            m = (xx > x0) & (xx < x1) & (yy > y0) & (yy < y1)
            c[m] = k
            glow[m] = np.array(light) * bright

        def disc(x, y, rx, ry, k, bright=1.0):
            m = ((xx - x) / rx) ** 2 + ((yy - y) / ry) ** 2 < 1
            c[m] = k
            glow[m] = np.array(light) * bright
        draw(rect, disc)
        e = c * glow * .6
        c2 = c * 0.72 + sky * 0.45
        f = (xx < 0.022) | (xx > 0.978) | (yy < 0.03) | (yy > 0.97)
        c2[f], e[f] = lip, 0
        return c2, e
    pick = lambda *a: a[rng.integers(len(a))]

    def cafe(rect, disc):
        rect(0, 0, 1, .34, (.32, .19, .11), .8)
        rect(0, .34, 1, .37, (.75, .6, .42))
        for i in range(5):
            disc(.12 + i * .19, .43, .06, .035, (.85, .62, .32)); rect(.05 + i * .19, .385, .19 + i * .19, .4, (.92, .92, .9))
        rect(.08, .62, .52, .92, (.07, .08, .08), .5)
        for k in range(5):
            rect(.12, .86 - k * .05, .12 + rng.uniform(.18, .34), .875 - k * .05, (.9, .88, .8))
        for x in (.62, .78, .92):
            rect(x - .004, .8, x + .004, 1, (.1, .1, .1)); disc(x, .78, .045, .05, (1, .85, .5), 3)

    def clothes(rect, disc):
        for x, k in ((.2, (.62, .12, .16)), (.5, (.12, .22, .42)), (.8, (.85, .78, .62))):
            rect(x - .012, .04, x + .012, .4, (.1, .1, .1))
            disc(x, .86, .038, .055, (.88, .84, .78)); rect(x - .02, .76, x + .02, .82, (.88, .84, .78))
            disc(x, .68, .085, .11, k); rect(x - .07, .42, x + .07, .68, k); disc(x, .4, .1, .1, k)
        rect(0, .03, 1, .06, (.8, .8, .78))

    def phones(rect, disc):
        for r_ in range(3):
            for i in range(6):
                x, y = .06 + i * .155, .12 + r_ * .27
                rect(x, y, x + .09, y + .19, (.05, .05, .06)); rect(x + .008, y + .012, x + .082, y + .178, pick((.2, .6, .95), (.95, .4, .6), (.4, .9, .6), (1, .8, .3)), 1.8)
        rect(0, .92, 1, .97, (.95, .95, 1), 2)

    def pharmacy(rect, disc):
        for r_ in range(4):
            y = .06 + r_ * .17
            rect(0, y - .02, 1, y, (.85, .9, .9))
            for i in range(13):
                rect(.03 + i * .073, y, .085 + i * .073, y + rng.uniform(.06, .12), pick((.95, .95, .97), (.3, .65, .5), (.35, .55, .85), (.95, .75, .8)))
        rect(.44, .76, .56, .95, (.1, .9, .35), 3); rect(.35, .82, .65, .89, (.1, .9, .35), 3)

    def pubwin(rect, disc):
        rect(0, 0, 1, .3, (.2, .1, .05), .7)
        for r_ in range(2):
            rect(0, .5 + r_ * .2, 1, .515 + r_ * .2, (.35, .2, .1))
            for i in range(14):
                x, k = .03 + i * .07, pick((.55, .28, .05), (.1, .3, .12), (.75, .6, .3), (.35, .1, .05))
                rect(x, .515 + r_ * .2, x + .035, .61 + r_ * .2, k, 1.4); rect(x + .01, .6 + r_ * .2, x + .025, .65 + r_ * .2, k, 1.4)
        for x in (.2, .42, .7):                 # pints on the sill
            rect(x, .05, x + .08, .22, (.05, .03, .02)); rect(x, .2, x + .08, .245, (.95, .88, .72), 1.6)
        for x in (.3, .7):
            disc(x, .88, .06, .05, (1, .7, .3), 3)

    def butcher(rect, disc):
        rect(0, .3, 1, .97, (.92, .93, .92)); rect(0, .04, 1, .1, (.75, .8, .82))
        for i in range(11):
            rect(0, .3 + i * .06, 1, .303 + i * .06, (.7, .73, .74))
        for i in range(6):
            disc(.1 + i * .16, .16, .065, .05, pick((.72, .15, .15), (.85, .4, .36), (.6, .1, .12)))
        for i in range(5):
            rect(.13 + i * .19, .8, .14 + i * .19, .97, (.3, .3, .3)); disc(.135 + i * .19, .68, .035, .13, (.68, .26, .2))

    def chipper(rect, disc):
        rect(0, 0, 1, .36, (.72, .74, .76)); rect(0, .36, 1, .4, (.95, .95, .95))
        rect(.04, .62, .96, .95, (.06, .06, .07))
        for i in range(4):
            rect(.07 + i * .225, .66, .26 + i * .225, .92, pick((.95, .62, .15), (.85, .2, .12), (.95, .8, .3)), 2.4)
        for i in range(4):
            disc(.14 + i * .24, .46, .08, .035, (.92, .72, .25))

    def flowers(rect, disc):
        for i in range(90):
            x, y = rng.uniform(.04, .96), rng.uniform(.08, .6)
            disc(x, y, .035, .035, pick((.9, .2, .3), (.98, .8, .2), (.95, .95, .95), (.75, .3, .8), (.98, .55, .7)) if rng.random() < .6 else (.15, .42, .16))
        for i in range(4):
            rect(.08 + i * .24, .03, .2 + i * .24, .14, (.55, .57, .6))
    W, N_, C_ = (1.0, .74, .42), (1.0, .93, .82), (.85, .95, 1.0)
    for i, (b, l, d) in enumerate((((.45, .33, .22), W, cafe), ((.82, .78, .72), N_, clothes), ((.86, .88, .92), C_, phones), ((.9, .95, .94), C_, pharmacy),
                                   ((.24, .12, .06), W, pubwin), ((.8, .84, .85), N_, butcher), ((.75, .2, .12), N_, chipper), ((.3, .36, .28), W, flowers))):
        cell(i % 4, 2 + i // 4, *scene(b, l, d))
    return image('windows', col), image('windows_e', emi)


def wuv(i, j, pad=0.004):
    u0, v0 = i / 4 + pad, j / 4 + pad
    u1, v1 = (i + 1) / 4 - pad, (j + 1) / 4 - pad
    return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


SHOP, DOOR, FAN, MODERN = wuv(0, 1), wuv(1, 1), wuv(2, 1), wuv(3, 1)
CAFE, CLOTHES, PHONES, PHARMACY, PUBWIN, BUTCHER, CHIPPER, FLOWERS = [wuv(i % 4, 2 + i // 4) for i in range(8)]
DISPLAYS = {'Kettle': CAFE, 'Coffee': CAFE, 'Bakery': CAFE, 'Tailors': CLOTHES, 'Byrne': CLOTHES, 'Shoes': CLOTHES, 'Yarn': CLOTHES, 'Barbers': CLOTHES,
            'Phones': PHONES, 'Vapes': PHONES, 'Bookies': PHONES, 'Travel': PHONES, 'Pharmacy': PHARMACY, 'Opticians': PHARMACY, 'Butchers': BUTCHER,
            'Chipper': CHIPPER, 'Spud': CHIPPER, 'Flowers': FLOWERS, 'Jewellers': CLOTHES, 'Bikes': PHONES}
AWNED = ('Kettle', 'Coffee', 'Bakery', 'Butchers', 'Flowers', 'Spud', 'Jewellers')
PROPS = {}


def prop(kind, x, y, yaw=0.0):
    PROPS.setdefault(kind, []).append((x, y, yaw))


def leaf_image():
    n = 256
    rng = np.random.default_rng(30)
    a, c = np.zeros((n, n)), np.zeros((n, n, 3))
    c[:] = (0.22, 0.38, 0.12)
    yy, xx = np.mgrid[0:n, 0:n] / n
    for _ in range(75):
        r, t = 0.40 * math.sqrt(rng.random()), rng.random() * 6.283
        x, y, an = 0.5 + r * math.cos(t), 0.5 + r * math.sin(t), rng.random() * 6.283
        u = (xx - x) * math.cos(an) + (yy - y) * math.sin(an)
        v = -(xx - x) * math.sin(an) + (yy - y) * math.cos(an)
        m = (u / 0.075) ** 2 + (v / 0.032) ** 2 < 1
        k = rng.uniform(0.7, 1.35)
        c[m] = np.array([0.24, 0.42, 0.13]) * k * np.where(np.abs(v[m]) < 0.004, 1.3, 1)[:, None]
        a[m] = 1
    return image('leaf', np.dstack([c, a]))


# ---- facades ---------------------------------------------------------------

class Side:
    """A wall as a local frame: u along it, o outwards from it, z up."""

    def __init__(self, m, ax, ay, bx, by):
        self.m, self.ax, self.ay = m, ax, ay
        self.L = math.hypot(bx - ax, by - ay)
        self.d = ((bx - ax) / self.L, (by - ay) / self.L)
        self.n = (-self.d[1], self.d[0])

    def p(self, u, o=0.0):
        return (self.ax + self.d[0] * u + self.n[0] * o, self.ay + self.d[1] * u + self.n[1] * o)

    def wall(self, mat, u0, u1, z0, z1, col=WHITE, o=0.0, uv=None, s=1 / 32):
        if u1 - u0 < 0.01 or z1 - z0 < 0.01:
            return
        a, b = self.p(u0, o), self.p(u1, o)
        self.m.wall(mat, *a, *b, z0, z1, col, s, uv, u0)

    def box(self, mat, u0, u1, o0, o1, z0, z1, col=WHITE, bottom=True):
        a, b = self.p(u0, o0), self.p(u1, o1)
        self.m.box(mat, min(a[0], b[0]), min(a[1], b[1]), z0, max(a[0], b[0]), max(a[1], b[1]), z1, col, bottom=bottom)

    def opening(self, u0, u1, z0, z1, uv, col, wallmat, wallcol, depth=1.6, sill=True, sillcol=GRANITE):
        """Recessed glass, its reveals, and a stone sill."""
        m = self.m
        a, b, ai, bi = self.p(u0), self.p(u1), self.p(u0, -depth), self.p(u1, -depth)
        dark = shade(wallcol, 0.62)
        self.wall('window', u0, u1, z0, z1, col, -depth, uv)
        m.add(wallmat, [(*a, z0), (*ai, z0), (*ai, z1), (*a, z1)], None, dark)
        m.add(wallmat, [(*bi, z0), (*b, z0), (*b, z1), (*bi, z1)], None, dark)
        m.add(wallmat, [(*ai, z1), (*bi, z1), (*b, z1), (*a, z1)], None, shade(wallcol, 0.45))
        m.add('ashlar', [(*a, z0), (*b, z0), (*bi, z0), (*ai, z0)], None, sillcol)
        if sill:
            self.box('ashlar', u0 - 0.8, u1 + 0.8, -0.2, 1.0, z0 - 1.1, z0, sillcol)

    def pierced(self, mat, col, z0, z1, holes, s=1 / 32, ao=False):
        """Wall band z0..z1 with (u0,u1,h0,h1) holes left out, sorted by u."""
        lo = [shade(col, 0.6)] * 2 + [col] * 2 if ao else col
        u = 0.0
        for h in holes:
            self.wall(mat, u, h[0], z0, z1, lo, s=s)
            self.wall(mat, h[0], h[1], z0, h[2], shade(col, 0.72) if ao else col, s=s)
            self.wall(mat, h[0], h[1], h[3], z1, col, s=s)
            u = h[1]
        self.wall(mat, u, self.L, z0, z1, lo, s=s)

    def column(self, u, o, z0, z1, r, col=PORTLAND):
        x, y = self.p(u, o)
        if any(b[0] - r < x < b[3] + r and b[1] - r < y < b[4] + r for b in self.m.carves):
            return                  # nobody puts a column in front of a door
        self.m.cyl('ashlar', x, y, z0 + 2, z1 - 2.5, r, r * 0.86, 14, col, cap=False)
        for q, a, b in ((1.35, z0, z0 + 2), (1.3, z1 - 2.5, z1)):
            self.m.box('ashlar', x - r * q, y - r * q, a, x + r * q, y + r * q, b, col, bottom=True)

    def pediment(self, u0, u1, o0, o1, z, rise, col=PORTLAND):
        a, b = self.p(u0, o1), self.p(u1, o1)
        c, d = self.p(u0, o0), self.p(u1, o0)
        mid, midb = self.p((u0 + u1) / 2, o1), self.p((u0 + u1) / 2, o0)
        m = self.m
        m.add('ashlar', [(*a, z), (*b, z), (*mid, z + rise)], [(0, 0), (1, 0), (.5, .3)], shade(col, 0.85))
        m.add('ashlar', [(*b, z), (*d, z), (*midb, z + rise), (*mid, z + rise)], None, col)
        m.add('ashlar', [(*c, z), (*a, z), (*mid, z + rise), (*midb, z + rise)], None, col)


def sides(m, x0, y0, x1, y1):
    return dict(S=Side(m, x0, y1, x1, y1), E=Side(m, x1, y1, x1, y0),
                N=Side(m, x1, y0, x0, y0), W=Side(m, x0, y0, x0, y1))


def facade(sd, H, mat, col, rng, ground='door', doorcol=None, sign=None, pub=False, floors=None):
    """One house front. ground: door | shop | plain | none (blank party wall)."""
    if ground == 'none':
        sd.wall(mat, 0, sd.L, 0, H, [shade(col, .6)] * 2 + [col] * 2)
        return
    L = sd.L
    bays = max(1, round(L / 16.5))
    bw = L / bays
    ww = min(8.0, bw * 0.5)
    trim = TRIM if mat != 'ashlar' else GRANITE

    # Ground floor.
    if ground == 'shop':
        c = doorcol
        show = PUBWIN if pub else next((v for k, v in DISPLAYS.items() if sign and k in sign), SHOP)
        sd.wall('paint', 0, L, 0, 4, shade(c, 0.55), 0.6)
        sd.wall('paint', 0, L, 4, 22.5, shade(c, 0.35), -1.2)
        n = max(1, round(L / 20))
        dw = L / n
        door = rng.randrange(n)
        for i in range(n):
            u0, u1 = i * dw + 1.8, (i + 1) * dw - 1.8
            if i == door:
                mid = (u0 + u1) / 2
                sd.wall('window', mid - 4.5, mid + 4.5, 0, 18, c, -0.4, DOOR)
                sd.wall('window', mid - 4.5, mid + 4.5, 18, 22.5, WHITE, -0.4, FAN)
                if mid - 4.5 - u0 > 2:
                    sd.wall('window', u0, mid - 5, 4, 22, WHITE, 0.2, show)
                    sd.wall('window', mid + 5, u1, 4, 22, WHITE, 0.2, show)
            else:
                sd.wall('window', u0, u1, 4, 22, WHITE, 0.2, show)
        for i in range(n + 1):
            u = min(max(i * dw, 1.2), L - 1.2)
            sd.box('paint', u - 1.2, u + 1.2, -1.2, 1.4, 0, 22.5, c)
        sd.box('paint', 0, L, -1.2, 2.2, 22.5, GROUND, c)
        sd.box('paint', 0, L, 0, 3.0, GROUND, GROUND + 1, shade(c, 1.4))
        if sign:
            cx, cy = sd.p(L / 2, 2.35)
            put_text(sd.m, 'gold' if pub else 'marking', sign, cx, cy, 26.2, *sd.d, 5.2,
                     GOLD if pub else TRIM, SERIF, L - 6)
        if not pub and sign and any(k in sign for k in AWNED) and L > 24:
            stripe, w = srgb('#f1ece0'), 4.0
            for i in range(int((L - 4) / w)):
                k = c if i % 2 else stripe
                a, b, a2, b2 = sd.p(2 + i * w, 2.2), sd.p(2 + (i + 1) * w, 2.2), sd.p(2 + i * w, 11), sd.p(2 + (i + 1) * w, 11)
                sd.m.add('paint', [(*a2, 19.5), (*b2, 19.5), (*b, 24), (*a, 24)], None, k)
                sd.m.add('paint', [(*b2, 19.4), (*a2, 19.4), (*a, 23.9), (*b, 23.9)], None, shade(k, .5))
                sd.m.add('paint', [(*a2, 17.6), (*b2, 17.6), (*b2, 19.5), (*a2, 19.5)], None, shade(k, .92))
        if pub:      # hanging baskets and carriage lamps
            for i in range(1, n):
                x, y = sd.p(i * dw, 3.4)
                sd.m.cyl('leaves_solid', x, y, 17.5, 20.5, 1.2, 2.6, 8, srgb('#2e6b35'))
                for k in range(7):
                    fx, fy = x + rng.uniform(-2, 2), y + rng.uniform(-2, 2)
                    sd.m.cyl('paint', fx, fy, 20, 21.6, 0.7, 0.4, 5, srgb(rng.choice(['#e8434f', '#f39ac0', '#fff1f1', '#f2c230'])))
            for u in (2.5, L - 2.5):
                x, y = sd.p(u, 3.2)
                sd.m.box('lamp', x - .8, y - .8, 18, x + .8, y + .8, 21)
    else:
        gm = 'render' if mat == 'brick' and rng.random() < 0.55 else mat
        gc = srgb('#d8d0bd') if gm == 'render' and mat == 'brick' else col
        holes, di = [], (rng.randrange(bays) if ground == 'door' else -1)
        for i in range(bays):
            u = (i + 0.5) * bw
            if i == di:
                holes.append((u - 5, u + 5, 0, 24.5))
                sd.opening(u - 5, u + 5, 0, 18, DOOR, doorcol, gm, gc, sill=False)
                sd.opening(u - 5, u + 5, 18, 24.5, FAN, WHITE, gm, gc, sill=False)
                sd.box('ashlar', u - 7, u + 7, -0.5, 3.0, 0, 1.8, GRANITE)
                for q in (-6.1, 6.1):
                    sd.box('ashlar', u + q - .8, u + q + .8, 0, 1.2, 1.8, 19, TRIM)
            else:
                holes.append((u - ww / 2, u + ww / 2, 7.5, 21.5))
                sd.opening(u - ww / 2, u + ww / 2, 7.5, 21.5, wuv(rng.choices((0, 1, 2, 3), (5, 3, 2, 1))[0], 0), WHITE, gm, gc)
        sd.pierced(gm, gc, 0, GROUND - 2, holes, ao=True)
        sd.box('ashlar', 0, L, -0.3, 0.9, GROUND - 2, GROUND, trim)

    # Upper floors: storeys shrink towards the parapet, as they should.
    top = H - 8
    nf = floors or max(1, round((top - GROUND) / 25))
    weights = [1.15 - 0.17 * i for i in range(nf)]
    unit = (top - GROUND) / sum(weights)
    z = GROUND
    for f in range(nf):
        fh = weights[f] * unit
        h0, h1 = z + fh * 0.18, z + fh * 0.82
        holes = []
        for i in range(bays):
            u = (i + 0.5) * bw
            holes.append((u - ww / 2, u + ww / 2, h0, h1))
            sd.opening(u - ww / 2, u + ww / 2, h0, h1, wuv(rng.choices((0, 1, 2, 3), (5, 3, 2, 1))[0], 0), WHITE, mat, col)
        sd.pierced(mat, col, z, z + fh, holes)
        z += fh
    sd.wall(mat, 0, L, top, H, col)
    sd.box('ashlar', 0, L, -0.3, 1.6, top + 1, top + 3, trim)
    if rng.random() < 0.5:      # a downpipe
        sd.box('paint', L - 1.6, L - 0.8, 0, 0.9, GROUND, top, srgb('#24282d'), bottom=False)


def roof(m, x0, y0, x1, y1, H, along, mat, col, rng, chimneys=True):
    t = 2.2
    # Parapet: coping, inner faces, then slates behind.
    for bx in ((x0, y0, x1, y0 + t), (x0, y1 - t, x1, y1), (x0, y0 + t, x0 + t, y1 - t), (x1 - t, y0 + t, x1, y1 - t)):
        m.box('ashlar', bx[0], bx[1], H - 5, bx[2], bx[3], H + .8, GRANITE)
    depth = (y1 - y0) if along == 'x' else (x1 - x0)
    m.gable(mat, 'slate', x0 + t, y0 + t, x1 - t, y1 - t, H - 5, min(20, depth * 0.2), along, col, SLATE, over=0)
    if not chimneys:
        return
    for f in (0.24, 0.76):
        if along == 'x':
            cx, cy, hx, hy = x0 + 4, y0 + (y1 - y0) * f, 3, 8
        else:
            cx, cy, hx, hy = x0 + (x1 - x0) * f, y0 + 4, 8, 3
        zt = H + rng.uniform(13, 20)
        m.box(mat, cx - hx, cy - hy, H - 5, cx + hx, cy + hy, zt, shade(col, 0.85))
        m.box('ashlar', cx - hx - .7, cy - hy - .7, zt, cx + hx + .7, cy + hy + .7, zt + 1.3, GRANITE)
        for k in range(4):
            q = (k - 1.5) * 3.6
            px, py = (cx, cy + q) if along == 'x' else (cx + q, cy)
            m.cyl('paint', px, py, zt + 1.3, zt + 6, 1.2, 0.95, 7, srgb('#b8683f'))


def terrace(m, b, rng, inside, shop_p, rim=None):
    """One city.js building -> a run of individual houses."""
    x0, y0, x1, y1 = b['x'], b['y'], b['x'] + b['w'], b['y'] + b['h']
    H0 = b['ht'] * HT
    alongx = b['w'] >= b['h']
    L = (x1 - x0) if alongx else (y1 - y0)
    n = max(1, round(L / 50))
    base = srgb(BRICKS.get(b['color'], b['color']))
    for i in range(n):
        a, c = i / n, (i + 1) / n
        hx0, hx1 = (x0 + (x1 - x0) * a, x0 + (x1 - x0) * c) if alongx else (x0, x1)
        hy0, hy1 = (y0, y1) if alongx else (y0 + (y1 - y0) * a, y0 + (y1 - y0) * c)
        H = max(58, H0 + rng.uniform(-9, 9))
        if rng.random() < 0.24:
            mat, col = 'render', rng.choice(STUCCO)
        else:
            mat, col = 'brick', shade(base, rng.uniform(1.05, 1.5))
        door = rng.choice(DOORS)
        for k, sd in sides(m, hx0, hy0, hx1, hy1).items():
            mx, my = sd.p(sd.L / 2, 12)
            party = (alongx and ((k == 'W' and i > 0) or (k == 'E' and i < n - 1))) or \
                    (not alongx and ((k == 'N' and i > 0) or (k == 'S' and i < n - 1)))
            if party or inside(mx, my) or (rim and k not in rim):
                facade(sd, H, mat, col, rng, 'none')
                continue
            front = (k in 'NS') == alongx
            kind = 'shop' if rng.random() < shop_p else ('door' if front else 'plain')
            facade(sd, H, mat, col, rng, kind, door, rng.choice(SHOPS))
            if front and rng.random() < 0.55:
                x, y = sd.p(sd.L - 3, 0)
                ox, oy = sd.p(sd.L - 3, 5)
                m.box('paint', min(x, ox) - .3, min(y, oy) - .3, 36, max(x, ox) + .3, max(y, oy) + .3, 36.7, srgb('#1b1f24'), bottom=True)
                m.cyl('lamp', ox, oy, 32.5, 36, 0.9, 1.7, 6)
                LAMPS.append((ox, oy, 34))
        roof(m, hx0, hy0, hx1, hy1, H, 'x' if alongx else 'y', mat, col, rng)


LAMPS = []
# The map palette has slate-blue blocks in it; brick is never blue.
BRICKS = {'#6e7f8d': '#a08a63', '#5f6c78': '#6d4a3c', '#8d8577': '#a5916c', '#77645a': '#84503f'}


def lamppost(m, x, y, double=False):
    prop('lamp', x, y, math.pi / 2)
    LAMPS.append((x, y, 42))


def festoon(m, ax, ay, bx, by, z=44, sag=7):
    """A string of bulbs between two buildings."""
    L = math.hypot(bx - ax, by - ay)
    n = max(4, int(L / 4.5))
    pts = [(ax + (bx - ax) * i / n, ay + (by - ay) * i / n, z - sag * 4 * (i / n) * (1 - i / n)) for i in range(n + 1)]
    for p, q in zip(pts, pts[1:]):
        for k in (1, -1):
            f = [(p[0], p[1], p[2] - .12), (q[0], q[1], q[2] - .12), (q[0], q[1], q[2] + .12), (p[0], p[1], p[2] + .12)]
            m.add('paint', f[::k], None, srgb('#1b1d20'))
    for p in pts[1:-1]:
        m.cyl('lamp', p[0], p[1], p[2] - 1.3, p[2] - .2, .5, .35, 5)


def furnish(m, C, rng):
    """Everything on the pavement that isn't nailed down. Placed clear of walls,
    of the kerb and of each other; world.js lets cars knock most of it over."""
    solid = [(b['x'], b['y'], b['x'] + b['w'], b['y'] + b['h']) for b in C['BLOCKS'] if b['kind'] not in ('park', 'sand')]
    # Doorsteps stay clear.
    for q in C['ROOMS']:
        for d in q['doors']:
            B = room_art.box_out(q, d['side'], d['at'] - d['w'] / 2 - 4, d['at'] + d['w'] / 2 + 4, 0, 46 if d['w'] < 40 else 80, 0, 0)
            solid.append((B[0], B[1], B[3], B[4]))
    solid += [(b['x'], C['RIVER']['y'], b['x'] + b['w'], C['RIVER']['y'] + C['RIVER']['h']) for b in C['BRIDGES'] if not b['ped']]
    solid += [(w['x'], w['y'] - 6, w['x'] + w['w'], w['y'] + w['h'] + 6) for w in C['WATER']]
    roads = [(r['x'], r['y'], r['x'] + r['w'], r['y'] + r['h']) for r in C['ROADS'] if not r.get('ped')]
    peds = [r for r in C['ROADS'] if r.get('ped')]
    taken = [(m_['marker']['x'], m_['marker']['y'], 34) for m_ in C['MISSION_DEFS']] + [(s['x'], s['y'], 34) for s in C['SHOPS']] + [(c[1], c[2], 24) for c in C['CRATES']]
    taken += [(p['x'], p['y'], 34) for p in C['PARKED']]
    gap = lambda R, x, y: max(R[0] - x, x - R[2], R[1] - y, y - R[3])

    def put(kind, x, y, yaw=0.0, r=7):
        if not (20 < x < C['WORLD_W'] - 20 and 20 < y < C['WORLD_H'] - 20):
            return False
        if any(gap(R, x, y) < min(r, 4.5) for R in solid + roads) or any(math.hypot(x - a, y - b) < r + q for a, b, q in taken):
            return False
        prop(kind, x, y, yaw)
        taken.append((x, y, r))
        return True
    # Along every kerb, set back a little: what the council put there.
    for R in roads:
        for side in 'NSEW':
            ax = side in 'NS'
            lo, hi = (R[0], R[2]) if ax else (R[1], R[3])
            t = lo + rng.uniform(20, 60)
            while t < hi - 10:
                off = 6.5
                x, y = (t, R[1] - off if side == 'N' else R[3] + off) if ax else (R[0] - off if side == 'W' else R[2] + off, t)
                yaw = {'N': math.pi / 2, 'S': -math.pi / 2, 'W': 0, 'E': math.pi}[side]    # facing the road
                kind = rng.choices(('bin', 'bollards', 'rack', 'bench', 'postbox', 'kiosk', 'shelter', 'planter'), (24, 26, 13, 13, 5, 3, 7, 9))[0]
                if kind == 'bollards':
                    for k in range(5):
                        put('bollard', x + (k * 9 if ax else 0), y + (0 if ax else k * 9), 0, 3)
                elif kind == 'rack':
                    if put('rack', x, y, 0 if ax else math.pi / 2, 11):
                        for k in (-1, 0, 1):
                            if rng.random() < .75:
                                PROPS.setdefault('bike', []).append((x, y + k * 7.5 + 1.3, 0) if ax else (x + k * 7.5 + 1.3, y, math.pi / 2))
                else:
                    put(kind, x, y, yaw, dict(bin=4, bench=9, postbox=5, kiosk=6, shelter=17, planter=9)[kind])
                t += rng.uniform(46, 120)
    # Junction signals, on the near left as you'd meet them.
    ew = [R for R in roads if R[2] - R[0] > R[3] - R[1]]
    for A in ew:
        for B in roads:
            if B in ew or not (A[0] - 5 < (B[0] + B[2]) / 2 < A[2] + 5) or B[3] < A[1] - 5 or B[1] > A[3] + 5:
                continue
            for x, y, yaw in ((B[0] - 5.5, A[3] + 5.5, math.pi), (B[2] + 5.5, A[1] - 5.5, 0), (B[0] - 5.5, A[1] - 5.5, -math.pi / 2), (B[2] + 5.5, A[3] + 5.5, math.pi / 2)):
                put('signal', x, y, yaw, 3)
    # Cafe tables and planters down the pedestrian streets and Temple Bar.
    lanes = [(r['x'], r['y'], r['x'] + r['w'], r['y'] + r['h']) for r in peds]
    for R in lanes:
        wide = R[2] - R[0] > R[3] - R[1]
        L = (R[2] - R[0]) if wide else (R[3] - R[1])
        for d in range(24, int(L) - 20, 34):
            for s in (.2, .8):
                if rng.random() < .52:
                    x, y = (R[0] + d, R[1] + (R[3] - R[1]) * s) if wide else (R[0] + (R[2] - R[0]) * s, R[1] + d)
                    put(rng.choices(('table', 'planter', 'bench', 'bin'), (6, 2, 2, 1))[0], x, y, rng.choice((0, math.pi / 2)), 12)
        if wide:                     # strung wall to wall over Henry Street
            for d in range(20, int(L) - 10, 44):
                if R[0] + d < 1290:
                    festoon(m, R[0] + d, R[1] - 20, R[0] + d + 14, R[3] + 10, 50, 8)
    for x in range(840, 1380, 34):
        festoon(m, x, 1190, x + 12, 1230, 40, 5)
    for x, y in ((870, 1205), (1010, 1204), (1065, 1204), (1180, 1204), (1300, 1204), (1350, 1206)):
        put('table', x, y, 0, 12)
    # Somebody is always digging up Dame Street.
    for i in range(7):
        prop('cone', 905 + i * 11, 1372, 0)


# ---- the ground --------------------------------------------------------------

def ground(m, C):
    W, H, R = C['WORLD_W'], C['WORLD_H'], C['RIVER']
    rects = [(r['x'], r['y'], r['x'] + r['w'], r['y'] + r['h'], 'ped' if r.get('ped') else 'road') for r in C['ROADS']]
    rects += [(b['x'], R['y'], b['x'] + b['w'], R['y'] + R['h'], 'ped' if b['ped'] else 'road') for b in C['BRIDGES']]
    rects += [(w['x'], w['y'], w['x'] + w['w'], w['y'] + w['h'], 'water') for w in C['WATER']]
    rects += [(b['x'], b['y'], b['x'] + b['w'], b['y'] + b['h'], b['kind']) for b in C['BLOCKS'] if b['kind'] in ('park', 'sand')]
    xs = sorted({0, W, *(r[0] for r in rects), *(r[2] for r in rects), *range(0, W + 1, 200)})
    ys = sorted({0, H, *(r[1] for r in rects), *(r[3] for r in rects), *range(0, H + 1, 200)})
    order = ('water', 'road', 'ped', 'park', 'sand')

    def cls(x, y):
        hit = {r[4] for r in rects if r[0] < x < r[2] and r[1] < y < r[3]}
        return next((k for k in order if k in hit), 'pave')

    grid = {}
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            k = grid[i, j] = cls((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2)
            if k == 'water':
                continue
            mat, z = dict(road=('tarmac', 0), ped=('setts', KERB), park=('grass', KERB), pave=('paving', KERB), sand=('render', KERB))[k]
            m.quad_h(mat, xs[i], ys[j], xs[i + 1], ys[j + 1], z, srgb('#dcc79a') if k == 'sand' else WHITE, s=1 / 64 if k in ('road', 'park') else 1 / 30 if k == 'ped' else 1 / 40)

    # Kerbs and double yellows wherever carriageway meets anything raised.
    yellow, kc = srgb('#d9a514'), srgb('#c9c6bf')
    raised = ('ped', 'park', 'pave', 'sand')
    for (i, j), k in grid.items():
        if k != 'road':
            continue
        x0, x1, y0, y1 = xs[i], xs[i + 1], ys[j], ys[j + 1]
        for di, dj, a, b, n in ((0, -1, (x0, y0), (x1, y0), (0, 1)), (0, 1, (x1, y1), (x0, y1), (0, -1)),
                                (-1, 0, (x0, y1), (x0, y0), (1, 0)), (1, 0, (x1, y0), (x1, y1), (-1, 0))):
            if grid.get((i + di, j + dj), 'pave') not in raised:
                continue
            m.wall('ashlar', *a, *b, 0, KERB + .1, kc)
            q = [(*a, KERB + .1), (*b, KERB + .1), (b[0] - n[0] * 2.6, b[1] - n[1] * 2.6, KERB + .1),
                 (a[0] - n[0] * 2.6, a[1] - n[1] * 2.6, KERB + .1)]
            m.add('ashlar', q, None, kc)
            for off in (4, 6):
                o = [(p[0] + n[0] * f, p[1] + n[1] * f) for p, f in ((a, off), (b, off), (a, off + .9), (b, off + .9))]
                xa, xb = min(p[0] for p in o), max(p[0] for p in o)
                ya, yb = min(p[1] for p in o), max(p[1] for p in o)
                m.quad_h('marking', xa, ya, xb, yb, 0.22, yellow)

    white = srgb('#d8d8d2')
    roads = [r for r in C['ROADS'] if not r.get('ped')]

    def junction(r, x, y):
        return any(o is not r and o['x'] - 8 < x < o['x'] + o['w'] + 8 and o['y'] - 8 < y < o['y'] + o['h'] + 8 for o in C['ROADS'])
    for r in roads:
        ax = r['w'] >= r['h']
        for d in range(30, int(max(r['w'], r['h'])) - 40, 56):
            x, y = (r['x'] + d, r['y'] + r['h'] / 2) if ax else (r['x'] + r['w'] / 2, r['y'] + d)
            if junction(r, x, y):
                continue
            m.quad_h('marking', *((x, y - 1, x + 24, y + 1) if ax else (x - 1, y, x + 1, y + 24)), 0.22, white)
    # Zebra crossings: (x0, y0, x1, y1, stripes run along)
    for x0, y0, x1, y1, ax in ((1446, 480, 1634, 512, 'y'), (1372, 806, 1404, 874, 'x'), (1372, 1006, 1404, 1074, 'x'),
                               (806, 806, 838, 874, 'x'), (806, 1006, 838, 1074, 'x'), (1384, 1306, 1416, 1374, 'x'),
                               (386, 600, 464, 632, 'y'), (1240, 106, 1272, 164, 'x'),
                               (2606, 480, 2684, 512, 'y'), (2850, 806, 2882, 874, 'x'), (2850, 1006, 2882, 1074, 'x'), (3540, 1446, 3572, 1504, 'x'), (3006, 1240, 3084, 1272, 'y')):
        a, b = (x0, x1) if ax == 'y' else (y0, y1)
        for t in np.arange(a, b - 6, 13):
            m.quad_h('marking', *((t, y0, t + 6.5, y1) if ax == 'y' else (x0, t, x1, t + 6.5)), 0.24, white)
    # Manhole covers, because tarmac without ironwork looks poured yesterday.
    rng = random.Random(5)
    for _ in range(110):
        r = rng.choice(roads)
        x, y = r['x'] + rng.uniform(.1, .9) * r['w'], r['y'] + rng.uniform(.2, .8) * r['h']
        m.cyl('paint', x, y, 0.1, 0.2, 3.2, 3.2, 14, srgb('#2b2d30'))
    # O'Connell Street's central paving, kept flush so it drives like it plays.
    for y0, y1 in ((190, 470), (520, 790)):
        m.quad_h('setts', 1526, y0, 1554, y1, 0.3, s=1 / 40)
    # St Stephen's Green: gravel walks, a pond, flower beds.
    p = next(b for b in C['BLOCKS'] if b['kind'] == 'park')
    px, py, pw, ph = p['x'], p['y'], p['w'], p['h']
    gravel = srgb('#d9c8a0')
    m.quad_h('render', px, py + ph / 2 - 9, px + pw, py + ph / 2 + 9, KERB + .25, gravel)
    m.quad_h('render', px + pw / 2 - 9, py, px + pw / 2 + 9, py + ph, KERB + .25, gravel)
    m.cyl('render', px + pw / 2, py + ph / 2, KERB, KERB + .4, 38, 38, 32, gravel)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = px + pw / 2 + sx * 58, py + ph / 2 + sy * 40
            m.cyl('bark', cx, cy, KERB, KERB + .9, 15, 14, 18, srgb('#4a3526'))
            for k in range(46):
                r, t = 13 * math.sqrt(rng.random()), rng.random() * 6.28
                m.cyl('paint', cx + r * math.cos(t), cy + r * math.sin(t), 2, 3.6 + rng.random(), .5, 1.1, 5,
                      srgb(rng.choice(['#e8434f', '#f2c230', '#ffffff', '#c04bd0', '#f39ac0'])))


def river(m, C):
    W, R = C['WORLD_W'], C['RIVER']
    y0, y1 = R['y'], R['y'] + R['h']
    lo, hi = -900, W + 900
    m.quad_h('water', lo, y0, hi, y1, WATER_Z, s=1 / 90)
    spans = [(w['x'], w['x'] + w['w']) for w in C['WATER'] if w['y'] == y0]
    spans[0], spans[-1] = (lo, spans[0][1]), (spans[-1][0], hi)
    wet = [shade(GRANITE, .38)] * 2 + [shade(GRANITE, .9)] * 2
    m.wall('ashlar', lo, y0, hi, y0, WATER_Z - 2, 0, wet)
    m.wall('ashlar', hi, y1, lo, y1, WATER_Z - 2, 0, wet)
    for a, b in spans:
        for ya in (y0 - 4.5, y1 + .5):
            m.box('ashlar', a, ya, 0, b, ya + 4, 8, GRANITE)
            m.box('ashlar', a, ya - .7, 8, b, ya + 4.7, 9.4, shade(GRANITE, 1.12), bottom=True)
        for x in range(int(max(a, 0)) + 50, int(min(b, W)) - 20, 130):
            for y in (y0 - 2.5, y1 + 2.5):
                lamppost(m, x, y)
        # Life rings: every Dublin quay has them.
        for x in range(int(max(a, 0)) + 110, int(min(b, W)) - 20, 260):
            for y, o in ((y0 - 5.2, -1), (y1 + 5.2, 1)):
                m.box('paint', x - 1.6, y - .5, 3, x + 1.6, y + .5, 7.6, srgb('#e8622a'), bottom=True)

    for b in C['BRIDGES']:
        x0, x1 = b['x'], b['x'] + b['w']
        if b['id'] == 'harp':
            harp_bridge(m, x0, x1, y0, y1)
            continue
        arches = 1 if b['ped'] else 3
        stone, col = ('paint', srgb('#eef0ee')) if b['ped'] else ('ashlar', GRANITE)
        span = (y1 - y0) / arches
        pier = 0 if b['ped'] else 5
        for k in range(arches):
            a0, a1 = y0 + k * span + pier / 2, y0 + (k + 1) * span - pier / 2
            ns = 18
            arc = [(a0 + (a1 - a0) * i / ns, WATER_Z - 1 + 12 * math.sqrt(max(0, 1 - (2 * i / ns - 1) ** 2))) for i in range(ns + 1)]
            for (ya, za), (yb, zb) in zip(arc, arc[1:]):
                m.add(stone, [(x0, ya, za), (x0, yb, zb), (x0, yb, 0), (x0, ya, 0)], None, col)
                m.add(stone, [(x1, yb, zb), (x1, ya, za), (x1, ya, 0), (x1, yb, 0)], None, col)
                m.add(stone, [(x0, ya, za), (x1, ya, za), (x1, yb, zb), (x0, yb, zb)], None, shade(col, .4))
            if pier and k:
                yy = y0 + k * span
                m.box('ashlar', x0 - 5, yy - pier / 2, WATER_Z - 2, x1 + 5, yy + pier / 2, -5, shade(GRANITE, .8))
                m.box('ashlar', x0, yy - pier / 2, -5, x1, yy + pier / 2, 0, GRANITE, top=False)
        for xe, s in ((x0, 1), (x1, -1)):
            a, c = min(xe, xe + s * 4), max(xe, xe + s * 4)
            if b['ped']:
                mx = (a + c) / 2
                for yy in np.arange(y0, y1 + .1, 4):
                    m.box('paint', mx - .35, yy - .35, 0, mx + .35, yy + .35, 11, col)
                for z in (3, 11):
                    m.box('paint', mx - .8, y0, z, mx + .8, y1, z + .9, col, bottom=True)
            else:
                m.box('ashlar', a, y0, 0, c, y1, 2.2, GRANITE)
                m.box('ashlar', a - .5, y0, 8.4, c + .5, y1, 10.2, GRANITE, bottom=True)
                for yy in np.arange(y0 + 3, y1, 5):
                    m.cyl('ashlar', (a + c) / 2, yy, 2.2, 8.4, 1.3, .8, 7, PORTLAND, cap=False)
                for yy in (y0 + 6, (y0 + y1) / 2, y1 - 6):
                    m.box('ashlar', a - .6, yy - 3, 0, c + .6, yy + 3, 11.5, GRANITE)
                    lamppost(m, (a + c) / 2, yy, double=False)
        if b['ped']:            # the three lamp arches over the Ha'penny's deck
            for yy in (y0 + 12, (y0 + y1) / 2, y1 - 12):
                pts = [(x0 + 2 + (b['w'] - 4) * i / 16, 11 + 27 * math.sin(math.pi * i / 16)) for i in range(17)]
                for (xa, za), (xb, zb) in zip(pts, pts[1:]):
                    for s in (-1, 1):
                        q = [(xa, yy + s, za), (xb, yy + s, zb), (xb, yy + s, zb + 1.6), (xa, yy + s, za + 1.6)]
                        m.add('paint', q if s > 0 else q[::-1], None, col)
                    m.add('paint', [(xa, yy + 1, za + 1.6), (xb, yy + 1, zb + 1.6), (xb, yy - 1, zb + 1.6), (xa, yy - 1, za + 1.6)], None, col)
                    m.add('paint', [(xa, yy - 1, za), (xb, yy - 1, zb), (xb, yy + 1, zb), (xa, yy + 1, za)], None, col)
                mx = (x0 + x1) / 2
                m.cyl('lamp', mx, yy, 31, 36, 1.3, 2.2, 8)
                m.cyl('paint', mx, yy, 36, 38.5, 2.4, .5, 8, col)
                LAMPS.append((mx, yy, 34))


def rod(m, mat, a, b, t, col):
    """A square bar between two points."""
    d = [q - p for p, q in zip(a, b)]
    L = math.sqrt(sum(v * v for v in d))
    d = [v / L for v in d]
    up = (0, 0, 1) if abs(d[2]) < .95 else (1, 0, 0)
    cross = lambda p, q: (p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0])
    u = cross(d, up)
    k = math.sqrt(sum(v * v for v in u))
    u = [v / k * t for v in u]
    w = [v * t for v in cross(d, [v / t for v in u])]
    ring = [[u[i] * s + w[i] * q for i in range(3)] for s, q in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    for i in range(4):
        r0, r1 = ring[i], ring[(i + 1) % 4]
        q = [tuple(p + o for p, o in zip(c, r_)) for c, r_ in ((a, r0), (a, r1), (b, r1), (b, r0))]
        m.add(mat, q, None, col)
        m.add(mat, q[::-1], None, col)


def harp_bridge(m, x0, x1, y0, y1):
    """One white mast curving back over the river, strung like the thing on the coins."""
    white, cx = srgb('#eef1f2'), (x0 + x1) / 2
    m.box('paint', x0, y0, -5, x1, y1, 0, white, bottom=True, top=False)
    for x, s in ((x0, 1), (x1 - 3, -1)):
        m.box('paint', x, y0, 0, x + 3, y1, 2, white)
        for y in np.arange(y0 + 2, y1, 6):
            m.box('steel', x + 1.2, y, 2, x + 1.8, y + .6, 10, srgb('#c9ced2'))
        m.box('steel', x + .8, y0, 10, x + 2.2, y1, 11, srgb('#dfe3e6'), bottom=True)
        for y in (y0 + 8, y1 - 8):
            lamppost(m, x + 1.5, y)
    for sx, bx in ((-1, x0 - 3), (1, x1 + 3)):
        pts = []
        for i in range(17):
            t = i / 16
            pts.append((bx - sx * 30 * t ** 1.6, y1 - 8 - 46 * math.sin(t * 1.9) + 60 * t * t, -6 + 176 * t))
        for a, b in zip(pts, pts[1:]):
            rod(m, 'paint', a, b, 3.6 - 2.2 * a[2] / 176, white)
        for i in range(12):
            a = pts[5 + min(11, i)] if i < 12 else pts[-1]
            rod(m, 'steel', a, (bx - sx * 4, y0 + 4 + i * 7.5, 1), .22, srgb('#e6eaec'))
        m.cyl('lamp', *pts[-1][:2], pts[-1][2], pts[-1][2] + 2, .8, .4, 8)


# ---- landmarks ---------------------------------------------------------------

def civic(m, x0, y0, x1, y1, H, col, rng, mat='ashlar', floors=1, plain='', flat=True):
    """A stone public building: windows all round, balustrade, flat lead roof."""
    for k, sd in sides(m, x0, y0, x1, y1).items():
        facade(sd, H, mat, col, rng, 'none' if k in plain else 'plain', floors=floors)
    if flat:
        for bx in ((x0, y0, x1, y0 + 2), (x0, y1 - 2, x1, y1), (x0, y0 + 2, x0 + 2, y1 - 2), (x1 - 2, y0 + 2, x1, y1 - 2)):
            m.box(mat, bx[0], bx[1], H - 4, bx[2], bx[3], H + 1, col)
        m.quad_h('render', x0 + 2, y0 + 2, x1 - 2, y1 - 2, H - 4, srgb('#8b9095'))


def statue(m, x, y, z, k=1.0, col=None):
    c = col or srgb('#8fa79b')
    m.cyl('copper', x, y, z, z + 7 * k, 2.4 * k, 1.5 * k, 8, c)
    m.cyl('copper', x, y, z + 7 * k, z + 10.5 * k, 1.9 * k, 1.4 * k, 8, c)
    m.dome('copper', x, y, z + 11.4 * k, 1.2 * k, 1.4 * k, 8, 3, c)


def flag(m, x, y, z, bands=('#169b62', '#ffffff', '#ff883e')):
    m.cyl('paint', x, y, z, z + 34, .5, .35, 6, srgb('#e8e8e4'))
    for i, c in enumerate(bands):
        for s in (1, -1):
            q = [(x, y + .5 + i * 6, z + 22), (x, y + 6.5 + i * 6, z + 22), (x, y + 6.5 + i * 6, z + 33), (x, y + .5 + i * 6, z + 33)]
            m.add('paint', q[::s], None, srgb(c))


def landmarks(m, C, rng):
    for b in C['BLOCKS']:
        x0, y0, x1, y1 = b['x'], b['y'], b['x'] + b['w'], b['y'] + b['h']
        cx, cy, k = (x0 + x1) / 2, (y0 + y1) / 2, b['kind']

        if k == 'gpo':
            civic(m, x0, y0, x1, y1, 98, GRANITE, rng, floors=2)
            e = Side(m, x1, y1, x1, y0)
            u0, u1 = 48, 152
            e.box('ashlar', u0, u1, 0, 11, 0, 2.5, GRANITE)
            for i in range(6):
                e.column(u0 + 6 + i * (u1 - u0 - 12) / 5, 7, 2.5, 74, 4.0)
            e.box('ashlar', u0 - 1, u1 + 1, 0, 12.5, 74, 85, PORTLAND)
            e.pediment(u0 - 2, u1 + 2, 0, 13.5, 85, 19)
            for u in (u0 + 2, 100, u1 - 2):
                statue(m, *e.p(u, 6), 86 if u != 100 else 103, 1.25)
            put_text(m, 'gold', 'GENERAL POST OFFICE', *e.p(100, 12.8), 79.5, *e.d, 7.5, GOLD, SERIF, 96)
            flag(m, x1 - 20, y0 + 30, 98)
            flag(m, x1 - 20, y1 - 50, 98, ('#1c7a45', '#e2b84f', '#1c7a45'))

        elif k == 'custom':
            civic(m, x0 + 22, y0 + 8, x1 - 22, y1 - 12, 70, PORTLAND, rng, floors=1)
            for px0, px1 in ((x0, x0 + 46), (x1 - 46, x1)):
                civic(m, px0, y0, px1, y1, 78, PORTLAND, rng, floors=1)
                sd = Side(m, px0, y1, px1, y1)
                sd.pediment(2, 44, -4, 1.8, 78, 9)
            s = Side(m, x0, y1, x1, y1)
            mid = b['w'] / 2
            s.box('ashlar', mid - 42, mid + 42, -14, -3, 0, 74, PORTLAND)
            for i in range(6):
                s.column(mid - 35 + i * 14, 0, 0, 66, 3.6)
            s.box('ashlar', mid - 42, mid + 42, -5, 4.5, 66, 74, PORTLAND)
            s.pediment(mid - 43, mid + 43, -14, 5, 74, 17)
            for u in (mid - 40, mid + 40):
                statue(m, *s.p(u, 0), 75, 1.3)
            # Drum, colonnade, copper dome, Commerce on top.
            m.box('ashlar', cx - 24, cy - 24, 66, cx + 24, cy + 24, 88, PORTLAND)
            m.cyl('ashlar', cx, cy, 88, 122, 15, 15, 24, PORTLAND)
            for i in range(12):
                a = i * math.pi / 6
                m.cyl('ashlar', cx + 19 * math.cos(a), cy + 19 * math.sin(a), 88, 116, 1.7, 1.4, 8, PORTLAND, cap=False)
            m.cyl('ashlar', cx, cy, 116, 122, 22, 22, 24, PORTLAND)
            m.dome('copper', cx, cy, 122, 20, 27, 28, 9, COPPER)
            m.cyl('ashlar', cx, cy, 147, 157, 4, 3.4, 10, PORTLAND)
            statue(m, cx, cy, 157, 1.4)

        elif k == 'garda':
            civic(m, x0, y0, x1, y1, 82, srgb('#c2ccd4'), rng, floors=2)
            s = Side(m, x0, y1, x1, y1)
            s.box('paint', 40, 120, 0, 9, 25, 32, srgb('#0b3a8a'))
            put_text(m, 'marking', 'GARDA', *s.p(80, 9.2), 28.4, *s.d, 7.5, WHITE, None, 60)
            for u in (38, 122):
                x, y = s.p(u, 5)
                m.cyl('bluelamp', x, y, 20, 26, 1.6, 2.4, 8)
                m.cyl('paint', x, y, 26, 28.5, 2.6, .4, 8, srgb('#14181d'))
            flag(m, x0 + 16, y1 - 24, 82)

        elif k == 'hospital':
            civic(m, x0, y0, x1, y1, 96, srgb('#eceae2'), rng, 'render', floors=3)
            s = Side(m, x0, y1, x1, y1)
            s.box('paint', 45, 115, 0, 10, 26, 30, srgb('#c8262c'))
            put_text(m, 'marking', 'EMERGENCY', *s.p(80, 10.2), 28, *s.d, 4.6, WHITE, None, 64)
            put_text(m, 'paint', 'THE MATER', *s.p(80, 2.2), 91, *s.d, 9, srgb('#1f4f8f'), SERIF, 120)
            for bx in ((cx - 16, cy - 5, cx + 16, cy + 5), (cx - 5, cy - 16, cx + 5, cy + 16)):
                m.box('neon', bx[0], bx[1], 92.5, bx[2], bx[3], 99)
            m.box('neon', cx - 3, y1 - 3, 100, cx + 3, y1, 122)
            m.box('neon', cx - 9, y1 - 3, 108, cx + 9, y1, 114, bottom=True)

        elif k == 'bank':
            civic(m, x0, y0, x1, y1, 72, GRANITE, rng, plain='NSEW')
            for sd, lo, hi in ((Side(m, x0, y0, x0, y1), 36, 144), (Side(m, x0, y1, x1, y1), 28, 112)):
                sd.box('ashlar', lo - 4, hi + 4, 0, 9, 0, 2, GRANITE)
                n = 7 if hi - lo > 100 else 5
                for i in range(n):
                    sd.column(lo + 4 + i * (hi - lo - 8) / (n - 1), 5.5, 2, 56, 3.4)
                sd.box('ashlar', lo - 4, hi + 4, 0, 9.5, 56, 64, PORTLAND)
                sd.pediment(lo - 4, hi + 4, 0, 10, 64, 14)
                put_text(m, 'gold', 'BANC NA hÉIREANN', *sd.p((lo + hi) / 2, 9.8), 60, *sd.d, 5.4, GOLD, SERIF, hi - lo - 10)

        elif k == 'trinity':
            trinity(m, x0, y0, x1, y1, rng)

        elif k == 'christ':
            christ_church(m, x0, y0, x1, y1, rng)

        elif k in ('pub', 'templebar'):
            H = {True: 74, False: 60 + rng.uniform(0, 12)}[k == 'templebar']
            col = srgb('#c0261d') if k == 'templebar' else rng.choice([srgb(c) for c in ('#1f6f43', '#28457c', '#8a6d2f', '#54306e', '#245c66', '#1b1d20', '#7d1f2a')])
            name = 'The Temple Bar' if k == 'templebar' else PUBNAMES.pop()
            body = shade(col, 1.0) if k == 'templebar' else srgb('#e8dcc0')
            for kk, sd in sides(m, x0, y0, x1, y1).items():
                facade(sd, H, 'render', body, rng, 'shop', col, name, pub=True)
                if kk in 'NS':
                    x, y = sd.p(sd.L * .5, 5.2)      # one hanging sign: a pint, gilt-edged
                    s_ = 1 if kk == 'S' else -1
                    m.box('paint', x - .3, min(y - 3.4 * s_, y + 3.4 * s_), 42.2, x + .3, max(y - 3.4 * s_, y + 3.4 * s_), 42.8, srgb('#17191c'), bottom=True)
                    m.box('gold', x - .35, y - 2.9, 32.2, x + .35, y + 2.9, 41.8, GOLD, bottom=True)
                    m.box('paint', x - .45, y - 2.5, 32.6, x + .45, y + 2.5, 41.4, col, bottom=True)
                    for f_ in (x + .55, x - .55):
                        for mat_, w0, w1, z0, z1, c_ in (('paint', 1.0, 1.35, 34, 38.6, srgb('#120b07')), ('marking', 1.35, 1.4, 38.6, 39.8, srgb('#f3e6c4'))):
                            q_ = [(f_, y - w0, z0), (f_, y + w0, z0), (f_, y + w1, z1), (f_, y - w1, z1)]
                            m.add(mat_, q_, None, c_)
                            m.add(mat_, q_[::-1], None, c_)
            roof(m, x0, y0, x1, y1, H, 'x', 'render', body, rng)
            if k == 'templebar':
                s = Side(m, x0, y1, x1, y1)
                for i in range(int(b['w'] / 7)):
                    x, y = s.p(3.5 + i * 7, 3)
                    m.cyl('lamp', x, y, 31.5, 33, .8, .8, 6)

        elif k == 'guinness':
            dark = srgb('#6b5a4a')
            for kk, sd in sides(m, x0, y0, x1, y1).items():
                facade(sd, 92, 'brick', dark, rng, 'plain')
            roof(m, x0, y0, x1, y1, 92, 'x', 'brick', dark, rng, chimneys=False)
            s = Side(m, x1, y1, x1, y0)
            s.box('paint', 56, 104, 0, 2, 0, 44, srgb('#0c0d0f'))
            put_text(m, 'gold', "ST JAMES'S GATE", *s.p(80, 2.3), 38, *s.d, 5.6, GOLD, SERIF, 44)
            for i in range(4):
                m.cyl('steel', x0 + 34 + i * 34, y0 + 36, 80, 138, 14, 14, 20, srgb('#c9ced2'), cap=False)
                m.dome('steel', x0 + 34 + i * 34, y0 + 36, 138, 14, 6, 20, 3, srgb('#c9ced2'))
            m.cyl('brick', x1 - 40, y0 + 40, 80, 190, 9, 6, 14, dark)

        elif k == 'tower':
            tower(m, x0, y0, x1, y1, b['ht'], rng)

        elif k == 'arena':
            arena(m, x0, y0, x1, y1)

        elif k == 'shed':
            c = srgb('#56606a')
            for kk, sd in sides(m, x0, y0, x1, y1).items():
                sd.wall('paint', 0, sd.L, 0, 62, [shade(c, .6)] * 2 + [c] * 2)
                for i in range(int(sd.L / 5)):        # corrugations
                    sd.box('paint', i * 5 + 1, i * 5 + 3, 0, .7, 4, 60, shade(c, 1.15), bottom=False)
                sd.box('paint', 0, sd.L, 0, 1.4, 0, 4, srgb('#3a4046'))
            m.gable('paint', 'slate', x0, y0, x1, y1, 62, 22, 'x', c, srgb('#6d757c'), over=4)

        elif k == 'stack':
            for lv in range(b['n']):
                c = srgb(rng.choice(['#b3372f', '#1f5f9a', '#d98a1e', '#2c7a55', '#8d9399', '#6a3440', '#e0d8c4']))
                z = KERB + lv * 21
                j = rng.uniform(-1.4, 1.4) if lv else 0
                m.box('paint', x0 + j, y0, z, x1 + j, y1, z + 20.6, c)
                for kk, sd in sides(m, x0 + j, y0, x1 + j, y1).items():
                    for i in range(int(sd.L / 3.4)):
                        sd.box('paint', i * 3.4 + .9, i * 3.4 + 2.3, 0, .5, z + 1.6, z + 19, shade(c, .8), bottom=False)
                    for u in (0, sd.L - 1.4):
                        sd.box('paint', u, u + 1.4, 0, .7, z, z + 20.6, shade(c, .65), bottom=False)
                    if kk == 'S':
                        put_text(m, 'sign', rng.choice(['LIFFEY LINE', 'OSTMAN', 'BULL WALL', 'KISH FREIGHT']), *sd.p(sd.L / 2, .8), z + 12, *sd.d, 5, WHITE, None, sd.L - 8)

        elif k == 'arcade':
            c = srgb('#f0dfe6')
            for kk, sd in sides(m, x0, y0, x1, y1).items():
                sd.wall('render', 0, sd.L, 0, 58, [shade(c, .7)] * 2 + [c] * 2)
                for i in range(int(sd.L / 12)):
                    sd.box('paint', i * 12, i * 12 + 6, 0, .5, 34, 52, srgb('#c04b8a') if i % 2 else srgb('#4aa8d8'), bottom=False)
                sd.box('pink', 0, sd.L, .2, 1, 54, 55, WHITE)
            m.quad_h('render', x0, y0, x1, y1, 58, srgb('#c9b8c0'))
            n = Side(m, x1, y0, x0, y0)
            n.box('paint', 50, 150, 0, 3, 58, 84, srgb('#c04b8a'))
            put_text(m, 'sign', 'FUN BY THE SEA', *n.p(100, 3.2), 71, *n.d, 12, WHITE, SERIF, 90)
            for i in range(20):
                m.cyl('lamp', *n.p(52 + i * 5, 3.6), 81, 82.4, .8, .8, 6)

        elif k == 'light':
            m.cyl('ashlar', cx, cy, KERB, 8, 11, 10, 20, GRANITE)
            for i in range(5):
                m.cyl('render', cx, cy, 8 + i * 15, 23 + i * 15, 7.4 - i * .55, 6.85 - i * .55, 20, srgb('#c8362c') if i % 2 == 0 else srgb('#f2efe6'), cap=False)
            m.cyl('paint', cx, cy, 83, 85, 7, 7, 20, IRON_)
            m.cyl('lamp', cx, cy, 85, 93, 3.4, 3.4, 14)
            for i in range(8):
                a = i * math.pi / 4
                m.cyl('paint', cx + 4.4 * math.cos(a), cy + 4.4 * math.sin(a), 85, 93, .3, .3, 5, IRON_, cap=False)
            m.dome('paint', cx, cy, 93, 5.4, 5, 18, 5, srgb('#c8362c'))
            LAMPS.append((cx, cy, 89))

        elif k == 'sand':
            strand(m, b, C, rng)

    port(m, C)

    # The Spire. Taller than the plan's 250 because it should make you look up.
    s = C['SPIRE']
    m.cyl('ashlar', s['x'], s['y'], 0, 1.6, 9, 8.6, 28, GRANITE)
    m.cyl('steel', s['x'], s['y'], 1.6, 130, 4.6, 3.0, 24, srgb('#dfe3e6'), cap=False)
    m.cyl('steel', s['x'], s['y'], 130, 430, 3.0, .35, 24, srgb('#dfe3e6'))
    m.cyl('lamp', s['x'], s['y'], 430, 440, .5, .2, 8)


IRON_ = srgb('#1b1d21')


def tower(m, x0, y0, x1, y1, H, rng):
    """Glass offices: a stone base, then storey on storey of curtain wall, stepped once."""
    tint = srgb(rng.choice(['#9fc0cf', '#b7c9c4', '#a9b4c9']))
    for kk, sd in sides(m, x0, y0, x1, y1).items():
        sd.wall('ashlar', 0, sd.L, 0, 40, [shade(PORTLAND, .6)] * 2 + [PORTLAND] * 2)
        for i in range(1, int(sd.L / 25)):
            sd.box('ashlar', i * 25 - 1.6, i * 25 + 1.6, 0, 3, 0, 40, shade(PORTLAND, 1.05), bottom=False)
        sd.box('steel', 0, sd.L, 0, 6, 40, 42.5, srgb('#c9ced2'))
    m.quad_h('render', x0, y0, x1, y1, 42, srgb('#8b9095'))
    q = 26
    step = 42 + (H - 42) * .62
    for a0, b0, a1, b1, z0, z1 in ((x0 + q, y0 + q, x1 - q, y1 - q, 42, step), (x0 + q * 2.4, y0 + q * 1.4, x1 - q * 1.4, y1 - q * 2.4, step, H)):
        for kk, sd in sides(m, a0, b0, a1, b1).items():
            nf, nb = max(1, round((z1 - z0) / 21)), max(1, round(sd.L / 24))
            fh, bw = (z1 - z0) / nf, sd.L / nb
            for f in range(nf):
                for i in range(nb):
                    lit = rng.random()
                    uv = MODERN if lit < .75 else wuv(3, 0) if lit < .9 else wuv(0, 0)
                    sd.wall('curtain', i * bw, (i + 1) * bw, z0 + f * fh + 2, z0 + (f + 1) * fh, shade(tint, rng.uniform(.8, 1.1)), 0, uv)
                sd.box('steel', 0, sd.L, 0, .9, z0 + f * fh, z0 + f * fh + 2, srgb('#aeb6bb'), bottom=False)
            for i in range(nb + 1):
                sd.box('steel', max(0, i * bw - .4), min(sd.L, i * bw + .4), 0, 1.3, z0, z1, srgb('#d3d9dc'), bottom=False)
        m.quad_h('render', a0, b0, a1, b1, z1, srgb('#7d8388'))
        m.box('steel', (a0 + a1) / 2 - 18, (b0 + b1) / 2 - 12, z1, (a0 + a1) / 2 + 18, (b0 + b1) / 2 + 12, z1 + 9, srgb('#9aa2a9'))
    m.cyl('steel', (a0 + a1) / 2, (b0 + b1) / 2, H + 9, H + 62, .9, .3, 8, srgb('#dfe3e6'))
    m.cyl('neon', (a0 + a1) / 2, (b0 + b1) / 2, H + 62, H + 64, .8, .8, 8)


def arena(m, x0, y0, x1, y1):
    """The Drum: a music hall shaped like what it's called after, lacing and all."""
    cx, cy, R = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2 - 8
    for sd in sides(m, x0, y0, x1, y1).values():
        sd.wall('ashlar', 0, sd.L, 0, 22, [shade(GRANITE, .6)] * 2 + [GRANITE] * 2)
        for i in range(int(sd.L / 30)):
            sd.wall('window', i * 30 + 8, i * 30 + 26, 4, 18, WHITE, .3, MODERN)
    m.quad_h('paving', x0, y0, x1, y1, 22, shade(GRANITE, .9), 1 / 40)
    red, brass = srgb('#8e2430'), srgb('#d8a544')
    m.cyl('paint', cx, cy, 22, 96, R, R * 1.04, 48, red, cap=False)
    for z, h in ((22, 7), (89, 9)):
        m.cyl('gold', cx, cy, z, z + h, R * 1.05, R * 1.06, 48, brass, cap=False)
    n = 24
    for i in range(n):
        a, b = i * math.tau / n, (i + .5) * math.tau / n
        c = (i + 1) * math.tau / n
        P = lambda t, z: (cx + R * 1.06 * math.cos(t), cy + R * 1.06 * math.sin(t), z)
        rod(m, 'sign', P(a, 29), P(b, 89), .8, WHITE)
        rod(m, 'sign', P(b, 89), P(c, 29), .8, WHITE)
    m.cyl('render', cx, cy, 98, 104, R * 1.05, R * .5, 48, srgb('#e9e2d2'))
    m.cyl('render', cx, cy, 104, 107, R * .5, R * .1, 48, srgb('#e9e2d2'))
    s = Side(m, x0, y1, x1, y1)
    s.box('paint', 55, 195, 0, 4, 24, 46, IRON_)
    put_text(m, 'sign', 'THE DRUM', *s.p(125, 4.3), 37, *s.d, 15, WHITE, SERIF, 120)
    put_text(m, 'pink', 'TONIGHT: THE BANSHEE BROTHERS', *s.p(125, 4.3), 28, *s.d, 5, WHITE, None, 124)


def strand(m, b, C, rng):
    x0, y0, x1, y1 = b['x'], b['y'], b['x'] + b['w'], b['y'] + b['h']
    W, H = C['WORLD_W'], C['WORLD_H']
    far = 900
    m.quad_h('water', x0 - 0, y1 - 6, W + far, H + far, -5, s=1 / 90)
    wet, dry = srgb('#a8926a'), srgb('#dcc79a')
    # The beach shelves away; the pier and the south wall drop straight in.
    m.add('render', [(x0, y1 + 34, -9), (W + far, y1 + 34, -9), (W + far, y1, KERB), (x0, y1, KERB)],
          [(x0 / 32, 0), (W / 32, 0), (W / 32, 1), (x0 / 32, 1)], [wet, wet, dry, dry])
    m.wall('ashlar', x0, y1, x0, H + far, -10, KERB, shade(GRANITE, .7))
    m.quad_h('render', W, y0, W + far, y1, KERB, dry)
    for p in C['SEA']:
        if p['y'] > y1:                        # the end of the pier
            m.wall('ashlar', p['x'], p['y'], p['x'] + p['w'], p['y'], -10, KERB, shade(GRANITE, .7))
    px0, px1, py1 = 3400, 3450, 1965
    m.wall('ashlar', px0, y1, px0, py1, -10, KERB, shade(GRANITE, .7))
    m.wall('ashlar', px1, py1, px1, y1, -10, KERB, shade(GRANITE, .7))
    m.quad_h('planks', px0, y1 - 20, px1, py1, KERB + .25, srgb('#a08a6c'), 1 / 26)
    for y in range(int(y1), py1, 26):
        for x in (px0 + 1.5, px1 - 1.5):
            m.cyl('paint', x, y, KERB, 12, .7, .6, 8, srgb('#f2efe6'))
    for x in (px0 + 1.5, px1 - 1.5):
        for z in (6, 11):
            m.box('paint', x - .3, y1, z, x + .3, py1, z + .8, srgb('#f2efe6'), bottom=True)
    for y in (1790, 1850, 1910):
        lamppost(m, px0 + 4, y)
    for x in range(int(x0) + 40, W - 20, 120):
        lamppost(m, x, y0 - 8)
    # Windbreaks and towels: it was fourteen degrees and sunny, so everyone came.
    for i in range(16):
        x, y = rng.uniform(x0 + 40, x1 - 60), rng.uniform(y0 + 135, y1 - 24)
        if 3380 < x < 3470:
            continue
        c = srgb(rng.choice(['#c8262c', '#1f6fb0', '#e8b820', '#2f8a4a', '#d86a1e']))
        m.quad_h('paint', x, y, x + 9, y + 18, KERB + .2, c)
        m.quad_h('paint', x + 2, y, x + 4, y + 18, KERB + .25, WHITE)
        if i % 3 == 0:
            for k in range(6):
                m.box('paint', x - 14 + k * 5, y - 5, KERB, x - 9 + k * 5, y - 4.6, 9, c if k % 2 else srgb('#f2efe6'))


def port(m, C):
    """Ship-to-shore cranes over the containers, and a ship that hasn't moved in years."""
    yel = srgb('#e0962a')
    for cx in (3260, 3500):
        for x in (cx - 26, cx + 26):
            for y in (792, 874):
                m.box('paint', x - 2.2, y - 2.2, 0, x + 2.2, y + 2.2, 128, yel)
            rod(m, 'paint', (x, 792, 40), (x, 874, 100), 1.2, yel)
            m.box('paint', x - 2, 640, 128, x + 2, 985, 134, yel, bottom=True)
        for y in (792, 874):
            m.box('paint', cx - 26, y - 1.8, 60, cx + 26, y + 1.8, 64, yel, bottom=True)
            m.box('paint', cx - 26, y - 1.8, 124, cx + 26, y + 1.8, 128, yel, bottom=True)
        for y in range(650, 980, 40):
            m.box('paint', cx - 26, y, 129, cx + 26, y + 2, 131, yel, bottom=True)
        m.box('paint', cx - 11, 700, 120, cx + 11, 726, 133, srgb('#e9e4da'), bottom=True)
        for s in (-1, 1):
            rod(m, 'paint', (cx + s * 26, 830, 134), (cx, 830, 182), 1.3, yel)
            rod(m, 'steel', (cx, 830, 182), (cx + s * 26, 980, 134), .4, srgb('#c9ced2'))
            rod(m, 'steel', (cx, 830, 182), (cx + s * 26, 645, 134), .4, srgb('#c9ced2'))
        m.cyl('neon', cx, 830, 182, 184, .9, .9, 8)
        m.box('paint', cx - 24, 928, 76, cx + 24, 948, 95, srgb('#1f5f9a'), bottom=True)
        for s in (-1, 1):
            rod(m, 'steel', (cx + s * 20, 938, 95), (cx + s * 8, 938, 128), .3, IRON_)
    hull, deck = srgb('#7d1f2a'), srgb('#4a5258')
    x0, x1, y0, y1 = 3190, 3640, 896, 962
    for (ax, ay), (bx, by) in zip(((x0, y1), (x1 - 60, y1), (x1, (y0 + y1) / 2), (x1 - 60, y0), (x0, y0)), ((x1 - 60, y1), (x1, (y0 + y1) / 2), (x1 - 60, y0), (x0, y0), (x0, y1))):
        m.wall('paint', ax, ay, bx, by, -14, -4, srgb('#1b1d21'))
        m.wall('paint', ax, ay, bx, by, -4, 22, hull)
    m.add('paint', [(x0, y1, 21), (x1 - 60, y1, 21), (x1, (y0 + y1) / 2, 21), (x1 - 60, y0, 21), (x0, y0, 21)], None, deck)
    m.box('render', x0 + 8, y0 + 6, 21, x0 + 58, y1 - 6, 78, srgb('#eceae2'))
    for z in (36, 50, 64):
        m.box('window', x0 + 7.5, y0 + 9, z, x0 + 58.5, y1 - 9, z + 7, srgb('#5a7080'))
    m.cyl('paint', x0 + 24, (y0 + y1) / 2, 78, 100, 8, 7, 14, srgb('#1f5f9a'))
    rng = random.Random(9)
    for i in range(5):
        for j in range(2):
            for lv in range(rng.choice((1, 2, 2, 3))):
                a, b = x0 + 72 + i * 57, y0 + 8 + j * 26
                m.box('paint', a, b, 21 + lv * 20, a + 53, b + 23, 40.6 + lv * 20, srgb(rng.choice(['#b3372f', '#1f5f9a', '#d98a1e', '#2c7a55', '#8d9399', '#e0d8c4'])))


def trinity(m, x0, y0, x1, y1, rng):
    # College Green front, with its arch; ranges round Front Square; the lawns.
    m.quad_h('setts', x0, y0, x1, y1, KERB + .2, s=1 / 40)
    for g in ((x0 + 90, y0 + 90, x0 + 250, cy_(y0, y1) - 14), (x0 + 90, cy_(y0, y1) + 14, x0 + 250, y1 - 90),
              (x0 + 312, y0 + 90, x0 + 430, y1 - 110), (x1 - 190, y0 + 110, x1 - 40, y1 - 110)):
        m.quad_h('grass', *g, KERB + .5, s=1 / 64)
    H = 84
    mid = cy_(y0, y1)
    civic(m, x0, y0 + 6, x0 + 46, mid - 24, H, GRANITE, rng, floors=2)
    civic(m, x0, mid + 24, x0 + 46, y1 - 6, H, GRANITE, rng, floors=2)
    w = Side(m, x0, mid - 24, x0, mid + 24)
    w.box('ashlar', 0, 48, -46, 0, 34, H + 6, GRANITE)
    w.box('ashlar', 0, 14, -46, 0, 0, 34, GRANITE)
    w.box('ashlar', 34, 48, -46, 0, 0, 34, GRANITE)
    w.wall('window', 14, 34, 0, 30, srgb('#5a3d22'), -4, DOOR)
    w.wall('window', 14, 34, 30, 34, WHITE, -4, FAN)
    for u in (4, 13, 35, 44):
        w.column(u, 3, 0, 72, 2.6)
    w.box('ashlar', 0, 48, 0, 6.5, 72, 80, PORTLAND)
    w.pediment(-1, 49, -10, 7, 80, 14)
    cxm, cym = w.p(24, .4)
    m.cyl('gold', cxm - .2, cym, 62, 62.1, .1, .1, 3)
    put_text(m, 'gold', 'TRINITY COLLEGE', *w.p(24, 6.8), 76, *w.d, 4.6, GOLD, SERIF, 44)
    # Chapel (north) and Exam Hall (south) face each other over the square.
    for yy0, yy1, face in ((y0 + 6, y0 + 74, 'S'), (y1 - 74, y1 - 6, 'N')):
        civic(m, x0 + 118, yy0, x0 + 226, yy1, 66, PORTLAND, rng, floors=1, flat=False)
        m.gable('ashlar', 'slate', x0 + 118, yy0, x0 + 226, yy1, 66, 17, 'x', PORTLAND, SLATE)
        sd = Side(m, x0 + 118, yy1, x0 + 226, yy1) if face == 'S' else Side(m, x0 + 226, yy0, x0 + 118, yy0)
        for i in range(4):
            sd.column(33 + i * 14, 7, 0, 58, 3)
        sd.box('ashlar', 28, 80, 0, 11, 58, 65, PORTLAND)
        sd.pediment(27, 81, 0, 11.5, 65, 13)
    # The Campanile.
    ccx, ccy = x0 + 280, mid
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.box('ashlar', ccx + sx * 9 - 4, ccy + sy * 9 - 4, 0, ccx + sx * 9 + 4, ccy + sy * 9 + 4, 34, GRANITE)
    m.box('ashlar', ccx - 14, ccy - 14, 34, ccx + 14, ccy + 14, 44, GRANITE, bottom=True)
    m.cyl('ashlar', ccx, ccy, 44, 62, 11, 11, 16, PORTLAND)
    for i in range(8):
        a = i * math.pi / 4
        m.cyl('ashlar', ccx + 9.5 * math.cos(a), ccy + 9.5 * math.sin(a), 62, 88, 1.5, 1.3, 8, PORTLAND)
    m.cyl('copper', ccx, ccy, 70, 82, 5.5, 2.5, 12, srgb('#6d5a35'))
    m.cyl('ashlar', ccx, ccy, 88, 93, 12.5, 12.5, 18, PORTLAND)
    m.dome('ashlar', ccx, ccy, 93, 11, 13, 18, 6, PORTLAND)
    m.cyl('gold', ccx, ccy, 106, 114, .6, .3, 6, GOLD)
    # The Old Library, the Rubrics (the one red-brick range), and the back lots.
    civic(m, x0 + 300, y1 - 86, x0 + 520, y1 - 6, 88, GRANITE, rng, floors=2, flat=False)
    m.gable('ashlar', 'slate', x0 + 300, y1 - 86, x0 + 520, y1 - 6, 88, 18, 'x', GRANITE, SLATE)
    terrace(m, dict(x=x0 + 450, y=y0 + 90, w=40, h=160, ht=44, color='#a4553c'), rng, lambda *_: False, 0)
    civic(m, x0 + 300, y0 + 6, x1 - 6, y0 + 66, 74, GRANITE, rng, floors=2)
    civic(m, x1 - 170, y1 - 80, x1 - 6, y1 - 6, 70, PORTLAND, rng, floors=2)
    # Railings between the ranges so the whole block still reads as shut.
    iron = srgb('#15191d')
    for sd in (Side(m, x0, y1, x1, y1), Side(m, x1, y1, x1, y0), Side(m, x1, y0, x0, y0)):
        sd.box('ashlar', 0, sd.L, -4, 0, 0, 5, GRANITE)
        for u in np.arange(2, sd.L, 5):
            sd.box('paint', u - .35, u + .35, -2.4, -1.7, 5, 19, iron, bottom=False)
        sd.box('paint', 0, sd.L, -2.5, -1.6, 16, 17, iron)


def cy_(a, b):
    return (a + b) / 2


def lancet(sd, u, w, z0, z1, col=WHITE):
    """Pointed-arch window: glass panel plus a stone hood."""
    h = w * 0.9
    pts = [(u - w / 2, z0), (u + w / 2, z0), (u + w / 2, z1 - h), (u + w * .27, z1 - h * .38), (u, z1), (u - w * .27, z1 - h * .38), (u - w / 2, z1 - h)]
    U = wuv(1, 0)
    f = lambda a, z: (U[0][0] + (U[1][0] - U[0][0]) * ((a - u) / w + .5), U[0][1] + (U[2][1] - U[0][1]) * (z - z0) / (z1 - z0))
    sd.m.add('window', [(*sd.p(a, .35), z) for a, z in pts], [f(a, z) for a, z in pts], srgb('#8fa0c8'))
    big = [(u + (a - u) * 1.3, z0 - .8 + (z - z0 + .8) * 1.07) for a, z in pts]
    sd.m.add('ashlar', [(*sd.p(a, .15), z) for a, z in big], None, shade(GRANITE, 1.2))


def christ_church(m, x0, y0, x1, y1, rng):
    c, cx, cy = srgb('#b3ab98'), (x0 + x1) / 2, (y0 + y1) / 2
    # Nave east-west, transept north-south, tower where they meet.
    nx = dict(nave=(x0, cy - 30, x1, cy + 30, 62, 34, 'x'), trans=(cx - 26, y0, cx + 26, y1, 62, 32, 'y'),
              an=(x0 + 6, cy - 48, x1 - 6, cy - 30, 36, 0, 'x'), as_=(x0 + 6, cy + 30, x1 - 6, cy + 48, 36, 0, 'x'))
    for a0, b0, a1, b1, H, rise, al in nx.values():
        for k, sd in sides(m, a0, b0, a1, b1).items():
            sd.wall('ashlar', 0, sd.L, 0, H, [shade(c, .6)] * 2 + [c] * 2)
            n = max(1, int(sd.L // 24))
            for i in range(n):
                u = (i + .5) * sd.L / n
                lancet(sd, u, 9 if sd.L > 40 else 6, 10, H - 6)
                if i:
                    q = i * sd.L / n
                    sd.box('ashlar', q - 2, q + 2, 0, 5, 0, H * .62, c)
                    sd.box('ashlar', q - 2, q + 2, 0, 2.6, H * .62, H, c)
        if rise:
            m.gable('ashlar', 'slate', a0, b0, a1, b1, H, rise, al, c, SLATE)
        else:
            m.quad_h('slate', a0, b0, a1, b1, H, SLATE)
    for sd in (Side(m, x0, cy - 30, x0, cy + 30), Side(m, cx - 26, y1, cx + 26, y1)):
        lancet(sd, sd.L / 2, 20, 26, 80)
        sd.box('paint', sd.L / 2 - 6, sd.L / 2 + 6, 0, 1.2, 0, 19, srgb('#6b1d1d'))
    T = 25
    for k, sd in sides(m, cx - T, cy - T, cx + T, cy + T).items():
        sd.wall('ashlar', 0, sd.L, 60, 134, c)
        for u in (14, 36):
            lancet(sd, u, 10, 98, 126)
        sd.box('ashlar', -1, sd.L + 1, 0, 1.5, 92, 94.5, c)
        for i in range(6):
            sd.box('ashlar', 1 + i * 9, 6 + i * 9, -3, 0, 134, 140, c)
    m.quad_h('slate', cx - T, cy - T, cx + T, cy + T, 134, SLATE)
    m.cyl('slate', cx, cy, 134, 160, 26, .3, 4, SLATE)
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = cx + sx * (T - 1), cy + sy * (T - 1)
            m.box('ashlar', px - 4, py - 4, 60, px + 4, py + 4, 144, c)
            m.cyl('ashlar', px, py, 144, 162, 4.6, .2, 8, c)


# ---- trees, rim, horizon -----------------------------------------------------

def tree(m, x, y, rng, k=1.0, z=KERB):
    H = 30 * k * rng.uniform(.9, 1.15)
    m.cyl('bark', x, y, z, z + H * .62, 2.3 * k, 1.5 * k, 8, srgb('#6b5a48'), cap=False)
    blobs = []
    for i in range(5):
        a, r = rng.random() * 6.28, rng.uniform(4, 9) * k
        bx, by, bz = x + math.cos(a) * r, y + math.sin(a) * r, z + H * rng.uniform(.85, 1.25)
        blobs.append((bx, by, bz, rng.uniform(8, 11) * k))
        dx, dy = bx - x, by - y          # a branch reaching into the blob
        m.add('bark', [(x - 1, y, z + H * .5), (x + 1, y, z + H * .5), (bx + .3, by, bz), (bx - .3, by, bz)], None, srgb('#6b5a48'))
        m.add('bark', [(x + 1, y, z + H * .5), (x - 1, y, z + H * .5), (bx - .3, by, bz), (bx + .3, by, bz)], None, srgb('#6b5a48'))
    blobs.append((x, y, z + H * 1.35, 10.5 * k))
    zlo, zhi = min(b[2] for b in blobs) - 9, max(b[2] for b in blobs) + 9
    for bx, by, bz, r in blobs:
        for _ in range(30):
            t, ph = rng.random() * 6.28, math.acos(rng.uniform(-.75, 1))
            q = r * rng.uniform(.55, 1)
            px, py, pz = bx + q * math.sin(ph) * math.cos(t), by + q * math.sin(ph) * math.sin(t), bz + q * math.cos(ph) * .85
            s = rng.uniform(4.2, 6.2) * k
            a, e = rng.random() * 6.28, rng.uniform(-.9, .9)
            ux, uy = math.cos(a), math.sin(a)
            vx, vy, vz = -uy * math.sin(e), ux * math.sin(e), math.cos(e)
            g = .55 + .75 * (pz - zlo) / (zhi - zlo)
            m.add('leaves', [(px - ux * s - vx * s, py - uy * s - vy * s, pz - vz * s), (px + ux * s - vx * s, py + uy * s - vy * s, pz - vz * s),
                             (px + ux * s + vx * s, py + uy * s + vy * s, pz + vz * s), (px - ux * s + vx * s, py - uy * s + vy * s, pz + vz * s)],
                  [(0, 0), (1, 0), (1, 1), (0, 1)], (g * 1.02, g, g * .85))


def rim(m, C, rng):
    """The city carries on past the edge of the map; it just isn't playable."""
    W, H, R = C['WORLD_W'], C['WORLD_H'], C['RIVER']
    far = 900
    y0, y1 = R['y'], R['y'] + R['h']
    for a in ((-far, -far, W + far, 0), (-far, H, 3120, H + far), (-far, 0, 0, y0), (W, 0, W + far, y0), (-far, y1, 0, H), (W, y1, W + far, 1540)):
        m.quad_h('paving', *a, KERB, s=1 / 40)
    for a in ((-far, y0 - 80, 40, y0), (W - 80, y0 - 80, W + far, y0), (-far, y1, 40, y1 + 80), (W - 80, y1, W + far, y1 + 80)):
        m.quad_h('tarmac', *a, KERB + .15, s=1 / 64)
    cols = ['#8a5a44', '#9c6b50', '#7b4f3e', '#a87e62', '#97684d', '#77645a']

    def row(x, y, w, h, face):
        terrace(m, dict(x=x, y=y, w=w, h=h, ht=rng.uniform(44, 72), color=rng.choice(cols)), rng, lambda *_: False, .15, rim=face)
    for x in range(-450, W + 450, 150):
        row(x, -110, 148, 96, 'S')
        if x < 2960:
            row(x, H + 14, 148, 96, 'N')
    for y in list(range(0, y0 - 230, 150)) + list(range(y1 + 230, H - 60, 150)):
        row(-110, y, 96, 148, 'E')
        if y < 1400:
            row(W + 14, y, 96, 148, 'W')
    for i in range(5):
        row(-160 - i * 150, y0 - 200, 148, 100, 'SE')
        row(W + 14 + i * 150, y0 - 200, 148, 100, 'SW')
        row(-160 - i * 150, y1 + 100, 148, 100, 'NE')
        row(W + 14 + i * 150, y1 + 100, 148, 100, 'NW')


def horizon(m, C):
    """Dublin Mountains to the south, Howth to the north-east, Poolbeg's chimneys."""
    cx, cy = C['WORLD_W'] / 2, C['WORLD_H'] / 2
    N = 120
    for R, amp, seed, c in ((4300, 420, 3, '#5d7467'), (3700, 240, 9, '#4f6a55')):
        r = random.Random(seed)
        ph = [r.random() * 6.28 for _ in range(5)]
        hs = []
        for i in range(N):
            a = 2 * math.pi * i / N
            south = max(0.0, math.sin(a)) ** .7 + .35 * max(0.0, math.cos(a + .9)) ** 6
            h = sum(math.sin(a * f + p) / f for f, p in zip((3, 5, 9, 14, 23), ph))
            hs.append(max(12, (0.62 + h * .5) * amp * south))
        for i in range(N):
            j = (i + 1) % N
            a, b = 2 * math.pi * i / N, 2 * math.pi * j / N
            p, q = (cx + R * math.cos(a), cy + R * math.sin(a)), (cx + R * math.cos(b), cy + R * math.sin(b))
            col = srgb(c)
            m.add('hills', [(*p, -60), (*q, -60), (*q, hs[j]), (*p, hs[i])], None, [shade(col, .8)] * 2 + [shade(col, 1.15)] * 2, key='far')
    # Poolbeg, off the end of the river where it belongs.
    for x, y in ((C['WORLD_W'] + 780, 760), (C['WORLD_W'] + 860, 700)):
        for i in range(10):
            z0, z1 = i * 62, (i + 1) * 62
            r0, r1 = 26 - i * 1.2, 26 - (i + 1) * 1.2
            band = srgb('#c8453b') if i % 2 and i > 4 else srgb('#e9e4da')
            m.cyl('render', x, y, z0, z1, r0, r1, 20, band, cap=i == 9)


def build(C):
    mats = materials()
    mats['leaves_solid'] = mats['bark']
    rng = random.Random(1916)
    m = Mesh(chunk=650)
    ground(m, C)
    river(m, C)
    m.carves = room_art.carves(C)
    houses = [b for b in C['BUILDINGS'] if not b.get('pub')]

    def inside(x, y):
        return any(b['x'] - 1 < x < b['x'] + b['w'] + 1 and b['y'] - 1 < y < b['y'] + b['h'] + 1 for b in houses)
    for b in houses:
        cx, cy = b['x'] + b['w'] / 2, b['y'] + b['h'] / 2
        busy = 480 < cx < 1440 or (1640 < cx < 1950 and cy > 1500)
        terrace(m, b, rng, inside, .72 if busy else .16)
    landmarks(m, C, rng)
    m.carves = []
    room_art.build(m, C)
    furnish(m, C, random.Random(77))
    for x, y in C['TREES']:
        tree(m, x, y, rng, z=0)
    for x, y in ((1810, 1170), (1830, 1330), (1930, 1180), (1925, 1320), (2060, 1200), (2110, 1290), (2280, 1200), (2300, 1290)):
        tree(m, x, y, rng, 1.25)
    rim(m, C, rng)
    horizon(m, C)
    return m.build('city', mats, smooth=('steel', 'copper', 'copper_')), mats

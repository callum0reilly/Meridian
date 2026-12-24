"""People: ~22 units tall, facing +x, jointed at shoulder/elbow/hip/knee.

Rigid parts, not a skinned mesh: every limb is its own node with its origin on
the joint, so art.js animates by setting a rotation and nothing needs a mixer.
Cloth materials are recoloured at runtime.
"""
import math
import bpy
from mathutils import Vector
from kit import material, srgb, text_faces

SEG = 14
HIP, KNEE, SHOULDER, ELBOW = 10.8, 5.6, 17.0, 13.3


def mats():
    return {
        'top': material('top', (.5, .5, .5), .9, vcol=False),
        'inner': material('inner', (.75, .74, .7), .9, vcol=False),
        'legs': material('legs', (.05, .06, .09), .92, vcol=False),
        'skin': material('skin', srgb('#d9a583'), .6, vcol=False),
        'hair': material('hair', (.05, .03, .02), .75, vcol=False),
        'shoe': material('shoe', (.02, .02, .02), .5, vcol=False),
        'accent': material('accent', srgb('#c94f2f'), .8, vcol=False),
        'sole': material('sole', srgb('#d9d6cc'), .7, vcol=False),
        'lips': material('lips', srgb('#9c5a4c'), .6, vcol=False),
        'hivis': material('hivis', srgb('#d8ee1f'), .7, emit=srgb('#d8ee1f'), emit_str=.12, vcol=False),
        'gun': material('gun', (.03, .03, .035), .35, .8, vcol=False),
    }


class Part:
    def __init__(self, origin=(0, 0, 0)):
        self.o = Vector(origin)
        self.v, self.f, self.m, self.mats = [], [], [], []

    def slot(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def loft(self, mat, rings):
        """rings: (cx, cy, z, rx, ry) bottom to top, capped both ends."""
        s, base = self.slot(mat), len(self.v)
        for cx, cy, z, rx, ry in rings:
            for i in range(SEG):
                a = 2 * math.pi * i / SEG
                self.v.append(Vector((cx + rx * math.cos(a), cy + ry * math.sin(a), z)) - self.o)
        for k in range(len(rings) - 1):
            for i in range(SEG):
                a, b = base + k * SEG + i, base + k * SEG + (i + 1) % SEG
                self.f.append((a, b, b + SEG, a + SEG))
                self.m.append(s)
        n = len(rings) - 1
        self.f += [tuple(range(base, base + SEG))[::-1], tuple(range(base + n * SEG, base + (n + 1) * SEG))]
        self.m += [s, s]
        return self

    def ball(self, mat, c, r, rows=7):
        rx, ry, rz = r
        self.loft(mat, [(c[0], c[1], c[2] + rz * math.sin(t), rx * math.cos(t), ry * math.cos(t))
                        for t in [(-.5 + (i + .15) / (rows + .3 - 1)) * math.pi for i in range(rows)]])
        return self

    def box(self, mat, a, b):
        s, n = self.slot(mat), len(self.v)
        self.v += [Vector((x, y, z)) - self.o for x in (a[0], b[0]) for y in (a[1], b[1]) for z in (a[2], b[2])]
        for q in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            self.f.append(tuple(n + i for i in q))
            self.m.append(s)
        return self

    def tri(self, mat, pts):
        n = len(self.v)
        self.v += [Vector(p) - self.o for p in pts]
        self.f.append((n, n + 1, n + 2))
        self.m.append(self.slot(mat))
        return self

    def build(self, name, M, parent, ppos=Vector((0, 0, 0))):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in self.v], [], self.f)
        for k in self.mats:
            me.materials.append(M[k])
        me.polygons.foreach_set('material_index', self.m)
        me.polygons.foreach_set('use_smooth', [len(f) == 4 and True for f in self.f])
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.parent = parent
        ob.location = self.o - ppos
        return ob


def person(name, M, coat=False, hood=False, skirt=False, hair='short', hat=None, slim=1.0, bag=False, collar=False, garda=False):
    root = bpy.data.objects.new('person_' + name, None)
    bpy.context.scene.collection.objects.link(root)
    k = slim
    top = 'top'
    t = Part()
    # Hips, belt, then a torso with a waist, a chest and shoulders that slope.
    t.loft('legs', [(0, 0, 9.7, 1.3, 1.95 * k), (-.05, 0, 10.4, 1.62, 2.2 * k), (-.05, 0, 11.3, 1.6, 2.15 * k), (0, 0, 12.1, 1.45, 1.98 * k)])
    t.loft('shoe', [(0, 0, 11.85, 1.52, 2.04 * k), (0, 0, 12.25, 1.5, 2.02 * k)])
    t.loft(top, [(0, 0, 11.35, 1.72, 2.28 * k), (0, 0, 11.7, 1.74, 2.28 * k), (0, 0, 12.8, 1.6, 2.1 * k), (.1, 0, 14.4, 1.76, 2.38 * k),
                 (.15, 0, 15.8, 1.82, 2.62 * k), (.05, 0, 16.7, 1.62, 2.62 * k), (-.05, 0, 17.35, 1.25, 2.1 * k), (-.12, 0, 17.85, .95, 1.25), (-.12, 0, 18.15, .86, .95)])
    if coat:
        t.loft(top, [(-.05, 0, 6.8, 2.05, 2.75 * k), (0, 0, 7.1, 2.08, 2.78 * k), (0, 0, 9.4, 1.95, 2.6 * k), (0, 0, 11.6, 1.75, 2.3 * k)])
        t.box('shoe', (1.55, -.12, 7.2), (2.12, .12, 16.2))
    if skirt:
        t.loft('legs', [(0, 0, 7.4, 2.15, 2.6 * k), (0, 0, 7.6, 2.15, 2.6 * k), (0, 0, 9.8, 1.8, 2.3 * k), (0, 0, 11.8, 1.5, 2.05 * k)])
    if collar:
        t.box('inner', (1.55, -.55, 14.6), (1.9, .55, 17.3))
        t.box('accent', (1.78, -.2, 14.0), (2.02, .2, 17.0))
        for s in (-1, 1):
            t.box(top, (1.5, s * .85 - .3, 14.2), (1.98, s * .85 + .3, 17.1))
    elif not garda:
        t.box('inner', (1.15, -.42, 16.9), (1.5, .42, 17.8))
        t.box('shoe', (1.72, -.07, 11.6), (1.98, .07, 16.8))                       # zip
        for s in (-1, 1):
            t.box('shoe', (1.6, s * 1.25 - .5, 12.7), (1.86, s * 1.25 + .5, 12.82))   # pockets
    if hood:
        t.loft(top, [(-1.15, 0, 16.4, .7, 1.2), (-1.35, 0, 17.0, 1.0, 1.65), (-1.2, 0, 17.9, 1.05, 1.6), (-.9, 0, 18.5, .8, 1.3)])
    if bag:
        t.loft('accent', [(-2.35, 0, 12.0, .85, 1.55), (-2.45, 0, 13.0, 1.15, 1.75), (-2.45, 0, 15.2, 1.15, 1.75), (-2.2, 0, 16.7, .7, 1.35)])
        t.box('shoe', (-3.7, -.9, 12.9), (-3.4, .9, 14.2))
        for s in (-1, 1):
            t.box('shoe', (-1.6, s * 1.6 - .22, 16.7), (1.7, s * 1.6 + .22, 17.02))
            t.box('shoe', (1.66, s * 1.6 - .22, 13.6), (1.98, s * 1.6 + .22, 16.9))
    if garda:       # stab vest, hi-vis and the word on the back
        t.loft('hivis', [(.05, 0, 11.9, 1.95, 2.45), (.05, 0, 12.2, 2.0, 2.5), (.15, 0, 14.4, 2.02, 2.62), (.15, 0, 16.2, 1.98, 2.62), (0, 0, 17.0, 1.5, 2.2)])
        t.loft('inner', [(.1, 0, 13.0, 2.06, 2.6), (.12, 0, 13.6, 2.07, 2.64)])
        t.box('legs', (-2.05, -1.75, 14.6), (-1.7, 1.75, 16.0))
        t.box('shoe', (-1.9, -2.5, 11.4), (1.9, 2.5, 11.95))
        t.box('shoe', (1.5, 1.0, 14.6), (2.4, 1.7, 16.1))
        for u, w in _letters('GARDA', 1.05):
            t.tri('inner', [(-2.08, -q[0], 15.3 + q[1]) for q in (u, w[0], w[1])])
    t.loft('skin', [(-.1, 0, 17.6, .68, .7), (-.02, 0, 18.4, .64, .66), (.1, 0, 19.2, .7, .72)])
    t.build(name + '__torso', M, root)

    H = Vector((0, 0, 18.6))
    h = Part(H)
    h.loft('skin', [(.55, 0, 18.75, .42, .42), (.42, 0, 19.0, .82, .72), (.22, 0, 19.6, 1.1, .96), (.1, 0, 20.4, 1.24, 1.06), (.02, 0, 21.2, 1.24, 1.06), (-.05, 0, 21.8, 1.0, .88), (-.05, 0, 22.1, .5, .45)])
    h.loft('skin', [(1.36, 0, 19.72, .2, .2), (1.42, 0, 19.95, .26, .2), (1.3, 0, 20.6, .12, .1)])       # nose
    h.box('lips', (1.18, -.3, 19.32), (1.34, .3, 19.44))
    for s in (-1, 1):
        h.ball('skin', (0, s * 1.08, 20.25), (.24, .12, .4), 4)
        h.box('inner', (1.16, s * .44 - .2, 20.4), (1.27, s * .44 + .2, 20.58))
        h.box('shoe', (1.18, s * .44 - .09, 20.4), (1.3, s * .44 + .09, 20.58))
        h.box('hair', (1.14, s * .45 - .27, 20.76), (1.32, s * .45 + .27, 20.88))
    cap = hat in ('cap', 'garda')
    if hair != 'none':
        lid = 21.2 if hat else 22.0
        h.loft('hair', [(-.42, 0, 19.5, .9, 1.02), (-.38, 0, 20.3, 1.06, 1.14), (-.2, 0, 21.0, 1.2, 1.16)] + ([] if hat else [(-.08, 0, 21.5, 1.3, 1.16), (-.06, 0, 22.0, 1.08, .96), (-.1, 0, 22.4, .5, .45)]))
        for s in (-1, 1):
            h.box('hair', (.1, s * 1.05 - .08, 20.2), (.5, s * 1.05 + .08, 21.2))
    if hair == 'long':
        h.loft('hair', [(-.95, 0, 17.0, .35, .8), (-.95, 0, 17.6, .5, 1.1), (-.75, 0, 19.0, .75, 1.22), (-.45, 0, 20.6, .95, 1.22), (-.2, 0, 21.4, 1.1, 1.14)])
    if hair == 'bun':
        h.ball('hair', (-1.35, 0, 21.4), (.62, .62, .62))
    if hat == 'beanie':
        h.loft('accent', [(-.05, 0, 20.95, 1.34, 1.22), (-.05, 0, 21.5, 1.38, 1.26), (-.05, 0, 21.52, 1.3, 1.18), (-.12, 0, 22.3, 1.08, .98), (-.15, 0, 22.75, .4, .36)])
        h.ball('accent', (-.15, 0, 22.95), (.34, .34, .34))
    if cap:
        c = 'legs' if hat == 'garda' else 'accent'
        rise = [(-.05, 0, 21.0, 1.3, 1.16), (-.05, 0, 21.6, 1.34, 1.2)]
        rise += [(0, 0, 21.9, 1.75, 1.6), (0, 0, 22.2, 1.7, 1.55), (0, 0, 22.4, 1.0, .9)] if hat == 'garda' else [(-.05, 0, 22.1, 1.12, 1.0), (-.05, 0, 22.45, .5, .45)]
        h.loft(c, rise)
        h.loft('shoe' if hat == 'garda' else c, [(1.25, 0, 20.98, .95, .92), (1.25, 0, 21.1, .95, .92)])
        if hat == 'garda':
            h.loft('hivis', [(-.05, 0, 21.12, 1.37, 1.23), (-.05, 0, 21.4, 1.38, 1.24)])
            h.box('gun', (1.2, -.22, 21.45), (1.55, .22, 21.95))
    h.build(name + '__head', M, root)

    for s, side in ((1, 'l'), (-1, 'r')):
        sh = Vector((0, s * 2.5 * k, SHOULDER - .4))
        a = Part(sh)
        y = s * 2.85 * k
        a.loft(top, [(0, y, ELBOW - .4, .66, .62), (.02, y, 14.2, .74, .68), (.03, y * .99, 15.6, .86, .8), (0, y * .95, 16.5, .9, .82), (0, y * .9, 17.0, .72, .66), (0, y * .86, 17.2, .35, .3)])
        up = a.build(f'{name}__arm_{side}', M, root)
        el = Vector((0, y, ELBOW))
        fa = Part(el)
        fa.ball(top, (0, y, ELBOW), (.68, .64, .68), 5)
        fa.loft(top, [(.1, y, 10.25, .58, .54), (.1, y, 10.5, .6, .56), (.06, y, 11.8, .66, .6), (0, y, 13.4, .66, .62)])
        fa.loft('skin', [(.1, y, 10.4, .34, .3), (.12, y, 9.9, .46, .3), (.16, y, 9.3, .52, .3), (.2, y, 8.75, .46, .27), (.24, y, 8.35, .28, .2)][::-1])
        fa.loft('skin', [(.55, y - s * .12, 9.15, .13, .13), (.6, y - s * .1, 9.5, .17, .16), (.42, y - s * .05, 9.95, .2, .17)])
        fa.build(f'{name}__fore_{side}', M, up, sh)

        hp = Vector((0, s * 1.05 * k, HIP))
        mat = 'skin' if skirt else 'legs'
        th = Part(hp)
        y = s * 1.08 * k
        th.loft(mat, [(.02, y, 5.3, .78, .76), (.06, y, 6.6, .92, .86), (.05, y, 8.6, 1.12, 1.02), (0, y, 10.4, 1.26, 1.1), (0, y * .96, 11.2, 1.0, .9)])
        tb = th.build(f'{name}__thigh_{side}', M, root)
        kn = Vector((0, y, KNEE))
        c = Part(kn)
        c.ball(mat, (.04, y, KNEE), (.8, .77, .8), 5)
        c.loft(mat, [(.02, y, .95, .74, .7), (0, y, 1.2, .72, .68), (-.1, y, 2.6, .74, .68), (-.12, y, 4.0, .84, .78), (0, y, 5.6, .78, .76)])
        c.loft('sole', [(.52, y, 0, 1.5, .64), (.52, y, .34, 1.52, .66)])
        c.loft('shoe', [(.52, y, .32, 1.46, .62), (.46, y, .75, 1.36, .62), (.1, y, 1.15, .92, .6), (-.05, y, 1.55, .66, .58)])
        c.build(f'{name}__shin_{side}', M, tb, hp)
    return root


def _letters(text, size):
    """Text as triangles, each split into a corner and an edge for Part.tri."""
    return [(t[0], (t[1], t[2])) for t in text_faces(text, size)]


def build():
    M = mats()
    person('jacket', M, hood=True)
    person('coat', M, coat=True, hair='long', slim=.92)
    person('suit', M, collar=True)
    person('beanie', M, hood=True, hat='beanie', bag=True)
    person('dress', M, skirt=True, hair='bun', slim=.9)
    person('cap', M, hat='cap')
    person('garda', M, hat='garda', garda=True)
    return list(bpy.context.scene.objects)

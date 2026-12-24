"""Vehicles. Nose along +x, origin on the road under the middle, ~48 long.

Each body is a lofted hull (subdivided, wheel arches cut by boolean) with a
greenhouse on top; lights, seams, plates and livery are small grids projected
onto the finished hull so they follow its curves.

Material names are an interface: art.js recolours `carpaint` and drives
`headlight` / `taillight` / `bar_blue` / `bar_red`.
"""
import math
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from kit import material, srgb, text_faces

R = 4.0             # wheel radius; world.js rolls them by it


def smoothstep(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def lerp_curve(pts, x):
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        if x <= x1:
            return z0 + (z1 - z0) * smoothstep((x - x0) / (x1 - x0))
    return pts[-1][1]


SPECS = {
    # top: hull height along x. house: (rear base, rear roof, front roof, screen base), roof z
    'hatch': dict(L=43, W=20, top=[(-21.5, 10.2), (-10, 10.8), (9, 10.6), (21.5, 7.6)], house=(-20.5, -16, 2, 11), roof=17.4, axle=(-13, 13.4)),
    'saloon': dict(L=49, W=20.4, top=[(-24.5, 9.8), (-15, 10.6), (9, 10.3), (24.5, 7.4)], house=(-17, -10, 1.5, 11.5), roof=16.6, axle=(-14.6, 15)),
    'suv': dict(L=47, W=21.6, top=[(-23.5, 12.4), (-10, 13), (10, 12.6), (23.5, 10)], house=(-23, -20, 3, 10.5), roof=20.6, axle=(-14, 14.4), lift=1.2),
    'van': dict(L=52, W=21.6, top=[(-26, 13.2), (0, 13.4), (16, 12.6), (26, 9.2)], house=(-25.7, -25.2, 10, 18.5), roof=25, axle=(-15.5, 16.5), lift=.7, panel=True),
    'taxi': dict(L=49, W=20.4, top=[(-24.5, 10), (-15, 10.8), (9, 10.4), (24.5, 7.6)], house=(-17.5, -11, 1.5, 11.5), roof=17, axle=(-14.6, 15)),
    'sports': dict(L=46, W=21.4, top=[(-23, 11.4), (-12, 11.2), (8, 10.2), (23, 7.4)], house=(-19, -7, -1, 9), roof=15, axle=(-13.6, 14)),
    'garda': dict(L=49, W=20.8, top=[(-24.5, 10.4), (-15, 11), (9, 10.6), (24.5, 7.8)], house=(-23, -18, 1.5, 11.5), roof=17.4, axle=(-14.6, 15)),
}


def mats():
    return {
        'carpaint': material('carpaint', (.7, .7, .72), .28, .35, vcol=False),
        'carglass': material('carglass', (.012, .018, .022), .04, .0, vcol=False),
        'trim': material('trim', (.018, .019, .021), .55, vcol=False),
        'chrome': material('chrome', (.75, .76, .78), .18, 1.0, vcol=False),
        'tyre': material('tyre', (.014, .014, .015), .92, vcol=False),
        'headlight': material('headlight', (.95, .96, 1), .1, emit=(1, .93, .78), vcol=False),
        'taillight': material('taillight', (.45, .01, .01), .2, emit=(1, .03, .02), vcol=False),
        'plate': material('plate', (.85, .86, .84), .5, vcol=False),
        'livery_y': material('livery_y', srgb('#e9f02a'), .35, vcol=False),
        'livery_b': material('livery_b', srgb('#1239a6'), .35, vcol=False),
        'bus_y': material('bus_y', srgb('#f2c21a'), .35, vcol=False),
        'bus_b': material('bus_b', srgb('#17479e'), .35, vcol=False),
        'livery_w': material('livery_w', srgb('#e8e9e6'), .5, vcol=False),
        'bar_blue': material('bar_blue', (.02, .10, 1), .15, emit=(.05, .22, 1), vcol=False),
        'bar_red': material('bar_red', (1, .03, .03), .15, emit=(1, .05, .04), vcol=False),
        'taxisign': material('taxisign', srgb('#f7e27a'), .4, emit=(1, .8, .3), vcol=False),
    }


def obj(name, v, f, mat, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    me.materials.append(mat)
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def bake(o):
    """Apply modifiers in place."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear()
    o.data = me
    return o


def hull(s, M):
    L, W, lift = s['L'], s['W'] / 2, s.get('lift', 0)
    xs = [-L / 2 + L * t for t in (0, .015, .06, .14, .24, .36, .5, .64, .76, .86, .94, .985, 1)]
    v, f = [], []
    for x in xs:
        e = abs(x) / (L / 2)
        w = W * (1 - .17 * max(0, (e - .62) / .38) ** 2.2)
        top = lerp_curve(s['top'], x)
        nose = max(0, (e - .93) / .07)
        z0 = 2.6 + lift + nose * 1.6
        top -= nose * 1.3
        belt = top - 1.3
        mid = (z0 + belt) / 2
        ring = [(0, z0), (w * .72, z0), (w * .95, z0 + .5), (w, mid), (w * .985, belt), (w * .88, top - .1), (w * .5, top + .35), (0, top + .5)]
        v += [(x, y, z) for y, z in ring] + [(x, -y, z) for y, z in ring[-2:0:-1]]
    n = 14
    for i in range(len(xs) - 1):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            f.append((a, b, b + n, a + n))
    f.append(tuple(range(n))[::-1])
    f.append(tuple(range((len(xs) - 1) * n, len(xs) * n)))
    o = obj('hull', v, f, M['carpaint'])
    o.data.materials.append(M['trim'])
    m = o.modifiers.new('s', 'SUBSURF')
    m.levels = m.render_levels = 2
    bake(o)
    for ax in s['axle']:
        bpy.ops.mesh.primitive_cylinder_add(radius=R + .6, depth=60, vertices=28, location=(ax, 0, R + .2), rotation=(math.pi / 2, 0, 0))
        c = bpy.context.object
        c.data.materials.append(M['trim'])
        b = o.modifiers.new('b', 'BOOLEAN')
        b.operation, b.object, b.solver = 'DIFFERENCE', c, 'EXACT'
        b.material_mode = 'TRANSFER'
        bake(o)
        bpy.data.objects.remove(c)
    # The cut leaves a see-through tunnel; an inner tub closes it.
    tub = []
    for ax in s['axle']:
        bpy.ops.mesh.primitive_cylinder_add(radius=R + .55, depth=s['W'] - 7.5, vertices=20, location=(ax, 0, R + .2), rotation=(math.pi / 2, 0, 0))
        c = bpy.context.object
        c.data.materials.append(M['trim'])
        tub.append(c)
    return o, tub


def greenhouse(s, M):
    r0, r1, f1, f0 = s['house']
    W, zr = s['W'] / 2, s['roof'] + s.get('lift', 0) * .3
    zb = lambda x: lerp_curve(s['top'], x) - .6
    tw = .74 if not s.get('panel') else .88
    # Rings bottom->top; corners slightly bowed.
    base = [(f0, .80), (f0, 0), (f0, -.80), (r0, -.80), (r0, 0), (r0, .80)]
    top = [(f1, tw - .06), (f1, 0), (f1, -tw + .06), (r1, -tw + .06), (r1, 0), (r1, tw - .06)]
    v = [(x, y * W, zb(x)) for x, y in base] + [(x, y * W, zr - .9) for x, y in top]
    v += [(x * .94 + (f1 + r1) / 2 * .06, y * W * .86, zr) for x, y in top]
    f = []
    for k in (0, 6):
        for i in range(6):
            j = (i + 1) % 6
            f.append((k + j, k + i, k + 6 + i, k + 6 + j))
    f.append((17, 16, 15, 14, 13, 12))
    o = obj('house', v, f, M['carpaint'], smooth=False)
    b = o.modifiers.new('b', 'BEVEL')
    b.width, b.segments, b.limit_method, b.angle_limit = .55, 2, 'ANGLE', math.radians(20)
    bake(o)

    P = [Vector(p) for p in v]
    glass = []

    def pane(a, b_, c, d, inset=(.09, .10), split=()):
        """Quad a,b (bottom) c,d (top, above b,a): inset glass just proud of the paint."""
        n = (b_ - a).cross(d - a).normalized()
        cuts = [0, *split, 1]
        for q, (t0, t1) in enumerate(zip(cuts, cuts[1:])):
            g = inset[0] if len(cuts) == 2 else .045
            u0, u1 = t0 + g, t1 - g
            pt = lambda u, w_: (a.lerp(b_, u)).lerp(d.lerp(c, u), w_) + n * .09
            glass.append([pt(u0, inset[1]), pt(u1, inset[1]), pt(u1, 1 - inset[1] * .8), pt(u0, 1 - inset[1] * .8)])
    pane(P[2], P[0], P[6], P[8], (.045, .07))       # windscreen halves
    side = (.52,) if not s.get('panel') else (.80,)
    # left (y+): from front to rear; right (y-): rear to front
    pane(P[0], P[5], P[11], P[6], split=[1 - side[0]])
    pane(P[3], P[2], P[8], P[9], split=side)
    if not s.get('panel'):
        pane(P[5], P[3], P[9], P[11], (.06, .12))
    else:
        glass[:] = [g for i, g in enumerate(glass) if i not in (2, 3)]     # panel van: no rear side glass
    gv = [tuple(p) for q in glass for p in q]
    g = obj('glass', gv, [(i, i + 1, i + 2, i + 3) for i in range(0, len(gv), 4)], M['carglass'], smooth=False)
    return o, g


def patch(bvh, axis, sgn, a0, a1, z0, z1, mat, off=.10, na=8, nz=3):
    """Grid on the hull's side ('y'), nose/tail ('x') or lid ('z') projected inwards."""
    v, f, hit = [], [], True
    for j in range(nz + 1):
        for i in range(na + 1):
            a, z = a0 + (a1 - a0) * i / na, z0 + (z1 - z0) * j / nz
            o = Vector((a, 40 * sgn, z)) if axis == 'y' else Vector((40 * sgn, a, z))
            d = Vector((0, -sgn, 0)) if axis == 'y' else Vector((-sgn, 0, 0))
            p, n, _, _ = bvh.ray_cast(o, d)
            if p is None:
                return None
            v.append(tuple(p - d * off))
    w = na + 1
    for j in range(nz):
        for i in range(na):
            q = (j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i)
            f.append(q if (sgn < 0) == (axis == 'y') else q[::-1])
    return obj('p', v, f, mat)


def text_on(bvh, text, size, sgn, x, z, mat):
    v, f = [], []
    for t in text_faces(text, size):
        n = len(v)
        for u, w in t:
            p, *_ = bvh.ray_cast(Vector((x - sgn * u, 40 * sgn, z + w)), Vector((0, -sgn, 0)))
            v.append((x - sgn * u, (p.y if p else 10 * sgn) + .22 * sgn, z + w))
        f.append((n, n + 1, n + 2))
    return obj('t', v, f, mat, smooth=False)


def box(x0, x1, y0, y1, z0, z1, mat, bevel=.25):
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = obj('box', v, f, mat, smooth=False)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments = bevel, 2
        bake(o)
    return o


PLATES = dict(hatch='191-D-40712', saloon='221-D-9035', suv='241-D-1916', van='162-D-28841', taxi='201-D-7003', sports='241-D-007', garda='232-D-999')


def pipe(a, b, r, mat, n=10):
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    u = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((0, 1, 0))).normalized()
    w = d.cross(u)
    v = [tuple(c + (u * math.cos(2 * math.pi * i / n) + w * math.sin(2 * math.pi * i / n)) * r) for c in (a, b) for i in range(n)]
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    return obj('pipe', v, f, mat)


def end_text(bvh, text, size, sgn, z, mat, off):
    """Lettering on the nose (+1) or tail (-1)."""
    v, f = [], []
    p, *_ = bvh.ray_cast(Vector((40 * sgn, 0, z)), Vector((-sgn, 0, 0)))
    x = (p.x if p else 20 * sgn) + off * sgn
    for t in text_faces(text, size):
        n = len(v)
        v += [(x, sgn * u, z + w) for u, w in t]
        f.append((n, n + 1, n + 2))
    return obj('t', v, f, mat, smooth=False)


def bus(M, wheelme):
    """A double-decker on the 46A, in the old yellow and blue."""
    L, W, H = 92, 23, 41
    y, b, tr, gl = M['bus_y'], M['bus_b'], M['trim'], M['carglass']
    P = [box(-L / 2, L / 2, -W / 2, W / 2, 9, H, y, 1.6), box(-L / 2 + .3, L / 2 - .3, -W / 2 + .1, W / 2 - .1, 2.8, 9.6, b, .5),
         box(-L / 2 - .05, L / 2 + .05, -W / 2 - .05, W / 2 + .05, 22.6, 24.4, b, .3), box(-L / 2 + 2, L / 2 - 2, -W / 2 + 2, W / 2 - 2, H - .4, H + .5, M['livery_w'], .4)]
    for sg in (-1, 1):
        yy = sorted((sg * (W / 2 - .3), sg * (W / 2 + .12)))
        for i in range(6):                                   # windows, two decks
            x0 = -L / 2 + 4 + i * 13.4
            P.append(box(x0, x0 + 12.4, *yy, 26.5, 36.5, gl, .3))
            if not (sg > 0 and i == 5):
                P.append(box(x0, x0 + 12.4, *yy, 12.5, 21.5, gl, .3))
        for ax in (-26, 29):                                 # wheel arches
            P.append(box(ax - 6, ax + 6, *sorted((sg * (W / 2 - 4), sg * (W / 2 + .2))), 1.6, 9.6, tr, .8))
        P.append(box(L / 2 - .6, L / 2 + .3, *sorted((sg * 7.2, sg * 10.6)), 5, 7.4, M['headlight'], .3))
        P.append(box(-L / 2 - .3, -L / 2 + .5, *sorted((sg * 9, sg * 10.8)), 5, 12, M['taillight'], .3))
        P.append(box(L / 2 - 1.5, L / 2 + 2.6, *sorted((sg * 12, sg * 13.6)), 18, 22, tr, .4))
    dy = W / 2                                               # doors on the left, as they are here
    P.append(box(30.5 + 4.8, 44, *sorted((-dy - .25, -dy + .4)), 3.4, 21.5, gl, .3))
    P.append(box(39.5, 39.9, *sorted((-dy - .4, -dy + .4)), 3.4, 21.5, tr, 0))
    P.append(box(L / 2 - .5, L / 2 + .2, -10.2, 10.2, 10.5, 21.8, gl, .5))
    P.append(box(L / 2 - .5, L / 2 + .2, -10.2, 10.2, 27.2, 37, gl, .5))
    P.append(box(-L / 2 - .2, -L / 2 + .5, -9, 9, 27.2, 36, gl, .5))
    P.append(box(L / 2 - .5, L / 2 + .3, -9, 9, 22.4, 26.6, tr, .3))
    flat = lambda t, size, x, y0, z, sgn, mat, side=False: P.append(sign(t, size, x, y0, z, sgn, mat, side))
    flat('46A  AN LÁR', 2.6, L / 2 + .42, 0, 24.5, 1, M['taxisign'])
    flat('46A', 3, -L / 2 - .3, 0, 24.4, -1, M['taxisign'])
    for sg in (-1, 1):
        flat('BUS ÁTHA CLIATH', 3.4, -6, sg * (W / 2 + .16), 10.8, sg, M['bus_b'], True)
    body = join(P, 'bus__body')
    root = bpy.data.objects.new('car_bus', None)
    bpy.context.scene.collection.objects.link(root)
    body.parent = root
    for ax, fr in ((29, 'f'), (-26, 'r')):
        for sg, side in ((1, 'l'), (-1, 'r')):
            w = bpy.data.objects.new(f'bus__wheel_{fr}{side}', wheelme)
            bpy.context.scene.collection.objects.link(w)
            w.location, w.scale = (ax, sg * (W / 2 - 1.2), 4.6), (1.15, 1.3, 1.15)
            w.rotation_euler = (0, 0, 0 if sg > 0 else math.pi)
            w.parent = root


def sign(text, size, x, y, z, sgn, mat, side):
    v, f = [], []
    for t in text_faces(text, size):
        n = len(v)
        v += [(x - sgn * u, y, z + w) if side else (x, y + sgn * u, z + w) for u, w in t]
        f.append((n, n + 1, n + 2))
    return obj('t', v, f, mat, smooth=False)


def wheel(M):
    """Tyre, dish and five spokes, axle along y, outside face towards +y."""
    parts = []
    prof = [(R * .66, 1.25), (R * .93, 1.35), (R, .95), (R, -.95), (R * .93, -1.35), (R * .66, -1.25)]
    n, v, f = 24, [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        v += [(r * math.cos(a), y, r * math.sin(a)) for r, y in prof]
    for i in range(n):
        for j in range(5):
            a, b = i * 6 + j, ((i + 1) % n) * 6 + j
            f.append((a, a + 1, b + 1, b))
    parts.append(obj('t', v, f, M['tyre']))
    for y, s in ((.45, 1), (-.9, -1)):
        ring = [(R * .68 * math.cos(2 * math.pi * i / n), y, R * .68 * math.sin(2 * math.pi * i / n)) for i in range(n)]
        parts.append(obj('d', ring, [tuple(range(n))[::-s]], M['trim'], smooth=False))
    for k in range(10):
        a = 2 * math.pi * (k // 2) / 5 + (.17 if k % 2 else -.17)
        ca, sa = math.cos(a), math.sin(a)
        q = [(.2, -.38), (R * .69, -.24), (R * .69, .24), (.2, .38)]
        front = [(r * ca - t * sa, 1.05, r * sa + t * ca) for r, t in q]
        back = [(x, .45, z) for x, _, z in front]
        vs = front + back
        parts.append(obj('s', vs, [(3, 2, 1, 0), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], M['chrome'], smooth=False))
    rim = []
    for i in range(n):
        a = 2 * math.pi * i / n
        rim += [(R * .70 * math.cos(a), 1.27, R * .70 * math.sin(a)), (R * .60 * math.cos(a), .9, R * .60 * math.sin(a))]
    parts.append(obj('r', rim, [(2 * i, 2 * i + 1, 2 * ((i + 1) % n) + 1, 2 * ((i + 1) % n)) for i in range(n)], M['chrome']))
    return join(parts, 'wheelmesh')


def join(parts, name):
    parts = [p for p in parts if p]
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = o.data.name = name
    return o


def car(name, s, M, wheelme):
    h, tubs = hull(s, M)
    house, glass = greenhouse(s, M)
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    bvh = BVHTree.FromObject(h, dg)
    L, W, lift = s['L'], s['W'] / 2, s.get('lift', 0)
    P = [h, house, glass, *tubs]
    zf, zr = lerp_curve(s['top'], L / 2), lerp_curve(s['top'], -L / 2)
    for sg in (-1, 1):
        lo, hi = sorted((sg * W * .44, sg * W * .80))
        lo2, hi2 = sorted((sg * W * .40, sg * W * .86))
        P.append(patch(bvh, 'x', 1, lo2, hi2, zf - 3.3, zf - 1.1, M['trim'], .07))        # lamp housings
        P.append(patch(bvh, 'x', 1, lo, hi, zf - 2.9, zf - 1.6, M['headlight'], .16))
        P.append(patch(bvh, 'x', 1, lo2, hi2, zf - 1.4, zf - 1.12, M['headlight'], .18))    # running light
        P.append(patch(bvh, 'y', sg, L / 2 - 4.4, L / 2 - 1.6, zf - 2.5, zf - 1.3, M['headlight'], .12, 4, 2))
        P.append(patch(bvh, 'x', -1, lo2, hi2, zr - 4.3, zr - 1.9, M['trim'], .07))
        P.append(patch(bvh, 'x', -1, lo, hi, zr - 2.9, zr - 2.1, M['taillight'], .16))
        P.append(patch(bvh, 'x', -1, lo, hi, zr - 4.0, zr - 3.3, M['taillight'], .16))
        P.append(patch(bvh, 'y', sg, -L / 2 + 1.4, -L / 2 + 4, zr - 3.4, zr - 2.1, M['taillight'], .12, 4, 2))
        lo3, hi3 = sorted((sg * W * .55, sg * W * .75))
        P.append(patch(bvh, 'x', 1, lo3, hi3, 4.7 + lift, 5.4 + lift, M['chrome'], .12, 3, 1))   # fog lamps
        P.append(pipe((-L / 2 - .5, sg * W * .5, 3.3 + lift), (-L / 2 + 3, sg * W * .5, 3.3 + lift), .55, M['chrome']))
        P.append(patch(bvh, 'y', sg, s['axle'][0] + 5.2, s['axle'][1] - 5.2, 5.9 + lift, 6.15 + lift, M['trim'], .07, 10, 1))
        for x in (-6.4, 4.2) if not s.get('panel') else (4, 13.5):          # door seams and handles
            P.append(patch(bvh, 'y', sg, x, x + .22, 4 + lift, lerp_curve(s['top'], x) - 1.6, M['trim'], .04, 1, 6))
        for x in (-4.6, 6) if not s.get('panel') else (5.5,):
            zh = lerp_curve(s['top'], x) - 2.7
            P.append(patch(bvh, 'y', sg, x - 2.3, x, zh, zh + .55, M['chrome'], .28, 2, 1))
        P.append(patch(bvh, 'y', sg, s['axle'][0] + 5.4, s['axle'][1] - 5.4, 3.2 + lift, 4.1 + lift, M['trim'], .16, 8, 1))    # sill
        mx = s['house'][3] - 1.6
        mz = lerp_curve(s['top'], mx) + 1.5
        P.append(box(mx - .7, mx + .8, *sorted((sg * W * .76, sg * W * 1.04)), mz - .75, mz + .75, M['carpaint'], .3))
    P.append(patch(bvh, 'x', 1, -W * .40, W * .40, zf - 3.0, zf - 1.5, M['trim'], .08))          # grille
    P.append(patch(bvh, 'x', 1, -W * .62, W * .62, 4.4 + lift, zf - 3.6, M['trim'], .06))         # intake
    P.append(patch(bvh, 'x', 1, -2.6, 2.6, 4.5 + lift, 5.7 + lift, M['plate'], .30, 2, 1))
    P.append(patch(bvh, 'x', -1, -2.6, 2.6, zr - 4.6, zr - 3.4, M['plate'], .20, 2, 1))
    P.append(patch(bvh, 'x', -1, -W * .7, W * .7, 4.4 + lift, 5.4 + lift, M['trim'], .10))
    plate = PLATES[name]
    P.append(end_text(bvh, plate, 1.25, 1, 5.1 + lift, M['trim'], .42))
    P.append(end_text(bvh, plate, 1.25, -1, zr - 4.0, M['trim'], .32))
    f0, f1 = s['house'][3], s['house'][2]                     # wipers and an aerial
    for y in (-W * .1, W * .42):
        z = lerp_curve(s['top'], f0)
        a = Vector((f0 + .2, y, z - .1))
        b = a.lerp(Vector((f1 + .3, y - W * .34, s['roof'])), .34) + Vector((.25, 0, .15))
        P.append(pipe(a, b, .09, M['trim'], 4))
    if name != 'van':
        P.append(pipe((s['house'][1] + 1, 0, s['roof'] - .1), (s['house'][1] - 1.6, 0, s['roof'] + 2.4), .1, M['trim'], 4))
    root = bpy.data.objects.new('car_' + name, None)
    bpy.context.scene.collection.objects.link(root)
    extra = []
    top = s['roof']
    if name == 'taxi':
        P.append(box(-5.5, -1.5, -5, 5, top - .1, top + 2.3, M['taxisign'], .5))
    if name == 'sports':
        P.append(box(-22.6, -19.6, -W * .84, W * .84, 13.2, 13.7, M['carpaint'], .2))
        for y in (-6, 6):
            P.append(box(-21.6, -20.4, y - .3, y + .3, 9.4, 13.4, M['trim'], 0))
    if name == 'suv':
        for y in (-7, 7):
            P.append(box(-18, 1, y - .35, y + .35, top + .1, top + .9, M['chrome'], .15))
    if name == 'garda':
        for sg in (-1, 1):
            for i in range(10):
                x0 = -21 + i * 4.2
                for j in range(2):
                    m = M['livery_y'] if (i + j) % 2 else M['livery_b']
                    z0 = 6.7 + j * 1.5
                    if not any(abs(x0 + 2.1 - a) < R + 3.0 for a in s['axle']) or z0 > 2 * R:
                        P.append(patch(bvh, 'y', sg, x0, x0 + 4.2, z0, z0 + 1.5, m, .12, 3, 1))
            P.append(text_on(bvh, 'GARDA', 2.6, sg, 0, 5.2, M['livery_b']))
        P.append(box(-4.4, -1.6, -7, 7, top - .1, top + .7, M['trim'], .2))
        for nm, y0, y1 in (('blue', .5, 6.8), ('red', -6.8, -.5)):
            b = box(-4.2, -1.8, y0, y1, top + .6, top + 2, M['bar_' + nm], .4)
            b.name = f'{name}__bar_{nm}'
            extra.append(b)
    body = join(P, f'{name}__body')
    body.parent = root
    for e in extra:
        e.parent = root
    for i, ax in enumerate(reversed(s['axle'])):
        for sg, side in ((1, 'l'), (-1, 'r')):
            w = bpy.data.objects.new(f"{name}__wheel_{'fr'[i]}{side}", wheelme)
            bpy.context.scene.collection.objects.link(w)
            w.location = (ax, sg * (W - 1.7), R)
            w.rotation_euler = (0, 0, 0 if sg > 0 else math.pi)
            w.parent = root
    return root


def build():
    M = mats()
    wo = wheel(M)
    me = wo.data
    bpy.data.objects.remove(wo)
    for name, s in SPECS.items():
        car(name, s, M, me)
    bus(M, me)
    return list(bpy.context.scene.objects)

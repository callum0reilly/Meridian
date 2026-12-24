"""Shared modelling kit: a mesh accumulator, procedural textures, materials.

Everything is authored in GAME coordinates: x east, y south, z up, one unit =
one unit of city.js. Blender is y-north, so the kit flips y (and the winding)
in exactly one place, Mesh.add(). glTF export then lands on three.js as
(x, height, y), which is what index.js already uses.
"""
import math
import bpy
import numpy as np


def srgb(hexstr):
    h = hexstr.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def shade(c, k):
    return tuple(min(1.0, v * k) for v in c)


WHITE = (1, 1, 1)


def carve(pts, uv, col, box):
    """A convex polygon with an axis-aligned box cut out: the convex leftovers."""
    cols = col if isinstance(col, list) else [col] * len(pts)
    poly = [(tuple(p), tuple(u), tuple(c)) for p, u, c in zip(pts, uv or [(0, 0)] * len(pts), cols)]
    out = []
    for k in range(6):
        ax, at, s = k % 3, box[k], 1 if k < 3 else -1       # inside is s * (p - at) > 0
        inn, off = [], []
        for i, a in enumerate(poly):
            b = poly[(i + 1) % len(poly)]
            da, db = s * (a[0][ax] - at), s * (b[0][ax] - at)
            if da >= 0:
                inn.append(a)
            if da <= 0:
                off.append(a)
            if da * db < 0:
                t = da / (da - db)
                mid = tuple(tuple(x + (y - x) * t for x, y in zip(m, n)) for m, n in zip(a, b))
                inn.append(mid)
                off.append(mid)
        if len(off) > 2:
            out.append(off)
        poly = inn
        if len(poly) < 3:
            break
    return [([v[0] for v in q], [v[1] for v in q], [v[2] for v in q]) for q in out]


class Mesh:
    """Faces bucketed by (chunk, material); one Blender object per bucket."""

    def __init__(self, chunk=0):
        self.chunk = chunk          # 0 = no spatial chunking
        self.buckets = {}
        self.carves = []            # (x0, y0, z0, x1, y1, z1) boxes to cut out of everything added
        self.tag = None             # overrides the chunk, so a room can be hidden as one

    def add(self, mat, pts, uv=None, col=WHITE, key=None):
        """One convex polygon, counter-clockwise seen from its front, in game
        space treated as right-handed (x, -y, z)."""
        if self.carves:
            lo = [min(p[k] for p in pts) for k in range(3)]
            hi = [max(p[k] for p in pts) for k in range(3)]
            for b in self.carves:
                if all(hi[k] > b[k] + 1e-6 and lo[k] < b[k + 3] - 1e-6 for k in range(3)):
                    keep, self.carves = self.carves, [c for c in self.carves if c is not b]
                    for q, u, c in carve(pts, uv, col, b):
                        self.add(mat, q, u, c, key)
                    self.carves = keep
                    return
        key = key or self.tag
        if key is None and self.chunk:
            cx = sum(p[0] for p in pts) / len(pts)
            cy = sum(p[1] for p in pts) / len(pts)
            key = (int(cx // self.chunk), int(cy // self.chunk))
        b = self.buckets.setdefault((key, mat), dict(v=[], f=[], uv=[], c=[]))
        n = len(b['v'])
        b['v'].extend((p[0], -p[1], p[2]) for p in pts)
        b['f'].append(tuple(range(n, n + len(pts))))
        b['uv'].extend(uv or [(0, 0)] * len(pts))
        cols = col if isinstance(col, list) else [col] * len(pts)
        b['c'].extend((*c, 1.0) for c in cols)

    # ---- primitives -------------------------------------------------------

    def quad_h(self, mat, x0, y0, x1, y1, z, col=WHITE, s=1 / 32):
        """Horizontal rect facing up, world-scaled UVs."""
        p = [(x0, y1, z), (x1, y1, z), (x1, y0, z), (x0, y0, z)]
        self.add(mat, p, [(a * s, -b * s) for a, b, _ in p], col)

    def wall(self, mat, ax, ay, bx, by, z0, z1, col=WHITE, s=1 / 32, uv=None, u0=0.0):
        """Vertical quad from a to b; the front is on the right of a->b as
        seen on the map (y down), i.e. walk a->b with the building on your left."""
        L = math.hypot(bx - ax, by - ay)
        p = [(ax, ay, z0), (bx, by, z0), (bx, by, z1), (ax, ay, z1)]
        uv = uv or [(u0 * s, z0 * s), ((u0 + L) * s, z0 * s), ((u0 + L) * s, z1 * s), (u0 * s, z1 * s)]
        self.add(mat, p, uv, col)

    def box(self, mat, x0, y0, z0, x1, y1, z1, col=WHITE, s=1 / 32, bottom=False, top=True, topmat=None):
        self.wall(mat, x0, y1, x1, y1, z0, z1, col, s)      # south
        self.wall(mat, x1, y1, x1, y0, z0, z1, col, s)      # east
        self.wall(mat, x1, y0, x0, y0, z0, z1, col, s)      # north
        self.wall(mat, x0, y0, x0, y1, z0, z1, col, s)      # west
        if top:
            self.quad_h(topmat or mat, x0, y0, x1, y1, z1, col, s)
        if bottom:
            p = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)]
            self.add(mat, p, [(a * s, b * s) for a, b, _ in p], col)

    def cyl(self, mat, x, y, z0, z1, r0, r1=None, n=12, col=WHITE, cap=True, s=1 / 32):
        r1 = r0 if r1 is None else r1
        ring = [(math.cos(-2 * math.pi * i / n), math.sin(-2 * math.pi * i / n)) for i in range(n)]
        for i in range(n):
            a, b = ring[i], ring[(i + 1) % n]
            u = 2 * math.pi * r0 * s / n
            pts = [(x + a[0] * r0, y + a[1] * r0, z0), (x + b[0] * r0, y + b[1] * r0, z0),
                   (x + b[0] * r1, y + b[1] * r1, z1), (x + a[0] * r1, y + a[1] * r1, z1)]
            self.add(mat, pts, [(i * u, z0 * s), ((i + 1) * u, z0 * s), ((i + 1) * u, z1 * s), (i * u, z1 * s)], col)
        if cap and r1 > 0.05:
            self.add(mat, [(x + c * r1, y + q * r1, z1) for c, q in ring],
                     [(c * r1 * s, q * r1 * s) for c, q in ring], col)

    def dome(self, mat, x, y, z, r, h, n=20, rows=7, col=WHITE):
        for j in range(rows):
            a0, a1 = j / rows * math.pi / 2, (j + 1) / rows * math.pi / 2
            r0, z0, r1, z1 = math.cos(a0) * r, z + math.sin(a0) * h, math.cos(a1) * r, z + math.sin(a1) * h
            self.cyl(mat, x, y, z0, z1, r0, max(r1, 0.01), n, col, cap=False)

    def gable(self, wallmat, roofmat, x0, y0, x1, y1, z, rise, along='x', col=WHITE, roofcol=WHITE, over=1.5):
        """Pitched roof over a rect with its ridge along x or y."""
        s = 1 / 32
        if along == 'x':
            m = (y0 + y1) / 2
            a, b, c, d = (x0, y1 + over, z), (x1, y1 + over, z), (x1, m, z + rise), (x0, m, z + rise)
            e, f = (x1, y0 - over, z), (x0, y0 - over, z)
            L, S = x1 - x0, math.hypot((y1 - y0) / 2, rise)
            uv = [(0, 0), (L * s, 0), (L * s, S * s), (0, S * s)]
            self.add(roofmat, [a, b, c, d], uv, roofcol)
            self.add(roofmat, [e, f, d, c], uv, roofcol)
            self.add(wallmat, [(x1, y1, z), (x1, y0, z), c], [(0, 0), ((y1 - y0) * s, 0), ((y1 - y0) * s / 2, rise * s)], col)
            self.add(wallmat, [(x0, y0, z), (x0, y1, z), d], [(0, 0), ((y1 - y0) * s, 0), ((y1 - y0) * s / 2, rise * s)], col)
        else:
            m = (x0 + x1) / 2
            a, b, c, d = (x1 + over, y1, z), (x1 + over, y0, z), (m, y0, z + rise), (m, y1, z + rise)
            e, f = (x0 - over, y0, z), (x0 - over, y1, z)
            L, S = y1 - y0, math.hypot((x1 - x0) / 2, rise)
            uv = [(0, 0), (L * s, 0), (L * s, S * s), (0, S * s)]
            self.add(roofmat, [a, b, c, d], uv, roofcol)
            self.add(roofmat, [e, f, d, c], uv, roofcol)
            self.add(wallmat, [(x0, y1, z), (x1, y1, z), d], [(0, 0), ((x1 - x0) * s, 0), ((x1 - x0) * s / 2, rise * s)], col)
            self.add(wallmat, [(x1, y0, z), (x0, y0, z), c], [(0, 0), ((x1 - x0) * s, 0), ((x1 - x0) * s / 2, rise * s)], col)

    # ---- output -----------------------------------------------------------

    def build(self, prefix, mats, smooth=()):
        objs = []
        for (key, mat), b in sorted(self.buckets.items(), key=lambda kv: str(kv[0])):
            tag = '' if key is None else '_' + '_'.join(str(k) for k in (key if isinstance(key, tuple) else (key,)))
            me = bpy.data.meshes.new(f'{prefix}{tag}_{mat}')
            me.from_pydata(b['v'], [], b['f'])
            uvl = me.uv_layers.new(name='UVMap')
            uvl.data.foreach_set('uv', np.asarray(b['uv'], dtype=np.float32).ravel())
            ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
            ca.data.foreach_set('color', np.asarray(b['c'], dtype=np.float32).ravel())
            me.materials.append(mats[mat])
            if mat in smooth:
                me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
            me.update()
            ob = bpy.data.objects.new(me.name, me)
            bpy.context.scene.collection.objects.link(ob)
            objs.append(ob)
        return objs


# ---- text ------------------------------------------------------------------

_fonts = {}


def text_faces(text, size, font=None):
    """Tessellated lettering centred on the origin: list of (u, v) triangles."""
    cu = bpy.data.curves.new('t', 'FONT')
    if font:
        if font not in _fonts:
            try:
                _fonts[font] = bpy.data.fonts.load(font)
            except RuntimeError:
                _fonts[font] = None     # fall back to Blender's built-in face
        if _fonts[font]:
            cu.font = _fonts[font]
    cu.body, cu.size = text, size
    cu.align_x, cu.align_y = 'CENTER', 'CENTER'
    cu.resolution_u = 2
    ob = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = ob.evaluated_get(dg).to_mesh()
    me.calc_loop_triangles()
    tris = []
    for t in me.loop_triangles:
        p = [tuple(me.vertices[i].co[:2]) for i in t.vertices]
        a = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1])
        tris.append(p if a > 0 else p[::-1])
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    return tris


def put_text(m, mat, text, cx, cy, z, dirx, diry, size, col=WHITE, font=None, maxw=None):
    """Lettering on a wall running in direction (dirx, diry), same handedness
    as Mesh.wall: the reader stands on the right of the direction."""
    tris = text_faces(text, size, font)
    if not tris:
        return
    k = 1.0
    if maxw:
        w = max(p[0] for t in tris for p in t) - min(p[0] for t in tris for p in t)
        k = min(1.0, maxw / w)
    for t in tris:
        m.add(mat, [(cx + dirx * u * k, cy + diry * u * k, z + v * k) for u, v in t], None, col)


# ---- textures --------------------------------------------------------------

def noise(n, cells, seed, octaves=4):
    """Tileable value noise in 0..1."""
    rng = np.random.default_rng(seed)
    out, amp, tot = np.zeros((n, n)), 1.0, 0.0
    for o in range(octaves):
        c = cells * 2 ** o
        if c > n:
            break
        g = rng.random((c, c))
        t = np.arange(n) * c / n
        i = t.astype(int)
        f = t - i
        f = f * f * (3 - 2 * f)
        j = (i + 1) % c
        fx, fy = f[None, :], f[:, None]
        out += amp * ((g[np.ix_(i, i)] * (1 - fx) + g[np.ix_(i, j)] * fx) * (1 - fy)
                      + (g[np.ix_(j, i)] * (1 - fx) + g[np.ix_(j, j)] * fx) * fy)
        tot += amp
        amp *= 0.5
    return out / tot


def normal_from_height(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.dstack([-dx, -dy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 0.5 + 0.5


def blocks_pattern(n, rows, cols, joint, seed, offset=0.5):
    """Running-bond layout. Returns (per-block random, joint mask 0..1)."""
    rng = np.random.default_rng(seed)
    r = rng.random((rows, cols))
    y, x = np.mgrid[0:n, 0:n] / n
    row = (y * rows).astype(int)
    xs = x * cols + (row % 2) * offset
    col = xs.astype(int) % cols
    fy, fx = (y * rows) % 1, xs % 1
    ey = np.minimum(fy, 1 - fy) / rows * n
    ex = np.minimum(fx, 1 - fx) / cols * n
    return r[row, col], np.clip(np.minimum(ex, ey) / joint, 0, 1)


def image(name, rgb, colorspace='sRGB'):
    n, w = rgb.shape[:2]
    a = np.ones((n, w, 4), dtype=np.float32)
    a[..., :rgb.shape[2]] = np.clip(rgb, 0, 1)
    img = bpy.data.images.new(name, w, n, alpha=rgb.shape[2] == 4)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(a.ravel())
    img.pack()
    return img


def grey(v):
    return np.dstack([v, v, v])


def material(name, color=(1, 1, 1), rough=0.8, metal=0.0, tex=None, nrm=None, nstr=1.0,
             emit=None, emit_tex=None, emit_str=1.0, vcol=True, alpha=False, double=False, clear=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not double
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal

    def teximg(img):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        return t

    src = None
    if tex:
        t = teximg(tex)
        src = t.outputs['Color']
        if alpha:
            nt.links.new(t.outputs['Alpha'], bsdf.inputs['Alpha'])
    if vcol:
        vc = nt.nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Col'
        if src:
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
            mix.inputs[0].default_value = 1
            nt.links.new(src, mix.inputs[6])
            nt.links.new(vc.outputs['Color'], mix.inputs[7])
            src = mix.outputs[2]
        else:
            src = vc.outputs['Color']
    if src:
        nt.links.new(src, bsdf.inputs['Base Color'])
    if nrm:
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = nstr
        nt.links.new(teximg(nrm).outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if clear is not None:
        bsdf.inputs['Alpha'].default_value = clear
        m.surface_render_method = 'BLENDED'
    if emit or emit_tex:
        bsdf.inputs['Emission Strength'].default_value = emit_str
        if emit_tex:
            nt.links.new(teximg(emit_tex).outputs['Color'], bsdf.inputs['Emission Color'])
        else:
            bsdf.inputs['Emission Color'].default_value = (*emit, 1)
    return m


def export(path, objects=None, draco=True):
    if objects is not None:
        bpy.ops.object.select_all(action='DESELECT')
        for o in objects:
            o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=objects is not None,
        export_apply=True, export_yup=True, export_animations=False,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False,
        export_image_format='JPEG', export_image_quality=86,
        export_draco_mesh_compression_enable=draco, export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16, export_draco_texcoord_quantization=14,
        export_draco_normal_quantization=10,
    )

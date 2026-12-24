"""Builds /Game/Art and /Game/Dublin from the Blender exports.

Run by unreal/build.sh through Unreal's Python commandlet; $GTA_ASSETS is the
folder tools/gta/build_assets.py --unreal wrote. Safe to re-run: it replaces
what it made last time.
"""
import os
import unreal

SRC = os.environ['GTA_ASSETS']
ART = '/Game/Art'
LIB, MEL = unreal.EditorAssetLibrary, unreal.MaterialEditingLibrary
TOOLS = unreal.AssetToolsHelpers.get_asset_tools()
UNIT = 0.085                    # one city.js unit is 8.5cm; the meshes arrive at 1m


def bring(filename, dest):
    t = unreal.AssetImportTask()
    t.filename, t.destination_path = os.path.join(SRC, filename), dest
    t.automated = t.save = t.replace_existing = True
    TOOLS.import_asset_tasks([t])


for f in ('city.glb', 'cars.glb', 'people.glb', 'ripple_n.png'):
    bring(f, ART)
ripple = LIB.load_asset(f'{ART}/ripple_n')
ripple.set_editor_property('compression_settings', unreal.TextureCompressionSettings.TC_NORMALMAP)
ripple.set_editor_property('srgb', False)
LIB.save_loaded_asset(ripple)

# ---- one knob for the whole city: Night, 0 noon to 1 midnight --------------

mpc_path = f'{ART}/MPC_Dublin'
mpc = LIB.load_asset(mpc_path) if LIB.does_asset_exist(mpc_path) else \
    TOOLS.create_asset('MPC_Dublin', ART, unreal.MaterialParameterCollection, unreal.MaterialParameterCollectionFactoryNew())
night = unreal.CollectionScalarParameter()
night.set_editor_property('parameter_name', 'Night')
night.set_editor_property('default_value', 0.0)
mpc.set_editor_property('scalar_parameters', [night])
LIB.save_loaded_asset(mpc)

# ---- materials ---------------------------------------------------------------

MP = unreal.MaterialProperty


class Mat:
    def __init__(self, name):
        path = f'{ART}/M/{name}'
        if LIB.does_asset_exist(path):
            LIB.delete_asset(path)
        self.m = TOOLS.create_asset(name, f'{ART}/M', unreal.Material, unreal.MaterialFactoryNew())

    def ex(self, cls, **kw):
        e = MEL.create_material_expression(self.m, getattr(unreal, 'MaterialExpression' + cls))
        for k, v in kw.items():
            e.set_editor_property(k, v)
        return e

    def const(self, v):
        return self.ex('Constant', r=v)

    def rgb(self, c):
        return self.ex('Constant3Vector', constant=unreal.LinearColor(*c))

    def tex(self, name, normal=False, uv=None):
        t = self.ex('TextureSample', texture=LIB.load_asset(name),
                    sampler_type=unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL if normal else unreal.MaterialSamplerType.SAMPLERTYPE_COLOR)
        if uv:
            MEL.connect_material_expressions(uv, '', t, 'UVs')
        return t

    def op(self, cls, a, b, ao='', bo=''):
        e = self.ex(cls)
        MEL.connect_material_expressions(a, ao, e, 'A')
        MEL.connect_material_expressions(b, bo, e, 'B')
        return e

    def night(self, lo, hi):
        """lo by day, hi by night."""
        n = self.ex('CollectionParameter', collection=mpc, parameter_name='Night')
        e = self.ex('LinearInterpolate', const_a=lo, const_b=hi)
        MEL.connect_material_expressions(n, '', e, 'Alpha')
        return e

    def out(self, prop, e, o=''):
        MEL.connect_material_property(e, o, prop)

    def done(self):
        MEL.recompile_material(self.m)
        LIB.save_loaded_asset(self.m)
        return self.m


def surface(name, rough, metal=0.0, tex=None, nrm=None, tint=None, vcol=False, color=None, emit=None, etex=None, day=0.0, dark=0.0, leaf=False):
    k = Mat(name)
    base = None
    if tex:
        t = k.tex(tex)
        base = t
        if leaf:
            k.m.set_editor_property('blend_mode', unreal.BlendMode.BLEND_MASKED)
            k.m.set_editor_property('two_sided', True)
            k.m.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_TWO_SIDED_FOLIAGE)
            k.out(MP.MP_OPACITY_MASK, t, 'A')
    if vcol:
        v = k.ex('VertexColor')
        base = k.op('Multiply', base, v) if base else v
    if color:
        c = k.rgb(color)
        base = k.op('Multiply', base, c) if base else c
    if tint:
        base = k.ex('VectorParameter', parameter_name='Tint', default_value=unreal.LinearColor(*tint))
    k.out(MP.MP_BASE_COLOR, base)
    if leaf:
        k.out(MP.MP_SUBSURFACE_COLOR, k.op('Multiply', base, k.const(0.5)))
    if nrm:
        k.out(MP.MP_NORMAL, k.tex(nrm, True))
    k.out(MP.MP_ROUGHNESS, k.const(rough))
    k.out(MP.MP_METALLIC, k.const(metal))
    if emit or etex:
        e = k.tex(etex) if etex else k.rgb(emit)
        k.out(MP.MP_EMISSIVE_COLOR, k.op('Multiply', e, k.night(day, dark)))
    return k.done()


T = lambda n: f'{ART}/city/Textures/{n}'
M = {}
for n, r in dict(brick=.88, ashlar=.8, render=.8, tarmac=.86, paving=.8, setts=.7, slate=.62).items():
    M[n] = surface(n, r, tex=T(n), nrm=T(n + '_n'), vcol=True)
M['grass'] = surface('grass', .95, tex=T('grass'), vcol=True)
M['window'] = surface('window', .1, tex=T('windows'), vcol=True, etex=T('windows_e'), day=.02, dark=2.2)
M['leaves'] = surface('leaves', .8, tex=T('leaf'), vcol=True, leaf=True)
for n, r, m in (('paint', .45, 0), ('marking', .7, 0), ('steel', .2, 1), ('copper', .6, 0), ('gold', .3, .9), ('bark', .95, 0), ('hills', 1, 0)):
    M[n] = surface(n, r, m, vcol=True)
M['lamp'] = surface('lamp', .4, color=(1, .8, .5), emit=(1, .62, .28), day=.05, dark=14)
M['neon'] = surface('neon', .4, color=(.8, .05, .04), emit=(1, .08, .05), day=1, dark=9)
M['bluelamp'] = surface('bluelamp', .3, color=(.05, .15, .9), emit=(.05, .2, 1), day=.6, dark=12)

w = Mat('water')
nodes = []
for speed, scale in (((.011, .007), 2.2), ((-.008, .012), 5.1)):
    p = w.ex('Panner', speed_x=speed[0], speed_y=speed[1])
    MEL.connect_material_expressions(w.ex('TextureCoordinate', u_tiling=scale, v_tiling=scale), '', p, 'Coordinate')
    nodes.append(w.tex(f'{ART}/ripple_n', True, p))
flat = w.op('Multiply', w.op('Add', *nodes), w.rgb((.18, .18, .5)))
w.out(MP.MP_NORMAL, flat)
w.out(MP.MP_BASE_COLOR, w.rgb((.012, .035, .03)))
w.out(MP.MP_ROUGHNESS, w.const(.07))
w.out(MP.MP_SPECULAR, w.const(.6))
M['water'] = w.done()

# Vehicles and people. Anything the game recolours has a Tint parameter.
M['carpaint'] = surface('carpaint', .22, .3, tint=(.6, .6, .62, 1))
M['carglass'] = surface('carglass', .03, 0, color=(.01, .015, .02))
M['trim'] = surface('trim', .55, 0, color=(.018, .019, .021))
M['chrome'] = surface('chrome', .18, 1, color=(.75, .76, .78))
M['tyre'] = surface('tyre', .92, 0, color=(.014, .014, .015))
M['plate'] = surface('plate', .5, 0, color=(.85, .86, .84))
M['headlight'] = surface('headlight', .1, 0, color=(.9, .92, 1), emit=(1, .88, .68), day=.3, dark=30)
M['taillight'] = surface('taillight', .2, 0, color=(.45, .01, .01), emit=(1, .01, .01), day=.1, dark=5)
M['brakelight'] = surface('brakelight', .2, 0, color=(.45, .01, .01), emit=(1, .01, .01), day=9, dark=20)
M['livery_y'] = surface('livery_y', .35, 0, color=(.8, .87, .02))
M['livery_b'] = surface('livery_b', .35, 0, color=(.006, .04, .38))
M['bar_blue'] = surface('bar_blue', .15, 0, color=(.02, .1, 1), emit=(.03, .15, 1), day=25, dark=60)
M['bar_red'] = surface('bar_red', .15, 0, color=(1, .03, .03), emit=(1, .03, .02), day=25, dark=60)
M['taxisign'] = surface('taxisign', .4, 0, color=(.93, .76, .2), emit=(1, .7, .2), day=.2, dark=5)
surface('husk', .95, .2, color=(.012, .011, .01))
for n, r in dict(top=.9, legs=.92, skin=.55, hair=.7, accent=.8).items():
    M[n] = surface(n, r, tint=(.5, .5, .5, 1))
M['inner'] = surface('inner', .9, color=(.75, .74, .7))
M['shoe'] = surface('shoe', .5, color=(.02, .02, .02))
M['gun'] = surface('gun', .35, .8, color=(.03, .03, .035))


def unlit(name, additive):
    """Instanced puffs: per-instance RGB + alpha, soft at the silhouette."""
    k = Mat(name)
    k.m.set_editor_property('blend_mode', unreal.BlendMode.BLEND_ADDITIVE if additive else unreal.BlendMode.BLEND_TRANSLUCENT)
    k.m.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
    k.m.set_editor_property('used_with_instanced_static_meshes', True)
    f = k.ex('Fresnel', exponent=1.0, base_reflect_fraction=0.0)
    soft = k.ex('Power', const_exponent=2.4)
    inv = k.ex('OneMinus')
    MEL.connect_material_expressions(f, '', inv, '')
    MEL.connect_material_expressions(inv, '', soft, 'Base')
    c = [k.ex('PerInstanceCustomData', data_index=i, const_default_value=1.0) for i in range(4)]
    rg = k.op('AppendVector', c[0], c[1])
    rgb = k.op('AppendVector', rg, c[2])
    a = k.op('Multiply', soft, c[3])
    k.out(MP.MP_EMISSIVE_COLOR, k.op('Multiply', rgb, a) if additive else rgb)
    k.out(MP.MP_OPACITY, a)
    return k.done()


unlit('fire', True)
unlit('smoke', False)
g = Mat('marker')
g.m.set_editor_property('blend_mode', unreal.BlendMode.BLEND_ADDITIVE)
g.m.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT)
g.m.set_editor_property('two_sided', True)
uv = g.ex('TextureCoordinate')
mask = g.ex('ComponentMask', r=False, g=True, b=False, a=False)
MEL.connect_material_expressions(uv, '', mask, '')
g.out(MP.MP_EMISSIVE_COLOR, g.op('Multiply', g.rgb((3.0, 1.5, .12)), g.op('Multiply', mask, g.const(.4))))
g.done()
s = Mat('skid')
s.m.set_editor_property('blend_mode', unreal.BlendMode.BLEND_TRANSLUCENT)
s.m.set_editor_property('used_with_instanced_static_meshes', True)
s.out(MP.MP_BASE_COLOR, s.rgb((.004, .004, .004)))
s.out(MP.MP_OPACITY, s.const(.35))
s.done()

# ---- dress the meshes ----------------------------------------------------------

meshes = {}
missing = set()
for part in ('city', 'cars', 'people'):
    for path in LIB.list_assets(f'{ART}/{part}/StaticMeshes'):
        mesh = LIB.load_asset(path)
        if not isinstance(mesh, unreal.StaticMesh):
            continue
        for i, slot in enumerate(mesh.static_materials):
            n = str(slot.material_slot_name)
            if n in M:
                mesh.set_material(i, M[n])
            else:
                missing.add(n)
        LIB.save_loaded_asset(mesh)
        meshes.setdefault(part, []).append(mesh)

# ---- the level --------------------------------------------------------------------

EL = unreal.EditorLoadingAndSavingUtils
EL.new_blank_map(False)
actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
V, R = unreal.Vector, unreal.Rotator
for mesh in meshes['city']:
    a = actors.spawn_actor_from_object(mesh, V(0, 0, 0), R(0, 0, 0))
    a.set_actor_scale3d(V(UNIT, UNIT, UNIT))
    a.set_actor_label(mesh.get_name())
    a.set_folder_path('City')
    c = a.static_mesh_component
    c.set_collision_enabled(unreal.CollisionEnabled.NO_COLLISION)   # DublinSim owns collision
    n = mesh.get_name()
    if n.endswith(('water', 'hills', 'marking')):
        c.set_editor_property('cast_shadow', False)

sun = actors.spawn_actor_from_class(unreal.DirectionalLight, V(0, 0, 5000), R(0, -45, 40))
sun.set_actor_label('Sun')
sl = sun.light_component
sl.set_mobility(unreal.ComponentMobility.MOVABLE)
sl.set_editor_property('atmosphere_sun_light', True)
sl.set_intensity(8.0)
actors.spawn_actor_from_class(unreal.SkyAtmosphere, V(0, 0, 0))
sky = actors.spawn_actor_from_class(unreal.SkyLight, V(0, 0, 3000))
sky.light_component.set_mobility(unreal.ComponentMobility.MOVABLE)
sky.light_component.set_editor_property('real_time_capture', True)
actors.spawn_actor_from_class(unreal.VolumetricCloud, V(0, 0, 0))
fog = actors.spawn_actor_from_class(unreal.ExponentialHeightFog, V(0, 0, 0))
fog.component.set_editor_property('fog_density', 0.012)
fog.component.set_editor_property('fog_height_falloff', 0.08)
pp = actors.spawn_actor_from_class(unreal.PostProcessVolume, V(0, 0, 0))
pp.set_editor_property('unbound', True)
ps = pp.get_editor_property('settings')
for k, v in dict(auto_exposure_min_brightness=-1.5, auto_exposure_max_brightness=12.0, auto_exposure_bias=0.3, bloom_intensity=0.5,
                 motion_blur_amount=0.25, vignette_intensity=0.35).items():
    ps.set_editor_property('override_' + k, True)
    ps.set_editor_property(k, v)
pp.set_editor_property('settings', ps)
actors.spawn_actor_from_class(unreal.PlayerStart, V(1706 * UNIT * 100, 681 * UNIT * 100, 200))
ok = EL.save_map(unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world(), '/Game/Dublin')

with open(os.path.join(SRC, 'import.txt'), 'w') as f:
    f.write(f"meshes {dict((k, len(v)) for k, v in meshes.items())}\nmaterials {len(M)}\nunmatched slots {sorted(missing)}\nmap saved {ok}\n")

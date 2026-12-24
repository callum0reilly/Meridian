"""Builds every GTA: Dublin model. Run through tools/gta/build.sh, or:

  Blender -b --factory-startup --python tools/gta/build_assets.py -- <city.json> <outdir> [--unreal] [--only city,cars,people,props]
"""
import json
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit                      # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
cityjson, outdir = args[0], args[1]
unreal = '--unreal' in args     # uncompressed, for Unreal's importer
only = args[args.index('--only') + 1].split(',') if '--only' in args else ['city', 'cars', 'people', 'props']
os.makedirs(outdir, exist_ok=True)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.view_settings.view_transform = 'Standard'
    kit._fonts.clear()


def finish(name, objs):
    path = os.path.join(outdir, name + '.glb')
    kit.export(path, objs, draco=not unreal)
    tris = sum(len(p.vertices) - 2 for o in bpy.context.scene.objects if o.type == 'MESH' for p in o.data.polygons)
    print(f'ASSET {name}: {len(bpy.context.scene.objects)} objects, {tris} tris, {os.path.getsize(path) / 1e6:.2f} MB')
    if '--blend' in args:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(outdir, name + '.blend'))


if 'city' in only:
    import city_art
    fresh()
    objs, _ = city_art.build(json.load(open(cityjson)))
    finish('city', objs)
    lamps = [[round(x, 1), round(y, 1), z] for x, y, z in city_art.LAMPS]
    json.dump({'lamps': lamps, 'props': {k: [[round(x, 1), round(y, 1), round(a, 3)] for x, y, a in v] for k, v in city_art.PROPS.items()}}, open(os.path.join(outdir, 'city.json'), 'w'), separators=(',', ':'))
if 'cars' in only:
    import car_art
    fresh()
    finish('cars', car_art.build())
if 'people' in only:
    import people_art
    fresh()
    finish('people', people_art.build())
if 'props' in only:
    import prop_art
    fresh()
    finish('props', prop_art.build())
if unreal:
    # The Liffey's ripples; the browser edition draws its own.
    import numpy as np
    fresh()
    n = 256
    y, x = np.mgrid[0:n, 0:n] * 2 * np.pi / n
    h = sum(k * np.sin(a * x + b * y + a) for a, b, k in ((3, 1, .9), (1, 4, .8), (5, -3, .5), (7, 6, .35), (-9, 5, .28), (13, 11, .18), (17, -12, .14)))
    img = kit.image('ripple_n', kit.normal_from_height(h, 2.0), 'Non-Color')
    img.filepath_raw, img.file_format = os.path.join(outdir, 'ripple_n.png'), 'PNG'
    img.save()

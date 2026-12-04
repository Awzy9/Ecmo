"""Studio preview renders of the exported GLB parts (headless Blender). Output: docs/screenshots/parts/<name>.png
Run: blender -b -P tools/blender/render_previews.py [-- part1 part2]"""
import bpy, math, os, sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
MODELS = os.path.join(ROOT, 'public', 'models'); OUT = os.path.join(ROOT, 'docs', 'screenshots', 'parts'); os.makedirs(OUT, exist_ok=True)
DEFAULT = ['pump_cover', 'impeller', 'oxy_shell', 'oxy_cap_top', 'console_body']
# (azimuth deg, elevation deg) — glTF import puts Y-up models Z-up in Blender
VIEWS = {'pump_cover': (35, 25), 'impeller': (35, 40), 'oxy_shell': (30, 15), 'oxy_cap_top': (35, 25), 'console_body': (-35, 20)}

def render(part):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, part + '.glb'))
    objs = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
    lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c); lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    ctr = (lo + hi) / 2; size = max(hi - lo)
    # backdrop floor + world
    bpy.ops.mesh.primitive_plane_add(size=size * 12, location=(ctr.x, ctr.y, lo.z - 0.001))
    fl = bpy.context.active_object; m = bpy.data.materials.new('floor'); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = (0.62, 0.66, 0.7, 1); b.inputs['Roughness'].default_value = 0.35
    fl.data.materials.append(m)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.78, 0.82, 0.86, 1); bg.inputs['Strength'].default_value = 0.35; bpy.context.scene.world = w
    for name, loc, e, sz in (('key', (1.2, -1.4, 1.6), 900, 1.6), ('rim', (-1.6, 1.2, 1.0), 500, 1.2), ('fill', (-1.2, -1.2, 0.5), 250, 2.0)):
        bpy.ops.object.light_add(type='AREA', location=ctr + Vector(loc) * size * 1.6); l = bpy.context.active_object
        dist = (l.location - ctr).length; l.data.energy = e / 900 * 9 * dist * dist; l.data.size = sz * size
        d = ctr - l.location; l.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    az, el = (math.radians(a) for a in VIEWS.get(part, (35, 25)))
    bpy.ops.object.camera_add(location=ctr + Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * size * 2.4)
    cam = bpy.context.active_object; cam.data.lens = 70; cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.camera = cam
    sc = bpy.context.scene; sc.render.resolution_x = sc.render.resolution_y = 720
    for eng in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE', 'CYCLES'):
        try: sc.render.engine = eng; break
        except TypeError: continue
    if sc.render.engine == 'CYCLES': sc.cycles.samples = 48
    sc.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
    sc.render.filepath = os.path.join(OUT, part + '.png'); bpy.ops.render.render(write_still=True); print('rendered', part, sc.render.engine)

if __name__ == '__main__':
    only = [a for a in sys.argv if a in DEFAULT + ['oxy_cap_bottom']]
    for p in only or DEFAULT: render(p)

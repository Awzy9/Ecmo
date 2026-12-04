"""Blender stage of the Forma -> Blender -> GLB pipeline.
Run (after tools/blender/build_assets.py):  blender -b -P tools/blender/refine_forma.py
Imports the precision meshes exported by Forma (tools/forma/out_<part>.glb, metres, Z-up), then in Blender:
  * welds, bevels hard edges (catches light like real moulded plastic), auto-smooths normals
  * assigns named PBR materials (names are mapped to app materials by src/scene/materials.tsx MAT_KEY)
  * adds secondary detail Forma does not model (screw heads, rubber feet, hose-barb ribs, fibre-ring grooves)
  * builds oxy_cap_bottom as the Z-mirror of oxy_cap_top
  * exports GLB (Y-up) into public/models, same file names the app already loads.
Interfaces (origins, axes, radii) match the parts they replace, so Machine.tsx placement/animation is unchanged."""
import bpy, bmesh, math, os, sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FORMA = os.path.join(ROOT, 'tools', 'forma')
OUT = os.path.join(ROOT, 'public', 'models')
os.makedirs(OUT, exist_ok=True)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def pbr(name, color, rough=0.5, metal=0.0, alpha=1.0, trans=0.0, ior=1.45, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Alpha'].default_value = alpha; b.inputs['IOR'].default_value = ior
    for k, v in (('Transmission Weight', trans), ('Coat Weight', coat)):
        if k in b.inputs: b.inputs[k].default_value = v
    return m

MATS = {}
def mat(name):
    if name not in MATS:
        MATS[name] = {
            'clear': lambda: pbr('clear', (0.92, 0.97, 1.0), 0.04, 0, 0.35, 0.9, 1.49),
            'clear_dense': lambda: pbr('clear_dense', (0.86, 0.91, 0.94), 0.1, 0, 0.55, 0.8, 1.49),
            'body': lambda: pbr('body', (0.9, 0.92, 0.93), 0.4, 0, 1, 0, 1.45, 0.4),
            'body_dark': lambda: pbr('body_dark', (0.15, 0.17, 0.19), 0.48, 0, 1, 0, 1.45, 0.25),
            'impeller': lambda: pbr('impeller', (0.93, 0.95, 0.96), 0.28, 0, 1, 0, 1.45, 0.4),
            'steel': lambda: pbr('steel', (0.7, 0.72, 0.75), 0.3, 1),
            'steel_dark': lambda: pbr('steel_dark', (0.3, 0.32, 0.35), 0.42, 1),
            'rubber': lambda: pbr('rubber', (0.07, 0.075, 0.08), 0.88),
            'led': lambda: pbr('led', (0.07, 0.07, 0.07), 0.4),
            'accent': lambda: pbr('accent', (0.16, 0.5, 0.64), 0.38, 0, 1, 0, 1.45, 0.6),
        }[name]()
    return MATS[name]

def import_forma(part):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(FORMA, f'out_{part}.glb'))
    objs = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
    for o in bpy.data.objects:  # drop empties / parents introduced by the importer, keep world transforms
        if o.type == 'EMPTY': pass
    for o in objs:
        o.parent = None
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o

def set_mat(o, name):
    o.data.materials.clear(); o.data.materials.append(mat(name))

def weld_bevel_smooth(o, bevel=0.0004, segs=2, angle=35, weld=1e-5):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free()
    if bevel > 0:
        md = o.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = segs; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(angle)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=md.name)
    for p in o.data.polygons: p.use_smooth = True
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    try: bpy.ops.object.shade_auto_smooth(angle=math.radians(angle))
    except Exception as e: print('autosmooth', e)
    o.select_set(False)

def cyl(name, r, h, m, loc, rot=(0, 0, 0), segs=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=segs, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; set_mat(o, m)
    for p in o.data.polygons: p.use_smooth = True
    return o

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = name
    o.data.name = name
    return o

AO_PARTS = set()                 # parts that get baked per-vertex AO (cheap secondary assets)
AO_TEX_PARTS = {'console_body': 1024, 'oxy_cap_top': 512, 'oxy_cap_bottom': 512}  # hero parts: UV-unwrapped AO texture -> public/models/ao/<part>_ao.png (decision: ChatGPT consult, 'B')
AO_FLIP = set()   # parts whose recalculated normals point inward (none confirmed)
AO_DIR = os.path.join(OUT, 'ao')

def bake_texture_ao(o, name, size=1024, samples=48):
    """Smart-UV unwrap the part and bake LOCAL ambient occlusion (the part alone: no shadows from detachable neighbours, so
    exploded/cutaway views stay correct) with Cycles into a greyscale PNG. The PNG is applied as aoMap at runtime (Glb.tsx AO_TEX)."""
    os.makedirs(AO_DIR, exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    for u in list(o.data.uv_layers): o.data.uv_layers.remove(u)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=(name in AO_FLIP))   # mirrored parts can have inverted faces -> all-black AO
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    img = bpy.data.images.new(name + '_ao', size, size, alpha=False); img.colorspace_settings.name = 'Non-Color'
    for m in o.data.materials:
        m.use_nodes = True; nt = m.node_tree
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img; nt.nodes.active = tn
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'
    if sc.world is None: sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = 0.08   # local AO reach (m): contact darkening only, not global occlusion
    sc.cycles.bake_type = 'AO'; sc.render.bake.margin = 6; sc.render.bake.use_clear = True
    bpy.ops.object.bake(type='AO')
    img.filepath_raw = os.path.join(AO_DIR, name + '_ao.png'); img.file_format = 'PNG'; img.save()
    for m in o.data.materials:   # keep the exported materials free of the bake helper node
        for n in [n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE']: m.node_tree.nodes.remove(n)
    print('AO texture', name, size, 'px ->', img.filepath_raw)

def bake_vertex_ao(o, samples=64, dist=0.12, strength=0.8, seed=7):
    """Per-vertex AO by cosine-weighted hemisphere ray casting against the part itself. Stored as colour attribute 'AO' (grey).
    Pure geometry: no physiological content. Deterministic (fixed seed)."""
    import random
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg); me = ev.to_mesh()
    bvh = BVHTree.FromObject(o, dg); rnd = random.Random(seed)
    mw = o.matrix_world; mn = mw.to_3x3().inverted().transposed()
    me.calc_loop_triangles()
    ao = {}
    for v in me.vertices:
        p = mw @ v.co; n = (mn @ v.normal).normalized()
        t = n.cross(Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized(); b = n.cross(t)
        hit = 0
        for _ in range(samples):
            u1, u2 = rnd.random(), rnd.random(); r = math.sqrt(u1); ph = 2 * math.pi * u2
            d = (t * (r * math.cos(ph)) + b * (r * math.sin(ph)) + n * math.sqrt(max(1 - u1, 0))).normalized()
            if bvh.ray_cast(p + n * 1e-4, d, dist)[0] is not None: hit += 1
        ao[v.index] = 1.0 - strength * hit / samples
    ev.to_mesh_clear()
    if 'AO' in o.data.color_attributes: o.data.color_attributes.remove(o.data.color_attributes['AO'])
    ca = o.data.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT')
    for v in o.data.vertices:
        a = ao.get(v.index, 1.0); ca.data[v.index].color = (a, a, a, 1.0)
    o.data.color_attributes.active_color = ca
    vals = list(ao.values()); print('AO', o.name, len(vals), 'verts, min/mean', round(min(vals), 3), round(sum(vals) / len(vals), 3))

TOPO = {}
def record_topology(o, fname):
    """Index-based edge topology of the part exactly as exported (Blender mesh, before glTF vertex splitting). Written to tools/blender/topology_report.json."""
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg); me = ev.to_mesh(); bm = bmesh.new(); bm.from_mesh(me)
    TOPO[fname] = {'verts': len(bm.verts), 'nonManifoldEdges': sum(1 for e in bm.edges if len(e.link_faces) > 2), 'boundaryEdges': sum(1 for e in bm.edges if len(e.link_faces) == 1)}
    bm.free(); ev.to_mesh_clear()
    import json
    path = os.path.join(ROOT, 'tools', 'blender', 'topology_report.json')
    old = json.load(open(path)) if os.path.exists(path) else {}
    old.update(TOPO); json.dump(old, open(path, 'w'), indent=1, sort_keys=True)

def export(o, fname):
    record_topology(o, fname)
    if fname in AO_PARTS: bake_vertex_ao(o)
    if fname in AO_TEX_PARTS: bake_texture_ao(o, fname, AO_TEX_PARTS[fname])
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, fname + '.glb'), export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_materials='EXPORT', export_vertex_color='ACTIVE', export_cameras=False, export_lights=False)
    print('exported', fname, len(o.data.polygons), 'polys')

# ------------------------------------------------------------------ parts
def pump_cover():
    o = import_forma('pump_cover'); set_mat(o, 'clear'); weld_bevel_smooth(o, 0.0005, 2)
    extras = [o]
    R = 0.059
    for i in range(6):  # flange screw heads (Blender-authored detail)
        a = 2 * math.pi * (i + 0.5) / 6
        extras.append(cyl(f'screw{i}', 0.0032, 0.0022, 'steel', (R * 0.965 * math.cos(a), R * 0.965 * math.sin(a), 0.0086), segs=16))
    for k in range(3):  # hose-barb ribs on inlet and outlet (mould lines)
        extras.append(cyl(f'ribin{k}', 0.0138, 0.0014, 'clear_dense', (0, 0, 0.050 + k * 0.0045), segs=40))
        extras.append(cyl(f'ribout{k}', 0.0128, 0.0014, 'clear_dense', (0, -0.068 - k * 0.0045, 0.014), (math.pi / 2, 0, 0), 40))
    return join(extras, 'pump_cover')

def impeller():
    o = import_forma('impeller'); set_mat(o, 'impeller'); weld_bevel_smooth(o, 0.0003, 2, 30)
    extras = [o]
    extras.append(cyl('hubcap', 0.0045, 0.002, 'steel', (0, 0, 0.026), segs=24))
    return join(extras, 'impeller')

def oxy_shell():
    o = import_forma('oxy_shell'); set_mat(o, 'clear'); weld_bevel_smooth(o, 0.0004, 2)
    ex = [o]
    for sgn in (-1, 1):  # steel water-port sleeves
        ex.append(cyl(f'sleeve{sgn}', 0.0072, 0.01, 'steel', (0.0715, 0, sgn * 0.085), (0, math.pi / 2, 0), 28))
    return join(ex, 'oxy_shell')

def oxy_cap(top):
    o = import_forma('oxy_cap'); set_mat(o, 'body'); weld_bevel_smooth(o, 0.0006, 2)
    ex = [o]
    # accent collar on the blood port + gas-port sleeve (Blender detail); placed for the +Z cap
    ex.append(cyl('collar', 0.0085, 0.006, 'accent', (0, -0.062, 0.017), (math.pi / 2, 0, 0), 32))
    ex.append(cyl('gascollar', 0.0085, 0.004, 'accent', (0, 0, 0.0385), segs=32))
    o = join(ex, 'oxy_cap_top' if top else 'oxy_cap_bottom')
    if not top:
        o.scale.z = -1; bpy.context.view_layer.objects.active = o; o.select_set(True)
        bpy.ops.object.transform_apply(scale=True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.flip_normals(); bpy.ops.object.mode_set(mode='OBJECT')
    return o

def console_body():
    o = import_forma('console_body'); set_mat(o, 'body'); weld_bevel_smooth(o, 0.0015, 3, 30)
    ex = [o]
    # plinth to dark finish: separate lower dark band + rubber feet + front panel screws (Blender detail)
    for sx in (-0.2, 0.2):
        for sy in (-0.1, 0.1):
            ex.append(cyl(f'foot{sx}{sy}', 0.016, 0.008, 'rubber', (sx, sy, -0.284), segs=24))
    for sx in (-0.235, 0.235):
        for sz in (0.2, -0.2):
            ex.append(cyl(f'scr{sx}{sz}', 0.004, 0.002, 'steel', (sx, -0.1513, sz), (math.pi / 2, 0, 0), 16))
    return join(ex, 'console_body')

def rot_x90(o):
    o.rotation_euler = (math.pi / 2, 0, 0); bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.transform_apply(rotation=True); o.select_set(False)

def connector():
    """In-line barbed tubing connector (axis Z -> glTF Y) with two cable-tie bands; barbs sit inside the tubing bore."""
    b = import_forma('connector'); set_mat(b, 'clear_dense'); weld_bevel_smooth(b, 0.0003, 2)
    t = import_forma('connector_ties'); set_mat(t, 'accent'); weld_bevel_smooth(t, 0.0002, 1)
    return join([b, t], 'connector')

def clamp_body():
    """Ratchet-style tube clamp. Tube runs along glTF Y; 'up' = glTF +Z; lever hinge axis = tube axis (matches Machine.tsx rotation.y)."""
    parts = []
    for f, m, bv in (('clamp_frame', 'accent', 0.0006), ('clamp_jaw', 'steel', 0.0003), ('clamp_teeth', 'steel_dark', 0.0)):
        o = import_forma(f); set_mat(o, m); weld_bevel_smooth(o, bv, 2); rot_x90(o); parts.append(o)
    return join(parts, 'clamp_body')

def clamp_handle():
    o = import_forma('clamp_handle'); set_mat(o, 'body_dark'); weld_bevel_smooth(o, 0.0004, 2); rot_x90(o)
    pin = cyl('pin', 0.0035, 0.02, 'steel', (0, 0, 0), segs=20)  # hinge pin along Blender Z (= tube axis)
    return join([o, pin], 'clamp_handle')

def assemble(name, pieces):
    """pieces: [(forma_file, material, bevel_m)] -> one joined mesh (multi-material GLB)."""
    objs = []
    for f, m, bv in pieces:
        o = import_forma(f); set_mat(o, m); weld_bevel_smooth(o, bv, 2) if bv else weld_bevel_smooth(o, 0, 1); objs.append(o)
    return join(objs, name)

def transducer():
    return assemble('transducer', [('tx_body', 'body_dark', 0.0004), ('tx_dome', 'clear', 0), ('tx_luer', 'accent', 0.0002), ('tx_cable', 'rubber', 0)])

def flow_probe():
    return assemble('flow_probe', [('fp_lower', 'accent', 0.0004), ('fp_upper', 'body_dark', 0.0004), ('fp_steel', 'steel', 0.0002), ('fp_led', 'led', 0), ('fp_cable', 'rubber', 0)])

def bubble_detector():
    return assemble('bubble_detector', [('bd_body', 'body_dark', 0.0004), ('bd_cover', 'accent', 0.0003), ('bd_lens', 'led', 0), ('bd_cable', 'rubber', 0)])

def tower_cabinet():
    """Equipment tower under the console: bay for the gas-blender module, drawer face, vents. Origin at the cabinet centre (500 x 300 x 695 mm + 17.5 mm kick below)."""
    return assemble('tower_cabinet', [('tower_body', 'body', 0.0015), ('tower_trim', 'accent', 0.0004), ('tower_kick', 'body_dark', 0.001)])

PARTS = [('tower_cabinet', lambda: tower_cabinet()), ('pump_cover', lambda: pump_cover()), ('impeller', lambda: impeller()), ('oxy_shell', lambda: oxy_shell()),
         ('oxy_cap_top', lambda: oxy_cap(True)), ('oxy_cap_bottom', lambda: oxy_cap(False)), ('console_body', lambda: console_body()), ('connector', lambda: connector()), ('clamp_body', lambda: clamp_body()), ('clamp_handle', lambda: clamp_handle()), ('transducer', lambda: transducer()), ('flow_probe', lambda: flow_probe()), ('bubble_detector', lambda: bubble_detector())]
if __name__ == '__main__':
    only = [a for a in sys.argv if a in dict(PARTS)]
    for name, fn in PARTS:
        if only and name not in only: continue
        reset(); MATS.clear(); export(fn(), name)

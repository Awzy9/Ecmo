"""Original ECMO-console part library, authored procedurally in Blender (bpy 5.x) and exported as GLB.
Run:  python tools/blender/build_assets.py [outdir]
Conventions: Blender Z-up -> glTF Y-up. Parts with a rotational axis are authored about Blender Z (= glTF Y). Front of the machine is glTF +Z (= Blender -Y).
All geometry is original (generic design, no manufacturer shapes or markings). Material names are mapped to PBR materials by the web app.
Units: metres."""
import bpy, bmesh, math, sys, os
from mathutils import Vector

OUT = sys.argv[-1] if len(sys.argv) > 1 and os.path.isdir(sys.argv[-1]) else os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'models')
MATS = {}
def mat(n):
    if n not in MATS:
        m = bpy.data.materials.new(n); m.use_nodes = True; MATS[n] = m
    return MATS[n]
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); MATS.clear()
def finish(o, m, smooth=True, angle=40):
    o.data.materials.clear(); o.data.materials.append(mat(m))
    if smooth:
        for p in o.data.polygons: p.use_smooth = True
        bpy.context.view_layer.objects.active = o; o.select_set(True)
        try: bpy.ops.object.shade_auto_smooth(angle=math.radians(angle))
        except Exception: pass
        o.select_set(False)
    return o
def link(o):
    bpy.context.collection.objects.link(o); return o
def apply_all(o):
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    for md in list(o.modifiers):
        try: bpy.ops.object.modifier_apply(modifier=md.name)
        except Exception as e: print('mod fail', md.name, e)
    o.select_set(False)
def mesh_obj(name, verts, faces, loc=(0, 0, 0), rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = link(bpy.data.objects.new(name, me)); o.location = loc; o.rotation_euler = rot
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return o
def lathe(name, prof, m, segs=64, loc=(0, 0, 0), rot=(0, 0, 0), closed=False, bevel=0, smooth=True):
    """prof: [(r, z)...] revolved about Z."""
    V, F = [], []
    n = len(prof)
    for i in range(segs):
        a = 2 * math.pi * i / segs
        for r, z in prof: V.append((max(r, 1e-5) * math.cos(a), max(r, 1e-5) * math.sin(a), z))
    for i in range(segs):
        j = (i + 1) % segs
        for k in range(n - 1): F.append((i * n + k, j * n + k, j * n + k + 1, i * n + k + 1))
    o = mesh_obj(name, V, F, loc, rot)
    if bevel:
        md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = 2; md.limit_method = 'ANGLE'; apply_all(o)
    return finish(o, m, smooth)
def cyl(name, r, h, m, loc=(0, 0, 0), rot=(0, 0, 0), segs=48, bevel=0, r2=None):
    prof = [(0, -h / 2), (r, -h / 2), (r2 if r2 is not None else r, h / 2), (0, h / 2)]
    return lathe(name, prof, m, segs, loc, rot, bevel=bevel)
def rbox(name, size, m, loc=(0, 0, 0), bevel=0.01, segs=4, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot); o = bpy.context.active_object; o.name = name
    o.scale = size; bpy.ops.object.transform_apply(scale=True)
    md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = segs; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(30); apply_all(o)
    return finish(o, m)
def tube(name, pts, r, m, segs=20):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 4; cu.resolution_u = 12
    sp = cu.splines.new('NURBS' if len(pts) > 3 else 'POLY'); sp.points.add(len(pts) - 1)
    for p, v in zip(sp.points, pts): p.co = (*v, 1)
    sp.use_endpoint_u = True; sp.order_u = min(4, len(pts))
    o = link(bpy.data.objects.new(name, cu)); bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.convert(target='MESH'); o = bpy.context.active_object; o.select_set(False)
    return finish(o, m)
def join(objs, name):
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); o = bpy.context.active_object; o.name = name
    # joined objects keep per-polygon material slots
    o.select_set(False); return o
def barb(name, r, length, m, loc, rot, ribs=3):
    """hose barb connector: tapered ribs along local Z."""
    prof = [(r * 0.92, 0)]
    for i in range(ribs):
        z0 = length * (0.25 + 0.7 * i / ribs); prof += [(r * 0.95, z0), (r * 1.12, z0 + length * 0.05), (r * 0.95, z0 + length * 0.12)]
    prof += [(r * 0.95, length)]
    return lathe(name, prof, m, 36, loc, rot)
def weld_poles(o, dist=1e-4):
    """Lathe profiles touching the axis leave r=1e-5 vertex rings (degenerate quads, boundary edges). Weld them; real rim openings remain."""
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bmesh.ops.dissolve_degenerate(bm, dist=dist, edges=bm.edges); bm.to_mesh(o.data); bm.free()

def export(objs, fname):
    for o in objs:
        if o.type == 'MESH': weld_poles(o)
    for o in bpy.context.scene.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, fname), export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_materials='EXPORT', export_cameras=False, export_lights=False)
    print('exported', fname, sum(len(o.data.polygons) for o in objs if o.type == 'MESH'), 'polys')
def part(fname, fn):
    reset(); objs = fn(); export(objs, fname)

# ---------------------------------------------------------------- parts
def knob():
    R = 0.034
    o = [lathe('skirt', [(R * 1.38, 0), (R * 1.38, 0.004), (R * 1.22, 0.007), (R * 1.1, 0.007)], 'steel', 64, bevel=0.0006),
         lathe('body', [(R * 1.12, 0.006), (R * 1.08, 0.016), (R * 1.0, 0.032), (R * 0.92, 0.04), (R * 0.9, 0.043), (0, 0.043)], 'knob_black', 72, bevel=0.0008)]
    for i in range(36):
        a = 2 * math.pi * i / 36
        o.append(rbox(f'k{i}', (0.0035, 0.0028, 0.027), 'knob_black', (R * 1.07 * math.cos(a), R * 1.07 * math.sin(a), 0.0235), 0.0006, 1, (0, 0, a)))
    o.append(lathe('cap', [(R * 0.8, 0.043), (R * 0.78, 0.0455), (0, 0.0455)], 'steel', 64))
    o.append(rbox('mark', (R * 0.55, 0.0032, 0.0014), 'white', (R * 0.5, 0, 0.0462), 0.0003, 1))
    return [join(o, 'knob')]
def pump_cover():  # axis = +Z (becomes glTF +Y; app rotates to face front). Clear housing front half + ports
    R = 0.055
    h = lathe('shell', [(R, 0.0), (R, 0.026), (R * 0.97, 0.03), (R * 0.55, 0.036), (R * 0.28, 0.042), (0.0125, 0.046)], 'clear', 96)
    fl = lathe('flange', [(R + 0.004, 0.0), (R + 0.004, 0.006), (R + 0.0015, 0.0075), (R, 0.0075)], 'clear_dense', 96, bevel=0.0004)
    objs = [h, fl]
    objs.append(barb('inlet', 0.0125, 0.034, 'clear_dense', (0, 0, 0.044), (0, 0, 0), 3))
    objs.append(lathe('inlet_collar', [(0.0165, 0.044), (0.0165, 0.052), (0.0135, 0.054), (0.0135, 0.044)], 'accent', 36))
    # tangential outlet along -Y (downward after the app's rotation)
    objs.append(barb('outlet', 0.0115, 0.04, 'clear_dense', (0.0, -R * 0.92, 0.014), (math.pi / 2, 0, 0), 3))
    objs.append(rbox('outlet_root', (0.026, 0.02, 0.026), 'clear_dense', (0, -R * 0.93, 0.014), 0.004, 3))
    for i in range(6):  # screw bosses on flange
        a = 2 * math.pi * (i + 0.5) / 6
        objs.append(cyl(f'boss{i}', 0.0032, 0.006, 'steel', ((R + 0.0015) * math.cos(a), (R + 0.0015) * math.sin(a), 0.0075), segs=16))
    return [join(objs, 'pump_cover')]
def impeller():
    objs = [lathe('plate', [(0.0455, 0.0), (0.0455, 0.003), (0.012, 0.0045), (0.0, 0.0045)], 'impeller', 72, bevel=0.0004),
            lathe('hub', [(0.0155, 0.0), (0.0155, 0.01), (0.0105, 0.021), (0.0075, 0.025), (0.0, 0.026)], 'impeller', 48)]
    for i in range(6):
        a0 = 2 * math.pi * i / 6; pts = []
        for k in range(9):
            t = k / 8; r = 0.012 + 0.033 * t; th = a0 + 1.1 * t * t + 0.5 * t
            pts.append((r * math.cos(th), r * math.sin(th)))
        V, F = [], []
        H = 0.0165; w = 0.0016
        for k, (x, y) in enumerate(pts):
            if k < len(pts) - 1: dx, dy = pts[k + 1][0] - x, pts[k + 1][1] - y
            l = math.hypot(dx, dy) or 1; nx, ny = -dy / l * w, dx / l * w
            for z in (0.0045, 0.0045 + H): V += [(x + nx, y + ny, z), (x - nx, y - ny, z)]
        n = len(pts)
        for k in range(n - 1):
            b = k * 4; c = (k + 1) * 4
            F += [(b, c, c + 1, b + 1), (b + 2, b + 3, c + 3, c + 2), (b, b + 2, c + 2, c), (b + 1, c + 1, c + 3, b + 3)]
        F += [(0, 1, 3, 2), ((n - 1) * 4, (n - 1) * 4 + 2, (n - 1) * 4 + 3, (n - 1) * 4 + 1)]
        objs.append(finish(mesh_obj(f'vane{i}', V, F), 'impeller', True))
    return [join(objs, 'impeller')]
def pump_base():
    o = [lathe('cup', [(0.0705, -0.05), (0.0705, -0.006), (0.0655, 0.0), (0.0575, 0.0), (0.0575, -0.0045), (0.0, -0.0045)], 'steel', 96, bevel=0.0006),
         lathe('ring', [(0.0712, -0.026), (0.0712, -0.012), (0.0735, -0.0105), (0.0735, -0.0275)], 'steel_dark', 96)]
    for i in range(48):
        a = 2 * math.pi * i / 48
        o.append(rbox(f'g{i}', (0.0016, 0.0016, 0.013), 'steel_dark', (0.0735 * math.cos(a), 0.0735 * math.sin(a), -0.019), 0.0003, 1, (0, 0, a)))
    o.append(lathe('magnet', [(0.042, -0.0035), (0.042, 0.0), (0.0, 0.0)], 'magnet', 64))
    return [join(o, 'pump_base')]
def oxy_shell():
    L = 0.2; R = 0.047
    s = lathe('shell', [(R, -L / 2), (R, L / 2)], 'clear', 96)
    objs = [s]
    for z in (-0.07, -0.02, 0.03, 0.075):
        objs.append(lathe(f'band{z}', [(R, z), (R + 0.0022, z + 0.001), (R + 0.0022, z + 0.005), (R, z + 0.006)], 'clear_dense', 96))
    for sgn in (-1, 1):  # water ports on side (heat exchanger): blood/gas do not connect here
        objs.append(barb(f'w{sgn}', 0.0062, 0.032, 'steel', (R + 0.001, 0, sgn * 0.085), (0, math.pi / 2, 0), 2))
    return [join(objs, 'oxy_shell')]
def oxy_cap(top=True):
    s = 1 if top else -1; R = 0.052
    prof = [(R, 0), (R, s * 0.012), (R * 0.97, s * 0.02), (R * 0.8, s * 0.027), (R * 0.45, s * 0.031), (0.0, s * 0.032)]
    objs = [lathe('cap', prof, 'body', 96, bevel=0.0006), lathe('lip', [(R + 0.003, 0), (R + 0.003, s * 0.005), (R, s * 0.005)], 'body', 96)]
    # blood port (tangential)
    objs.append(barb('blood', 0.0072, 0.04, 'body', (0.0, -(R * 0.93) * (1 if top else 1), s * 0.017), (math.pi / 2, 0, 0), 3))
    objs.append(lathe('collar', [(0.0105, 0.0), (0.0105, 0.007), (0.009, 0.008), (0.009, 0.0)], 'accent', 32, (0, -(R * 0.93 + 0.036), s * 0.017), (math.pi / 2, 0, 0)))
    objs.append(lathe('gasport', [(0.0055, 0), (0.0055, 0.02), (0.0075, 0.021), (0.0075, 0.026), (0.0055, 0.027)], 'accent' if top else 'body', 32, (0, 0, s * 0.03), (0, 0, 0)))
    objs.append(barb('gas', 0.0068, 0.03, 'body', (R * 0.9, 0.0, s * 0.012), (0, math.pi / 2, 0), 2))
    return [join(objs, 'oxy_cap_' + ('top' if top else 'bottom'))]
def oxy_core():
    o = [lathe('core', [(0.0145, -0.1), (0.0145, 0.1), (0.0, 0.1)], 'steel', 48)]
    for k in range(14):
        z = -0.09 + k * 0.0138
        o.append(lathe(f'fin{k}', [(0.0145, z), (0.0175, z + 0.0015), (0.0175, z + 0.0035), (0.0145, z + 0.005)], 'steel', 48))
    return [join(o, 'oxy_core')]
def potting():
    return [lathe('pot', [(0.0, 0.0), (0.0405, 0.0), (0.0405, 0.014), (0.0, 0.014)], 'potting', 64, bevel=0.0006)]
def console_body():
    W, D, H = 0.5, 0.3, 0.56
    o = [rbox('cab', (W, D, H), 'body', (0, 0, 0), 0.024, 6),
         rbox('plinth', (W + 0.006, D + 0.008, 0.09), 'body_dark', (0, 0, -H / 2 + 0.045), 0.014, 4),
         rbox('panel', (W - 0.06, 0.012, 0.16), 'body_dark', (0, -D / 2 - 0.002, -0.17), 0.006, 3),
         rbox('slot', (W - 0.1, 0.004, 0.02), 'steel_dark', (0, -D / 2 - 0.008, -0.075), 0.002, 2),
         rbox('mastclamp', (0.1, 0.07, 0.2), 'steel_dark', (0, D / 2 + 0.03, -0.1), 0.01, 3),
         lathe('lampbase', [(0.03, 0), (0.03, 0.006), (0.026, 0.01), (0, 0.01)], 'steel', 48, (0.17, 0.03, H / 2))]
    for sx in (-1, 1):  # handle bars (brushed stainless)
        o.append(tube(f'handle{sx}', [(sx * (W / 2 + 0.002), -0.08, 0.2), (sx * (W / 2 + 0.05), -0.08, 0.2), (sx * (W / 2 + 0.05), -0.08, -0.1), (sx * (W / 2 + 0.002), -0.08, -0.1)], 0.0075, 'steel'))
    for i in range(10):  # vents
        o.append(rbox(f'v{i}', (0.012, 0.004, 0.09), 'steel_dark', (-W / 2 + 0.05 + i * 0.01, D / 2 + 0.001, 0.12), 0.0012, 1))
    return [join(o, 'console_body')]
def front_label(wording, size, position, material='white'):
    data = bpy.data.curves.new(wording, 'FONT')
    data.body = wording
    data.align_x = 'CENTER'
    data.size = size
    data.extrude = .00024
    label = link(bpy.data.objects.new(wording, data))
    label.location = position
    label.rotation_euler.x = math.pi / 2
    bpy.context.view_layer.objects.active = label
    label.select_set(True)
    bpy.ops.object.convert(target='MESH')
    label = bpy.context.object
    label.select_set(False)
    return finish(label, material, False)

def console_fascia():
    """Console-local control panel. The pump and acknowledge control centres stay as mounted."""
    pieces = [
        rbox('shadow_gasket', (0.458, 0.014, 0.155), 'rubber', (0, -0.147, -0.182), 0.013),
        rbox('graphite_face', (0.442, 0.016, 0.145), 'body_dark', (0, -0.152, -0.182), 0.012),
        rbox('teal_header_trim', (0.384, 0.006, 0.008), 'accent', (-0.012, -0.162, -0.115), 0.002, 3),
        rbox('lower_splash_lip', (0.402, 0.007, 0.009), 'steel_dark', (-0.008, -0.162, -0.25), 0.002, 3),
    ]
    # Pushbutton and rotary assemblies pass through these shallow, open trim rings.
    for name, x, inner, outer, material in (
        ('jog_dial_collar', -0.06, 0.0546, 0.0606, 'steel'),
        ('acknowledge_collar', 0.17, 0.0288, 0.0355, 'steel_dark'),
    ):
        profile = [(inner, -.004), (outer - .001, -.004), (outer, -.003),
                   (outer, .002), (outer - .001, .004), (inner, .004), (inner, -.004)]
        pieces.append(lathe(name, profile, material, 48, (x, -0.160, -0.185), (math.pi / 2, 0, 0)))
    for x in (-0.189, 0.117):
        for z in (-0.135, -0.229):
            pieces.append(cyl('panel_screw', .0036, .004, 'steel', (x, -0.161, z),
                              (math.pi / 2, 0, 0), 14, bevel=.0007))
    for wording, x, z, size in (
        ('PUMP RPM', -0.166, -0.190, .010),
        ('ALARM ACK', 0.167, -0.236, .010),
    ):
        pieces.append(front_label(wording, size, (x, -0.161, z)))
    return [join(pieces, 'console_fascia')]

def screen_frame():
    W, H, T = 0.43, 0.3, 0.036
    o = [rbox('outer', (W, T, H), 'body_dark', (0, 0, 0), 0.016, 5)]
    # inner opening is modelled as a shallow recess ring: bezel frame built from 4 bars so the display plane sits inside
    iw, ih = 0.387, 0.265
    o = []
    for (sx, sz, w, h) in [(0, (H + ih) / 4, W, (H - ih) / 2), (0, -(H + ih) / 4, W, (H - ih) / 2), ((W + iw) / 4, 0, (W - iw) / 2, ih), (-(W + iw) / 4, 0, (W - iw) / 2, ih)]:
        o.append(rbox('bar', (w, T, h), 'body_dark', (sx, 0, sz), 0.006, 3))
    o.append(rbox('back', (W - 0.01, 0.01, H - 0.01), 'body_dark', (0, T / 2 - 0.002, 0), 0.006, 3))
    o.append(rbox('glassrim', (iw + 0.008, 0.002, ih + 0.008), 'steel_dark', (0, -T / 2 + 0.004, 0), 0.001, 1))
    return [join(o, 'screen_frame')]
def clamp_body():
    o = [rbox('body', (0.056, 0.034, 0.03), 'accent', (0, 0, 0), 0.006, 4), rbox('jaw', (0.06, 0.008, 0.012), 'steel', (0, 0, 0.015), 0.002, 2),
         rbox('slotb', (0.056, 0.012, 0.02), 'rubber', (0, -0.012, -0.003), 0.002, 1)]
    for sx in (-1, 1): o.append(cyl(f'pin{sx}', 0.004, 0.04, 'steel', (sx * 0.02, 0, 0), (math.pi / 2, 0, 0), 16))
    return [join(o, 'clamp_body')]
def clamp_handle():
    return [join([rbox('lever', (0.055, 0.016, 0.01), 'body_dark', (0.0275, 0, 0), 0.003, 3), cyl('pivot', 0.006, 0.02, 'steel', (0, 0, 0), (math.pi / 2, 0, 0), 20)], 'clamp_handle')]
def transducer():
    o = [rbox('body', (0.03, 0.03, 0.022), 'body_dark', (0, 0, 0), 0.005, 3), lathe('dome', [(0.0105, 0), (0.0105, 0.008), (0.0075, 0.012), (0, 0.013)], 'clear', 32, (0, 0, 0.011)),
         lathe('lcap', [(0.004, 0), (0.004, 0.009), (0.0056, 0.01), (0.0056, 0.014), (0.0, 0.014)], 'accent', 24, (0.0, 0.0, 0.024)), tube('cable', [(0, 0.015, -0.011), (0, 0.04, -0.03), (0.01, 0.07, -0.08)], 0.0022, 'rubber')]
    return [join(o, 'transducer')]
def flow_probe():
    o = [rbox('lower', (0.044, 0.04, 0.02), 'accent', (0, 0, -0.011), 0.006, 3), rbox('upper', (0.044, 0.04, 0.018), 'body_dark', (0, 0, 0.011), 0.006, 3),
         cyl('hinge', 0.003, 0.046, 'steel', (0, 0.021, 0), (0, math.pi / 2, 0), 16), rbox('led', (0.012, 0.002, 0.003), 'led', (0.012, -0.0205, 0.011), 0.0005, 1),
         tube('cable', [(0.022, 0, 0), (0.05, 0.02, -0.02), (0.08, 0.04, -0.06)], 0.002, 'rubber')]
    return [join(o, 'flow_probe')]
def bubble_detector():
    o = [rbox('body', (0.036, 0.036, 0.03), 'body_dark', (0, 0, 0), 0.006, 3), rbox('slot', (0.0215, 0.04, 0.0215), 'rubber', (0, 0, 0), 0.002, 1), rbox('cover', (0.036, 0.018, 0.012), 'accent', (0, 0.015, 0.012), 0.003, 2),
         rbox('lens', (0.006, 0.002, 0.006), 'led', (0.0, -0.0185, 0.0), 0.0006, 1)]
    return [join(o, 'bubble_detector')]
def connector():
    o = [barb('b1', 0.0075, 0.02, 'clear_dense', (0, 0, 0), (0, 0, 0), 2), barb('b2', 0.0075, 0.02, 'clear_dense', (0, 0, 0), (math.pi, 0, 0), 2),
         lathe('collar', [(0.0112, -0.004), (0.0112, 0.004), (0.0095, 0.0045), (0.0095, -0.0045)], 'accent', 32)]
    return [join(o, 'connector')]
def cannula(kind):
    """Tip at +X end, hub/connector at -X. Authored along Z then rotated: length 0.2 along +Z."""
    L = 0.2; R = 0.0085 if kind == 'drain' else 0.007
    prof = [(0.0, 0.0), (R * 1.15, 0.0), (R * 1.15, 0.03), (R, 0.04), (R, L - 0.02), (R * 0.93, L - 0.006), (R * 0.4, L)] if kind == 'drain' else [(0.0, 0.0), (R * 1.15, 0.0), (R * 1.15, 0.03), (R, 0.04), (R, L - 0.018), (R * 0.7, L - 0.004), (R * 0.45, L)]
    o = [lathe('tube', [(R, 0.04), (R, L - 0.02)] if False else prof, 'cannula', 40)]
    o.append(lathe('hub', [(R * 1.55, 0.0), (R * 1.55, 0.016), (R * 1.25, 0.02), (R * 1.15, 0.03), (R * 1.15, 0.0)], 'accent', 36))
    o.append(barb('barb', R * 0.92, 0.03, 'accent', (0, 0, -0.03), (0, 0, 0), 3))
    # side holes (drainage cannula: many; return cannula: few) shown as dark recesses
    n = 18 if kind == 'drain' else 4
    for i in range(n):
        z = L - 0.095 + (i // 3) * 0.014 if kind == 'drain' else L - 0.02 - i * 0.012
        a = (i % 3) * 2.094 + (i // 3) * 0.7 if kind == 'drain' else i * 1.57
        o.append(cyl(f'hole{i}', 0.0018, 0.004, 'hole', (R * 0.98 * math.cos(a), R * 0.98 * math.sin(a), z), (math.pi / 2 * math.sin(a), -math.pi / 2 * math.cos(a), 0), 14))
    return [join(o, 'cannula_' + kind)]
def blender_unit():
    W, D, H = 0.34, 0.15, 0.2
    front = (math.pi / 2, 0, 0)
    pieces = [
        rbox('enclosure', (W, D, H), 'body', (0, 0, 0), .014, 5),
        rbox('top_seam', (W + .004, D + .004, .014), 'accent', (0, 0, H / 2 - .003), .005, 3),
        rbox('panel_gasket', (.219, .005, .162), 'rubber', (-.05, -.075, 0), .002, 3),
        rbox('control_fascia', (.212, .008, .154), 'body_dark', (-.05, -.076, 0), .003, 3),
        rbox('header_rule', (.18, .003, .002), 'accent', (-.05, -.081, .041), .0007, 2),
        rbox('connector_panel', (.326, .010, .139), 'body_dark', (0, .072, .004), .004, 3),
    ]
    # The flange is outside the mounted 0.8-scale control's rotating skirt.
    collar = [(.0385, -.003), (.042, -.003), (.044, -.001),
              (.044, .001), (.042, .001), (.0385, .001), (.0385, -.003)]
    for x, wording in ((-.1, 'FdO₂'), (0, 'SWEEP')):
        pieces.append(lathe('control_collar', collar, 'steel_dark', 40, (x, -.082, 0), front))
        pieces.append(front_label(wording, .014, (x, -.081, .052)))
    pieces.append(front_label('GAS BLENDER', .009, (-.05, -.081, -.062)))
    for x in (-.145, .045):
        for z in (-.059, .060):
            pieces.append(cyl('fastener', .0032, .002, 'steel', (x, -.081, z), front, 14))
    # Keep the established connector centres and hose-seating surfaces.
    for x, z, radius in ((-.15, -.04, .006), (.15, -.04, .006), (0, .05, .0065)):
        axis = (-math.pi / 2, 0, 0)
        pieces.append(cyl('bulkhead_hex', .011, .008, 'steel_dark', (x, .081, z), axis, 6))
        pieces.append(barb('hose_barb', radius, .04, 'steel', (x, D / 2, z), axis, 2))
    return [join(pieces, 'blender_unit')]

def flowmeter_frame():
    pieces = [
        rbox('backplate', (.061, .008, .186), 'body_dark', (.0045, .012, 0), .003, 3),
        rbox('scale_strip', (.012, .018, .169), 'body_dark', (.028, 0, 0), .002, 3),
    ]
    for side in (-1, 1):
        pieces.append(rbox('guard_rail', (.005, .023, .173), 'accent',
                           (side * .020, .003, 0), .002, 3))
        z = side * .087
        pieces.append(cyl('end_ferrule', .0185, .014, 'steel', (0, 0, z), segs=28, bevel=.001))
        pieces.append(cyl('seal_collar', .0154, .004, 'rubber', (0, 0, side * .080), segs=28))
    # The frame matches the simulator's existing simplified linear 0–15 L/min float travel.
    for tick in range(7):
        z = -.06 + tick * .02
        width = .0045 if tick % 2 == 0 else .003
        pieces.append(rbox('scale_tick', (width, .002, .001), 'white',
                           (.027, -.010, z), .0002, 1))
    pieces.append(front_label('L/min', .005, (.028, -.010, .074)))
    return [join(pieces, 'flowmeter_frame')]

def heater():
    """Docked generic thermal module. The control and paired water outlets retain their axes."""
    front = (math.pi / 2, 0, 0)
    pieces = [
        rbox('moulded_shell', (.3, .32, .211), 'body', (0, 0, .0045), .016, 5),
        rbox('dock_foot', (.279, .287, .013), 'rubber', (0, .003, -.107), .005, 3),
        rbox('panel_gasket', (.274, .009, .156), 'rubber', (0, -.157, .008), .004, 3),
        rbox('control_panel', (.266, .012, .149), 'body_dark', (0, -.159, .008), .005, 3),
        rbox('top_seam', (.271, .279, .012), 'accent', (0, .004, .107), .005, 3),
        rbox('water_manifold', (.193, .076, .014), 'body_dark', (0, 0, .11), .005, 3),
        rbox('readout_bezel', (.142, .012, .068), 'steel_dark', (.055, -.168, .02), .005, 3),
        rbox('service_door', (.263, .007, .039), 'body_dark', (0, -.158, -.081), .003, 3),
        rbox('service_pull', (.053, .011, .007), 'steel_dark', (0, -.166, -.089), .002, 3),
        rbox('rear_vent_frame', (.236, .014, .137), 'rubber', (0, .155, -.008), .006, 3),
    ]
    collar = [(.0386, -.003), (.044, -.003), (.045, -.001),
              (.045, .002), (.043, .003), (.0386, .003), (.0386, -.003)]
    pieces.append(lathe('temperature_dial_collar', collar, 'steel', 40, (-.07, -.166, .02), front))
    for x in (-.07, .07):
        # Closed outer shells overlap the hidden hose ends at the seating point.
        pieces.append(cyl('bulkhead_hex', .013, .010, 'steel_dark', (x, 0, .119), segs=6))
        pieces.append(cyl('quick_coupling', .0108, .017, 'steel', (x, 0, .130), segs=28, bevel=.001))
        pieces.append(cyl('hose_socket', .0096, .019, 'accent', (x, 0, .1435), segs=24, bevel=.0007))
    for z in (-.06, -.043, -.026, -.009, .008, .025, .042):
        pieces.append(rbox('rear_vent_slats', (.212, .005, .006), 'steel_dark', (0, .163, z), .0018, 2))
    for x in (-.121, .121):
        pieces.append(cyl('panel_fastener', .0032, .003, 'steel', (x, -.166, .07), front, 14))
    pieces.append(front_label('HEATER–COOLER', .0125, (0, -.167, .067)))
    pieces.append(front_label('WATER TEMP', .009, (-.07, -.167, -.041)))
    return [join(pieces, 'heater')]

def trolley():
    """Generic workstation shell around the unchanged circuit interface.
    Coordinates are Blender metres (front = -Y). Open bay faces the viewer.
    """
    o = [
        rbox('lower_spine', (0.61, 0.36, 0.92), 'body', (-0.31, 0.15, 0.69), 0.044),
        rbox('service_gasket', (0.48, 0.025, 0.48), 'rubber', (-0.31, -0.033, 0.50), 0.023),
        rbox('service_panel', (0.453, 0.027, 0.448), 'body_dark', (-0.31, -0.049, 0.50), 0.022),
        rbox('head_collar', (0.58, 0.325, 0.17), 'accent', (-0.32, 0.073, 1.04), 0.028),
        rbox('circuit_bay_shell', (0.98, 0.23, 0.57), 'body', (0.015, 0.151, 1.11), 0.037),
        rbox('circuit_bay_liner', (0.566, 0.032, 0.555), 'body_dark', (0.192, 0.024, 1.11), 0.025),
        rbox('mount_rail', (0.49, 0.037, 0.045), 'steel', (0.225, -0.006, 1.205), 0.009),
        rbox('pump_mount', (0.155, 0.092, 0.151), 'accent', (-0.02, -0.029, 1.28), 0.017),
        rbox('membrane_mount', (0.112, 0.134, 0.088), 'accent', (0.42, -0.041, 1.187), 0.014),
        rbox('membrane_cradle', (0.129, 0.075, 0.031), 'steel_dark', (0.42, -0.067, 1.102), 0.009),
        rbox('base_beam', (1.42, 0.29, 0.11), 'body', (0.24, 0.036, 0.179), 0.035),
        rbox('underbody', (1.30, 0.26, 0.035), 'body_dark', (0.24, 0.036, 0.125), 0.012),
        rbox('thermal_dock_post', (0.115, 0.13, 0.22), 'body_dark', (0.75, 0.083, 0.263), 0.018),
        rbox('thermal_dock', (0.35, 0.355, 0.033), 'body', (0.75, 0.017, 0.302), 0.014),
        rbox('access_column', (0.056, 0.058, 0.66), 'steel', (1.07, 0.105, 0.48), 0.012),
        rbox('access_link', (0.24, 0.11, 0.046), 'body_dark', (0.98, 0.105, 0.164), 0.013),
    ]
    for x in (-0.40, 0.87):
        o.append(rbox('caster_beam', (0.134, 0.60, 0.087), 'body', (x, 0.027, 0.153), 0.024))
        for y in (-0.224, 0.278):
            o.append(rbox('caster_fork', (0.086, 0.063, 0.073), 'steel_dark', (x, y, 0.09), 0.011))
            o.append(cyl('tread', 0.042, 0.036, 'rubber', (x, y, 0.042), (0, math.pi / 2, 0), 24, bevel=0.003))
            for side in (-1, 1):
                o.append(cyl('hub', 0.027, 0.006, 'steel', (x + side * 0.018, y, 0.042), (0, math.pi / 2, 0), 20))
            if y < 0:
                o.append(rbox('brake', (0.056, 0.053, 0.014), 'body_dark', (x, y - 0.026, 0.091), 0.004))
    for j in range(7):
        o.append(rbox('recessed_vent', (0.195, 0.008, 0.006), 'rubber', (-0.32, -0.064, 0.36 + j * 0.015), 0.002, 2))
    for x, z in ((-0.055, 1.35), (0.03, 1.35), (0.46, 1.222), (0.46, 1.149), (0.24, 0.86), (0.45, 0.86)):
        o.append(cyl('fastener', 0.007, 0.006, 'steel', (x, -0.088, z), (math.pi / 2, 0, 0), 12))
    return [join(o, 'trolley')]

if __name__ == '__main__':
    requested = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for fn, f in [(knob, 'knob.glb'), (pump_cover, 'pump_cover.glb'), (impeller, 'impeller.glb'), (pump_base, 'pump_base.glb'), (oxy_shell, 'oxy_shell.glb'),
                  (lambda: oxy_cap(True), 'oxy_cap_top.glb'), (lambda: oxy_cap(False), 'oxy_cap_bottom.glb'), (oxy_core, 'oxy_core.glb'), (potting, 'potting.glb'),
                  (console_body, 'console_body.glb'), (console_fascia, 'console_fascia.glb'), (screen_frame, 'screen_frame.glb'), (clamp_body, 'clamp_body.glb'), (clamp_handle, 'clamp_handle.glb'),
                  (transducer, 'transducer.glb'), (flow_probe, 'flow_probe.glb'), (bubble_detector, 'bubble_detector.glb'), (connector, 'connector.glb'),
                  (lambda: cannula('drain'), 'cannula_drain.glb'), (lambda: cannula('return'), 'cannula_return.glb'), (blender_unit, 'blender_unit.glb'),
                  (flowmeter_frame, 'flowmeter_frame.glb'), (heater, 'heater.glb'), (trolley, 'trolley.glb')]:
        if not requested or f.removesuffix('.glb') in requested:
            part(f, fn)

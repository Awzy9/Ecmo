"""Generate the mounting rail and three open tube saddles from the app's circuit curves."""
import json
import math
import sys
from pathlib import Path

from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from build_assets import export, finish, join, mesh_obj, rbox, reset


def xyz(p):
    """Three.js Y-up, +Z forward to Blender Z-up, -Y forward."""
    return Vector((p[0], -p[2], p[1]))


def beam(name, a, b, width, depth, material):
    axis = b - a
    return rbox(name, (width, depth, axis.length), material, (a + b) / 2,
                min(width, depth) * 0.19, 3, axis.to_track_quat('Z', 'Y').to_euler())


def saddle(name, origin, tangent, opening, inner, outer, thickness, material):
    # Closed volume following 276 degrees of a circle. The gap makes the snap-in
    # profile distinct from the actuator clamps on the drainage and return lines.
    side = tangent.cross(opening).normalized()
    steps = 30
    verts, faces = [], []
    for i in range(steps + 1):
        a = math.radians(42 + (276 * i / steps))
        normal = math.cos(a) * opening + math.sin(a) * side
        for radius, along in ((inner, -1), (outer, -1), (outer, 1), (inner, 1)):
            verts.append(origin + radius * normal + along * thickness / 2 * tangent)
    for i in range(steps):
        for j in range(4):
            a = 4 * i + j
            b = 4 * i + (j + 1) % 4
            faces.append((a, b, b + 4, a + 4))
    faces.extend([(3, 2, 1, 0), tuple(range(4 * steps, 4 * steps + 4))])
    obj = mesh_obj(name, verts, faces)
    return finish(obj, material)


def organizer(layout):
    # The mount pads embed just into the graphite face of the existing circuit bay.
    z_bay = 0.004
    y_arm = 0.951
    pieces = [
        rbox('bay_mount_plate', (0.26, 0.026, 0.081), 'body_dark', xyz((0.312, y_arm, z_bay)), 0.009, 4),
        rbox('bay_mount_trim', (0.248, 0.009, 0.018), 'accent', xyz((0.312, y_arm + 0.033, 0.019)), 0.004, 3),
        beam('front_arm', xyz((0.262, y_arm, z_bay)), xyz((0.267, y_arm, 0.425)), 0.052, 0.024, 'steel_dark'),
        beam('arm_inset', xyz((0.263, y_arm - 0.015, 0.038)), xyz((0.267, y_arm - 0.015, 0.415)), 0.030, 0.008, 'steel'),
        rbox('arm_nose', (0.058, 0.032, 0.025), 'body_dark', xyz((0.267, y_arm, 0.421)), 0.005, 3),
        beam('right_wing', xyz((0.415, y_arm, 0.008)), xyz((0.700, y_arm, -0.042)), 0.034, 0.027, 'steel_dark'),
    ]
    for clip in layout['clips']:
        name = clip['limb']
        pos, tangent = xyz(clip['position']), xyz(clip['tangent']).normalized()
        nominal_opening = xyz(clip['opening'])
        opening = (nominal_opening - tangent * nominal_opening.dot(tangent)).normalized()
        inside = layout['tubeRadius'] + 0.00080
        pieces.append(saddle(name + '_polymer', pos, tangent, opening, 0.0091, 0.0145, 0.019, 'accent'))
        pieces.append(saddle(name + '_liner', pos, tangent, opening, inside, 0.0093, 0.016, 'rubber'))
        back = pos - opening * 0.0136
        base = xyz((0.700, y_arm, -0.042)) if name == 'ret' else xyz((0.267, y_arm, pos.y * -1))
        pieces.append(beam(name + '_standoff', base, back, 0.018, 0.020, 'steel'))
        pieces.append(rbox(name + '_shoe', (0.037, 0.033, 0.015), 'body_dark', base, 0.004, 3))
    for x in (0.207, 0.418):
        for y in (0.929, 0.975):
            pieces.append(rbox('recessed_fastener', (0.012, 0.004, 0.012), 'steel',
                               xyz((x, y, 0.019)), 0.002, 3))
    return join(pieces, 'circuit_organizer')


if __name__ == '__main__':
    layout = json.loads(Path(sys.argv[-1]).read_text())
    reset()
    export([organizer(layout)], 'circuit_organizer.glb')

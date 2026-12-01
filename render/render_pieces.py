"""Preview renders of the inscribed xiangqi pieces.

    /opt/homebrew/bin/blender -b -P render/render_pieces.py -- [--samples N] [--preview]

Writes render/pieces-turn.png (two pieces, each turned four ways so every label faces the camera)
and render/pieces-coupon.png (the four test pieces, 3/4 view from above).
"""

import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import theme  # noqa: E402  (render/theme.py: the studio's first theme, which the site's renders show)

ROOT = os.path.join(HERE, "..")
VAR = os.path.join(ROOT, "out", "pieces", "variants")
PARTS = os.path.join(ROOT, "ref", "parts")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SAMPLES = int(argv[argv.index("--samples") + 1]) if "--samples" in argv else 64
S = 0.001

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
    scene.cycles.kernel_optimization_level = "OFF"
except Exception as e:
    print("GPU setup skipped:", e)
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = -0.9


def mat(name, color, rough=0.55, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


M = {"bronze": mat("bronze", (0.235, 0.175, 0.075), 0.45, 0.35),
     "white": mat("white", (0.74, 0.72, 0.67), 0.6),
     "black": mat("black", (0.018, 0.018, 0.02), 0.5),
     "table": mat("table", (0.16, 0.10, 0.06), 0.65)}
SIDE = {"red": {"text": "white", "disc": "white", "icon": "black"},
        "black": {"text": "black", "disc": "black", "icon": "white"}}


def load(path, material):
    bpy.ops.wm.stl_import(filepath=path, global_scale=S)
    ob = bpy.context.selected_objects[0]
    ob.data.materials.append(theme.material(path) or M[material])
    return ob


def piece(side, kind, x, y, turn_deg):
    name = "%s-%s" % (side, kind.lower())
    obs = [load(os.path.join(VAR, name + "-body.stl"), "bronze"),
           load(os.path.join(VAR, name + "-text.stl"), SIDE[side]["text"]),
           load(os.path.join(VAR, name + "-disc.stl"), SIDE[side]["disc"]),
           load(os.path.join(VAR, name + "-glyph.stl"), SIDE[side]["icon"]),
           load(os.path.join(VAR, name + "-bottom.stl"), SIDE[side]["text"])]
    bpy.ops.object.empty_add(location=(x * S, y * S, 4.5 * S))
    root = bpy.context.object
    for ob in obs:
        ob.parent = root
    root.rotation_euler = (0, 0, math.radians(turn_deg))
    return [root] + obs


def clear_pieces(objs):
    for ob in objs:
        bpy.data.objects.remove(ob, do_unlink=True)


bpy.ops.mesh.primitive_plane_add(size=2.0, location=(0, 0, 0))
bpy.context.object.data.materials.append(M["table"])
world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.78, 0.80, 0.84, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.2


def area(loc, rot, energy, size):
    bpy.ops.object.light_add(type="AREA", location=loc, rotation=rot)
    lt = bpy.context.object.data
    lt.energy, lt.size = energy, size


area((0.05, -0.20, 0.22), (math.radians(45), 0, math.radians(10)), 6, 0.25)
area((-0.20, -0.05, 0.12), (math.radians(-20), math.radians(-60), 0), 2.0, 0.3)
area((0.0, 0.10, 0.30), (math.radians(-20), 0, 0), 2.0, 0.4)


def camera(loc, target, ortho=None, lens=80):
    bpy.ops.object.camera_add(location=loc)
    cam = bpy.context.object
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    if ortho:
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = ortho
    else:
        cam.data.lens = lens
    scene.camera = cam
    return cam


def shoot(path, res):
    scene.render.resolution_x, scene.render.resolution_y = res
    if "--preview" in argv:
        scene.render.resolution_x //= 2
        scene.render.resolution_y //= 2
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("wrote", path)


# 1. every label: a slot at angle phi faces -y once the piece is turned by -phi
for side, kind in [("black", "General"), ("red", "Horse")]:
    objs = []
    for col, phi in enumerate((0, 90, 180, 270)):
        objs += piece(side, kind, (col - 1.5) * 25.0, 0, -phi)
    camera(Vector((0, -0.40, 0.11)), (0, 0, 0.004), ortho=0.106)
    shoot(os.path.join(HERE, "pieces-turn-%s-%s.png" % (side, kind.lower())), (1800, 620))
    clear_pieces(objs)

# 2. the test print: four real pieces, 3/4 from above
objs = []
for i, (side, kind, turn) in enumerate([("black", "General", -20), ("red", "Horse", 70),
                                        ("red", "Chariot", 160), ("black", "Soldier", 250)]):
    objs += piece(side, kind, (i - 1.5) * 27.0, 0, turn)
camera(Vector((0.03, -0.17, 0.11)), (0, 0, 0.003), lens=70)
shoot(os.path.join(HERE, "pieces-coupon.png"), (1800, 1000))
clear_pieces(objs)

# 3. both sides from above: what the tops look like on the board
objs = []
for row, side in enumerate(("black", "red")):
    for col, kind in enumerate(("Chariot", "Horse", "Elephant", "Advisor", "General", "Canon", "Soldier")):
        objs += piece(side, kind, (col - 3) * 25.0, (0.5 - row) * 27.0, 0)
cam = camera(Vector((0, 0, 0.5)), (0, 0, 0), ortho=0.19)
cam.rotation_euler = (0, 0, 0)
shoot(os.path.join(HERE, "pieces-tops.png"), (1800, 820))

clear_pieces(objs)

# 4. the undersides: each piece turned over about its y axis, showing its coin-style saying
objs = []
for row, side in enumerate(("black", "red")):
    for col, kind in enumerate(("Chariot", "Horse", "Elephant", "Advisor", "General", "Canon", "Soldier")):
        o = piece(side, kind, (col - 3) * 25.0, (0.5 - row) * 27.0, 0)
        o[0].rotation_euler = (0, math.pi, 0)
        objs += o
cam = camera(Vector((0, 0, 0.5)), (0, 0, 0), ortho=0.19)
cam.rotation_euler = (0, 0, 0)
shoot(os.path.join(HERE, "pieces-undersides.png"), (1800, 820))

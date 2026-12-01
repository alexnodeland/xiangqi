"""Preview renders of the folding board with the inscribed pieces.

    /opt/homebrew/bin/blender -b -P render/render_board.py -- [--samples N] [--preview]

render/board-play.png   set up for a game, faces up
render/board-open.png   flipped over, trays up, pieces stored in half A's squares
render/board-closed.png folded shut
render/board-tray-lineage.png  the storage tray up close: each well's character lineage
render/board-lid-guide.png     the lid's tray up close: the picture guide to the moves
"""

import json
import math
import os
import sys

import bpy
from mathutils import Euler, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import theme  # noqa: E402  (render/theme.py: the studio's first theme, which the site's renders show)

ROOT = os.path.join(HERE, "..")
B = os.path.join(ROOT, "out", "board")
VAR = os.path.join(ROOT, "out", "pieces", "variants")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SAMPLES = int(argv[argv.index("--samples") + 1]) if "--samples" in argv else 64
S = 0.001
# the board's dimensions come from its own build report, so a design change can't leave the renders behind
_P = json.load(open(os.path.join(ROOT, "out", "board", "report.json")))["params"]
T, WELL_D, PIECE_H, R_K = _P["T"], _P["WELL_D"], _P["PIECE_H"], _P["R_K"]
FACE = json.load(open(os.path.join(B, "face.json")))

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


M = {"cream": mat("cream", (0.62, 0.47, 0.39), 0.6), "brown": mat("brown", (0.10, 0.055, 0.02), 0.5),
     "white": mat("white", (0.74, 0.72, 0.67), 0.6), "bronze": mat("bronze", (0.235, 0.175, 0.075), 0.45, 0.35),
     "black": mat("black", (0.018, 0.018, 0.02), 0.5), "table": mat("table", (0.16, 0.10, 0.06), 0.65)}
BOARD_PARTS = {"body-A": "cream", "body-B": "cream", "field-A": "brown", "field-B": "brown", "lines-A": "white",
               "lines-B": "white", **{"%s-%s" % (t, h): "white" for h in "AB"
                  for t in ("numbers", "talk", "river", "palace")},
               "lineage": "brown", "guide": "brown"}
SIDE = {"red": {"text": "white", "disc": "white", "glyph": "black"},
        "black": {"text": "black", "disc": "black", "glyph": "white"}}


def load(path, material, parent):
    bpy.ops.wm.stl_import(filepath=path, global_scale=S)
    ob = bpy.context.selected_objects[0]
    ob.data.materials.append(theme.material(path) or M[material])
    ob.parent = parent
    return ob


def empty(name):
    bpy.ops.object.empty_add()
    e = bpy.context.object
    e.name = name
    return e


def board():
    """Both halves as two empties (so half A can be folded about the hinge axis)."""
    roots = {"A": empty("half A"), "B": empty("half B")}
    for k, m in BOARD_PARTS.items():
        h = "A" if (k.endswith("A") or k == "lineage") else "B"
        load(os.path.join(B, "board-%s.stl" % k), m, roots[h])
    return roots


def piece(side, kind, parent, loc, rot_z=0.0, upside_down=False):
    root = empty("%s %s" % (side, kind))
    root.parent = parent
    name = "%s-%s" % (side, kind.lower())
    for part, m in (("body", "bronze"), ("text", SIDE[side]["text"]), ("disc", SIDE[side]["disc"]),
                    ("glyph", SIDE[side]["glyph"])):
        load(os.path.join(VAR, "%s-%s.stl" % (name, part)), m, root)
    root.location = Vector(loc) * S
    root.rotation_euler = Euler((math.pi if upside_down else 0.0, 0.0, math.radians(rot_z)))
    return root


def clear():
    for ob in list(bpy.data.objects):
        if ob.type in ("MESH", "EMPTY"):
            bpy.data.objects.remove(ob, do_unlink=True)


def setup():
    bpy.ops.mesh.primitive_plane_add(size=3.0, location=(0, 0, 0))
    bpy.context.object.data.materials.append(M["table"])


world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.78, 0.80, 0.84, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.25
for loc, rot, energy, size in (((0.25, -0.45, 0.6), (math.radians(40), 0, math.radians(25)), 40, 0.6),
                               ((-0.5, 0.1, 0.4), (math.radians(-20), math.radians(-60), 0), 12, 0.8),
                               ((0.0, 0.3, 0.7), (math.radians(-25), 0, 0), 12, 0.8)):
    bpy.ops.object.light_add(type="AREA", location=loc, rotation=rot)
    bpy.context.object.data.energy, bpy.context.object.data.size = energy, size


def camera(loc, target, lens=55):
    for ob in [o for o in bpy.data.objects if o.type == "CAMERA"]:
        bpy.data.objects.remove(ob, do_unlink=True)
    bpy.ops.object.camera_add(location=loc)
    cam = bpy.context.object
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    scene.camera = cam


def shoot(path, res=(1800, 1200)):
    scene.render.resolution_x, scene.render.resolution_y = (res[0] // 2, res[1] // 2) if "--preview" in argv else res
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("wrote", path)


BACK = ["Chariot", "Horse", "Elephant", "Advisor", "General", "Advisor", "Elephant", "Horse", "Chariot"]
FILES = [23.0 * i for i in range(-4, 5)]


def start_position(parent, z):
    for side, sgn, rot in (("red", -1, 0.0), ("black", 1, 180.0)):
        for x, kind in zip(FILES, BACK):
            piece(side, kind, parent, (x, sgn * 103.5, z), rot)
        for x in (-69.0, 69.0):
            piece(side, "Canon", parent, (x, sgn * 57.5, z), rot)
        for x in FILES[::2]:
            piece(side, "Soldier", parent, (x, sgn * 34.5, z), rot)


# 1. play: faces up, standing on feet + hinge (lowest point z = -R_K)
setup()
lift = empty("lift")
lift.location = (0, 0, R_K * S)
roots = board()
for r in roots.values():
    r.parent = lift
start_position(lift, T + PIECE_H / 2)
camera(Vector((0.0, -0.50, 0.42)), (0, -0.01, 0), lens=48)
shoot(os.path.join(HERE, "board-play.png"))
clear()

# 2. open, trays up: the whole open board turned over about the y axis; pieces stand on half A's floor
setup()
flip = empty("flip")
flip.rotation_euler = (0, math.pi, 0)
flip.location = (0, 0, T * S)  # rims up at z = T; faces down on the table
roots = board()
for r in roots.values():
    r.parent = flip
for c in FACE["cells_a"]:
    # in the play frame a stored piece hangs from its well's floor (z = WELL_D) upside down
    piece(c["side"], c["kind"], flip, (c["x"], c["y"], WELL_D - PIECE_H / 2), 180.0, upside_down=True)
camera(Vector((0.0, -0.42, 0.40)), (0, -0.02, 0), lens=48)
shoot(os.path.join(HERE, "board-open.png"))
clear()

# 3. closed: half A folded 180 degrees about the hinge (x axis) under half B, then the case laid on the table
setup()
case = empty("case")
case.location = (0, 0, T * S)
roots = board()
for r in roots.values():
    r.parent = case
roots["A"].rotation_euler = (math.pi, 0, 0)
camera(Vector((0.30, -0.30, 0.25)), (0, 0.06, 0.005), lens=55)
shoot(os.path.join(HERE, "board-closed.png"))
clear()

# 4. the empty storage tray, trays up: the lineage must read upright from half A's far edge
setup()
flip = empty("flip")
flip.rotation_euler = (0, math.pi, 0)
flip.location = (0, 0, T * S)
roots = board()
for r in roots.values():
    r.parent = flip
for c in FACE["cells_a"][16:]:  # leave red's 16 out so their wells show
    piece(c["side"], c["kind"], flip, (c["x"], c["y"], WELL_D - PIECE_H / 2), 180.0, upside_down=True)
camera(Vector((0.0, -0.20, 0.22)), (0, -0.07, 0), lens=60)
shoot(os.path.join(HERE, "board-tray-lineage.png"))
clear()

# 5. the lid's tray, trays up: the move guide on half B's floor, read from the same seat as the lineage (A's side)
setup()
flip = empty("flip")
flip.rotation_euler = (0, math.pi, 0)
flip.location = (0, 0, T * S)
roots = board()
for r in roots.values():
    r.parent = flip
camera(Vector((0.0, -0.075, 0.33)), (0, 0.064, 0), lens=46)
shoot(os.path.join(HERE, "board-lid-guide.png"))

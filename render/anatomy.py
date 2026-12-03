"""The Build page's "what's on each piece" views: one real piece, the black chariot, seen the ways the captions
describe it.

    blender -b --python-exit-code 1 -P render/anatomy.py -- [--samples N] [--frames N]
    blender -b --python-exit-code 1 -P render/anatomy.py -- --board      (after the board is built)

Writes into render/anatomy/:
  top.png         straight down on the top: the oracle-bone 車
  bottom.png      straight down on the underside, the piece turned over: 前車之鑑
  board.png       red's palace, straight down: 九宫 with its readings, and the file numbers behind it
  side/0001.png   one turn of the piece seen from just above the table, so the rim's 车 jū and 車 geoi1 pass by;
  ...             src/site_assets.py encodes the frames into a looping video
Each view is rendered on a transparent background with the table as a shadow catcher; src/site_assets.py lays it
on the exact cream of the lineage tiles (#d8c3b2), which a color-managed render would shift.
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
OUT = os.path.join(HERE, "anatomy")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SAMPLES = int(argv[argv.index("--samples") + 1]) if "--samples" in argv else 48
FRAMES = int(argv[argv.index("--frames") + 1]) if "--frames" in argv else 72  # one turn: 3 s at 24 fps
RES = 480
S = 0.001
TILE = (0.69, 0.60, 0.53)  # the lineage tiles' cream, #d8c3b2 in linear light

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
    scene.cycles.kernel_optimization_level = "OFF"  # the optimized Metal kernels' background compile crashes Blender
except Exception as e:
    print("GPU setup skipped:", e)
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = -1.3
scene.render.resolution_x = scene.render.resolution_y = RES
scene.render.film_transparent = True
scene.render.image_settings.color_mode = "RGBA"


def mat(name, color, rough=0.55, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


M = {"bronze": mat("bronze", (0.235, 0.175, 0.075), 0.45, 0.35), "white": mat("white", (0.74, 0.72, 0.67), 0.6),
     "black": mat("black", (0.018, 0.018, 0.02), 0.5), "tile": mat("tile", TILE, 0.8)}

world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (*TILE, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.15
bpy.ops.mesh.primitive_plane_add(size=4.0, location=(0, 0, 0))  # big enough that no edge shows
bpy.context.object.data.materials.append(M["tile"])
bpy.context.object.is_shadow_catcher = True  # only the shadows reach the image


def load(path, material, parent):
    bpy.ops.wm.stl_import(filepath=path, global_scale=S)
    ob = bpy.context.selected_objects[0]
    ob.data.materials.append(theme.material(path) or M[material])
    ob.parent = parent
    return ob


if "--board" in argv:  # the Board row: red's palace seen straight down (九宫 and its readings, file numbers)
    B = os.path.join(ROOT, "out", "board")
    BM = {"cream": mat("cream", (0.69, 0.56, 0.47), 0.65), "brown": mat("brown", (0.15, 0.065, 0.017), 0.55),
          "line": mat("line", (0.88, 0.81, 0.69), 0.6)}
    scene.render.film_transparent = False
    scene.view_settings.exposure = 0.2  # a flat face in sunlight: the pieces' darker exposure would muddy it
    for part, m in (("body-A", "cream"), ("field-A", "brown"), ("lines-A", "line"), ("numbers-A", "line"),
                    ("talk-A", "line"), ("river-A", "line"), ("palace-A", "line")):
        path = os.path.join(B, "board-%s.stl" % part)
        bpy.ops.wm.stl_import(filepath=path, global_scale=S)
        bpy.context.selected_objects[0].data.materials.append(theme.material(path) or BM[m])
    bpy.ops.object.light_add(type="SUN", rotation=(math.radians(25), math.radians(-15), 0))
    bpy.context.object.data.energy = 3.0
    bpy.ops.object.camera_add(location=(0.0, -0.081, 0.3))  # red's palace, its name and readings, the numbers behind
    scene.camera = bpy.context.object
    scene.camera.data.type, scene.camera.data.ortho_scale = "ORTHO", 0.070
    scene.render.filepath = os.path.join(OUT, "board.png")
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print("wrote", scene.render.filepath)
    raise SystemExit(0)

bpy.ops.object.empty_add(location=(0, 0, 0))
root = bpy.context.object
for part, m in (("body", "bronze"), ("text", "black"), ("disc", "black"), ("glyph", "white"), ("bottom", "black")):
    load(os.path.join(VAR, "black-chariot-%s.stl" % part), m, root)
# the models are centered on z = 0: stand the piece on the table by its lowest point
ZS = [(ob.matrix_world @ Vector(c)).z for ob in root.children for c in ob.bound_box]
Z0, Z1 = min(ZS), max(ZS)
H = Z1 - Z0
root.location = (0, 0, -Z0)


def area(loc, energy, size):
    bpy.ops.object.light_add(type="AREA", location=loc)
    light = bpy.context.object
    light.rotation_euler = (Vector((0, 0, H / 2)) - light.location).to_track_quat("-Z", "Y").to_euler()
    light.data.energy, light.data.size = energy, size


area((0.06, -0.12, 0.16), 2.4, 0.2)
area((-0.14, -0.02, 0.08), 0.8, 0.25)
area((0.0, 0.12, 0.2), 0.8, 0.3)

bpy.ops.object.camera_add()
cam = bpy.context.object
cam.data.clip_start = 0.001  # the side view stands 8 cm from the piece, inside the default 10 cm
scene.camera = cam


def aim(loc, target, ortho=None):
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cam.data.type = "ORTHO" if ortho else "PERSP"
    if ortho:
        cam.data.ortho_scale = ortho
    else:
        cam.data.lens = 85


def shoot(path):
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("wrote", path)


os.makedirs(os.path.join(OUT, "side"), exist_ok=True)
# the top, straight down
aim((0, 0, 0.3), (0, 0, 0), ortho=0.032)
shoot(os.path.join(OUT, "top.png"))
# the underside: the piece turned over about y, so the saying's first character, 前, is at the top as it reads
root.rotation_euler = (0, math.pi, 0)
root.location = (0, 0, Z1)
shoot(os.path.join(OUT, "bottom.png"))
# the side: one full turn about the piece's axis, from a little above the table
root.rotation_euler = (0, 0, 0)
root.location = (0, 0, -Z0)
aim((0, -0.080, 0.016), (0, 0, H * 0.42))  # close and low (about 10 degrees): the whole rim shows
for f in range(FRAMES):
    root.rotation_euler = (0, 0, 2 * math.pi * f / FRAMES)
    shoot(os.path.join(OUT, "side", "%04d.png" % (f + 1)))

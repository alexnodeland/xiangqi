"""Animated loops for the README and the website: the pieces settling onto the board, a piece's layers,
the board folding shut, a flyover.

    blender -b -P render/animate.py -- [--only explode|fold|flyover|assemble] [--preview] [--keys FILE]

Frames go to out/anim/<name>/####.png; src/encode_animations.py turns them into MP4 + GIF in docs/media/.
Each loop starts and ends on the same frame so it repeats seamlessly.
"""

import json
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
B = os.path.join(ROOT, "out", "board")
ANIM = os.path.join(ROOT, "out", "anim")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ONLY = argv[argv.index("--only") + 1] if "--only" in argv else None
KEYS = argv[argv.index("--keys") + 1] if "--keys" in argv else None  # write the loops' keys there, render nothing
PREVIEW = "--preview" in argv
S = 0.001
# the board's dimensions come from its own build report, so a design change can't leave the renders behind
_P = json.load(open(os.path.join(ROOT, "out", "board", "report.json")))["params"]
T, WELL_D, PIECE_H, R_K = _P["T"], _P["WELL_D"], _P["PIECE_H"], _P["R_K"]
Z0 = -PIECE_H / 2  # a piece's underside, from its centre
FPS = 24
FACE = json.load(open(os.path.join(B, "face.json")))
SIDE = {"red": {"text": "white", "disc": "white", "glyph": "black"},
        "black": {"text": "black", "disc": "black", "glyph": "white"}}
BOARD_PARTS = {"body-A": "cream", "body-B": "cream", "field-A": "brown", "field-B": "brown", "lines-A": "line",
               "lines-B": "line", **{"%s-%s" % (t, h): "line" for h in "AB"
                  for t in ("numbers", "talk", "river", "palace")},
               "lineage": "brown", "guide": "brown"}


def mat(name, color, rough=0.55, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


def scene_setup(frames):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            sc.render.engine = engine
            break
        except TypeError:
            continue
    sc.render.resolution_x, sc.render.resolution_y = (480, 270) if PREVIEW else (1280, 720)
    sc.render.fps = FPS
    sc.frame_start, sc.frame_end = 1, frames
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.view_settings.exposure = -0.7
    try:
        sc.eevee.use_shadows = True
        sc.eevee.taa_render_samples = 32
    except AttributeError:
        pass
    world = bpy.data.worlds.new("w")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.80, 0.78, 0.74, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
    for loc, rot, energy, size in (((0.25, -0.45, 0.6), (math.radians(40), 0, math.radians(25)), 45, 0.6),
                                   ((-0.5, 0.1, 0.4), (math.radians(-20), math.radians(-60), 0), 14, 0.8),
                                   ((0.0, 0.3, 0.7), (math.radians(-25), 0, 0), 14, 0.8)):
        bpy.ops.object.light_add(type="AREA", location=loc, rotation=rot)
        bpy.context.object.data.energy, bpy.context.object.data.size = energy, size
    M = {"bronze": mat("bronze", (0.235, 0.175, 0.075), 0.45, 0.35), "white": mat("white", (0.74, 0.72, 0.67), 0.6),
         "black": mat("black", (0.018, 0.018, 0.02), 0.5), "cream": mat("cream", (0.62, 0.47, 0.39), 0.6),
         "brown": mat("brown", (0.10, 0.055, 0.02), 0.5), "line": mat("line", (0.74, 0.72, 0.67), 0.6),
         "steel": mat("steel", (0.62, 0.62, 0.64), 0.25, 1.0), "table": mat("table", (0.16, 0.10, 0.06), 0.65)}
    bpy.ops.mesh.primitive_plane_add(size=4.0, location=(0, 0, 0))
    bpy.context.object.data.materials.append(M["table"])
    return sc, M


def empty(name, parent=None):
    bpy.ops.object.empty_add()
    e = bpy.context.object
    e.name = name
    e.parent = parent
    return e


def load(path, material, parent):
    bpy.ops.wm.stl_import(filepath=path, global_scale=S)
    ob = bpy.context.selected_objects[0]
    ob.data.materials.append(theme.material(path) or material)
    ob.parent = parent
    return ob


def piece_parts(M, side, kind, parent):
    name = "%s-%s" % (side, kind.lower())
    parts = {}
    for part, m in (("body", "bronze"), ("text", SIDE[side]["text"]), ("disc", SIDE[side]["disc"]),
                    ("glyph", SIDE[side]["glyph"]), ("bottom", SIDE[side]["text"])):
        holder = empty(part, parent)
        load(os.path.join(VAR, "%s-%s.stl" % (name, part)), M[m], holder)
        parts[part] = holder
    return parts


def piece(M, side, kind, parent, loc, rot_z=0.0, upside_down=False):
    root = empty("%s %s" % (side, kind), parent)
    piece_parts(M, side, kind, root)
    root.location = Vector(loc) * S
    root.rotation_euler = (math.pi if upside_down else 0.0, 0.0, math.radians(rot_z))
    return root


def board(M, parent):
    halves = {"A": empty("half A", parent), "B": empty("half B", parent)}
    for k, m in BOARD_PARTS.items():
        h = "A" if (k.endswith("A") or k == "lineage") else "B"
        load(os.path.join(B, "board-%s.stl" % k), M[m], halves[h])
    return halves


def camera(loc, target, lens=55):
    bpy.ops.object.camera_add(location=loc)
    cam = bpy.context.object
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    bpy.context.scene.camera = cam
    return cam


def key(ob, attr, frame, value):
    setattr(ob, attr, value)
    ob.keyframe_insert(data_path=attr, frame=frame)


def fcurves(ob):
    """An object's F-curves. Blender 5's layered actions keep them in a channelbag for the object's action slot: the
    action.fcurves this script used to read is gone, and reading it as getattr(..., "fcurves", []) found nothing, so
    smooth() and the flyover's linear turn were skipped without a word (tests/test_animate.py runs the script to
    check the keys are what it asks for)."""
    ad = ob.animation_data
    if not ad or not ad.action:
        return []
    from bpy_extras import anim_utils

    bag = anim_utils.action_get_channelbag_for_slot(ad.action, ad.action_slot)
    return list(bag.fcurves) if bag else []


def smooth(ob):
    for fc in fcurves(ob):
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.easing = "EASE_IN_OUT"


def keys(name):
    """The loop's keys (each curve's frames, values, interpolation and easing) and where they put each keyed object,
    every 12th frame, added to the JSON file --keys names."""
    sc = bpy.context.scene
    obs = [ob for ob in sc.objects if fcurves(ob)]
    loop = {"frames": sc.frame_end, "objects": {ob.name: {"curves": [
        {"path": fc.data_path, "index": fc.array_index,
         "keys": [[k.co[0], k.co[1], k.interpolation, k.easing] for k in fc.keyframe_points]} for fc in fcurves(ob)],
        "at": {}} for ob in obs}}
    for f in range(1, sc.frame_end + 1, 12):
        sc.frame_set(f)
        for ob in obs:
            loop["objects"][ob.name]["at"][f] = {"location": list(ob.location), "rotation": list(ob.rotation_euler),
                                                 "scale": list(ob.scale)}
    data = json.load(open(KEYS)) if os.path.exists(KEYS) else {}
    data[name] = loop
    json.dump(data, open(KEYS, "w"))
    print("keys", name, len(obs), "objects")


def render(name):
    if KEYS:
        return keys(name)
    out = os.path.join(ANIM, name)
    os.makedirs(out, exist_ok=True)
    bpy.context.scene.render.filepath = os.path.join(out, "")
    bpy.context.scene.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(animation=True)
    print("rendered", name, bpy.context.scene.frame_end, "frames")


# --- 1. the exploded piece: turn, come apart, come back, flip to the coin underside, flip back --------------
def explode():
    n = 6 * FPS
    sc, M = scene_setup(n)
    spin = empty("spin")
    spin.location = (0, 0, 0.022)
    parts = piece_parts(M, "black", "Chariot", spin)
    # the sealed insides, as src/pieces.py builds them: the steel disc lies on its pocket's ceiling (z 2.2..3.2) and
    # the magnet hangs from it (z -3.8..2.2); hidden when assembled, they come out of the body when it opens up
    magnet = empty("magnet", spin)
    bpy.ops.mesh.primitive_cylinder_add(radius=2.0 * S, depth=6.0 * S, location=(0, 0, -0.8 * S))
    bpy.context.object.data.materials.append(M["steel"])
    bpy.context.object.parent = magnet
    weight = empty("weight", spin)
    bpy.ops.mesh.primitive_cylinder_add(radius=6.35 * S, depth=1.0 * S, location=(0, 0, 2.7 * S), vertices=96)
    bpy.context.object.data.materials.append(M["steel"])
    bpy.context.object.parent = weight
    out = {"glyph": (0, 0, 16), "disc": (0, 0, 9), "bottom": (0, 0, -9), "body": (0, 0, 0), "text": (0, 0, 0)}
    a, b, c, d = 1, int(0.18 * n), int(0.42 * n), int(0.62 * n)  # assembled, apart, hold, back together
    for part, (dx, dy, dz) in out.items():
        ob = parts[part]
        for f, k in ((a, 0), (b, 0), (int(0.30 * n), 1), (c, 1), (d, 0), (n, 0)):
            key(ob, "location", f, (dx * S * k, dy * S * k, dz * S * k))
        smooth(ob)
    for f, k in ((a, 0), (b, 0), (int(0.30 * n), 1), (c, 1), (d, 0), (n, 0)):
        key(magnet, "location", f, (0, 0, -18 * S * k))
        key(weight, "location", f, (0, 0, 5.5 * S * k))
        key(parts["text"], "scale", f, (1 + 0.22 * k, 1 + 0.22 * k, 1))
    smooth(magnet)
    smooth(weight)
    smooth(parts["text"])
    # spin a full turn while apart; then flip over (about x) to show the underside, and back
    key(spin, "rotation_euler", a, (0, 0, 0))
    key(spin, "rotation_euler", d, (0, 0, math.radians(360)))
    key(spin, "rotation_euler", int(0.72 * n), (0, 0, math.radians(360)))
    key(spin, "rotation_euler", int(0.82 * n), (math.pi, 0, math.radians(360)))
    key(spin, "rotation_euler", int(0.90 * n), (math.pi, 0, math.radians(360)))
    key(spin, "rotation_euler", n, (2 * math.pi, 0, math.radians(360)))
    smooth(spin)
    camera(Vector((0.0, -0.13, 0.062)), (0, 0, 0.025), lens=55)
    render("explode")


# --- 2. the board folds: the open case (trays up, pieces in their wells) closes and opens again --------------
def fold():
    n = 7 * FPS
    sc, M = scene_setup(n)
    flip = empty("flip")
    flip.rotation_euler = (0, math.pi, 0)
    flip.location = (0, 0, T * S)
    halves = board(M, flip)
    for cell in FACE["cells_a"]:
        piece(M, cell["side"], cell["kind"], halves["A"], (cell["x"], cell["y"], WELL_D - PIECE_H / 2), 180.0,
              upside_down=True)
    hb = halves["B"]
    for f, ang in ((1, 0), (int(0.15 * n), 0), (int(0.45 * n), -180), (int(0.62 * n), -180), (int(0.90 * n), 0),
                   (n, 0)):
        key(hb, "rotation_euler", f, (math.radians(ang), 0, 0))
    smooth(hb)
    camera(Vector((0.36, -0.46, 0.40)), (0, 0.0, 0.01), lens=50)
    render("fold")


# --- 3. flyover: one slow orbit round the board, set up for a game ----------------------------------------------
BACK = ["Chariot", "Horse", "Elephant", "Advisor", "General", "Advisor", "Elephant", "Horse", "Chariot"]
FILES = [23.0 * i for i in range(-4, 5)]


def flyover():
    n = 8 * FPS
    sc, M = scene_setup(n)
    lift = empty("lift")
    lift.location = (0, 0, R_K * S)
    board(M, lift)
    z = T + 4.5
    for side, sgn, rot in (("red", -1, 0.0), ("black", 1, 180.0)):
        for x, kind in zip(FILES, BACK):
            piece(M, side, kind, lift, (x, sgn * 103.5, z), rot)
        for x in (-69.0, 69.0):
            piece(M, side, "Canon", lift, (x, sgn * 57.5, z), rot)
        for x in FILES[::2]:
            piece(M, side, "Soldier", lift, (x, sgn * 34.5, z), rot)
    pivot = empty("pivot")
    bpy.ops.object.camera_add(location=(0, -0.36, 0.17))
    cam = bpy.context.object
    cam.parent = pivot
    cam.rotation_euler = (Vector((0, 0, 0.0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 40
    sc.camera = cam
    key(pivot, "rotation_euler", 1, (0, 0, 0))
    key(pivot, "rotation_euler", n + 1, (0, 0, math.radians(360)))
    for fc in fcurves(pivot):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
    render("flyover")


# --- 4. assemble: all 32 pieces hover above the board, settle onto their points rank by rank, lift away ------
def assemble():
    n = 8 * FPS
    sc, M = scene_setup(n)
    lift = empty("lift")
    lift.location = (0, 0, R_K * S)
    board(M, lift)
    z = T + 4.5
    starts = []
    for side, sgn, rot in (("red", -1, 0.0), ("black", 1, 180.0)):
        spots = [(x, 103.5, k) for x, k in zip(FILES, BACK)] + [(x, 57.5, "Canon") for x in (-69.0, 69.0)] + \
                [(x, 34.5, "Soldier") for x in FILES[::2]]
        for x, y, kind in spots:
            root = piece(M, side, kind, lift, (x, sgn * y, z), rot)
            starts.append((root, abs(y), x, rot))
    for root, ay, x, rot in starts:
        delay = int((0.06 + 0.22 * (ay - 34.5) / 69.0 + 0.04 * abs(x) / 92.0) * n)  # the front ranks land first
        high = z + 70 + 0.25 * ay
        land = min(delay + int(0.22 * n), int(0.62 * n))
        for f, zz, spin in ((1, high, 90), (delay, high, 90), (land, z, 0), (int(0.78 * n), z, 0),
                            (int(0.96 * n), high, 90), (n, high, 90)):
            key(root, "location", f, (x * S, root.location.y, zz * S))
            key(root, "rotation_euler", f, (0, 0, math.radians(rot + spin)))
        smooth(root)
    # the camera starts wide enough for the hovering pieces and drifts in as they settle, then back out as they lift
    wide = (Vector((0.26, -0.40, 0.33)), Vector((0, 0.0, 0.035)))
    close = (Vector((0.215, -0.345, 0.27)), Vector((0, -0.024, 0.0)))
    cam = camera(*wide, lens=42)
    for f, (loc, tgt) in ((1, wide), (int(0.08 * n), wide), (int(0.62 * n), close), (int(0.80 * n), close),
                          (int(0.97 * n), wide), (n, wide)):
        key(cam, "location", f, loc)
        key(cam, "rotation_euler", f, (tgt - loc).to_track_quat("-Z", "Y").to_euler())
    smooth(cam)
    render("assemble")


for name, fn in (("explode", explode), ("fold", fold), ("flyover", flyover), ("assemble", assemble)):
    if ONLY in (None, name):
        fn()

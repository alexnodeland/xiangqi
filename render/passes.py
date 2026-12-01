"""The site's renders as recolourable passes: each still re-rendered by its own script's scene, with what a browser
needs to rebuild it in any studio design (docs/js/renders.js).

    blender -b -P render/passes.py -- --shot play|tops|fold --mode passes|orig|lut --out DIR [--res 1200x800]
        [--samples 1024] [--rough 0.26] [--design default|strong] [--frames 1-168]

- mode passes: every slot's roughness set to --rough and its metalness to 0; a multilayer EXR of the light passes
  (diffuse and glossy, direct and indirect, without their colours), the glossy colour, the environment, three AOVs
  saying which filament slot owns each pixel (board, red, black: one slot per channel, antialiased) and three saying
  which inscription (a feature the studio can leave off, data/studio.json): side, saying, river / palace, numbers,
  talk / lineage, guide. The browser blends the glossy light between two roughnesses, so the two renders are the
  catalogue's own extremes, 0.26 (PLA Silk+) and 0.88 (PLA Matte): no finish is outside them.
- mode orig: the scene with its script's own materials (or --design's), Combined as EXR and as Blender's own PNG
- mode lut: Blender's view transform for the shot (AgX, its look, its exposure) baked into a 3D LUT over a log2 shaper
A shot is its script's scene exactly: render_board.py's "set up for a game" (play), render_pieces.py's "both sides
from above" (tops), animate.py's fold (fold, EEVEE). Everything is written under --out.
"""

import json
import math
import os
import sys
import time

import bpy
from mathutils import Euler, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
B = os.path.join(ROOT, "out", "board")
VAR = os.path.join(ROOT, "out", "pieces", "variants")
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def arg(k, d=None):
    return argv[argv.index(k) + 1] if k in argv else d


SHOT, MODE, OUT = arg("--shot", "play"), arg("--mode", "passes"), arg("--out")
OFF = set((arg("--off") or "").split(".")) - {""}  # orig mode: inscriptions left off, printed in the slot around them
SAMPLES, ROUGH, DESIGN = int(arg("--samples", "1024")), float(arg("--rough", "0.26")), arg("--design")
os.makedirs(OUT, exist_ok=True)
S = 0.001
_P = json.load(open(os.path.join(B, "report.json")))["params"]
T, WELL_D, PIECE_H, R_K = _P["T"], _P["WELL_D"], _P["PIECE_H"], _P["R_K"]
FACE = json.load(open(os.path.join(B, "face.json")))
STUDIO = json.load(open(os.path.join(ROOT, "data", "studio.json")))

# each shot's own settings, from its script
SHOTS = {
    "play": dict(
        engine="CYCLES",
        res="1200x800",
        exposure=-0.9,
        world=((0.78, 0.80, 0.84), 0.25),
        plane=3.0,
        lights=(
            ((0.25, -0.45, 0.6), (40, 0, 25), 40, 0.6),
            ((-0.5, 0.1, 0.4), (-20, -60, 0), 12, 0.8),
            ((0.0, 0.3, 0.7), (-25, 0, 0), 12, 0.8),
        ),
    ),
    "tops": dict(
        engine="CYCLES",
        res="1200x547",
        exposure=-0.9,
        world=((0.78, 0.80, 0.84), 0.2),
        plane=2.0,
        lights=(
            ((0.05, -0.20, 0.22), (45, 0, 10), 6, 0.25),
            ((-0.20, -0.05, 0.12), (-20, -60, 0), 2.0, 0.3),
            ((0.0, 0.10, 0.30), (-20, 0, 0), 2.0, 0.4),
        ),
    ),
    "fold": dict(
        engine="EEVEE",
        res="640x360",
        exposure=-0.7,
        world=((0.80, 0.78, 0.74), 0.6),
        plane=4.0,
        lights=(
            ((0.25, -0.45, 0.6), (40, 0, 25), 45, 0.6),
            ((-0.5, 0.1, 0.4), (-20, -60, 0), 14, 0.8),
            ((0.0, 0.3, 0.7), (-25, 0, 0), 14, 0.8),
        ),
    ),
}[SHOT]
RES = tuple(int(v) for v in arg("--res", SHOTS["res"]).split("x"))

# the scripts' materials, by slot: (linear base colour, roughness, metalness)
ORIG = {
    "cream": ((0.62, 0.47, 0.39), 0.6, 0.0),
    "brown": ((0.10, 0.055, 0.02), 0.5, 0.0),
    "white": ((0.74, 0.72, 0.67), 0.6, 0.0),
    "bronze": ((0.235, 0.175, 0.075), 0.45, 0.35),
    "black": ((0.018, 0.018, 0.02), 0.5, 0.0),
    "table": ((0.16, 0.10, 0.06), 0.65, 0.0),
}
SLOT_ORIG = {
    "board1": "cream",
    "board2": "brown",
    "board3": "white",
    "red1": "bronze",
    "red2": "white",
    "red3": "black",
    "black1": "bronze",
    "black2": "black",
    "black3": "white",
}
SLOTS = list(SLOT_ORIG)
BOARD_SLOT = {
    "body": 1,
    "field": 2,
    "lineage": 2,
    "guide": 2,
    "lines": 3,
    "numbers": 3,
    "talk": 3,
    "river": 3,
    "palace": 3,
}
PIECE_SLOT = {"body": 1, "disc": 2, "text": 2, "bottom": 2, "glyph": 3}
# the inscriptions the studio can leave off, by the part of the model each is (data/studio.json features)
FEATURES = ["side", "saying", "river", "palace", "numbers", "talk", "lineage", "guide"]
FEATURE_OF = {
    "text": "side",
    "bottom": "saying",
    "river": "river",
    "palace": "palace",
    "numbers": "numbers",
    "talk": "talk",
    "lineage": "lineage",
    "guide": "guide",
}
assert sorted(FEATURES) == sorted(f["id"] for f in STUDIO["features"])
OFF_SLOT = {f["id"]: f["off"] for f in STUDIO["features"]}
AOVS = ("slots_board", "slots_red", "slots_black", "feat_a", "feat_b", "feat_c")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = SHOTS["exposure"]
scene.render.resolution_x, scene.render.resolution_y = RES
scene.render.resolution_percentage = 100


def write_lut():
    """Blender's view transform as a 3D LUT: N^3 scene-linear colours on a log2 shaper (step 0 is 0, step i >= 1 is
    2^(lo + (hi - lo) i / (n - 1))), laid out N*N wide by N tall (r fastest, then g; b by row, bottom up), saved
    through the scene's colour management as an 8-bit PNG."""
    n, lo, hi = int(arg("--lutn", "33")), -12.0, 6.0
    img = bpy.data.images.new("lut", n * n, n, float_buffer=True, alpha=False)
    px = []

    def lin(i):
        return 0.0 if i == 0 else 2.0 ** (lo + (hi - lo) * i / (n - 1))

    for b in range(n):
        for g in range(n):
            for r in range(n):
                px += (lin(r), lin(g), lin(b), 1.0)
    img.pixels.foreach_set(px)
    s = scene.render.image_settings
    s.file_format, s.color_depth, s.color_mode = "PNG", "8", "RGB"
    path = os.path.join(OUT, "lut.png")
    img.save_render(path, scene=scene)
    json.dump(
        {
            "n": n,
            "lo": lo,
            "hi": hi,
            "exposure": SHOTS["exposure"],
            "view": scene.view_settings.view_transform,
            "look": scene.view_settings.look,
        },
        open(os.path.join(OUT, "lut.json"), "w"),
    )
    print("wrote", path)


if MODE == "lut":
    write_lut()
    sys.exit(0)

if SHOTS["engine"] == "CYCLES":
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
        scene.cycles.kernel_optimization_level = "OFF"  # the Metal compile crash (CLAUDE.md)
    except Exception as e:  # noqa: BLE001
        print("GPU setup skipped:", e)
else:
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    try:
        scene.eevee.use_shadows = True
        scene.eevee.taa_render_samples = 32
    except AttributeError:
        pass

world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (*SHOTS["world"][0], 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = SHOTS["world"][1]
for loc, rot, energy, size in SHOTS["lights"]:
    bpy.ops.object.light_add(type="AREA", location=loc, rotation=tuple(math.radians(a) for a in rot))
    bpy.context.object.data.energy, bpy.context.object.data.size = energy, size

vl = scene.view_layers[0]
if MODE == "passes":
    for p in (
        "use_pass_diffuse_direct",
        "use_pass_diffuse_indirect",
        "use_pass_diffuse_color",
        "use_pass_glossy_direct",
        "use_pass_glossy_indirect",
        "use_pass_glossy_color",
        "use_pass_environment",
        "use_pass_emit",
    ):
        if hasattr(vl, p):
            setattr(vl, p, True)
    for name in AOVS:
        a = vl.aovs.add()
        a.name, a.type = name, "COLOR"


def lin(h):
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


DESIGNED = json.load(open(os.path.join(ROOT, "render", "proto", "designs.json")))[DESIGN] if DESIGN else None


def slot_material(slot):
    if DESIGNED:
        h, rough, metal = DESIGNED[SLOTS.index(slot)]
        return lin(h), rough, metal
    return ORIG[SLOT_ORIG[slot]]


_mats = {}


def material(slot, feature=None):
    """The material of a slot's part: its colour and finish (or --rough with no metal, for the passes), and in the
    passes the AOVs that say which slot and which inscription each pixel is."""
    key = (slot, feature)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new("%s-%s" % key)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    col, rough, metal = ORIG["table"] if slot == "table" else slot_material(slot)
    if MODE == "passes" and slot != "table":
        rough, metal = ROUGH, 0.0
    b.inputs["Base Color"].default_value = (*col, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if MODE == "passes":
        onehot = {}
        if slot != "table":
            group, n = slot[:-1], int(slot[-1])
            onehot["slots_" + group] = n - 1
        if feature:
            i = FEATURES.index(feature)
            onehot["feat_" + "abc"[i // 3]] = i % 3
        for aov in AOVS:
            o = nt.nodes.new("ShaderNodeOutputAOV")
            o.aov_name = aov
            v = [0.0, 0.0, 0.0]
            if aov in onehot:
                v[onehot[aov]] = 1.0
            o.inputs["Color"].default_value = (*v, 1)
    _mats[key] = m
    return m


def empty(name, parent=None):
    bpy.ops.object.empty_add()
    e = bpy.context.object
    e.name = name
    e.parent = parent
    return e


def load(path, mat, parent):
    bpy.ops.wm.stl_import(filepath=path, global_scale=S)
    ob = bpy.context.selected_objects[0]
    ob.data.materials.append(mat)
    ob.parent = parent
    return ob


def board(parent):
    halves = {"A": empty("half A", parent), "B": empty("half B", parent)}
    parts = ["body-A", "body-B", "field-A", "field-B", "lines-A", "lines-B", "lineage", "guide"] + [
        "%s-%s" % (t, h) for h in "AB" for t in ("numbers", "talk", "river", "palace")
    ]
    for k in parts:
        h = "A" if (k.endswith("A") or k == "lineage") else "B"
        kind = k.split("-")[0]
        f = FEATURE_OF.get(kind)
        slot = OFF_SLOT[f] if f in OFF else BOARD_SLOT[kind]
        load(os.path.join(B, "board-%s.stl" % k), material("board%d" % slot, f), halves[h])
    return halves


def piece(side, kind, parent, loc, rot_z=0.0, upside_down=False, parts=("body", "text", "disc", "glyph"), flip_y=False):
    root = empty("%s %s" % (side, kind), parent)
    for part in parts:
        f = FEATURE_OF.get(part)
        slot = OFF_SLOT[f] if f in OFF else PIECE_SLOT[part]
        load(os.path.join(VAR, "%s-%s-%s.stl" % (side, kind.lower(), part)), material("%s%d" % (side, slot), f), root)
    root.location = Vector(loc) * S
    root.rotation_euler = Euler((math.pi if upside_down else 0.0, math.pi if flip_y else 0.0, math.radians(rot_z)))
    return root


def camera(loc, target, lens=None, ortho=None):
    bpy.ops.object.camera_add(location=loc)
    cam = bpy.context.object
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    if ortho:
        cam.data.type, cam.data.ortho_scale = "ORTHO", ortho
    else:
        cam.data.lens = lens
    scene.camera = cam
    return cam


BACK = ["Chariot", "Horse", "Elephant", "Advisor", "General", "Advisor", "Elephant", "Horse", "Chariot"]
FILES = [23.0 * i for i in range(-4, 5)]
bpy.ops.mesh.primitive_plane_add(size=SHOTS["plane"], location=(0, 0, 0))
bpy.context.object.data.materials.append(material("table"))
if SHOT == "play":  # render_board.py 1: faces up, standing on feet and hinge, set up for a game
    lift = empty("lift")
    lift.location = (0, 0, R_K * S)
    board(lift)
    for side, sgn, rot in (("red", -1, 0.0), ("black", 1, 180.0)):
        for x, kind in zip(FILES, BACK):
            piece(side, kind, lift, (x, sgn * 103.5, T + PIECE_H / 2), rot)
        for x in (-69.0, 69.0):
            piece(side, "Canon", lift, (x, sgn * 57.5, T + PIECE_H / 2), rot)
        for x in FILES[::2]:
            piece(side, "Soldier", lift, (x, sgn * 34.5, T + PIECE_H / 2), rot)
    camera(Vector((0.0, -0.50, 0.42)), (0, -0.01, 0), lens=48)
elif SHOT == "tops":  # render_pieces.py 3: both sides from above, an orthographic camera straight down
    for row, side in enumerate(("black", "red")):
        for col, kind in enumerate(("Chariot", "Horse", "Elephant", "Advisor", "General", "Canon", "Soldier")):
            piece(
                side,
                kind,
                None,
                ((col - 3) * 25.0, (0.5 - row) * 27.0, 4.5),
                0.0,
                parts=("body", "text", "disc", "glyph", "bottom"),
            )
    cam = camera(Vector((0, 0, 0.5)), (0, 0, 0), ortho=0.19)
    cam.rotation_euler = (0, 0, 0)
else:  # animate.py fold(): the open case, trays up, pieces in their wells, half B folding shut and open again
    n = 7 * 24
    scene.frame_start, scene.frame_end = 1, n
    scene.render.fps = 24
    flip = empty("flip")
    flip.rotation_euler = (0, math.pi, 0)
    flip.location = (0, 0, T * S)
    halves = board(flip)
    for cell in FACE["cells_a"]:
        piece(
            cell["side"],
            cell["kind"],
            halves["A"],
            (cell["x"], cell["y"], WELL_D - PIECE_H / 2),
            180.0,
            True,
            parts=("body", "text", "disc", "glyph", "bottom"),
        )
    hb = halves["B"]
    for f, ang in (
        (1, 0),
        (int(0.15 * n), 0),
        (int(0.45 * n), -180),
        (int(0.62 * n), -180),
        (int(0.90 * n), 0),
        (n, 0),
    ):
        hb.rotation_euler = (math.radians(ang), 0, 0)
        hb.keyframe_insert("rotation_euler", frame=f)
    camera(Vector((0.36, -0.46, 0.40)), (0, 0.0, 0.01), lens=50)

s = scene.render.image_settings
s.media_type = "MULTI_LAYER_IMAGE"
s.file_format = "OPEN_EXR_MULTILAYER"
s.color_depth = "32" if MODE == "passes" else "16"
tag = "%s-%s%s%s%s" % (
    SHOT,
    MODE,
    "-r%.2f" % ROUGH if MODE == "passes" else "",
    "-" + DESIGN if DESIGN else "",
    "-off" if OFF else "",
)
if SHOT == "fold":
    a, b = (int(v) for v in arg("--frames", "1-168").split("-"))
    frames = range(a, b + 1)
else:
    frames = [scene.frame_current]
t0 = time.time()
for f in frames:
    scene.frame_set(f)
    scene.render.filepath = os.path.join(OUT, "%s%s.exr" % (tag, "-%04d" % f if SHOT == "fold" else ""))
    bpy.ops.render.render(write_still=True)
    if MODE == "orig":  # the same render through Blender's own view transform
        s.media_type, s.file_format, s.color_depth = "IMAGE", "PNG", "8"
        bpy.data.images["Render Result"].save_render(scene.render.filepath[:-4] + ".png", scene=scene)
        s.media_type, s.file_format, s.color_depth = "MULTI_LAYER_IMAGE", "OPEN_EXR_MULTILAYER", "16"
print(
    "PROTO %s: %d frame(s) in %.1f s at %dx%d, %s"
    % (
        tag,
        len(frames),
        time.time() - t0,
        RES[0],
        RES[1],
        "%d samples" % SAMPLES if SHOTS["engine"] == "CYCLES" else "eevee 32",
    )
)

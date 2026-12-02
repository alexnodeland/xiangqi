"""The set as objects standing on the page (DIRECTION.md, "Objects on the substrate"): transparent stills, each the
first frame of a live view on the website, with only the object and its own shadow in the picture.

    blender -b --python-exit-code 1 -P render/objects.py -- [--shots piece,board-open,explode] [--samples N]
        [--width W] [--root CHECKOUT] [--out DIR]

Each shot is the scene its live view draws (docs/js/viewer.js, docs/js/loops.js), seen from the same camera, lit by
the same light: the key high at the viewer's upper left and a little behind the object, held against the camera, so
its shadow falls toward the lower right as every shadow on the page does; a low fill from the camera's right and a
faint rim from behind on the right; the room's light all round (RIG, which a test holds to viewer.js). The table is a
shadow catcher on a transparent film, so only the shadow reaches the image, and the view transform is Khronos PBR
Neutral, three.js's NeutralToneMapping, as the live views have it. src/objects_web.py makes the site's two WebP of each:
the object alone with its alpha (docs/img/obj/<shot>.webp) and its shadow as a mask (<shot>-shadow.webp), which the
page fills with its own shade (--obj-shade), as the live views' catchers are.

  piece       the black chariot standing on the table, as the landing page's piece viewer first shows it
  board-open  the open board turned over, trays up and empty, as the fold viewer first shows it
  explode     the black chariot as the printer makes it, apart (loops.js SHOTS.explode at its key frame)

and the Build page's five prints (print.html #dl), each from its own render's camera (render_pieces.py,
render_board.py), drawn in to the object and its shadow (CROP):

  pieces-coupon              print 1: the four test pieces, three-quarters from above
  hinge-coupon               print 2: the hinge test turned over, trays up, its lid half folded 60 degrees,
                             three-quarters from the front left
  pieces-turn-red-horse      print 3: the red horse turned four ways, every label to the camera
  pieces-turn-black-general  print 4: the black general, the same
  board-closed               print 5: the case shut

render/passes.py renders the same scenes as passes (its obj-<shot> shots), so js/renders.js shows each in the reader's
design: it catches the render without the catcher (<shot>-object.png), the object alone with its alpha.
"""

import json
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import theme  # noqa: E402  (render/theme.py: the studio's first theme, which the site shows without a design)

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(k, d=None):
    return argv[argv.index(k) + 1] if k in argv else d


ROOT = os.path.abspath(arg("--root", os.path.join(HERE, "..")))
VAR = os.path.join(ROOT, "out", "pieces", "variants")
B = os.path.join(ROOT, "out", "board")
OUT = arg("--out", os.path.join(HERE, "objects"))
SAMPLES = int(arg("--samples", "256"))
WIDTH = int(arg("--width", "1600"))
SHOTS = [s for s in arg("--shots", "piece,board-open,explode").split(",") if s]
# each print's camera's whole frame and half as much again round it (-0.25 to 1.25 of it), to measure CROP from
UNCROPPED = "--uncropped" in argv
S = 0.001
_P = json.load(open(os.path.join(B, "report.json")))["params"]
PIECE_H, T = _P["PIECE_H"], _P["T"]

# the light, in radians against the camera's own bearing (0: from the camera's side) and above the table: docs/js/
# viewer.js KEY and its fill and rim; strengths as three.js's (a sun's W/m2 is a directional light's intensity), and
# the room's light (three's RoomEnvironment at 0.6) as an even grey world
# a loop's camera on the page, where it stands free: animate.py's own, drawn back a little so nothing of the object is
# cut by the picture's edge (docs/js/loops.js SHOTS[...].clearCamera, held equal by a test)
CLEAR_CAMERA = {"explode": ((0.030, -0.0823, 0.0647), (0, 0, 0.0195))}
# the chariot as printed, apart (loops.js PRINTED): how far each part lifts (mm, up in print orientation), and turns
APART = {"s1": (0, 0), "disc": (2.5, -9), "s2": (16, 6), "magnet": (25, 11), "s3": (29, 14)}
SLICES = arg("--slices", os.path.join(HERE, "..", "out", "pieces", "slices"))
RIG = {"key": (-2.45, 1.18, 0.8), "fill": (0.9, 0.25, 0.28), "rim": (2.6, 0.45, 0.42), "world": 1.0, "soft": 9.0}
# each print's still drawn in from its render's whole frame to the object and its shadow (left, bottom, right, top,
# as shares of that frame, past its edges where the object is): the object with 7 % of its larger side round it, and
# its visible shadow with 2 % (measured from an --uncropped render). The camera stays where it stood; only its lens
# and shift change, so the still is that render, closer, with the room an object on the page needs
CROP = {
    "pieces-coupon": (-0.045, 0.166, 1.075, 0.852),
    "hinge-coupon": (0.111, -0.031, 0.902, 0.855),
    "pieces-turn-red-horse": (-0.028, 0.141, 1.027, 0.888),
    "pieces-turn-black-general": (-0.028, 0.141, 1.027, 0.888),
    "board-closed": (0.100, 0.108, 0.936, 0.815),
}
# the hinge test half folded: its lid (half B) turned this far about the hinge, toward shut
HINGE_FOLD = 60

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
    scene.cycles.kernel_optimization_level = "OFF"  # the optimised Metal kernels' background compile crashes Blender
except Exception as e:
    print("GPU setup skipped:", e)
scene.view_settings.view_transform = "Khronos PBR Neutral"
scene.view_settings.exposure = 0.0
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.color_depth = "16"

world = bpy.data.worlds.new("room")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 1, 1, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = RIG["world"]


def mat(name, color, rough=0.55, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


STEEL = mat("steel", (0.62, 0.62, 0.64), 0.25, 1.0)
BRUSHED = mat("brushed", (0.40, 0.41, 0.43), 0.4, 1.0)  # the steel disc (loops.js PRINTED's)
NICKEL = mat("nickel", (0.58, 0.56, 0.53), 0.18, 1.0)  # the magnet's plating


def clear():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)


def empty(name, parent=None):
    bpy.ops.object.empty_add()
    e = bpy.context.object
    e.name = name
    e.parent = parent
    return e


def load(path, parent):
    bpy.ops.wm.stl_import(filepath=path, global_scale=S)
    ob = bpy.context.selected_objects[0]
    ob.data.materials.append(theme.material(path) or STEEL)
    ob.parent = parent
    return ob


def piece(side, kind, parent):
    root = empty("%s-%s" % (side, kind), parent)
    parts = {}
    for part in ("body", "text", "disc", "glyph", "bottom"):
        p = os.path.join(VAR, "%s-%s-%s.stl" % (side, kind, part))
        if os.path.exists(p):
            parts[part] = load(p, root)
    return root, parts


def board(parent, prefix="board-"):
    """Both halves, each under its own empty (half B is the lid: the guide is in it, the lineage in half A). A part
    of another model of the board (the hinge test's hinge-coupon-*.stl) takes the board's own name, so it is coloured
    as the board's part and render/passes.py knows its slot."""
    halves = {"A": empty("halfA", parent), "B": empty("halfB", parent)}
    for f in sorted(os.listdir(B)):
        if f.startswith(prefix) and f.endswith(".stl"):
            name = "board-" + f[len(prefix):-4]
            h = "B" if name.endswith("-B") or name == "board-guide" else "A"
            bpy.ops.wm.stl_import(filepath=os.path.join(B, f), global_scale=S)
            ob = bpy.context.selected_objects[0]
            ob.name = ob.data.name = name
            ob.data.materials.append(theme.material(name) or STEEL)
            ob.parent = halves[h]
    return halves


def box(root):
    """World bounds of everything under root."""
    bpy.context.view_layer.update()
    pts = [ob.matrix_world @ Vector(c) for ob in root.children_recursive if ob.type == "MESH" for c in ob.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    return lo, hi


CATCHER = mat("catcher", (0.8, 0.8, 0.8), 0.9)  # render/passes.py reads every model's material, the catcher's too


def catcher(z):
    bpy.ops.mesh.primitive_plane_add(size=20.0, location=(0, 0, z))
    c = bpy.context.object
    c.name = "catcher"
    c.is_shadow_catcher = True
    c.data.materials.append(CATCHER)
    return c


def three(v):
    """A point in three.js's frame (y up) in Blender's (z up)."""
    return Vector((v[0], -v[2], v[1]))


def camera(loc, target, fov_y=None, lens=None, ortho=None):
    bpy.ops.object.camera_add(location=loc)
    cam = bpy.context.object
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cam.data.clip_start = 0.001
    if fov_y:  # three.js's lens: a vertical angle, whatever the box's width
        cam.data.sensor_fit = "VERTICAL"
        cam.data.angle_y = math.radians(fov_y)
    elif ortho:  # render_pieces.py's flat views: the frame's wider side, in metres
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = ortho
    else:  # Blender's: across a 36 mm sensor's width
        cam.data.sensor_fit = "AUTO"
        cam.data.lens = lens
    scene.camera = cam
    return cam


def crop(cam, w, h, box):
    """The camera drawn in to a part of its frame (box: left, bottom, right, top, as shares of the w x h frame, and
    past its edges where the object is): the same projection, closer (a longer lens or a smaller ortho scale, and a
    shift). Returns the part's size in pixels, its wider side the frame's width."""
    x0, y0, x1, y1 = box
    fw, fh = x1 - x0, y1 - y0
    pw, ph = w * fw, h * fh  # the part, in the frame's pixels
    cx, cy = (x0 + x1) / 2 - 0.5, (y0 + y1) / 2 - 0.5
    d = cam.data
    assert d.sensor_fit == "AUTO" and w >= h, "a frame wider than tall, its lens across its width"
    # the part's wider side, as a share of the frame's width (Blender's lens and shift are across the wider side)
    side = fw if pw >= ph else fh * h / w
    if d.type == "ORTHO":
        d.ortho_scale *= side
    else:
        d.lens /= side
    d.shift_x, d.shift_y = cx / side, cy * h / w / side
    k = w / max(pw, ph)
    return round(pw * k), round(ph * k)


def lights(cam_loc, target):
    """The rig, against the camera's bearing (Blender's: the direction from the target toward the camera, in x-y)."""
    o = Vector(cam_loc) - Vector(target)
    bearing = math.atan2(o.x, -o.y)  # three.js's atan2(x, z): 0 from the front, where the camera stands
    for name, (az, el, power) in ((k, RIG[k]) for k in ("key", "fill", "rim")):
        a = bearing + az
        d = Vector((math.cos(el) * math.sin(a), -math.cos(el) * math.cos(a), math.sin(el)))  # toward the light
        bpy.ops.object.light_add(type="SUN")
        sun = bpy.context.object
        sun.name = name
        sun.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        sun.data.energy = power
        sun.data.angle = math.radians(RIG["soft"]) if name == "key" else math.radians(20)
        sun.data.use_shadow = name == "key"


def shoot(name, w, h):
    """Twice: the object with its shadow on the catcher, then the object alone (the catcher unseen, still in the
    scene's light); src/objects_web.py takes the shadow as the difference, for the page to fill in its own shade."""
    scene.render.resolution_x, scene.render.resolution_y = w, h
    os.makedirs(OUT, exist_ok=True)
    c = bpy.data.objects["catcher"]
    for suffix, seen in (("", True), ("-object", False)):
        c.visible_camera = seen
        scene.render.filepath = os.path.join(OUT, name + suffix + ".png")
        bpy.ops.render.render(write_still=True)
        print("wrote", scene.render.filepath)
    c.visible_camera = True


def framed(name, w, h):
    """Shoot a print's still: its render's camera drawn in to CROP (unless --uncropped)."""
    w, h = crop(scene.camera, w, h, (-0.25, -0.25, 1.25, 1.25) if UNCROPPED else CROP[name])
    shoot(name, w, h)


def pieces_at(placed):
    """Pieces standing on the table as render_pieces.py places them: (side, kind, x mm, y mm, turn in degrees)."""
    for side, kind, x, y, turn in placed:
        root, _ = piece(side, kind, None)
        root.location = (x * S, y * S, PIECE_H / 2 * S)
        root.rotation_euler = (0, 0, math.radians(turn))
    catcher(0.0)


def frame_three(lo, hi, dist, elev):
    """viewer.js frame(): the camera above the box's centre and in front of it, by the box's diagonal."""
    c, size = (lo + hi) / 2, (hi - lo).length
    return c + Vector((0, -size * dist * 0.5, size * elev)), c


for shot in SHOTS:
    clear()
    if shot == "piece":  # viewer.js: the black chariot, centred, the camera framed by frame(…, 3.65, 1.22), fov 28
        root, _ = piece("black", "chariot", None)
        lo, hi = box(root)
        catcher(lo.z)
        loc, tgt = frame_three(lo, hi, 3.65, 1.22)
        camera(loc, tgt, fov_y=28)
        lights(loc, tgt)
        shoot("piece", WIDTH, WIDTH * 10 // 16)
    elif shot == "board-open":  # viewer.js: the open board turned over about its long axis, frame(…, 2.0, 1.0), fov 32
        flip = empty("flip")
        flip.rotation_euler = (0, math.pi, 0)
        board(flip)
        lo, hi = box(flip)
        flip.location.z = -lo.z
        lo, hi = box(flip)
        catcher(lo.z)
        loc, tgt = frame_three(lo, hi, 2.0, 1.0)
        camera(loc, tgt, fov_y=32)
        lights(loc, tgt)
        shoot("board-open", WIDTH, WIDTH * 9 // 16)
    elif shot == "explode":  # loops.js SHOTS.explode at its key frame: the chariot as printed, apart (PRINTED)
        # turned over onto its top face, as it prints: the three sections cut at the pauses (src/slice_pieces.py),
        # the steel disc over section 1's pocket, the magnet over section 2's, each part lifted and turned a little
        flip = empty("flip")
        flip.rotation_euler = (math.pi, 0, 0)
        flip.location.z = 4.5 * S
        sec = {k: empty(k, flip) for k in ("s1", "s2", "s3", "disc", "magnet")}
        for f in sorted(os.listdir(SLICES)):
            if f.startswith("black-chariot-") and f.endswith(".stl"):
                load(os.path.join(SLICES, f), sec[f[:-4].split("-")[-1]]).data.materials.clear()
                ob = bpy.context.selected_objects[0]
                ob.data.materials.append(theme.material("black-chariot-" + f[:-4].split("-")[2]))
                bpy.ops.object.shade_auto_smooth(angle=0.5)
        for n, (r, h, zc), m in (("disc", (6.35, 1.0, 2.7), BRUSHED), ("magnet", (2.0, 6.0, -0.8), NICKEL)):
            bpy.ops.mesh.primitive_cylinder_add(radius=r * S, depth=h * S, location=(0, 0, zc * S), vertices=128)
            c = bpy.context.object
            c.data.materials.append(m)
            c.parent = sec[n]
            bpy.ops.object.shade_smooth()
        for n, (lift, turn) in APART.items():  # up in print orientation is down the model's axis
            sec[n].location.z = -lift * S
            sec[n].rotation_euler.z = math.radians(turn)
        catcher(0.0)
        loc, tgt = CLEAR_CAMERA["explode"]
        camera(loc, tgt, lens=55)
        lights(loc, tgt)
        shoot("explode", WIDTH, WIDTH * 4 // 5)
    elif shot == "pieces-coupon":  # render_pieces.py's test print: four real pieces, 3/4 from above
        pieces_at([("black", "general", -40.5, 0, -20), ("red", "horse", -13.5, 0, 70),
                   ("red", "chariot", 13.5, 0, 160), ("black", "soldier", 40.5, 0, 250)])
        camera(Vector((0.03, -0.17, 0.11)), (0, 0, 0.003), lens=70)
        lights((0.03, -0.17, 0.11), (0, 0, 0.003))
        framed(shot, WIDTH, WIDTH * 10 // 18)
    elif shot in ("pieces-turn-red-horse", "pieces-turn-black-general"):  # render_pieces.py: one piece four ways
        side, kind = shot.split("-")[2:]
        pieces_at([(side, kind, (col - 1.5) * 25.0, 0, -phi) for col, phi in enumerate((0, 90, 180, 270))])
        camera(Vector((0, -0.40, 0.11)), (0, 0, 0.004), ortho=0.106)
        lights((0, -0.40, 0.11), (0, 0, 0.004))
        framed(shot, WIDTH, WIDTH * 620 // 1800)
    elif shot == "board-closed":  # render_board.py: half A folded under half B about the hinge, the case on the table
        case = empty("case")
        case.location = (0, 0, T * S)
        halves = board(case)
        halves["A"].rotation_euler = (math.pi, 0, 0)
        catcher(0.0)
        camera(Vector((0.30, -0.30, 0.25)), (0, 0.06, 0.005), lens=55)
        lights((0.30, -0.30, 0.25), (0, 0.06, 0.005))
        framed(shot, WIDTH, WIDTH * 2 // 3)
    elif shot == "hinge-coupon":  # the hinge test as the fold loop holds the case: turned over, trays up; its lid
        # (half B) turned HINGE_FOLD degrees about the hinge toward shut, half A on the table
        flip = empty("flip")
        flip.rotation_euler = (0, math.pi, 0)
        halves = board(flip, prefix="hinge-coupon-")
        halves["B"].rotation_euler = (math.radians(-HINGE_FOLD), 0, 0)
        lo, hi = box(flip)
        flip.location.z = -lo.z
        catcher(0.0)
        loc, tgt = (-0.105, -0.150, 0.115), (0.0, 0.004, 0.012)
        camera(Vector(loc), tgt, lens=60)
        lights(loc, tgt)
        framed(shot, WIDTH, WIDTH * 10 // 16)
    else:
        raise SystemExit("no shot %s" % shot)

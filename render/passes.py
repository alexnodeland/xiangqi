"""The site's renders as recolourable passes: each still rendered by its own script, with what a browser needs to
rebuild it in any studio design (docs/js/renders.js).

    blender -b --python-exit-code 1 -P render/passes.py -- --shots board-open,board-closed --out DIR
        [--modes lut,orig,default,strong,strong-off,passes] [--width 1200] [--samples 1024] [--frames 1-168[:12]]
        [--rough 0.26,0.5,0.88] [--root CHECKOUT]

A shot is its script's own scene, exactly: this runs the script (render_board.py, render_pieces.py, anatomy.py,
animate.py or objects.py, from --root's render/, whose out/ holds the models) with its render call caught. At the
shot's render the materials are reassigned by the models' own names (board-field-A, red-horse-text: a slot and an
inscription each, data/studio.json) and every mode is rendered into DIR/<shot>/:

- lut: Blender's view transform for the shot (AgX, its look, its exposure) as a 3D LUT over a log2 shaper
- orig: the script's own materials (and, in slots.json, the material it gives each slot); default, strong: the
  studio's first theme and a strongly different design (render/designs.json); strong-off: that with every
  inscription left off, printed in the slot around it. Combined as EXR and as Blender's own PNG.
- passes: every slot's roughness set to each of --rough and its metalness to 0; a multilayer EXR of the light passes
  (diffuse and glossy, direct and indirect, without their colours), the glossy colour, three AOVs saying which
  filament slot owns each pixel (board, red, black: one slot per channel, antialiased) and three saying which
  inscription: side, saying, river / palace, numbers, talk / lineage, guide. The browser blends the glossy light
  between the roughnesses, the catalogue's own extremes (0.26 PLA Silk+, 0.88 PLA Matte) and PLA Basic's 0.5.

A loop (animate.py) is a still of its key frame (KEY), in Cycles like the other stills; with --frames, the design
modes render that range of the loop in the script's own engine instead: the truth a live loop is measured against.
"""

import json
import os
import re
import sys
import time

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def arg(k, d=None):
    return argv[argv.index(k) + 1] if k in argv else d


# shot: (script, its arguments, what it renders: a file it writes, or an animation's name)
SHOTS = {
    "board-play": ("render_board.py", [], "board-play.png"),
    "board-open": ("render_board.py", [], "board-open.png"),
    "board-closed": ("render_board.py", [], "board-closed.png"),
    "board-tray-lineage": ("render_board.py", [], "board-tray-lineage.png"),
    "board-lid-guide": ("render_board.py", [], "board-lid-guide.png"),
    "pieces-turn-black-general": ("render_pieces.py", [], "pieces-turn-black-general.png"),
    "pieces-turn-red-horse": ("render_pieces.py", [], "pieces-turn-red-horse.png"),
    "pieces-coupon": ("render_pieces.py", [], "pieces-coupon.png"),
    "pieces-tops": ("render_pieces.py", [], "pieces-tops.png"),
    "pieces-undersides": ("render_pieces.py", [], "pieces-undersides.png"),
    "anatomy-top": ("anatomy.py", [], "top.png"),
    "anatomy-bottom": ("anatomy.py", [], "bottom.png"),
    "anatomy-side": ("anatomy.py", [], "side/0001.png"),
    "anatomy-board": ("anatomy.py", ["--board"], "board.png"),
    "fold": ("animate.py", ["--only", "fold"], "fold"),
    "flyover": ("animate.py", ["--only", "flyover"], "flyover"),
    "assemble": ("animate.py", ["--only", "assemble"], "assemble"),
    "explode": ("animate.py", ["--only", "explode"], "explode"),
}
# the objects standing on the page (render/objects.py, docs/img/obj/<shot>.webp): obj-<shot>, each its render without
# the catcher (the object alone, with its alpha); one run of the script makes them all
OBJECTS = ["pieces-coupon", "hinge-coupon", "pieces-turn-red-horse", "pieces-turn-black-general", "board-closed",
           "explode"]
SHOTS.update({"obj-" + o: ("objects.py", ["--shots", ",".join(OBJECTS)], o + "-object.png") for o in OBJECTS})
# a loop's key frame: the still that stands for it until its live loop takes over (docs/js/loops.js starts there)
KEY = {"fold": 50, "flyover": 1, "assemble": 134, "explode": 51}
# a site still laid on a flat colour rather than rendered on one (src/site_assets.py): the lineage tiles' cream
FLAT = {"anatomy-top": "#d8c3b2", "anatomy-bottom": "#d8c3b2", "anatomy-side": "#d8c3b2"}
# a still that stands on the page with its alpha (render/objects.py's): the browser keeps its coverage
ALPHA = {"obj-" + o for o in OBJECTS}

WANT = [s for s in (arg("--shots") or "").split(",") if s]
assert WANT and all(s in SHOTS for s in WANT), "--shots: some of %s" % ", ".join(SHOTS)
SCRIPT, SCRIPT_ARGS = SHOTS[WANT[0]][:2]
assert all(SHOTS[s][:2] == (SCRIPT, SCRIPT_ARGS) for s in WANT), "one script (and its arguments) per run"
OUT = arg("--out")
MODES = (arg("--modes") or "lut,orig,default,strong,strong-off,passes").split(",")
WIDTH = int(arg("--width", "1200"))
SAMPLES = int(arg("--samples", "1024"))
ROUGH = [float(r) for r in arg("--rough", "0.26,0.5,0.88").split(",")]
FRAMES = arg("--frames")
CHECKOUT = os.path.abspath(arg("--root", ROOT))

STUDIO = json.load(open(os.path.join(ROOT, "data", "studio.json")))
DESIGNS = json.load(open(os.path.join(ROOT, "render", "designs.json")))
SLOTS = ["board1", "board2", "board3", "red1", "red2", "red3", "black1", "black2", "black3"]
BOARD_SLOT = {"body": 1, "field": 2, "lineage": 2, "guide": 2, "lines": 3, "numbers": 3, "talk": 3, "river": 3,
              "palace": 3}
PIECE_SLOT = {"body": 1, "disc": 2, "text": 2, "bottom": 2, "glyph": 3}
FEATURES = ["side", "saying", "river", "palace", "numbers", "talk", "lineage", "guide"]
FEATURE_OF = {"text": "side", "bottom": "saying", "river": "river", "palace": "palace", "numbers": "numbers",
              "talk": "talk", "lineage": "lineage", "guide": "guide"}
assert sorted(FEATURES) == sorted(f["id"] for f in STUDIO["features"])
OFF_SLOT = {f["id"]: f["off"] for f in STUDIO["features"]}
AOVS = ("slots_board", "slots_red", "slots_black", "feat_a", "feat_b", "feat_c")
BOARD_RE = re.compile(r"^board-(%s)(-[AB])?(\.\d+)?$" % "|".join(BOARD_SLOT))
PIECE_RE = re.compile(r"^(red|black)-[a-z]+-(%s)(\.\d+)?$" % "|".join(PIECE_SLOT))


def part_of(ob):
    """(slot group, slot number, inscription or None) for a model the studio colours, else None (the table, the
    exploded piece's steel)."""
    m = BOARD_RE.match(ob.name)
    if m:
        return "board", BOARD_SLOT[m.group(1)], FEATURE_OF.get(m.group(1))
    m = PIECE_RE.match(ob.name)
    if m:
        return m.group(1), PIECE_SLOT[m.group(2)], FEATURE_OF.get(m.group(2))
    return None


def lin(h):
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def principled(m):
    return next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def new_material(name, col, rough, metal, aov=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = principled(m)
    b.inputs["Base Color"].default_value = (*col, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    for name, i in (aov or {}).items():
        o = m.node_tree.nodes.new("ShaderNodeOutputAOV")
        o.aov_name = name
        v = [0.0, 0.0, 0.0]
        v[i] = 1.0
        o.inputs["Color"].default_value = (*v, 1)
    return m


def write_lut(sc, out):
    """Blender's view transform as a 3D LUT: N^3 scene-linear colours on a log2 shaper (step 0 is 0, step i >= 1 is
    2^(lo + (hi - lo) i / (n - 1))), laid out N*N wide by N tall (r fastest, then g; b by row, bottom up), saved
    through the scene's colour management as an 8-bit PNG."""
    n, lo, hi = 33, -12.0, 6.0
    img = bpy.data.images.new("lut", n * n, n, float_buffer=True, alpha=False)
    px = []
    for b in range(n):
        for g in range(n):
            for r in range(n):
                px += [0.0 if i == 0 else 2.0 ** (lo + (hi - lo) * i / (n - 1)) for i in (r, g, b)] + [1.0]
    img.pixels.foreach_set(px)
    s = sc.render.image_settings
    s.media_type, s.file_format, s.color_depth, s.color_mode = "IMAGE", "PNG", "8", "RGB"
    img.save_render(os.path.join(out, "lut.png"), scene=sc)
    v = sc.view_settings
    json.dump({"n": n, "lo": lo, "hi": hi, "exposure": v.exposure, "view": v.view_transform, "look": v.look},
              open(os.path.join(out, "lut.json"), "w"))


def cycles(sc):
    sc.render.engine = "CYCLES"
    sc.cycles.use_denoising = True
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        sc.cycles.device = "GPU"
        sc.cycles.kernel_optimization_level = "OFF"  # the Metal compile crash (CLAUDE.md)
    except Exception as e:  # noqa: BLE001
        print("GPU setup skipped:", e)


def render(sc, path, passes=False):
    """Combined (or every pass) as a multilayer EXR, and Combined through Blender's own view transform as PNG."""
    s = sc.render.image_settings
    s.media_type, s.file_format = "MULTI_LAYER_IMAGE", "OPEN_EXR_MULTILAYER"
    s.color_depth, s.color_mode = ("32" if passes else "16"), "RGBA"
    sc.render.filepath = path + ".exr"
    bpy.ops.render.render(write_still=True)
    if not passes:
        s.media_type, s.file_format, s.color_depth = "IMAGE", "PNG", "8"
        s.color_mode = "RGBA" if sc.render.film_transparent else "RGB"
        bpy.data.images["Render Result"].save_render(path + ".png", scene=sc)


done = []


def shoot(shot, animation):
    sc = bpy.context.scene
    out = os.path.join(OUT, shot)
    os.makedirs(out, exist_ok=True)
    w, h = sc.render.resolution_x, sc.render.resolution_y
    if w > WIDTH:
        sc.render.resolution_x, sc.render.resolution_y = WIDTH, round(h * WIDTH / w)
    sc.render.resolution_percentage = 100
    meshes = [o for o in sc.objects if o.type == "MESH"]
    parts = {o: part_of(o) for o in meshes}
    own = {o: o.material_slots[0].material for o in meshes}
    print("PASSES %s: %d models the studio colours, %d it doesn't (%s)" % (
        shot, sum(1 for p in parts.values() if p), sum(1 for p in parts.values() if not p),
        ", ".join(sorted({o.name.split(".")[0] for o, p in parts.items() if not p}))))
    # the script's own material for each slot it uses: one each, or the slot isn't one colour in the script
    slots = {}
    for o, p in parts.items():
        if p:
            b = principled(own[o])
            mat = ([round(v, 4) for v in b.inputs["Base Color"].default_value[:3]],
                   round(b.inputs["Roughness"].default_value, 4), round(b.inputs["Metallic"].default_value, 4))
            k = "%s%d" % p[:2]
            assert slots.setdefault(k, mat) == mat, "%s: slot %s has two materials in the script" % (shot, k)
    json.dump({"slots": slots, "flat": FLAT.get(shot), "key": KEY.get(shot), "alpha": shot in ALPHA},
              open(os.path.join(out, "slots.json"), "w"), indent=1)
    cache = {}

    def assign(fn):
        for o, p in parts.items():
            if p:
                o.material_slots[0].material = fn(*p)

    def design(name, off=()):
        def fn(group, n, feature):
            k = (name, group, OFF_SLOT[feature] if feature in off else n)
            if k not in cache:
                hexa, rough, metal = DESIGNS[name][SLOTS.index("%s%d" % k[1:])]
                cache[k] = new_material("%s-%s%d" % k, lin(hexa), rough, metal)
            return cache[k]

        return fn

    def passes(rough):
        def fn(group, n, feature):
            k = ("passes", rough, group, n, feature)
            if k not in cache:
                aov = {"slots_" + group: n - 1}
                if feature:
                    i = FEATURES.index(feature)
                    aov["feat_" + "abc"[i // 3]] = i % 3
                col = slots["%s%d" % (group, n)][0]
                cache[k] = new_material("passes-%s%d-%s-%.2f" % (group, n, feature, rough), col, rough, 0.0, aov)
            return cache[k]

        return fn

    frames = None
    if animation and FRAMES:  # the loop's truth: these frames (a-b, or a-b:step) in the script's own engine, by design
        span, _, step = FRAMES.partition(":")
        a, b = (int(v) for v in span.split("-"))
        frames = range(a, b + 1, int(step or 1))
    elif animation:
        sc.frame_set(KEY[shot])
        cycles(sc)
    if sc.render.engine == "CYCLES":
        sc.cycles.samples = SAMPLES
    t0 = time.time()
    for mode in MODES:
        if mode == "lut":
            write_lut(sc, out)
        elif mode == "passes" and not frames:
            vl = sc.view_layers[0]
            for p in ("use_pass_diffuse_direct", "use_pass_diffuse_indirect", "use_pass_diffuse_color",
                      "use_pass_glossy_direct", "use_pass_glossy_indirect", "use_pass_glossy_color",
                      "use_pass_environment"):
                setattr(vl, p, True)
            for name in AOVS:
                if name not in vl.aovs:
                    a = vl.aovs.add()
                    a.name, a.type = name, "COLOR"
            for r in ROUGH:
                assign(passes(r))
                render(sc, os.path.join(out, "%s-passes-r%.2f" % (shot, r)), passes=True)
        elif mode != "passes":
            if mode == "orig":
                for o in meshes:
                    o.material_slots[0].material = own[o]
            else:
                name, _, off = mode.partition("-")
                assign(design(name, FEATURES if off else ()))
            tag = "%s-orig%s" % (shot, "" if mode == "orig" else "-" + mode)
            if frames:
                for f in frames:
                    sc.frame_set(f)
                    render(sc, os.path.join(out, "%s-%04d" % (tag, f)))
            else:
                render(sc, os.path.join(out, tag))
    print("PASSES %s: %s in %.1f s at %dx%d" % (shot, ",".join(MODES), time.time() - t0, sc.render.resolution_x,
                                               sc.render.resolution_y))
    done.append(shot)
    if sorted(done) == sorted(WANT):
        raise SystemExit(0)


def caught(*a, animation=False, **k):
    """The script's render call: a shot asked for is rendered in every mode; any other is skipped."""
    fp = bpy.context.scene.render.filepath
    name = os.path.basename(os.path.normpath(fp)) if animation else fp
    for shot in WANT:
        t = SHOTS[shot][2]
        if shot not in done and (name == t or name.endswith(os.sep + t)):
            shoot(shot, animation)
            break
    return {"CANCELLED"}


path = os.path.join(CHECKOUT, "render", SCRIPT)
src = open(path).read()
assert "bpy.ops.render.render(" in src, path
sys.argv = sys.argv[: sys.argv.index("--") + 1] + SCRIPT_ARGS if "--" in sys.argv else sys.argv + ["--"] + SCRIPT_ARGS
exec(compile(src.replace("bpy.ops.render.render(", "caught("), path, "exec"),
     {"__name__": "__main__", "__file__": path, "caught": caught})
raise SystemExit("shots the script never rendered: %s" % ", ".join(sorted(set(WANT) - set(done))))

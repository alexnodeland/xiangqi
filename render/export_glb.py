"""glTF models for the website: the 14 pieces and the folding board, Draco-compressed.

    blender -b -P render/export_glb.py

docs/models/<side>-<kind>.glb   one piece: body, side text, top disc, top glyph, underside saying
docs/models/board.glb           two nodes, "halfA" and "halfB" (one mesh per printed part, named after its
                                STL: board-river-A, ...), each pivoting on the hinge axis (x axis at the
                                origin), so the site can fold the board by rotating halfA about x
docs/models/<side>-chariot-sliced.glb   the chariot as the printer makes it (--only sliced, after
                                src/slice_pieces.py): three nodes, "s1", "s2", "s3", the sections cut at the
                                two print pauses, each with its parts named as the piece's own (Blender adds
                                .001 to a repeated name; the site reads a mesh's slot from its name without it)
"""

import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
VAR = os.path.join(ROOT, "out", "pieces", "variants")
B = os.path.join(ROOT, "out", "board")
DST = os.path.join(ROOT, "docs", "models")
os.makedirs(DST, exist_ok=True)
S = 0.001  # mm -> m
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ONLY = argv[argv.index("--only") + 1] if "--only" in argv else None  # pieces | board


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def mat(name, hexcol, rough=0.6, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*srgb(hexcol), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return {"bronze": mat("bronze", "#8a6f3a", 0.42, 0.45), "white": mat("white", "#e9e5da", 0.6),
            "black": mat("black", "#1c1b1a", 0.5), "cream": mat("cream", "#d8c3b2", 0.65),
            "brown": mat("brown", "#6b4421", 0.55), "line": mat("line", "#f1e8d6", 0.6)}


def load(path, material, parent):
    bpy.ops.wm.stl_import(filepath=path, global_scale=S)
    ob = bpy.context.selected_objects[0]
    ob.data.materials.append(material)
    ob.parent = parent
    bpy.ops.object.shade_auto_smooth(angle=0.6)
    return ob


def empty(name):
    bpy.ops.object.empty_add()
    e = bpy.context.object
    e.name = name
    return e


def export(path):
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=False, export_apply=True,
                              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                              export_yup=True)
    print("wrote", path, os.path.getsize(path) // 1024, "KB")


SIDE = {"red": {"text": "white", "disc": "white", "glyph": "black"},
        "black": {"text": "black", "disc": "black", "glyph": "white"}}
for side in ("red", "black") if ONLY in (None, "pieces") else ():
    for kind in ("general", "advisor", "elephant", "chariot", "horse", "canon", "soldier"):
        M = reset()
        root = empty("piece")
        name = "%s-%s" % (side, kind)
        for part, m in (("body", "bronze"), ("text", SIDE[side]["text"]), ("disc", SIDE[side]["disc"]),
                        ("glyph", SIDE[side]["glyph"]), ("bottom", SIDE[side]["text"])):
            load(os.path.join(VAR, "%s-%s.stl" % (name, part)), M[m], root)
        export(os.path.join(DST, name + ".glb"))

SLICES = argv[argv.index("--slices") + 1] if "--slices" in argv else os.path.join(ROOT, "out", "pieces", "slices")
for side in ("red", "black") if ONLY == "sliced" else ():
    M = reset()
    nodes = {k: empty("s%d" % k) for k in (1, 2, 3)}
    name = "%s-chariot" % side
    for part, m in (("body", "bronze"), ("text", SIDE[side]["text"]), ("disc", SIDE[side]["disc"]),
                    ("glyph", SIDE[side]["glyph"]), ("bottom", SIDE[side]["text"])):
        for k in (1, 2, 3):
            path = os.path.join(SLICES, "%s-%s-s%d.stl" % (name, part, k))
            if os.path.exists(path):
                ob = load(path, M[m], nodes[k])
                ob.name = "%s-%s" % (name, part)
    export(os.path.join(DST, name + "-sliced.glb"))

if ONLY in (None, "board"):
    M = reset()
    halves = {"A": empty("halfA"), "B": empty("halfB")}
    # one mesh per printed part, named after its STL (board-river-A, ...): the studio shows or hides each feature
    text = [("%s-%s" % (f, h), "line") for h in "AB" for f in ("numbers", "talk", "river", "palace")]
    for part, m in [("body-A", "cream"), ("field-A", "brown"), ("lines-A", "line"), ("lineage", "brown"),
                    ("body-B", "cream"), ("field-B", "brown"), ("lines-B", "line"), ("guide", "brown")] + text:
        h = "A" if part.endswith("A") or part == "lineage" else "B"
        load(os.path.join(B, "board-%s.stl" % part), M[m], halves[h])
    export(os.path.join(DST, "board.glb"))

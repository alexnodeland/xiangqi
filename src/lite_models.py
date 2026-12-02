"""The set's light models: the landing page's story (js/loops.js SHOTS.story) and the Build page's fold, flyover and
settling set drawn from fewer triangles (loops.js lite()).

    blender -b --python-exit-code 1 -P src/lite_models.py        (`just lite`; after `just site` remakes docs/models)

The site's models (docs/models/*.glb, render/export_glb.py) are cut from the print files and carry every curve of the
rim text and the well floors: about 3.5 million triangles for the board and its 32 pieces, which the story draws twice
a frame (the key light's shadow map and the view), 7 million a frame, every frame the reader scrolls. On the landing
page a piece is 25 to 120 pixels across; a phone's GPU draws those triangles for nothing (2026-12-02: half a second a
frame in software GL, the WebGL frame a phone pays). This reads each committed model, collapses each part's mesh to a
share of its triangles (QEM, Blender's Decimate), its shading as the export's (smooth within 0.6 rad), and writes
docs/models/lite/<name>.glb with the same nodes, names and materials, Draco-compressed as the export is. The chariot
the story takes apart (docs/models/<side>-chariot-sliced.glb) is seen close, and keeps every triangle.

docs/models/lite/lite.json records each light model's source (the sha-256 of the full model it was made from) and its
triangles before and after, so a remade full model with a stale light one fails tests/test_objects.py.
"""

import hashlib
import json
import os

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
SRC = os.path.join(ROOT, "docs", "models")
DST = os.path.join(SRC, "lite")
os.makedirs(DST, exist_ok=True)
PIECES = ["%s-%s" % (s, k) for s in ("red", "black")
          for k in ("general", "advisor", "elephant", "chariot", "horse", "canon", "soldier")]
# each part's share of its triangles, by the part's name (the last word of a piece's mesh, a board part's own): the
# well floors and the board's printed lines are seen close at the end of Learn, so they keep more; the undersides of
# the pieces never face the camera in the story
SHARE = {"body": 0.12, "text": 0.15, "disc": 0.12, "glyph": 0.2, "bottom": 0.08,
         "board-body": 0.16, "board-guide": 0.25, "board-lineage": 0.5, "board-field": 0.3, "board-talk": 0.3,
         "board-lines": 0.5, "board-river": 0.5, "board-palace": 0.5, "board-numbers": 0.5}
# but half A's body, whose wells' round walls are seen close (a collapsed one is a polygon with gaps), keeps them all
WHOLE = {"board-body-A"}
FLOOR = 400  # never fewer triangles than this in a part


def share(name):
    base = name.split(".")[0]
    if base in WHOLE:
        return 1.0
    if base.startswith("board-"):
        return SHARE.get(base.rsplit("-", 1)[0] if base[-2:] in ("-A", "-B") else base, 0.3)
    return SHARE.get(base.rsplit("-", 1)[-1], 0.15)


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def lite(name):
    src = os.path.join(SRC, name + ".glb")
    digest = hashlib.sha256(open(src, "rb").read()).hexdigest()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src, merge_vertices=True)
    before = after = 0
    for ob in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
        n = tris(ob)
        before += n
        r = max(share(ob.name), min(1.0, FLOOR / max(1, n)))
        if r < 1:
            bpy.context.view_layer.objects.active = ob
            m = ob.modifiers.new("lite", "DECIMATE")
            m.decimate_type, m.ratio, m.use_collapse_triangulate = "COLLAPSE", r, True
            bpy.ops.object.modifier_apply(modifier=m.name)
        for o in bpy.context.selected_objects:
            o.select_set(False)
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.shade_auto_smooth(angle=0.6)
        ob.select_set(False)
        after += tris(ob)
    out = os.path.join(DST, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=False, export_apply=True,
                              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                              export_yup=True)
    print("wrote %s: %d -> %d triangles, %d KB" % (out, before, after, os.path.getsize(out) // 1024))
    return {"triangles": [before, after], "source": "sha256:" + digest}


report = {n: lite(n) for n in ["board"] + PIECES}
with open(os.path.join(DST, "lite.json"), "w") as fh:
    json.dump(report, fh, indent=1, sort_keys=True)
    fh.write("\n")

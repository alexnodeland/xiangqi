"""The pauses chapter's drawing, from the real models: each print cut through, as it lies on the bed, into the small
blocks docs/js/pauses.js draws printed up to each pause (Alex, 2026-12-03: the diagram "more integrated with the actual
3D models", with "the precision of these diagrams as something like an engineering diagram").

    uv run --script src/cut_pauses.py [--root CHECKOUT-WITH-out/] [--out docs/models/pauses.glb]

Each print is turned the way it prints (print z up from the bed: the board face down, print z = T - z; the piece top
down, print z = Z1 - z) and cut by a vertical section plane, everything in front of it taken away, as an engineering
half section is drawn. A block is in its own frame: u along the section, v behind it (v >= 0), print z up.

- the piece: the red chariot through its axis (u = x, v = y), its parts decimated (the drawing is a few hundred pixels
  wide: 40k triangles of half a piece came to about 8k with no difference a reader can see);
- the lid (half B): a strip along the diagonal through the point (-46, 57.5), its magnet pocket at u = 0, as
  build-pauses.html's LR.board.lid cuts it;
- the other half (half A): the same strip through the point (-46, -34.5), its magnet pocket at u = 0 and the well whose
  cell lies on that diagonal from u = 5.26, as LR.board.tray cuts it.

Every part keeps its own name (meshSlot() and the drawing's colors know it by it); the faces the cut made are a part of
their own, "<name>__cut", which the drawing hatches. Each block's node carries its frame in its extras (the point it is
cut through, its turn, its extent). The glb is written here, positions and indices only (the page makes the normals),
so it needs no Blender; tests/pauses.test.mjs holds its cut faces to print.html's LR, which tests/build.test.mjs holds
to the CAD. The meshes come from `just pieces` and `just board` (out/), so run it after either changes.
"""
# /// script
# dependencies = ["numpy", "scipy", "trimesh==4.5.3", "shapely", "mapbox-earcut", "networkx", "rtree",
#                 "fast-simplification==0.1.9"]
# ///

import json
import math
import os
import struct
import sys

import numpy as np
import trimesh

argv = sys.argv[1:]


def arg(k, d=None):
    return argv[argv.index(k) + 1] if k in argv else d


ROOT = os.path.abspath(arg("--root", os.getcwd()))
OUT = arg("--out", os.path.join(os.getcwd(), "docs", "models", "pauses.glb"))
BOARD, PIECES = os.path.join(ROOT, "out", "board"), os.path.join(ROOT, "out", "pieces", "variants")

T, Z1 = 8.0, 4.5  # src/board.py T; src/pieces.py Z1 (the piece's top face)
FACE = ("body", "field", "lines", "numbers", "palace", "river", "talk")
# each block: its meshes (and how far to decimate each: the share of its triangles kept), the print's height (print z
# = it - z), the point it is cut through (CAD x, y), the frame's turn about z, and its extent in u and v
BLOCKS = {
    "piece": {"dir": PIECES, "flip": Z1, "at": [0.0, 0.0], "turn": 0.0, "u": [-11.5, 11.5], "v": [0.0, 11.5],
              "parts": {"red-chariot-body": 0.3, "red-chariot-disc": "prism", "red-chariot-glyph": "prism",
                        "red-chariot-text": 0.3, "red-chariot-bottom": 0.6}},
    "lid": {"dir": BOARD, "flip": T, "at": [-46.0, 57.5], "turn": 45.0, "u": [-8.0, 12.0], "v": [0.0, 12.0],
            "parts": dict({"board-%s-B" % p: 1 for p in FACE}, **{"board-guide": 1})},
    "tray": {"dir": BOARD, "flip": T, "at": [-46.0, -34.5], "turn": 45.0, "u": [-5.2, 17.0], "v": [0.0, 12.0],
             "parts": dict({"board-%s-A" % p: 1 for p in FACE}, **{"board-lineage": 1})},
}


def to_block(mesh, b):
    """CAD -> print (turned over about x: z up from the bed) -> the block's frame (u, v, print z)."""
    m = mesh.copy()
    flip = np.diag([1.0, -1.0, -1.0, 1.0])
    flip[2, 3] = b["flip"]
    m.apply_transform(flip)
    ax, ay = b["at"]
    m.apply_translation([-ax, ay, 0])  # the point, turned over with the rest (y -> -y)
    m.apply_transform(trimesh.transformations.rotation_matrix(math.radians(-b["turn"]), [0, 0, 1]))
    return m


def planes(b):
    return [([b["u"][0], 0, 0], [1, 0, 0]), ([b["u"][1], 0, 0], [-1, 0, 0]),
            ([0, b["v"][0], 0], [0, 1, 0]), ([0, b["v"][1], 0], [0, -1, 0])]


def crop(m, b):
    """Kept between the block's planes, each cut capped."""
    lo, hi = m.bounds
    for o, n in planes(b):
        d = np.dot(o, n)
        span = [np.dot(c, n) for c in (lo, hi)]
        if min(span) >= d - 1e-6:
            continue
        if max(span) <= d + 1e-6:
            return None
        m = m.slice_plane(o, n, cap=True)
        if m is None or not len(m.faces):
            return None
    return m


def split_cut(m, b):
    """The faces on a cutting plane facing out of the block (the cut), and the rest."""
    c, fn = m.triangles_center, m.face_normals
    on = np.zeros(len(m.faces), bool)
    for o, n in planes(b):
        n = np.asarray(n, float)
        on |= (np.abs(c @ n - np.dot(o, n)) < 1e-4) & (fn @ -n > 0.999)
    pick = lambda mask: m.submesh([np.where(mask)[0]], append=True) if mask.any() else None  # noqa: E731
    return pick(~on), pick(on)


def prism(m):
    """An inlay that is a prism (the top's disc and glyph: its 1 mm recess) made again from its outline, simplified
    within 0.02 mm: its outline's thousands of segments are what cost the triangles, and decimation keeps them."""
    from shapely.ops import unary_union
    z0, z1 = m.bounds[:, 2]
    planar, _ = m.section(plane_origin=[0, 0, (z0 + z1) / 2], plane_normal=[0, 0, 1]).to_planar(to_2D=np.eye(4))
    shape = unary_union([p for p in planar.polygons_full if p.area > 1e-4]).simplify(0.02)
    parts = [shape] if shape.geom_type == "Polygon" else list(shape.geoms)
    out = trimesh.util.concatenate([trimesh.creation.extrude_polygon(p, z1 - z0) for p in parts])
    out.apply_translation([0, 0, z0])
    return out


def decimate(m, keep):
    if keep >= 1:
        return m
    import fast_simplification
    v, f = fast_simplification.simplify(m.vertices, m.faces, target_reduction=1 - keep)
    return trimesh.Trimesh(v, f, process=True)


def write_glb(path, nodes):
    """A glTF 2.0 binary: one mesh per (name, mesh), positions (float32) and indices (uint16 where they fit), each
    block's node a parent carrying its frame in extras."""
    blob, views, accs, meshes, gl_nodes, scene = bytearray(), [], [], [], [], []

    def view(data, target):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), "target": target})
        blob.extend(data)
        return len(views) - 1

    for block, extras, parts in nodes:
        children = []
        for name, m in parts:
            v = np.asarray(m.vertices, np.float32)
            f = np.asarray(m.faces).reshape(-1)
            small = len(v) < 65536
            idx = f.astype(np.uint16 if small else np.uint32)
            pv = view(v.tobytes(), 34962)
            iv = view(idx.tobytes(), 34963)
            accs.append({"bufferView": pv, "componentType": 5126, "count": len(v), "type": "VEC3",
                         "min": [round(float(x), 5) for x in v.min(0)], "max": [round(float(x), 5) for x in v.max(0)]})
            accs.append({"bufferView": iv, "componentType": 5123 if small else 5125, "count": len(idx),
                         "type": "SCALAR"})
            meshes.append({"name": name, "primitives": [{"attributes": {"POSITION": len(accs) - 2},
                                                         "indices": len(accs) - 1}]})
            gl_nodes.append({"name": name, "mesh": len(meshes) - 1})
            children.append(len(gl_nodes) - 1)
        gl_nodes.append({"name": block, "children": children, "extras": extras})
        scene.append(len(gl_nodes) - 1)
    while len(blob) % 4:
        blob.append(0)
    gltf = {"asset": {"version": "2.0", "generator": "src/cut_pauses.py"}, "scene": 0, "scenes": [{"nodes": scene}],
            "nodes": gl_nodes, "meshes": meshes, "accessors": accs, "bufferViews": views,
            "buffers": [{"byteLength": len(blob)}]}
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    out = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(js) + 8 + len(blob))
    out += struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(blob), b"BIN\x00") + bytes(blob)
    with open(path, "wb") as fh:
        fh.write(out)


nodes = []
for block, b in BLOCKS.items():
    parts = []
    for part, keep in b["parts"].items():
        mesh = trimesh.load(os.path.join(b["dir"], part + ".stl"), force="mesh")
        mesh.merge_vertices()
        # (a prism is made again in the block's frame, where it stands straight up; the rest decimated as it is)
        m = crop(prism(to_block(mesh, b)) if keep == "prism" else to_block(decimate(mesh, keep), b), b)
        if m is None:
            continue
        skin, cut = split_cut(m, b)
        for name, sub in ((part, skin), (part + "__cut", cut)):
            if sub is not None and len(sub.faces):
                parts.append((name, sub))
        print("%-6s %-20s %6d faces (%5d cut)  z %.2f..%.2f" % (block, part, len(m.faces), 0 if cut is None else
              len(cut.faces), m.bounds[0, 2], m.bounds[1, 2]))
    extras = {k: b[k] for k in ("at", "turn", "u", "v")}
    nodes.append((block, extras, parts))
write_glb(OUT, nodes)
print("wrote %s, %d bytes, %d triangles" % (os.path.relpath(OUT), os.path.getsize(OUT),
      sum(len(m.faces) for _, _, ps in nodes for _, m in ps)))

"""The board's face in each script the Design page offers, as print meshes, for the Build page's downloads and the
site's 3D boards.

    PYTHONUNBUFFERED=1 /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd src/board_scripts.py
        (just board-scripts)

The released board (src/board.py) prints its river, palace and table talk in Mixed script: Mandarin in Simplified with
pinyin, Cantonese in Traditional with Jyutping. src/boardface.py lays the same parts out in each other script
(out/board/face.json `scripts`: hans, Simplified Mandarin; hant, Traditional Mandarin; yue, Traditional Cantonese).
Here each script's face is built as src/board.py builds the released one, by the same code (copied below, and held to
board.py's by tests/test_board_scripts.py): every part a prism of its outlines through the 1 mm inlay layer, in common
with the field, and the field the layer less the lines and every text part, so its pockets lie where that script's text
does; meshed with the same tolerances. The lines and the file numbers are the released board's own. The hinge test's
parts are the same, cut to its box (only its field and river reach it).

Each script ships as docs/models/script/<script>-board.json and <script>-hinge.json: every part that differs from the
release (each half's field, river, palace and talk; the hinge test's field and river), its top face as FreeCAD meshed it
(points in micrometers in the board's frame, each pair less the one before; triangles' corners, each less the one
before), as docs/models/tops/ ships a top's. A part is a prism, so its whole mesh is that face, the face again on the
layer's floor turned over, and a wall down each edge of its outline (docs/js/tops.js prism()); this script builds it
that way and checks it is closed, with the volume of FreeCAD's own mesh, and that each half's parts fill the layer.
Mixed is built the same way first and held to the released files' own meshes (docs/print/, or out/fallback/), part by
part, so the pipeline is the release's and a script's field fits the release's lines exactly.
Writes out/board/scripts.json, its report; a failed check fails the build.
"""

import ast
import json
import math
import os
import re
import sys
import zipfile

import FreeCAD as App
import MeshPart
import Part

V = App.Vector
ROOT = os.getcwd()
OUT = os.path.join(ROOT, "docs", "models", "script")
FACE = json.load(open(os.path.join(ROOT, "out", "board", "face.json"), encoding="utf-8"))
REPORT = os.path.join(ROOT, "out", "board", "scripts.json")
UM = 1000  # points a millimeter
os.makedirs(OUT, exist_ok=True)
checks = []


def check(name, ok, detail=""):
    checks.append({"check": name, "ok": bool(ok), "detail": detail})
    print("%s  %s  %s" % ("PASS" if ok else "FAIL", name, detail))


def assigned(path, names):
    """Top-level constants of a script, read without running it (plain and tuple assignments of literals)."""
    out = {}
    for node in ast.parse(open(path, encoding="utf-8").read()).body:
        if not isinstance(node, ast.Assign):
            continue
        for t in node.targets:
            pairs = zip(t.elts, node.value.elts) if isinstance(t, ast.Tuple) and isinstance(node.value, ast.Tuple) \
                else [(t, node.value)]
            for a, b in pairs:
                if isinstance(a, ast.Name) and a.id in names:
                    try:
                        out[a.id] = ast.literal_eval(b)
                    except ValueError:
                        pass
    return out


B = assigned(os.path.join(ROOT, "src", "board.py"), {"BX", "BY", "FX", "FY", "PITCH", "SEAM", "T", "INLAY", "CHAMFER",
                                                     "R_K", "DISC_D", "TEXT_FEATURES", "F_FIELD", "F_LINES"})
BX, BY, FX, FY, PITCH, SEAM, T, INLAY = (B[k] for k in ("BX", "BY", "FX", "FY", "PITCH", "SEAM", "T", "INLAY"))
CHAMFER, R_K, DISC_D, TEXT_FEATURES = B["CHAMFER"], B["R_K"], B["DISC_D"], B["TEXT_FEATURES"]
RANKS = [11.5 + PITCH * k for k in range(5)]  # board.py's
COUPON_Y = math.ceil(RANKS[0] + DISC_D / 2 + 1.5)  # board.py's hinge test: x -40..40, y -COUPON_Y..COUPON_Y
SCRIPT_FEATURES = ("river", "palace", "talk")  # what a script changes (data/studio.json scripts)


# --- src/board.py's own construction (tests/test_board_scripts.py holds these to its source) -------------------------
def blk(x0, x1, y0, y1, z0, z1):
    return Part.makeBox(x1 - x0, abs(y1 - y0), z1 - z0, V(x0, min(y0, y1), z0))


def fuse(shapes):
    shapes = [s for s in shapes if s is not None]
    return shapes[0].fuse(shapes[1:]).removeSplitter() if len(shapes) > 1 else shapes[0]


def polys_to_prism(polys, z0, z1):
    """GeoJSON-like polygons (outer ring + holes) -> one solid, z0..z1."""
    solids = []
    for p in polys:
        rings = p["coordinates"]
        face = Part.Face(Part.makePolygon([V(x, y, z0) for x, y in rings[0]]))
        for hole in rings[1:]:
            face = face.cut(Part.Face(Part.makePolygon([V(x, y, z0) for x, y in hole])))
        solids.extend(f.extrude(V(0, 0, z1 - z0)) for f in face.Faces)
    return fuse(solids)


def edge_cutter(which):
    """What a CHAMFER on the case's outer edges removes from one half: every edge of its block except the four on
    the river face, so the open board shows one continuous chamfer and the river seam stays square."""
    s = -1 if which == "A" else 1
    box = blk(-BX, BX, s * SEAM, s * BY, 0, T)
    outer = [e for e in box.Edges if not all(abs(v.Point.y - s * SEAM) < 1e-6 for v in e.Vertexes)]
    return box.cut(box.makeChamfer(CHAMFER, outer))


def mesh_data(shape, fine=False):
    m = MeshPart.meshFromShape(Shape=shape, LinearDeflection=0.02 if fine else 0.05,
                               AngularDeflection=0.25, Relative=False)
    pts, tris = m.Topology
    return [(p.x, p.y, p.z) for p in pts], [tuple(t) for t in tris], m


# --- a face's parts ---------------------------------------------------------------------------------------------------
EDGE_CUT = {w: edge_cutter(w) for w in ("A", "B")}
CROP = blk(-40, 40, -COUPON_Y, COUPON_Y, -R_K - 1, T + 1)


def face_parts(polys):
    """The inlay layer's parts as src/board.py makes them, for the face whose text parts are `polys` ({feature_half:
    polygons}): {"field A": solid, "river A": solid, …, "lines A": …, "numbers A": …}, and each half's layer."""
    parts, layers = {}, {}
    for which, s in (("A", -1), ("B", 1)):
        field = blk(-FX, FX, s * SEAM, s * FY, T - INLAY, T).cut(EDGE_CUT[which])
        lines = polys_to_prism(FACE["lines_" + which.lower()], T - INLAY, T).common(field)
        texts = {f: polys_to_prism(polys["%s_%s" % (f, which.lower())], T - INLAY, T).common(field)
                 for f in TEXT_FEATURES}
        brown = field.cut(lines)
        for t in texts.values():
            brown = brown.cut(t)
        parts["field " + which] = brown
        parts["lines " + which] = lines
        for f, t in texts.items():
            parts["%s %s" % (f, which)] = t
        layers[which] = field
    return parts, layers


def cap(mesh):
    """The top face of a prism's mesh: its points (x, y) and its triangles, turned to face up (+z)."""
    pts, tris = mesh.Topology
    top = [t for t in tris if all(abs(pts[i].z - T) < 1e-6 for i in t)]
    used = sorted({i for t in top for i in t})
    at = {i: k for k, i in enumerate(used)}
    xy = [(pts[i].x, pts[i].y) for i in used]
    out = []
    for a, b, c in top:
        (ax, ay), (bx, by), (cx, cy) = xy[at[a]], xy[at[b]], xy[at[c]]
        up = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0
        out.append((at[a], at[b], at[c]) if up else (at[a], at[c], at[b]))
    return xy, out


def prism(xy, tris, z0, z1):
    """The closed mesh of a part from its top face (docs/js/tops.js prism(), the same rule)."""
    n = len(xy)
    verts = [(x, y, z1) for x, y in xy] + [(x, y, z0) for x, y in xy]
    faces = list(tris) + [(a + n, c + n, b + n) for a, b, c in tris]
    count = {}
    for a, b, c in tris:
        for e in ((a, b), (b, c), (c, a)):
            count[e] = count.get(e, 0) + 1
    for (a, b) in count:
        if (b, a) not in count:
            faces += [(a, a + n, b + n), (a, b + n, b)]
    return verts, faces


def closed(faces):
    seen = {}
    for a, b, c in faces:
        for e in ((a, b), (b, c), (c, a)):
            seen[e] = seen.get(e, 0) + 1
    return all(v == 1 and seen.get((e[1], e[0])) == 1 for e, v in seen.items())


def deltas(values, stride):
    return values[:stride] + [values[i] - values[i - stride] for i in range(stride, len(values))]


def volume(verts, faces):
    return sum((verts[a][0] * (verts[b][1] * verts[c][2] - verts[b][2] * verts[c][1])
                - verts[a][1] * (verts[b][0] * verts[c][2] - verts[b][2] * verts[c][0])
                + verts[a][2] * (verts[b][0] * verts[c][1] - verts[b][1] * verts[c][0])) for a, b, c in faces) / 6


def shipped(name, solid, tag):
    """A part as shipped: its top face, checked as the closed prism the site makes of it."""
    fine = not name.startswith("field")  # board.py meshes the text and the lines finer than the field
    _, _, mesh = mesh_data(solid, fine=fine)
    xy, tris = cap(mesh)
    q = [(round(x * UM), round(y * UM)) for x, y in xy]
    verts, faces = prism([(x / UM, y / UM) for x, y in q], tris, T - INLAY, T)
    vol, ref = volume(verts, faces), mesh.Volume
    check("closed: %s %s" % (tag, name), closed(faces), "%d points, %d triangles" % (len(verts), len(faces)))
    check("volume: %s %s" % (tag, name), abs(vol - ref) < 0.002 * ref + 0.01,
          "%.3f mm3 as shipped, %.3f as FreeCAD meshed it (solid %.3f)" % (vol, ref, solid.Volume))
    return {"p": deltas([c for p in q for c in p], 2), "t": deltas([i for t in tris for i in t], 1),
            "volume_mm3": round(ref, 4)}, len(tris)


# --- the released files' own meshes (the base files the Build page remakes) -----------------------------------------
def released(file):
    """{part name: (volume mm3, triangles)} of a released 3MF's parts, from its model_settings.config and meshes."""
    for d in (os.path.join(ROOT, "docs", "print"), os.path.join(ROOT, "out", "fallback")):
        path = os.path.join(d, file)
        if os.path.exists(path):
            break
    else:
        return None
    z = zipfile.ZipFile(path)
    settings = z.read("Metadata/model_settings.config").decode()
    names = dict(re.findall(r'<part id="(\d+)"[^>]*>\s*<metadata key="name" value="([^"]*)"/>', settings))
    out = {}
    for f in [n for n in z.namelist() if n.startswith("3D/Objects/")]:
        text = z.read(f).decode()
        for m in re.finditer(r'<object id="(\d+)"[^>]*>\s*<mesh>(.*?)</mesh>', text, re.S):
            if m.group(1) not in names:
                continue
            body = m.group(2)
            vs = [tuple(map(float, v)) for v in re.findall(r'<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"', body)]
            ts = [tuple(map(int, t)) for t in re.findall(r'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"', body)]
            out[names[m.group(1)]] = (volume(vs, ts), len(ts))
    return out


# --- every script --------------------------------------------------------------------------------------------------
report = {"params": {"T": T, "INLAY": INLAY, "COUPON_Y": COUPON_Y, "UM": UM}, "scripts": {}}
print("mixed, as released ...")
mixed, layers = face_parts(FACE)
mixed_coupon = {k: v.common(CROP) for k, v in mixed.items() if k.split()[0] in ("field", "river", "lines")}
for file, parts in (("xiangqi-board.3mf", mixed), ("xiangqi-hinge-coupon.3mf", mixed_coupon)):
    rel = released(file)
    if rel is None:
        check("released_found: " + file, False, "neither docs/print/ nor out/fallback/ holds it (copy out/fallback/)")
        continue
    for name, solid in sorted(parts.items()):
        if name.split()[0] not in ("field", "lines") + SCRIPT_FEATURES:
            continue
        vol, n = mesh_data(solid, fine=not name.startswith("field"))[2].Volume, None
        rv, rn = rel.get(name, (None, None))
        check("as_released: %s %s" % (file, name), rv is not None and abs(vol - rv) < 0.001 * rv + 0.01,
              "%.3f mm3 built here, %s in the released file" % (vol, "%.3f" % rv if rv is not None else "none"))

for script in sorted(FACE.get("scripts", {})):
    print(script, "...")
    polys = {k: FACE[k] for k in FACE if re.match(r"(numbers|river|palace|talk)_[ab]$", k)}
    polys.update(FACE["scripts"][script])
    parts, layers = face_parts(polys)
    rep = {}
    for which in ("A", "B"):
        texts = {f: parts["%s %s" % (f, which)] for f in TEXT_FEATURES}
        text_v = sum(t.Volume for t in texts.values())
        total = parts["lines " + which].Volume + text_v + parts["field " + which].Volume
        check("face_fills_inlay_layer: %s %s" % (script, which), abs(total - layers[which].Volume) < 0.05,
              "lines %.0f + text %.0f + field %.0f = %.0f mm3" % (parts["lines " + which].Volume, text_v,
                                                                   parts["field " + which].Volume, total))
        check("text_features_present: %s %s" % (script, which), all(t.Volume > 1 for t in texts.values()),
              ", ".join("%s %.1f mm3" % (f, t.Volume) for f, t in texts.items()))
    board, hinge = {}, {}
    for name in ["%s %s" % (f, w) for w in "AB" for f in ("field",) + SCRIPT_FEATURES]:
        board[name], n = shipped(name, parts[name], script)
        rep[name] = {"triangles": n, "volume_mm3": board[name]["volume_mm3"]}
    for name in ["%s %s" % (f, w) for w in "AB" for f in ("field", "river")]:
        solid = parts[name].common(CROP)
        check("in_hinge_test: %s %s" % (script, name), solid.Volume > 1, "%.1f mm3" % solid.Volume)
        hinge[name], n = shipped(name, solid, script + " hinge")
        rep["hinge " + name] = {"triangles": n, "volume_mm3": hinge[name]["volume_mm3"]}
    for kind, data in (("board", board), ("hinge", hinge)):
        out = {"script": script, "what": kind, "unit_mm": 1 / UM, "z_mm": [T - INLAY, T], "parts": data}
        path = os.path.join(OUT, "%s-%s.json" % (script, kind))
        text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text + "\n")
        rep["%s_bytes" % kind] = len(text) + 1
        print("wrote", os.path.relpath(path, ROOT), (len(text) + 1) // 1024, "KB")
    report["scripts"][script] = rep

report.update({"checks": checks, "passed": sum(c["ok"] for c in checks), "failed": sum(not c["ok"] for c in checks)})
with open(REPORT, "w", encoding="utf-8") as fh:
    json.dump(report, fh, indent=1, ensure_ascii=False)
print("checks: %d passed, %d failed" % (report["passed"], report["failed"]))
if report["failed"]:  # freecadcmd ignores sys.exit, so a failed check exits hard
    sys.stdout.flush()
    os._exit(1)

"""The studio's other sets of tops as print meshes, for the studio's 3D view and its downloads.

    PYTHONUNBUFFERED=1 /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd src/top_sets.py   (just top-sets)

Every form a set in src/glyphs.py TOP_SETS puts on a piece in place of that piece's own top (TOPS) is built as
src/pieces.py builds a released top, by the same code (src/piece_top.py: the glyph extruded flush in its disc, filling
the body's 1 mm recess, with the same checks, meshed with the same tolerance), from the outlines `just art` wrote to
out/glyphs/tops/<set>/. A form is its character and script, made once however many tops it serves (seal 車 is both
sides' chariot), and a form that is already the piece's own top needs nothing.

Each form ships as docs/models/tops/<script>-<code point>.json: the glyph's and the disc's top faces as FreeCAD meshed
them (points in micrometers, x and y in the piece's own frame, each pair less the one before; triangles' corners, each
less the one before). A top is a prism, so its whole mesh is that
face, the same face turned over on the recess floor, and a wall along each edge of its outline (docs/js/tops.js
prism()); this script builds it that way too and checks it is closed, every edge shared by two faces running opposite
ways, with the volume of FreeCAD's own mesh. tests/tops.test.mjs checks the shipped files again, as the site reads them.
Writes out/pieces/top-sets.json, its report; a failed check fails the build.
"""

import ast
import json
import math
import os
import sys

ROOT = os.getcwd()
sys.path.insert(0, os.path.join(ROOT, "src"))
import piece_top  # noqa: E402

OUT = os.path.join(ROOT, "docs", "models", "tops")
REPORT = os.path.join(ROOT, "out", "pieces", "top-sets.json")
UM = 1000  # points a millimeter
os.makedirs(OUT, exist_ok=True)
os.makedirs(os.path.dirname(REPORT), exist_ok=True)
checks = []


def check(name, ok, detail=""):
    checks.append({"check": name, "ok": bool(ok), "detail": detail})
    print("%s  %s  %s" % ("PASS" if ok else "FAIL", name, detail))


def assigned(path, names):
    """Top-level constants of a script, read without running it (plain and tuple assignments)."""
    out = {}
    for node in ast.parse(open(path, encoding="utf-8").read()).body:
        if not isinstance(node, ast.Assign):
            continue
        for t in node.targets:
            pairs = zip(t.elts, node.value.elts) if isinstance(t, ast.Tuple) and isinstance(node.value, ast.Tuple) \
                else [(t, node.value)]
            for a, b in pairs:
                if isinstance(a, ast.Name) and a.id in names:
                    out[a.id] = ast.literal_eval(b)
    return out


G = assigned(os.path.join(ROOT, "src", "glyphs.py"), {"TOPS", "TOP_SETS"})
P = assigned(os.path.join(ROOT, "src", "pieces.py"), {"RECESS_R", "RECESS_Z", "Z1"})
R, Z0, Z1 = P["RECESS_R"], P["RECESS_Z"], P["Z1"]


def form_file(char, script):
    return "%s-%04x" % (script, ord(char))


def cap(mesh):
    """The top face of a prism's mesh: its points (x, y) and its triangles, turned to face up (+z)."""
    pts, tris = mesh.Topology
    top = [t for t in tris if all(abs(pts[i].z - Z1) < 1e-6 for i in t)]
    used = sorted({i for t in top for i in t})
    at = {i: k for k, i in enumerate(used)}
    xy = [(pts[i].x, pts[i].y) for i in used]
    out = []
    for a, b, c in top:
        (ax, ay), (bx, by), (cx, cy) = xy[at[a]], xy[at[b]], xy[at[c]]
        up = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0
        out.append((at[a], at[b], at[c]) if up else (at[a], at[c], at[b]))
    return xy, out


def prism(xy, tris):
    """The closed mesh of a top's part from its top face (docs/js/tops.js prism(), the same rule): the face at Z1, the
    face again at the recess floor turned over, and a wall down each edge only one triangle of the face has."""
    n = len(xy)
    verts = [(x, y, Z1) for x, y in xy] + [(x, y, Z0) for x, y in xy]
    faces = list(tris) + [(a + n, c + n, b + n) for a, b, c in tris]
    count = {}
    for a, b, c in tris:
        for e in ((a, b), (b, c), (c, a)):
            count[e] = count.get(e, 0) + 1
    for (a, b) in count:
        if (b, a) not in count:  # an edge of the outline, run as the face runs it
            faces += [(a, a + n, b + n), (a, b + n, b)]
    return verts, faces


def closed(faces):
    """Every edge in exactly two faces, once each way."""
    seen = {}
    for a, b, c in faces:
        for e in ((a, b), (b, c), (c, a)):
            seen[e] = seen.get(e, 0) + 1
    return all(v == 1 and seen.get((e[1], e[0])) == 1 for e, v in seen.items())


def deltas(values, stride):
    """Each value less the one `stride` before it (the first ones as they are): FreeCAD lists a face's points along its
    outline and its triangles nearly in order, so the differences are small numbers, a quarter fewer bytes."""
    return values[:stride] + [values[i] - values[i - stride] for i in range(stride, len(values))]


def volume(verts, faces):
    return sum((verts[a][0] * (verts[b][1] * verts[c][2] - verts[b][2] * verts[c][1])
                - verts[a][1] * (verts[b][0] * verts[c][2] - verts[b][2] * verts[c][0])
                + verts[a][2] * (verts[b][0] * verts[c][1] - verts[b][1] * verts[c][0])) for a, b, c in faces) / 6


needed = {}  # (char, script) -> the out/glyphs file to build it from, and the tops it serves
for name, tops in G["TOP_SETS"].items():
    for tid, (char, script, _what) in tops.items():
        if (char, script) == tuple(G["TOPS"][tid][:2]):
            continue  # the piece's own top
        src = os.path.join(ROOT, "out", "glyphs", "tops", name, tid + ".json")
        needed.setdefault((char, script), {"src": src, "tops": []})["tops"].append("%s %s" % (name, tid))
if not all(os.path.exists(v["src"]) for v in needed.values()):
    sys.exit("out/glyphs/tops isn't built: run `just art` first")

report = {}
for (char, script), job in sorted(needed.items()):
    data = json.load(open(job["src"], encoding="utf-8"))
    tag = "%s %s" % (script, char)
    glyph, disc = piece_top.top_parts(data, R, Z0, Z1, check, tag)
    out = {"char": char, "script": script, "what": data["what"], "unit_mm": 1 / UM, "z_mm": [Z0, Z1],
           "recess_r_mm": R}
    rep = {"tops": job["tops"]}
    for part, solid in (("glyph", glyph), ("disc", disc)):
        mesh = piece_top.mesh_of(solid)
        xy, tris = cap(mesh)
        q = [(round(x * UM), round(y * UM)) for x, y in xy]  # as shipped
        verts, faces = prism([(x / UM, y / UM) for x, y in q], tris)
        vol, ref = volume(verts, faces), mesh.Volume
        check("%s_closed: %s" % (part, tag), closed(faces), "%d points, %d triangles" % (len(verts), len(faces)))
        check("%s_volume: %s" % (part, tag), abs(vol - ref) < 0.002 * ref + 0.001,
              "%.3f mm3 as shipped, %.3f as FreeCAD meshed it (solid %.3f)" % (vol, ref, solid.Volume))
        if part == "glyph":
            reach = max(math.hypot(x, y) for x, y in xy)
            check("glyph_fits_top: " + tag, reach < R - 1.0, "reaches %.2f mm of the recess's %.3f" % (reach, R))
        out[part] = {"p": deltas([c for xy_ in q for c in xy_], 2), "t": deltas([i for t in tris for i in t], 1),
                     "volume_mm3": round(ref, 4)}
        rep[part] = {"points": len(xy), "triangles": len(tris), "volume_mm3": round(ref, 3)}
    path = os.path.join(OUT, form_file(char, script) + ".json")
    text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text + "\n")
    rep["bytes"] = len(text) + 1
    report[form_file(char, script)] = rep
    print("wrote", os.path.relpath(path, ROOT), rep["bytes"] // 1024, "KB")

stale = sorted(f for f in os.listdir(OUT) if f.endswith(".json") and f[:-5] not in report)
for f in stale:  # a form no set uses any more
    os.remove(os.path.join(OUT, f))
summary = {"params": {"RECESS_R": R, "RECESS_Z": Z0, "Z1": Z1, "UM": UM}, "forms": report, "removed": stale,
           "checks": checks, "passed": sum(c["ok"] for c in checks), "failed": sum(not c["ok"] for c in checks)}
with open(REPORT, "w", encoding="utf-8") as fh:
    json.dump(summary, fh, indent=1, ensure_ascii=False)
print("checks: %d passed, %d failed" % (summary["passed"], summary["failed"]))
if summary["failed"]:  # freecadcmd ignores sys.exit, so a failed check exits hard
    sys.stdout.flush()
    os._exit(1)

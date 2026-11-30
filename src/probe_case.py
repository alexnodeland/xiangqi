import json
import sys

import FreeCAD as App
import Mesh


def p(*a): sys.stdout.write(" ".join(str(x) for x in a) + "\n")
idx = json.load(open("ref/parts/index.json"))
case = [e for e in idx if e["object"] == "PieceCase"]
for e in case:
    p(e["part"], e["extruder"], [round(v, 2) for v in e["min"]], [round(v, 2) for v in e["max"]], e["tris"])
base = Mesh.Mesh("ref/parts/" + [e for e in case if e["part"] == "Case_Base"][0]["file"])
lid = Mesh.Mesh("ref/parts/" + [e for e in case if e["part"] == "Case_Lid"][0]["file"])
# knuckle layout along x: section the meshes with planes y = 0 (the hinge axis region) at z = 0
for name, m in (("base", base), ("lid", lid)):
    for y in (0.0, 1.5, -1.5):
        secs = m.crossSections([(App.Vector(0, y, 0), App.Vector(0, 1, 0))], 1e-4)[0]
        spans = []
        for poly in secs:
            xs = [q.x for q in poly]; zs = [q.z for q in poly]
            spans.append((round(min(xs), 2), round(max(xs), 2), round(min(zs), 2), round(max(zs), 2), len(poly)))
        spans.sort()
        p(name, "plane y=%.1f" % y, len(spans), spans[:12])
# profile of the hinge: section x = const through a knuckle of each
for x in (-80.0, -60.0, -40.0, -20.0, 0.0, 20.0):
    for name, m in (("base", base), ("lid", lid)):
        secs = m.crossSections([(App.Vector(x, 0, 0), App.Vector(1, 0, 0))], 1e-4)[0]
        near = []
        for poly in secs:
            ys = [q.y for q in poly]; zs = [q.z for q in poly]
            if min(abs(v) for v in ys) < 8:
                near.append((round(min(ys), 2), round(max(ys), 2), round(min(zs), 2), round(max(zs), 2), len(poly)))
        p("x=%.0f" % x, name, near[:6])

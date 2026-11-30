import json
import math

import FreeCAD as App
import Mesh

idx = json.load(open("ref/parts/index.json"))
def load(obj, part):
    e = [x for x in idx if x["object"] == obj and x["part"] == part][0]
    return Mesh.Mesh("ref/parts/" + e["file"])
m = load("Chariot", "Body1")
print("body vol %.2f area %.2f solid %s" % (m.Volume, m.Area, m.isSolid()))
# radial profile: for z levels, intersect with plane, get radii of polylines
for z in [-4.49, -4.4, -4.2, -4.0, -3.8, -3.5, -3.0, -2.0, -1.0, 0, 1, 2, 3.0, 3.4, 3.49, 3.6, 4.0, 4.3, 4.45, 4.49]:
    secs = m.crossSections([(App.Vector(0, 0, z), App.Vector(0, 0, 1))], 1e-4)[0]
    rs = []
    for poly in secs:
        r = [math.hypot(p.x, p.y) for p in poly]
        rs.append((round(min(r), 3), round(max(r), 3), len(poly)))
    rs.sort(key=lambda t: -t[1])
    print("z %+.2f" % z, rs[:4], "n", len(rs))

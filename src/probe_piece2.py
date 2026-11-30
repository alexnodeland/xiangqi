import json
import math

import FreeCAD as App
import Mesh

idx = json.load(open("ref/parts/index.json"))
bodies = {e["object"]: e for e in idx if e["extruder"] == "1"}
for name, e in bodies.items():
    m = Mesh.Mesh("ref/parts/" + e["file"])
    inl = [Mesh.Mesh("ref/parts/" + x["file"]) for x in idx if x["object"] == name and x["extruder"] in ("2", "3")]
    iv = sum(x.Volume for x in inl)
    print("%-9s body vol %.3f  inlays vol %.3f (n=%d)  body+inlays %.3f  solid %s" % (name, m.Volume, iv, len(inl), m.Volume + iv, m.isSolid()))
m = Mesh.Mesh("ref/parts/" + bodies["Chariot"]["file"])
for z in [1.3, 1.45, 1.5, 1.55, 1.6, 1.7, 1.8, 1.9]:
    secs = m.crossSections([(App.Vector(0, 0, z), App.Vector(0, 0, 1))], 1e-4)[0]
    print("z %.2f" % z, sorted([round(min(math.hypot(p.x, p.y) for p in poly), 3) for poly in secs]))
# disc volume r=8.918 h=1
print("disc r8.918 h1 vol %.3f" % (math.pi * 8.918**2))

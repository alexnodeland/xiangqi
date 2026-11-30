"""Export the original board's line inlay (Josh-3D) as 2-D polygons for calibrating our rebuilt grid."""
import json

import FreeCAD as App
import Mesh

idx = json.load(open("ref/parts/index.json"))
out = {}
for part in ("BoardTop_Inlay1", "BoardTop_Inlay2"):
    e = [x for x in idx if x["object"] == "GameBoard" and x["part"] == part][0]
    m = Mesh.Mesh("ref/parts/" + e["file"])
    secs = m.crossSections([(App.Vector(0, 0, 3.5), App.Vector(0, 0, 1))], 1e-4)[0]
    out[part] = [[(q.x, q.y) for q in poly] for poly in secs]
with open("ref/josh3d-grid-outline.json", "w") as fh:
    fh.write(json.dumps(out) + "\n")  # end with a newline, as the pre-commit hook expects
print("exported", {k: len(v) for k, v in out.items()})

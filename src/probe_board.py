import json
import sys

import FreeCAD as App
import Mesh


def p(*a): sys.stdout.write(" ".join(str(x) for x in a) + "\n")
idx = json.load(open("ref/parts/index.json"))
def load(obj, part):
    e = [x for x in idx if x["object"] == obj and x["part"] == part][0]
    return Mesh.Mesh("ref/parts/" + e["file"])
base = load("GameBoard", "BoardBase"); brown = load("GameBoard", "BoardtopBrown"); lines = load("GameBoard", "BoardTop_Inlay1")
p("base vol", round(base.Volume, 1), "bb", base.BoundBox)
p("brown vol", round(brown.Volume, 1), "bb", brown.BoundBox, "lines vol", round(lines.Volume, 2))
# magnet holes: horizontal sections of the base at several z
for z in [-3.9, -2.0, 0.0, 1.5, 2.0, 2.4, 2.6, 2.9, 3.5]:
    secs = base.crossSections([(App.Vector(0, 0, z), App.Vector(0, 0, 1))], 1e-4)[0]
    small = []
    for poly in secs:
        xs = [q.x for q in poly]; ys = [q.y for q in poly]
        w = max(xs) - min(xs)
        if w < 10: small.append((round((max(xs)+min(xs))/2, 2), round((max(ys)+min(ys))/2, 2), round(w, 2)))
    p("z", z, "holes", len(small), "diam", sorted({s[2] for s in small})[:4], "sample", small[:3])
# line width: section the line inlay at mid-height, along x = 0 (a file line) and y = -34.5 (a rank line)
secs = lines.crossSections([(App.Vector(0, 0, 3.5), App.Vector(0, 0, 1))], 1e-4)[0]
p("line polys", len(secs), "sizes", sorted(len(q) for q in secs)[-5:])
# measure the x-extent of the mesh where it crosses y = -46 (mid of a cell row): vertical file lines
pts = []
for poly in secs:
    for a, b in zip(poly, poly[1:]):
        if (a.y + 46) * (b.y + 46) < 0:
            t = (-46 - a.y) / (b.y - a.y); pts.append(round(a.x + t * (b.x - a.x), 3))
p("file-line edges at y=-46:", sorted(pts))
pts = []
for poly in secs:
    for a, b in zip(poly, poly[1:]):
        if (a.x - 11.5) * (b.x - 11.5) < 0:
            t = (11.5 - a.x) / (b.x - a.x); pts.append(round(a.y + t * (b.y - a.y), 3))
p("rank-line edges at x=11.5:", sorted(pts))

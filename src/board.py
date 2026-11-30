"""Folding xiangqi board that is its own case (remix of Josh-3D's magnetic board, CC BY-NC-SA).

Run headless from the project root (after src/glyphs.py and src/boardface.py):
    /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd src/board.py

Two halves hinge at the river. Playing: faces up, standing on their rims, feet and hinge. Packing: flip it
over (trays up), drop the pieces into half A's 32 wells, fold half B over. The halves close rim to rim; two
feet per half nest into recesses in the other, and two pairs of 4x6 catch magnets hold it shut.

Half A (y < 0) is a solid slab: 45 board magnets (4 x 6 mm) sealed under its points, and 32 wells, one per
piece, each showing that piece's lineage on its floor (oracle bone -> bronze -> seal -> modern). Half B (y > 0)
is the lid: 45 steel discs (1/2 inch, ~1 mm thick) sealed under its points, and the move guide inlaid on its
floor. Board magnets in both halves would repel each other when closed. Both sets are dropped in during print pauses.

Play frame: fold line = x axis at y = z = 0; faces up at z = T; rims at z = 0; the knuckles and feet reach
down to z = -R_K. Prints face down, open, in one go: the hinge is print-in-place (Josh-3D's case hinge,
scaled: short 45-degree cone pins in cone sockets, 0.45 mm clearance).
"""

import json
import math
import os
import sys

import FreeCAD as App
import MeshPart
import Part

V = App.Vector
ROOT = os.getcwd()
sys.path.insert(0, os.path.join(ROOT, "src"))
import bambu3mf  # noqa: E402

OUT = os.path.join(ROOT, "out", "board")
FACE = json.load(open(os.path.join(OUT, "face.json")))

# --- board (Josh-3D's: 225 x 246, field 210 x 231, grid pitch 23) ---------------------------------------------
BX, BY = 112.5, 123.0  # half-extents of the open board
FX, FY = 105.0, 115.5  # the brown field
PITCH = 23.0
FILES = [PITCH * i for i in range(-4, 5)]
RANKS = [11.5 + PITCH * k for k in range(5)]
SEAM = 0.2  # each half's river edge is SEAM from the fold line
T = 8.0  # half thickness; closed, the case is 2T = 16.0 thick (+ the hinge spine)
INLAY = 1.0  # the coloured face layer (field, lines, river text), as in the original
WALL, RIVER_WALL, FAR_WALL = 3.0, 3.6, 15.0
# --- magnets and steel ----------------------------------------------------------------------------------------
MAG_D, MAG_L, MAG_MOUTH = 4.09, 6.0, 5.0  # Josh-3D's 4 x 6 pocket (the mouth chamfer is for the catches)
MAG_POCKET, MAG_CAP = MAG_L + 0.2, 0.4  # sealed: pocket, then plastic over it on the well side
SKIN_A = T - MAG_CAP - MAG_POCKET  # 1.4 mm of plastic between a board magnet and a piece (original: 2.0)
# 1/2-inch (12.7 mm) steel strike-plate discs, the size Amazon stocks; 3/8-inch and 10 mm discs fit too. The board
# prints face down, so a disc of any thickness up to the pocket's lies against the 1.0 mm skin under the face.
DISC_D, DISC_T, SKIN_B = 13.2, 1.0, 1.0
DISC_POCKET, DISC_CAP = DISC_T + 0.4, 0.2  # deep enough for a disc with a self-adhesive backing too
DISC_WALL = 0.8  # least plastic around a disc pocket (the hinge notches, the edges, its neighbours)
GUIDE_T = 0.4  # the move guide inlay on the lid's floor
FLOOR_B = SKIN_B + DISC_POCKET + DISC_CAP + GUIDE_T  # 2.8
LAYER = 0.2
PAUSES = {"iron discs (half B)": SKIN_B + DISC_POCKET, "board magnets (half A)": SKIN_A + MAG_POCKET}  # print z
# --- pieces in storage ---------------------------------------------------------------------------------------
PIECE_D, PIECE_H = 21.4, 9.0
WELL_R, WELL_D = PIECE_D / 2 + 0.3, 4.8  # one well per piece in half A; 4.8 keeps 0.8 mm over the pieces
LINEAGE_T = 0.4  # the lineage inlay on each well's floor (two 0.2 mm layers)
# --- hinge (print-in-place, along the fold line) -------------------------------------------------------------
# Josh-3D's case hinge uses short self-supporting cone pins in cone sockets (src/probe_case.py); so does this:
# 45-degree cones print without support either way up, and 0.45 mm of clearance normal to the cone surface.
R_K = 3.5
N_KN, KN_X, KN_GAP = 7, 104.0, 0.5  # 0.5 mm between knuckles: little side play, still prints apart
PIN_RB, PIN_CLR = 2.6, 0.45  # cone pin base radius at the knuckle face; clearance normal to the cone
SOCKET_R = PIN_RB - KN_GAP + PIN_CLR * math.sqrt(2)  # socket radius at the neighbour's face
FILL_TIP = math.hypot(SEAM, R_K * math.sqrt(2) + SEAM)  # farthest point of a knuckle's 45-degree print fill
NOTCH_R = FILL_TIP + 0.4  # the other half is cut back to this radius around each knuckle
# --- feet, recesses, catches ---------------------------------------------------------------------------------
# each foot carries a round rubber bumper (8 mm, 2-2.5 mm thick, e.g. 3M Bumpon SJ5302) in a 1 mm seat; the feet are
# short enough that a 2 mm bumper meets the table level with the knuckles, and a thicker one lifts them just clear
BUMP_D, SEAT_D, SEAT_H, BUMP_T_MIN, BUMP_T_MAX = 8.0, 8.4, 1.0, 2.0, 2.5
FOOT_R, FOOT_CH = 5.2, 0.4
FOOT_H = R_K - (BUMP_T_MIN - SEAT_H)
RECESS_R, RECESS_H = FOOT_R + 0.35, FOOT_H + (BUMP_T_MAX - SEAT_H) + 0.2  # room for the thickest bumper
FOOT_Y = 115.0
CHAMFER = 0.8  # every outer edge of the case except the river's
FEET = {"A": [103.0, -80.0], "B": [-103.0, 80.0]}  # x of each half's feet; it has recesses under the other's
CATCH_X, CATCH_Y = [-55.0, 55.0], 116.0
# --- print ---------------------------------------------------------------------------------------------------
BED, DUAL_X = 256.0, 235.5  # X2D bed and the width both nozzles reach
TEXT_FEATURES = ("numbers", "talk", "river", "palace")  # the face's text parts (src/boardface.py), white
F_BASE, F_FIELD, F_LINES = 1, 2, 3  # cream body, brown field + lineage, white lines + river text

checks = []


def check(name, ok, detail=""):
    checks.append({"check": name, "ok": bool(ok), "detail": detail})
    print("%s  %s  %s" % ("PASS" if ok else "FAIL", name, detail))


def blk(x0, x1, y0, y1, z0, z1):
    return Part.makeBox(x1 - x0, abs(y1 - y0), z1 - z0, V(x0, min(y0, y1), z0))


def cyl_z(x, y, r, z0, z1):
    return Part.makeCylinder(r, z1 - z0, V(x, y, z0))


def cyl_x(r, x0, x1):
    return Part.makeCylinder(r, x1 - x0, V(x0, 0, 0), V(1, 0, 0))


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


# --- hinge segments ------------------------------------------------------------------------------------------
SEG_L = (2 * KN_X - (N_KN - 1) * KN_GAP) / N_KN
SEGS = [(-KN_X + i * (SEG_L + KN_GAP), -KN_X + i * (SEG_L + KN_GAP) + SEG_L, "A" if i % 2 == 0 else "B")
        for i in range(N_KN)]


def knuckle(x0, x1, owner):
    """Barrel around the fold line plus a 45-degree fill into the owner's wall, so it prints face down
    without support (the fill sits on the print-underside, +z here)."""
    s = -1 if owner == "A" else 1  # owner's side of the fold line
    c = R_K / math.sqrt(2)
    tri = [V(x0, -s * c, c), V(x0, s * SEAM, R_K * math.sqrt(2) + SEAM), V(x0, s * SEAM, 0), V(x0, -s * c, c)]
    fill = Part.Face(Part.makePolygon(tri)).extrude(V(x1 - x0, 0, 0))
    return cyl_x(R_K, x0, x1).fuse(fill)


CELLS = [(c["x"], c["y"]) for c in FACE["cells_a"]]


def edge_cutter(which):
    """What a CHAMFER on the case's outer edges removes from one half: every edge of its block except the four on
    the river face, so the open board shows one continuous chamfer and the river seam stays square."""
    s = -1 if which == "A" else 1
    box = blk(-BX, BX, s * SEAM, s * BY, 0, T)
    outer = [e for e in box.Edges if not all(abs(v.Point.y - s * SEAM) < 1e-6 for v in e.Vertexes)]
    return box.cut(box.makeChamfer(CHAMFER, outer))


EDGE_CUT = {w: edge_cutter(w) for w in ("A", "B")}


def half(which):
    s = -1 if which == "A" else 1
    body = blk(-BX, BX, s * SEAM, s * BY, 0, T)
    adds, cuts = [], []
    pts = [(x, s * y) for x in FILES for y in RANKS]
    if which == "A":  # solid slab: a well per piece, magnets sealed under the points
        cuts += [cyl_z(x, y, WELL_R, -0.01, WELL_D) for x, y in CELLS]
        cuts += [cyl_z(x, y, MAG_D / 2, MAG_CAP, MAG_CAP + MAG_POCKET) for x, y in pts]
    else:  # lid: open tray, iron discs sealed under the points
        body = body.cut(blk(-(BX - WALL), BX - WALL, s * (SEAM + RIVER_WALL), s * (BY - FAR_WALL), 0, T - FLOOR_B))
        cuts += [cyl_z(x, y, DISC_D / 2, T - SKIN_B - DISC_POCKET, T - SKIN_B) for x, y in pts]
    for fx in FEET[which]:  # feet, chamfered at the tip, each with a seat for a rubber bumper
        adds.append(cyl_z(fx, s * FOOT_Y, FOOT_R, -FOOT_H + FOOT_CH, 0.01).fuse(
            Part.makeCone(FOOT_R - FOOT_CH, FOOT_R, FOOT_CH, V(fx, s * FOOT_Y, -FOOT_H))))
        cuts.append(cyl_z(fx, s * FOOT_Y, SEAT_D / 2, -FOOT_H - 0.01, -FOOT_H + SEAT_H))
    other = "B" if which == "A" else "A"
    for fx in FEET[other]:  # recesses for the other half's feet, mouth chamfered
        cuts += [cyl_z(fx, s * FOOT_Y, RECESS_R, -0.01, RECESS_H),
                 Part.makeCone(RECESS_R + 0.4, RECESS_R, 0.4, V(fx, s * FOOT_Y, -0.01))]
    for cx in CATCH_X:  # catch magnet pockets, flush with the rim
        cuts += [cyl_z(cx, s * CATCH_Y, MAG_D / 2, -0.01, MAG_L + 0.2),
                 Part.makeCone(MAG_MOUTH / 2, MAG_D / 2, (MAG_MOUTH - MAG_D) / 2, V(cx, s * CATCH_Y, -0.01))]
    for x0, x1, owner in SEGS:  # cut back around the other half's knuckles
        if owner != which:
            cuts.append(cyl_x(NOTCH_R, x0 - KN_GAP, x1 + KN_GAP))  # the gaps too: A's pins cross them
    body = fuse([body] + adds).cut(Part.makeCompound(cuts))
    hinge = []
    for i, (x0, x1, owner) in enumerate(SEGS):
        if owner != which:
            continue
        hinge.append(knuckle(x0, x1, owner))
        if which == "A":  # A's knuckles carry 45-degree cone pins into B's cone sockets
            if i > 0:
                hinge.append(Part.makeCone(PIN_RB, 0, PIN_RB, V(x0 + 0.01, 0, 0), V(-1, 0, 0)))
            if i < N_KN - 1:
                hinge.append(Part.makeCone(PIN_RB, 0, PIN_RB, V(x1 - 0.01, 0, 0), V(1, 0, 0)))
    body = fuse([body] + hinge)
    if which == "B":
        sockets = []
        for x0, x1, o in SEGS:
            if o == "B":
                sockets += [Part.makeCone(SOCKET_R, 0, SOCKET_R, V(x0 - 0.01, 0, 0), V(1, 0, 0)),
                            Part.makeCone(SOCKET_R, 0, SOCKET_R, V(x1 + 0.01, 0, 0), V(-1, 0, 0))]
        body = body.cut(Part.makeCompound(sockets))
    return body.cut(EDGE_CUT[which]).removeSplitter()


print("building halves ...")
A_STRUCT, B_STRUCT = half("A"), half("B")
check("halves_valid", A_STRUCT.isValid() and B_STRUCT.isValid() and len(A_STRUCT.Solids) == 1
      and len(B_STRUCT.Solids) == 1, "A %d solid(s), B %d" % (len(A_STRUCT.Solids), len(B_STRUCT.Solids)))
check("halves_apart_when_open", A_STRUCT.common(B_STRUCT).Volume < 1e-3, "print-in-place: no fused contact")


def rot(shape, deg):
    s = shape.copy()
    s.rotate(V(0, 0, 0), V(1, 0, 0), deg)  # closing: half A swings down and under half B
    return s


# --- fold sweep: half A through 0..180 degrees must never touch half B ---------------------------------------
near = blk(-BX - 1, BX + 1, -14, 14, -14, 14)
a_near, b_near = A_STRUCT.common(near), B_STRUCT.common(near)
gap_open = a_near.distToShape(b_near)[0]
check("print_in_place_gap", gap_open >= 0.35, "closest approach of the two halves as printed: %.2f mm" % gap_open)
worst = 0.0
for deg in range(0, 181, 10):
    v = rot(a_near, deg).common(b_near).Volume
    worst = max(worst, v)
    if v > 1e-3:
        print("  collision at %d deg: %.3f mm3" % (deg, v))
check("fold_sweep_clear", worst < 1e-3, "worst overlap %.4f mm3 over 0..180 deg in 10 deg steps" % worst)
closed_overlap = rot(A_STRUCT, 180).common(B_STRUCT).Volume
check("closed_rims_meet_feet_nest", closed_overlap < 1e-3, "overlap %.4f mm3 when closed" % closed_overlap)
last = max(rot(A_STRUCT, d).common(B_STRUCT).Volume for d in (176, 178, 179, 179.5))
check("feet_enter_recesses", last < 1e-3, "full solids at 176-179.5 deg: overlap %.4f mm3" % last)
stop = next((d / 10 for d in range(1, 61) if rot(a_near, -d / 10).common(b_near).Volume > 1e-3), None)
check("flat_open_stop", stop is not None and stop <= 4.0,
      "opened flat, the river edges stop it %.1f deg past flat, so it can't fold backwards" % (stop or -1))
check("bumper_feet", FOOT_H + BUMP_T_MIN - SEAT_H <= R_K + 1e-9 and FOOT_H + BUMP_T_MAX - SEAT_H < RECESS_H
      and FOOT_R - FOOT_CH - SEAT_D / 2 >= 0.4,
      "feet %.1f mm + bumper %.1f-%.1f mm proud: %.1f-%.1f mm against the knuckles' %.1f; recesses %.1f deep"
      % (FOOT_H, BUMP_T_MIN - SEAT_H, BUMP_T_MAX - SEAT_H, FOOT_H + BUMP_T_MIN - SEAT_H,
         FOOT_H + BUMP_T_MAX - SEAT_H, R_K, RECESS_H))
for which, ST in (("A", A_STRUCT), ("B", B_STRUCT)):
    sgn = -1 if which == "A" else 1
    other = "B" if which == "A" else "A"
    ring = Part.makeCompound([cyl_z(fx, sgn * FOOT_Y, RECESS_R + 1.0, 1.0, RECESS_H).cut(
        cyl_z(fx, sgn * FOOT_Y, RECESS_R, 0.9, RECESS_H + 0.01)) for fx in FEET[other]])
    short = ring.cut(ST).Volume
    check("recesses_enclosed: " + which, short < 1e-3,
          "1.0 mm of wall round each foot recess, clear of the tray and the edge (%.4f mm3 short)" % short)

# --- stored pieces ------------------------------------------------------------------------------------------
cells = FACE["cells_a"]
pieces = Part.makeCompound([cyl_z(c["x"], c["y"], PIECE_D / 2, WELL_D - PIECE_H, WELL_D) for c in cells])
check("pieces_fit_wells", pieces.common(A_STRUCT).Volume < 1e-3, "32 pieces standing in half A's wells")
gap_up = (T - FLOOR_B) - (PIECE_H - WELL_D)  # the lid's floor above the pieces' tops when closed
check("pieces_clear_lid", rot(pieces, 180).common(B_STRUCT).Volume < 1e-3 and gap_up >= 0.6 - 1e-9,
      "%.1f mm above the pieces when closed" % gap_up)
wall = PITCH - 2 * WELL_R
to_magnet = PITCH / math.sqrt(2) - WELL_R - MAG_D / 2
check("wells_hold_pieces", WELL_D >= 3.0 and wall >= 0.9 and to_magnet >= 2.0,
      "wells %.1f deep, %.2f mm clearance; %.1f mm walls between wells; %.1f mm from a well to a magnet"
      % (WELL_D, WELL_R - PIECE_D / 2, wall, to_magnet))
pause_ok = all(abs(z / LAYER - round(z / LAYER)) < 1e-6 for z in PAUSES.values())
check("print_pauses_on_layers", pause_ok and DISC_CAP + GUIDE_T >= 0.4 and MAG_CAP >= 0.4,
      "; ".join("pause at %.1f mm for the %s" % (z, k) for k, z in sorted(PAUSES.items(), key=lambda kv: kv[1])))
B_PTS = [(x, y) for x in FILES for y in RANKS]
ring = Part.makeCompound([cyl_z(x, y, DISC_D / 2 + DISC_WALL, T - SKIN_B - DISC_POCKET, T - SKIN_B).cut(
    cyl_z(x, y, DISC_D / 2, T - SKIN_B - DISC_POCKET - 0.01, T - SKIN_B + 0.01)) for x, y in B_PTS])
loose = ring.cut(B_STRUCT).Volume
check("disc_pockets_enclosed", loose < 1e-3,
      "%d pockets %.2f x %.1f mm, each inside %.1f mm of solid plastic (%.4f mm3 short)"
      % (len(B_PTS), DISC_D, DISC_POCKET, DISC_WALL, loose))
check("magnet_skin", 1.0 <= SKIN_A <= 2.0 and SKIN_B >= 0.8, "A %.1f mm, B %.1f mm under the face" % (SKIN_A, SKIN_B))
check("hinge_clearance", PIN_CLR >= 0.4 and PIN_RB - KN_GAP >= 1.5 and NOTCH_R < T - INLAY - 0.6,
      "cone pins engage %.1f mm with %.2f mm clearance; notches stop %.1f mm under the face"
      % (PIN_RB - KN_GAP, PIN_CLR, T - NOTCH_R))

# --- face and floor inlays ------------------------------------------------------------------------------------
print("inlays ...")
parts = {}
for which, s in (("A", -1), ("B", 1)):
    field = blk(-FX, FX, s * SEAM, s * FY, T - INLAY, T).cut(EDGE_CUT[which])
    lines = polys_to_prism(FACE["lines_" + which.lower()], T - INLAY, T).common(field)
    # the face's text, one part per feature so each can be left out (it then prints as the field around it)
    texts = {f: polys_to_prism(FACE["%s_%s" % (f, which.lower())], T - INLAY, T).common(field) for f in TEXT_FEATURES}
    brown = field.cut(lines)
    for t in texts.values():
        brown = brown.cut(t)
    body = (A_STRUCT if which == "A" else B_STRUCT).cut(field)
    if which == "A":
        lineage = polys_to_prism(FACE["lineage_a"], WELL_D, WELL_D + LINEAGE_T)
        body = body.cut(lineage)
        parts["lineage"] = (lineage, F_FIELD)
    else:
        guide = polys_to_prism(json.load(open(os.path.join(OUT, "guide.json")))["polygons"],
                               T - FLOOR_B, T - FLOOR_B + GUIDE_T)
        floor = blk(-(BX - WALL), BX - WALL, SEAM + RIVER_WALL, BY - FAR_WALL, T - FLOOR_B, T - FLOOR_B + GUIDE_T)
        check("guide_on_lid_floor", guide.common(floor).Volume > guide.Volume - 0.01,
              "%.0f mm3 of move guide inside the lid's floor" % guide.Volume)
        body = body.cut(guide)
        parts["guide"] = (guide, F_FIELD)
    parts["body " + which] = (body, F_BASE)
    parts["field " + which] = (brown, F_FIELD)
    parts["lines " + which] = (lines, F_LINES)
    for f, t in texts.items():
        parts["%s %s" % (f, which)] = (t, F_LINES)
    text_v = sum(t.Volume for t in texts.values())
    check("face_fills_inlay_layer: " + which, abs(lines.Volume + text_v + brown.Volume - field.Volume) < 0.05,
          "lines %.0f + text %.0f (%s) + field %.0f = %.0f mm3" % (lines.Volume, text_v, ", ".join(
              "%s %.0f" % (f, t.Volume) for f, t in texts.items()), brown.Volume, field.Volume))
    check("text_features_present: " + which, all(t.Volume > 1 for t in texts.values()),
          ", ".join("%s %.1f mm3" % (f, t.Volume) for f, t in texts.items()))
lin = parts["lineage"][0]
wells_zone = fuse([cyl_z(x, y, WELL_R - 0.4, WELL_D - 0.01, WELL_D + LINEAGE_T + 0.01) for x, y in CELLS])
outside = lin.cut(wells_zone).Volume
check("lineage_in_wells", outside < 0.01 and lin.Volume > 50,
      "%.0f mm3 of lineage inlay; %.3f mm3 outside the well floors" % (lin.Volume, outside))

# --- print layout: face down, open -----------------------------------------------------------------------------
whole = Part.makeCompound([p for p, _ in parts.values()])
bb = whole.BoundBox
PLACE_X = 138.5  # centre of the X2D two-nozzle zone (x 20.5..256), rounded
x_lo, x_hi = PLACE_X - bb.XLength / 2, PLACE_X + bb.XLength / 2
check("fits_x2d_bed", x_lo >= BED - DUAL_X + 1 and x_hi <= BED - 1 and bb.YLength <= BED - 4,
      "%.1f x %.1f mm, placed at x %.1f..%.1f (both nozzles reach x >= %.1f)"
      % (bb.XLength, bb.YLength, x_lo, x_hi, BED - DUAL_X))
print_h = T + R_K
mass = sum(p.Volume for p, _ in parts.values()) * 1.24e-3  # PLA, solid (an upper bound)


def mesh_data(shape, fine=False):
    m = MeshPart.meshFromShape(Shape=shape, LinearDeflection=0.02 if fine else 0.05,
                               AngularDeflection=0.25, Relative=False)
    pts, tris = m.Topology
    return [(p.x, p.y, p.z) for p in pts], [tuple(t) for t in tris], m


def placement(cx, cy):
    tf = list(bambu3mf.FLIP_X)  # face down; the hinge and feet end up on top
    tf[9:12] = [cx, cy, T]
    return tf


def write_obj(path, name, shapes, plate_name, cx=PLACE_X, cy=128.0):
    objparts = []
    for pname, (shp, ext) in shapes.items():
        v, t, m = mesh_data(shp, fine=pname.startswith(("lines", "lineage", "guide") + TEXT_FEATURES))
        m.write(os.path.join(OUT, "%s-%s.stl" % (name, pname.replace(" ", "-"))))
        objparts.append({"name": pname, "extruder": ext, "verts": v, "tris": t})
    bambu3mf.write(path, [{"name": name, "transform": placement(cx, cy), "parts": objparts}],
                   plate_name=plate_name, title="Folding xiangqi board (open, face down)",
                   designer="remix of Josh-3D, CC BY-NC-SA")


print("exporting ...")
# CAD for remixers: the two halves' structure (hinge, wells, pockets, feet) without the colour inlays, whose
# thousands of glyph edges make a full STEP ~300 MB. The inlays ship as STL/3MF parts.
Part.makeCompound([A_STRUCT, B_STRUCT]).exportStep(os.path.join(OUT, "board.step"))
write_obj(os.path.join(OUT, "xiangqi-board.3mf"), "board", parts, "Folding board")

# hinge test: the middle of the river, both halves, about 80 x 40 mm; print it before the board
COUPON_Y = math.ceil(RANKS[0] + DISC_D / 2 + 1.5)  # wide enough to hold its first-rank pockets whole
crop = blk(-40, 40, -COUPON_Y, COUPON_Y, -R_K - 1, T + 1)
coupon = {k: (p.common(crop), e) for k, (p, e) in parts.items()}
coupon = {k: v for k, v in coupon.items() if v[0].Volume > 1e-3}
edge = COUPON_Y - RANKS[0] - max(DISC_D, MAG_D) / 2
check("coupon_holds_its_pockets", edge >= 1.5,
      "coupon %.0f mm across the river; %.1f mm of wall beyond its first-rank pockets" % (2 * COUPON_Y, edge))
check("hinge_coupon_has_both_halves", "body A" in coupon and "body B" in coupon and
      len([s for s in SEGS if s[0] < 40 and s[1] > -40]) >= 3, "%d parts" % len(coupon))
write_obj(os.path.join(OUT, "xiangqi-hinge-coupon.3mf"), "hinge-coupon", coupon, "Hinge test")

report = {
    "params": {"T": T, "closed": 2 * T, "SKIN_A": SKIN_A, "SKIN_B": SKIN_B, "R_K": R_K, "PIN_RB": PIN_RB,
               "SOCKET_R": round(SOCKET_R, 3), "SEG_L": round(SEG_L, 2), "NOTCH_R": round(NOTCH_R, 2),
               "PLACE_X": PLACE_X, "fillet": FACE["fillet"], "WELL_D": WELL_D, "PIECE_H": PIECE_H,
               "FLOOR_B": FLOOR_B, "KN_GAP": KN_GAP, "CHAMFER": CHAMFER, "FOOT_H": FOOT_H},
    "print": {"footprint_mm": [round(bb.XLength, 1), round(bb.YLength, 1)], "height_mm": round(print_h, 1),
              "solid_mass_g_upper_bound": round(mass)},
    "hardware": {"board magnets 4x6 (half A, sealed)": 45, "catch magnets 4x6": 4,
                 "steel discs 1/2 inch x ~1 mm (half B, sealed; mild steel or 430 stainless, not 304)": 45,
                 "piece magnets 4x6": 32, "rubber bumpers 8 mm x 2-2.5 mm (feet)": 4},
    "print_pauses_mm": PAUSES,
    "checks": checks, "passed": sum(c["ok"] for c in checks), "failed": sum(not c["ok"] for c in checks),
}
json.dump(report, open(os.path.join(OUT, "report.json"), "w"), indent=1, ensure_ascii=False)
print("checks: %d passed, %d failed" % (report["passed"], report["failed"]))
if report["failed"]:  # freecadcmd ignores sys.exit, so a failed check exits hard
    sys.stdout.flush()
    os._exit(1)

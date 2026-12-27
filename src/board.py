"""Folding xiangqi board that is its own case (remix of Josh-3D's magnetic board, CC BY-NC-SA).

Run headless from the project root (after src/glyphs.py and src/boardface.py):
    /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd src/board.py

Two halves hinge at the river. Playing: faces up, standing on their rims, feet and hinge. Packing: flip it
over (trays up), drop the pieces into half A's 32 wells, fold half B over. The halves close rim to rim; two
feet per half nest into recesses in the other, and three pairs of sealed 4x6 catch magnets hold it shut.

Half A (y < 0) is a solid slab: 45 board magnets (4 x 6 mm) sealed under its points, and 32 wells, one per
piece, each showing that piece's lineage on its floor (oracle bone -> bronze -> seal -> modern). Half B (y > 0)
is the lid: 45 thin magnets (4 x 1.6 mm) sealed 0.6 mm under its points, and the move guide inlaid on its floor.
Shut, the two halves' magnets push each other apart; the catches hold it. Both sets go in at print pauses.

Play frame: fold line = x axis at y = z = 0; faces up at z = T; rims at z = 0; the knuckles and feet reach
down to z = -R_K. Prints face down, open, in one go, the knuckles apart. The hinge's pin is steel: a 3 mm rod, 200 mm
long, slid in along the fold line afterwards (a printed pin has its layers along the hinge line and splits there).

The case test (out/board/xiangqi-case-test.3mf) is a small board through the same functions: the middle 80 mm of the
hinge, three points a side, two wells, and the far edge's catch, foot and recess brought in to 50 mm, so it shuts
into a box. Its slab's magnet pockets are a ladder, its lid the board's own, and beside it lie a gauge for the
pin's bore, one for its grip, the board's own two hinge ends, and two plain stand-in pieces (src/pieces.py, so
run that first). Print it before the board.

XQ_STRUCTURE_ONLY=1 builds the halves and runs their checks only (seconds, nothing written): for working on them.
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
QUICK = bool(os.environ.get("XQ_STRUCTURE_ONLY"))

# --- board (Josh-3D's: 225 x 246, field 210 x 231, grid pitch 23) ---------------------------------------------
BX, BY = 112.5, 123.0  # half-extents of the open board
FX, FY = 105.0, 115.5  # the brown field
PITCH = 23.0
FILES = [PITCH * i for i in range(-4, 5)]
RANKS = [11.5 + PITCH * k for k in range(5)]
SEAM = 0.2  # each half's river edge is SEAM from the fold line
T = 8.0  # half thickness; closed, the case is 2T = 16.0 thick (+ the hinge spine)
INLAY = 0.6  # the colored face layer (field, lines, river text): the original's 1.0, thinned so the lid's magnets sit
# right under it (Alex, 2026-12-26); the field stops 7.5 mm short of the outer edges, so it shows only at the fold
WALL, RIVER_WALL, FAR_WALL = 3.0, 7.0, 15.0  # the lid's river wall is deep enough to hold the hinge's notches whole
# --- magnets and steel ----------------------------------------------------------------------------------------
MAG_D, MAG_L = 4.19, 6.0  # 4 x 6: Josh-3D's 4.09 pocket refused Alex's magnets on the case test, 4.19 took them snug
MAG_POCKET, MAG_CAP = MAG_L + 0.2, 0.4  # sealed: pocket, then plastic over it on the well side
SKIN_A = T - MAG_CAP - MAG_POCKET  # 1.4 mm of plastic between a board magnet and a piece (original: 2.0)
# The lid's points hold magnets too, sealed under the face (Alex, 2026-12-26). On the case test a stand-in slid about
# on a 1/2-inch steel disc and held its place on both magnets, harder on the one 0.6 mm under the face: a piece's
# magnet pulls a disc about half as hard as a magnet, and a disc wider than the magnet doesn't pull a piece back onto
# its point (out/magnets/, the study). His thin magnets are 4 x 1.58 mm (a stack of three measured 4.74). A lid
# magnet points the way the slab's do, so shut, the two halves' magnets push each other apart: three catch pairs.
LID_SKIN = 0.6  # three layers between a lid magnet and the face: the colored layer itself, its floor the pocket's top
LID_MAG_D, LID_MAG_L = MAG_D, 1.6  # they went into the case test's 4.09 pockets only with a hard push: the slab's size
LID_MAG_POCKET, LID_CAP = LID_MAG_L + 0.2, 0.2  # deep enough; then the plastic that seals it
POCKET_WALL = 0.8  # least plastic around a lid pocket (the hinge notches, the edges, its neighbors)
GUIDE_T = 0.4  # the move guide inlay on the lid's floor
FLOOR_B = round(LID_SKIN + LID_MAG_POCKET + LID_CAP + GUIDE_T, 2)  # 3.0
CLEAR_UP = 0.8  # the lid's floor above the stored pieces' tops when shut
LAYER = 0.2
# --- pieces in storage ---------------------------------------------------------------------------------------
PIECE_D, PIECE_H = 21.4, 9.0
WELL_R, WELL_D = PIECE_D / 2 + 0.3, 4.8  # one well per piece in half A; 4.8 keeps 0.8 mm over the pieces
LINEAGE_T = 0.4  # the lineage inlay on each well's floor (two 0.2 mm layers)
# --- hinge: knuckles printed apart along the fold line, on a steel pin slid in afterwards ---------------------
# Josh-3D's case hinge turns on short printed cone pins (src/probe_case.py). A printed pin's layers run along the
# hinge line, and it splits between them. This one's pin is a 3 mm stainless rod through all seven knuckles, 200 mm
# as sold: it goes in from the +x edge, along the groove its bore leaves in the two corners there, and its far end
# taps into a hexagonal hole in half A's last knuckle, which holds it. A wire through the small hole beyond pushes
# it back out.
R_K = 3.5
N_KN, KN_X, KN_GAP = 7, 104.0, 0.5  # 0.5 mm between knuckles: little side play, still prints apart
PIN_D, PIN_L = 3.0, 200.0  # the rod as measured: the bores and both gauges follow PIN_D
# in every knuckle of both halves, 0.2 mm a side: the rod slides through all seven, the lid turns on it
BORE_FIT = 0.4
BORE = round(PIN_D + BORE_FIT, 2)
# the hole for the pin's last 8 mm, across its flats (they print top and bottom, a 1.7 mm bridge): a hexagon's
# corners give the plastic somewhere to go, where a round press fit would split the knuckle between its layers
GRIP_FIT, GRIP_L = 0.0, 8.0
GRIP_AF = round(PIN_D + GRIP_FIT, 2)
LEAD = 0.4  # a 45-degree lead-in at every bore mouth, so the rod's end finds the next knuckle
PIN_END, POKE_D = 0.5, 1.6  # room past the pin's far end; the hole a wire pushes it back out through
FILL_TIP = math.hypot(SEAM, R_K * math.sqrt(2) + SEAM)  # farthest point of a knuckle's 45-degree print fill
NOTCH_R = FILL_TIP + 0.4  # the other half is cut back to this radius around each knuckle
# --- feet, recesses, catches ---------------------------------------------------------------------------------
# each foot carries a round rubber bumper (8 mm, 2-2.5 mm thick, e.g. 3M Bumpon SJ5302) in a 1 mm seat; the feet are
# short enough that a 2 mm bumper meets the table level with the knuckles, and a thicker one lifts them just clear
BUMP_D, SEAT_D, SEAT_H, BUMP_T_MIN, BUMP_T_MAX = 8.0, 8.4, 1.0, 2.0, 2.5
FOOT_R, FOOT_CH = 5.2, 0.4
FOOT_H = R_K - (BUMP_T_MIN - SEAT_H)
RECESS_R, RECESS_H = FOOT_R + 0.35, FOOT_H + (BUMP_T_MAX - SEAT_H) + 0.2  # room for the thickest bumper
FOOT_IN, CATCH_IN = 8.0, 7.0  # feet and catch magnets, in from the far edge
CHAMFER = 0.8  # every outer edge of the case except the river's
FEET = {"A": [103.0, -80.0], "B": [-103.0, 80.0]}  # x of each half's feet; it has recesses under the other's
CATCH_X = [-55.0, 0.0, 55.0]  # the same in both halves, so each pair meets when it shuts; three (Alex's choice) pull
# it shut against the lid magnets' push until the far edge is about 5 mm open, two only to about 3 (the latch sweep)
PIP_D, PIP_PITCH = 1.6, 2.6  # how a ladder's steps are told apart on a print: one, two, three dimples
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


def hex_x(af, x0, x1):
    """A hexagonal hole along the fold line, af across its flats, which lie top and bottom as it prints."""
    r = af / math.sqrt(3)
    ring = [V(x0, r * math.cos(math.radians(60 * k)), r * math.sin(math.radians(60 * k))) for k in range(6)]
    return Part.Face(Part.makePolygon(ring + ring[:1])).extrude(V(x1 - x0, 0, 0))


def pips(x, y, n, z0, z1):
    """n dimples in a row centered on (x, y)."""
    return [cyl_z(x + (i - (n - 1) / 2) * PIP_PITCH, y, PIP_D / 2, z0, z1) for i in range(n)]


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


def spec(bx, by, pts, cells, feet, catch_x, segs, pin, mag_d=None, lid=None):
    """What half() builds: half-extents, points (their magnets or discs), wells, each half's feet, catches, the
    hinge's knuckles, and the pin (its two ends, or None for a bore right through). mag_d and lid are ladders by the
    point's x: a slab magnet pocket's diameter, and a lid magnet's skin under the face (LID_SKIN elsewhere). Every
    lid pocket opens at one pause (pause_b, print z), the floor is as thick as the deepest needs, and the wells as deep
    as the stored pieces then need."""
    lid = lid or {}
    pause_b = round(max(lid.get(x, LID_SKIN) for x, y in pts) + LID_MAG_POCKET, 2)
    floor_b = round(pause_b + LID_CAP + GUIDE_T, 2)
    return {"bx": bx, "by": by, "pts": pts, "cells": cells, "feet": feet, "catch_x": catch_x, "segs": segs,
            "pin": pin, "mag_d": mag_d or {}, "lid": lid, "pause_b": pause_b, "floor_b": floor_b,
            "well_d": round(PIECE_H - (T - floor_b) + CLEAR_UP, 2)}


def lid_at(sp, x):
    return sp["lid"].get(x, LID_SKIN)


BOARD = spec(BX, BY, [(x, y) for x in FILES for y in RANKS], CELLS, FEET, CATCH_X, SEGS, (-PIN_L / 2, PIN_L / 2))
PAUSES = {"lid magnets (half B)": BOARD["pause_b"], "board magnets (half A)": round(SKIN_A + MAG_POCKET, 2)}  # print z
# the case test: the middle of the river, three points a side, the two wells beside the middle file, and the far
# edge 50 mm from the fold line. Its pin is the board's own rod, passing through and out of both sides.
TEST_BX, TEST_BY = 40.0, 50.0
TEST_FILES = FILES[3:6]
TEST_MAG_D = dict(zip(TEST_FILES, (round(MAG_D - 0.1, 2), MAG_D, round(MAG_D + 0.1, 2))))  # one, two, three pips
TEST = spec(TEST_BX, TEST_BY, [(x, RANKS[0]) for x in TEST_FILES],
            [c for c in CELLS if abs(c[0]) < PITCH / 2 + 1 and c[1] > -PITCH - 1], {"A": [25.0], "B": [-25.0]}, [0.0],
            [(max(x0, -TEST_BX), min(x1, TEST_BX), o) for x0, x1, o in SEGS if x0 < TEST_BX and x1 > -TEST_BX],
            None, TEST_MAG_D)
# the case test pauses where its own lid's pockets open, not at the board's (src/fallbacks.py writes these into it)
TEST_PAUSES = {"lid magnets (half B)": TEST["pause_b"],
               "board magnets (half A)": round(SKIN_A + MAG_POCKET, 2)}


def edge_cutter(which, bx=BX, by=BY):
    """What a CHAMFER on the case's outer edges removes from one half: every edge of its block except the four on
    the river face, so the open board shows one continuous chamfer and the river seam stays square."""
    s = -1 if which == "A" else 1
    box = blk(-bx, bx, s * SEAM, s * by, 0, T)
    outer = [e for e in box.Edges if not all(abs(v.Point.y - s * SEAM) < 1e-6 for v in e.Vertexes)]
    return box.cut(box.makeChamfer(CHAMFER, outer))


EDGE_CUT = {w: edge_cutter(w) for w in ("A", "B")}


def pin_cuts(which, sp):
    """What the pin takes out of one half: the bore through its knuckles (past the last one it leaves a groove in
    the half's corner, the pin's way in from the +x edge), a lead-in at every mouth, and at the blind end the
    hexagonal hole in half A that holds the pin, and the hole a wire pushes it back out through: straight in from
    the -x edge, along a small groove in the two corners and through the end of half A's last knuckle."""
    bx, segs, pin = sp["bx"], sp["segs"], sp["pin"]
    cuts = [cyl_x(BORE / 2, -bx - 0.01 if pin is None else pin[0] + GRIP_L, bx + 0.01)]
    for x0, x1, owner in segs:
        if owner != which:
            continue
        if pin is None or x0 > pin[0]:  # every mouth but the blind end
            cuts.append(Part.makeCone(BORE / 2 + LEAD, BORE / 2, LEAD, V(x0 - 0.001, 0, 0), V(1, 0, 0)))
        cuts.append(Part.makeCone(BORE / 2 + LEAD, BORE / 2, LEAD, V(x1 + 0.001, 0, 0), V(-1, 0, 0)))
    if pin is not None:
        cuts.append(cyl_x(POKE_D / 2, -bx - 0.01, pin[0] - PIN_END + 0.01))
        if which == "A":
            cuts += [hex_x(GRIP_AF, pin[0] - PIN_END, pin[0] + GRIP_L + 0.01),
                     Part.makeCone(BORE / 2, GRIP_AF / 2, LEAD, V(pin[0] + GRIP_L + 0.01, 0, 0), V(-1, 0, 0))]
    return cuts


def pockets(which, sp):
    """One half's sealed pockets, as half() cuts them: under each point a slab magnet (A) or a lid magnet (B), each
    open from its floor to the half's pause, and the catch magnets under the rim."""
    s = -1 if which == "A" else 1
    if which == "A":
        cups = [cyl_z(x, s * y, sp["mag_d"].get(x, MAG_D) / 2, MAG_CAP, MAG_CAP + MAG_POCKET) for x, y in sp["pts"]]
    else:
        cups = [cyl_z(x, s * y, LID_MAG_D / 2, T - sp["pause_b"], T - lid_at(sp, x)) for x, y in sp["pts"]]
    return cups + [cyl_z(cx, s * (sp["by"] - CATCH_IN), MAG_D / 2, MAG_CAP, MAG_CAP + MAG_POCKET)
                   for cx in sp["catch_x"]]


def half(which, sp=BOARD):
    s = -1 if which == "A" else 1
    bx, by = sp["bx"], sp["by"]
    foot_y = by - FOOT_IN
    body = blk(-bx, bx, s * SEAM, s * by, 0, T)
    adds, cuts = [], []
    if which == "A":  # solid slab: a well per piece, magnets sealed under the points
        cuts += [cyl_z(x, y, WELL_R, -0.01, sp["well_d"]) for x, y in sp["cells"]]
        for n, x in enumerate(sorted(sp["mag_d"]), 1):  # a ladder's pips: open at the magnets' pause, then sealed
            cuts += pips(x, -(RANKS[0] - 4.5), n, MAG_CAP, MAG_CAP + 0.6)
    else:  # lid: open tray, thin magnets sealed under the points (every pocket opens at the one pause)
        body = body.cut(blk(-(bx - WALL), bx - WALL, s * (SEAM + RIVER_WALL), s * (by - FAR_WALL), 0,
                            T - sp["floor_b"]))
        for n, x in enumerate(sorted(sp["lid"]), 1):  # a ladder's pips: in the face, beside each point
            cuts += pips(x, RANKS[0] + 8.5, n, T - 0.4, T + 0.01)
    for fx in sp["feet"][which]:  # feet, chamfered at the tip, each with a seat for a rubber bumper
        adds.append(cyl_z(fx, s * foot_y, FOOT_R, -FOOT_H + FOOT_CH, 0.01).fuse(
            Part.makeCone(FOOT_R - FOOT_CH, FOOT_R, FOOT_CH, V(fx, s * foot_y, -FOOT_H))))
        cuts.append(cyl_z(fx, s * foot_y, SEAT_D / 2, -FOOT_H - 0.01, -FOOT_H + SEAT_H))
    other = "B" if which == "A" else "A"
    for fx in sp["feet"][other]:  # recesses for the other half's feet, mouth chamfered
        cuts += [cyl_z(fx, s * foot_y, RECESS_R, -0.01, RECESS_H),
                 Part.makeCone(RECESS_R + 0.4, RECESS_R, 0.4, V(fx, s * foot_y, -0.01))]
    cuts += pockets(which, sp)  # magnets under the points and the catches, each sealed at its half's pause
    for x0, x1, owner in sp["segs"]:  # cut back around the other half's knuckles
        if owner != which:
            cuts.append(cyl_x(NOTCH_R, x0 - KN_GAP, x1 + KN_GAP))  # the gaps too
    body = fuse([body] + adds).cut(Part.makeCompound(cuts))
    body = fuse([body] + [knuckle(x0, x1, owner) for x0, x1, owner in sp["segs"] if owner == which])
    body = body.cut(Part.makeCompound(pin_cuts(which, sp)))
    return body.cut(edge_cutter(which, bx, by)).removeSplitter()


def rot(shape, deg):
    s = shape.copy()
    s.rotate(V(0, 0, 0), V(1, 0, 0), deg)  # closing: half A swings down and under half B
    return s


def structure_checks(A, B, sp, tag=""):
    """Every check of the two halves as solids: that they print apart, fold clear, shut rim to rim, stop flat, and
    keep whole what must be whole. The case test runs the same ones on its own halves."""
    bx, by, segs, pin = sp["bx"], sp["by"], sp["segs"], sp["pin"]
    foot_y, catch_y = by - FOOT_IN, by - CATCH_IN
    check(tag + "halves_valid", A.isValid() and B.isValid() and len(A.Solids) == 1 and len(B.Solids) == 1,
          "A %d solid(s), B %d" % (len(A.Solids), len(B.Solids)))
    check(tag + "halves_apart_when_open", A.common(B).Volume < 1e-3, "printed apart: no fused contact")
    # fold sweep: half A through 0..180 degrees must never touch half B, nor must the pin it carries
    near = blk(-bx - 1, bx + 1, -14, 14, -14, 14)
    a_near, b_near = A.common(near), B.common(near)
    gap_open = a_near.distToShape(b_near)[0]
    check(tag + "print_in_place_gap", gap_open >= 0.35,
          "closest approach of the two halves as printed: %.2f mm" % gap_open)
    rod = cyl_x(PIN_D / 2, *((-bx - 5, bx + 5) if pin is None else pin))
    worst = 0.0
    for deg in range(0, 181, 10):
        v = rot(a_near.fuse(rod), deg).common(b_near).Volume
        worst = max(worst, v)
        if v > 1e-3:
            print("  collision at %d deg: %.3f mm3" % (deg, v))
    check(tag + "fold_sweep_clear", worst < 1e-3,
          "worst overlap %.4f mm3 over 0..180 deg in 10 deg steps, the pin in place" % worst)
    closed_overlap = rot(A, 180).common(B).Volume
    check(tag + "closed_rims_meet_feet_nest", closed_overlap < 1e-3, "overlap %.4f mm3 when closed" % closed_overlap)
    last = max(rot(A, d).common(B).Volume for d in (176, 178, 179, 179.5))
    check(tag + "feet_enter_recesses", last < 1e-3, "full solids at 176-179.5 deg: overlap %.4f mm3" % last)
    stop = next((d / 10 for d in range(1, 61) if rot(a_near, -d / 10).common(b_near).Volume > 1e-3), None)
    check(tag + "flat_open_stop", stop is not None and stop <= 4.0,
          "opened flat, the river edges stop it %.1f deg past flat, so it can't fold backwards" % (stop or -1))
    for which, ST in (("A", A), ("B", B)):
        sgn = -1 if which == "A" else 1
        other = "B" if which == "A" else "A"
        ring = Part.makeCompound([cyl_z(fx, sgn * foot_y, RECESS_R + 1.0, 1.0, RECESS_H).cut(
            cyl_z(fx, sgn * foot_y, RECESS_R, 0.9, RECESS_H + 0.01)) for fx in sp["feet"][other]])
        short = ring.cut(ST).Volume
        check(tag + "recesses_enclosed: " + which, short < 1e-3,
              "1.0 mm of wall round each foot recess, clear of the tray and the edge (%.4f mm3 short)" % short)
        shell = Part.makeCompound([cyl_z(cx, sgn * catch_y, MAG_D / 2 + 1.0, 0, MAG_CAP + MAG_POCKET + 0.8).cut(
            cyl_z(cx, sgn * catch_y, MAG_D / 2, MAG_CAP, MAG_CAP + MAG_POCKET)) for cx in sp["catch_x"]])
        short = shell.cut(ST).Volume
        check(tag + "catch_magnets_sealed: " + which, short < 1e-3,
              "%d pocket(s), %.1f mm under the rim and 1.0 mm of plastic all round (%.4f mm3 short)"
              % (len(sp["catch_x"]), MAG_CAP, short))
    check(tag + "catches_meet", sorted(sp["catch_x"]) == sorted(-x for x in sp["catch_x"]) or sp["catch_x"] == [0.0],
          "each pair %.1f mm apart through the two rims when shut" % (2 * MAG_CAP))
    # the hinge
    way_in = cyl_x(PIN_D / 2, -bx - 5 if pin is None else pin[0], bx + 5)
    blocked = way_in.common(A).Volume + way_in.common(B).Volume
    check(tag + "hinge_pin", R_K - BORE / 2 >= 1.6 and NOTCH_R < T - INLAY - 0.6 and blocked < 1e-3,
          "a %.0f mm pin in a %.1f mm bore, %.1f mm of knuckle round it; its way in from the +x edge is clear "
          "(%.4f mm3 in it); notches stop %.2f mm under the face" % (PIN_D, BORE, R_K - BORE / 2, blocked, T - NOTCH_R))
    if pin is not None:
        spans = [min(x1, pin[1]) - max(x0, pin[0]) for x0, x1, o in segs]
        seat = hex_x(GRIP_AF, pin[0] - PIN_END + 0.05, pin[0] + GRIP_L - 0.05)
        grip_wall = R_K - GRIP_AF / math.sqrt(3)
        check(tag + "pin_in_every_knuckle", min(spans) >= 20 and seat.common(A).Volume < 1e-3 and grip_wall >= 1.6
              and segs[0][2] == "A" and pin[0] - PIN_END - segs[0][0] >= 2.0,
              "a %.0f mm pin lies %.1f mm or more in each of the %d knuckles; its last %.0f mm sit in a hexagon %.1f "
              "across flats with %.2f mm of knuckle at its corners, %.1f mm from the knuckle's end"
              % (pin[1] - pin[0], min(spans), len(segs), GRIP_L, GRIP_AF, grip_wall, pin[0] - PIN_END - segs[0][0]))
        wire = cyl_x(POKE_D / 2 - 0.05, -bx - 5, pin[0] - PIN_END)  # a straight wire from the -x edge to the pin's end
        blocked = wire.common(A).Volume + wire.common(B).Volume
        check(tag + "pin_way_out", blocked < 1e-3 and POKE_D < PIN_D - 0.5 and POKE_D / 2 < GRIP_AF / 2 - 0.5,
              "a %.1f mm wire runs straight from the -x edge to the pin's end (%.4f mm3 in its way); the hole is too "
              "small for the pin to follow it out" % (POKE_D - 0.1, blocked))
    for x0, x1, o in segs:
        if o == "A":  # behind each of the slab's knuckles the lid's river wall is whole: no slot into the tray
            xa, xb = max(x0 - KN_GAP, -bx + 1), min(x1 + KN_GAP, bx - 1)
            wall = blk(xa, xb, SEAM + RIVER_WALL - 1.2, SEAM + RIVER_WALL, 0.2, T - sp["floor_b"])
            short = wall.cut(B).Volume
            check(tag + "lid_river_wall_whole: x %.0f" % x0, short < 1e-3,
                  "1.2 mm of wall behind the notch (%.4f mm3 short)" % short)
    # stored pieces
    well_d, floor_b = sp["well_d"], sp["floor_b"]
    pieces = Part.makeCompound([cyl_z(x, y, PIECE_D / 2, well_d - PIECE_H, well_d) for x, y in sp["cells"]])
    check(tag + "pieces_fit_wells", pieces.common(A).Volume < 1e-3,
          "%d pieces standing in half A's wells" % len(sp["cells"]))
    gap_up = (T - floor_b) - (PIECE_H - well_d)  # the lid's floor above the pieces' tops when closed
    check(tag + "pieces_clear_lid", rot(pieces, 180).common(B).Volume < 1e-3 and gap_up >= 0.6 - 1e-9,
          "%.1f mm above the pieces when closed" % gap_up)
    skins = [lid_at(sp, x) for x, y in sp["pts"]]
    ring = Part.makeCompound([cyl_z(x, y, LID_MAG_D / 2 + POCKET_WALL, T - sp["pause_b"], T - k).cut(
        cyl_z(x, y, LID_MAG_D / 2, T - sp["pause_b"] - 0.01, T - k + 0.01)) for (x, y), k in zip(sp["pts"], skins)])
    loose = ring.cut(B).Volume
    room = min(sp["pause_b"] - k - LID_MAG_POCKET for k in skins)  # above each magnet, in print z
    check(tag + "lid_pockets_enclosed", loose < 1e-3 and room >= -1e-9,
          "%d magnet pockets %.2f mm across, %.1f to %.1f mm under the face, each inside %.1f mm of solid plastic and "
          "open at the %.1f mm pause (%.4f mm3 short)"
          % (len(skins), LID_MAG_D, min(skins), max(skins), POCKET_WALL, sp["pause_b"], loose))


print("building halves ...")
A_STRUCT, B_STRUCT = half("A"), half("B")
structure_checks(A_STRUCT, B_STRUCT, BOARD)
check("bumper_feet", FOOT_H + BUMP_T_MIN - SEAT_H <= R_K + 1e-9 and FOOT_H + BUMP_T_MAX - SEAT_H < RECESS_H
      and FOOT_R - FOOT_CH - SEAT_D / 2 >= 0.4,
      "feet %.1f mm + bumper %.1f-%.1f mm proud: %.1f-%.1f mm against the knuckles' %.1f; recesses %.1f deep"
      % (FOOT_H, BUMP_T_MIN - SEAT_H, BUMP_T_MAX - SEAT_H, FOOT_H + BUMP_T_MIN - SEAT_H,
         FOOT_H + BUMP_T_MAX - SEAT_H, R_K, RECESS_H))
wall = PITCH - 2 * WELL_R
to_magnet = PITCH / math.sqrt(2) - WELL_R - MAG_D / 2
check("wells_hold_pieces", WELL_D >= 3.0 and wall >= 0.9 and to_magnet >= 2.0,
      "wells %.1f deep, %.2f mm clearance; %.1f mm walls between wells; %.1f mm from a well to a magnet"
      % (WELL_D, WELL_R - PIECE_D / 2, wall, to_magnet))
pause_ok = all(abs(z / LAYER - round(z / LAYER)) < 1e-6 for z in list(PAUSES.values()) + list(TEST_PAUSES.values()))
check("print_pauses_on_layers", pause_ok and LID_CAP + GUIDE_T >= 0.4 and MAG_CAP >= 0.4,
      "; ".join("pause at %.1f mm for the %s" % (z, k) for k, z in sorted(PAUSES.items(), key=lambda kv: kv[1]))
      + "; the case test's: " + "; ".join("%.1f mm for the %s" % (z, k) for k, z in sorted(
          TEST_PAUSES.items(), key=lambda kv: kv[1])))
lid_skins = [lid_at(BOARD, x) for x, y in BOARD["pts"]]
# every face part is a prism through the colored layer (src/board_scripts.py and the site build the other scripts'
# faces so): no sealed pocket may reach into it, or the face would print solid over its top
tops = {"%s %s" % (n, w): max(c.BoundBox.ZMax for c in pockets(w, sp)) for n, sp in (("board", BOARD), ("test", TEST))
        for w in ("A", "B")}
check("pockets_under_the_face_layer", max(tops.values()) <= T - INLAY + 1e-6,
      "the colored layer from %.1f mm under the face; the pockets' tops %s mm under it"
      % (INLAY, ", ".join("%s %.1f" % (k, T - v) for k, v in tops.items())))
check("magnet_skin", 1.0 <= SKIN_A <= 2.0 and min(lid_skins) >= 0.6 - 1e-9,
      "A %.1f mm, B %.1f mm under the face" % (SKIN_A, min(lid_skins)))

# --- the case test's halves, the gauges and the board's own hinge ends ----------------------------------------
print("case test ...")
A_TEST, B_TEST = half("A", TEST), half("B", TEST)
structure_checks(A_TEST, B_TEST, TEST, "case_test: ")
far = TEST_BY - FAR_WALL - (SEAM + RIVER_WALL)
skins = [lid_at(TEST, x) for x, y in TEST["pts"]] + [TEST["pause_b"], TEST["floor_b"], TEST["well_d"]]
check("case_test: ladders", min(TEST_MAG_D.values()) >= 3.9
      and all(abs(v / LAYER - round(v / LAYER)) < 1e-6 for v in skins) and far >= PIECE_D + 1,
      "slab magnet pockets %s mm; the lid's magnets, its pause, floor and wells on whole layers; a tray %.1f mm long"
      % (", ".join("%.2f" % v for v in TEST_MAG_D.values()), far))
check("lid_floor_and_wells", (BOARD["pause_b"], BOARD["floor_b"], BOARD["well_d"]) == (
      round(LID_SKIN + LID_MAG_POCKET, 2), FLOOR_B, WELL_D) and TEST["well_d"] + LINEAGE_T <= T - INLAY - 0.8 - 1e-9,
      "the board's lid: magnets %.1f mm under the face, its floor %.1f mm and its wells %.1f mm deep; the case "
      "test's: %.1f and %.1f mm, %.1f mm of plastic left between a well's lineage and the face's inlay"
      % (LID_SKIN, BOARD["floor_b"], BOARD["well_d"], TEST["floor_b"], TEST["well_d"],
         T - INLAY - TEST["well_d"] - LINEAGE_T))
GAUGE_BORES = [round(PIN_D + d, 2) for d in (0.6, 0.5, 0.4, 0.3, 0.2, 0.1)]  # round, each 0.1 mm tighter than the last
# hexagons, across flats: from looser than a hole on its side is likely to need, down to one that should refuse the rod
GAUGE_GRIPS = [round(PIN_D + d, 2) for d in (0.2, 0.1, 0.0, -0.1)]
GAUGE_W = 10.0


def gauge(steps, seg, hexagon=False, gap=1.5):
    """A comb of knuckles on a stub of half A's river edge: the board's own barrel, at its height off the bed, each
    with one hole and each tighter than the last. The rod goes in at the end marked with a pip and stops at the
    first knuckle that won't take it."""
    length = len(steps) * seg + (len(steps) - 1) * gap
    adds, cuts = [blk(-length / 2, length / 2, -GAUGE_W, -SEAM, 0, T)], []
    for i, d in enumerate(steps):
        x1 = length / 2 - i * (seg + gap)
        adds.append(knuckle(x1 - seg, x1, "A"))
        cuts += [hex_x(d, x1 - seg - 0.01, x1 + 0.01) if hexagon else cyl_x(d / 2, x1 - seg - 0.01, x1 + 0.01),
                 Part.makeCone(d / 2 + LEAD, d / 2, LEAD, V(x1 + 0.001, 0, 0), V(-1, 0, 0))]
        if i:  # the gap before it, cleared as the board's bore clears its half's corner: the first combs printed
            # without, and the stub's corner stood in the rod's way after their first knuckle
            cuts.append(cyl_x(steps[i - 1] / 2 + LEAD, x1 - 0.01, x1 + gap + 0.01))
    cuts += pips(length / 2 - seg / 2, -GAUGE_W / 2, 1, -0.01, 0.4)
    return fuse(adds).cut(Part.makeCompound(cuts)).removeSplitter()


def hinge_end(x0, x1):
    """One end of half A's hinge, cut from the board itself: its last knuckle's outer 18 mm and the corner beyond."""
    return A_STRUCT.common(blk(x0, x1, -9.0, R_K + 1, -R_K - 1, T + 1))


BORE_GAUGE, GRIP_GAUGE = gauge(GAUGE_BORES, 10.0), gauge(GAUGE_GRIPS, GRIP_L, hexagon=True)
# two stand-in pieces, the piece's own outside (src/pieces.py): turned and lifted so that their feet lie on the bed
# and the hole for the magnet opens upward, and so that in a well they stand on its floor
STANDIN_PATH = os.path.join(ROOT, "out", "pieces", "stand-in.brep")
STANDIN = Part.Shape()
if os.path.exists(STANDIN_PATH):
    STANDIN.read(STANDIN_PATH)
    STANDIN.rotate(V(0, 0, 0), V(1, 0, 0), 180)
    STANDIN.translate(V(0, 0, T - STANDIN.BoundBox.ZMax))
in_well = STANDIN.copy()
if not STANDIN.isNull():
    in_well.translate(V(TEST["cells"][0][0], TEST["cells"][0][1], TEST["well_d"] - T))  # standing on the floor
check("case_test: stand_in_pieces", not STANDIN.isNull() and STANDIN.isValid()
      and abs(STANDIN.BoundBox.ZLength - PIECE_H) < 0.01 and abs(STANDIN.BoundBox.XLength - PIECE_D) < 0.05
      and in_well.common(A_TEST).Volume < 1e-3 and in_well.distToShape(A_TEST)[0] < 0.01
      and rot(in_well, 180).common(B_TEST).Volume < 1e-3
      and cyl_z(0, 0, 1.0, T - 0.3, T - 0.1).cut(STANDIN).Volume < 1e-6
      and cyl_z(0, 0, 1.0, T - PIECE_H + 0.1, T - PIECE_H + 0.3).common(STANDIN).Volume < 1e-6,
      "the piece's own outside from out/pieces/stand-in.brep (just pieces): %s"
      % ("missing" if STANDIN.isNull() else "%.2f x %.1f mm; it prints foot down with the magnet's hole open upward, "
         "stands on a well's floor, and the lid shuts over it" % (STANDIN.BoundBox.XLength, STANDIN.BoundBox.ZLength)))
END_BLIND, END_ENTRY = hinge_end(-BX - 1, -KN_X + 18), hinge_end(KN_X - 18, BX + 1)
extras = {"bore gauge": BORE_GAUGE, "grip gauge": GRIP_GAUGE, "blind end": END_BLIND, "entry end": END_ENTRY,
          "stand-in piece 1": STANDIN, "stand-in piece 2": STANDIN}
check("case_test: gauges_and_ends", all(e.isValid() and len(e.Solids) == 1 for e in list(extras.values())[:4])
      and BORE in GAUGE_BORES and GRIP_AF in GAUGE_GRIPS
      and cyl_x(PIN_D / 2, -PIN_L / 2, -BX + 30).common(END_BLIND).Volume < 1e-3
      and hex_x(GRIP_AF - 0.01, -PIN_L / 2 - PIN_END + 0.05,
                -PIN_L / 2 + GRIP_L - 0.05).common(END_BLIND).Volume < 1e-3,
      "bores %s; grips %s across flats; the board's own blind end and entry end, %s mm3"
      % (" ".join("%.1f" % d for d in GAUGE_BORES), " ".join("%.1f" % d for d in GAUGE_GRIPS),
         ", ".join("%.0f" % e.Volume for e in (END_BLIND, END_ENTRY))))
stuck = {n: g.common(cyl_x(min(st) / 2 - 0.01, g.BoundBox.XMin - 1, g.BoundBox.XMax + 1)).Volume
         for n, g, st in (("bore", BORE_GAUGE, GAUGE_BORES), ("grip", GRIP_GAUGE, GAUGE_GRIPS))}
check("case_test: gauges_pass_the_rod", max(stuck.values()) < 1e-3,
      "a rod as thick as each comb's tightest hole runs its whole length: only the holes stop it (%s mm3 in its way)"
      % ", ".join("%s %.4f" % kv for kv in stuck.items()))
for name, shp in (("board A", A_STRUCT), ("board B", B_STRUCT), ("test A", A_TEST), ("test B", B_TEST)):
    bb = shp.BoundBox  # a fingerprint of each half's structure, to tell a change that leaves one alone
    print("fingerprint %s: %.3f mm3, box %s" % (name, shp.Volume, " ".join("%.3f" % v for v in (
        bb.XMin, bb.YMin, bb.ZMin, bb.XMax, bb.YMax, bb.ZMax))))
if QUICK:
    failed = sum(not c["ok"] for c in checks)
    print("structure only: %d passed, %d failed; nothing written" % (len(checks) - failed, failed))
    sys.stdout.flush()
    os._exit(1 if failed else 0)


# --- face and floor inlays ------------------------------------------------------------------------------------
def moved_z(shape, dz):
    s = shape.copy()
    s.translate(V(0, 0, dz))
    return s


def build_parts(sp, structs, src=None):
    """A board's printable parts by name, as (solid, filament): each half's body, its face (field, lines and the
    text, one part per feature so each can be left out: it then prints as the field around it), the lineage in the
    wells and the guide on the lid's floor. With src, another board's parts, the face, lineage and guide are cut
    from its own, as the case test's are from the board's."""
    bx, by, tag = sp["bx"], sp["by"], "" if src is None else "case_test: "
    parts = {}
    for which, s in (("A", -1), ("B", 1)):
        st = structs[which]
        box = blk(-min(FX, bx), min(FX, bx), s * SEAM, s * min(FY, by), T - INLAY, T)
        if src is None:
            field = box.cut(EDGE_CUT[which])
            lines = polys_to_prism(FACE["lines_" + which.lower()], T - INLAY, T).common(field)
            texts = {f: polys_to_prism(FACE["%s_%s" % (f, which.lower())], T - INLAY, T).common(field)
                     for f in TEXT_FEATURES}
        else:  # whatever of the half is in the face layer: less its chamfers, its pockets and a ladder's pips
            field = box.common(st)
            lines = src["lines " + which][0].common(field)
            texts = {f: src["%s %s" % (f, which)][0].common(field) for f in TEXT_FEATURES}
            texts = {f: t for f, t in texts.items() if t.Volume > 1e-3}
        brown = field.cut(lines)
        for t in texts.values():
            brown = brown.cut(t)
        body = st.cut(box)
        if which == "A":
            wd = sp["well_d"]
            zone = fuse([cyl_z(x, y, WELL_R - 0.4, wd - 0.01, wd + LINEAGE_T + 0.01) for x, y in sp["cells"]])
            lineage = (polys_to_prism(FACE["lineage_a"], wd, wd + LINEAGE_T) if src is None
                       else moved_z(src["lineage"][0], wd - BOARD["well_d"]).common(zone))
            body = body.cut(lineage)
            parts["lineage"] = (lineage, F_FIELD)
            outside = lineage.cut(zone).Volume
            check(tag + "lineage_in_wells", outside < 0.01 and lineage.Volume > 50 * len(sp["cells"]) / len(CELLS),
                  "%.0f mm3 of lineage inlay; %.3f mm3 outside the well floors" % (lineage.Volume, outside))
        else:
            fz = T - sp["floor_b"]
            floor = blk(-(bx - WALL), bx - WALL, SEAM + RIVER_WALL, by - FAR_WALL, fz, fz + GUIDE_T)
            guide = (polys_to_prism(json.load(open(os.path.join(OUT, "guide.json")))["polygons"], fz, fz + GUIDE_T)
                     if src is None else moved_z(src["guide"][0], BOARD["floor_b"] - sp["floor_b"]).common(floor))
            check(tag + "guide_on_lid_floor", guide.common(floor).Volume > guide.Volume - 0.01,
                  "%.0f mm3 of move guide inside the lid's floor" % guide.Volume)
            body = body.cut(guide)
            parts["guide"] = (guide, F_FIELD)
        parts["body " + which] = (body, F_BASE)
        parts["field " + which] = (brown, F_FIELD)
        parts["lines " + which] = (lines, F_LINES)
        for f, t in texts.items():
            parts["%s %s" % (f, which)] = (t, F_LINES)
        text_v = sum(t.Volume for t in texts.values())
        check(tag + "face_fills_inlay_layer: " + which, abs(lines.Volume + text_v + brown.Volume - field.Volume) < 0.05,
              "lines %.0f + text %.0f (%s) + field %.0f = %.0f mm3" % (lines.Volume, text_v, ", ".join(
                  "%s %.0f" % (f, t.Volume) for f, t in texts.items()), brown.Volume, field.Volume))
        if src is None:
            check("text_features_present: " + which, all(t.Volume > 1 for t in texts.values()),
                  ", ".join("%s %.1f mm3" % (f, t.Volume) for f, t in texts.items()))
        own = "lineage" if which == "A" else "guide"
        mine = [p for n, (p, _) in parts.items() if n.endswith(" " + which) or n == own]
        whole = sum(p.Volume for p in mine)
        check(tag + "parts_make_the_half: " + which, abs(whole - st.Volume) < 0.5 and lines.Volume > 1,
              "%.0f mm3 of parts for a half of %.0f" % (whole, st.Volume))
    return parts


print("inlays ...")
parts = build_parts(BOARD, {"A": A_STRUCT, "B": B_STRUCT})
test_parts = build_parts(TEST, {"A": A_TEST, "B": B_TEST}, parts)

# --- print layout: face down, open -----------------------------------------------------------------------------
whole = Part.makeCompound([p for p, _ in parts.values()])
bb = whole.BoundBox
PLACE_X = 138.5  # center of the X2D two-nozzle zone (x 20.5..256), rounded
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


def write_plate(path, objects, plate_name, pauses):
    """objects: [(name, {part: (solid, filament)}, cx, cy)], each face down with its own origin at (cx, cy); pauses:
    the print heights its hardware goes in at, written into the file at the board's layer height."""
    obs = []
    for name, shapes, cx, cy in objects:
        objparts = []
        for pname, (shp, ext) in shapes.items():
            v, t, m = mesh_data(shp, fine=pname.startswith(("lines", "lineage", "guide") + TEXT_FEATURES))
            m.write(os.path.join(OUT, "%s-%s.stl" % (name, pname.replace(" ", "-"))))
            objparts.append({"name": pname, "extruder": ext, "verts": v, "tris": t})
        obs.append({"name": name, "transform": placement(cx, cy), "parts": objparts})
    bambu3mf.write(path, obs, plate_name=plate_name, title="Folding xiangqi board (open, face down)",
                   designer="remix of Josh-3D, CC BY-NC-SA", pauses=sorted(pauses.values()), layer=LAYER)


def write_obj(path, name, shapes, plate_name, cx=PLACE_X, cy=128.0):
    write_plate(path, [(name, shapes, cx, cy)], plate_name, PAUSES)  # the hinge coupon holds both halves' pockets


print("exporting ...")
# CAD for remixers: the two halves' structure (hinge, wells, pockets, feet) without the color inlays, whose
# thousands of glyph edges make a full STEP ~300 MB. The inlays ship as STL/3MF parts.
Part.makeCompound([A_STRUCT, B_STRUCT]).exportStep(os.path.join(OUT, "board.step"))
write_obj(os.path.join(OUT, "xiangqi-board.3mf"), "board", parts, "Folding board")

# the case test's plate: the small board in the middle of the bed, and in front of it the two gauges and the board's
# two hinge ends, each lying as the board does and moved to the bed by its own middle
Part.makeCompound([A_TEST, B_TEST]).exportStep(os.path.join(OUT, "case-test.step"))
TEST_AT = (128.0, 150.0)
EXTRAS_AT = {"bore gauge": (128.0, 78.0), "grip gauge": (92.0, 54.0), "blind end": (130.0, 54.0),
             "entry end": (166.0, 54.0), "stand-in piece 1": (198.0, 82.0), "stand-in piece 2": (198.0, 50.0)}
plate = [("case-test", test_parts, TEST_AT[0], TEST_AT[1])]
boxes = [(TEST_AT[0] - TEST_BX, TEST_AT[0] + TEST_BX, TEST_AT[1] - TEST_BY, TEST_AT[1] + TEST_BY)]
for name, shp in extras.items():
    b = shp.BoundBox
    moved = shp.copy()
    moved.translate(V(-b.Center.x, -b.Center.y, 0))
    cx, cy = EXTRAS_AT[name]
    plate.append(("case-test-" + name.replace(" ", "-"), {name: (moved, F_BASE)}, cx, cy))
    boxes.append((cx - b.XLength / 2, cx + b.XLength / 2, cy - b.YLength / 2, cy + b.YLength / 2))
apart = min(max(a[0] - b[1], b[0] - a[1], a[2] - b[3], b[2] - a[3]) for n, a in enumerate(boxes) for b in boxes[n + 1:])
check("case_test: plate", apart >= 5 and min(b[0] for b in boxes) >= 30 and max(b[1] for b in boxes) <= BED - 30
      and min(b[2] for b in boxes) >= 30 and max(b[3] for b in boxes) <= BED - 30,
      "%d objects, %.1f mm or more apart, inside x %.0f..%.0f and y %.0f..%.0f of the bed"
      % (len(boxes), apart, min(b[0] for b in boxes), max(b[1] for b in boxes), min(b[2] for b in boxes),
         max(b[3] for b in boxes)))
write_plate(os.path.join(OUT, "xiangqi-case-test.3mf"), plate, "Case test", TEST_PAUSES)
test_mass = (sum(p.Volume for p, _ in test_parts.values()) + sum(e.Volume for e in extras.values())) * 1.24e-3

# the hinge test of the first releases, the middle of the river cut from the board: still written, for the site's
# pages and the release list that name it, until they take the case test
COUPON_Y = 20.0  # 40 mm across the river, as released (it held a disc pocket whole)
crop = blk(-40, 40, -COUPON_Y, COUPON_Y, -R_K - 1, T + 1)
coupon = {k: (p.common(crop), e) for k, (p, e) in parts.items()}
coupon = {k: v for k, v in coupon.items() if v[0].Volume > 1e-3}
edge = COUPON_Y - RANKS[0] - max(LID_MAG_D, MAG_D) / 2
check("coupon_holds_its_pockets", edge >= 1.5,
      "coupon %.0f mm across the river; %.1f mm of wall beyond its first-rank pockets" % (2 * COUPON_Y, edge))
check("hinge_coupon_has_both_halves", "body A" in coupon and "body B" in coupon and
      len([s for s in SEGS if s[0] < 40 and s[1] > -40]) >= 3, "%d parts" % len(coupon))
write_obj(os.path.join(OUT, "xiangqi-hinge-coupon.3mf"), "hinge-coupon", coupon, "Hinge test")
for f, pz in (("xiangqi-board.3mf", PAUSES), ("xiangqi-case-test.3mf", TEST_PAUSES),
              ("xiangqi-hinge-coupon.3mf", PAUSES)):
    ok = [round(h + LAYER, 4) for h in sorted(pz.values())]
    got = bambu3mf.pauses_in(os.path.join(OUT, f))
    check("pauses_in_the_file: " + f, [t for t, _ in got] == ok and all(g == bambu3mf.pause_gcode(t) for t, g in got),
          "the file stops before its %s mm layers, the bed dropping %g mm at each" % (ok, bambu3mf.PAUSE_DROP))

report = {
    "params": {"T": T, "closed": 2 * T, "SKIN_A": SKIN_A, "LID_SKIN": LID_SKIN, "R_K": R_K, "PIN_D": PIN_D,
               "PIN_L": PIN_L, "BORE": BORE, "GRIP_AF": GRIP_AF, "GRIP_L": GRIP_L, "RIVER_WALL": RIVER_WALL,
               "SEG_L": round(SEG_L, 2), "NOTCH_R": round(NOTCH_R, 2),
               "PLACE_X": PLACE_X, "fillet": FACE["fillet"], "WELL_D": WELL_D, "PIECE_H": PIECE_H,
               "FLOOR_B": FLOOR_B, "KN_GAP": KN_GAP, "CHAMFER": CHAMFER, "FOOT_H": FOOT_H},
    "print": {"footprint_mm": [round(bb.XLength, 1), round(bb.YLength, 1)], "height_mm": round(print_h, 1),
              "solid_mass_g_upper_bound": round(mass)},
    "hardware": {"board magnets 4x6 (half A, sealed)": len(BOARD["pts"]),
                 "lid magnets 4 x 1.6 (half B, sealed)": len(BOARD["pts"]),
                 "catch magnets 4x6 (three in each far rim, sealed)": 2 * len(CATCH_X),
                 "hinge pin: 3 mm stainless rod, 200 mm": 1, "piece magnets 4x6": 32,
                 "piece steel discs 1/2 inch x ~1 mm (sealed; mild steel or 430 stainless, not 304)": 32,
                 "rubber bumpers 8 mm x 2-2.5 mm (feet)": 4},
    "print_pauses_mm": PAUSES,
    "case_test": {"footprint_mm": [2 * TEST_BX, round(2 * (TEST_BY - SEAM) + 2 * SEAM, 1)],
                  "closed_mm": [2 * TEST_BX, TEST_BY, 2 * T], "solid_mass_g_upper_bound": round(test_mass),
                  "magnet_pocket_mm_by_pips": list(TEST_MAG_D.values()),
                  "lid_magnet_skin_mm": LID_SKIN,
                  "lid_floor_mm": TEST["floor_b"], "well_depth_mm": TEST["well_d"],
                  "print_pauses_mm": TEST_PAUSES,
                  "bore_gauge_mm_from_the_pip": GAUGE_BORES, "grip_gauge_mm_from_the_pip": GAUGE_GRIPS,
                  "hardware": {"magnets 4x6": len(TEST["pts"]) + 2 * len(TEST["catch_x"]) + 2,
                               "thin magnets 4 x 1.6 (the lid)": len(TEST["pts"]), "rubber bumpers": 2,
                               "the hinge pin, passing through": 1}},
    "checks": checks, "passed": sum(c["ok"] for c in checks), "failed": sum(not c["ok"] for c in checks),
}
json.dump(report, open(os.path.join(OUT, "report.json"), "w"), indent=1, ensure_ascii=False)
print("checks: %d passed, %d failed" % (report["passed"], report["failed"]))
if report["failed"]:  # freecadcmd ignores sys.exit, so a failed check exits hard
    sys.stdout.flush()
    os._exit(1)

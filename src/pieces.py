"""Xiangqi pieces: Josh-3D's magnetic pucks, remixed to teach the characters.

Top: the oldest attested form of the piece's character (oracle bone / bronze / seal), from public-domain
tracings of real inscriptions (src/glyphs.py -> out/glyphs/*.json; run that first).
Side: simplified character, Mandarin pinyin, traditional character, Cantonese Jyutping, evenly spaced.

Run headless from the project root:
    /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd src/pieces.py

The side text is a flush inlay 0.8 mm deep in the piece's own face color (white on red's pieces,
black on black's), so it adds no new filament to the plate.

The bronze body is rebuilt as clean CAD from measurements of the original mesh (same profile,
magnet pocket and top recess, checked by volume). Writes out/pieces/*.3mf (one per plate, colors
pre-assigned), per-variant STEP/STL, and out/pieces/report.json.
"""

import json
import math
import os
import sys

import Draft
import FreeCAD as App
import numpy as np
import Part
from scipy import ndimage

V = App.Vector
ROOT = os.getcwd()
sys.path.insert(0, os.path.join(ROOT, "src"))
import bambu3mf  # noqa: E402
import piece_top  # noqa: E402

OUT = os.path.join(ROOT, "out", "pieces")
os.makedirs(os.path.join(OUT, "variants"), exist_ok=True)
FONT_SC = os.path.join(ROOT, "fonts", "NotoSansSC-Bold.otf")
FONT_TC = os.path.join(ROOT, "fonts", "NotoSansTC-Bold.otf")

# ---------------------------------------------------------------------------
# Body, measured from the original PieceBody mesh (src/probe_piece*.py)
# ---------------------------------------------------------------------------
R_EQ = 10.704  # radius at the equator, z = 0
R_BARREL = 22.41  # profile arc radius: the side is very slightly barreled
FILLET = 1.0  # top and bottom outer edges
Z0, Z1 = -4.5, 4.5  # 9.0 tall
MAG_R, MAG_TOP, MAG_CH = 2.05, 1.5, 0.5  # 4 x 6 mm magnet pocket from the bottom, 0.5 chamfer at the mouth
RECESS_R, RECESS_Z = 8.918, 3.5  # 1 mm top recess, filled by the disc + pictograph inlays
MESH_BODY_VOL = 2798.8  # volume of the original body mesh

# ---------------------------------------------------------------------------
# Side text
# ---------------------------------------------------------------------------
INLAY_D = 0.8  # radial depth of the color inlay (two 0.4 mm lines)
CJK_INK_H = 5.4  # tallest character's ink height
PINYIN_CAP = 3.7  # pinyin cap height (FreeCAD's ShapeString Size is the cap height); x-height about 2.8 mm
BAND = 2.95  # every glyph stays within |z| <= BAND, clear of the edge fillets (they start at |z| = 3.66)
NOZZLE = 0.2  # the pieces print with 0.2 mm hotends (a matched pair on the X2D)
MIN_STROKE = 0.25  # strokes thinner than this would be under about one 0.2 mm line
LABEL_GAP_MIN = 2.5  # mm of bare bronze between neighboring labels around the side

# filaments, as in the original project: 1 bronze body, 2 off-white, 3 black
F_BODY, F_WHITE, F_BLACK = 1, 2, 3
SIDES = {
    # red's pieces wear the white tops (red moves first); black's wear black
    "red": {"disc": F_WHITE, "icon": F_BLACK, "text": F_WHITE},
    "black": {"disc": F_BLACK, "icon": F_WHITE, "text": F_BLACK},
}
# Readings and sayings come from data/set.json, the one source for every word on the set and the site
# (validated by tests/test_data.py).
DATA = json.load(open(os.path.join(ROOT, "data", "set.json"), encoding="utf-8"))
PIECES = {p["kind"]: {side: (p[side]["simp"], p[side]["trad"], p[side]["pinyin"], p[side]["jyutping"])
                      for side in ("red", "black")} for p in DATA["pieces"]}
COUNT = {"General": 1, "Advisor": 2, "Elephant": 2, "Chariot": 2, "Horse": 2, "Canon": 2, "Soldier": 5}
# the test print: hardest characters (將 傌 俥), all four tone marks, both text colors
COUPON = [("black", "General"), ("red", "Horse"), ("red", "Chariot"), ("black", "Soldier")]
# faces per syllable in Noto Sans CJK: i/j carry a dot, a pinyin tone mark is its own face, a Jyutping tone
# number is one face (so a missing mark or number shows up as a wrong count)
ROMAN_FACES = {"shuài": 7, "jiàng": 8, "shì": 4, "xiàng": 7, "jū": 4, "mǎ": 3, "pào": 4, "bīng": 5, "zú": 3,
               "seoi3": 6, "zoeng3": 6, "si6": 4, "soeng3": 6, "zoeng6": 6, "geoi1": 6, "maa5": 4, "paau3": 5,
               "bing1": 6, "zeot1": 5}

doc = App.newDocument("pieces")
checks = []


def check(name, ok, detail=""):
    checks.append({"check": name, "ok": bool(ok), "detail": detail})
    print("%s  %s  %s" % ("PASS" if ok else "FAIL", name, detail))


# ---------------------------------------------------------------------------
# body
# ---------------------------------------------------------------------------
def barrel(r_eq, z0, z1, fillet=0.0):
    """Solid of revolution with the barrel side; r_eq at z=0, profile arc radius R_BARREL - (R_EQ - r_eq)."""
    rb = R_BARREL - (R_EQ - r_eq)
    cx = r_eq - rb
    ra, rc = cx + math.sqrt(rb ** 2 - z0 ** 2), cx + math.sqrt(rb ** 2 - z1 ** 2)
    arc = Part.Arc(V(ra, 0, z0), V(r_eq, 0, 0), V(rc, 0, z1)).toShape()
    wire = Part.Wire([Part.makeLine(V(0, 0, z0), V(ra, 0, z0)), arc,
                      Part.makeLine(V(rc, 0, z1), V(0, 0, z1)), Part.makeLine(V(0, 0, z1), V(0, 0, z0))])
    solid = Part.Face(wire).revolve(V(0, 0, 0), V(0, 0, 1), 360)
    solid = Part.Solid(Part.Shell(solid.Faces)) if solid.ShapeType != "Solid" else solid
    if fillet:
        # the two horizontal rim circles only; the revolve's seam is also a circle (the barrel arc)
        rims = [e for e in solid.Edges if isinstance(e.Curve, Part.Circle) and abs(abs(e.Curve.Axis.z) - 1) < 1e-9
                and e.Curve.Radius > 5]
        assert len(rims) == 2, rims
        solid = solid.makeFillet(fillet, rims)
    return solid


OUTER = barrel(R_EQ, Z0, Z1, FILLET)
INNER = barrel(R_EQ - INLAY_D, Z0 - 1, Z1 + 1)  # the inlay's back face: the side offset inward by INLAY_D
hole = Part.makeCylinder(MAG_R, MAG_TOP - Z0, V(0, 0, Z0)).fuse(
    Part.makeCone(MAG_R + MAG_CH, MAG_R, MAG_CH, V(0, 0, Z0)))
recess = Part.makeCylinder(RECESS_R, Z1 - RECESS_Z + 0.1, V(0, 0, RECESS_Z))
ORIGINAL = OUTER.cut(hole).cut(recess)  # Josh-3D's body, rebuilt: checked against his mesh, then improved below
check("body_rebuild_matches_original", abs(ORIGINAL.Volume - MESH_BODY_VOL) / MESH_BODY_VOL < 0.002,
      "rebuilt %.2f vs original mesh %.2f mm3" % (ORIGINAL.Volume, MESH_BODY_VOL))

# The finished piece: its magnet sealed inside (no glue, nothing showing), and a 1/2-inch steel disc above the magnet
# for weight; the disc also backs the magnet like a pot magnet, so it grips the board harder. Pieces print top face
# down, so whatever drops in at a pause falls toward the top (+z here): the disc lies on its pocket's ceiling and the
# magnet hangs from the disc. Two pauses per plate: the discs, then the magnets.
BOTTOM_CAP = 0.4  # the plastic under the magnet; the coin legend is inlaid in it
MAGNET_L_MAX, WDISC_D, WDISC_T_MAX = 6.1, 13.2, 1.2  # 4 x 6 magnet (+ tolerance); 12.7 mm steel disc, ~1 mm thick
WDISC_CEIL = Z0 + BOTTOM_CAP + MAGNET_L_MAX + WDISC_T_MAX  # the stack always fits above the cap
WDISC_FLOOR = WDISC_CEIL - WDISC_T_MAX - 0.1
# the sealed magnet's pocket, 4.2 mm across: the original's 4.1 is here a plain hole filled at a pause, as the board's
# 4.09 pockets were on its case test, which refused Alex's magnets; 4.19 took them snug (2026-12-26)
POCKET_R = 2.1
mag_pocket = Part.makeCylinder(POCKET_R, WDISC_FLOOR - (Z0 + BOTTOM_CAP) + 0.01, V(0, 0, Z0 + BOTTOM_CAP))
disc_pocket = Part.makeCylinder(WDISC_D / 2, WDISC_CEIL - WDISC_FLOOR, V(0, 0, WDISC_FLOOR))
# In print the disc pocket is a counterbore: the magnet's narrower pocket goes on from the middle of its ceiling. Cut
# straight, the first layer over the disc printed the magnet pocket's edge as a ring in mid-air 0.3 mm above the steel,
# and every bridge line that ran into it ended there and tore away: on the first red plate (2026-12-27, 0.10 mm layers)
# each disc showed through a hole-wide strip and the torn lines strung across the plate. So the pocket opens in steps,
# each line in them held at both ends: first a slot right across the disc pocket (the two sides bridge along it, from
# rim to rim), then a square (its two short sides bridge across the slot), then the round pocket (it only overhangs
# the square's corners). Each step is 0.2 mm, whole layers at 0.10 and 0.20, and wider than the round pocket by
# BRIDGE_MARGIN a side, so a bridged edge that sags or blobs can't catch the magnet a layer above the disc: there it
# would stand proud of the 8.6 mm pause and meet the nozzle.
BRIDGE_STEP, BRIDGE_MARGIN = 0.2, 0.2
BRIDGE_W = 2 * (POCKET_R + BRIDGE_MARGIN)
slot = Part.makeBox(BRIDGE_W, WDISC_D, BRIDGE_STEP + 0.01, V(-BRIDGE_W / 2, -WDISC_D / 2, WDISC_FLOOR - BRIDGE_STEP)
                    ).common(Part.makeCylinder(WDISC_D / 2, 1, V(0, 0, WDISC_FLOOR - 0.5)))
square = Part.makeBox(BRIDGE_W, BRIDGE_W, BRIDGE_STEP + 0.01,
                      V(-BRIDGE_W / 2, -BRIDGE_W / 2, WDISC_FLOOR - 2 * BRIDGE_STEP))
BODY = OUTER.cut(mag_pocket.fuse(disc_pocket).fuse(slot).fuse(square)).cut(recess)
check("body_valid", BODY.isValid() and len(BODY.Solids) == 1)


def open_at(z):
    """The body's open area inside the disc pocket's footprint at height z (a thin slab's missing volume)."""
    slab = Part.makeCylinder(WDISC_D / 2, 0.01, V(0, 0, z - 0.005))
    return (slab.Volume - slab.common(BODY).Volume) / 0.01


chord = 2 * math.sqrt((WDISC_D / 2) ** 2 - (BRIDGE_W / 2) ** 2)  # the slot's length along its edges, rim to rim
steps = [open_at(WDISC_FLOOR - (k + 0.5) * BRIDGE_STEP) for k in range(3)]
slot_area = slot.Volume / (BRIDGE_STEP + 0.01)
check("disc_pocket_bridges_held_both_ends",
      abs(steps[0] - slot_area) < 0.05 and slot.BoundBox.YLength > chord - 1e-6
      and abs(steps[1] - BRIDGE_W ** 2) < 0.05 and abs(steps[2] - math.pi * POCKET_R ** 2) < 0.05
      and abs(BRIDGE_STEP / 0.2 - round(BRIDGE_STEP / 0.2)) < 1e-9
      and Part.makeCylinder(POCKET_R - 0.01, WDISC_CEIL - (Z0 + BOTTOM_CAP) - 0.002,
                            V(0, 0, Z0 + BOTTOM_CAP + 0.001)).common(BODY).Volume < 1e-6,
      "over the disc, a %.1f mm slot rim to rim (%.1f mm2 open), then a %.1f mm square (%.1f), then the %.1f mm round "
      "pocket (%.1f), each %.1f mm; a magnet drops straight to the disc"
      % (BRIDGE_W, steps[0], BRIDGE_W, steps[1], 2 * POCKET_R, steps[2], BRIDGE_STEP))
PIECE_PAUSES = {"steel discs": round(Z1 - WDISC_FLOOR, 2), "magnets": round(Z1 - (Z0 + BOTTOM_CAP), 2)}  # print z
PIECE_LAYER = 0.1  # the pieces print at 0.10 mm layers on the 0.2 mm nozzles (PRINTING.md): their files pause on it
# The case test's stand-in (src/board.py lays two on its plate): the piece's own outside, plain, in one filament
# and with no pause, so the board's test needs no finished piece. It prints foot down. Its magnet drops into a hole
# in its top after printing and rests where a sealed piece's magnet rests, on BOTTOM_CAP of plastic above the foot:
# the board's pull seats it there and cannot draw it out, so the gap it tests is a real piece's. It has no steel
# disc, so it is about a gram lighter and grips a few percent less.
STANDIN_SEAT = Z0 + BOTTOM_CAP
STANDIN = OUTER.cut(Part.makeCylinder(POCKET_R, Z1 - STANDIN_SEAT + 0.01, V(0, 0, STANDIN_SEAT)).fuse(
    Part.makeCone(POCKET_R, POCKET_R + MAG_CH, MAG_CH + 0.001, V(0, 0, Z1 - MAG_CH))))
check("stand_in_piece", STANDIN.isValid() and len(STANDIN.Solids) == 1
      and abs(STANDIN.BoundBox.XLength - OUTER.BoundBox.XLength) < 1e-6
      and abs(STANDIN.BoundBox.ZLength - (Z1 - Z0)) < 1e-6
      and Part.makeCylinder(POCKET_R + 1.0, BOTTOM_CAP, V(0, 0, Z0)).cut(STANDIN).Volume < 1e-6
      and Part.makeCylinder(POCKET_R - 0.01, Z1 - STANDIN_SEAT,
                            V(0, 0, STANDIN_SEAT + 0.001)).common(STANDIN).Volume < 1e-6,
      "the piece's outside, %.2f x %.1f mm; a magnet dropped into the hole in its top rests on %.1f mm of solid "
      "plastic above the foot, as a sealed piece's does, its end %.1f mm down the hole"
      % (STANDIN.BoundBox.XLength, Z1 - Z0, BOTTOM_CAP, Z1 - STANDIN_SEAT - 6.0))
STANDIN.exportBrep(os.path.join(OUT, "stand-in.brep"))
check("sealed_magnet_and_weight", RECESS_Z - WDISC_CEIL >= 0.3 - 1e-9 and R_EQ - INLAY_D - WDISC_D / 2 >= 2.5
      and all(abs(z * 10 - round(z * 10)) < 1e-6 and abs(z * 5 - round(z * 5)) < 1e-6 for z in PIECE_PAUSES.values()),
      "magnet %.1f mm above the underside; %.1f mm of bronze between disc and top; %.1f mm wall to the side text; "
      "pauses at %s mm (on 0.1 and 0.2 mm layers)" % (BOTTOM_CAP, RECESS_Z - WDISC_CEIL,
                                                      R_EQ - INLAY_D - WDISC_D / 2, sorted(PIECE_PAUSES.values())))
PLA, STEEL, NEO = 1.24e-3, 7.85e-3, 7.5e-3  # g per mm3
FILL = 0.55  # a small solid at the default 15% infill: walls, top and bottom shells make it about 55% plastic
MASS = {"plastic (default infill)": round((BODY.Volume + recess.Volume) * PLA * FILL, 2),
        "steel disc": round(math.pi * 6.35 ** 2 * 1.0 * STEEL, 2), "magnet": round(math.pi * 2 ** 2 * 6 * NEO, 2)}
MASS["piece"] = round(sum(MASS.values()), 1)
check("weighted", MASS["piece"] >= 3.0, "about %.1f g a piece with its steel disc (Josh-3D's: about %.1f g)"
      % (MASS["piece"], MESH_BODY_VOL * PLA * FILL + MASS["magnet"]))


# ---------------------------------------------------------------------------
# text
# ---------------------------------------------------------------------------
def glyph_faces(text, font, size):
    ss = Draft.make_shapestring(String=text, FontFile=font, Size=size, Tracking=0)
    doc.recompute()
    faces = [f.copy() for f in ss.Shape.Faces]
    doc.removeObject(ss.Name)
    return faces


def compound_bb(faces):
    return Part.makeCompound(faces).BoundBox


# one size for every character: the tallest one's ink fills CJK_INK_H
all_chars = {c for p in PIECES.values() for s in p.values() for c in s[:2]}
probe = max(compound_bb(glyph_faces(c, FONT_TC if c in "帥將俥車傌馬砲" else FONT_SC, 10.0)).YLength for c in all_chars)
CJK_SIZE = 10.0 * CJK_INK_H / probe
# one baseline for every syllable (ShapeString puts it at y = 0): center the span from the lowest
# descender to the highest tone mark on z = 0, so jiàng and mǎ share a baseline
_ext = [compound_bb(glyph_faces(s, FONT_SC, PINYIN_CAP)) for s in ROMAN_FACES]
PINYIN_BASE = -(min(b.YMin for b in _ext) + max(b.YMax for b in _ext)) / 2


def element(text, font, size, cjk):
    """Faces of one label, centered horizontally on x = 0 and vertically on z = 0 (in the XY plane)."""
    faces = glyph_faces(text, font, size)
    bb = compound_bb(faces)
    dy = -(bb.YMin + bb.YMax) / 2 if cjk else PINYIN_BASE
    m = App.Matrix()
    m.move(V(-(bb.XMin + bb.XMax) / 2, dy, 0))
    return [f.transformGeometry(m) for f in faces]


RES = 0.02  # raster pitch for the stroke-width check, mm


def raster(face):
    """Even-odd fill of the face's discretized outlines on a RES grid (pixel centers), padded."""
    bb = face.BoundBox
    pad = MIN_STROKE
    xs = np.arange(bb.XMin - pad, bb.XMax + pad, RES) + RES / 2
    ys = np.arange(bb.YMin - pad, bb.YMax + pad, RES) + RES / 2
    X, Y = np.meshgrid(xs, ys)
    inside = np.zeros(X.shape, dtype=bool)
    for w in face.Wires:
        pts = np.array([(p.x, p.y) for p in w.discretize(Deflection=RES / 4)])
        for (x1, y1), (x2, y2) in zip(pts, np.roll(pts, -1, axis=0)):
            if y1 == y2:
                continue
            crosses = (y1 > Y) != (y2 > Y)
            inside ^= crosses & (X < (x2 - x1) * (Y - y1) / (y2 - y1) + x1)
    return inside


def opening_loss(face, w):
    """Fraction of a glyph's area thinner than w: what a morphological opening with a w-wide disc removes.
    (Raster, because FreeCAD's makeOffset2D segfaults on some glyph outlines.)"""
    img = raster(face)
    r = int(round(w / 2 / RES))
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    disc = xx ** 2 + yy ** 2 <= r * r
    kept = ndimage.binary_opening(img, structure=disc)
    return 1.0 - kept.sum() / max(1, img.sum())


def wrap(faces, slot_deg):
    """Each glyph face becomes a radial prism at its own angle (so wide labels follow the curve),
    clipped to the INLAY_D-deep skin of the side."""
    out = []
    for f in faces:
        bb = f.BoundBox
        xc = (bb.XMin + bb.XMax) / 2
        m = App.Matrix()
        m.move(V(-xc, 0, 0))
        g = f.transformGeometry(m)
        g.rotate(V(0, 0, 0), V(1, 0, 0), 90)  # XY -> XZ: text reads along +x, up is +z, seen from -y
        g.translate(V(0, -(R_EQ + 1.0), 0))
        prism = g.extrude(V(0, INLAY_D + 2.5, 0))
        prism.rotate(V(0, 0, 0), V(0, 0, 1), slot_deg + math.degrees(xc / R_EQ))
        out.append(prism.common(OUTER).cut(INNER))
    return out


def build_variant(side, kind):
    simp, trad, py, jyut = PIECES[kind][side]
    labels = [(simp, FONT_SC, CJK_SIZE, True), (py, FONT_SC, PINYIN_CAP, False),
              (trad, FONT_TC, CJK_SIZE, True), (jyut, FONT_SC, PINYIN_CAP, False)]
    elems = [element(text, font, size, cjk) for text, font, size, cjk in labels]
    widths = [compound_bb(f).XLength for f in elems]
    circ = 2 * math.pi * R_EQ
    gap = (circ - sum(widths)) / len(widths)  # equal bronze gaps between the four labels
    check("labels_fit_around: %s %s" % (side, kind), gap >= LABEL_GAP_MIN,
          "gap %.1f mm (labels %.1f of %.1f mm)" % (gap, sum(widths), circ))
    slots, s = [], 0.0  # the simplified character is centered on angle 0 (facing -y)
    for i, w in enumerate(widths):
        if i:
            s += widths[i - 1] / 2 + gap + w / 2
        slots.append(math.degrees(s / R_EQ))
    inlays, worst, report = [], 0.0, []
    for (text, _font, _size, cjk), faces, slot in zip(labels, elems, slots):
        bb = compound_bb(faces)
        losses = [opening_loss(f, MIN_STROKE) for f in faces]
        worst = max(worst, max(losses))
        solids = wrap(faces, slot)
        n_ok = sum(1 for s in solids if s.Volume > 1e-4)
        report.append({"label": text, "faces": len(faces), "inlaid": n_ok, "w": round(bb.XLength, 2),
                       "z": [round(bb.YMin, 2), round(bb.YMax, 2)],
                       "thin_area_pct": [round(100 * x, 1) for x in losses]})
        tag = "%s %s %s" % (side, kind, text)
        check("all_glyph_parts_inlaid: " + tag, n_ok == len(faces), "%d/%d faces" % (n_ok, len(faces)))
        check("inside_band: " + tag, bb.YMin >= -BAND and bb.YMax <= BAND, "z %.2f..%.2f" % (bb.YMin, bb.YMax))
        if not cjk:
            check("tone_mark_present: " + tag, len(faces) == ROMAN_FACES[text], "%d faces" % len(faces))
        inlays.extend(s for s in solids if s.Volume > 1e-4)
    inlay = inlays[0].fuse(inlays[1:]) if len(inlays) > 1 else inlays[0]
    body = BODY.cut(inlay)
    tag = "%s %s" % (side, kind)
    check("inlay_flush_and_conserves_volume: " + tag, abs(body.Volume + inlay.Volume - BODY.Volume) < 0.01,
          "body %.2f + inlay %.2f vs %.2f" % (body.Volume, inlay.Volume, BODY.Volume))
    check("no_overlap: " + tag, body.common(inlay).Volume < 1e-3)
    check("solids_valid: " + tag, body.isValid() and inlay.isValid() and len(body.Solids) == 1)
    return body, inlay, report, worst


# ---------------------------------------------------------------------------
# the top: ancient glyph (icon color) inlaid flush in the disc (disc color), filling the 1 mm recess
# ---------------------------------------------------------------------------
def top_parts(side, kind):
    """src/piece_top.py's construction and checks, which the studio's other sets of tops share (src/top_sets.py)."""
    data = json.load(open(os.path.join(ROOT, "out", "glyphs", "%s-%s.json" % (side, kind.lower()))))
    glyph, disc = piece_top.top_parts(data, RECESS_R, RECESS_Z, Z1, check, "%s %s" % (side, kind))
    return glyph, disc, data


# ---------------------------------------------------------------------------
# the underside: a saying laid out like a Chinese cash coin (方孔錢), the magnet as its hole: an outer rim, a
# square frame round the hole, four characters upright at top, right, bottom, left (read clockwise, 旋讀).
# Red's in simplified, black's in traditional. Each saying contains the piece's own character; readings and
# meanings are in README.md (checked against two dictionaries each).
# ---------------------------------------------------------------------------
SAYINGS = {(side, p["kind"]): p[side]["saying"]["text"] for p in DATA["pieces"] for side in ("red", "black")}
COIN_RIM, COIN_RIM_W = 9.1, 0.5  # outer rim ring (the flat underside ends at r 9.4)
COIN_SQ, COIN_SQ_W = 3.3, 0.5  # square frame round the magnet (its chamfered mouth is r 2.55)
COIN_CHAR_R, COIN_CHAR_H = 6.05, 4.1  # character centers, ink height
BOTTOM_T = 0.4  # two layers; the underside prints last (pieces print top face down)


def bottom_parts(side, kind):
    """Coin legend in 'flipped-over' view coordinates (u right, v up as you look at the underside), placed
    on the piece with x = -u so it reads correctly when you turn the piece over about its y axis."""
    text = SAYINGS[(side, kind)]
    font = FONT_SC if side == "red" else FONT_TC
    size = CJK_SIZE * COIN_CHAR_H / CJK_INK_H
    faces = []
    for ch, (u, v) in zip(text, [(0, COIN_CHAR_R), (COIN_CHAR_R, 0), (0, -COIN_CHAR_R), (-COIN_CHAR_R, 0)]):
        fs = glyph_faces(ch, font, size)
        bb = compound_bb(fs)
        m = App.Matrix()
        m.move(V(u - (bb.XMin + bb.XMax) / 2, v - (bb.YMin + bb.YMax) / 2, 0))
        faces += [f.transformGeometry(m) for f in fs]
    rim = Part.Face(Part.Wire(Part.makeCircle(COIN_RIM))).cut(
        Part.Face(Part.Wire(Part.makeCircle(COIN_RIM - COIN_RIM_W))))
    a, b = COIN_SQ, COIN_SQ - COIN_SQ_W
    sq = Part.Face(Part.makePolygon([V(-a, -a, 0), V(a, -a, 0), V(a, a, 0), V(-a, a, 0), V(-a, -a, 0)])).cut(
        Part.Face(Part.makePolygon([V(-b, -b, 0), V(b, -b, 0), V(b, b, 0), V(-b, b, 0), V(-b, -b, 0)])))
    solids = []
    for f in faces + rim.Faces + sq.Faces:
        g = f.mirror(V(0, 0, 0), V(1, 0, 0))  # view -> piece: x = -u
        g.translate(V(0, 0, Z0))
        solids.append(g.extrude(V(0, 0, BOTTOM_T)))
    legend = solids[0].fuse(solids[1:]).removeSplitter()
    tag = "%s %s %s" % (side, kind, text)
    rmax = max(math.hypot(vx.X, vx.Y) for vx in legend.Vertexes)
    rmin = min(math.hypot(vx.X, vx.Y) for vx in legend.Vertexes)
    check("coin_legend_on_flat_underside: " + tag, rmax <= 9.35 and rmin >= MAG_R + MAG_CH + 0.15,
          "r %.2f..%.2f (flat %.2f..9.4)" % (rmin, rmax, MAG_R + MAG_CH))
    loss = max(opening_loss(f, MIN_STROKE) for f in faces)
    check("coin_strokes_printable: " + tag, loss < 0.12,
          "worst glyph %.1f%% thinner than %.2f mm" % (100 * loss, MIN_STROKE))
    return legend


mesh_of = piece_top.mesh_of


def mesh_data(m):
    pts, tris = m.Topology
    return [(p.x, p.y, p.z) for p in pts], [tuple(t) for t in tris]


# ---------------------------------------------------------------------------
# build all 14 variants
# ---------------------------------------------------------------------------
variants, text_report, thin = {}, {}, {}
for kind in PIECES:
    for side in SIDES:
        body, inlay, rep, worst = build_variant(side, kind)
        name = "%s-%s" % (side, kind.lower())
        glyph, disc, gdata = top_parts(side, kind)
        bottom = bottom_parts(side, kind)
        before = body.Volume
        body = body.cut(bottom)
        check("coin_legend_flush: %s %s" % (side, kind), abs(before - body.Volume - bottom.Volume) < 0.01,
              "%.2f mm3 legend" % bottom.Volume)
        meshes = {"body": mesh_of(body), "text": mesh_of(inlay), "glyph": mesh_of(glyph), "disc": mesh_of(disc),
                  "bottom": mesh_of(bottom, fine=True)}
        variants[(side, kind)] = {k: mesh_data(m) for k, m in meshes.items()}
        text_report[name] = rep + [{"top": gdata["what"], "underside": SAYINGS[(side, kind)]}]
        thin[name] = round(100 * worst, 1)
        Part.makeCompound([body, inlay, glyph, disc, bottom]).exportStep(os.path.join(OUT, "variants", name + ".step"))
        for k, m in meshes.items():
            m.write(os.path.join(OUT, "variants", "%s-%s.stl" % (name, k)))
        print("built", name)


def piece_object(side, kind, x, y):
    simp, trad, py, jyut = PIECES[kind][side]
    v = variants[(side, kind)]
    col = SIDES[side]
    parts = [{"name": "body", "extruder": F_BODY, "verts": v["body"][0], "tris": v["body"][1]},
             {"name": "side text", "extruder": col["text"], "verts": v["text"][0], "tris": v["text"][1]},
             {"name": "top disc", "extruder": col["disc"], "verts": v["disc"][0], "tris": v["disc"][1]},
             {"name": "top glyph", "extruder": col["icon"], "verts": v["glyph"][0], "tris": v["glyph"][1]},
             {"name": "underside saying", "extruder": col["text"], "verts": v["bottom"][0], "tris": v["bottom"][1]}]
    tf = list(bambu3mf.FLIP_X)
    tf[9:12] = [x, y, -Z0]
    return {"name": "%s %s %s %s %s %s" % (side.capitalize(), kind, simp, trad, py, jyut), "transform": tf,
            "parts": parts}  # default infill (Alex chose faster plates over solid pieces); the disc adds the weight


def plate(entries, cols, pitch=30.0, cx=138.0, cy=128.0):
    rows = (len(entries) + cols - 1) // cols
    objs = []
    for i, (side, kind) in enumerate(entries):
        r, c = divmod(i, cols)
        objs.append(piece_object(side, kind, cx + (c - (cols - 1) / 2) * pitch, cy + ((rows - 1) / 2 - r) * pitch))
    return objs


for side in SIDES:
    entries = [(side, k) for k in PIECES for _ in range(COUNT[k])]
    check("sixteen_pieces: " + side, len(entries) == 16)
    bambu3mf.write(os.path.join(OUT, "xiangqi-pieces-%s.3mf" % side), plate(entries, 4),
                   plate_name="%s pieces" % side.capitalize(),
                   title="Xiangqi pieces: ancient tops, pinyin and Jyutping (%s)" % side,
                   designer="remix of Josh-3D, CC BY-NC-SA", pauses=sorted(PIECE_PAUSES.values()), layer=PIECE_LAYER)
bambu3mf.write(os.path.join(OUT, "xiangqi-coupon.3mf"), plate(COUPON, 2),
               plate_name="Text test", title="Xiangqi side-text test (4 real pieces)",
               designer="remix of Josh-3D, CC BY-NC-SA", pauses=sorted(PIECE_PAUSES.values()), layer=PIECE_LAYER)
for f in ["xiangqi-pieces-%s.3mf" % side for side in SIDES] + ["xiangqi-coupon.3mf"]:
    ok = [round(h + PIECE_LAYER, 4) for h in sorted(PIECE_PAUSES.values())]
    got = bambu3mf.pauses_in(os.path.join(OUT, f))
    check("pauses_in_the_file: " + f, [t for t, _ in got] == ok and all(g == bambu3mf.pause_gcode(t) for t, g in got),
          "the file stops before its %s mm layers, the bed dropping %g mm at each" % (ok, bambu3mf.PAUSE_DROP))

summary = {
    "params": {"R_EQ": R_EQ, "INLAY_D": INLAY_D, "CJK_SIZE": round(CJK_SIZE, 3), "CJK_INK_H": CJK_INK_H,
               "PINYIN_CAP": PINYIN_CAP, "PINYIN_BASE": round(PINYIN_BASE, 3), "BAND": BAND, "MIN_STROKE": MIN_STROKE},
    "thinner_than_min_stroke_pct_worst": thin,
    "print_pauses_mm": PIECE_PAUSES,
    "hardware_per_piece": {"magnet 4x6 (sealed)": 1, "steel disc 1/2 inch x ~1 mm (sealed)": 1},
    "mass_g": MASS,
    "labels": text_report,
    "checks": checks,
    "passed": sum(c["ok"] for c in checks), "failed": sum(not c["ok"] for c in checks),
}
with open(os.path.join(OUT, "report.json"), "w") as fh:
    json.dump(summary, fh, indent=1, ensure_ascii=False)
print("checks: %d passed, %d failed" % (summary["passed"], summary["failed"]))
if summary["failed"]:  # freecadcmd ignores sys.exit, so a failed check exits hard
    sys.stdout.flush()
    os._exit(1)

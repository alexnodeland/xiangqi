# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "scikit-image", "shapely>=2", "pillow"]
# ///
"""Move guide inlaid on the inside of the lid (half B's tray floor): how each piece moves, in pictures.

    uv run --script src/guide.py        (after src/glyphs.py)

Eight panels, 4 x 2, read like the traditional piece order. Back row: the key, General, Advisor, Elephant.
Front row: Horse, Chariot, Cannon, Soldier. Each panel has the piece's two tops (red's and black's, the same
glyphs printed on the pieces) with their characters and pinyin, the English name, a diagram on board points,
and a short note. One colour (brown on the cream floor), so symbols differ by shape:
  ● this piece   ○ can move here   ■ a piece in the way   ✕ not allowed   ◉ can capture   ≈ the river

Writes out/board/guide.json (play frame: x = -u, read from the tray side) and out/board/guide-preview.png.
"""

import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely import affinity
from shapely.geometry import LineString, Point, box, mapping, shape
from shapely.ops import unary_union

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from textpoly import text_poly  # noqa: E402

ROOT = os.getcwd()
OUT = os.path.join(ROOT, "out", "board")
GLY = os.path.join(ROOT, "out", "glyphs")
FONT_SC = os.path.join(ROOT, "fonts", "NotoSansSC-Bold.otf")
FONT_TC = os.path.join(ROOT, "fonts", "NotoSansTC-Bold.otf")

# the lid's tray floor in tray view: u right, v away from a reader at half A's far edge (play: x = -u, y = v)
U0, U1 = -109.5 + 1.5, 109.5 - 1.5
V0, V1 = 3.8 + 1.5, 108.0 - 1.5
COLS, ROWS = 4, 2
PW, PH = (U1 - U0) / COLS, (V1 - V0) / ROWS
LINE = 0.5  # grid lines and frames
MIN_FEATURE, MIN_GAP = 0.45, 0.3  # printability, 0.4 nozzle
P = 5.0  # diagram pitch (palace diagrams: P_PAL)
P_PAL = 7.5
NOTE_EM, NAME_EM, LABEL_EM = 3.6, 4.6, 3.8

checks = []


def check(name, ok, detail=""):
    checks.append({"check": name, "ok": bool(ok), "detail": detail})
    print("%s  %s  %s" % ("PASS" if ok else "FAIL", name, detail))


# --- symbols --------------------------------------------------------------------------------------------------
def disc(c, r):
    return Point(c).buffer(r, quad_segs=24)


def ring(c, r_out, w=0.6):
    return disc(c, r_out).difference(disc(c, r_out - w))


def square(c, a=2.8):
    return box(c[0] - a / 2, c[1] - a / 2, c[0] + a / 2, c[1] + a / 2)


def cross(c, a=2.4, w=0.6):
    h = a / 2
    return unary_union([LineString([(c[0] - h, c[1] - h), (c[0] + h, c[1] + h)]).buffer(w / 2, cap_style="flat"),
                        LineString([(c[0] - h, c[1] + h), (c[0] + h, c[1] - h)]).buffer(w / 2, cap_style="flat")])


def target(c):
    return ring(c, 1.9, 0.6).union(disc(c, 0.6))


PIECE_R, RING_R = 1.9, 1.6
SYMBOL_R = {"piece": PIECE_R, "ring": RING_R, "block": 2.0, "x": 1.7, "target": 1.9}


def symbol(kind, c):
    return {"piece": lambda: disc(c, PIECE_R), "ring": lambda: ring(c, RING_R), "block": lambda: square(c),
            "x": lambda: cross(c), "target": lambda: target(c)}[kind]()


def arrow(pts, start_r=0.0, end_r=0.0, w=0.8, head=2.0):
    """Polyline arrow from pts[0] to pts[-1], starting start_r from the first point, ending end_r short."""
    pts = [np.array(p, dtype=float) for p in pts]
    d0 = (pts[1] - pts[0]) / np.linalg.norm(pts[1] - pts[0])
    d1 = (pts[-1] - pts[-2]) / np.linalg.norm(pts[-1] - pts[-2])
    pts[0] = pts[0] + d0 * start_r
    tip = pts[-1] - d1 * end_r
    pts[-1] = tip - d1 * head * 0.9
    shaft = LineString(pts).buffer(w / 2, cap_style="flat", join_style="round")
    n = np.array([-d1[1], d1[0]])
    base = tip - d1 * head
    headp = box(0, 0, 0, 0).union(LineString([tuple(base + n * head / 2), tuple(tip), tuple(base - n * head / 2)])
                                  .convex_hull)
    return shaft.union(headp)


def wavy(y, x0, x1, amp=0.45, period=3.0):
    xs = np.linspace(x0, x1, 120)
    return LineString(np.column_stack([xs, y + amp * np.sin(2 * math.pi * (xs - x0) / period)])).buffer(
        LINE / 2, cap_style="flat")


def river(y_mid, x0, x1):
    """Two wavy lines: the river band."""
    return unary_union([wavy(y_mid - 1.0, x0, x1), wavy(y_mid + 1.0, x0, x1)])


def pt(i, j, n, m, p=P):
    return ((i - (n - 1) / 2) * p, (j - (m - 1) / 2) * p)


def grid(n, m, p=P, palace=False):
    lines = [LineString([pt(0, j, n, m, p), pt(n - 1, j, n, m, p)]) for j in range(m)]
    lines += [LineString([pt(i, 0, n, m, p), pt(i, m - 1, n, m, p)]) for i in range(n)]
    if palace:
        lines += [LineString([pt(0, 0, n, m, p), pt(n - 1, m - 1, n, m, p)]),
                  LineString([pt(0, m - 1, n, m, p), pt(n - 1, 0, n, m, p)])]
    return unary_union([ln.buffer(LINE / 2, cap_style="square") for ln in lines])


def diagram(n, m, marks, arrows=(), p=P, palace=False, river_between=None, river_above=False, extra=None):
    """marks: [(kind, i, j)]; arrows: [[(i, j), ...], start_r, end_r]. Grid lines are knocked out around marks."""
    g = grid(n, m, p, palace)
    art, keep_clear = [], []
    for kind, i, j in marks:
        c = pt(i, j, n, m, p)
        art.append(symbol(kind, c))
        keep_clear.append(disc(c, SYMBOL_R[kind] + 0.5))
    for path, s0, s1 in arrows:
        a = arrow([pt(i, j, n, m, p) for i, j in path], s0, s1)
        art.append(a)
        keep_clear.append(a.buffer(0.45))
    x0, x1 = pt(0, 0, n, m, p)[0] - 1.5, pt(n - 1, 0, n, m, p)[0] + 1.5
    if river_between is not None:  # river between rows j and j + 1: no file lines cross it
        y = (pt(0, river_between, n, m, p)[1] + pt(0, river_between + 1, n, m, p)[1]) / 2
        keep_clear.append(box(x0 + 1.5, y - 1.9, x1 - 1.5, y + 1.9))
        art.append(river(y, x0, x1))
    if river_above:
        y = pt(0, m - 1, n, m, p)[1] + 3.6
        art.append(river(y, x0, x1))
    if extra is not None:
        art.append(extra)
        keep_clear.append(extra.buffer(0.45))
    g = g.difference(unary_union(keep_clear))
    return unary_union([g] + art)


# --- the seven pieces ------------------------------------------------------------------------------------------
def jump_arc():
    """Cannon capture: from (2,0) over the screen at (2,2) to the target at (2,4), bowing to the right."""
    a, b = np.array(pt(2, 0, 5, 5)), np.array(pt(2, 4, 5, 5))
    ctrl = (a + b) / 2 + np.array([6.0, 0.0])
    ts = np.linspace(0.12, 0.86, 40)
    pts = [tuple((1 - t) ** 2 * a + 2 * (1 - t) * t * ctrl + t ** 2 * b) for t in ts]
    return arrow(pts, 0, 0, w=0.7, head=1.8)


PIECES = [
    ("General", ("帅", "shuài"), ("将", "jiàng"),
     diagram(3, 3, [("piece", 1, 1), ("ring", 1, 0), ("ring", 0, 1), ("ring", 2, 1), ("ring", 1, 2)],
             p=P_PAL, palace=True),
     "One step straight, inside the palace. The generals may never face each other."),
    ("Advisor", ("仕", "shì"), ("士", "shì"),
     diagram(3, 3, [("piece", 1, 1), ("ring", 0, 0), ("ring", 2, 0), ("ring", 0, 2), ("ring", 2, 2)],
             p=P_PAL, palace=True),
     "One step diagonally, inside the palace."),
    ("Elephant", ("相", "xiàng"), ("象", "xiàng"),
     diagram(5, 5, [("piece", 2, 2), ("ring", 0, 0), ("ring", 4, 0), ("ring", 0, 4), ("block", 3, 3), ("x", 4, 4)],
             arrows=[([(2, 2), (0, 0)], PIECE_R + 0.3, RING_R + 0.3)], river_above=True),
     "Two points diagonally. Can be blocked. Never crosses the river."),
    ("Horse", ("马", "mǎ"), ("马", "mǎ"),
     diagram(5, 5, [("piece", 2, 2), ("ring", 1, 0), ("ring", 3, 0), ("ring", 0, 1), ("ring", 4, 1),
                    ("ring", 0, 3), ("ring", 4, 3), ("block", 2, 3), ("x", 1, 4), ("x", 3, 4)],
             arrows=[([(2, 2), (2, 1), (1, 0)], PIECE_R + 0.3, RING_R + 0.3)]),
     "One point straight, then one diagonal. Can be blocked."),
    ("Chariot", ("车", "jū"), ("车", "jū"),
     diagram(5, 5, [("piece", 2, 2)], arrows=[([(2, 2), (0, 2)], PIECE_R + 0.3, 0),
                                               ([(2, 2), (4, 2)], PIECE_R + 0.3, 0),
                                               ([(2, 2), (2, 0)], PIECE_R + 0.3, 0),
                                               ([(2, 2), (2, 4)], PIECE_R + 0.3, 0)]),
     "Any distance in a straight line. Cannot jump."),
    ("Cannon", ("炮", "pào"), ("炮", "pào"),
     diagram(5, 5, [("piece", 2, 0), ("block", 2, 2), ("target", 2, 4)],
             arrows=[([(2, 0), (0, 0)], PIECE_R + 0.3, 0), ([(2, 0), (4, 0)], PIECE_R + 0.3, 0),
                     ([(2, 0), (2, 1)], PIECE_R + 0.3, 0)], extra=jump_arc()),
     "Moves like the chariot. Captures by jumping exactly one piece."),
    ("Soldier", ("兵", "bīng"), ("卒", "zú"),
     diagram(5, 5, [("piece", 1, 0), ("ring", 1, 1), ("piece", 3, 3), ("ring", 3, 4), ("ring", 2, 3),
                    ("ring", 4, 3)], river_between=1),
     "One point forward. Across the river, also sideways. Never back."),
]


def wrap(text, width, em):
    lines, cur = [], ""
    for w in text.split():
        cand = (cur + " " + w).strip()
        g = text_poly(cand, FONT_SC, em)
        if cur and g.bounds[2] - g.bounds[0] > width:
            lines.append(cur)
            cur = w
        else:
            cur = cand
    return lines + [cur]


def text_at(txt, font, em, x, y, anchor="left"):
    g = text_poly(txt, font, em)
    b = g.bounds
    dx = {"left": x - b[0], "centre": x - (b[0] + b[2]) / 2}[anchor]
    return affinity.translate(g, dx, y)


def icon(side, kind, c):
    fname = {"Cannon": "canon"}.get(kind, kind.lower())  # the original model calls it "Canon"
    polys = [shape(p) for p in json.load(open(os.path.join(GLY, "icon-%s-%s.json" % (side, fname))))["polygons"]]
    return affinity.translate(unary_union(polys), *c).union(ring(c, 5.9, LINE))


def frame():
    r = box(-PW / 2 + 0.6, -PH / 2 + 0.6, PW / 2 - 0.6, PH / 2 - 0.6).buffer(-2.5).buffer(2.5)
    return r.exterior.buffer(LINE / 2)


def piece_panel(name, red, black, dia, note):
    top = PH / 2
    ic = [(-PW / 2 + 8.0, top - 8.0), (-PW / 2 + 21.0, top - 8.0)]
    parts = [frame(), icon("red", name, ic[0]), icon("black", name, ic[1])]
    for (ch, _), c in zip((red, black), ic):  # each side's character under its top
        g = text_poly(ch, FONT_SC, LABEL_EM)
        b = g.bounds
        parts.append(affinity.translate(g, c[0] - (b[0] + b[2]) / 2, c[1] - 8.0 - (b[1] + b[3]) / 2))
    parts.append(text_at(name, FONT_SC, NAME_EM, -PW / 2 + 28.5, top - 8.6))
    pys = red[1] if red[1] == black[1] else "%s · %s" % (red[1], black[1])
    parts.append(text_at(pys, FONT_SC, NOTE_EM, -PW / 2 + 28.5, top - 14.2))
    # body: diagram on the left, note on the right
    body_top, body_bot = top - 19.0, -PH / 2 + 1.5
    db = dia.bounds
    dc = (-PW / 2 + 1.8 + (db[2] - db[0]) / 2, (body_top + body_bot) / 2)
    parts.append(affinity.translate(dia, dc[0] - (db[0] + db[2]) / 2, dc[1] - (db[1] + db[3]) / 2))
    nx = -PW / 2 + 1.8 + (db[2] - db[0]) + 2.2
    lines = wrap(note, PW / 2 - 2.0 - nx, NOTE_EM)
    lh = 4.15
    y0 = (body_top + body_bot) / 2 + (len(lines) - 1) * lh / 2 - 1.3
    for k, ln in enumerate(lines):
        parts.append(text_at(ln, FONT_SC, NOTE_EM, nx, y0 - k * lh))
    return unary_union(parts), lines, (db[2] - db[0], db[3] - db[1])


def key_panel():
    top = PH / 2
    parts = [frame(), text_at("象棋", FONT_TC, 7.5, -PW / 2 + 3.0, top - 9.5),
             text_at("xiàngqí", FONT_SC, NOTE_EM, -PW / 2 + 22.0, top - 5.6),
             text_at("zoeng6 kei4", FONT_SC, NOTE_EM, -PW / 2 + 22.0, top - 10.0)]
    rows = [("piece", "this piece"), ("ring", "can move here"), ("block", "a piece in the way"),
            ("x", "not allowed"), ("target", "can capture"), ("river", "the river")]
    y = top - 17.0
    for kind, label in rows:
        c = (-PW / 2 + 5.5, y + 1.2)
        parts.append(river(c[1], c[0] - 2.6, c[0] + 2.6) if kind == "river" else symbol(kind, c))
        parts.append(text_at(label, FONT_SC, NOTE_EM, -PW / 2 + 10.5, y))
        y -= 4.6
    parts.append(text_at("Red moves first", FONT_SC, NOTE_EM, -PW / 2 + 3.0, y - 0.6))
    return unary_union(parts)


ORDER = [["key", "General", "Advisor", "Elephant"], ["Horse", "Chariot", "Cannon", "Soldier"]]
by_name = {p[0]: p for p in PIECES}
panels, report = [], {}
for r, row in enumerate(ORDER):
    for c, name in enumerate(row):
        cu, cv = U0 + (c + 0.5) * PW, V1 - (r + 0.5) * PH
        if name == "key":
            g = key_panel()
            report[name] = {}
        else:
            g, lines, dsize = piece_panel(*by_name[name])
            report[name] = {"note_lines": lines, "diagram_mm": [round(v, 1) for v in dsize]}
            check("note_fits: " + name, len(lines) <= 7, "%d lines" % len(lines))
        b = g.bounds
        check("panel_inside_frame: " + name, b[0] >= -PW / 2 and b[2] <= PW / 2 and b[1] >= -PH / 2 and b[3] <= PH / 2,
              "%.1f..%.1f x %.1f..%.1f of %.1f x %.1f" % (b[0], b[2], b[1], b[3], PW, PH))
        panels.append(affinity.translate(g, cu, cv))
guide = unary_union(panels).simplify(0.01)

# printability on a raster: features narrower than MIN_FEATURE, cream gaps narrower than MIN_GAP
RES = 0.02


def rasterise(geom, res, bounds, pad=10):
    """Even-odd per polygon, OR-composited, so one polygon's hole never erases another polygon's ink."""
    x0, y0, x1, y1 = bounds
    W, H = int((x1 - x0) / res) + 2 * pad, int((y1 - y0) / res) + 2 * pad
    out = np.zeros((H, W), dtype=bool)
    for poly in (geom.geoms if geom.geom_type == "MultiPolygon" else [geom]):
        bx0, by0, bx1, by1 = poly.bounds
        c0, r0 = int((bx0 - x0) / res) + pad - 2, int((y1 - by1) / res) + pad - 2
        w, h = int((bx1 - bx0) / res) + 5, int((by1 - by0) / res) + 5
        im = Image.new("L", (w, h), 0)
        d = ImageDraw.Draw(im)
        f = lambda x, y, c0=c0, r0=r0: ((x - x0) / res + pad - c0, (y1 - y) / res + pad - r0)
        d.polygon([f(x, y) for x, y in poly.exterior.coords], fill=255)
        for hole in poly.interiors:
            d.polygon([f(x, y) for x, y in hole.coords], fill=0)
        out[r0:r0 + h, c0:c0 + w] |= np.asarray(im) > 127
    return out


ink = rasterise(guide, RES, guide.bounds)


def opening(m, r):
    er = ndimage.distance_transform_edt(m) > r
    return ndimage.distance_transform_edt(~er) <= r


thin = 1 - opening(ink, MIN_FEATURE / 2 / RES).sum() / ink.sum()
narrow = ~ink & ~opening(~ink, MIN_GAP / 2 / RES)
lab, n = ndimage.label(narrow)
sizes = ndimage.sum(narrow, lab, range(1, n + 1)) * RES ** 2 if n else np.array([0.0])
# Grid lines, frames and symbols are built at >= 0.5 mm by construction; what falls under the limits is letter
# joins, arrow tips and the ends of crosses, which the slicer prints as single lines or merges. Recorded, and a
# hard failure only past what that explains.
warnings = []
thin_pct, gap_mm2 = 100 * thin, float(sizes[sizes > 0.05].sum())
check("guide_strokes_printable", thin_pct < 12, "%.1f%% of the ink narrower than %.2f mm (letter joins, tips)"
      % (thin_pct, MIN_FEATURE))
check("guide_gaps_printable", gap_mm2 < 25, "%.1f mm2 of cream narrower than %.2f mm (inside letters)"
      % (gap_mm2, MIN_GAP))
warnings.append({"note": "text at 2.6 mm cap height is at the limit of a 0.4 nozzle; %.1f%% thin ink, %.1f mm2 "
                         "narrow gaps" % (thin_pct, gap_mm2)})

play = affinity.scale(guide, -1, 1, origin=(0, 0))  # seen from the tray side
json.dump({"polygons": [mapping(p) for p in (play.geoms if play.geom_type == "MultiPolygon" else [play])],
           "panels": report, "checks": checks, "warnings": warnings},
          open(os.path.join(OUT, "guide.json"), "w"), ensure_ascii=False)

prev = rasterise(guide, 0.2, (U0 - 3, V0 - 3, U1 + 3, V1 + 3), pad=0)
rgb = np.zeros(prev.shape + (3,), dtype=np.uint8)
rgb[:] = (211, 183, 167)
rgb[prev] = (90, 62, 20)
im = Image.fromarray(rgb)
im.save(os.path.join(OUT, "guide-preview.png"))
print("checks: %d passed, %d failed" % (sum(c["ok"] for c in checks), sum(not c["ok"] for c in checks)))
raise SystemExit(1 if any(not c["ok"] for c in checks) else 0)

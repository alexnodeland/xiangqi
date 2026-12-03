# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "scikit-image", "shapely>=2", "pillow"]
# ///
"""2-D artwork for the folding board, as polygons in the board's play frame (mm, y up, fold line y = 0).

    uv run --script src/boardface.py        (after src/glyphs.py)

Writes out/board/face.json with:
  field_a / field_b   the brown field each half's face prints on (its outline; the body rings it)
  lines_a / lines_b   the grid (white), rebuilt from Josh-3D's measured board and checked against it
  river_a / river_b   楚河 (half A) and 漢界 汉界 (half B) with Mandarin pinyin and Cantonese Jyutping, each
                      upright for the player on that side
  numbers_a/_b, talk_a/_b, river_a/_b, palace_a/_b
                      the face's text by feature (white), so each prints as its own part and can be left out;
                      text_a / text_b is their union, for the previews
  lineage_a           the storage-square artwork on half A's tray floor (brown), already mirrored so it
                      reads correctly looking into the open tray
  cells_a             which piece lives in which storage square
"""

import json
import os

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely import affinity
from shapely.geometry import LineString, Polygon, box, mapping, shape
from shapely.ops import unary_union
from skimage import measure  # noqa: F401  (textpoly needs it in this env)

from textpoly import text_poly

ROOT = os.getcwd()
OUT = os.path.join(ROOT, "out", "board")
os.makedirs(OUT, exist_ok=True)
FONT_SC = os.path.join(ROOT, "fonts", "NotoSansSC-Bold.otf")
FONT_TC = os.path.join(ROOT, "fonts", "NotoSansTC-Bold.otf")

PITCH, LINE_W, FRAME_R = 23.0, 1.6, 6.8  # measured: pitch, line width, frame corner radius at the centerline
FILES = [PITCH * i for i in range(-4, 5)]
RANKS = [11.5 + PITCH * k for k in range(5)]  # |y| of each half's rank lines
SEAM = 0.2
FX, FY = 105.0, 115.5  # the brown field (Josh-3D: 210 x 231)
RIVER_BAND = (SEAM + 1.0, RANKS[0] - LINE_W / 2 - 1.0)  # |y| range for the river text

checks = []


def check(name, ok, detail=""):
    checks.append({"check": name, "ok": bool(ok), "detail": detail})
    print("%s  %s  %s" % ("PASS" if ok else "FAIL", name, detail))


def grid(sign, fillet):
    """One half's grid lines (sign -1 = half A, y < 0)."""
    y0, y1 = RANKS[0], RANKS[-1]
    frame_c = box(-92, y0, 92, y1).buffer(-FRAME_R, join_style="mitre").buffer(FRAME_R, quad_segs=32)
    parts = [frame_c.exterior.buffer(LINE_W / 2, cap_style="flat", join_style="mitre")]
    parts += [LineString([(-92, y), (92, y)]).buffer(LINE_W / 2, cap_style="flat") for y in RANKS[1:-1]]
    parts += [LineString([(x, y0), (x, y1)]).buffer(LINE_W / 2, cap_style="flat") for x in FILES[1:-1]]
    # the palace: the three ranks nearest the player, files -23..23
    pa, pb = RANKS[2], RANKS[4]
    parts += [LineString([(-23, pb), (23, pa)]).buffer(LINE_W / 2, cap_style="flat"),
              LineString([(23, pb), (-23, pa)]).buffer(LINE_W / 2, cap_style="flat")]
    g = unary_union(parts)
    if fillet:  # rounds every cell's corners, as the original does
        g = g.buffer(fillet, quad_segs=16).buffer(-fillet, quad_segs=16)
    g = g.intersection(box(-93, y0 - 1, 93, y1 + 1))
    return affinity.scale(g, 1, sign, origin=(0, 0))


# --- calibrate the cell-corner fillet against the original inlay --------------------------------------
ref = json.load(open(os.path.join(ROOT, "ref", "josh3d-grid-outline.json")))  # 2-D outline of Josh-3D's grid inlay


def ref_shape(polys):
    outer = sorted((Polygon(p).buffer(0) for p in polys), key=lambda q: -q.area)
    geom = outer[0]
    for q in outer[1:]:
        geom = geom.difference(q) if geom.contains(q.representative_point()) else geom.union(q)
    return geom


ref_a = ref_shape(ref["BoardTop_Inlay1"])
best = min(((f, grid(-1, f).symmetric_difference(ref_a).area) for f in np.arange(0.0, 2.01, 0.1)),
           key=lambda t: t[1])
FILLET = round(float(best[0]), 2)
xor = best[1]
check("grid_matches_original", xor < 0.02 * ref_a.area, "fillet %.1f mm; differs from Josh-3D's inlay by %.1f of "
      "%.0f mm2 (%.2f%%)" % (FILLET, xor, ref_a.area, 100 * xor / ref_a.area))
lines_a, lines_b = grid(-1, FILLET), grid(1, FILLET)


# --- text: shared with the move guide (src/textpoly.py) ---------------------------------------------------


def river(items, centre_y, upright_sign):
    """items: [(text, font, em_mm, is_cjk)], laid left to right, centered on x = 0 and on the band."""
    gap = 4.0
    geoms = [text_poly(t, f, e) for t, f, e, _ in items]
    widths = [g.bounds[2] - g.bounds[0] for g in geoms]
    x = -(sum(widths) + gap * (len(items) - 1)) / 2
    placed = []
    # one baseline: CJK centered on the band, romanization x-height centered on it too
    for (_t, f, e, cjk), g, w in zip(items, geoms, widths):
        b = g.bounds
        if cjk:
            dy = -(b[1] + b[3]) / 2
        else:
            xh = text_poly("x", f, e).bounds
            dy = -(xh[1] + xh[3]) / 2
        placed.append(affinity.translate(g, x - b[0], dy))
        x += w + gap
    t = unary_union(placed)
    if upright_sign < 0:  # half B's player sits at +y: turn the text to face them
        t = affinity.rotate(t, 180, origin=(0, 0))
    return affinity.translate(t, 0, centre_y)


band_c = sum(RIVER_BAND) / 2
CJK_EM, ROM_EM = 7.0, 4.2
river_a = river([("楚河", FONT_TC, CJK_EM, True), ("Chǔ hé", FONT_SC, ROM_EM, False),
                 ("co2 ho4", FONT_SC, ROM_EM, False)], -band_c, 1)
river_b = river([("漢界", FONT_TC, CJK_EM, True), ("汉界", FONT_SC, CJK_EM, True), ("Hàn jiè", FONT_SC, ROM_EM, False),
                 ("hon3 gaai3", FONT_SC, ROM_EM, False)], band_c, -1)
for name, r, s in (("river_a", river_a, -1), ("river_b", river_b, 1)):
    b = r.bounds
    inside = RIVER_BAND[0] <= s * b[1 if s > 0 else 3] and s * b[3 if s > 0 else 1] <= RIVER_BAND[1]
    check("river_text_in_band: " + name, inside and abs(b[0]) < 90 and abs(b[2]) < 90,
          "y %.1f..%.1f, x %.1f..%.1f" % (b[1], b[3], b[0], b[2]))

# --- the margins: file numbers and table talk ------------------------------------------------------------
# File numbers as on Chinese boards: each player counts files 1-9 from their own right; red in Chinese
# numerals and (by Alex's choice) black too, though printed notation uses 1-9 for black. Behind each back
# rank, upright for that player.
FAR_C = (RANKS[-1] + LINE_W / 2 + FY) / 2  # center of the brown strip behind the back rank
NUM_EM = 6.0


def centred(g, x, y):
    b = g.bounds
    return affinity.translate(g, x - (b[0] + b[2]) / 2, y - (b[1] + b[3]) / 2)


nums_a = unary_union([centred(text_poly(n, FONT_TC, NUM_EM), x, -FAR_C)  # red: right is +x
                      for n, x in zip("一二三四五六七八九", sorted(FILES, reverse=True))])
nums_b = affinity.rotate(unary_union([centred(text_poly(n, FONT_TC, NUM_EM), x, -FAR_C)  # black, turned to face them
                                      for n, x in zip("一二三四五六七八九", sorted(FILES, reverse=True))]),
                         180, origin=(0, 0))

# Table talk: what you say across the board, in Mandarin (simplified + pinyin) and Cantonese (traditional +
# Jyutping), two lines in each side margin, the tops of the letters toward the board's edge.
TALK = {  # (half, side of the player): [line, line]; a line is [(text, kind)], kind: en / sc / tc / rom
    ("a", "left"): [[("check", "en"), ("将军", "sc"), ("jiāngjūn", "rom"), ("將軍", "tc"), ("zoeng1 gwan1", "rom")],
                    [("capture", "en"), ("吃", "sc"), ("chī", "rom"), ("食", "tc"), ("sik6", "rom")]],
    ("a", "right"): [[("draw", "en"), ("和棋", "sc"), ("héqí", "rom"), ("打和", "tc"), ("daa2 wo4", "rom")],
                     [("take back", "en"), ("悔棋", "sc"), ("huǐqí", "rom"), ("fui3 kei2", "rom")]],
    ("b", "left"): [[("resign", "en"), ("认输", "sc"), ("rènshū", "rom"), ("認輸", "tc"), ("jing6 syu1", "rom")],
                    [("play chess", "en"), ("下棋", "sc"), ("xiàqí", "rom"), ("捉棋", "tc"), ("zuk1 kei2", "rom")]],
    ("b", "right"): [[("the classic first move", "en"), ("炮二平五", "sc")],
                     [("pào èr píng wǔ", "rom"), ("paau3 ji6 ping4 ng5", "rom")]],
}
# Checkmate (将死) stays on the companion page only: its everyday Cantonese term is unconfirmed.
# Sources: Wiktionary, MDBG, words.hk, CantoDict, Taiwan MOE (README.md). 將軍 here is jiāng / zoeng1, not the
# piece's jiàng / zoeng3; Cantonese says 食 for capture and 打和 for a draw; 悔棋's 棋 takes the changed tone kei2.
TALK_FONT = {"en": (FONT_SC, 3.4), "sc": (FONT_SC, 4.0), "tc": (FONT_TC, 4.0), "rom": (FONT_SC, 3.4)}
GAP_AFTER = {"en": 3.2, "sc": 1.0, "tc": 1.0, "rom": 3.2}
SIDE_C = (92 + LINE_W / 2 + FX) / 2  # center of the side margin strip
STRIP = (RANKS[0] + 1.5, RANKS[-1] - 1.5)  # |y| span along the strip

# The palace label: 九 and 宮 large in each palace's front half, one in each triangle the diagonals make either side of
# the center file (empty at the start of play; only the general can step onto the front-center point), each under its
# readings, pinyin over Jyutping, just outside the palace toward the river. Upright for that half's player. One
# script per side, as on the pieces' undersides: red's palace (half A) in Simplified, black's (half B) in Traditional.
# The characters are set as large as fits with everything clear of every line; the readings at the margin talk's size.
TALK_C = sum(STRIP) / 2  # the talk, centered in its strip
PALACE_LABEL = {"a": (("九", "jiǔ", "gau2"), ("宫", "gōng", "gung1"), FONT_SC),
                "b": (("九", "jiǔ", "gau2"), ("宮", "gōng", "gung1"), FONT_TC)}
LABEL_CLEAR, LABEL_GAP = 0.6, 0.5  # from every line; between the two readings
ROM_EM = 3.4  # the readings, at the margin talk's size (TALK_FONT["rom"])

def talk_line(items):
    x, parts = 0.0, []
    for text, kind in items:
        g = text_poly(text, *TALK_FONT[kind])
        b = g.bounds
        parts.append(affinity.translate(g, x - b[0], 0))
        x += (b[2] - b[0]) + GAP_AFTER[kind]
    return unary_union(parts)


def strip(lines, side):
    """Two lines, centered, along a side margin of half A (the player sits at -y); tops toward the edge."""
    placed = []
    for k, line in enumerate(lines):
        g = talk_line(line)
        b = g.bounds
        placed.append(affinity.translate(g, -(b[0] + b[2]) / 2, (2.75 if k == 0 else -2.75) - (b[1] + b[3]) / 2))
    g = unary_union(placed)
    g = affinity.rotate(g, 90 if side == "left" else -90, origin=(0, 0))
    return affinity.translate(g, -SIDE_C if side == "left" else SIDE_C, -TALK_C)


def put(g, cx, top=None, bottom=None):
    """g centered on x = cx, with its top (or bottom) at the given y."""
    b = g.bounds
    return affinity.translate(g, cx - (b[0] + b[2]) / 2, (top - b[3]) if top is not None else (bottom - b[1]))


def palace_label(half, em, lines):
    """Half A's frame (the player at -y). Each character hangs just inside the palace's front line, slid out from the
    center file until it and its readings clear every line; None if a character of this size doesn't fit."""
    left, right, font = PALACE_LABEL[half]
    inside, outside = -RANKS[2] - LINE_W / 2 - LABEL_CLEAR - 0.2, -RANKS[2] + LINE_W / 2 + LABEL_CLEAR + 0.05
    out = []
    for (ch, py, jp), sgn in ((left, -1), (right, 1)):
        tri = Polygon([(sgn * 23, -RANKS[2]), (0, -RANKS[2]), (0, -RANKS[3])])
        for k in range(160):
            cx = sgn * (2.0 + 0.1 * k)
            c = put(text_poly(ch, font, em), cx, top=inside)
            j = put(text_poly(jp, FONT_SC, ROM_EM), cx, bottom=outside)
            pin = put(text_poly(py, FONT_SC, ROM_EM), cx, bottom=j.bounds[3] + LABEL_GAP)
            g = unary_union([c, j, pin])
            if tri.contains(c) and g.distance(lines) >= LABEL_CLEAR - 1e-6:
                out.append(g)
                break
        else:
            return None
    return unary_union(out)

talk_a = unary_union([strip(TALK[("a", "left")], "left"), strip(TALK[("a", "right")], "right")])
talk_b = affinity.rotate(unary_union([strip(TALK[("b", "left")], "left"), strip(TALK[("b", "right")], "right")]),
                         180, origin=(0, 0))
for name, g, lines in (("a", talk_a, lines_a), ("b", talk_b, lines_b)):
    b = g.bounds
    check("table_talk_in_margins: " + name, abs(b[0]) <= FX - 0.6 and abs(b[2]) <= FX - 0.6 and
          max(abs(b[1]), abs(b[3])) <= RANKS[-1] and min(abs(b[1]), abs(b[3])) >= RANKS[0],
          "x %.1f..%.1f, y %.1f..%.1f" % (b[0], b[2], b[1], b[3]))
    check("table_talk_clear_of_grid: " + name, g.distance(lines) >= 0.6, "%.2f mm from the nearest line"
          % g.distance(lines))
for name, g, lines in (("a", nums_a, lines_a), ("b", nums_b, lines_b)):
    b = g.bounds
    check("file_numbers_behind_back_rank: " + name, RANKS[-1] + LINE_W / 2 + 0.6 <= min(abs(b[1]), abs(b[3])) and
          max(abs(b[1]), abs(b[3])) <= FY - 0.6 and g.distance(lines) >= 0.6, "y %.1f..%.1f" % (b[1], b[3]))
# the largest characters that fit, the same for both palaces (the grid is the same on both halves)
for PALACE_EM in [x / 5 for x in range(60, 19, -1)]:  # 12.0 mm down to 4.0
    if palace_label("a", PALACE_EM, lines_a) is not None and palace_label("b", PALACE_EM, lines_a) is not None:
        break
palace_a = palace_label("a", PALACE_EM, lines_a)
palace_b = affinity.rotate(palace_label("b", PALACE_EM, lines_a), 180, origin=(0, 0))
# where each part may be: the characters in the palace's front half, the readings in the squares just in front of it
front_half = Polygon([(-23, -RANKS[2]), (23, -RANKS[2]), (0, -RANKS[3])])
front_squares = box(-23, -RANKS[2], 23, -RANKS[1])
for name, g, lines, sgn in (("a", palace_a, lines_a, 1), ("b", palace_b, lines_b, -1)):
    allowed = unary_union([affinity.scale(front_half, 1, sgn, origin=(0, 0)), affinity.scale(front_squares, 1, sgn,
                                                                                                   origin=(0, 0))])
    check("palace_label_on_palace: " + name, allowed.buffer(0.01).contains(g),
          "characters %.1f mm in the palace, readings %.1f mm in front of it; %.1f x %.1f mm in all"
          % (PALACE_EM, ROM_EM, g.bounds[2] - g.bounds[0], g.bounds[3] - g.bounds[1]))
    check("palace_label_clear_of_lines: " + name, g.distance(lines) >= LABEL_CLEAR - 1e-6,
          "%.2f mm from the nearest line" % g.distance(lines))
check("palace_label_readings_size", ROM_EM >= TALK_FONT["rom"][1],
      "readings at %.2f mm, the talk's at %.2f mm" % (ROM_EM, TALK_FONT["rom"][1]))


# printability on a raster, as for the move guide (src/guide.py): ink narrower than 0.45 mm, gaps narrower than 0.3
def rasterise(geom, res, pad=10):
    x0, y0, x1, y1 = geom.bounds
    W, H = int((x1 - x0) / res) + 2 * pad, int((y1 - y0) / res) + 2 * pad
    im = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(im)
    f = lambda x, y: ((x - x0) / res + pad, (y1 - y) / res + pad)  # noqa: E731
    for poly in (geom.geoms if geom.geom_type == "MultiPolygon" else [geom]):
        d.polygon([f(x, y) for x, y in poly.exterior.coords], fill=255)
        for hole in poly.interiors:
            d.polygon([f(x, y) for x, y in hole.coords], fill=0)
    return np.asarray(im) > 127


def opening(m, r):
    er = ndimage.distance_transform_edt(m) > r
    return ndimage.distance_transform_edt(~er) <= r


RES = 0.02
for half in ("a", "b"):  # the characters by the move guide's rule; the readings are held to the talk's size above
    char = unary_union([text_poly(PALACE_LABEL[half][i][0], PALACE_LABEL[half][2], PALACE_EM) for i in (0, 1)])
    ink = rasterise(char, RES)
    thin = 100 * (1 - opening(ink, 0.45 / 2 / RES).sum() / ink.sum())
    narrow = ~ink & ~opening(~ink, 0.3 / 2 / RES)
    lab, n = ndimage.label(narrow)
    sizes = ndimage.sum(narrow, lab, range(1, n + 1)) * RES ** 2 if n else np.array([0.0])
    gaps = float(sizes[sizes > 0.05].sum())
    check("palace_label_printable: " + half, thin < 12 and gaps < 5,
          "%.1f%% of the ink narrower than 0.45 mm, %.1f mm2 of gaps narrower than 0.3 mm" % (thin, gaps))

text_a = unary_union([river_a, nums_a, talk_a, palace_a])
text_b = unary_union([river_b, nums_b, talk_b, palace_b])

# --- storage squares (half A) ------------------------------------------------------------------------------
# Tray view: looking into the open tray from half A's far edge (u right, v toward the fold). Rows by v.
ROWS = {
    -92.0: ("red", ["Chariot", "Horse", "Elephant", "Advisor", "General", "Advisor", "Elephant", "Horse"]),
    -69.0: ("red", ["Chariot", "Canon", "Soldier", "Soldier", "Soldier", "Soldier", "Soldier", "Canon"]),
    -46.0: ("black", ["Chariot", "Canon", "Soldier", "Soldier", "Soldier", "Soldier", "Soldier", "Canon"]),
    -23.0: ("black", ["Chariot", "Horse", "Elephant", "Advisor", "General", "Advisor", "Elephant", "Horse"]),
}
U = [-80.5 + PITCH * i for i in range(8)]
cells, art = [], []
for v, (side, kinds) in ROWS.items():
    for u, kind in zip(U, kinds):
        lid = "%s-%s" % (side, kind.lower())
        lin = json.load(open(os.path.join(ROOT, "out", "glyphs", "lineage-%s.json" % lid)))
        poly = [shape(p) for p in lin["polygons"]]
        g = affinity.translate(unary_union(poly), u, v)
        art.append(affinity.scale(g, -1, 1, origin=(0, 0)))  # tray view -> play frame: x = -u (seen from below)
        cells.append({"side": side, "kind": kind, "x": -u, "y": v})
counts = {}
for c in cells:
    counts[(c["side"], c["kind"])] = counts.get((c["side"], c["kind"]), 0) + 1
want = {"General": 1, "Advisor": 2, "Elephant": 2, "Chariot": 2, "Horse": 2, "Canon": 2, "Soldier": 5}
check("every_piece_has_a_square", all(counts.get((s, k), 0) == n for s in ("red", "black") for k, n in want.items())
      and len(cells) == 32, "%d squares" % len(cells))
lineage_a = unary_union(art).simplify(0.02)  # 0.02 mm: far below a 0.4 nozzle, ~5x fewer vertices


def dump(g):
    polys = list(g.geoms) if g.geom_type == "MultiPolygon" else [g]
    return [mapping(p) for p in polys]


json.dump({"fillet": FILLET, "field_a": dump(box(-FX, -FY, FX, -SEAM)), "field_b": dump(box(-FX, SEAM, FX, FY)),
           "lines_a": dump(lines_a), "lines_b": dump(lines_b), "text_a": dump(text_a),
           "text_b": dump(text_b), "numbers_a": dump(nums_a), "numbers_b": dump(nums_b), "talk_a": dump(talk_a),
           "talk_b": dump(talk_b), "river_a": dump(river_a), "river_b": dump(river_b), "palace_a": dump(palace_a),
           "palace_b": dump(palace_b), "lineage_a": dump(lineage_a), "cells_a": cells, "checks": checks},
          open(os.path.join(OUT, "face.json"), "w"), ensure_ascii=False)

# preview of the open board's face and of half A's tray floor
S = 4
im = Image.new("RGB", (230 * S, 250 * S), (211, 183, 167))
dr = ImageDraw.Draw(im)
tx = lambda x, y: (115 * S + x * S, 125 * S - y * S)  # noqa: E731
dr.rectangle([tx(-105, 115.5), tx(105, SEAM)], fill=(110, 70, 30))
dr.rectangle([tx(-105, -SEAM), tx(105, -115.5)], fill=(110, 70, 30))
for g, col in ((lines_a, (235, 232, 224)), (lines_b, (235, 232, 224)), (text_a, (235, 232, 224)),
               (text_b, (235, 232, 224))):
    for p in (g.geoms if g.geom_type == "MultiPolygon" else [g]):
        dr.polygon([tx(x, y) for x, y in p.exterior.coords], fill=col)
        for h in p.interiors:
            dr.polygon([tx(x, y) for x, y in h.coords], fill=(110, 70, 30))
im.save(os.path.join(OUT, "face-preview.png"))
im = Image.new("RGB", (230 * S, 130 * S), (211, 183, 167))
dr = ImageDraw.Draw(im)
tv = lambda x, y: (115 * S - x * S, 5 * S - y * S)  # noqa: E731  (tray view: u = -x)
for p in (lineage_a.geoms if lineage_a.geom_type == "MultiPolygon" else [lineage_a]):
    dr.polygon([tv(x, y) for x, y in p.exterior.coords], fill=(90, 62, 20))
    for h in p.interiors:
        dr.polygon([tv(x, y) for x, y in h.coords], fill=(211, 183, 167))
for c in cells:
    cx, cy = tv(c["x"], c["y"])
    dr.ellipse([cx - 10.7 * S, cy - 10.7 * S, cx + 10.7 * S, cy + 10.7 * S], outline=(150, 120, 100))
im.save(os.path.join(OUT, "tray-preview.png"))
print("checks: %d passed, %d failed" % (sum(c["ok"] for c in checks), sum(not c["ok"] for c in checks)))
raise SystemExit(1 if any(not c["ok"] for c in checks) else 0)

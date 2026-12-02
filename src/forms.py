# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "scikit-image", "shapely>=2", "pillow"]
# ///
"""The website's ancient forms: traced inscription forms -> outlines and stroke lines for the landing page's art.

    uv run --script src/forms.py        (`just art` runs it; `just i18n` turns its output into docs/data/forms.svg)

Three kinds, all from the public-domain tracings in ref/glyphs/ (provenance in ref/glyphs/SOURCES.md); nothing is
drawn by hand:
  LINEAGE  象 as oracle bone, bronze and seal, for the landing page's hero ("象 grows up"), where they turn into the
           kaishu 象 the page sets in the site's own font (LXGW WenKai TC at 400: at display size the brush reads finer
           than bold). Each is scaled to one ink height and
           centred on the kaishu's ink, and its strokes are brought to its own script's weight, set against the
           kaishu's at that size: the thin line a knife cut in bone, the heavier cast line of a bronze, seal's even
           line, then the brush (thin strokes thickened along their skeleton, heavy ones eroded, a cast blob kept). So
           one form follows the next without jumping in size, and the line visibly thickens from knife to cast, evens
           out, and comes to the brush: that difference is part of what the hero shows.
           Each form, the kaishu too, also gets its stroke lines (its skeleton, split where strokes meet, gathered
           into strokes placed by hand: the kaishu's in its standard order, the ancient forms' in a reconstructed one,
           ANCIENT_ORDER), which the page draws in, one after another, to write the form.
  RUBBINGS the forms behind the chapters' marks, shown faint (as found: the tracing's own weights).
  WELLS    every form the tray's well floors show (src/glyphs.py LINEAGE, read from its source, so the Learn page's
           wells and the printed floors are one list), for the Learn page, where a piece lifted from its well shows
           its character growing up: each in a square, its ink fitted to one size and centred, as found (the
           tracing's own weights), with its stroke lines (a few, WELL_FADED, are faded in instead).
           Red's elephant is glyphs.py's composition (traced 木 and 目, placed as in CUHK E357): its two parts are two
           forms, each already in its place, so the sheet holds only attested tracings.

The kaishu's measures come from the font itself: fonts/LXGWWenKaiTC-Regular-xiang.ttf is the one glyph, as Google Fonts
serves it to the site (OFL, fonts/LICENSE-LXGW-WenKai-TC.txt).

Pipeline per form: rsvg-convert at the size that gives the ink its height in the sheet -> ink mask -> (lineage: the
weight) -> a slight blur so the outline is smooth, not stepped -> contours; the skeleton -> stroke lines ->
out/glyphs/forms.json (in the sheet's units, y down) + a preview + checks (a failed check fails the build).
"""

import json
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
from shapely.geometry import LineString, Polygon, mapping
from skimage import measure, morphology

ROOT = os.getcwd()
GLY = os.path.join(ROOT, "ref", "glyphs")
OUT = os.path.join(ROOT, "out", "glyphs")
KAI_FONT = os.path.join(ROOT, "fonts", "LXGWWenKaiTC-Regular-xiang.ttf")
os.makedirs(OUT, exist_ok=True)

# The hero's box, in sheet units: the kaishu is set at KAI_SIZE, so a unit is a thousandth of half an em.
BOX = (2000, 2400)
KAI_SIZE = 2000
CX, CY = BOX[0] / 2, BOX[1] / 2
PX = 1.0  # raster pixels a sheet unit
# The ancient forms stand a little taller than the kaishu (they are tall and narrow, it is square), so the three
# look the same size beside it. Each script's median stroke, as a share of the kaishu's: the knife's thin line, the
# heavier cast line, and seal's even one a little under the brush's median (a brush swells and thins about it).
LINEAGE_TALLER = 1.12
WEIGHT = {"oracle": 0.6, "bronze": 1.1, "seal": 0.92}
LINEAGE = {"xiang-oracle": ("象", "oracle"), "xiang-bronze": ("象", "bronze"), "xiang-seal": ("象", "seal")}
# the chapters' rubbings: Learn (馬, the horse), Play (將, the general: the chapter's own mark 將軍), Design (車, the
# chariot), Build (兵, two hands gripping an adze)
RUBBINGS = {"ma-oracle": ("馬", "oracle"), "jiang-seal": ("將", "seal"), "che-oracle": ("車", "oracle"),
            "bing-oracle": ("兵", "oracle")}
RUB_BOX = 2000  # a rubbing fits a square this many units across
# the wells' forms: in a square of RUB_BOX, the ink's longer side WELL_INK of it (the floor is round, so a form keeps
# clear of its edge), and their ids (f-well-<char>-<script>: letters only, and 士/石, 木/目 apart)
WELL_INK = 1300
# the well forms that fade in rather than being written: their skeleton's lines leave some ink unwritten (卒 bronze
# 0.44 %, 馬 bronze 1.6 %), or sit at the edge of the check (兵 oracle 0.20 %), where another build's raster libraries
# could tip them either way; every other form must be covered by its lines (the check below)
WELL_FADED = {("卒", "bronze"), ("馬", "bronze"), ("兵", "oracle")}
WELL_ID = {"帥": "shuai", "將": "jiang", "士": "shi", "木": "mu", "目": "mu-eye", "象": "xiang", "車": "che",
           "馬": "ma", "火": "huo", "炮": "pao", "石": "shi-stone", "兵": "bing", "卒": "zu"}
SMOOTH = 1.2  # px of blur before the contour: rounds the raster's steps, well under a stroke's width
TOL = 0.9  # units: the outline is simplified to within this (under half a pixel where the hero is largest)
LINE_TOL = 2.0  # units: a stroke line is simplified to within this
SPUR = 0.6  # a skeleton branch with a free end shorter than this many stroke widths is a spur, not a stroke
SLIVER = 0.06 * KAI_SIZE  # units: a piece of skeleton between two joins shorter than this joins its neighbour's stroke
# The kaishu is written in its standard stroke order: 教育部《國字標準字體筆順學習網》, 象 (12 畫, 豕部), read
# 2026-12-01 at https://stroke-order.learningweb.moe.edu.tw/searchW.jsp?WORD=象: 丿 ㇇ 丨 ㇕ 丨 一 丿 ㇁ 丿 丿 丿 ㇏.
# Each stroke is placed by hand on this font's own glyph as the points it passes through, in the order it is written
# (thousandths of an em from the text's start and baseline, y down); the skeleton's pieces are given to the stroke
# they lie along. The ancient forms have no standard order: theirs is reconstructed (ANCIENT_ORDER, below).
KAI_ORDER = [
    ("丿", [(428, -812), (415, -709), (258, -574), (98, -506)]),
    ("㇇", [(415, -708), (662, -698), (559, -588)]),
    ("丨", [(234, -562), (250, -424)]),
    ("㇕", [(258, -573), (777, -572), (760, -454)]),
    ("丨", [(498, -569), (496, -444)]),
    ("一", [(251, -424), (760, -454), (808, -434)]),
    ("丿", [(438, -381), (121, -244)]),
    ("㇁", [(442, -422), (439, -382), (484, -294), (536, -232), (536, -186), (546, -177), (548, -74), (539, 16),
           (504, 57), (458, 46), (348, -28)]),
    ("丿", [(484, -293), (127, -130)]),
    ("丿", [(536, -186), (90, 10)]),
    ("丿", [(752, -390), (754, -346), (536, -232)]),
    ("㇏", [(546, -177), (957, -42)]),
]
KAI_FIT = 0.06 * KAI_SIZE  # units: every piece of the kaishu's skeleton lies this close to the stroke it is given
# The ancient forms have no attested stroke order: nobody recorded how a knife cut the oracle bone's elephant,
# how the bronze's mould was drawn, or how a seal hand wrote. These orders are RECONSTRUCTIONS, placed by hand
# as the kaishu's are (the points each stroke passes through, in the order and direction it is written; sheet
# units, y down), each stroke one continuous line through its skeleton's pieces. The oracle-bone elephant,
# drawn on end (trunk at the top, feet to the left): the trunk from its curled tip down to the head; the
# head's outline; the face and the tusk out of it; the body as one line down its belly, across its rump and up
# its back; the two legs out of the body; the tail and its tuft. The bronze and the seal, which the kaishu
# grew out of, follow the order the kaishu keeps for the same parts (top to bottom, left to right, outer
# before inner, each long curve one stroke): the top's 丿 and its hook; the head (its left, its top and right,
# its middle, its foot); then the body: the first 丿, the spine, the 丿s, the short 丿 at the right, and the ㇏
# (the seal's right-hand hook stands for it).
ANCIENT_ORDER = {
    "xiang-oracle": [
        ("trunk", [(580, 470), (534, 222), (700, 240), (880, 380), (960, 620), (1100, 740), (1298, 812)]),
        ("head", [(1298, 812), (1430, 830), (1475, 950), (1440, 1060), (1302, 1074), (1256, 1028)]),
        ("face and tusk", [(1298, 812), (1270, 920), (1256, 1026), (1230, 1028), (1100, 930), (982, 838)]),
        ("body", [(1230, 1028), (1034, 1088), (1040, 1400), (1054, 1668), (1232, 1740), (1290, 1400), (1300, 1076)]),
        ("front leg", [(1034, 1088), (820, 1030), (634, 978)]),
        ("hind leg", [(1052, 1668), (850, 1645), (654, 1630)]),
        ("tail", [(1232, 1742), (1130, 1870), (1026, 1972), (1040, 2070), (1056, 2168), (1114, 2172)]),
        ("tuft", [(1016, 1972), (830, 1962), (652, 1950)]),
        ("tuft", [(1016, 1972), (920, 2040), (816, 2110)]),
        ("tuft", [(1054, 2168), (994, 2210)]),
    ],
    "xiang-bronze": [
        ("㇇", [(314, 340), (800, 300), (1346, 338), (1290, 560), (1150, 852)]),
        ("丨", [(668, 686), (666, 786), (680, 1000), (712, 1194)]),
        ("㇕", [(668, 786), (900, 820), (1150, 852), (1158, 940), (1050, 1100), (920, 1210)]),
        ("一", [(712, 1194), (918, 1212)]),
        ("丿", [(710, 1194), (520, 1400), (320, 1598)]),
        ("㇁", [(920, 1212), (1040, 1330), (1134, 1486), (1220, 1700), (1268, 1944), (1268, 2184)]),
        ("丿", [(1134, 1486), (850, 1650), (550, 1806)]),
        ("丿", [(1254, 1958), (1050, 2030), (842, 2104)]),
        ("丿", [(1640, 766), (1400, 860), (1158, 942)]),
        ("㇏", [(1270, 1946), (1480, 2020), (1682, 2096)]),
    ],
    "xiang-seal": [
        ("丿", [(668, 207), (851, 322), (700, 520), (560, 620), (402, 924)]),
        ("㇇", [(852, 322), (1200, 280), (1480, 270), (1530, 400), (1400, 470), (1150, 530), (1078, 671)]),
        ("丨", [(1065, 682), (800, 700), (660, 800), (680, 940), (990, 1012)]),
        ("㇕", [(1079, 672), (1450, 690), (1560, 820), (1500, 930), (1209, 954)]),
        ("丨", [(1066, 683), (1060, 860), (990, 1012)]),
        ("丿", [(989, 1109), (700, 1230), (433, 1332)]),
        ("㇁", [(990, 1012), (990, 1108), (1101, 1281), (1209, 1449), (1199, 1494), (1100, 1850), (1000, 2192)]),
        ("丿", [(1101, 1282), (760, 1450), (421, 1616)]),
        ("丿", [(1198, 1495), (850, 1760), (505, 2034)]),
        ("㇏", [(1209, 1449), (1400, 1470), (1558, 1529), (1530, 1780), (1502, 2023)]),
    ],
}

checks = []


def check(name, ok, detail=""):
    checks.append({"check": name, "ok": bool(ok), "detail": detail})
    print("%s  %s  %s" % ("PASS" if ok else "FAIL", name, detail))


def raster(char, script, px):
    """Ink mask of a tracing rendered with its (square) page px pixels across. True = ink."""
    src = os.path.join(GLY, "%s-%s.svg" % (char, script))
    png = os.path.join(OUT, ".tmp-forms-%s-%s.png" % (char, script))
    subprocess.run(["rsvg-convert", "-a", "-w", str(px), "-h", str(px), "-b", "white", src, "-o", png], check=True)
    img = np.asarray(Image.open(png).convert("L"))
    os.remove(png)
    return img < 128  # black ink; grey (reconstructed) parts are left out, as src/glyphs.py does


def crop(mask, pad=0):
    ys, xs = np.nonzero(mask)
    return np.pad(mask[ys.min():ys.max() + 1, xs.min():xs.max() + 1], pad)


def sized(char, script, height_px):
    """The form's ink mask at height_px tall: rendered at that size, not resampled."""
    probe = crop(raster(char, script, 1200))
    page = int(round(1200 * height_px / probe.shape[0]))
    return crop(raster(char, script, page))


def kaishu():
    """The kaishu 象 as the page sets it: the font's glyph at KAI_SIZE, its ink centred in the box. Returns the mask
    over the whole box, the text's start and baseline (where the page sets it), and the ink's box in the font's
    thousandths of an em (left, top, right, bottom; from the start and the baseline, down)."""
    font = ImageFont.truetype(KAI_FONT, int(KAI_SIZE * PX))

    def draw(x, y):
        im = Image.new("L", (int(BOX[0] * PX), int(BOX[1] * PX)), 255)
        ImageDraw.Draw(im).text((x * PX, y * PX), "象", font=font, fill=0, anchor="ls")
        return np.asarray(im) < 128

    probe, ox, oy = draw(0, BOX[1] * 0.8), 0, BOX[1] * 0.8
    ys, xs = np.nonzero(probe)
    left, right = xs.min() / PX - ox, (xs.max() + 1) / PX - ox
    top, bottom = ys.min() / PX - oy, (ys.max() + 1) / PX - oy
    x = round(CX - (left + right) / 2)
    y = round(CY - (top + bottom) / 2)
    k = 1000 / KAI_SIZE
    return draw(x, y), x, y, (left * k, top * k, right * k, bottom * k)


def widths(mask):
    """Stroke widths in px: twice the distance to the edge along the skeleton."""
    return 2 * ndimage.distance_transform_edt(mask)[morphology.skeletonize(mask)]


def weigh(mask, stroke_px):
    """Every stroke brought to stroke_px: thinner ones thickened along their skeleton, heavier ones eroded by the
    amount the heavier half of the strokes is over it (the skeleton keeps each stroke's line where erosion would cut
    it)."""
    over = max(0.0, (np.percentile(widths(mask), 60) - stroke_px) / 2)
    pad = int(stroke_px) + 4
    mask = np.pad(mask, pad)
    skel = morphology.skeletonize(mask)
    thick = ndimage.distance_transform_edt(~skel) <= stroke_px / 2
    kept = ndimage.distance_transform_edt(mask) > over if over else mask
    return crop(kept | thick)


def outline(mask, x0, y0):
    """Mask -> polygons (holes by even-odd nesting) in sheet units, its top left at (x0, y0)."""
    soft = ndimage.gaussian_filter(np.pad(mask, 4).astype(float), SMOOTH)
    rings = []
    for c in measure.find_contours(soft, 0.5):
        xy = np.column_stack([(c[:, 1] - 4) / PX + x0, (c[:, 0] - 4) / PX + y0])
        if len(xy) >= 4:
            rings.append(Polygon(xy).simplify(TOL))
    rings = [r for r in rings if r.is_valid and r.area > 4]
    rings.sort(key=lambda p: -p.area)
    shapes = []
    for p in rings:
        depth = sum(1 for q, _ in shapes if q.contains(p.representative_point()))
        shapes.append((p, depth))
    geom = None
    for p, depth in shapes:
        geom = p if geom is None else (geom.union(p) if depth % 2 == 0 else geom.difference(p))
    return list(geom.geoms) if geom.geom_type == "MultiPolygon" else [geom]


STEPS = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def stroke_lines(mask, x0, y0, stroke, merge=True):
    """The form's strokes as lines in sheet units (its top left at (x0, y0)): the skeleton, split where strokes meet,
    spurs dropped, each line from its upper (or, for a flat one, its left) end, in order of where it starts: from the
    top, then from the left. Also the reveal width: a pen that broad, run along every line, covers the whole form.
    merge: a sliver joins its longest neighbour (the kaishu's pieces are gathered into its strokes by in_order())."""
    skel = morphology.skeletonize(np.pad(mask, 2))
    pts = set(zip(*np.nonzero(skel)))
    near = {p: [(p[0] + dy, p[1] + dx) for dy, dx in STEPS if (p[0] + dy, p[1] + dx) in pts] for p in pts}
    nodes = {p for p, n in near.items() if len(n) != 2}
    seen, chains = set(), []

    def walk(a, b):
        chain, prev, cur = [a, b], a, b
        seen.add(frozenset((a, b)))
        while cur not in nodes:
            nxt = [r for r in near[cur] if r != prev and frozenset((cur, r)) not in seen]
            if not nxt:
                break
            seen.add(frozenset((cur, nxt[0])))
            chain.append(nxt[0])
            prev, cur = cur, nxt[0]
        return chain

    for n in sorted(nodes):
        for q in near[n]:
            if frozenset((n, q)) not in seen:
                chains.append(walk(n, q))
    for p in sorted(pts):  # closed loops with no node on them
        if near[p] and not any(frozenset((p, q)) in seen for q in near[p]):
            chains.append(walk(p, near[p][0]))
    # drop the spurs: a short chain with a free end
    spur = SPUR * stroke * PX
    keep = []
    length = lambda c: sum(np.hypot(a[0] - b[0], a[1] - b[1]) for a, b in zip(c, c[1:]))  # noqa: E731
    for c in chains:
        free = (len(near[c[0]]) == 1) or (len(near[c[-1]]) == 1)
        if length(c) < 2 or (free and length(c) < spur and len(chains) > 1):
            continue
        keep.append(c)
    # a sliver between two joins becomes part of the longest piece it touches, so it is never a blob of its own
    close = lambda a, b: abs(a[0] - b[0]) <= 3 and abs(a[1] - b[1]) <= 3  # noqa: E731
    for sl in sorted((c for c in keep if merge and length(c) < SLIVER * PX), key=length):
        if not any(c is sl for c in keep):
            continue  # already joined to a longer piece
        if len(near[sl[0]]) == 1 and len(near[sl[-1]]) == 1:
            continue  # a dot: a stroke of its own
        mates = [c for c in keep if c is not sl and any(close(e, f) for e in (c[0], c[-1]) for f in (sl[0], sl[-1]))]
        if not mates:
            continue
        m = max(mates, key=length)
        keep = [c for c in keep if c is not sl and c is not m]
        if close(m[-1], sl[0]):
            keep.append(m + sl)
        elif close(m[-1], sl[-1]):
            keep.append(m + sl[::-1])
        elif close(m[0], sl[-1]):
            keep.append(sl + m)
        else:
            keep.append(sl[::-1] + m)
    lines = []
    for c in keep:
        xy = [((x - 2) / PX + x0, (y - 2) / PX + y0) for y, x in c]
        (ax, ay), (bx, by) = xy[0], xy[-1]
        flat = abs(by - ay) < 0.5 * abs(bx - ax)
        if (flat and bx < ax) or (not flat and by < ay):
            xy.reverse()
        lines.append(list(LineString(xy).simplify(LINE_TOL).coords))
    lines.sort(key=lambda ln: (round(min(y for _, y in ln) / (0.6 * stroke)), ln[0][0]))
    dt = ndimage.distance_transform_edt(np.pad(mask, 2))
    reveal = 2 * float(dt[skel].max()) / PX + 2 * SMOOTH + 6
    return [[(round(x, 1), round(y, 1)) for x, y in ln] for ln in lines], round(reveal)


def along(pts, line):
    """For each point, its distance to a polyline and how far along the polyline its nearest point is."""
    out = []
    for px, py in pts:
        best, at, run = 1e18, 0.0, 0.0
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            dx, dy = bx - ax, by - ay
            seg = float(np.hypot(dx, dy)) or 1.0
            k = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (seg * seg)))
            d = float(np.hypot(px - ax - k * dx, py - ay - k * dy))
            if d < best:
                best, at = d, run + k * seg
            run += seg
        out.append((best, at))
    return out


def in_order(pieces, order, x, y):
    """The kaishu's skeleton pieces gathered into its strokes, in its standard order (KAI_ORDER, in thousandths of an
    em from the text's start (x) and baseline (y)): see gather()."""
    k = KAI_SIZE / 1000
    return gather(pieces, [[(x + gx * k, y + gy * k) for gx, gy in pts] for _, pts in order])


def gather(pieces, guides):
    """A form's skeleton pieces gathered into its strokes: each piece to the stroke it lies along (the guides, placed on
    the form by hand, in sheet units), each stroke one line through its pieces in the direction it is written. Returns
    the lines and the worst distance of a piece from its stroke (units)."""
    strokes = [[] for _ in guides]
    worst = 0.0
    for ln in pieces:
        fits = [along(ln, g) for g in guides]
        mean = [sum(d for d, _ in f) / len(f) for f in fits]
        i = int(np.argmin(mean))
        worst = max(worst, mean[i])
        (_, a0), (_, a1) = fits[i][0], fits[i][-1]
        # in order of where each piece's middle lies along the stroke: a short spur at a corner (the ㇇'s overhang)
        # comes before the long run past it, so the line never ends with a flick back
        strokes[i].append(((a0 + a1) / 2, ln if a0 <= a1 else ln[::-1]))
    lines = []
    for parts in strokes:
        pts = [p for _, ln in sorted(parts, key=lambda t: t[0]) for p in ln]
        lines.append([p for n, p in enumerate(pts) if n == 0 or p != pts[n - 1]])
    return lines, worst


def covered(mask, x0, y0, lines, reveal):
    """How much of the form's ink a pen of the reveal width, run along the lines, leaves uncovered (a share)."""
    h, w = mask.shape
    im = Image.new("L", (w, h), 0)
    dr = ImageDraw.Draw(im)
    r = reveal * PX / 2
    for ln in lines:
        pts = [((x - x0) * PX, (y - y0) * PX) for x, y in ln]
        dr.line(pts, fill=255, width=int(2 * r))
        for px, py in pts:
            dr.ellipse([px - r, py - r, px + r, py + r], fill=255)
    pen = np.asarray(im) > 0
    return float((mask & ~pen).sum()) / max(1, mask.sum())


def bounds(polys):
    xs = [x for p in polys for x, _ in p.exterior.coords]
    ys = [y for p in polys for _, y in p.exterior.coords]
    return min(xs), min(ys), max(xs), max(ys)


def preview(path, entries, cell):
    """Each form's outline in black, its stroke lines over it in orange, numbered in drawing order."""
    im = Image.new("RGB", (cell * len(entries), cell), (255, 255, 255))
    dr = ImageDraw.Draw(im)
    for i, (polys, lines, size) in enumerate(entries):
        k = cell / max(size)
        for p in polys:
            dr.polygon([(i * cell + x * k, y * k) for x, y in p.exterior.coords], fill=(30, 30, 30))
            for h in p.interiors:
                dr.polygon([(i * cell + x * k, y * k) for x, y in h.coords], fill=(255, 255, 255))
        for n, ln in enumerate(lines):
            dr.line([(i * cell + x * k, y * k) for x, y in ln], fill=(230, 120, 20), width=2)
            dr.text((i * cell + ln[0][0] * k + 3, ln[0][1] * k), str(n + 1), fill=(20, 110, 200))
    im.save(path)


forms, shown = {}, []
kmask, KAI_X, KAI_Y, KAI_INK = kaishu()
KAI_STROKE = float(np.median(widths(kmask))) / PX
KAI_H = (KAI_INK[3] - KAI_INK[1]) * KAI_SIZE / 1000
LINEAGE_H = round(LINEAGE_TALLER * KAI_H)
STROKE = {k: round(v * KAI_STROKE) for k, v in WEIGHT.items()}
ky0 = int(np.nonzero(kmask.any(axis=1))[0][0])
kx0 = int(np.nonzero(kmask.any(axis=0))[0][0])
kpieces, kreveal = stroke_lines(crop(kmask), kx0 / PX, ky0 / PX, KAI_STROKE, merge=False)
klines, kfit = in_order(kpieces, KAI_ORDER, KAI_X, KAI_Y)
check("kaishu in its standard order", all(klines) and len(klines) == 12 and kfit <= KAI_FIT,
      "%d strokes (象 has 12), each with its pieces; the farthest piece %.0f units from its stroke (at most %.0f)"
      % (sum(1 for ln in klines if ln), kfit, KAI_FIT))
klines = [[(round(x, 1), round(y, 1)) for x, y in ln] for ln in klines if ln]
forms["xiang-kai"] = {"char": "象", "script": "kaishu", "file": os.path.relpath(KAI_FONT, ROOT), "use": "lineage",
                      "stroke": round(KAI_STROKE, 1), "lines": klines, "reveal": kreveal, "polygons": []}
miss = covered(crop(kmask), kx0 / PX, ky0 / PX, klines, kreveal)
check("strokes cover the form: xiang-kai", miss < 0.002, "%.2f%% of the ink left out by %d lines, a %d-unit pen"
      % (100 * miss, len(klines), kreveal))
# the font as the site measured it in Chromium (canvas measureText at 400, 2026-12-01): the same glyph
measured = (82, -826, 967, 100)
check("kaishu as the browser draws it", all(abs(a - b) <= 3 for a, b in zip(KAI_INK, measured)),
      "ink %s thousandths of an em; Chromium measured %s" % (tuple(round(v) for v in KAI_INK), measured))

for fid, (char, script) in LINEAGE.items():
    mask = sized(char, script, LINEAGE_H * PX)
    before = float(np.median(widths(mask))) / PX
    mask = weigh(mask, STROKE[script] * PX)
    after = float(np.median(widths(mask))) / PX
    h, w = mask.shape
    x0, y0 = CX - w / PX / 2, CY - h / PX / 2
    polys = outline(mask, x0, y0)
    pieces, reveal = stroke_lines(mask, x0, y0, after, merge=False)
    order = ANCIENT_ORDER[fid]
    lines, fit = gather(pieces, [pts for _, pts in order])
    check("%s in its reconstructed order" % fid, all(lines) and fit <= KAI_FIT,
          "%d strokes, each with its pieces (%d pieces); the farthest piece %.0f units from its stroke (at most %.0f)"
          % (sum(1 for ln in lines if ln), len(pieces), fit, KAI_FIT))
    lines = [[(round(x, 1), round(y, 1)) for x, y in ln] for ln in lines if ln]
    bx0, by0, bx1, by1 = bounds(polys)
    forms[fid] = {"char": char, "script": script, "file": "%s-%s.svg" % (char, script), "use": "lineage",
                  "stroke_before": round(before, 1), "stroke": round(after, 1), "lines": lines, "reveal": reveal,
                  "polygons": [mapping(p) for p in polys]}
    shown.append((polys, lines, BOX))
    check("lineage weight: " + fid, abs(after - STROKE[script]) <= 0.1 * STROKE[script],
          "median stroke %.1f units (was %.1f; target %d, %.2f of the kaishu's %.0f)"
          % (after, before, STROKE[script], WEIGHT[script], KAI_STROKE))
    check("lineage height: " + fid, abs((by1 - by0) - LINEAGE_H) <= 0.02 * LINEAGE_H + 2 * STROKE[script] / 3,
          "ink %.0f units tall (target %d)" % (by1 - by0, LINEAGE_H))
    check("lineage centred: " + fid, abs((bx0 + bx1) / 2 - CX) <= 3 and abs((by0 + by1) / 2 - CY) <= 3,
          "ink centre (%.1f, %.1f), the kaishu's (%.0f, %.0f)" % ((bx0 + bx1) / 2, (by0 + by1) / 2, CX, CY))
    check("lineage in the box: " + fid, bx0 >= 0 and by0 >= 0 and bx1 <= BOX[0] and by1 <= BOX[1],
          "ink %.0f..%.0f x %.0f..%.0f in %d x %d" % (bx0, bx1, by0, by1, *BOX))
    miss = covered(mask, x0, y0, lines, reveal)
    check("strokes cover the form: " + fid, miss < 0.002, "%.2f%% of the ink left out by %d lines, a %d-unit pen"
          % (100 * miss, len(lines), reveal))

for fid, (char, script) in RUBBINGS.items():
    probe = crop(raster(char, script, 1200))
    scale = RUB_BOX * PX / max(probe.shape)
    page = int(round(1200 * scale))
    mask = crop(raster(char, script, page))
    h, w = mask.shape
    polys = outline(mask, (RUB_BOX - w / PX) / 2, (RUB_BOX - h / PX) / 2)
    x0, y0, x1, y1 = bounds(polys)
    forms[fid] = {"char": char, "script": script, "file": "%s-%s.svg" % (char, script), "use": "rubbing",
                  "polygons": [mapping(p) for p in polys]}
    shown.append((polys, [], (RUB_BOX, RUB_BOX)))
    check("rubbing in the box: " + fid, x0 >= -1 and y0 >= -1 and x1 <= RUB_BOX + 1 and y1 <= RUB_BOX + 1,
          "ink %.0f..%.0f x %.0f..%.0f" % (x0, x1, y0, y1))


def glyphs_literal(name):
    """A literal assigned at the top level of src/glyphs.py (a name or a tuple of names), read without running it."""
    import ast
    tree = ast.parse(open(os.path.join(ROOT, "src", "glyphs.py"), encoding="utf-8").read())
    for node in tree.body:
        if isinstance(node, ast.Assign):
            for t in node.targets:
                if getattr(t, "id", None) == name:
                    return ast.literal_eval(node.value)
                names = [getattr(e, "id", None) for e in getattr(t, "elts", [])]
                if name in names:
                    return ast.literal_eval(node.value)[names.index(name)]
    raise KeyError("%s not found in src/glyphs.py" % name)


def compose_xiang(px):
    """Red's elephant as src/glyphs.py compose_xiang() makes it (traced oracle-bone 木 on the left, 目 stood on end to
    its right: CUHK E357), from tracings rendered px across: the tree's mask and the eye's, each in its place on one
    canvas."""
    tilt, eh, ey0 = (glyphs_literal(n) for n in ("EYE_TILT", "EYE_H", "EYE_Y0"))
    tree, eye = crop(raster("木", "oracle", px)), crop(raster("目", "oracle", px))
    eye = crop(ndimage.rotate(eye.astype(float), tilt, reshape=True, order=1) > 0.5)
    h = tree.shape[0]
    eye = crop(ndimage.zoom(eye.astype(float), eh * h / eye.shape[0], order=1) > 0.5)
    gap = int(0.03 * h)
    a = np.zeros((h, tree.shape[1] + gap + eye.shape[1]), dtype=bool)
    b = a.copy()
    a[:, :tree.shape[1]] |= tree
    y0 = int(ey0 * h)
    b[y0:y0 + eye.shape[0], tree.shape[1] + gap:] |= eye[:h - y0]
    return a, b


def well_masks(char, script):
    """A well form's ink, its longer side WELL_INK units: [(char, mask)], each on one canvas (相: its two parts)."""
    if char == "相":
        a, b = compose_xiang(1200)
        a, b = compose_xiang(int(round(1200 * WELL_INK * PX / max((a | b).shape))))
        ys, xs = np.nonzero(a | b)
        box = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
        return [("木", a[box]), ("目", b[box])]
    probe = crop(raster(char, script, 1200))
    return [(char, crop(raster(char, script, int(round(1200 * WELL_INK * PX / max(probe.shape))))))]


WELLS = sorted({tuple(f) for fs in glyphs_literal("LINEAGE").values() for f in fs if isinstance(f, (list, tuple))})
for whole_char, script in WELLS:
    parts = well_masks(whole_char, script)
    h, w = parts[0][1].shape
    x0, y0 = (RUB_BOX - w / PX) / 2, (RUB_BOX - h / PX) / 2
    for char, mask in parts:
        fid = "well-%s-%s" % (WELL_ID[char], script)
        polys = outline(mask, x0, y0)
        lines, reveal = stroke_lines(mask, x0, y0, float(np.median(widths(mask))) / PX)
        miss = covered(mask, x0, y0, lines, reveal)
        written = (whole_char, script) not in WELL_FADED
        if written:
            check("strokes cover the form: " + fid, miss < 0.002,
                  "%.2f%% of the ink left out by %d lines, a %d-unit pen" % (100 * miss, len(lines), reveal))
        bx0, by0, bx1, by1 = bounds(polys)
        forms[fid] = {"char": char, "script": script, "file": "%s-%s.svg" % (char, script), "use": "well",
                      "polygons": [mapping(p) for p in polys]}
        if written:
            forms[fid].update(lines=lines, reveal=reveal)
        if char != whole_char:
            forms[fid]["part_of"] = whole_char
        shown.append((polys, lines if written else [], (RUB_BOX, RUB_BOX)))
        print("      %s: %d lines, %.2f%% of the ink left unwritten: %s" % (fid, len(lines), 100 * miss,
                                                                         "written" if written else "faded in"))
        check("well form in the box: " + fid, bx0 >= 0 and by0 >= 0 and bx1 <= RUB_BOX and by1 <= RUB_BOX,
              "ink %.0f..%.0f x %.0f..%.0f" % (bx0, bx1, by0, by1))
    ink = max((parts[0][1] | parts[-1][1]).shape) / PX
    check("well form's size: %s %s" % (whole_char, script), abs(ink - WELL_INK) <= 4,
          "%.0f units on its longer side (target %d)" % (ink, WELL_INK))

# every traced form is a public-domain tracing that ref/glyphs/SOURCES.md records
rows = open(os.path.join(GLY, "SOURCES.md"), encoding="utf-8").read().splitlines()
for fid, f in forms.items():
    if f["script"] == "kaishu":
        continue
    row = next((r for r in rows if r.startswith("| %s | https://commons.wikimedia.org/" % f["file"])), "")
    check("public domain: " + fid, "| Public domain |" in row, f["file"])

kpolys = outline(crop(kmask), kx0 / PX, ky0 / PX)
preview(os.path.join(OUT, "forms-preview.png"), shown[:3] + [(kpolys, klines, BOX)] + shown[3:], 400)
failed = sum(not c["ok"] for c in checks)
with open(os.path.join(OUT, "forms.json"), "w") as fh:
    json.dump({"box": list(BOX), "kai": {"x": KAI_X, "y": KAI_Y, "size": KAI_SIZE}, "rub_box": RUB_BOX,
               "params": {"LINEAGE_H": LINEAGE_H, "WEIGHT": WEIGHT, "STROKE": STROKE,
                          "KAI_INK": [round(v, 1) for v in KAI_INK], "KAI_STROKE": round(KAI_STROKE, 1),
                          "SMOOTH": SMOOTH, "TOL": TOL, "LINE_TOL": LINE_TOL, "SPUR": SPUR},
               "forms": forms, "checks": checks, "failed": failed}, fh, ensure_ascii=False)
print("forms: %d passed, %d failed" % (len(checks) - failed, failed))
sys.exit(1 if failed else 0)

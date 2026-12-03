# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "scikit-image", "shapely>=2", "pillow"]
# ///
"""The website's ancient forms: traced inscription forms -> outlines and strokes for the site's art and its writing.

    uv run --script src/forms.py        (`just art` runs it; `just i18n` turns its output into docs/data/forms.svg)

Three kinds, all from the public-domain tracings in ref/glyphs/ (provenance in ref/glyphs/SOURCES.md); nothing is
drawn by hand:
  LINEAGE  象 as oracle bone, bronze and seal, for the landing page's hero ("象 grows up"), where they turn into the
           kaishu 象 the page sets in the site's own font (LXGW WenKai TC at 400: at display size the brush reads finer
           than bold). Each is scaled to one ink height and
           centered on the kaishu's ink, and its strokes are brought to its own script's weight, set against the
           kaishu's at that size: the thin line a knife cut in bone, the heavier cast line of a bronze, seal's even
           line, then the brush (thin strokes thickened along their skeleton, heavy ones eroded, a cast blob kept). So
           one form follows the next without jumping in size, and the line visibly thickens from knife to cast, evens
           out, and comes to the brush: that difference is part of what the hero shows.
           Each form, the kaishu too, is also cut into its strokes (src/strokes.py), which the page writes in one
           after another: each stroke a median (its center line, from where it starts to where it ends), its own
           region of the form's ink, and a pen, so a stroke half written is the first half of that stroke in its own
           shape. The kaishu's strokes are its standard order's (KAI_ORDER, looked up, below), on the font's own
           glyph; the ancient forms' are a reconstructed order (ANCIENT_ORDER: no order is attested for them).
  RUBBINGS the forms behind the chapters' marks, shown faint (as found: the tracing's own weights).
  WELLS    every form the tray's well floors show (src/glyphs.py LINEAGE, read from its source, so the Learn page's
           wells and the printed floors are one list), for the Learn page, where a piece lifted from its well shows
           its character growing up: each in a square, its ink fitted to one size and centered, as found (the
           tracing's own weights), cut into strokes the same way: the skeleton's lines, each carried straight through
           a junction where it goes on, in the usual order (top before bottom, left before right, a level line before
           an upright one it crosses). No order is attested for these either.
           Red's elephant is glyphs.py's composition (traced 木 and 目, placed as in CUHK E357): its two parts are two
           forms, each already in its place, so the sheet holds only attested tracings.

The kaishu's measures come from the font itself: fonts/LXGWWenKaiTC-Regular-xiang.ttf is the one glyph, as Google Fonts
serves it to the site (OFL, fonts/LICENSE-LXGW-WenKai-TC.txt).

Pipeline per form: rsvg-convert at the size that gives the ink its height in the sheet -> ink mask -> (lineage: the
weight) -> a slight blur so the outline is smooth, not stepped -> contours; the ink -> strokes (src/strokes.py) ->
out/glyphs/forms.json (in the sheet's units, y down) + a preview + checks (a failed check fails the build).
"""

import json
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
from shapely.geometry import Polygon, mapping
from shapely.ops import unary_union
from skimage import measure, morphology

import strokes as S  # src/strokes.py: a form's ink cut into the strokes a hand writes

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
WELL_ID = {"帥": "shuai", "將": "jiang", "士": "shi", "木": "mu", "目": "mu-eye", "象": "xiang", "車": "che",
           "馬": "ma", "火": "huo", "炮": "pao", "石": "shi-stone", "兵": "bing", "卒": "zu"}
SMOOTH = 1.2  # px of blur before the contour: rounds the raster's steps, well under a stroke's width
TOL = 0.9  # units: the outline is simplified to within this (under half a pixel where the hero is largest)
# The kaishu is written in its standard stroke order, looked up, never guessed. The site writes Hong Kong usage, so
# the order is Hong Kong's: the Education Bureau's 香港小學學習字詞表 (Lexical Lists for Chinese Learning in Hong Kong
# Primary Schools), 象 (豕部, 12 畫), its stroke-order animation read stroke by stroke on 2026-12-02
# (https://www.edbchinese.hk/lexlist_ch/, 象: https://www.edbchinese.hk/EmbziciwebRes/stkdemo_js/3001-4000/3884.html).
# It agrees with Taiwan's: 教育部《國字標準字體筆順學習網》, 象, its 全筆順 strip read the same day
# (https://stroke-order.learningweb.moe.edu.tw/dictView.jsp?ID=35937). Neither page names the strokes; the names
# are the standard ones for their shapes: 撇 (丿), 橫撇 (㇇), 豎 (丨), 橫折 (㇕), 豎, 橫 (一), 撇, 彎鉤 (㇁), 撇, 撇,
# 撇, 捺 (㇏).
# The order is the only thing taken from those pages (no outline, no data file); the strokes themselves are this
# font's: each is placed by hand on its glyph as the points its center line passes through, from where the brush lands
# to where it lifts (thousandths of an em from the text's start and baseline, y down), and src/strokes.py moves them
# onto the ink's middle and cuts the glyph's ink between them. A crossing belongs to the stroke written first; a stroke
# that only begins at another lands its head there.
KAI_STROKES = ["撇", "橫撇", "豎", "橫折", "豎", "橫", "撇", "彎鉤", "撇", "撇", "撇", "捺"]
KAI_ORDER = [
    ("撇", [(428, -822), (426, -783), (418, -743), (406, -706), (350, -663), (294, -618), (244, -570), (174, -533),
           (98, -506), (88, -504)]),
    ("橫撇", [(406, -706), (474, -702), (574, -699), (620, -698), (654, -698), (637, -674), (600, -633), (570, -604),
            (548, -586)]),
    ("豎", [(233, -564), (240, -513), (246, -463), (249, -423), (257, -403), (263, -392), (266, -380)]),
    ("橫折", [(244, -570), (374, -570), (498, -570), (624, -572), (779, -574), (798, -574), (784, -538), (770, -488),
            (759, -454)]),
    ("豎", [(498, -570), (497, -513), (496, -444)]),
    ("橫", [(249, -423), (374, -430), (496, -438), (624, -445), (759, -454), (806, -436), (814, -432)]),
    ("撇", [(454, -434), (447, -408), (440, -378), (374, -348), (274, -303), (174, -266), (122, -245), (116, -242)]),
    ("彎鉤", [(454, -434), (447, -408), (440, -378), (464, -333), (486, -296), (514, -258), (533, -234), (540, -186),
            (546, -177), (548, -74), (539, 16), (520, 47), (504, 57), (458, 46), (400, 12), (348, -28), (338, -35)]),
    ("撇", [(486, -296), (424, -263), (324, -213), (224, -168), (126, -130), (118, -128)]),
    ("撇", [(533, -186), (474, -158), (374, -103), (274, -58), (174, -18), (88, 10), (81, 12)]),
    ("撇", [(751, -408), (752, -392), (754, -346), (700, -313), (624, -273), (533, -234)]),
    ("捺", [(533, -186), (544, -182), (624, -143), (724, -103), (824, -68), (914, -46), (958, -42), (966, -44)]),
]
STUB_FLOOR = 0.05  # no ancient form's stroke is shorter than this share of the form's longer side (a stub is a line's
#                   end, joined to it: src/strokes.py STUB)
# The ancient forms have no attested stroke order: nobody recorded how a knife cut the oracle bone's elephant,
# how the bronze's mold was drawn, or how a seal hand wrote. These orders are RECONSTRUCTIONS, placed by hand
# as the kaishu's are (the points each stroke passes through, in the order and direction it is written; sheet
# units, y down), each stroke one continuous line along its skeleton. The oracle-bone elephant,
# drawn on end (trunk at the top, feet to the left): the trunk from its curled tip down to the head; the
# head's outline; the face and the tusk out of it; the body as one line down its belly, across its rump and up
# its back; the two legs out of the body; the tail and its tuft. The bronze and the seal, which the kaishu
# grew out of, follow the order the kaishu keeps for the same parts (top to bottom, left to right, outer
# before inner, each long curve one stroke): the top's 丿 and its hook; the head (its left, its top and right,
# and the seal's middle); then the body: the first 丿, the spine, the 丿s, the short 丿 at the right, and the ㇏
# (the seal's right-hand hook stands for it).
ANCIENT_ORDER = {
    "xiang-oracle": [
        ("trunk", [(580, 470), (534, 222), (700, 240), (880, 380), (960, 620), (1100, 740), (1298, 812)]),
        ("head", [(1298, 812), (1430, 830), (1475, 950), (1440, 1060), (1302, 1074), (1256, 1028)]),
        ("face and tusk", [(1298, 812), (1270, 920), (1256, 1026), (1230, 1028), (1100, 930), (982, 838)]),
        ("body", [(1230, 1028), (1034, 1088), (1040, 1400), (1054, 1668), (1232, 1740), (1290, 1400), (1300, 1076)]),
        ("front leg", [(1034, 1088), (820, 1030), (634, 978)]),
        ("hind leg", [(1052, 1668), (850, 1645), (654, 1630)]),
        ("tail", [(1232, 1742), (1130, 1870), (1026, 1972), (1040, 2070), (1056, 2168)]),
        ("tuft", [(1016, 1972), (830, 1962), (652, 1950)]),
        ("tuft", [(1016, 1972), (920, 2040), (816, 2110)]),
        ("tuft", [(994, 2210), (1054, 2168), (1114, 2172)]),
    ],
    "xiang-bronze": [
        ("㇇", [(314, 340), (800, 300), (1346, 338), (1290, 560), (1150, 852)]),
        ("丨", [(668, 686), (666, 786), (680, 1000), (712, 1194)]),
        ("㇕", [(668, 786), (900, 820), (1150, 852), (1158, 940), (1050, 1100), (920, 1210)]),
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
    return img < 128  # black ink; gray (reconstructed) parts are left out, as src/glyphs.py does


def crop(mask, pad=0):
    ys, xs = np.nonzero(mask)
    return np.pad(mask[ys.min():ys.max() + 1, xs.min():xs.max() + 1], pad)


def sized(char, script, height_px):
    """The form's ink mask at height_px tall: rendered at that size, not resampled."""
    probe = crop(raster(char, script, 1200))
    page = int(round(1200 * height_px / probe.shape[0]))
    return crop(raster(char, script, page))


def kaishu():
    """The kaishu 象 as the page sets it: the font's glyph at KAI_SIZE, its ink centered in the box. Returns the mask
    over the whole box, the text's start and baseline (where the page sets it), and the ink's box in the font's
    thousandths of an em (left, top, right, bottom; from the start and the baseline, down)."""
    # as textpoly.py: one text layout on every machine
    font = ImageFont.truetype(KAI_FONT, int(KAI_SIZE * PX), layout_engine=ImageFont.Layout.BASIC)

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


def stroke_data(res, names=None):
    """forms.json's strokes, in the order they are written: each its pen (pieces of its median, each with the width
    the stroke's ink needs there: [width, points]) and its region (polygons: [outer ring, holes...]), sheet units."""
    out = []
    for k, r in enumerate(res):
        rings = lambda p: (p.exterior, *p.interiors)  # noqa: E731
        d = {"pens": [[round(w, 1), [[round(x, 1), round(y, 1)] for x, y in line]] for w, line in r["pens"]],
             "region": [[[[round(x, 1), round(y, 1)] for x, y in ring.coords[:-1]] for ring in rings(p)]
                        for p in r["polys"]]}
        if names:
            d["name"] = names[k]
        out.append(d)
    return out


def uncovered(mask, x0, y0, res):
    """How much of a form's ink the strokes' regions, as the page clips them (whole units), leave out (a share)."""
    h, w = mask.shape
    polys = [Polygon([(round(x), round(y)) for x, y in p.exterior.coords],
                     [[(round(x), round(y)) for x, y in ring.coords] for ring in p.interiors]).buffer(0)
             for r in res for p in r["polys"]]
    union = unary_union(polys)
    im = Image.new("L", (w, h), 0)
    dr = ImageDraw.Draw(im)
    for p in getattr(union, "geoms", [union]):
        dr.polygon([((x - x0) * PX, (y - y0) * PX) for x, y in p.exterior.coords], fill=255)
        for ring in p.interiors:
            dr.polygon([((x - x0) * PX, (y - y0) * PX) for x, y in ring.coords], fill=0)
    return float((mask & (np.asarray(im) == 0)).sum()) / max(1, mask.sum())


def check_strokes(fid, mask, x0, y0, res, info, stubs=True):
    """A form's strokes, checked: its ink all given to strokes, every stroke's median starting and ending inside its own
    region and its pen covering that region, the regions as the page clips them covering the ink, and (the ancient
    forms) no stroke a stub."""
    check("strokes cut the ink: " + fid, info["unclaimed"] == 0 and all(r["covered"] for r in res),
          "%d strokes; %d px of ink given to none; every pen covers its region: %s"
          % (len(res), info["unclaimed"], all(r["covered"] for r in res)))
    check("strokes start and end in their own regions: " + fid, all(r["start_in"] and r["end_in"] for r in res),
          ", ".join("%d" % (k + 1) for k, r in enumerate(res) if not (r["start_in"] and r["end_in"])) or "all")
    miss = uncovered(mask, x0, y0, res)
    check("regions cover the ink: " + fid, miss < 0.0005, "%.3f%% of the ink outside every region" % (100 * miss))
    if stubs:
        short = min(r["length"] for r in res) / info["size"]
        check("no stubs: " + fid, short >= STUB_FLOOR,
              "the shortest stroke %.3f of the form's longer side (at least %.2f)" % (short, STUB_FLOOR))


def bounds(polys):
    xs = [x for p in polys for x, _ in p.exterior.coords]
    ys = [y for p in polys for _, y in p.exterior.coords]
    return min(xs), min(ys), max(xs), max(ys)


def preview(path, entries, cell):
    """Each form's strokes: its regions in turn's colors, its medians over them, numbered in writing order."""
    im = Image.new("RGB", (cell * len(entries), cell), (255, 255, 255))
    dr = ImageDraw.Draw(im)
    for i, (polys, res, size) in enumerate(entries):
        k = cell / max(size)
        for p in polys:
            dr.polygon([(i * cell + x * k, y * k) for x, y in p.exterior.coords], fill=(215, 215, 215))
            for h in p.interiors:
                dr.polygon([(i * cell + x * k, y * k) for x, y in h.coords], fill=(255, 255, 255))
        for n, r in enumerate(res):
            hue = (n * 137) % 360
            c = tuple(int(v) for v in Image.new("RGB", (1, 1), "hsl(%d,70%%,50%%)" % hue).getpixel((0, 0)))
            med = [(i * cell + x * k, y * k) for x, y in r["median"]]
            dr.line(med, fill=c, width=2)
            dr.text((med[0][0] + 3, med[0][1]), str(n + 1), fill=c)
    im.save(path)


forms, shown = {}, []
kmask, KAI_X, KAI_Y, KAI_INK = kaishu()
KAI_STROKE = float(np.median(widths(kmask))) / PX
KAI_H = (KAI_INK[3] - KAI_INK[1]) * KAI_SIZE / 1000
LINEAGE_H = round(LINEAGE_TALLER * KAI_H)
STROKE = {k: round(v * KAI_STROKE) for k, v in WEIGHT.items()}
ky0 = int(np.nonzero(kmask.any(axis=1))[0][0])
kx0 = int(np.nonzero(kmask.any(axis=0))[0][0])
kcrop = crop(kmask)
kpolys = outline(kcrop, kx0 / PX, ky0 / PX)
kres, kinfo = S.form_strokes(kcrop, kx0 / PX, ky0 / PX, "centered",
                             [[(KAI_X + gx * KAI_SIZE / 1000, KAI_Y + gy * KAI_SIZE / 1000) for gx, gy in pts]
                              for _, pts in KAI_ORDER])
check("kaishu in its standard order", [n for n, _ in KAI_ORDER] == KAI_STROKES and len(kres) == 12,
      "%d strokes (象 has 12): %s" % (len(kres), " ".join(n for n, _ in KAI_ORDER)))
check_strokes("xiang-kai", kcrop, kx0 / PX, ky0 / PX, kres, kinfo, stubs=False)
forms["xiang-kai"] = {"char": "象", "script": "kaishu", "file": os.path.relpath(KAI_FONT, ROOT), "use": "lineage",
                      "stroke": round(KAI_STROKE, 1), "strokes": stroke_data(kres, KAI_STROKES), "polygons": [],
                      "ink": [mapping(p) for p in kpolys]}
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
    order = ANCIENT_ORDER[fid]
    res, info = S.form_strokes(mask, x0, y0, "guided", [pts for _, pts in order])
    check("%s in its reconstructed order" % fid, len(res) == len(order) and not info["lost"],
          "%d strokes (%d placed), each along its skeleton%s" % (len(res), len(order),
          ": %s off it" % info["lost"] if info["lost"] else ""))
    check_strokes(fid, mask, x0, y0, res, info)
    bx0, by0, bx1, by1 = bounds(polys)
    forms[fid] = {"char": char, "script": script, "file": "%s-%s.svg" % (char, script), "use": "lineage",
                  "stroke_before": round(before, 1), "stroke": round(after, 1),
                  "strokes": stroke_data(res, [n for n, _ in order]), "polygons": [mapping(p) for p in polys]}
    shown.append((polys, res, BOX))
    check("lineage weight: " + fid, abs(after - STROKE[script]) <= 0.1 * STROKE[script],
          "median stroke %.1f units (was %.1f; target %d, %.2f of the kaishu's %.0f)"
          % (after, before, STROKE[script], WEIGHT[script], KAI_STROKE))
    check("lineage height: " + fid, abs((by1 - by0) - LINEAGE_H) <= 0.02 * LINEAGE_H + 2 * STROKE[script] / 3,
          "ink %.0f units tall (target %d)" % (by1 - by0, LINEAGE_H))
    check("lineage centered: " + fid, abs((bx0 + bx1) / 2 - CX) <= 3 and abs((by0 + by1) / 2 - CY) <= 3,
          "ink center (%.1f, %.1f), the kaishu's (%.0f, %.0f)" % ((bx0 + bx1) / 2, (by0 + by1) / 2, CX, CY))
    check("lineage in the box: " + fid, bx0 >= 0 and by0 >= 0 and bx1 <= BOX[0] and by1 <= BOX[1],
          "ink %.0f..%.0f x %.0f..%.0f in %d x %d" % (bx0, bx1, by0, by1, *BOX))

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
        res, info = S.form_strokes(mask, x0, y0, "traced")
        check_strokes(fid, mask, x0, y0, res, info)
        bx0, by0, bx1, by1 = bounds(polys)
        forms[fid] = {"char": char, "script": script, "file": "%s-%s.svg" % (char, script), "use": "well",
                      "polygons": [mapping(p) for p in polys], "strokes": stroke_data(res)}
        if char != whole_char:
            forms[fid]["part_of"] = whole_char
        shown.append((polys, res, (RUB_BOX, RUB_BOX)))
        print("      %s: %d strokes" % (fid, len(res)))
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

preview(os.path.join(OUT, "forms-preview.png"), shown[:3] + [(kpolys, kres, BOX)] + shown[3:], 400)
failed = sum(not c["ok"] for c in checks)
with open(os.path.join(OUT, "forms.json"), "w") as fh:
    json.dump({"box": list(BOX), "kai": {"x": KAI_X, "y": KAI_Y, "size": KAI_SIZE}, "rub_box": RUB_BOX,
               "params": {"LINEAGE_H": LINEAGE_H, "WEIGHT": WEIGHT, "STROKE": STROKE,
                          "KAI_INK": [round(v, 1) for v in KAI_INK], "KAI_STROKE": round(KAI_STROKE, 1),
                          "SMOOTH": SMOOTH, "TOL": TOL, "STUB_FLOOR": STUB_FLOOR},
               "forms": forms, "checks": checks, "failed": failed}, fh, ensure_ascii=False)
print("forms: %d passed, %d failed" % (len(checks) - failed, failed))
sys.exit(1 if failed else 0)

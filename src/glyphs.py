# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "scikit-image", "shapely>=2", "pillow"]
# ///
"""Ancient-script tops: traced inscription forms -> printable 2-D outlines (mm) for the piece tops.

    uv run --script src/glyphs.py

Each top is the oldest attested form of the piece's character (or of the component that carries its
meaning), from the public-domain tracings in ref/glyphs/ (Wikimedia Commons, Ancient Chinese Characters
project; provenance in ref/glyphs/SOURCES.md). Nothing is drawn by hand. The only composition is red's
相: the traced oracle-bone 木 and 目, placed as in the oracle-bone 相 (CUHK E357, 合集36901: tree left,
eye right, eye stood on end). The guide says so.

Pipeline per top: rsvg-convert -> ink mask -> scale so the ink fits a TOP_D circle -> every stroke
thickened to at least MIN_STROKE (skeleton dilation, so thick strokes keep their shape) -> outlines ->
out/glyphs/<id>.json (polygons with holes, mm, centered) + a preview PNG + checks.
"""

import json
import os
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image
from scipy import ndimage
from shapely import affinity
from shapely.geometry import Polygon, mapping
from shapely.ops import unary_union
from skimage import measure, morphology

ROOT = os.getcwd()
GLY = os.path.join(ROOT, "ref", "glyphs")
OUT = os.path.join(ROOT, "out", "glyphs")
os.makedirs(OUT, exist_ok=True)

TOP_D = 15.0  # the glyph's ink fits this circle; the top's color disc is 17.84
# Printability by nozzle: the pieces print with 0.2 mm hotends, the board with 0.4 (src/pieces.py, src/board.py).
# Every stroke at least STROKE wide; background gaps narrower than GAP are closed (the slicer would merge them).
RULES = {0.4: {"stroke": 0.5, "gap": 0.3}, 0.2: {"stroke": 0.28, "gap": 0.18}}
PIECE_NOZZLE, BOARD_NOZZLE = 0.2, 0.4
MIN_STROKE, MIN_GAP = RULES[BOARD_NOZZLE]["stroke"], RULES[BOARD_NOZZLE]["gap"]  # board art: icons, lineage
RENDER = 1800  # px for the SVG's longer side

# id -> (glyph, script, what it is). Red takes the bronze form where both sides share a character.
TOPS = {
    "red-general": ("帥", "bronze", "帥, bronze"),
    "black-general": ("將", "seal", "將, Qin seal (no earlier tracing; attested from Warring States slips)"),
    "red-advisor": ("士", "bronze", "士, bronze: the meaning-bearing part of 仕"),
    "black-advisor": ("士", "bronze", "士, bronze: an axe blade"),
    "red-elephant": ("相", "oracle", "相, oracle bone, composed from traced 木 + 目 as in CUHK E357"),
    "black-elephant": ("象", "oracle", "象, oracle bone"),
    "red-chariot": ("車", "bronze", "車, bronze (俥 has no ancient form)"),
    "black-chariot": ("車", "oracle", "車, oracle bone"),
    "red-horse": ("馬", "bronze", "馬, bronze (傌 is a borrowed later character)"),
    "black-horse": ("馬", "oracle", "馬, oracle bone"),
    "red-canon": ("火", "oracle", "火, oracle bone: the fire in 炮"),
    "black-canon": ("石", "oracle", "石, oracle bone: the stone in 砲 (a stone-throwing catapult)"),
    "red-soldier": ("兵", "oracle", "兵, oracle bone: two hands gripping an axe/adze"),
    "black-soldier": ("卒", "bronze", "卒, bronze: 衣 with an added stroke (oracle 卒 is disputed)"),
}

# The other tops the studio can print (docs/studio.html, "Characters on the tops"), each a set of fourteen in the same
# form as TOPS, which is the set the studio starts from ("oldest"). A scripted set is that script's column of LINEAGE
# below (bronze 1, seal 2), so a top and its well floor agree; where the column has no traced form, the set says what it
# takes instead. Where both sides share a character in one script the two tops are the same, as on the Song dynasty's
# bronze xiangqi coins, and only the colors tell the sides apart. "modern" is the characters a set carries today, in
# the regular script of the site's own font (MODERN_TOPS_FONT). tests/test_studio.py holds the studio's sets to these,
# and tests/test_data.py the scripted sets to LINEAGE.
TOP_SETS = {
    "bronze": {
        "red-general": ("帥", "bronze", "帥, bronze"),
        "black-general": ("將", "seal", "將, Qin seal: no bronze 將 is traced"),
        "red-advisor": ("士", "bronze", "士, bronze: the meaning-bearing part of 仕"),
        "black-advisor": ("士", "bronze", "士, bronze: an axe blade"),
        "red-elephant": ("相", "seal", "相, seal, composed from traced 木 + 目 as in CUHK's 小篆; no bronze 相 traced"),
        "black-elephant": ("象", "bronze", "象, bronze"),
        "red-chariot": ("車", "bronze", "車, bronze (俥 has no ancient form)"),
        "black-chariot": ("車", "bronze", "車, bronze"),
        "red-horse": ("馬", "bronze", "馬, bronze (傌 is a borrowed later character)"),
        "black-horse": ("馬", "bronze", "馬, bronze"),
        "red-canon": ("炮", "seal", "炮, seal: first written in seal (說文); the bronze 火 is mostly reconstructed"),
        "black-canon": ("石", "bronze", "石, bronze: the stone in 砲 (a stone-throwing catapult)"),
        "red-soldier": ("兵", "bronze", "兵, bronze: two hands gripping an axe/adze"),
        "black-soldier": ("卒", "bronze", "卒, bronze: 衣 with an added stroke"),
    },
    "seal": {
        "red-general": ("帥", "seal", "帥, seal"),
        "black-general": ("將", "seal", "將, Qin seal"),
        "red-advisor": ("士", "seal", "士, seal: the meaning-bearing part of 仕"),
        "black-advisor": ("士", "seal", "士, seal"),
        "red-elephant": ("相", "seal", "相, seal, composed from traced 木 + 目 as in CUHK's 小篆"),
        "black-elephant": ("象", "seal", "象, seal"),
        "red-chariot": ("車", "seal", "車, seal (俥 has no ancient form)"),
        "black-chariot": ("車", "seal", "車, seal"),
        "red-horse": ("馬", "seal", "馬, seal (傌 is a borrowed later character)"),
        "black-horse": ("馬", "seal", "馬, seal"),
        "red-canon": ("炮", "seal", "炮, seal (說文)"),
        "black-canon": ("石", "seal", "石, seal: the stone in 砲 (a stone-throwing catapult)"),
        "red-soldier": ("兵", "seal", "兵, seal"),
        "black-soldier": ("卒", "seal", "卒, seal"),
    },
    "modern": {
        "red-general": ("帥", "modern", "帥, regular script"),
        "black-general": ("將", "modern", "將, regular script"),
        "red-advisor": ("仕", "modern", "仕, regular script"),
        "black-advisor": ("士", "modern", "士, regular script"),
        "red-elephant": ("相", "modern", "相, regular script"),
        "black-elephant": ("象", "modern", "象, regular script"),
        "red-chariot": ("俥", "modern", "俥, regular script"),
        "black-chariot": ("車", "modern", "車, regular script"),
        "red-horse": ("傌", "modern", "傌, regular script"),
        "black-horse": ("馬", "modern", "馬, regular script"),
        "red-canon": ("炮", "modern", "炮, regular script"),
        "black-canon": ("砲", "modern", "砲, regular script"),
        "red-soldier": ("兵", "modern", "兵, regular script"),
        "black-soldier": ("卒", "modern", "卒, regular script"),
    },
}
# the regular script's tops: LXGW WenKai TC, the site's own font, cut to the fourteen characters as Google Fonts serves
# it (OFL, fonts/LICENSE-LXGW-WenKai-TC.txt; provenance in ref/glyphs/SOURCES.md)
MODERN_TOPS_FONT = os.path.join(ROOT, "fonts", "LXGWWenKaiTC-Bold-pieces.ttf")

checks = []
warnings = []


def check(name, ok, detail=""):
    checks.append({"check": name, "ok": bool(ok), "detail": detail})
    print("%s  %s  %s" % ("PASS" if ok else "FAIL", name, detail))


def render(char, script):
    """Ink mask of a tracing, True = ink, at RENDER px on the longer side."""
    src = os.path.join(GLY, "%s-%s.svg" % (char, script))
    png = os.path.join(OUT, ".tmp-%s-%s-%d.png" % (char, script, threading.get_ident()))  # the sets render in threads
    subprocess.run(["rsvg-convert", "-a", "-w", str(RENDER), "-h", str(RENDER), "-b", "white", src, "-o", png],
                   check=True)
    img = np.asarray(Image.open(png).convert("L"))
    os.remove(png)
    return img < 128  # the tracings are black ink; gray (reconstructed) parts are left out


def crop(mask):
    ys, xs = np.nonzero(mask)
    return mask[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


EYE_TILT, EYE_H, EYE_Y0 = -78, 0.80, 0.18  # matched by eye to CUHK's image of E357
# 相 in each script it is composed in: the eye's tilt (degrees), its height as a share of the tree's, and how far down
# the tree its top sits. The seal's are measured off the 小篆 CUHK shows for 相 (its 康熙字典 drawing): the eye upright,
# a little over half the tree's height, in its upper part.
XIANG = {"oracle": (EYE_TILT, EYE_H, EYE_Y0), "seal": (0, 0.58, 0.15)}


def compose_xiang(script="oracle"):
    """相 from traced 木 and 目 of one script: the tree on the left, the eye to its right, placed as one inscription
    places them (XIANG). Oracle bone: CUHK E357, the eye stood on end, about two thirds of the tree's height, in its
    upper part. Seal: the 小篆 CUHK shows, the eye upright. Scaled as a whole, never squeezed."""
    tilt, eye_h, eye_y0 = XIANG[script]
    tree, eye = crop(render("木", script)), crop(render("目", script))
    if tilt:
        eye = crop(ndimage.rotate(eye.astype(float), tilt, reshape=True, order=1) > 0.5)
    h = tree.shape[0]
    scale = eye_h * h / eye.shape[0]  # E357: the tilted eye spans most of the tree's height
    eye = crop(ndimage.zoom(eye.astype(float), scale, order=1) > 0.5)
    gap = int(0.03 * h)
    canvas = np.zeros((h, tree.shape[1] + gap + eye.shape[1]), dtype=bool)
    canvas[:, :tree.shape[1]] |= tree
    y0 = int(eye_y0 * h)
    canvas[y0:y0 + eye.shape[0], tree.shape[1] + gap:] |= eye[:h - y0]
    return canvas


def kai_mask(ch):
    """Ink mask of a character in the regular script of MODERN_TOPS_FONT, its em RENDER px, as a tracing is drawn."""
    from PIL import ImageDraw, ImageFont
    font = ImageFont.truetype(MODERN_TOPS_FONT, RENDER, layout_engine=ImageFont.Layout.BASIC)  # as textpoly.py
    # a character the font lacks draws as its empty box (.notdef), silently: the same ink as a private-use one
    if font.getmask(ch).getbbox() is None or bytes(font.getmask(ch)) == bytes(font.getmask("")):
        raise ValueError("%s has no %s" % (os.path.basename(MODERN_TOPS_FONT), ch))
    im = Image.new("L", (RENDER * 3 // 2, RENDER * 3 // 2), 255)
    ImageDraw.Draw(im).text((RENDER // 4, RENDER // 8), ch, font=font, fill=0)
    return crop(np.asarray(im) < 128)


def top_mask(char, script):
    """The ink of a top: a tracing, 相 composed from its traced parts, or the regular script's character."""
    if script == "modern":
        return kai_mask(char)
    if char == "相":
        return compose_xiang(script)
    return crop(render(char, script))


def enclosing(mask):
    """Center and radius (px) of a circle holding all the ink (minimum bounding circle of the hull)."""
    from shapely import minimum_bounding_circle
    from shapely.geometry import MultiPoint
    ys, xs = np.nonzero(mask)
    step = max(1, len(xs) // 40000)
    hull = MultiPoint(np.column_stack([xs[::step], ys[::step]])).convex_hull
    c = minimum_bounding_circle(hull)
    return c.centroid.x, c.centroid.y, (c.bounds[2] - c.bounds[0]) / 2


def dilate(mask, r):
    """Disc dilation by r px via a distance transform (fast for big radii)."""
    return ndimage.distance_transform_edt(~mask) <= r


def erode(mask, r):
    return ndimage.distance_transform_edt(mask) > r


def opening(mask, r):
    return dilate(erode(mask, r), r)


def closing(mask, r):
    return erode(dilate(mask, r), r)


def outlines(mask, mm_per_px, cx, cy):
    """Mask -> shapely MultiPolygon in mm, y up, centered on (cx, cy)."""
    padded = np.pad(mask, 2)
    polys = []
    for c in measure.find_contours(padded.astype(float), 0.5):
        xy = np.column_stack([(c[:, 1] - 2 - cx) * mm_per_px, -(c[:, 0] - 2 - cy) * mm_per_px])
        if len(xy) >= 4:
            polys.append(Polygon(xy))
    # even-odd nesting: a contour inside an odd number of others is a hole
    polys.sort(key=lambda p: -abs(p.area))
    shapes = []
    for p in polys:
        depth = sum(1 for q in shapes if q[0].contains(p.representative_point()))
        shapes.append((p, depth))
    geom = None
    for p, depth in shapes:
        p = p.buffer(0)
        geom = p if geom is None else (geom.union(p) if depth % 2 == 0 else geom.difference(p))
    return geom.simplify(0.004)


def thin_fraction(mask, width_px):
    return 1 - opening(mask, width_px / 2).sum() / max(1, mask.sum())


def make_glyph(mask, radius, lighten=0.0, nozzle=BOARD_NOZZLE):
    """Mask -> printable outlines fitting a circle of `radius` mm, centered on (0, 0). Returns (polys, stats).
    lighten: mm eroded from each side of every stroke first (a lighter weight for bold font glyphs)."""
    MIN_STROKE, MIN_GAP = RULES[nozzle]["stroke"], RULES[nozzle]["gap"]  # noqa: N806
    mask = np.pad(mask, 60)
    cx, cy, r = enclosing(mask)
    mm_px = (radius - MIN_STROKE / 2 - 0.08) / r  # thickening/closing grow the outline by up to MIN_STROKE/2
    if lighten:
        mask = erode(mask, lighten / mm_px)
    before = thin_fraction(mask, MIN_STROKE / mm_px)
    thick = mask | dilate(morphology.skeletonize(mask), MIN_STROKE / 2 / mm_px)
    thick = closing(thick, MIN_GAP / 2 / mm_px)  # gaps the slicer can't print are closed on purpose
    after = thin_fraction(thick, (MIN_STROKE - 0.02) / mm_px)
    # disc color still trapped between strokes, ignoring the small wedges where strokes meet
    narrow = ~thick & ~opening(~thick, (MIN_GAP + 0.04) / 2 / mm_px)
    lab, n = ndimage.label(narrow)
    sizes = ndimage.sum(narrow, lab, range(1, n + 1)) * mm_px ** 2 if n else np.array([])
    narrow_gap = float(sizes[sizes > 0.05].sum()) if n else 0.0
    geom = outlines(thick, mm_px, cx, cy)
    polys = list(geom.geoms) if geom.geom_type == "MultiPolygon" else [geom]
    maxr = max(np.hypot(*np.array(p.exterior.coords).T).max() for p in polys)
    return polys, {"nozzle": nozzle, "stroke": MIN_STROKE, "gap": MIN_GAP,
                   "thin_before_pct": round(100 * before, 1), "thin_after_pct": round(100 * after, 1),
                   "narrow_gap_mm2": round(narrow_gap, 3), "max_radius_mm": round(maxr, 2),
                   "area_mm2": round(geom.area, 2), "parts": len(polys)}


def glyph_checks(tag, st, radius, gap_warn_only=False):
    check("strokes_at_least_min: " + tag, st["thin_after_pct"] < 2.0, "%.1f%% of ink thinner than %.2f mm (was %.1f%%)"
          % (st["thin_after_pct"], st["stroke"], st["thin_before_pct"]))
    check("inside_circle: " + tag, st["max_radius_mm"] <= radius + 0.05, "max r %.2f of %.2f mm"
          % (st["max_radius_mm"], radius))
    ok = st["narrow_gap_mm2"] < 0.5
    detail = "%.2f mm2 narrower than %.2f mm" % (st["narrow_gap_mm2"], st["gap"])
    if gap_warn_only and not ok:  # cosmetic on the small lineage forms: the slicer merges those strokes
        warnings.append({"check": "gaps_printable: " + tag, "detail": detail})
        print("WARN  gaps_printable: %s  %s" % (tag, detail))
    else:
        check("gaps_printable: " + tag, ok, detail)


def preview(path, polys, size_mm, bg, fg, disc=True):
    from PIL import ImageDraw
    side = 600
    sc = side / size_mm
    im = Image.new("RGB", (side, side), (230, 230, 230) if disc else bg)
    dr = ImageDraw.Draw(im)
    if disc:
        dr.ellipse([0, 0, side - 1, side - 1], fill=bg)
    for p in polys:
        dr.polygon([(side / 2 + x * sc, side / 2 - y * sc) for x, y in p.exterior.coords], fill=fg)
        for hole in p.interiors:
            dr.polygon([(side / 2 + x * sc, side / 2 - y * sc) for x, y in hole.coords], fill=bg)
    im.save(path)


report = {}
made = {}  # (char, script) -> (polygons, stats): each form is made once, and the studio's sets reuse today's
for tid, (char, script, what) in TOPS.items():
    mask = compose_xiang() if tid == "red-elephant" else crop(render(char, script))
    polys, st = make_glyph(mask, TOP_D / 2, nozzle=PIECE_NOZZLE)  # the pieces print with 0.2 mm hotends
    made[(char, script)] = (polys, st)
    with open(os.path.join(OUT, tid + ".json"), "w") as fh:
        json.dump({"id": tid, "char": char, "script": script, "what": what, "top_d": TOP_D,
                   "polygons": [mapping(p) for p in polys]}, fh, ensure_ascii=False)
    black = tid.startswith("black")
    preview(os.path.join(OUT, tid + ".png"), polys, 17.84, (40, 40, 40) if black else (225, 222, 214),
            (235, 232, 224) if black else (20, 20, 20))
    report[tid] = dict(what=what, **st)
    glyph_checks(tid, st, TOP_D / 2)

# The studio's other sets (TOP_SETS), through the same pipeline and the same checks as today's tops, each check named
# for its set: out/glyphs/tops/<set>/<id>.json, and a preview beside it. The forms no set shares with today's are made
# in threads (the raster work runs outside Python's lock), each once however many tops it serves.
todo = sorted({(c, s) for tops in TOP_SETS.values() for c, s, _ in tops.values()} - set(made))
with ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 1)) as pool:
    made.update(zip(todo, pool.map(lambda f: make_glyph(top_mask(*f), TOP_D / 2, nozzle=PIECE_NOZZLE), todo)))
set_report = {}
for name, tops in TOP_SETS.items():
    os.makedirs(os.path.join(OUT, "tops", name), exist_ok=True)
    for tid, (char, script, what) in tops.items():
        polys, st = made[(char, script)]
        with open(os.path.join(OUT, "tops", name, tid + ".json"), "w") as fh:
            json.dump({"id": tid, "set": name, "char": char, "script": script, "what": what, "top_d": TOP_D,
                       "polygons": [mapping(p) for p in polys]}, fh, ensure_ascii=False)
        black = tid.startswith("black")
        preview(os.path.join(OUT, "tops", name, tid + ".png"), polys, 17.84,
                (40, 40, 40) if black else (225, 222, 214), (235, 232, 224) if black else (20, 20, 20))
        set_report.setdefault(name, {})[tid] = dict(what=what, **st)
        glyph_checks("%s %s" % (name, tid), st, TOP_D / 2)

# icons for the move guide on the lid: the same tops at 11 mm, inside a ring like a piece's face
ICON_R = 4.6
icon_report = {}
for tid, (char, script, _what) in TOPS.items():
    mask = compose_xiang() if tid == "red-elephant" else crop(render(char, script))
    polys, st = make_glyph(mask, ICON_R)
    with open(os.path.join(OUT, "icon-%s.json" % tid), "w") as fh:
        json.dump({"id": tid, "polygons": [mapping(p) for p in polys]}, fh, ensure_ascii=False)
    preview(os.path.join(OUT, "icon-%s.png" % tid), polys, 11.0, (211, 183, 167), (90, 62, 20))
    icon_report[tid] = st
    glyph_checks("icon " + tid, st, ICON_R, gap_warn_only=True)

# ---------------------------------------------------------------------------
# Lineage for the storage squares: oracle -> bronze -> seal -> modern, 2 x 2 in Z order
# (top-left, top-right, bottom-left, bottom-right) as seen looking into the open tray.
# None = no traced form (unattested, disputed, or no public-domain tracing); left blank.
# ---------------------------------------------------------------------------
LIN_R = 4.8  # each form fits this circle (9.6 mm)
# The four forms sit on a 2 x 2 grid, centers LIN_OFF from the well's center lines. Every form stays inside
# LIN_FLOOR_R, the well floor (board.py checks the lineage against WELL_R - 0.4 = 10.6 mm; tests/test_data.py ties the
# two): a form that would cross it is re-made a little smaller, so the printability rules hold at its new size.
# Neighboring forms keep at least LIN_APART between them, more than the 0.4 mm nozzle's smallest printable gap;
# a form that would come closer to one already placed is re-made smaller too, so a different rasterizer can't fail it.
LIN_OFF = 4.5
LIN_FLOOR_R = 10.5
LIN_APART = 0.4
MODERN_LIGHTEN = 0.15  # Noto Bold at 9.6 mm has ~1 mm stems; take 0.15 off each side
MODERN_FONT = os.path.join(ROOT, "fonts", "NotoSansTC-Bold.otf")
LINEAGE = {
    "red-general": [None, ("帥", "bronze"), ("帥", "seal"), "帥"],
    "black-general": [None, None, ("將", "seal"), "將"],
    "red-advisor": [None, ("士", "bronze"), ("士", "seal"), "仕"],
    "black-advisor": [None, ("士", "bronze"), ("士", "seal"), "士"],
    "red-elephant": [("相", "oracle"), None, None, "相"],
    "black-elephant": [("象", "oracle"), ("象", "bronze"), ("象", "seal"), "象"],
    "red-chariot": [("車", "oracle"), ("車", "bronze"), ("車", "seal"), "俥"],
    "black-chariot": [("車", "oracle"), ("車", "bronze"), ("車", "seal"), "車"],
    "red-horse": [("馬", "oracle"), ("馬", "bronze"), ("馬", "seal"), "傌"],
    "black-horse": [("馬", "oracle"), ("馬", "bronze"), ("馬", "seal"), "馬"],
    "red-canon": [("火", "oracle"), None, ("炮", "seal"), "炮"],
    "black-canon": [("石", "oracle"), ("石", "bronze"), ("石", "seal"), "砲"],
    "red-soldier": [("兵", "oracle"), ("兵", "bronze"), ("兵", "seal"), "兵"],
    "black-soldier": [None, ("卒", "bronze"), ("卒", "seal"), "卒"],
}


def modern_mask(ch):
    from PIL import ImageDraw, ImageFont
    # as textpoly.py: one text layout on every machine
    font = ImageFont.truetype(MODERN_FONT, 1200, layout_engine=ImageFont.Layout.BASIC)
    im = Image.new("L", (1600, 1600), 255)
    ImageDraw.Draw(im).text((200, 50), ch, font=font, fill=0)
    return crop(np.asarray(im) < 128)


def reach(polys):
    """The farthest any outline point gets from the well's center (0, 0), in mm."""
    return max((float(np.hypot(*np.asarray(p.exterior.coords).T).max()) for p in polys), default=0.0)


def on_grid(polys, qx, qy):
    """Move a form (centered on 0, 0) to the (qx, qy) quarter of the well."""
    return [affinity.translate(p, qx * LIN_OFF, qy * LIN_OFF) for p in polys]


lineage_report = {}
for lid, forms in LINEAGE.items():
    allp, groups = [], []
    for (qx, qy), form in zip([(-1, 1), (1, 1), (-1, -1), (1, -1)], forms):
        if form is None:
            continue
        if isinstance(form, str):
            mask, tag = modern_mask(form), form + " modern"
        elif form == ("相", "oracle"):
            mask, tag = compose_xiang(), "相 oracle (composed)"
        else:
            mask, tag = crop(render(*form)), "%s %s" % form
        r = LIN_R
        while True:
            polys, st = make_glyph(mask, r, MODERN_LIGHTEN if isinstance(form, str) else 0.0)
            placed = on_grid(polys, qx, qy)
            here = unary_union(placed)
            fits = reach(placed) <= LIN_FLOOR_R and all(here.distance(g) >= LIN_APART for g in groups)
            if fits or r <= LIN_R - 1.5:
                break
            r = round(r - 0.1, 2)
        glyph_checks("lineage %s %s" % (lid, tag), st, r, gap_warn_only=True)
        allp += placed
        groups.append(here)
        lineage_report.setdefault(lid, []).append(dict(form=tag, radius=r, **st))
    apart = min((a.distance(b) for i, a in enumerate(groups) for b in groups[i + 1:]), default=99.0)
    check("lineage %s on the well floor" % lid, reach(allp) <= LIN_FLOOR_R and apart >= LIN_APART,
          "reaches %.2f mm from the well center (floor %.1f); forms %.2f mm apart; sizes %s" % (
              reach(allp), LIN_FLOOR_R, apart, [f["radius"] for f in lineage_report.get(lid, [])]))
    with open(os.path.join(OUT, "lineage-%s.json" % lid), "w") as fh:
        json.dump({"id": lid, "forms": [f if f is None or isinstance(f, str) else list(f) for f in forms],
                   "polygons": [mapping(p) for p in allp]}, fh, ensure_ascii=False)
    preview(os.path.join(OUT, "lineage-%s.png" % lid), allp, 23.0, (211, 183, 167), (90, 62, 20), disc=False)

with open(os.path.join(OUT, "report.json"), "w") as fh:
    json.dump({"params": {"TOP_D": TOP_D, "RULES": {str(k): v for k, v in RULES.items()}, "PIECE_NOZZLE": PIECE_NOZZLE,
                          "BOARD_NOZZLE": BOARD_NOZZLE, "LIN_R": LIN_R,
                          "LIN_FLOOR_R": LIN_FLOOR_R, "LIN_OFF": LIN_OFF,
                          "LIN_APART": LIN_APART},
               "tops": report, "top_sets": set_report, "icons": icon_report, "lineage": lineage_report,
               "warnings": warnings,
               "checks": checks, "failed": sum(not c["ok"] for c in checks)}, fh, ensure_ascii=False, indent=1)
print("checks: %d passed, %d failed" % (sum(c["ok"] for c in checks), sum(not c["ok"] for c in checks)))
sys.exit(1 if any(not c["ok"] for c in checks) else 0)

"""The printed board face, the pieces' tops and the ancient forms, for the website, as vector sheets:
out/board/face.json (src/boardface.py) -> docs/data/board-face.svg, out/glyphs/<side>-<kind>.json (src/glyphs.py)
-> docs/data/tops.svg (and the studio's other sets of tops, out/glyphs/tops/<set>/ -> docs/data/tops-<set>.svg),
and out/glyphs/forms.json (src/forms.py) -> docs/data/forms.svg.

    python3 -I src/face_web.py          (after `just art`; `just i18n` runs it, and keeps a sheet whose source isn't
                                         built, as on a machine without the art pipeline)

docs/data/tops.svg holds each of the fourteen tops' glyphs as inlaid (a group per top, id red-chariot …, one path in
hundredths of a millimeter, y up, centered on the piece, simplified to within TOPS_TOL_MM). Every piece the site draws
is a disc, that glyph and the rim (try-moves.js piece()), each in its slot's color: no filter on an image, which
WebKit draws washed out below the image's own size.

One SVG sheet that every 2D board on the site draws from (docs/js/try-moves.js grid(), by <use>), so the board on a
page is the board that prints. A group per part of the face, each in its own filament slot's color on the page:
  field                          the brown field of each half (slot 2)
  lines                          the grid as printed: frame, palace diagonals, the cells' rounded corners (slot 3)
  river, palace, numbers, talk   the face's inscriptions (slot 3), each a feature the studio can leave out, by the
                                 studio's own ids (data/studio.json features, "where": "face")
Each group holds one path per half (class a, b): the print's own outlines in the board's play frame (y up, the fold
line at y = 0) in hundredths of a millimeter, simplified to within TOL_MM and rounded to the hundredth. The sheet
records a hash of the parts it was made from; tests/test_face_web.py rebuilds it from face.json and fails when the
committed sheet differs (the CAD build can't run where the site is built, so the sheet is checked in).

The board in another script (face.json `scripts`, the Design page's choice: hans, hant, yue) has a sheet of its own,
docs/data/board-face-<script>.svg, made the same way: its river, palace and talk groups, by the same ids, which a board
drawn in that script uses in place of the released face's (try-moves.js faceHref()).
"""

import hashlib
import json
import math
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, "out", "board", "face.json")
SHEET = os.path.join(ROOT, "docs", "data", "board-face.svg")
PARTS = ["field", "lines", "river", "palace", "numbers", "talk"]  # drawn in this order
WORDS = ["river", "palace", "talk"]  # the parts a script changes (data/studio.json scripts)
SCRIPTS = ["hans", "hant", "yue"]


def script_sheet_path(script):
    return os.path.join(ROOT, "docs", "data", "board-face-%s.svg" % script)
TOL_MM = 0.02  # with rounding, under 0.1 px on the largest board the site draws (918 px tall, 3.7 px a mm)
UNIT = 100  # the sheet's units a millimeter
GLYPHS = os.path.join(ROOT, "out", "glyphs")
TOPS_SHEET = os.path.join(ROOT, "docs", "data", "tops.svg")
TOPS = ["%s-%s" % (s, k) for s in ("red", "black")
        for k in ("general", "advisor", "elephant", "horse", "chariot", "canon", "soldier")]
TOPS_TOL_MM = 0.01  # with rounding, under 0.1 px on the site's largest piece (the play page's card, 4.1 px a mm)


def simplify(ring, tol):
    """A closed ring (no repeated last point) with every vertex kept that lies more than tol from the chord it would
    otherwise be cut to: Douglas-Peucker, split at the vertex farthest from the first."""
    n = len(ring)
    if n <= 4:
        return list(ring)
    x0, y0 = ring[0]
    far = max(range(n), key=lambda i: (ring[i][0] - x0) ** 2 + (ring[i][1] - y0) ** 2)
    keep = {0, far}
    stack = [(0, far), (far, n)]
    while stack:
        a, b = stack.pop()
        (ax, ay), (bx, by) = ring[a], ring[b % n]
        dx, dy = bx - ax, by - ay
        length = math.hypot(dx, dy)
        best, at = -1.0, None
        for i in range(a + 1, b):
            px, py = ring[i]
            d = abs(dx * (py - ay) - dy * (px - ax)) / length if length else math.hypot(px - ax, py - ay)
            if d > best:
                best, at = d, i
        if at is not None and best > tol:
            keep.add(at)
            stack += [(a, at), (at, b)]
    return [ring[i] for i in sorted(keep)]


def script_face(face, script):
    """A script's face, as sheet() takes one: its own river, palace and talk."""
    return face["scripts"][script]


def rings(face, part, half):
    """Every ring (outlines and holes) of a part's half, as lists of (x, y) mm without the repeated last point."""
    for poly in face["%s_%s" % (part, half)]:
        assert poly["type"] == "Polygon", poly["type"]
        for ring in poly["coordinates"]:
            yield [tuple(p) for p in ring[:-1]]


def snap(v):
    """A coordinate to the nearest hundredth of a millimeter, a half always up: the text sits on a 1/80 mm grid, so
    many coordinates are exact halves, and a plain round() would send them either way on the last bit of a float
    (face.json made on another machine), changing the sheet for nothing."""
    return math.floor(v * UNIT + 0.5 + 1e-7)


def grid_ring(ring, tol):
    """A ring simplified and rounded to the sheet's units, with no point repeated."""
    out = []
    for x, y in simplify(ring, tol):
        q = (snap(x), snap(y))
        if not out or q != out[-1]:
            out.append(q)
    if len(out) > 1 and out[0] == out[-1]:
        out.pop()
    return out


def path(rs):
    """SVG path data for rings in the sheet's units: each from its first point, then relative steps."""
    d = []
    for r in rs:
        if len(r) < 3:
            continue
        steps, (px, py) = [], r[0]
        for x, y in r[1:]:
            steps.append("%d %d" % (x - px, y - py))
            px, py = x, y
        d.append("M%d %d" % r[0] + "l" + " ".join(steps).replace(" -", "-") + "z")
    return "".join(d)


def missing(face):
    """The parts a face.json made by an older src/boardface.py doesn't carry."""
    return ["%s_%s" % (p, h) for p in PARTS for h in "ab" if "%s_%s" % (p, h) not in face]


def source_hash(face, parts=PARTS):
    """The hash of the parts the sheet is made from, as face.json has them."""
    h = hashlib.sha256()
    for part in parts:
        for half in "ab":
            h.update(json.dumps(face["%s_%s" % (part, half)], separators=(",", ":"), sort_keys=True).encode())
    return h.hexdigest()


def sheet(face, tol=TOL_MM, parts=PARTS):
    """The sheet's text (a script's: parts=WORDS, from script_face())."""
    groups = []
    for part in parts:
        paths = "".join('<path class="%s" fill-rule="evenodd" d="%s"/>' % (half, path(grid_ring(r, tol) for r in
                                                                                       rings(face, part, half)))
                        for half in "ab")
        groups.append('<g id="%s">%s</g>' % (part, paths))
    return ('<svg xmlns="http://www.w3.org/2000/svg" data-source="sha256:%s" data-tolerance-mm="%s" '
            'data-unit-mm="%s">\n'
            "<!-- The printed board face%s, generated by src/face_web.py from out/board/face.json: never edit by hand. "
            "Hundredths of a millimeter, y up, the fold line at y = 0. -->\n<defs>\n%s\n</defs>\n</svg>\n"
            % (source_hash(face, parts), tol, 1 / UNIT, "" if parts == PARTS else "'s words in one script",
               "\n".join(groups)))


def parse(text):
    """A sheet's outlines: {(part, half): [rings of (x, y) in the sheet's units]}."""
    out = {}
    for part, body in re.findall(r'<g id="([a-z-]+)">(.*?)</g>', text):
        for half, d in re.findall(r'<path class="([ab])" fill-rule="evenodd" d="([^"]*)"/>', body):
            rs = []
            for sub in re.findall(r"M[^Mz]*z", d):
                head, _, steps = sub[1:-1].partition("l")
                x, y = map(int, re.findall(r"-?\d+", head))
                ring, nums = [(x, y)], list(map(int, re.findall(r"-?\d+", steps)))
                for dx, dy in zip(nums[::2], nums[1::2]):
                    x, y = x + dx, y + dy
                    ring.append((x, y))
                rs.append(ring)
            out[(part, half)] = rs
    return out


def _to_outline(p, ring):
    """The distance from a point to a closed ring's outline."""
    best = math.inf
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        dx, dy = bx - ax, by - ay
        k = max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy or 1)))
        best = min(best, math.hypot(p[0] - ax - k * dx, p[1] - ay - k * dy))
    return best


NOISE_MM2 = 0.05  # a ring smaller than this is a speck of the raster, not part of the face


def _area(ring):
    return abs(sum(ax * by - bx * ay for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]))) / 2


def _box(ring, pad=0):
    xs, ys = [x for x, _ in ring], [y for _, y in ring]
    return min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad


def _one_way(ra_list, rb_list, reach):
    """The largest distance from a vertex of a ring in ra_list to the nearest outline of any ring in rb_list (only rings
    whose boxes come within reach are measured, which keeps this quick on a whole board)."""
    boxes = [(_box(r, reach), r) for r in rb_list]
    worst = 0.0
    for ra in ra_list:
        x0, y0, x1, y1 = _box(ra)
        near = [r for (bx0, by0, bx1, by1), r in boxes if bx0 <= x1 and x0 <= bx1 and by0 <= y1 and y0 <= by1]
        for p in ra:
            worst = max(worst, min((_to_outline(p, r) for r in near), default=math.inf))
    return worst


def difference(a, b, explain=False):
    """How far apart two sheets' outlines are, in mm: the largest distance from a vertex of either to the nearest
    outline of the same part in the other (inf when a part is missing from one). Two sheets made from the same face on
    different machines (CI renders the tracings with Linux's librsvg, not the Mac's) may differ in which of several
    equal vertices the simplification keeps, in the order of their rings, and by specks of the raster smaller than
    NOISE_MM2; none of those is a change of the face, so rings are matched by distance, not by position, and specks
    are left out."""
    pa, pb = parse(a), parse(b)
    if pa.keys() != pb.keys():
        gap, where = math.inf, sorted(set(pa) ^ set(pb))[:3]
        return (gap, where) if explain else gap
    noise, reach = NOISE_MM2 * UNIT * UNIT, 0.2 * UNIT
    worst, where = 0.0, None
    for k in pa:
        ra = [r for r in pa[k] if _area(r) >= noise]
        rb = [r for r in pb[k] if _area(r) >= noise]
        if ra == rb:
            continue
        d = max(_one_way(ra, rb, reach), _one_way(rb, ra, reach))
        if d > worst:
            worst, where = d, k
    return (worst / UNIT, where) if explain else worst / UNIT


def _deviation(rs, tol):
    """The largest distance, in mm, from any vertex of these rings to the sheet's outline of its ring."""
    worst = 0.0
    for r in rs:
        s = [(x / UNIT, y / UNIT) for x, y in grid_ring(r, tol)]
        for p in r:
            worst = max(worst, _to_outline(p, s))
    return worst


def deviation(face, tol=TOL_MM):
    """The largest distance, in mm, from any vertex of the print's face to the sheet's outline of its ring."""
    return _deviation((r for part in PARTS for half in "ab" for r in rings(face, part, half)), tol)


# --- the tops --------------------------------------------------------------------------------------------------------

def glyph_rings(glyph):
    """Every ring of a top's glyph (src/glyphs.py's polygons: mm, y up, centered on the piece)."""
    for poly in glyph["polygons"]:
        for ring in poly["coordinates"]:
            yield [tuple(p) for p in ring[:-1]]


def load_glyphs(folder=GLYPHS):
    """The fourteen tops' glyphs from out/glyphs (or one of the studio's sets, out/glyphs/tops/<set>), or None while any
    isn't built."""
    paths = [os.path.join(folder, t + ".json") for t in TOPS]
    if not all(os.path.exists(f) for f in paths):
        return None
    return {t: json.load(open(f, encoding="utf-8")) for t, f in zip(TOPS, paths)}


def top_sets():
    """The studio's other sets of tops, by name (src/glyphs.py TOP_SETS, read without running it): each one's sheet is
    docs/data/tops-<set>.svg, made as tops.svg is, which a piece standing alone in the studio draws (js/piece.js)."""
    import ast
    tree = ast.parse(open(os.path.join(ROOT, "src", "glyphs.py"), encoding="utf-8").read())
    for node in tree.body:
        if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", None) == "TOP_SETS":
            return list(ast.literal_eval(node.value))
    raise KeyError("TOP_SETS not found in src/glyphs.py")


def set_sheet(name):
    return os.path.join(ROOT, "docs", "data", "tops-%s.svg" % name)


def load_set(name):
    return load_glyphs(os.path.join(GLYPHS, "tops", name))


def tops_hash(glyphs):
    h = hashlib.sha256()
    for t in TOPS:
        h.update(json.dumps(glyphs[t]["polygons"], separators=(",", ":"), sort_keys=True).encode())
    return h.hexdigest()


def tops_sheet(glyphs, tol=TOPS_TOL_MM):
    """The tops' sheet's text."""
    groups = ['<g id="%s"><path class="a" fill-rule="evenodd" d="%s"/></g>'
              % (t, path(grid_ring(r, tol) for r in glyph_rings(glyphs[t]))) for t in TOPS]
    return ('<svg xmlns="http://www.w3.org/2000/svg" data-source="sha256:%s" data-tolerance-mm="%s" '
            'data-unit-mm="%s">\n'
            "<!-- The pieces' tops as inlaid, generated by src/face_web.py from out/glyphs: never edit by hand. "
            "Hundredths of a millimeter, y up, centered on the piece. -->\n<defs>\n%s\n</defs>\n</svg>\n"
            % (tops_hash(glyphs), tol, 1 / UNIT, "\n".join(groups)))


def tops_deviation(glyphs, tol=TOPS_TOL_MM):
    return _deviation((r for t in TOPS for r in glyph_rings(glyphs[t])), tol)


# --- the ancient forms ------------------------------------------------------------------------------------------------
# out/glyphs/forms.json (src/forms.py: the traced forms, in its sheet units, y down) -> docs/data/forms.svg: one path
# per form, id f-<form>, its integer coordinates in relative steps, and a group of its strokes, f-<form>-strokes.
# src/i18n.py writes the ones a page <use>s into
# that page between its forms markers, so they draw with the page's first paint.

FORMS_SOURCE = os.path.join(GLYPHS, "forms.json")
FORMS_SHEET = os.path.join(ROOT, "docs", "data", "forms.svg")


def load_forms():
    """out/glyphs/forms.json, or None where `just art` hasn't made it."""
    return json.load(open(FORMS_SOURCE, encoding="utf-8")) if os.path.exists(FORMS_SOURCE) else None


def forms_hash(forms):
    h = hashlib.sha256()
    h.update(json.dumps([forms["box"], forms["kai"], forms["rub_box"]], separators=(",", ":")).encode())
    for fid in sorted(forms["forms"]):
        f = forms["forms"][fid]
        h.update(json.dumps([f["polygons"], f.get("strokes")], separators=(",", ":"), sort_keys=True).encode())
    return h.hexdigest()


def snap1(v):
    return math.floor(v + 0.5 + 1e-7)


def form_rings(form):
    """A form's rings rounded to whole units, no point repeated (forms.py has already simplified them)."""
    for poly in form["polygons"]:
        for ring in poly["coordinates"]:
            out = []
            for x, y in ring[:-1]:
                q = (snap1(x), snap1(y))
                if not out or q != out[-1]:
                    out.append(q)
            if len(out) > 1 and out[0] == out[-1]:
                out.pop()
            yield out


def line_path(line):
    """One stroke's line: from its first point, relative steps, whole units, open."""
    pts = []
    for x, y in line:
        q = (snap1(x), snap1(y))
        if not pts or q != pts[-1]:
            pts.append(q)
    steps = ["%d %d" % (b[0] - a[0], b[1] - a[1]) for a, b in zip(pts, pts[1:])]
    return ("M%d %d" % pts[0] + "l" + " ".join(steps)).replace(" -", "-") if steps else "M%d %dl0 0" % pts[0]


def region_rings(region):
    """A stroke's region (polygons: outer ring, holes) as rings in whole units, no point repeated."""
    for poly in region:
        for ring in poly:
            out = []
            for x, y in ring:
                q = (snap1(x), snap1(y))
                if not out or q != out[-1]:
                    out.append(q)
            if len(out) > 1 and out[0] == out[-1]:
                out.pop()
            yield out


def strokes_group(fid, strokes):
    """A form's strokes, in the order they are written (f-<form>-strokes): each its region (class r, even-odd: the part
    of the form's ink that is that stroke's, the page's clip; data-n its name where it has one), then its pen, one path
    per piece of its median, each with the width it needs there (data-w): a round-capped line that wide, run along the
    pieces in turn, clipped to the region, writes the stroke."""
    out = []
    for st in strokes:
        name = ' data-n="%s"' % st["name"] if st.get("name") else ""
        out.append('<path class="r"%s d="%s"/>' % (name, path(region_rings(st["region"]))))
        out += ['<path data-w="%d" d="%s"/>' % (math.ceil(w), line_path(line)) for w, line in st["pens"]]
    return '<g id="f-%s-strokes">%s</g>' % (fid, "".join(out))


def forms_sheet(forms):
    """The forms' sheet's text: each form's outline (f-<form>), with what it is and which tracing it came from, and
    its strokes (f-<form>-strokes, strokes_group())."""
    items = []
    for fid in sorted(forms["forms"]):
        f = forms["forms"][fid]
        if f["polygons"]:
            items.append('<path id="f-%s" data-char="%s" data-script="%s" data-use="%s" d="%s"/>'
                         % (fid, f["char"], f["script"], f["use"], path(form_rings(f))))
        if f.get("strokes"):
            items.append(strokes_group(fid, f["strokes"]))
    k = forms["kai"]
    return ('<svg xmlns="http://www.w3.org/2000/svg" data-source="sha256:%s" data-box="%d %d" data-rub-box="%d" '
            'data-kai="%d %d %d">\n'
            "<!-- The ancient forms for the site's art, generated by src/face_web.py from out/glyphs/forms.json "
            "(src/forms.py, from the public-domain tracings in ref/glyphs and the kaishu's font): never edit by hand. "
            "Sheet units, y down. data-kai: where the hero sets the kaishu (x, alphabetic baseline, font size). -->\n"
            "<defs>\n%s\n</defs>\n</svg>\n" % (forms_hash(forms), *forms["box"], forms["rub_box"], k["x"], k["y"],
                                                k["size"], "\n".join(items)))


def forms_ids(text):
    """A forms sheet's elements by id: {id: its markup}."""
    return {m.group(1): m.group(0) for m in re.finditer(r'<(?:path|g) id="(f-[a-z-]+)"[^>]*(?:/>|>.*?</g>)', text)}

def write(path_, text):
    old = open(path_, encoding="utf-8").read() if os.path.exists(path_) else None
    if text != old:
        with open(path_, "w", encoding="utf-8") as fh:
            fh.write(text)
    print("face_web: %s %s" % (os.path.relpath(path_, ROOT), "written" if text != old else "unchanged"))


def main():
    import gzip
    report = "--report" in sys.argv
    face = json.load(open(SOURCE, encoding="utf-8")) if os.path.exists(SOURCE) else None
    if face is None or missing(face):
        why = "isn't built" if face is None else "predates " + ", ".join(missing(face))
        print("face_web: %s %s (run just art); keeping %s" % (os.path.relpath(SOURCE, ROOT), why,
                                                              os.path.relpath(SHEET, ROOT)))
    else:
        text = sheet(face)
        write(SHEET, text)
        for script in SCRIPTS:
            if script not in face.get("scripts", {}):
                print("face_web: out/board/face.json predates the scripts (run just art); keeping %s"
                      % os.path.relpath(script_sheet_path(script), ROOT))
                continue
            write(script_sheet_path(script), sheet(script_face(face, script), parts=WORDS))
        if report:
            before = sum(len(r) for p in PARTS for h in "ab" for r in rings(face, p, h))
            after = sum(len(grid_ring(r, TOL_MM)) for p in PARTS for h in "ab" for r in rings(face, p, h))
            print("  face: %d vertices -> %d at %.3f mm; %d bytes, %d gzipped; worst deviation %.4f mm"
                  % (before, after, TOL_MM, len(text.encode()), len(gzip.compress(text.encode(), 9)), deviation(face)))
    glyphs = load_glyphs()
    if glyphs is None:
        print("face_web: out/glyphs isn't built (run just art); keeping %s" % os.path.relpath(TOPS_SHEET, ROOT))
    else:
        text = tops_sheet(glyphs)
        write(TOPS_SHEET, text)
        if report:
            before = sum(len(r) for t in TOPS for r in glyph_rings(glyphs[t]))
            after = sum(len(grid_ring(r, TOPS_TOL_MM)) for t in TOPS for r in glyph_rings(glyphs[t]))
            print("  tops: %d vertices -> %d at %.3f mm; %d bytes, %d gzipped; worst deviation %.4f mm"
                  % (before, after, TOPS_TOL_MM, len(text.encode()), len(gzip.compress(text.encode(), 9)),
                     tops_deviation(glyphs)))
    for name in top_sets():
        glyphs = load_set(name)
        if glyphs is None:
            print("face_web: out/glyphs/tops/%s isn't built (run just art); keeping %s"
                  % (name, os.path.relpath(set_sheet(name), ROOT)))
            continue
        text = tops_sheet(glyphs)
        write(set_sheet(name), text)
        if report:
            print("  tops-%s: %d bytes, %d gzipped; worst deviation %.4f mm" % (
                name, len(text.encode()), len(gzip.compress(text.encode(), 9)), tops_deviation(glyphs)))
    forms = load_forms()
    if forms is None:
        print("face_web: out/glyphs/forms.json isn't built (run just art); keeping %s"
              % os.path.relpath(FORMS_SHEET, ROOT))
    else:
        text = forms_sheet(forms)
        write(FORMS_SHEET, text)
        if report:
            print("  forms: %d bytes, %d gzipped" % (len(text.encode()), len(gzip.compress(text.encode(), 9))))
    return 0


if __name__ == "__main__":
    sys.exit(main())

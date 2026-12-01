"""The printed board face, for the website: out/board/face.json (src/boardface.py) -> docs/data/board-face.svg.

    python3 -I src/face_web.py          (after `just art`; `just i18n` runs it, and keeps the sheet when face.json
                                         isn't built, as on a machine without the art pipeline)

One SVG sheet that every 2D board on the site draws from (docs/js/try-moves.js grid(), by <use>), so the board on a
page is the board that prints. A group per part of the face, each in its own filament slot's colour on the page:
  field                          the brown field of each half (slot 2)
  lines                          the grid as printed: frame, palace diagonals, the cells' rounded corners (slot 3)
  river, palace, numbers, talk   the face's inscriptions (slot 3), each a feature the studio can leave out, by the
                                 studio's own ids (data/studio.json features, "where": "face")
Each group holds one path per half (class a, b): the print's own outlines in the board's play frame (y up, the fold
line at y = 0) in hundredths of a millimetre, simplified to within TOL_MM and rounded to the hundredth. The sheet
records a hash of the parts it was made from; tests/test_face_web.py rebuilds it from face.json and fails when the
committed sheet differs (the CAD build can't run where the site is built, so the sheet is checked in).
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
TOL_MM = 0.02  # with rounding, under 0.1 px on the largest board the site draws (918 px tall, 3.7 px a mm)
UNIT = 100  # the sheet's units a millimetre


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


def rings(face, part, half):
    """Every ring (outlines and holes) of a part's half, as lists of (x, y) mm without the repeated last point."""
    for poly in face["%s_%s" % (part, half)]:
        assert poly["type"] == "Polygon", poly["type"]
        for ring in poly["coordinates"]:
            yield [tuple(p) for p in ring[:-1]]


def snap(v):
    """A coordinate to the nearest hundredth of a millimetre, a half always up: the text sits on a 1/80 mm grid, so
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


def source_hash(face):
    """The hash of the parts the sheet is made from, as face.json has them."""
    h = hashlib.sha256()
    for part in PARTS:
        for half in "ab":
            h.update(json.dumps(face["%s_%s" % (part, half)], separators=(",", ":"), sort_keys=True).encode())
    return h.hexdigest()


def sheet(face, tol=TOL_MM):
    """The sheet's text."""
    groups = []
    for part in PARTS:
        paths = "".join('<path class="%s" fill-rule="evenodd" d="%s"/>' % (half, path(grid_ring(r, tol) for r in
                                                                                       rings(face, part, half)))
                        for half in "ab")
        groups.append('<g id="%s">%s</g>' % (part, paths))
    return ('<svg xmlns="http://www.w3.org/2000/svg" data-source="sha256:%s" data-tolerance-mm="%s" '
            'data-unit-mm="%s">\n'
            "<!-- The printed board face, generated by src/face_web.py from out/board/face.json: never edit by hand. "
            "Hundredths of a millimetre, y up, the fold line at y = 0. -->\n<defs>\n%s\n</defs>\n</svg>\n"
            % (source_hash(face), tol, 1 / UNIT, "\n".join(groups)))


def parse(text):
    """A sheet's outlines: {(part, half): [rings of (x, y) in the sheet's units]}."""
    out = {}
    for part, body in re.findall(r'<g id="([a-z]+)">(.*?)</g>', text):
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


def difference(a, b):
    """How far apart two sheets' outlines are, in mm: the largest distance from a vertex of either to the other's
    outline of the same ring (inf when their parts or rings don't pair up). Two sheets made from the same face on
    different machines differ only in which of several equal vertices the simplification keeps."""
    pa, pb = parse(a), parse(b)
    if pa.keys() != pb.keys() or any(len(pa[k]) != len(pb[k]) for k in pa):
        return math.inf
    worst = 0.0
    for k in pa:
        for ra, rb in zip(pa[k], pb[k]):
            if ra == rb:
                continue
            for p in ra:
                worst = max(worst, _to_outline(p, rb))
            for p in rb:
                worst = max(worst, _to_outline(p, ra))
    return worst / UNIT


def deviation(face, tol=TOL_MM):
    """The largest distance, in mm, from any vertex of the print's outlines to the sheet's outline of its ring."""
    worst = 0.0
    for part in PARTS:
        for half in "ab":
            for r in rings(face, part, half):
                s = [(x / UNIT, y / UNIT) for x, y in grid_ring(r, tol)]
                segs = list(zip(s, s[1:] + s[:1]))
                for px, py in r:
                    best = math.inf
                    for (ax, ay), (bx, by) in segs:
                        dx, dy = bx - ax, by - ay
                        k = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy or 1)))
                        best = min(best, math.hypot(px - ax - k * dx, py - ay - k * dy))
                    worst = max(worst, best)
    return worst


def main():
    if not os.path.exists(SOURCE):
        print("face_web: %s isn't built (just art); keeping %s" % (os.path.relpath(SOURCE, ROOT),
                                                                   os.path.relpath(SHEET, ROOT)))
        return 0
    face = json.load(open(SOURCE, encoding="utf-8"))
    if missing(face):
        print("face_web: %s predates %s (run just art); keeping %s"
              % (os.path.relpath(SOURCE, ROOT), ", ".join(missing(face)), os.path.relpath(SHEET, ROOT)))
        return 0
    text = sheet(face)
    old = open(SHEET, encoding="utf-8").read() if os.path.exists(SHEET) else None
    if text != old:
        with open(SHEET, "w", encoding="utf-8") as fh:
            fh.write(text)
    if "--report" in sys.argv:
        before = sum(len(r) for p in PARTS for h in "ab" for r in rings(face, p, h))
        after = sum(len(grid_ring(r, TOL_MM)) for p in PARTS for h in "ab" for r in rings(face, p, h))
        import gzip
        print("face_web: %d vertices -> %d at %.3f mm; %d bytes, %d gzipped; worst deviation %.4f mm"
              % (before, after, TOL_MM, len(text.encode()), len(gzip.compress(text.encode(), 9)), deviation(face)))
    print("face_web: %s %s" % (os.path.relpath(SHEET, ROOT), "written" if text != old else "unchanged"))
    return 0


if __name__ == "__main__":
    sys.exit(main())

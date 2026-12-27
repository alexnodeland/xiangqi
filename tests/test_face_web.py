"""docs/data/board-face.svg, the printed board face every 2D board on the site draws (src/face_web.py). It is made from
out/board/face.json, which the site's build can't make, so it is checked in and held to face.json wherever the art
pipeline has run (CI runs it; skipped where it hasn't)."""

import gzip
import hashlib
import importlib.util
import json
import math
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("face_web", ROOT / "src" / "face_web.py")
fw = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(fw)
SHEET = (ROOT / "docs" / "data" / "board-face.svg").read_text(encoding="utf-8")
# the board's colored face layer, as src/board.py makes it: every face part is its outline through this depth
INLAY = float(re.search(r"^INLAY = ([\d.]+)", (ROOT / "src" / "board.py").read_text(encoding="utf-8"), re.M).group(1))
SOURCE = ROOT / "out" / "board" / "face.json"


def face():
    if not SOURCE.exists():
        pytest.skip("out/board/face.json not built")
    f = json.loads(SOURCE.read_text(encoding="utf-8"))
    if fw.missing(f):
        pytest.skip("out/board/face.json predates %s: run `just art`" % ", ".join(fw.missing(f)))
    return f


def test_sheet_is_the_built_face():
    """The committed sheet is the one face.json makes: a stale sheet (the face changed, `just i18n` not run) fails."""
    f = face()
    fresh = fw.sheet(f)
    recorded = re.search(r'data-source="sha256:([0-9a-f]{64})"', SHEET).group(1)
    if recorded == fw.source_hash(f):
        assert fresh == SHEET, "the same face made a different sheet: run `just i18n`"
    else:
        # face.json was rebuilt (as CI does, on other hardware): its floats' last bits differ, which can change which of
        # several equal vertices the simplification keeps (up to 0.03 mm apart), but not the face
        gap, where = fw.difference(fresh, SHEET, explain=True)
        why = "out/board/face.json changed since the sheet was made (%.3f mm at %s): run `just i18n`"
        assert gap <= 0.05, why % (gap, where)


def test_sheet_is_faithful_and_small():
    """Within a few hundredths of a millimeter of the print (well under a pixel on the largest board the site draws),
    and light enough for a phone."""
    f = face()
    assert fw.deviation(f) <= fw.TOL_MM + 0.0072  # the tolerance, and rounding to the hundredth (half of its diagonal)
    assert len(gzip.compress(SHEET.encode("utf-8"), 9)) < 150_000


def test_sheet_parts_are_the_studios():
    """Every part is one the studio prints, in the slot the page colors it by: the field in slot 2, the lines and the
    inscriptions in slot 3, and the inscriptions are exactly the features the studio can leave off the face."""
    studio = json.loads((ROOT / "data" / "studio.json").read_text(encoding="utf-8"))
    ids = re.findall(r'<g id="([a-z]+)">', SHEET)
    assert ids == fw.PARTS
    assert sorted(set(ids) - {"field", "lines"}) == sorted(f["id"] for f in studio["features"] if f["where"] == "face")
    for part in ids:
        for half in "AB":
            assert "board-%s-%s" % (part, half) in studio["slots"]["board"]["2" if part == "field" else "3"], part
    # try-moves.js draws them all, from this sheet, by its hash as served
    tm = (ROOT / "docs" / "js" / "try-moves.js").read_text(encoding="utf-8")
    assert json.loads(re.search(r"export const FACE = (\[[^\]]*\]);", tm).group(1)) == fw.PARTS[1:]
    own = hashlib.sha256(SHEET.encode("utf-8")).hexdigest()[:10]
    assert "data/board-face.svg?v=%s`" % own in tm, "run `just i18n`"


@pytest.mark.parametrize("script", fw.SCRIPTS)
def test_script_sheets_are_the_built_face(script):
    """Each script's sheet (the board's words in Simplified Mandarin, Traditional Mandarin, Traditional Cantonese) is
    the one face.json's `scripts` makes, as the released face's is, and try-moves.js names it by its hash as served."""
    f = face()
    if "scripts" not in f:
        pytest.skip("out/board/face.json predates the scripts: run `just art`")
    sheet = (ROOT / "docs" / "data" / ("board-face-%s.svg" % script)).read_text(encoding="utf-8")
    fresh = fw.sheet(fw.script_face(f, script), parts=fw.WORDS)
    recorded = re.search(r'data-source="sha256:([0-9a-f]{64})"', sheet).group(1)
    if recorded == fw.source_hash(fw.script_face(f, script), fw.WORDS):
        assert fresh == sheet, "the same face made a different sheet: run `just i18n`"
    else:
        gap, where = fw.difference(fresh, sheet, explain=True)
        assert gap <= 0.05, "out/board/face.json changed since %s's sheet was made (%.3f mm at %s): run `just i18n`" % (
            script, gap, where)
    assert re.findall(r'<g id="([a-z]+)">', sheet) == fw.WORDS
    tm = (ROOT / "docs" / "js" / "try-moves.js").read_text(encoding="utf-8")
    own = hashlib.sha256(sheet.encode("utf-8")).hexdigest()[:10]
    assert "data/board-face-%s.svg?v=%s`" % (script, own) in tm, "run `just i18n`"


@pytest.mark.parametrize("script", fw.SCRIPTS)
def test_script_meshes_are_the_built_face(script):
    """Each script's print meshes (docs/models/script/, src/board_scripts.py) are of face.json's own outlines: each
    word part's volume is its outline's area through the face layer (INLAY), and each half's field is the layer less
    every part on it, so a face changed without `just board-scripts` fails here, before the 3D boards and the files
    drift from the 2D ones."""
    f = face()
    if "scripts" not in f:
        pytest.skip("out/board/face.json predates the scripts: run `just art`")

    def area(polys):
        def ring(r):
            return abs(sum(ax * by - bx * ay for (ax, ay), (bx, by) in zip(r, r[1:] + r[:1]))) / 2
        return sum(ring(p["coordinates"][0]) - sum(ring(h) for h in p["coordinates"][1:]) for p in polys)
    data = json.loads((ROOT / "docs" / "models" / "script" / ("%s-board.json" % script)).read_text(encoding="utf-8"))
    words = fw.script_face(f, script)
    for part in fw.WORDS:
        for half in "ab":
            want = area(words["%s_%s" % (part, half)]) * INLAY
            got = data["parts"]["%s %s" % (part, half.upper())]["volume_mm3"]
            assert abs(got - want) < 0.01 * want + 0.2, "%s %s %s: %.2f mm3 shipped, %.2f in face.json: run `just " \
                "board-scripts`" % (script, part, half, got, want)
    for half in "ab":
        layer = 210.0 * (115.5 - 0.2) * INLAY
        rest = (sum(area(f["%s_%s" % (p, half)]) for p in ("lines", "numbers")) + sum(
            area(words["%s_%s" % (p, half)]) for p in fw.WORDS)) * INLAY
        got = data["parts"]["field %s" % half.upper()]["volume_mm3"]
        assert abs(got - (layer - rest)) < 2.0, "%s field %s: %.1f mm3, %.1f expected" % (
            script, half, got, layer - rest)


TOPS = (ROOT / "docs" / "data" / "tops.svg").read_text(encoding="utf-8")


def glyphs():
    g = fw.load_glyphs()
    if g is None:
        pytest.skip("out/glyphs not built")
    return g


def test_tops_are_the_built_glyphs():
    """docs/data/tops.svg is the one out/glyphs makes, every piece's glyph as inlaid (a stale sheet fails)."""
    g = glyphs()
    fresh = fw.tops_sheet(g)
    if re.search(r'data-source="sha256:([0-9a-f]{64})"', TOPS).group(1) == fw.tops_hash(g):
        assert fresh == TOPS, "the same glyphs made a different sheet: run `just i18n`"
    else:  # rebuilt on other hardware: the same glyphs, up to which of several equal vertices is kept (twelve runs with
        # every coordinate nudged a few ulps: at most 0.019 mm apart; a glyph moved 0.05 mm fails)
        gap = fw.difference(fresh, TOPS)
        assert gap <= 0.035, "out/glyphs changed since the tops' sheet was made (%.3f mm): run `just i18n`" % gap
    assert fw.tops_deviation(g) <= fw.TOPS_TOL_MM + 0.0072
    assert len(gzip.compress(TOPS.encode("utf-8"), 9)) < 30_000


def test_tops_sheet_holds_every_top():
    assert re.findall(r'<g id="([a-z-]+)">', TOPS) == fw.TOPS
    piece = (ROOT / "docs" / "js" / "piece.js").read_text(encoding="utf-8")
    own = hashlib.sha256(TOPS.encode("utf-8")).hexdigest()[:10]
    assert "data/tops.svg?v=%s`" % own in piece, "run `just i18n`"


@pytest.mark.parametrize("name", fw.top_sets())
def test_set_sheets_are_the_built_glyphs(name):
    """Each of the studio's other sets of tops (src/glyphs.py TOP_SETS) has its sheet, docs/data/tops-<set>.svg, made
    as tops.svg is from out/glyphs/tops/<set> (a stale one fails; rebuilt on other hardware, the same tolerance), with
    every top, small, and named by js/piece.js by its hash as served."""
    text = Path(fw.set_sheet(name)).read_text(encoding="utf-8")
    assert re.findall(r'<g id="([a-z-]+)">', text) == fw.TOPS
    assert len(gzip.compress(text.encode("utf-8"), 9)) < 30_000
    piece = (ROOT / "docs" / "js" / "piece.js").read_text(encoding="utf-8")
    own = hashlib.sha256(text.encode("utf-8")).hexdigest()[:10]
    assert "data/tops-%s.svg?v=%s`" % (name, own) in piece, "run `just i18n`"
    g = fw.load_set(name)
    if g is None:
        pytest.skip("out/glyphs/tops/%s not built" % name)
    fresh = fw.tops_sheet(g)
    if re.search(r'data-source="sha256:([0-9a-f]{64})"', text).group(1) == fw.tops_hash(g):
        assert fresh == text, "the same glyphs made a different sheet: run `just i18n`"
    else:
        gap = fw.difference(fresh, text)
        assert gap <= 0.035, "out/glyphs/tops/%s changed since its sheet was made (%.3f mm)" % (name, gap)


FORMS = (ROOT / "docs" / "data" / "forms.svg").read_text(encoding="utf-8")


def built_forms():
    f = fw.load_forms()
    if f is None:
        pytest.skip("out/glyphs/forms.json not built")
    return f


def path_box(d):
    """The box (x0, y0, x1, y1) of a sheet path: subpaths of a point and relative steps."""
    xs, ys = [], []
    for sub in re.findall(r"M[^M]*", d):
        head, _, steps = sub[1:].rstrip("z").partition("l")
        x, y = map(int, re.findall(r"-?\d+", head))
        xs.append(x)
        ys.append(y)
        nums = list(map(int, re.findall(r"-?\d+", steps)))
        for dx, dy in zip(nums[::2], nums[1::2]):
            x, y = x + dx, y + dy
            xs.append(x)
            ys.append(y)
    return min(xs), min(ys), max(xs), max(ys)


def test_forms_are_the_built_forms():
    """docs/data/forms.svg is the one out/glyphs/forms.json makes (src/forms.py, from the tracings in ref/glyphs and the
    kaishu's font): a stale sheet fails. Rebuilt elsewhere (CI, with other versions of the raster libraries), a form's
    outline may move by a unit or two of its 2000: the same forms, each within a few units of the same box, with the
    same number of strokes give or take two, pass."""
    f = built_forms()
    fresh = fw.forms_sheet(f)
    if re.search(r'data-source="sha256:([0-9a-f]{64})"', FORMS).group(1) == fw.forms_hash(f):
        assert fresh == FORMS, "the same forms made a different sheet: run `just i18n`"
        return
    a, b = fw.forms_ids(fresh), fw.forms_ids(FORMS)
    assert a.keys() == b.keys(), "out/glyphs/forms.json changed since the sheet was made: run `just i18n`"
    for k in a:
        if k.endswith("-strokes"):
            n, m = a[k].count('class="r"'), b[k].count('class="r"')
            assert abs(n - m) <= 2, (k, n, m)
        else:
            da, db = (re.search(r' d="([^"]*)"', x).group(1) for x in (a[k], b[k]))
            gap = max(abs(p - q) for p, q in zip(path_box(da), path_box(db)))
            assert gap <= 6, "%s moved %d units since the sheet was made: run `just i18n`" % (k, gap)


def test_forms_are_traced_and_attested():
    """Every ancient form on the sheet is a public-domain tracing ref/glyphs/SOURCES.md records, and the hero's are 象
    as oracle bone, bronze and seal; the kaishu is the site's own font, its one glyph kept with its license."""
    rows = (ROOT / "ref" / "glyphs" / "SOURCES.md").read_text(encoding="utf-8").splitlines()
    found = re.findall(r'<path id="f-([a-z-]+)" data-char="(.)" data-script="([a-z]+)" data-use="([a-z]+)"', FORMS)
    assert found
    for fid, char, script, _use in found:
        start = "| %s-%s.svg | https://commons.wikimedia.org/" % (char, script)
        row = next((r for r in rows if r.startswith(start)), "")
        assert "| Public domain |" in row, (fid, char, script)
    lineage = sorted((c, s) for _, c, s, u in found if u == "lineage")
    assert lineage == [("象", "bronze"), ("象", "oracle"), ("象", "seal")]
    assert (ROOT / "fonts" / "LXGWWenKaiTC-Regular-xiang.ttf").exists()
    assert "SIL Open Font License" in (ROOT / "fonts" / "LICENSE-LXGW-WenKai-TC.txt").read_text(encoding="utf-8")
    for fid in ("xiang-oracle", "xiang-bronze", "xiang-seal", "xiang-kai"):
        assert re.search(r'<g id="f-%s-strokes">(<path (class="r"( data-n="[^"]+")?|data-w="\d+") d="[^"]+"/>)+</g>'
                         % fid, FORMS), fid


def test_the_home_page_draws_the_sheet():
    """The landing page carries, inline, exactly the forms it draws (src/i18n.py with_forms, from this sheet), sets the
    kaishu where src/forms.py measured it, and writes each form in by its own strokes."""
    import importlib.util as iu
    spec = iu.spec_from_file_location("i18n_mod", ROOT / "src" / "i18n.py")
    i18n = iu.module_from_spec(spec)
    spec.loader.exec_module(i18n)
    kai = re.search(r'data-kai="(-?\d+) (\d+) (\d+)"', FORMS).groups()
    for page in ("index.html", "zh-hant/index.html", "zh-hans/index.html", "yue/index.html"):
        html = (ROOT / "docs" / page).read_text(encoding="utf-8")
        if page == "index.html":
            assert i18n.with_forms(html) == html, "the page's forms are not the sheet's: run `just i18n`"
        art = re.search(r'<svg class="lin-art"[^>]*>(.*?)</svg>', html, re.S).group(1)
        assert re.findall(r'href="#f-([a-z-]+)"', art) == ["xiang-oracle", "xiang-bronze", "xiang-seal"], page
        text = re.search(r'<text class="lf kai"[^>]*>', art).group(0)  # (the Chinese pages' attributes come sorted)
        at = tuple(re.search(r' %s="(-?\d+)"' % a, text).group(1) for a in ("x", "y", "font-size"))
        assert at == kai, (page, at, kai)
        drawn = re.search(r'data-strokes="([^"]*)"', html).group(1).split()
        assert drawn == ["xiang-oracle", "xiang-bronze", "xiang-seal", "xiang-kai"], page
        for f in drawn:
            assert 'id="f-%s-strokes"' % f in html, (page, f)


# --- the writing (src/strokes.py): every form written stroke by stroke, each stroke a median, its own region of the ink
# and a pen; held here on the sheet the pages draw, so a stroke can never again be a stub of skeleton revealed by a pen
# as wide as the widest blob (the nubs Alex saw, 2026-12-02)

def subpaths(d):
    """A sheet path's subpaths as lists of absolute points (M x y, then relative steps; z or not)."""
    out = []
    for sub in re.findall(r"M[^M]*", d):
        head, _, steps = sub[1:].rstrip("z").partition("l")
        x, y = map(int, re.findall(r"-?\d+", head))
        pts = [(x, y)]
        nums = list(map(int, re.findall(r"-?\d+", steps)))
        for dx, dy in zip(nums[::2], nums[1::2]):
            x, y = x + dx, y + dy
            pts.append((x, y))
        out.append(pts)
    return out


def strokes_of(fid, sheet=FORMS):
    """A form's strokes on the sheet, in order: (name, region rings, pen pieces [(width, points)])."""
    g = re.search(r'<g id="f-%s-strokes">(.*?)</g>' % fid, sheet).group(1)
    out = []
    for m in re.finditer(r'<path (?:class="r"(?: data-n="([^"]+)")?|data-w="(\d+)") d="([^"]+)"/>', g):
        if m.group(2) is None:
            out.append((m.group(1), subpaths(m.group(3)), []))
        else:
            out[-1][2].append((int(m.group(2)), subpaths(m.group(3))[0]))
    return out


def crossings(rings, y):
    """Where the horizontal line at y crosses rings (even-odd: ink between alternate pairs)."""
    xs = []
    for r in rings:
        for (ax, ay), (bx, by) in zip(r, r[1:] + r[:1]):
            if (ay <= y < by) or (by <= y < ay):
                xs.append(ax + (y - ay) * (bx - ax) / (by - ay))
    return sorted(xs)


def inside(rings, pt):
    x, y = pt
    return sum(1 for c in crossings(rings, y + 0.5) if c < x) % 2 == 1


def length(pts):
    return sum(((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** 0.5 for a, b in zip(pts, pts[1:]))


def forms_constant(name):
    import ast
    tree = ast.parse((ROOT / "src" / "forms.py").read_text(encoding="utf-8"))
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(getattr(t, "id", None) == name for t in node.targets):
            return ast.literal_eval(node.value)
    raise KeyError(name)


WRITTEN = sorted(re.findall(r'<g id="f-([a-z-]+)-strokes">', FORMS))
KAI_NAMES = ["撇", "橫撇", "豎", "橫折", "豎", "橫", "撇", "彎鉤", "撇", "撇", "撇", "捺"]


def test_the_kaishu_is_written_in_its_standard_order():
    """象 in kaishu has its 12 strokes in Hong Kong's standard order (the EDB's 香港小學學習字詞表, which Taiwan's MOE
    agrees with; src/forms.py records both), each named, each written in its own direction: a 撇 down to the left,
    a 橫 to the right, a 豎 down, the 橫撇 and the 橫折 along their 橫 first, the 彎鉤 down to its hook, the 捺 down
    to the right."""
    src = (ROOT / "src" / "forms.py").read_text(encoding="utf-8")
    assert "edbchinese.hk" in src and "stroke-order.learningweb.moe.edu.tw" in src
    assert forms_constant("KAI_STROKES") == KAI_NAMES
    strokes = strokes_of("xiang-kai")
    assert [n for n, _, _ in strokes] == KAI_NAMES
    for k, (name, _, pens) in enumerate(strokes, 1):
        pts = [p for _, line in pens for p in line]
        (x0, y0), (x1, y1) = pts[0], pts[-1]
        first = next(p for p in pts if abs(p[0] - x0) + abs(p[1] - y0) > 60)
        if name == "撇":
            assert x1 < x0 and y1 > y0, (k, name)
        elif name == "橫":
            assert x1 - x0 > 3 * abs(y1 - y0), (k, name)
        elif name == "豎":
            assert y1 - y0 > 2 * abs(x1 - x0), (k, name)
        elif name in ("橫撇", "橫折"):
            assert first[0] - x0 > 2 * abs(first[1] - y0) and y1 > y0, (k, name)
        elif name == "彎鉤":
            low = max(pts, key=lambda p: p[1])
            assert low[1] > y0 + 600 and x1 < low[0] - 100, (k, name)
        elif name == "捺":
            assert x1 > x0 and y1 > y0, (k, name)


@pytest.mark.parametrize("fid", WRITTEN)
def test_each_stroke_starts_and_ends_in_its_own_region(fid):
    """Every stroke's median (its pen, piece after piece) starts and ends inside its own region, so its first and last
    moments write that stroke and nothing else; and the pieces run on from each other."""
    strokes = strokes_of(fid)
    assert strokes
    for k, (_, rings, pens) in enumerate(strokes, 1):
        assert pens, (fid, k)
        assert inside(rings, pens[0][1][0]) and inside(rings, pens[-1][1][-1]), (fid, k)
        for (_, a), (_, b) in zip(pens, pens[1:]):
            assert abs(a[-1][0] - b[0][0]) + abs(a[-1][1] - b[0][1]) <= 2, (fid, k)


@pytest.mark.parametrize("fid", [f for f in WRITTEN if f != "xiang-kai"])
def test_the_regions_cover_the_ink(fid):
    """The strokes' regions, as the page clips them, cover the form's whole outline: written stroke by stroke, the form
    ends exactly on itself, with nothing left to appear when the writing's mask comes off (sampled every 5 units)."""
    outline = subpaths(re.search(r'<path id="f-%s"[^>]* d="([^"]+)"' % fid, FORMS).group(1))
    regions = [rings for _, rings, _ in strokes_of(fid)]
    ys = [y for r in outline for _, y in r]
    missed = total = 0
    for y in range(min(ys) + 2, max(ys) - 1, 5):
        ink = crossings(outline, y + 0.5)
        spans = [crossings(r, y + 0.5) for r in regions]
        for a, b in zip(ink[::2], ink[1::2]):
            for x in range(int(a) + 2, int(b) - 1, 5):
                total += 1
                if not any(sum(1 for c in s if c < x) % 2 for s in spans):
                    missed += 1
    assert total > 200 and missed <= 0.001 * total, (fid, missed, total)


def test_the_kaishus_regions_cover_its_ink():
    """The kaishu's regions cover the font's glyph as forms.py rasterized it (its outline in out/glyphs/forms.json)."""
    f = built_forms()["forms"]["xiang-kai"]
    outline = [[(round(x), round(y)) for x, y in ring[:-1]] for poly in f["ink"] for ring in poly["coordinates"]]
    regions = [rings for _, rings, _ in strokes_of("xiang-kai")]
    ys = [y for r in outline for _, y in r]
    missed = total = 0
    for y in range(min(ys) + 2, max(ys) - 1, 5):
        ink = crossings(outline, y + 0.5)
        spans = [crossings(r, y + 0.5) for r in regions]
        for a, b in zip(ink[::2], ink[1::2]):
            for x in range(int(a) + 2, int(b) - 1, 5):
                total += 1
                if not any(sum(1 for c in s if c < x) % 2 for s in spans):
                    missed += 1
    assert total > 1000 and missed <= 0.001 * total, (missed, total)


@pytest.mark.parametrize("fid", [f for f in WRITTEN if f != "xiang-kai"])
def test_no_ancient_stroke_is_a_stub(fid):
    """No stroke of an ancient form is shorter than STUB_FLOOR of the form's longer side: a line carries through its
    junctions, and a short end that splays off it is that line's end, not a stroke of its own."""
    floor = forms_constant("STUB_FLOOR")
    outline = subpaths(re.search(r'<path id="f-%s"[^>]* d="([^"]+)"' % fid, FORMS).group(1))
    xs, ys = [x for r in outline for x, _ in r], [y for r in outline for _, y in r]
    size = max(max(xs) - min(xs), max(ys) - min(ys))
    for k, (_, _, pens) in enumerate(strokes_of(fid), 1):
        assert sum(length(line) for _, line in pens) >= floor * size, (fid, k)


def test_the_pages_write_by_strokes():
    """The hero and the well floor (js/charcard.js) build one pen per stroke from the sheet's groups: the region as a
    clip and as the whole stroke once written, the pieces as round-capped lines along the median, each measured from
    its own path data."""
    home = (ROOT / "docs" / "index.html").read_text(encoding="utf-8")
    card = (ROOT / "docs" / "js" / "charcard.js").read_text(encoding="utf-8")
    for js in (home, card):
        assert "-strokes" in js and '"clip-path"' in js and '"stroke-linecap": "round"' in js
        assert 'classList.contains("r")' in js and "dataset.w" in js
        assert "-lines" not in re.sub(r"ld-lines", "", js)
        # a pen piece is measured from its own path data, never by laying out a path that isn't drawn (Firefox)
        assert "lenOf(q.getAttribute(\"d\"))" in js and "getTotalLength" not in js


def test_difference_ignores_order_and_specks_but_not_changes():
    """Sheets built on two machines may order rings differently and gain or lose a speck of the raster; neither is a
    change of the face. A moved outline, a missing ring of real size or a missing part is."""
    sq = lambda x, y, s: "M%d %dl%d 0 0 %d %d 0z" % (x, y, s, s, -s)
    path = '<g id="%s"><path class="a" fill-rule="evenodd" d="%s"/></g>'
    sheet = lambda *rings, part="board": path % (part, "".join(rings))
    a = sheet(sq(0, 0, 1000), sq(2000, 0, 500))
    assert fw.difference(a, sheet(sq(2000, 0, 500), sq(0, 0, 1000))) == 0  # the same rings, in another order
    assert fw.difference(a, sheet(sq(0, 0, 1000), sq(2000, 0, 500), sq(5000, 5000, 10))) == 0  # plus a 0.01 mm² speck
    # an outline 0.03 mm out (its corner 0.042): within tolerance
    assert fw.difference(a, sheet(sq(0, 0, 1000), sq(2000, 0, 503))) <= 0.05
    assert fw.difference(a, sheet(sq(0, 0, 1000), sq(2000, 0, 520))) > 0.05  # 0.2 mm out: a change
    assert fw.difference(a, sheet(sq(0, 0, 1000))) == math.inf  # a 25 mm² ring gone
    assert fw.difference(a, sheet(sq(0, 0, 1000), sq(2000, 0, 500), part="lines")) == math.inf  # another part

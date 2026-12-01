"""docs/data/board-face.svg, the printed board face every 2D board on the site draws (src/face_web.py). It is made from
out/board/face.json, which the site's build can't make, so it is checked in and held to face.json wherever the art
pipeline has run (CI runs it; skipped where it hasn't)."""

import gzip
import hashlib
import importlib.util
import json
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("face_web", ROOT / "src" / "face_web.py")
fw = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(fw)
SHEET = (ROOT / "docs" / "data" / "board-face.svg").read_text(encoding="utf-8")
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
        gap = fw.difference(fresh, SHEET)
        assert gap <= 0.05, "out/board/face.json changed since the sheet was made (%.3f mm): run `just i18n`" % gap


def test_sheet_is_faithful_and_small():
    """Within a few hundredths of a millimetre of the print (well under a pixel on the largest board the site draws),
    and light enough for a phone."""
    f = face()
    assert fw.deviation(f) <= fw.TOL_MM + 0.0072  # the tolerance, and rounding to the hundredth (half of its diagonal)
    assert len(gzip.compress(SHEET.encode("utf-8"), 9)) < 150_000


def test_sheet_parts_are_the_studios():
    """Every part is one the studio prints, in the slot the page colours it by: the field in slot 2, the lines and the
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
    same number of stroke lines give or take two, pass."""
    f = built_forms()
    fresh = fw.forms_sheet(f)
    if re.search(r'data-source="sha256:([0-9a-f]{64})"', FORMS).group(1) == fw.forms_hash(f):
        assert fresh == FORMS, "the same forms made a different sheet: run `just i18n`"
        return
    a, b = fw.forms_ids(fresh), fw.forms_ids(FORMS)
    assert a.keys() == b.keys(), "out/glyphs/forms.json changed since the sheet was made: run `just i18n`"
    for k in a:
        if k.endswith("-lines"):
            n, m = a[k].count("<path"), b[k].count("<path")
            assert abs(n - m) <= 2, (k, n, m)
        else:
            da, db = (re.search(r' d="([^"]*)"', x).group(1) for x in (a[k], b[k]))
            gap = max(abs(p - q) for p, q in zip(path_box(da), path_box(db)))
            assert gap <= 6, "%s moved %d units since the sheet was made: run `just i18n`" % (k, gap)


def test_forms_are_traced_and_attested():
    """Every ancient form on the sheet is a public-domain tracing ref/glyphs/SOURCES.md records, and the hero's are 象
    as oracle bone, bronze and seal; the kaishu is the site's own font, its one glyph kept with its licence."""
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
        assert re.search(r'<g id="f-%s-lines" data-reveal="\d+">(<path d="[^"]+"/>)+</g>' % fid, FORMS), fid


def test_the_home_page_draws_the_sheet():
    """The landing page carries, inline, exactly the forms it draws (src/i18n.py with_forms, from this sheet), sets the
    kaishu where src/forms.py measured it, and writes each form in along its own stroke lines."""
    import importlib.util as iu
    spec = iu.spec_from_file_location("i18n_mod", ROOT / "src" / "i18n.py")
    i18n = iu.module_from_spec(spec)
    spec.loader.exec_module(i18n)
    kai = re.search(r'data-kai="(-?\d+) (\d+) (\d+)"', FORMS).groups()
    for page in ("index.html", "zh-hant/index.html", "zh-hans/index.html"):
        html = (ROOT / "docs" / page).read_text(encoding="utf-8")
        if page == "index.html":
            assert i18n.with_forms(html) == html, "the page's forms are not the sheet's: run `just i18n`"
        art = re.search(r'<svg class="lin-art"[^>]*>(.*?)</svg>', html, re.S).group(1)
        assert re.findall(r'href="#f-([a-z-]+)"', art) == ["xiang-oracle", "xiang-bronze", "xiang-seal"], page
        text = re.search(r'<text class="lf kai"[^>]*>', art).group(0)  # (the Chinese pages' attributes come sorted)
        at = tuple(re.search(r' %s="(-?\d+)"' % a, text).group(1) for a in ("x", "y", "font-size"))
        assert at == kai, (page, at, kai)
        lines = re.search(r'data-lines="([^"]*)"', html).group(1).split()
        assert lines == ["xiang-oracle", "xiang-bronze", "xiang-seal", "xiang-kai"], page
        for f in lines:
            assert 'id="f-%s-lines"' % f in html, (page, f)

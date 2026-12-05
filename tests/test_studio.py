"""The model studio (docs/studio.html): its themes are real Bambu colors that print and read clearly, and its
checkboxes and color slots name the meshes the web models actually have."""

import json
import re
import struct
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
STUDIO = json.loads((ROOT / "data" / "studio.json").read_text(encoding="utf-8"))
CATALOGUE = json.loads((ROOT / "data" / "bambu-pla.json").read_text(encoding="utf-8"))
BY_CODE = {c["code"]: c for c in CATALOGUE["colours"]}
GROUPS = ("board", "red", "black")
SIDES = ("red", "black")
KINDS = ("general", "advisor", "elephant", "chariot", "horse", "canon", "soldier")

# the web models' meshes, named after the print STLs (render/export_glb.py)
PIECE_PARTS = ("body", "text", "disc", "glyph", "bottom")
BOARD_MESHES = {"board-lineage", "board-guide"} | {"board-%s-%s" % (f, h) for h in "AB" for f in
                                                   ("body", "field", "lines", "numbers", "talk", "river", "palace")}
FACE_TEXT = ("numbers", "talk", "river", "palace")  # split out of the old board-text-A/B mesh


def expand(name):
    return [name.replace("{side}", s).replace("{kind}", k) for s in SIDES for k in KINDS] if "{" in name else [name]


def scheme(model):
    if model == "board":
        return BOARD_MESHES
    return {"%s-%s-%s" % (s, k, p) for s in SIDES for k in KINDS for p in PIECE_PARTS}


def test_catalogue_codes_are_unique():
    """A color is named by its product code: several share a hex (Jade White and Ivory White are both #FFFFFF)."""
    codes = [c["code"] for c in CATALOGUE["colours"]]
    assert len(codes) == len(set(codes))
    assert all(re.fullmatch(r"\d{5}", c) for c in codes)
    assert {c["line"] for c in CATALOGUE["colours"]} == set(CATALOGUE["lines"])


@pytest.mark.parametrize("theme", STUDIO["themes"], ids=lambda t: t["id"])
def test_theme_uses_only_catalogue_colours(theme):
    assert theme["name"] and theme["name_zh"], theme["id"]
    for g in GROUPS:
        assert len(theme[g]) == 3, (theme["id"], g)
        unknown = [c for c in theme[g] if c not in BY_CODE]
        assert not unknown, "%s %s: not in data/bambu-pla.json: %s" % (theme["id"], g, unknown)


@pytest.mark.parametrize("theme", STUDIO["themes"], ids=lambda t: t["id"])
def test_theme_pieces_print_with_a_fine_nozzle(theme):
    """The pieces print with a 0.2 mm nozzle: no theme puts a line without a 0.2 mm profile on them."""
    for side in SIDES:
        coarse = [BY_CODE[c]["en"] + " (" + BY_CODE[c]["line"] + ")" for c in theme[side]
                  if BY_CODE[c]["line"] in STUDIO["no_fine_nozzle"]["lines"]]
        assert not coarse, (theme["id"], side, coarse)


def luminance(hexcol):
    rgb = [int(hexcol[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a, b):
    la, lb = sorted((luminance(a), luminance(b)))
    return (lb + 0.05) / (la + 0.05)


def lightness(hexcol):
    y = luminance(hexcol)
    return 116 * (y ** (1 / 3) if y > 0.008856 else 7.787 * y + 16 / 116) - 16


@pytest.mark.parametrize("theme", STUDIO["themes"], ids=lambda t: t["id"])
def test_theme_inscriptions_read(theme):
    """Every inlay against what it's inlaid in, at least 3:1 (WCAG's floor for graphics): slot 2 in slot 1 (the
    pieces' side script and saying in the body; the tray inscriptions and move guide in the board's body) and slot 3
    in slot 2 (the glyph in the top; the lines and face text in the field). And red's tops and black's tops differ in
    lightness, not only in hue, so the two sides tell apart for every reader."""
    for g in GROUPS:
        s1, s2, s3 = (BY_CODE[c]["hex"] for c in theme[g])
        assert contrast(s1, s2) >= 3, (theme["id"], g, "slot 2 in slot 1", round(contrast(s1, s2), 2))
        assert contrast(s2, s3) >= 3, (theme["id"], g, "slot 3 in slot 2", round(contrast(s2, s3), 2))
    red, black = (BY_CODE[theme[s][1]]["hex"] for s in SIDES)
    assert abs(lightness(red) - lightness(black)) >= 30, (theme["id"], "tops too close in lightness")


def test_the_first_theme_is_the_set_as_designed():
    """The site's renders: cream body, brown field, white lines; bronze pieces, red's tops off-white with black glyphs,
    black's tops black with off-white glyphs. The nearest catalog colors, by name."""
    first = STUDIO["themes"][0]
    names = {g: [BY_CODE[c]["en"] for c in first[g]] for g in GROUPS}
    assert names == {"board": ["Latte Brown", "Cocoa Brown", "Beige"], "red": ["Bronze", "Beige", "Black"],
                     "black": ["Bronze", "Black", "Beige"]}


def test_slots_cover_every_mesh_once():
    """Each mesh of the web models prints in exactly one of its file's three slots."""
    for model in ("board", "piece"):
        seen = [m for s in ("1", "2", "3") for name in STUDIO["slots"][model][s] for m in expand(name)]
        assert len(seen) == len(set(seen)), model
        assert set(seen) == scheme(model), (model, sorted(set(seen) ^ scheme(model)))


OFF = {"side": 1, "saying": 1, "lineage": 1, "guide": 1, "river": 2, "palace": 2, "numbers": 2, "talk": 2}


def test_features_name_real_meshes_and_print_in_the_colour_around_them():
    """Every checkbox's meshes follow the models' naming, and a feature left off prints in the slot it's inlaid in:
    the pieces' script and saying in the body, the tray inscriptions and move guide in the board's body, the face's
    text in the field."""
    assert {f["id"] for f in STUDIO["features"]} == set(OFF)
    for f in STUDIO["features"]:
        model = f["model"]
        meshes = [m for name in f["meshes"] for m in expand(name)]
        assert meshes and set(meshes) <= scheme(model), (f["id"], sorted(set(meshes) - scheme(model)))
        assert f["off"] == OFF[f["id"]], f["id"]
        on = {s for s, names in STUDIO["slots"][model].items() for name in names if name in f["meshes"]}
        assert on and str(f["off"]) not in on, (f["id"], "off is its own slot")


def test_checkboxes_are_the_features():
    html = (DOCS / "studio.html").read_text(encoding="utf-8")
    boxes = re.findall(r'<input type="checkbox" data-feature="([a-z]+)"', html)
    assert sorted(boxes) == sorted(OFF), boxes
    slots = set(re.findall(r'data-group="(board|red|black)" data-slot="([123])"', html))
    assert slots == {(g, s) for g in GROUPS for s in "123"}


def glb_nodes(path):
    data = path.read_bytes()
    n = struct.unpack("<I", data[12:16])[0]
    return {node.get("name") for node in json.loads(data[20:20 + n])["nodes"]}


def test_piece_models_have_every_part():
    for s in SIDES:
        for k in KINDS:
            names = glb_nodes(DOCS / "models" / ("%s-%s.glb" % (s, k)))
            missing = {"%s-%s-%s" % (s, k, p) for p in PIECE_PARTS} - names
            assert not missing, missing


def test_board_model_has_every_part():
    """The board's face text is split by feature (render/export_glb.py); a board.glb exported before that has one
    board-text-A/B mesh, which the studio colors as lines, and only its split names are excused."""
    names = glb_nodes(DOCS / "models" / "board.glb")
    split = {"board-%s-%s" % (f, h) for h in "AB" for f in FACE_TEXT}
    assert BOARD_MESHES - split <= names, sorted(BOARD_MESHES - split - names)
    if {"board-text-A", "board-text-B"} <= names and not split & names:
        pytest.skip("board.glb predates the split face text (board-text-A/B)")
    assert split <= names, sorted(split - names)


def test_site_copies_of_the_studio_data():
    """src/i18n.py copies both files into docs/data/, adding each theme's Simplified name."""
    assert (DOCS / "data" / "bambu-pla.json").read_bytes() == (ROOT / "data" / "bambu-pla.json").read_bytes()
    site = json.loads((DOCS / "data" / "studio.json").read_text(encoding="utf-8"))
    for t in site["themes"]:
        assert t.pop("name_zh_hans"), t["id"]
    # and each top form's file by its hash (src/i18n.py), so a remade form is never served stale
    import hashlib
    forms = site["tops"].pop("forms")
    files = sorted((DOCS / "models" / "tops").glob("*.json"))
    assert forms == {f.stem: hashlib.sha256(f.read_bytes()).hexdigest()[:10] for f in files}, "run `just i18n`"
    # and each script's print meshes and its 2D face the same way (the board's script, src/board_scripts.py)
    meshes = site["scripts"].pop("files")
    files = sorted((DOCS / "models" / "script").glob("*.json"))
    assert meshes == {f.stem: hashlib.sha256(f.read_bytes()).hexdigest()[:10] for f in files}, "run `just i18n`"
    assert sorted(meshes) == ["%s-%s" % (s, k) for s in ("hans", "hant", "yue") for k in ("board", "hinge")]
    sheets = site["scripts"].pop("sheets")
    assert sheets == {s: hashlib.sha256((DOCS / "data" / ("board-face-%s.svg" % s)).read_bytes()).hexdigest()[:10]
                      for s in ("hans", "hant", "yue")}, "run `just i18n`"
    assert site == STUDIO


def ranges(name):
    covered = set()
    for line in (ROOT / "ref" / "fonts" / (name + ".ranges")).read_text().splitlines():
        if line and not line.startswith("#"):
            a, _, b = line.partition("-")
            covered.update(range(int(a, 16), int(b or a, 16) + 1))
    return covered


def test_font_covers_the_colour_and_theme_names():
    """The studio shows Bambu's color names and the theme names in the page's script."""
    cjk = re.compile(r"[㐀-鿿豈-﫿⺀-⿟]")
    covered = ranges("lxgw-wenkai-tc") | ranges("lxgw-wenkai")
    for f in ("bambu-pla.json", "studio.json"):
        text = (DOCS / "data" / f).read_text(encoding="utf-8")
        missing = sorted({c for c in cjk.findall(text) if ord(c) not in covered})
        assert not missing, "%s: not in the fonts: %s" % (f, "".join(missing))


# --- the page (V2): the studio as the board's configurations -----------------------------------------------------

def studio_page():
    return (DOCS / "studio.html").read_text(encoding="utf-8")


def test_studio_css_has_no_gradients():
    """No gradient anywhere on the page (DIRECTION.md, "No gradients"): the stage stands on the ground, the fold's
    handle is a flat disc, and the custom color is a spool, not a rainbow wheel."""
    css = re.sub(r"/\*.*?\*/", "", (DOCS / "css" / "studio.css").read_text(encoding="utf-8"), flags=re.S)
    assert "gradient(" not in css
    assert "--puck" not in css and "--sstage" not in css


def test_the_page_ends_on_the_way_to_build_and_keeps_no_downloads():
    """The print files are made on the Build page now (Alex, 2026-12-03: "a reconstruction of information that all
    exists in the build tab"): no kit, no download rows, no remaking script here. The page ends on one slim bar, the
    way on to Build as a chapter's close, after the studio; the link that is the design sits by the stage, with My
    designs (its + New design in the panel) and Copy link, where a reader making a design sees it."""
    html = studio_page()
    main = html[html.index("<main>"):html.index("</main>")]
    assert re.findall(r'<section class="([^"]*)"', main)[:2] == ["band brown phead slab top shead", "band studioband"]
    old = ('id="print"', 'class="kitem"', 'id="studioDownload"', "studio-download.js", "threemf.js", 'id="dlStatus"')
    for gone in old:
        assert gone not in html, gone
    end = main[main.rindex("</section>"):]
    assert re.fullmatch(r'\s*</section>\s*<!--.*?-->\s*<div class="band lnext sbar">.*</div>\s*', end, re.S), end[:200]
    assert re.findall(r'<a class="btn dark ln-next" href="([^"]+)"', end) == ["print.html"]
    assert "Print it on Build" in end and len(re.findall(r"<(?:a|button)\b", end)) == 1, "the bar is the way on alone"
    view = main[main.index('id="viewcol"'):main.index('id="panel"')]
    keep = view[view.index('id="keep"'):]
    assert "the link is your design" in keep
    for b in ('id="copyLink"', 'id="mdNew"', 'id="copied"'):
        assert keep.count(b) == 1 and html.count(b) == 1, b


def test_the_set_turns_without_a_drag():
    """WCAG 2.5.7: buttons a step each way and over, and the arrow keys and Home on the focused set."""
    html = studio_page()
    for b in ("turnLeft", "turnRight", "turnBtn"):
        assert re.search(r'<button class="turn[^"]*" id="%s"' % b, html), b
    assert 'aria-label="Turn left"' in html and 'aria-label="Turn right"' in html
    js = (DOCS / "js" / "studio.js").read_text(encoding="utf-8")
    assert 'setAttribute("tabindex", "0")' in js
    for k in ("ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home"):
        assert k + ":" in js, k


def test_choices_are_radio_groups():
    """Every choice on the page is one tab stop with arrows (a radiogroup): what to look at, the themes, the nine
    parts and the filaments."""
    html = studio_page()
    for el in ("views", "picker", "themes", "slots", "swatches"):
        assert re.search(r'id="%s" role="radiogroup"' % el, html), el


def test_the_poster_draws_the_printed_face():
    """Until the model comes, the stage shows the board's printed face from the sheet every 2D board draws, so it
    names only groups the sheet has, and each face inscription by the feature that leaves it out."""
    html = studio_page()
    poster = re.search(r'<div class="poster" id="poster"[^>]*>(.*?)</div>', html, re.S).group(1)
    sheet = (DOCS / "data" / "board-face.svg").read_text(encoding="utf-8")
    uses = re.findall(r'<use class="(\w+)"(?: data-feature="(\w+)")? href="data/board-face\.svg#(\w+)"/>', poster)
    assert [u[2] for u in uses] == ["field", "lines", "river", "palace", "numbers", "talk"]
    for cls, feature, gid in uses:
        assert '<g id="%s">' % gid in sheet, gid
        assert cls == gid and feature in ("", gid)
    face = {f["id"] for f in STUDIO["features"] if f["where"] == "face"}
    assert {u[1] for u in uses if u[1]} == face


def test_every_line_says_what_it_is_and_every_string_is_translated():
    """Each Bambu line's shelf says how its plastic prints, and every string studio.js shows is
    in data/i18n/zh-Hant.json's js strings (a missing one would show English on the Chinese pages)."""
    js = (DOCS / "js" / "studio.js").read_text(encoding="utf-8")
    says = dict(re.findall(r'^\s*"(PLA [^"]+)": "([^"]+)",?$', js[js.index("const LINE_SAYS"):], re.M))
    assert set(says) == set(CATALOGUE["lines"]), sorted(set(says) ^ set(CATALOGUE["lines"]))
    zh = json.loads((ROOT / "data" / "i18n" / "zh-Hant.json").read_text(encoding="utf-8"))["js"]
    shown = set(says.values())
    for f in ("studio.js", "mydesigns.js"):  # (My designs, the studio's list beside its link line)
        shown |= set(re.findall(r'\bt\("((?:[^"\\]|\\.)+)"\)', (DOCS / "js" / f).read_text(encoding="utf-8")))
    loading = ("Loading the board", "Loading the piece", "Loading the full set")
    shown |= set(loading) | {w + ": {p}%" for w in loading}
    shown = {s.replace('\\"', '"') for s in shown}
    missing = sorted(s for s in shown if s not in zh)
    assert not missing, missing


def test_the_studio_scripts_parse_as_modules(tmp_path):
    """A slip in studio.js stops the whole page (no themes, no parts, no stage), and nothing else would catch it before
    a browser does: each script parses as the ES module the page loads it as."""
    import shutil
    import subprocess
    node = shutil.which("node")
    if not node:
        pytest.skip("no node")
    for f in ("studio.js", "mydesigns.js", "remake.js", "build.js", "threemf.js", "tops.js"):
        copy = tmp_path / (f[:-3] + ".mjs")
        copy.write_text((DOCS / "js" / f).read_text(encoding="utf-8"), encoding="utf-8")
        run = subprocess.run([node, "--check", str(copy)], capture_output=True, text=True)
        assert run.returncode == 0, (f, run.stderr[-600:])


def test_the_stage_is_lit_as_every_object_on_the_site():
    """The studio's set stands in the same light as every other object (js/loops.js RIG, which tests/test_objects.py
    holds to the renders, viewer.js and play3d.js), so its shadow falls as theirs do."""
    rig = re.compile(r"const RIG = (\{ key: \[[^\]]*\], fill: \[[^\]]*\], rim: \[[^\]]*\], room: [\d.]+ \})")
    loops = rig.search((DOCS / "js" / "loops.js").read_text(encoding="utf-8")).group(1)
    studio = rig.search((DOCS / "js" / "studio.js").read_text(encoding="utf-8")).group(1)
    assert studio == loops


def glyphs_literal(name):
    import ast
    tree = ast.parse((ROOT / "src" / "glyphs.py").read_text(encoding="utf-8"))
    return next(ast.literal_eval(n.value) for n in tree.body
                if isinstance(n, ast.Assign) and any(getattr(t, "id", None) == name for t in n.targets))


def test_the_sets_of_tops_are_glyphs_own():
    """The characters on the tops: data/studio.json's sets are src/glyphs.py's (the oldest is TOPS, the others
    TOP_SETS), by character and script, and js/tops.js names the same sets in the same order. The page's radios are
    the sets, the oldest checked; a link writes its set only when it isn't the oldest, and reads any other as it."""
    tops, others = glyphs_literal("TOPS"), glyphs_literal("TOP_SETS")
    sets = STUDIO["tops"]["sets"]
    assert list(sets) == ["oldest", *others]
    for name, src in [("oldest", tops), *others.items()]:
        assert sets[name] == {k: list(v[:2]) for k, v in src.items()}, name
    js = (DOCS / "js" / "tops.js").read_text(encoding="utf-8")
    assert json.loads(re.search(r"export const SETS = (\[[^\]]*\]);", js).group(1)) == list(sets)
    html = studio_page()
    radios = re.findall(r'<input type="radio" name="tops" value="([a-z]+)"( checked)?>', html)
    assert [r[0] for r in radios] == list(sets) and [bool(r[1]) for r in radios] == [True, False, False, False]
    studio = (DOCS / "js" / "studio.js").read_text(encoding="utf-8")
    assert 'if (design.tops !== TS.DEFAULT) p.set("tops", design.tops);' in studio
    assert "tops: topsOf(str)" in studio  # js/saved.js, the one reader of a design's text
    saved = (DOCS / "js" / "saved.js").read_text(encoding="utf-8")
    assert json.loads(re.search(r"export const TOPS_SETS = (\[[^\]]*\]);", saved).group(1)) == list(sets)


def test_every_shipped_form_is_one_a_set_needs():
    """docs/models/tops holds exactly the forms some set puts on a piece in place of its own top (src/top_sets.py)."""
    tops, others = glyphs_literal("TOPS"), glyphs_literal("TOP_SETS")
    need = {"%s-%04x" % (s, ord(c)) for st in others.values() for tid, (c, s, _) in st.items()
            if (c, s) != tops[tid][:2]}
    have = {f.stem for f in (DOCS / "models" / "tops").glob("*.json")}
    assert have == need, sorted(have ^ need)


def test_each_shipped_form_is_its_sets_drawn_top():
    """docs/models/tops (src/top_sets.py, FreeCAD) and docs/data/tops-<set>.svg (src/face_web.py) are made from the same
    out/glyphs/tops outlines by two steps: each form's glyph, as shipped, covers the same box as its top in every set
    sheet that draws it, within the sheet's tolerance (a glyph remade without `just top-sets` fails here)."""
    tops, others = glyphs_literal("TOPS"), glyphs_literal("TOP_SETS")
    for name, st in others.items():
        sheet = (DOCS / "data" / ("tops-%s.svg" % name)).read_text(encoding="utf-8")
        for tid, (c, s, _) in st.items():
            if (c, s) == tops[tid][:2]:
                continue
            form = json.loads((DOCS / "models" / "tops" / ("%s-%04x.json" % (s, ord(c)))).read_text(encoding="utf-8"))
            p = list(form["glyph"]["p"])
            for i in range(2, len(p)):
                p[i] += p[i - 2]
            xs, ys = [v / 10 for v in p[0::2]], [v / 10 for v in p[1::2]]  # micrometers -> the sheet's hundredths
            d = re.search(r'<g id="%s"><path class="a" fill-rule="evenodd" d="([^"]*)"/></g>' % tid, sheet).group(1)
            sx, sy = [], []
            for sub in re.findall(r"M[^M]*", d):
                head, _, steps = sub[1:].rstrip("z").partition("l")
                x, y = map(int, re.findall(r"-?\d+", head))
                sx.append(x)
                sy.append(y)
                nums = list(map(int, re.findall(r"-?\d+", steps)))
                for dx, dy in zip(nums[::2], nums[1::2]):
                    x, y = x + dx, y + dy
                    sx.append(x)
                    sy.append(y)
            got, want = (min(xs), min(ys), max(xs), max(ys)), (min(sx), min(sy), max(sx), max(sy))
            assert all(abs(a - b) <= 3 for a, b in zip(got, want)), (name, tid, got, want)

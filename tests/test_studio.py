"""The model studio (docs/studio.html): its themes are real Bambu colours that print and read clearly, and its
checkboxes and colour slots name the meshes the web models actually have."""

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
    """A colour is named by its product code: several share a hex (Jade White and Ivory White are both #FFFFFF)."""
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
    black's tops black with off-white glyphs. The nearest catalogue colours, by name."""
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
    board-text-A/B mesh, which the studio colours as lines, and only its split names are excused."""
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
    assert site == STUDIO


def ranges(name):
    covered = set()
    for line in (ROOT / "ref" / "fonts" / (name + ".ranges")).read_text().splitlines():
        if line and not line.startswith("#"):
            a, _, b = line.partition("-")
            covered.update(range(int(a, 16), int(b or a, 16) + 1))
    return covered


def test_font_covers_the_colour_and_theme_names():
    """The studio shows Bambu's colour names and the theme names in the page's script."""
    cjk = re.compile(r"[㐀-鿿豈-﫿⺀-⿟]")
    covered = ranges("lxgw-wenkai-tc") | ranges("lxgw-wenkai")
    for f in ("bambu-pla.json", "studio.json"):
        text = (DOCS / "data" / f).read_text(encoding="utf-8")
        missing = sorted({c for c in cjk.findall(text) if ord(c) not in covered})
        assert not missing, "%s: not in the fonts: %s" % (f, "".join(missing))

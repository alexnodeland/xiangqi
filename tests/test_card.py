"""The table talk card (docs/rules-card.html; src/card.py writes its two sides, docs/css/card.css prints them): cut
from the board's own tray, its words all data/set.json's, the same card on every language's page, and a page that
prints it on US Letter or A4 with nothing moved until the reader moves it. src/card_check.py measures the print itself
in Chromium (`just card-check`)."""

import ast
import json
import re
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
sys.path.insert(0, str(ROOT / "src"))
import card  # noqa: E402

LANG_DIRS = ("", "zh-hant/", "zh-hans/", "yue/")
CSS = (DOCS / "css" / "card.css").read_text(encoding="utf-8")
PAGE = (DOCS / "rules-card.html").read_text(encoding="utf-8")
DATA = json.loads((ROOT / "data" / "set.json").read_text(encoding="utf-8"))


def test_the_trim_is_the_lids_tray_less_a_millimeter_all_round():
    src = (ROOT / "src" / "board.py").read_text(encoding="utf-8")
    consts = {}
    for node in ast.parse(src).body:
        if not isinstance(node, ast.Assign):
            continue
        pairs = zip(node.targets[0].elts, node.value.elts) if isinstance(node.targets[0], ast.Tuple) and isinstance(
            node.value, ast.Tuple) else [(node.targets[0], node.value)]
        for t, v in pairs:
            try:
                consts[t.id] = ast.literal_eval(v)
            except (ValueError, AttributeError):  # (a value worked out from others, or not a plain name)
                pass
    width = 2 * (consts["BX"] - consts["WALL"])
    depth = (consts["BY"] - consts["FAR_WALL"]) - (consts["SEAM"] + consts["RIVER_WALL"])
    assert card.tray() == pytest.approx((width, depth))
    w, h = card.trim()
    assert (w, h) == (217, 99)  # (a change in the tray changes the card: card.css and the print check follow it)
    for inside, size in ((width, w), (depth, h)):
        assert 0.8 <= (inside - size) / 2 <= 1.2, (inside, size)


def test_card_css_holds_the_trim():
    """card.css's size is board.py's, in both forms it uses (lengths, and plain numbers for its scale and counters)."""
    w, h = card.trim()
    block = re.search(r"\.cardband\{([^}]*)\}", CSS).group(1)
    assert "--tw:%dmm;--th:%dmm;--tn:%d;--thn:%d;" % (w, h, w, h) in block


def test_nothing_is_moved_until_the_reader_moves_it():
    """A printer that places its second pass off is set up on the page and kept on that device; the site ships the
    back where the front is (0, 0), and the paper sizes as the standards have them."""
    block = re.search(r"\.cardband\{([^}]*)\}", CSS).group(1)
    assert "--back-x:0mm;--back-y:0mm;" in block
    for axis in ("backX", "backY"):
        field = re.search(r'<input id="%s"[^>]*>' % axis, PAGE).group(0)
        assert 'value="0"' in field and 'min="-25"' in field and 'max="25"' in field, field
    assert "@page xq-letter{size:279.4mm 215.9mm;margin:0}" in CSS and "@page xq-a4{size:297mm 210mm;margin:0}" in CSS
    # with nothing kept, English prints on Letter and the Chinese pages on A4 (the script, and the CSS without it)
    assert 'lang === "en" ? "letter" : "a4"' in PAGE
    assert ':root:not([lang=en]) .cardband,.cardband[data-paper=a4]{--pw:297mm;--ph:210mm}' in CSS
    assert re.search(r"\.cardband\{[^}]*--pw:279\.4mm;--ph:215\.9mm", CSS)
    assert 'localStorage.setItem' in PAGE and '"xq-card-paper"' in PAGE and '"xq-card-back"' in PAGE


def test_every_word_on_the_card_is_the_sets():
    """Each phrase, word and number with its readings, as data/set.json has them, and no Chinese character the set
    doesn't hold."""
    front, back = (re.sub(r"<[^>]+>", " ", b) for b in card.blocks())  # the text, a space for each tag
    front = front + " " + re.sub(r"\s+", "", front)  # (and run together: the first move a character a cell)
    for t in DATA["talk"]:
        for text in (t["en"], t["mandarin"][0], t["mandarin"][1], t["cantonese"][0], t["cantonese"][1]):
            for part in text.split():  # (the first move's readings stand a syllable over each character)
                assert part in front, part
    for w in DATA["notation"]["words"]:
        if w["role"] in ("forward", "back", "across"):
            assert all(x in back for x in (w["role"], w["text"], w["simp"], w["pinyin"], w["jyutping"])), w
    for n in DATA["notation"]["numerals"]:
        assert all(x in back for x in (n["text"], n["pinyin"], n["jyutping"])), n
    for side in ("front", "back"):
        c = DATA["card"][side]
        assert all(x in (front if side == "front" else back) for x in (c["en"], c["simp"], c["trad"]))
    held = json.dumps(DATA, ensure_ascii=False)
    shown = {c for c in front + back if "\u3400" <= c <= "\u9fff"}
    assert shown and not {c for c in shown if c not in held}


def test_the_card_is_written_fresh_and_is_the_same_on_every_page():
    """Every language's page carries the card src/card.py makes now (`just i18n` writes it), the same markup on each:
    it is trilingual, printed paper, so nothing on it is translated, simplified or reordered."""
    bs4 = pytest.importorskip("bs4")

    def norm(html):
        return str(bs4.BeautifulSoup(html, "html.parser"))

    want = [norm(b) for b in card.blocks()]
    for d in LANG_DIRS:
        soup = bs4.BeautifulSoup((DOCS / d / "rules-card.html").read_text(encoding="utf-8"), "html.parser")
        got = [norm(str(soup.select_one(".ttc.tt-front"))), norm(str(soup.select_one(".ttc.tt-back")))]
        assert got == want, d or "en"
        root = soup.select_one(".ttc.tt-front")
        assert root.has_attr("data-i18n-skip") and root["data-cc"] == "off" and root["lang"] == "en", d


def test_the_qr_code_is_the_sites_address_made_now():
    """segno's code for the site's address, at level M, its quiet zone four modules (src/card_check.py decodes it from
    the printed PDF)."""
    path, info = card.qr()
    assert card.URL == "https://xiangqi.alexnodeland.com/"
    assert info["error"] == "M" and info["side"] == info["modules"] + 8 and 0.6 <= info["module_mm"] <= 0.7
    assert 'd="%s"' % path in PAGE


def test_the_card_prints_in_its_own_colors_and_the_page_only():
    """Paper colors whatever the screen's mode, printed exactly; in print nothing but the two sheets."""
    print_ = CSS[CSS.index("@media print{"):]
    assert "print-color-adjust:exact" in re.search(r"\.ttc\{[^}]*\}", CSS).group(0)
    assert "html,body,.sheet,.sheet *{-webkit-print-color-adjust:exact;print-color-adjust:exact}" in print_
    assert "body>:not(main),main>:not(.cardband)" in print_
    assert re.search(r"\.sheet\{[^}]*break-after:page", print_)


def test_the_cards_mainland_characters_are_cut_for_every_language():
    """The card sets its Simplified words in the mainland cut of LXGW WenKai on every page (so they print the same
    from each): the Simplified pages' own faces hold them, and each other language has a face of its own for them."""
    fonts = json.loads((DOCS / "fonts" / "fonts.json").read_text(encoding="utf-8"))
    want = set(card.mainland_chars())
    for tag, face in (("en", "sc-en-card-700"), ("zh-Hant", "sc-zh-hant-card-700"), ("yue-Hant", "sc-yue-card-700"),
                      ("zh-Hans", "sc-zh-hans-700")):
        f = next(f for f in fonts["faces"] if f["file"] == face + ".woff2")
        assert f["family"] == "LXGW WenKai" and f["weight"] == 700 and tag in f["langs"], face
        assert want <= set(f["chars"]), (face, sorted(want - set(f["chars"])))


def test_the_old_cards_claims_are_gone():
    """The A6 rules card is gone (2026-12-31): no page says the card prints on A6 or lies on the pieces."""
    for d in LANG_DIRS:
        for p in sorted((DOCS / (d or ".")).glob("*.html")):
            text = p.read_text(encoding="utf-8")
            assert not re.search(r"\bA6\b(?! 6 0)", text), p  # (not an SVG arc's "A6 6 0")
            assert "lie on top of the pieces" not in text and "on the pieces inside" not in text, p
    assert "98 × 140" not in (ROOT / "ROADMAP.md").read_text(encoding="utf-8")

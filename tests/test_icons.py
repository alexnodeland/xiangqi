"""The site's icons (src/icons.py): the black chariot's top as the product shows it in the studio's first theme, rim
and all, made from the same sources as every piece the site draws, and named by every page."""

import importlib.util
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
_spec = importlib.util.spec_from_file_location("icons", ROOT / "src" / "icons.py")
icons = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(icons)


def size(png):
    b = png.read_bytes()
    assert b[:8] == b"\x89PNG\r\n\x1a\n" and b[12:16] == b"IHDR"
    return struct.unpack(">II", b[16:24])


def test_icon_is_the_first_themes_black_chariot():
    """The favicon is the piece as the site draws it: the glyph from docs/data/tops.svg, the first theme's colors."""
    assert (DOCS / "img" / "icon.svg").read_text(encoding="utf-8") == icons.svg(), "run `just i18n`"
    body, disc, glyph = icons.colours()
    assert (body, disc, glyph) == ("#847D48", "#1E1D1C", "#F7E6DE")
    assert size(DOCS / "img" / "icon-48.png") == (48, 48)
    assert size(DOCS / "img" / "apple-touch-icon.png") == (180, 180)


def test_every_page_names_the_icons():
    pages = ["404.html", "guide.html", "learn-pieces.html", "learn-reading.html", "learn-strategy.html",
             "learn-talk.html", "index.html", "play.html", "print.html", "build-pauses.html", "build-case.html",
             "rules-card.html", "sources.html", "studio.html"]
    for page in pages + [d + p for d in ("zh-hant/", "yue/") for p in pages if p != "404.html"]:
        html = (DOCS / page).read_text(encoding="utf-8")
        up = "../" if "/" in page else ""
        for f in ("icon.svg", "icon-48.png", "apple-touch-icon.png"):
            assert 'href="%simg/%s"' % (up, f) in html, (page, f)
        assert "img/tops/black-chariot.png" not in html, page

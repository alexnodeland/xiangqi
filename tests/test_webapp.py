"""Play's app from the Home Screen (Alex, 2026-12-04: "so that I can use the add to home screen button to treat it sort
of like a little web app"): a manifest for each language beside its play.html (src/i18n.py webapp()), which links it,
with the head's tags iOS and Android read, in that language; and its icons (src/icons.py)."""

import importlib.util
import json
import re
import struct
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
_spec = importlib.util.spec_from_file_location("icons", ROOT / "src" / "icons.py")
icons = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(icons)
LANGS = {"": ("en", "Xiangqi"), "zh-hans": ("zh-Hans", "象棋"), "zh-hant": ("zh-Hant", "象棋"),
         "yue": ("yue-Hant", "象棋")}


def size(png):
    b = png.read_bytes()
    assert b[:8] == b"\x89PNG\r\n\x1a\n" and b[12:16] == b"IHDR"
    return struct.unpack(">II", b[16:24])


def test_a_manifest_for_each_language_opens_its_play_page_full():
    for d, (tag, short) in LANGS.items():
        here = DOCS / d if d else DOCS
        m = json.loads((here / "play.webmanifest").read_text(encoding="utf-8"))
        html = (here / "play.html").read_text(encoding="utf-8")
        title = re.search(r"<title>([^<]*)</title>", html).group(1)
        assert m["id"] == "/" + (d + "/" if d else "") + "play.html?full", d
        assert (m["start_url"], m["scope"], m["display"]) == ("play.html?full", "./", "standalone")
        assert m["lang"] == tag, d
        # the start is inside the scope, the language's directory (both relative to the manifest, beside the page)
        base = "https://x.test/" + (d + "/" if d else "")
        assert urljoin(base, m["start_url"]).startswith(urljoin(base, m["scope"])) and urljoin(base, m["scope"]) == base
        assert m["name"] == title and m["short_name"] == short, (d, m["name"], m["short_name"])
        # its colors are the site's brown, as the page's static theme-color and the icons' ground
        theme = re.search(r'<meta (?:content="([^"]+)" name="theme-color"|name="theme-color" content="([^"]+)")', html)
        static = (theme.group(1) or theme.group(2)).upper()
        assert m["theme_color"].upper() == m["background_color"].upper() == icons.BRAND == static, d
        sizes = {}
        for i in m["icons"]:
            f = (here / i["src"]).resolve()
            assert f.is_file() and f.is_relative_to(DOCS / "img"), i["src"]
            w, h = size(f)
            assert "%dx%d" % (w, h) == i["sizes"] and i["type"] == "image/png", i
            sizes.setdefault(i["purpose"], set()).add(w)
        assert {192, 512} <= sizes["any"] and 512 in sizes["maskable"], sizes  # (what Chrome's install asks for)


def test_each_play_page_links_its_own_manifest_with_its_labels_in_its_language():
    for d, (_, short) in LANGS.items():
        html = (DOCS / d / "play.html" if d else DOCS / "play.html").read_text(encoding="utf-8")
        link = r'<link (?:href="play\.webmanifest" rel="manifest"|rel="manifest" href="play\.webmanifest")/?>'
        assert re.search(link, html), d
        assert re.search(r'<meta (?:content="%s" name="apple-mobile-web-app-title"|name="apple-mobile-web-app-title" '
                         r'content="%s")/?>' % (short, short), html), d
        for meta in ("mobile-web-app-capable", "apple-mobile-web-app-capable", "apple-mobile-web-app-status-bar-style"):
            assert 'name="%s"' % meta in html, (d, meta)
        assert html.count("full-btn") >= 2 and 'id="full-tip"' in html and 'id="xq-full"' in html, d
        if d:  # (translated: the button's name and the tip; the comments and scripts are the code's)
            shown = re.sub(r"<!--.*?-->|<script[^>]*>.*?</script>", "", html, flags=re.S)
            assert "Full screen" not in shown and "Home Screen" not in shown, d
    # the mainland's own words and iOS's own labels on the Simplified page; Hong Kong's on the Traditional and Cantonese
    hans = (DOCS / "zh-hans" / "play.html").read_text(encoding="utf-8")
    assert 'aria-label="全屏"' in hans and "添加到主屏幕" in hans and "“共享”" in hans and "工具栏" in hans
    for d in ("zh-hant", "yue"):
        html = (DOCS / d / "play.html").read_text(encoding="utf-8")
        assert 'aria-label="全螢幕"' in html and "「加至主畫面」" in html and "「分享」" in html, d


def test_the_apps_icons_are_the_sites_own_piece():
    for name, (px, _) in icons.APP.items():
        assert size(DOCS / "img" / name) == (px, px), name
    # a maskable icon keeps the piece inside the safe zone, a circle 80 % of the square wide
    assert icons.APP["icon-maskable-512.png"][1] <= 0.8

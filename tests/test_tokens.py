"""The site's visual system holds together: every color comes from site.css's token block (or a page's own documented
token block), every section head carries the shared mark, every interactive element keeps a visible focus ring, and
every dismissible panel closes the same way."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CSS = ROOT / "docs" / "css"
DOCS = ROOT / "docs"
PAGES = ["index.html", "guide.html", "learn-pieces.html", "learn-reading.html", "learn-strategy.html",
         "learn-talk.html", "play.html", "studio.html", "print.html", "build-pauses.html",
         "build-case.html",
         "rules-card.html", "sources.html", "404.html"]

# raw colors allowed outside a token block, each with its reason
ALLOW = {
    # the studio's first theme on a piece standing alone: literal, held to design.js defaultLook() by
    # tests/pieces-alone.test.mjs (a var() fallback would be the same value)
    "site.css": {"#F7E6DE", "#1E1D1C", "#847D48"},
    # the custom color well: every hue round a circle, a picture of choice rather than a color of the site
    "studio.css": {"#e05050", "#e0c050", "#50c070", "#50a0e0", "#9060d0"},
    # the table talk card's paper, white in print whatever mode the screen is in (its inks are its own tokens)
    "card.css": {"#fff"},
}
COLOUR = re.compile(r"#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)")


def strip_tokens(name, css):
    """The CSS without its token blocks (site.css's :root, the table talk card's custom properties) and without the
    first-theme fallbacks of the design's roles (var(--xq-…, …): held to design.js defaultLook())."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    if name == "site.css":
        i = css.index(":root{color-scheme")
        css = css[:i] + css[css.index("}", i):]  # the block holds no braces of its own
    css = re.sub(r"--[a-z0-9-]+:[^;}]*", "", css) if name == "card.css" else css
    return re.sub(r"var\(--xq-[a-z0-9-]+,(?:#[0-9A-Fa-f]{3,8}|rgba?\([^)]*\))\)", "", css)


def test_colours_come_from_the_tokens():
    for f in ("site.css", "guide.css", "play.css", "studio.css", "card.css", "sources.css"):
        left = set(COLOUR.findall(strip_tokens(f, (CSS / f).read_text(encoding="utf-8")))) - ALLOW.get(f, set())
        assert not left, "%s: raw colors outside the tokens: %s" % (f, sorted(left))


def test_every_token_is_used():
    """A token in the block is drawn somewhere: a style sheet, a page or a script names it."""
    site = (CSS / "site.css").read_text(encoding="utf-8")
    i = site.index(":root{color-scheme")
    names = re.findall(r"--([a-z0-9-]+):", site[i:site.index("}", i)])
    files = [*CSS.glob("*.css"), *(DOCS / "js").glob("*.js"), *DOCS.glob("*.html")]
    corpus = "".join(p.read_text(encoding="utf-8") for p in files)
    unused = [n for n in names if not re.search(r"var\(--%s[,)]" % re.escape(n), corpus)]
    # --rubbing, the page's watermark tone, lost its last drawing when the rubbings went (Alex, 2026-12-03); it stays,
    # because design.js still holds every writing color to read over it, and dropping that would shift saved designs
    # --colophon, the footer's slab, likewise lost its last surface when the footer became one quiet line on the page
    # (Alex, 2026-12-04: "really subdued… so that it really doesn't take much space at all"): design.js still fits the
    # ink and the secondary ink to it, so it stays rather than shift every design's text
    assert not [n for n in unused if n not in ("rubbing", "colophon")], "tokens nothing draws: %s" % unused


def test_one_scale_of_radii_and_shadows():
    """Radii and shadows are the tokens' (a circle, 0, or a corner shape that names its own are the exceptions)."""
    for f in ("site.css", "guide.css", "play.css", "studio.css", "sources.css"):
        css = strip_tokens(f, (CSS / f).read_text(encoding="utf-8"))
        for v in re.findall(r"border-radius:([^;}!]+)", css):
            parts = v.split()
            assert all(p in ("50%", "0") or p.startswith("var(--r-") for p in parts), "%s: border-radius:%s" % (f, v)
        for v in re.findall(r"box-shadow:([^;}!]+)", css):
            assert "rgba(" not in v and "#" not in v, "%s: box-shadow:%s" % (f, v)


def test_every_section_head_carries_the_mark():
    """A band's section heading is an h2 in a .head with the shared mark (a word with its readings) over it; where the
    mark is two words, Mandarin's and Cantonese's, it is the site's lines (site.css .tc-readings), a line each."""
    for page in PAGES:
        html = (DOCS / page).read_text(encoding="utf-8")
        for head in re.findall(r'<div class="head[^"]*">(.*?)</h[12]>', html, flags=re.S):
            marked = re.search(r'class="(say|tc-readings tc-words) mark', head)
            assert marked, "%s: a section head without its mark: %s" % (page, head[:120])
        for cls, sect in re.findall(r'<section class="(band[^"]*)"[^>]*>(.*?)</section>', html, flags=re.S):
            h = re.search(r"<h2[ >]", sect)
            # (the studio's panels name its controls: "Look at", "Colors"; they head panels, not sections; a Learn
            # chapter's band is the body of a page whose head carries the chapter's mark, and its h2s are its parts)
            bare = h and "class=\"head" not in sect[:h.start()] and "studioband" not in cls and " lc " not in cls + " "
            assert not bare, "%s: a band's h2 outside a .head: %s" % (page, sect[h.start():h.start() + 80])


def test_every_interactive_element_keeps_a_focus_ring():
    """One ring for every interactive element; a rule that takes the outline away puts a visible one back."""
    site = (CSS / "site.css").read_text(encoding="utf-8")
    ring = r":where\(a,button,input,select,summary,\[tabindex\]\):focus-visible\{outline:2px solid var\(--focus\)"
    assert re.search(ring, site), "the site's focus ring"
    for f in ("site.css", "guide.css", "play.css", "studio.css", "sources.css"):
        css = re.sub(r"/\*.*?\*/", "", (CSS / f).read_text(encoding="utf-8"), flags=re.S)
        for sel, body in re.findall(r"([^{}]+)\{([^{}]*outline:(?:none|0)[^{}]*)\}", css):
            if ":focus-visible" in sel:
                assert re.search(r"(box-shadow|background|border-color|stroke|fill|color):", body), "%s: %s" % (f, sel)
                continue
            # the element's own focus must be drawn by another rule
            for one in sel.split(","):
                base = one.strip().split(":")[0]
                drawn = re.search(re.escape(base) + r"[^{,]*:focus-visible", css)
                assert drawn, "%s: %s loses its ring" % (f, one.strip())


def test_every_dismissible_panel_closes_the_same_way():
    """The dictionary and footnote cards, the language menu, the Build page's picture viewer and the play page's tray:
    the site's one × (.xclose, .adv-x on the play page), Escape, a tap elsewhere, and the keyboard's focus back where
    it was (the viewer is a modal <dialog>, which closes on Escape and gives focus back by itself)."""
    terms = (DOCS / "js" / "terms.js").read_text(encoding="utf-8")
    site = (CSS / "site.css").read_text(encoding="utf-8")
    assert re.search(r":is\(\.xclose,\.adv-x\)\{width:44px;height:44px;", site), "one fingertip-sized close control"
    play = (CSS / "play.css").read_text(encoding="utf-8")
    own = re.search(r"\.adv-x\{[^}]*(width|height|border-radius|background):", play)
    assert not own, "the play page's × is the site's"
    assert 'class="xclose"' in terms.split("function hide")[0], "the card's ×"
    back = r"\{ const t = current; hide\(\);[^}]*t\.focus"
    assert re.search(r'e\.target\.closest\("\.xclose"\) && current\) ' + back, terms)
    assert re.search(r'e\.key === "Escape" && current\) \{ const t = current; hide\(\);[^}]*t\.focus', terms)
    assert "menu.insertAdjacentHTML(\"afterbegin\", '<button type=\"button\" class=\"xclose\">" in terms, "the menu's ×"
    assert re.search(r'e\.key === "Escape" && d\.open\) shut\(\)', terms) and 'querySelector("summary").focus(' in terms
    # one drawing of the ×, wherever it is written
    x = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>'
    for f in ("build-case.html", "play.html", "js/play.js", "js/advisor.js"):
        src = (DOCS / f).read_text(encoding="utf-8")
        for b in re.findall(r'<button[^>]*class="(?:xclose|adv-x)[^"]*"[^>]*>(.*?)</button>', src):
            assert b in (x, "${CLOSE_X}"), "%s: a × drawn its own way: %s" % (f, b[:80])
        assert "data-close>Close<" not in src, "%s: a close button in words" % f
    assert 'class="xclose" data-close aria-label="Close"' in (DOCS / "build-case.html").read_text(encoding="utf-8")

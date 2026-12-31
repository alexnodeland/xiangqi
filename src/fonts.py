# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "fonttools==4.55.0", "brotli==1.1.0", "beautifulsoup4==4.12.3", "opencc-python-reimplemented==0.1.7",
#   "segno==1.6.6",
# ]
# ///
"""The site's fonts, as subsets of exactly the characters its pages can show, served with the site (docs/fonts/).

    uv run --script src/fonts.py    # `just fonts`: once a page, a script or the data shows a character `just i18n`
                                    # names

Each language's pages ask for the characters src/i18n.py's font_chars() finds in them (their text, the scripts' and
stylesheets', and the data they render), and each font is cut down to them from its own files, pinned below by their
sources and sha-256 (downloaded once into out/fonts-src/):

- LXGW WenKai TC (kaishu: display, every Chinese character, the readings), the Traditional-standard cut that Google
  Fonts serves: the Latin and symbols every language shows in one file a weight, shared by every page, and each
  language's Chinese characters in a file of their own;
- LXGW WenKai, the mainland-standard cut, first on the Simplified pages (so 即 and 真 don't draw as 卽 and 眞), and
  the table talk card's Simplified words on every page (src/card.py mainland_chars()): the release the
  lxgw-wenkai-webfont package (1.7.0) served from jsDelivr, v1.250;
- Noto Sans (the body, full pinyin): its variable font at the three styles the site sets, 400, 700 and 400 italic.

Until 2026-12-03 the pages asked Google Fonts (text= subsets) and jsDelivr (the mainland cut in ~60 kB slices by
unicode-range, 0.8-1.8 MB a Simplified page) for them: three to five stylesheets from other origins held every first
paint. All three fonts are under the SIL Open Font License 1.1, which allows a subset (a Modified Version) to be
redistributed under the same license; none declares a Reserved Font Name, so the subsets keep their names, and their
license texts sit beside them (docs/fonts/OFL-*.txt) and in each file's name table.

Writes docs/fonts/<face>.woff2 and docs/fonts/fonts.json (each face: its file, family, weight and style, the characters
it holds, its sha-256, and per language the characters it was asked for); src/i18n.py writes each language's
@font-face sheet (docs/fonts/<language>.css) and the pages' links from it, and fails its check while a page shows a
character no subset was asked for.

Each Chinese page's first screen has faces of its own too (2026-12-04; src/i18n.py FIRST): a language's Chinese faces
are ~300 kB a weight, too much to preload without holding up a first paint, so its first screen showed a fallback font
till they came. data/first-screen.json (src/first_screen.py, measured in a browser) says what each page shows before a
scroll and in which font; each character is cut, with the others its page's first screen draws from the same face,
from that face's own font into docs/fonts/first/<page>-<face>.woff2 (a few to 50 kB), and fonts.json lists them under
"first" with the measurements' sha-256. They are the same OFL fonts, cut smaller: their names and license go with them.
"""

import hashlib
import io
import json
import logging
import os
import subprocess
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.getcwd()
SRC = os.path.join(ROOT, "out", "fonts-src")
OUT = os.path.join(ROOT, "docs", "fonts")
GF = "https://raw.githubusercontent.com/google/fonts/"
TC_AT, NOTO_AT = "1eebfb52bde9bff564f1502304a08d7f5057038e", "8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5"
SC = "https://raw.githubusercontent.com/lxgw/LxgwWenKai/v1.250/"
SOURCES = {  # file: (url, sha-256)
    "LXGWWenKaiTC-Regular.ttf": (GF + TC_AT + "/ofl/lxgwwenkaitc/LXGWWenKaiTC-Regular.ttf",
                                 "4fcc5aec11cbbf737b0cfab7b63796f7f280087a7a656b2f13342cd5e5318d95"),
    "LXGWWenKaiTC-Bold.ttf": (GF + TC_AT + "/ofl/lxgwwenkaitc/LXGWWenKaiTC-Bold.ttf",
                              "5c9feadfd928f3ae3860e7d001ad3d0d0c55b0157fff08cd4d51b51aca677f23"),
    "OFL-LXGW-WenKai-TC.txt": (GF + TC_AT + "/ofl/lxgwwenkaitc/OFL.txt",
                               "4fff27d35db0e22cd81d58da6f20e09f415cf354a3338e3cf1fc0eb9222c7174"),
    "NotoSans[wdth,wght].ttf": (GF + NOTO_AT + "/ofl/notosans/NotoSans%5Bwdth,wght%5D.ttf",
                                "bfb7bb691513f12e734dc346c03a03f784912432d7e3fa8e56efcf906fe86b3d"),
    "NotoSans-Italic[wdth,wght].ttf": (GF + NOTO_AT + "/ofl/notosans/NotoSans-Italic%5Bwdth,wght%5D.ttf",
                                       "58e6e0ebd1931b29a365aa2d3e2ee9a9e831a3af7cf3ad1462d4e72154f0b291"),
    "OFL-Noto-Sans.txt": (GF + NOTO_AT + "/ofl/notosans/OFL.txt",
                          "cee9892f9f0cc8fe882c9e9537ee6a89621d86ee7ceaf70b02e2b2b1c25c061a"),
    "LXGWWenKai-Regular.ttf": (SC + "fonts/TTF/LXGWWenKai-Regular.ttf",
                               "67bf3eba16f89862dc8f7e7b7c8ccf8d6477a479af1b72d0cf8b4fcb27336910"),
    "LXGWWenKai-Bold.ttf": (SC + "fonts/TTF/LXGWWenKai-Bold.ttf",
                            "19578bd6975cd7183066aaebe86da21c95928d4c9786ae6974f237a660dca62d"),
    "OFL-LXGW-WenKai.txt": (SC + "OFL.txt", "932999b6451e2c5b61f93c9d9a34d22742f81e41a192d2ad65acc300ba942298"),
}
KAI, SANS, MAINLAND = "LXGW WenKai TC", "Noto Sans", "LXGW WenKai"
CJK_FROM = 0x2E80  # as src/i18n.py: Latin, punctuation and symbols below; CJK (and full-width forms) above
# (family, weight, style): the font file, and a variable font's instance
STYLES = {(KAI, 400, "normal"): ("LXGWWenKaiTC-Regular.ttf", None),
          (KAI, 700, "normal"): ("LXGWWenKaiTC-Bold.ttf", None),
          (SANS, 400, "normal"): ("NotoSans[wdth,wght].ttf", {"wght": 400, "wdth": 100}),
          (SANS, 700, "normal"): ("NotoSans[wdth,wght].ttf", {"wght": 700, "wdth": 100}),
          (SANS, 400, "italic"): ("NotoSans-Italic[wdth,wght].ttf", {"wght": 400, "wdth": 100}),
          (MAINLAND, 400, "normal"): ("LXGWWenKai-Regular.ttf", None),
          (MAINLAND, 700, "normal"): ("LXGWWenKai-Bold.ttf", None)}
SHORT = {KAI: "kai", SANS: "sans", MAINLAND: "sc"}
DIR = {"en": "en", "zh-Hant": "zh-hant", "zh-Hans": "zh-hans", "yue-Hant": "yue"}


def source(name):
    """A pinned source file, downloaded once (curl: the sandbox lets no Python socket out) and checked."""
    path = os.path.join(SRC, name)
    url, sha = SOURCES[name]
    if not os.path.exists(path):
        os.makedirs(SRC, exist_ok=True)
        subprocess.run(["curl", "-sSfL", "--max-time", "300", "-o", path, url], check=True)
    got = hashlib.sha256(open(path, "rb").read()).hexdigest()
    if got != sha:
        os.remove(path)
        sys.exit("%s: sha-256 %s, not the pinned %s (removed; run again to fetch it)" % (name, got, sha))
    return path


def asked():
    """Each language's characters, as src/i18n.py finds them in the pages it builds."""
    sys.path.insert(0, os.path.join(ROOT, "src"))
    import i18n
    outputs, _, _ = i18n.build()
    return {tag: "".join(chars) for tag, (_, chars) in i18n.font_groups(outputs).items()}


def tc_named():
    """The characters the site sets in LXGW WenKai TC by name on every page: the head's kaishu 象 and the pieces'
    characters a character card writes (js/charcard.js CHARS)."""
    import re
    card = open(os.path.join(ROOT, "docs", "js", "charcard.js"), encoding="utf-8").read()
    block = card[card.index("export const CHARS = {"):]
    block = block[:block.index("};")]
    head = open(os.path.join(ROOT, "docs", "index.html"), encoding="utf-8").read()
    kai = re.findall(r'<text class="lf kai"[^>]*>([^<]*)</text>', head)
    return set(re.findall(r"([\u3400-\u9fff]): \[", block)) | set("".join(kai))


_fonts = {}


def font(style):
    if style not in _fonts:
        name, inst = STYLES[style]
        f = TTFont(source(name), recalcTimestamp=False)  # the same characters make the same bytes
        if inst:
            f = instancer.instantiateVariableFont(f, inst, updateFontNames=True)
            f.recalcTimestamp = False
        _fonts[style] = f
    return _fonts[style]


def cut(style, chars):
    """The font at style cut down to chars (those it has), as WOFF2 bytes, and the characters it holds."""
    f = font(style)
    cmap = f.getBestCmap()
    keep = sorted({ord(c) for c in chars} & set(cmap))
    if not keep:
        return None, ""
    opts = subset.Options()
    opts.flavor = "woff2"
    # the features a browser applies of itself (kerning, ligatures, the marks pinyin's tones sit on, the vertical forms
    # the rail's vertical text takes) and the figures the site asks for (font-variant-numeric); not every feature ("*"
    # kept the access-all-alternates closure: a Latin subset at 25 kB instead of 10)
    opts.layout_features = list(opts.layout_features) + ["lnum", "tnum", "pnum", "onum"]
    opts.name_IDs = ["*"]  # every name, the copyright and the license among them (OFL)
    opts.notdef_outline = True
    opts.recalc_timestamp = False
    buf = io.BytesIO()
    s = subset.Subsetter(opts)
    s.populate(unicodes=keep)
    g = TTFont(io.BytesIO(_bytes(f)), recalcTimestamp=False)
    s.subset(g)
    g.flavor = "woff2"
    g.save(buf)
    return buf.getvalue(), "".join(chr(u) for u in keep)


_raw = {}


def _bytes(f):
    """A font's bytes (each subset starts from a fresh copy)."""
    if id(f) not in _raw:
        b = io.BytesIO()
        f.save(b)
        _raw[id(f)] = b.getvalue()
    return _raw[id(f)]


def main():
    logging.getLogger("fontTools").setLevel(logging.ERROR)  # (the tables a subset drops, named for every cut)
    want = asked()
    latin = "".join(sorted({c for chars in want.values() for c in chars if ord(c) < CJK_FROM}))
    faces = []

    def add(key, style, chars, langs):
        data, held = cut(style, chars)
        if not data:
            return
        name = key + ".woff2"
        open(os.path.join(OUT, name), "wb").write(data)
        faces.append({"file": name, "family": style[0], "weight": style[1], "style": style[2], "langs": langs,
                      "chars": held, "sha": hashlib.sha256(data).hexdigest(), "bytes": len(data)})
        print("%-28s %-15s %3d %-6s %5d characters %8d bytes" % (name, *style, len(held), len(data)))

    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith(".woff2"):
            os.remove(os.path.join(OUT, f))
    langs = list(DIR)
    # the Latin and symbols, one file a style for every language (a reader moving between languages pays once)
    for style in STYLES:
        if style[0] != MAINLAND:
            suffix = "i" if style[2] == "italic" else ""
            add("%s-latin-%d%s" % (SHORT[style[0]], style[1], suffix), style, latin, langs)
    # each language's Chinese characters in the Traditional-standard cut; the Simplified's, all it shows, in the
    # mainland cut too (its Latin as well: the Simplified pages set it first, Latin and all, as they did from jsDelivr),
    # the Latin a face of its own, as the Traditional cut's is: small enough for a first screen that sets a line with
    # it to preload it whole (2026-12-04: a table's columns, sized by its pinyin below the window, moved when it came)
    # On the Simplified pages the Traditional-standard cut draws only what the mainland cut lacks, and what the site
    # names it for (site.css: the head's 象, .lin-art text, and a character card's, .lw-kai, a piece's character): those
    # in a face of their own, so a page that sets only them fetches only them
    named = tc_named()
    for tag, chars in want.items():
        cjk = "".join(c for c in chars if ord(c) >= CJK_FROM)
        if tag == "zh-Hans":
            for w in (400, 700):
                add("sc-latin-%d" % w, (MAINLAND, w, "normal"), "".join(c for c in chars if ord(c) < CJK_FROM), [tag])
                add("sc-%s-%d" % (DIR[tag], w), (MAINLAND, w, "normal"), cjk, [tag])
                add("kai-%s-named-%d" % (DIR[tag], w), (KAI, w, "normal"), "".join(c for c in cjk if c in named), [tag])
            cjk = "".join(c for c in cjk if c not in named)
        for w in (400, 700):
            add("kai-%s-%d" % (DIR[tag], w), (KAI, w, "normal"), cjk, [tag])
    # the table talk card (src/card.py) sets its Simplified words in the mainland cut on every language's page, so it
    # prints the same from each: on the other languages' pages those characters are a face of their own (bold, as
    # the card sets them), which only the card names
    import card
    for tag in want:
        if tag != "zh-Hans":
            add("sc-%s-card-700" % DIR[tag], (MAINLAND, 700, "normal"), card.mainland_chars(), [tag])
    # each Chinese page's first screen in faces of its own (src/i18n.py FIRST): what data/first-screen.json says it
    # shows before a scroll, each character in a cut of the face it is drawn from (and the space and the 0 of a face
    # that is a line's first font: i18n.first_faces())
    import i18n
    first, sizes = [], {}
    os.makedirs(os.path.join(OUT, "first"), exist_ok=True)
    for f in os.listdir(os.path.join(OUT, "first")):
        os.remove(os.path.join(OUT, "first", f))
    measured = json.load(open(i18n.FIRST, encoding="utf-8"))["pages"] if os.path.exists(i18n.FIRST) else {}
    for tag, pages in measured.items():
        for page, entries in pages.items():
            for of, chars in sorted(i18n.first_faces(entries, faces, tag).items()):
                whole = next(f for f in faces if f["file"] == of)
                if i18n.latin(whole):  # the Latin: small, and preloaded whole
                    continue
                style = (whole["family"], whole["weight"], whole["style"])
                data, held = cut(style, chars)
                name = "first/%s-%s" % (page[:-len(".html")], of)
                open(os.path.join(OUT, name), "wb").write(data)
                first.append({"file": name, "family": style[0], "weight": style[1], "style": style[2], "lang": tag,
                              "page": page, "of": of, "chars": held, "sha": hashlib.sha256(data).hexdigest(),
                              "bytes": len(data)})
                sizes.setdefault(tag, {}).setdefault(page, []).append(len(data))
    for tag, pages in sizes.items():
        print("first screens, %s:" % tag, ", ".join("%s %s" % (p[:-5], "+".join("%.0f" % (b / 1024) for b in bs))
                                                    for p, bs in pages.items()), "kB")
    for name in ("OFL-LXGW-WenKai-TC.txt", "OFL-LXGW-WenKai.txt", "OFL-Noto-Sans.txt"):
        text = open(source(name), encoding="utf-8").read()
        with open(os.path.join(OUT, name), "w", encoding="utf-8") as fh:  # as the repo keeps text: no trailing spaces
            fh.write("".join(line.rstrip() + "\n" for line in text.splitlines()))
    manifest = {"_about": "src/fonts.py: the site's font subsets (each face: its characters, its sha-256); 'asked': "
                          "the characters each language's pages showed when they were cut (src/i18n.py checks them); "
                          "'first': each Chinese page's first-screen faces, cut from data/first-screen.json "
                          "('first_screen', its sha-256), each from the face it stands in for ('of')",
                "sources": {k: v[0] for k, v in SOURCES.items()},
                "asked": {tag: chars for tag, chars in want.items()},
                "faces": faces,
                "first_screen": i18n.first_sha(),
                "first": first}
    with open(os.path.join(OUT, "fonts.json"), "w", encoding="utf-8") as fh:
        fh.write(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n")
    total = {tag: sum(f["bytes"] for f in faces if tag in f["langs"]) for tag in langs}
    print("every face a language's pages can ask for, in all:", {t: "%d kB" % (b / 1024) for t, b in total.items()})


if __name__ == "__main__":
    main()

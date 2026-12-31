# /// script
# requires-python = ">=3.11"
# dependencies = ["beautifulsoup4==4.12.3", "opencc-python-reimplemented==0.1.7", "segno==1.6.6"]
# ///
"""The website in four languages, three of them spoken: English (written by hand in docs/); standard written Chinese
in Traditional and Simplified, generated from it into docs/zh-hant/ and docs/zh-hans/; and written Cantonese, in
Traditional, into docs/yue/.

    uv run --script src/i18n.py           # build the Chinese pages and docs/data/ (set.json, the studio's data)
    uv run --script src/i18n.py --check   # fail if anything is missing, stale, or not rebuilt (CI runs this)

Translations live in data/i18n/zh-Hant.json, keyed by the English they translate (as gettext keys by its msgid):
change an English sentence and its translation goes missing, so the check fails until it is translated again.
Only Traditional is written by hand; Simplified is OpenCC's t2s conversion of it. Text inside «…» is kept exactly
(piece characters, deliberate 车/車 pairs) and the guillemets are dropped. The Traditional follows Hong Kong usage.
The Cantonese is data/i18n/yue.json, keyed by the same English (its style: data/i18n/yue-STYLE.md). A value of
"=zh-Hant" there means the Traditional's own text, chosen for that key: every key is a decision, and one with neither
is missing, named by the check like any other.

What gets translated:
- units: the innermost text blocks of each page (headings, paragraphs, list items, captions, buttons, links, …)
  that contain Latin letters, plus the alt/title/aria-label/content attributes that do;
- js: the strings the page scripts build at runtime, passed to them as window.XQ_T;
- data: the *_zh fields in data/set.json (piece stories, rules, glossary definitions…), to which this adds
  *_zh_hans versions in the website's copy, docs/data/set.json, and *_yue versions from yue.json's "data" (keyed by
  the field's path, as data/i18n/data-lock.json is). data/move-guide.json (the lid's move diagrams, which
  the guide's piece cards draw) is copied beside it as it is.
"""

import hashlib
import json
import os
import re
import sys
import unicodedata
import warnings

from bs4 import BeautifulSoup, MarkupResemblesLocatorWarning
from opencc import OpenCC

ROOT = os.getcwd()
DOCS = os.path.join(ROOT, "docs")
# every hand-written English page except the 404 (which has no language twins)
PAGES = sorted(f for f in os.listdir(DOCS) if f.endswith(".html") and f != "404.html")
SITE = "https://xiangqi.alexnodeland.com/"
DATA_LOCK = os.path.join(ROOT, "data", "i18n", "data-lock.json")
# every language the site is in, in the language menu's order: its directory under docs/ ("" for the English, written
# by hand), its BCP 47 tag, its name in the menu and its short mark. The tag is one string everywhere: the page's lang,
# its alternates' hreflang, the menu link's hreflang, window.XQ_LANG and the choice the switch stores ("xq-lang").
# Search engines read only ISO 639-1 languages in hreflang (Google: yue is ISO 639-3), so the Cantonese alternate is
# valid BCP 47 that Google ignores; the Cantonese pages are reached from the menu.
LANGUAGES = [("", "en", "English", "EN"), ("zh-hans", "zh-Hans", "简体中文", "简"),
             ("zh-hant", "zh-Hant", "繁體中文", "繁"), ("yue", "yue-Hant", "廣東話", "粵")]
LANGS = {d: tag for d, tag, _, _ in LANGUAGES if d}  # the generated ones: directory -> tag
DIRS = {tag: d for d, tag, _, _ in LANGUAGES}  # tag -> directory
SOURCE = os.path.join(ROOT, "data", "i18n", "zh-Hant.json")
YUE = os.path.join(ROOT, "data", "i18n", "yue.json")
SAME = "=zh-Hant"  # a Cantonese value that is the Traditional's own text, on purpose
# the order a page's reading stacks put their readings in, top first (html[data-readings]; absent is the first)
READINGS = {"yue-Hant": "jyutping pinyin"}
BLOCKS = {"title", "h1", "h2", "h3", "h4", "p", "li", "figcaption", "th", "td", "label", "dt", "dd", "option"}
INLINES = {"a", "button", "small"}  # units only when no block holds them (a link in a paragraph goes with it)
UNIT_CLASSES = {"t", "tag", "key", "status", "intro"}
ATTRS = ["alt", "title", "aria-label", "content"]
LATIN = re.compile(r"[A-Za-z]{2}")
CC = OpenCC("t2s")
warnings.filterwarnings("ignore", category=MarkupResemblesLocatorWarning)  # short translations look like paths to bs4


def is_block(el):
    classes = set(el.get("class", [])) if hasattr(el, "get") else set()
    return getattr(el, "name", None) in BLOCKS or bool(UNIT_CLASSES & classes)


def is_unit(el):
    if getattr(el, "name", None) is None or el.has_attr("data-i18n-skip"):
        return False
    if is_block(el):
        return True
    return el.name in INLINES and not any(is_block(p) for p in el.parents)


def skipped(el):
    """Inside a reading stack, a screen-reader label, a script, or anything marked data-i18n-skip."""
    for p in [el, *el.parents]:
        if getattr(p, "name", None) in ("script", "style", "svg"):
            return True
        if hasattr(p, "get") and (p.has_attr("data-i18n-skip") or {"say", "sr"} & set(p.get("class", []))):
            return True
    return False


def inner(el):
    return "".join(str(c) for c in el.contents).strip()


def units(soup):
    """Innermost unit elements with Latin text: a unit inside another unit wins."""
    found = []
    for el in soup.find_all(True):
        if not is_unit(el) or skipped(el):
            continue
        if any(is_unit(d) and not skipped(d) for d in el.find_all(True)):
            continue  # a finer unit inside: translate that instead
        if LATIN.search(el.get_text()):
            found.append(el)
    return found


def attr_units(soup):
    out = []
    for el in soup.find_all(True):
        if skipped(el) and el.name != "meta":
            continue
        for a in ATTRS:
            v = el.get(a)
            if isinstance(v, str) and LATIN.search(v) and not v.startswith(("http", "#")) and el.name != "link":
                meta_text = (el.get("name") in ("description", "apple-mobile-web-app-title")
                             or el.get("property") in ("og:title", "og:description"))
                if el.name == "meta" and not meta_text:
                    continue
                out.append((el, a, v))
    return out


ALWAYS_KEEP = "俥傌"  # the red chariot and horse: t2s would make them 伡 and 㐷, forms no xiangqi set uses


# t2s changes characters, not vocabulary: the Traditional is written in Hong Kong usage, so these turn the converted
# text into mainland usage (after t2s, so the left side is already simplified), and 「」 into the mainland's “”
MAINLAND = [("程式码", "代码"), ("原始码", "源代码"), ("储存库", "仓库"), ("专案设定", "项目设置"), ("专案", "项目"),
            ("字型", "字体"), ("磁石", "磁铁"), ("载入", "加载"), ("回报", "反馈"), ("点按", "点击"), ("档案", "文件"),
            ("档", "文件"), ("吋", "英寸"), ("连结", "链接"),
            ("网址列", "地址栏"), ("工具列", "工具栏"), ("全萤幕", "全屏"),
            # iOS's own labels as Apple's mainland guide was read to write them (Hong Kong's 加至主畫面 and 分享, its
            # 選單): for the native reader to confirm on a phone
            ("加至主画面", "添加到主屏幕"), ("「分享」", "“共享”"), ("选单", "菜单"),
            ("「", "“"), ("」", "”"), ("『", "‘"), ("』", "’")]


def mainland(text):
    for hk, cn in MAINLAND:
        text = text.replace(hk, cn)
    return text


def to_simplified(text):
    """OpenCC t2s and mainland usage, except inside «…», which is kept as written; the guillemets are dropped."""
    # wrap the always-kept characters, but only outside a «…» already written by hand (wrapping 傌 inside «傌» again
    # left a literal «傌» on the Simplified pages)
    text = "".join(p if p.startswith("«") else re.sub("([%s])" % ALWAYS_KEEP, r"«\1»", p)
                   for p in re.split(r"(«[^»]*»)", text))
    parts = re.split(r"(«[^»]*»)", text)
    return "".join(p[1:-1] if p.startswith("«") else mainland(CC.convert(p)) for p in parts)


def keep(text):
    return re.sub(r"«([^»]*)»", r"\1", text)


def simplify(soup):
    """The Simplified pages: the mainland-standard cut of LXGW WenKai first (so 即 and 真 don't draw as 卽 and 眞; its
    subset is in their font sheet, docs/fonts/zh-hans.css),
    and the reading stacks in Simplified characters; their readings don't change."""
    head = soup.find("head")
    style = soup.new_tag("style")
    style.string = (':root{--kai:"LXGW WenKai","LXGW WenKai TC","Noto Sans",serif;'
                    '--sans:"Noto Sans","LXGW WenKai","LXGW WenKai TC",system-ui,sans-serif}')
    head.append(style)
    # reading stacks (the rules' characters on Learn among them) and the words of a head's lines (site.css
    # .tc-readings: each language's word, in the page's script); the table talk card is the same on every page
    # (src/card.py), so it is left as it is
    for b in soup.select(".say .c > b, .tc-reading > .tc-word"):
        b.string = to_simplified(b.get_text())
    for sr in soup.select(".sr"):  # a stack's screen-reader label says what the stack now shows
        nxt = sr.find_next_sibling()
        if nxt is not None and "say" in nxt.get("class", []):
            sr.string = to_simplified(sr.get_text())
    for el in soup.select('.say[lang="zh-Hant"], .tc-word[lang="zh-Hant"]'):
        el["lang"] = "zh-Hans"  # what they now hold


# Jyutping leads on the Cantonese pages: in every reading stack (a grid of .c, or the landing page's 象, .lin-say:
# pinyin, character, Jyutping, in that order in the markup) the Jyutping goes above and the pinyin below, each
# keeping its own color. Where the
# two languages each have a line (site.css .tc-readings: the cards, Learn's table talk, Table talk's and Play's heads),
# Cantonese's line comes first in the markup itself (cantonese() below for a page's own; js/terms.js for the scripts').
# The table talk card (src/card.py) is printed paper, the same from every language's page: its columns keep their order.
YUE_STYLE = (':root[data-readings="jyutping pinyin"] :is(.c,.lin-say)>.jp{order:-1}'
             ':root[data-readings="jyutping pinyin"] :is(.c,.lin-say)>.py{order:1}')
SR_READINGS = re.compile(r"^([^,]+), ([^,]+), ([a-z0-9 ]*[1-6])(\W*)$")
# a mark Cantonese says otherwise, as a mark standing alone on the Cantonese pages: Table talk's is Mandarin's 下棋, and
# Cantonese plays chess with 捉棋 (zuk1 kei2), so the chapter's mark in the strip and a close's way on (and the phone's
# running head, which takes the strip's) is 捉棋 there, its readings data/set.json's site_marks (Jyutping only: it is
# no Mandarin word). Where the two words stand together (Table talk's head, Play's title) they are the site's lines.
YUE_MARKS = {"下棋": "捉棋"}


def site_mark(text):
    """data/set.json's site_marks entry for a mark: {text, pinyin, jyutping}, a reading None where that language doesn't
    say the word."""
    marks = json.load(open(os.path.join(ROOT, "data", "set.json"), encoding="utf-8"))["site_marks"]
    return next(m for m in marks if m["text"] == text)


def stack_cells(soup, mark):
    """A mark's reading stack as the English pages write one: a .c per character, its pinyin, the character and its
    Jyutping (a reading the data doesn't give, left out)."""
    def tag(name, text, cls=None):
        t = soup.new_tag(name, attrs={"class": cls} if cls else {})
        t.string = text
        return t
    cells = []
    for i, ch in enumerate(mark["text"]):
        c = soup.new_tag("span", attrs={"class": "c"})
        if mark["pinyin"]:
            c.append(tag("span", mark["pinyin"][i], "py"))
        c.append(tag("b", ch))
        if mark["jyutping"]:
            c.append(tag("span", mark["jyutping"][i], "jp"))
        cells.append(c)
    return cells


def cantonese(soup):
    """The Cantonese pages: Jyutping first, as html[data-readings] (which the scripts read for readings they write
    inline, and a "Hear it" control for its order) and as the stacks' order; a screen-reader label that reads a mark
    out ("象棋, xiàngqí, zoeng6 kei4") gives the Jyutping first too; and a mark Cantonese says otherwise (YUE_MARKS) is
    Cantonese's word."""
    soup.find("html")["data-readings"] = READINGS["yue-Hant"]
    for say in soup.select(".say"):
        cells = say.select(":scope > .c")
        said = "".join(c.b.get_text() for c in cells if c.b)
        if said in YUE_MARKS and len(cells) == len(say.contents):
            say.clear()
            say.extend(stack_cells(soup, site_mark(YUE_MARKS[said])))
    style = soup.new_tag("style")
    style.string = YUE_STYLE
    soup.find("head").append(style)
    for sr in soup.select(".sr"):
        m = SR_READINGS.match(sr.get_text())
        if m and len(sr.contents) == 1:
            sr.string = "%s, %s, %s%s" % (m.group(1), m.group(3), m.group(2), m.group(4))
    # a head's lines (site.css .tc-readings), as the scripts set theirs here (js/terms.js XQ_LINES): Cantonese's first
    for lines in soup.select(".tc-readings"):
        yue = lines.select_one(":scope > .tc-reading.yue")
        if yue is not None:
            lines.insert(0, yue.extract())


def rewrite_urls(soup):
    """The Chinese pages sit one directory down: shared files are ../, the other page in the same language is not."""
    for el in soup.find_all(True):
        for a in ("src", "href", "poster", "data-poster", "data-src"):
            v = el.get(a)
            if not isinstance(v, str) or re.match(r"^(https?:|mailto:|#|/|data:)", v):
                continue
            if v == "./" or v.startswith("./#") or v.split("#")[0] in PAGES:
                continue  # a page of the site: the same page in this language
            if a == "href" and "manifest" in (el.get("rel") or []):
                continue  # Play's app: this language's own manifest, beside its page (webapp())
            el[a] = "../" + v
    el = soup.find("html")
    el["data-root"] = "../"


ASSETS = ["css/site.css", "css/materials.css", "css/guide.css", "css/studio.css", "css/card.css", "css/play.css",
          "css/sources.css", "css/build.css", "js/terms.js", "js/studio.js",
          "js/try-moves.js", "js/board-ui.js", "js/play.js", "js/lessons-ui.js", "js/piece.js", "js/bar.js",
          "data/tops.svg", "js/story.js", "data/forms.svg", "js/rail.js", "js/pause.js", "js/charcard.js",
          "js/build.js", "css/pauses.css", "js/pauses.js", "js/line.js", "js/offline.js"]


# a module's own imports, stamped the same way: the page names the module by its hash, but the files it imports would
# otherwise be served from a cache, old, beside the new module (try-moves.js needs moves.js's newest exports). In order:
# a module stamped here is stamped into the ones after it as it will be served, so one run settles every hash. play.js
# names its worker, play-worker.js, the same way.
MODULE_IMPORTS = {"js/saved.js": [], "js/design.js": ["js/saved.js"], "js/piece.js": ["js/saved.js"],
                  "js/charcard.js": ["js/piece.js"],
                  "js/tops.js": [], "js/tops3d.js": ["js/tops.js"],
                  "js/facescript.js": ["js/tops.js"], "js/script3d.js": ["js/facescript.js"],
                  "js/try-moves.js": ["js/design.js", "js/piece.js", "js/saved.js"],
                  "js/advise.js": ["js/moves.js"], "js/advisor.js": ["js/advise.js", "js/moves.js"],
                  "js/play-state.js": ["js/moves.js"],
                  "js/offline.js": [],
                  "js/board-ui.js": ["js/moves.js", "js/play-state.js", "js/advise.js", "js/try-moves.js"],
                  "js/play3d.js": ["js/board3d.js", "js/design.js", "js/board-ui.js", "js/saved.js", "js/tops3d.js",
                                   "js/script3d.js"],
                  "js/lessons.js": ["js/moves.js", "js/play-state.js"],
                  "js/lessons-ui.js": ["js/try-moves.js", "js/lessons.js", "js/board-ui.js", "js/charcard.js"],
                  "js/review.js": ["js/moves.js", "js/advise.js"],
                  "js/play.js": ["js/moves.js", "js/try-moves.js", "js/play-worker.js", "js/play3d.js", "js/advise.js",
                                 "js/advisor.js", "js/play-state.js", "js/review.js", "js/charcard.js",
                                 "js/board-ui.js", "js/offline.js"],
                  "js/threemf.js": ["js/tops.js", "js/facescript.js"],
                  "js/remake.js": ["js/threemf.js", "js/design.js", "js/tops.js", "js/saved.js", "js/facescript.js"],
                  "js/mydesigns.js": ["js/design.js", "js/saved.js"],
                  "js/studio.js": ["js/design.js", "js/piece.js", "js/tops.js", "js/tops3d.js", "js/line.js",
                                   "js/saved.js", "js/mydesigns.js", "js/script3d.js", "js/try-moves.js"],
                  "js/loops.js": ["js/design.js", "js/tops3d.js", "js/script3d.js"],
                  "js/standins.js": ["js/design.js", "js/loops.js", "js/saved.js"],
                  "js/build.js": ["js/design.js", "js/remake.js", "js/saved.js", "js/standins.js"],
                  "js/renders.js": ["js/design.js", "js/loops.js", "js/saved.js"],
                  "js/story.js": ["js/design.js", "js/loops.js", "js/saved.js"],
                  "js/terms.js": ["js/renders.js"],
                  "js/bar.js": ["js/design.js", "js/piece.js", "js/saved.js", "js/mydesigns.js"]}


# data a module names by its address, stamped the same way: the printed board face and the tops' glyphs every 2D
# board and every piece standing alone draw from (src/face_web.py), named for every page's <use> elements
MODULE_DATA = {"js/try-moves.js": ["data/board-face.svg", "data/board-face-hans.svg", "data/board-face-hant.svg",
                                   "data/board-face-yue.svg"],
               "js/piece.js": ["data/tops.svg", "data/tops-bronze.svg", "data/tops-seal.svg", "data/tops-modern.svg"],
               "js/charcard.js": ["data/forms.svg"]}


def digest(text):
    import hashlib
    return hashlib.sha256(text.encode("utf-8") if isinstance(text, str) else text).hexdigest()[:10]


def stamped_modules():
    """Each module in MODULE_IMPORTS with its imports pointed at ?v=<hash of the imported file>."""
    out = {}
    for mod, deps in MODULE_IMPORTS.items():
        text = open(os.path.join(DOCS, mod), encoding="utf-8").read()
        for dep in deps:
            v = digest(out[dep] if dep in out else open(os.path.join(DOCS, dep), "rb").read())
            name = re.escape(os.path.basename(dep))
            text = re.sub(r"""(["']\./%s)(\?v=[^"']*)?(["'])""" % name, r"\1?v=%s\3" % v, text)
        for dep in MODULE_DATA.get(mod, []):
            v = digest(open(os.path.join(DOCS, dep), "rb").read())
            text = re.sub(r"(%s)\?v=[0-9a-f]*" % re.escape(dep), r"\g<1>?v=" + v, text)
        out[mod] = text
    return out


def stamp(html, page=None, modules=None):
    """Point every stylesheet and script at ?v=<hash of its contents>, so a changed file is never served stale; and give
    a page its hreflang alternates (the same page in each language), generated rather than written by hand. modules:
    the stamped text of the modules in MODULE_IMPORTS, which is what the site serves."""
    for asset in ASSETS:
        if not os.path.exists(os.path.join(DOCS, asset)):
            continue
        v = digest((modules or {}).get(asset) or open(os.path.join(DOCS, asset), "rb").read())
        html = re.sub(r"(%s)\?v=[^\"'#]*" % re.escape(asset), r"\1?v=" + v, html)  # a <use>'s #id stays
    # the release every download and release link names: pyproject.toml's version (a pre-release never answers
    # /releases/latest, so links name the tag)
    import tomllib
    version = "v" + tomllib.load(open(os.path.join(ROOT, "pyproject.toml"), "rb"))["project"]["version"]
    html = re.sub(r"(releases/(?:download|tag)/)v\d+\.\d+\.\d+", r"\g<1>" + version, html)
    html = re.sub(r'(<span class="t">Release</span> )v\d+\.\d+\.\d+', r"\g<1>" + version, html)
    if page:
        here = "" if page == "index.html" else page
        alt = "\n".join('<link rel="alternate" hreflang="%s" href="%s%s%s">' % (tag, SITE, d and d + "/", here)
                        for d, tag, _, _ in LANGUAGES)
        html = re.sub(r'(<link rel="alternate" hreflang="[^"]+" href="[^"]*">\n?)+', "", html)
        html = html.replace("</title>\n", "</title>\n" + alt + "\n", 1)
        html = MENU_LINKS.sub(lambda m: menu_links(here), html)
    return html


# the language menu's links in the bar: one per language, in LANGUAGES' order, generated on every page so a language
# added there appears in every menu (the English pages' here; src/i18n.py points them at the page in each language)
MENU_LINKS = re.compile(r'(<a (?:aria-current="true" )?data-short="[^"]*" href="[^"]*" hreflang="[^"]*" lang="[^"]*"'
                        r'(?: aria-current="true")?>[^<]*</a>)+')


def menu_links(here):
    """The English page's menu links: the same page in each language, English the current one."""
    return "".join('<a data-short="%s" href="%s" hreflang="%s" lang="%s"%s>%s</a>' % (
        short, (d + "/" if d else "") + here if d or here else "./", tag, tag,
        ' aria-current="true"' if tag == "en" else "", name) for d, tag, name, short in LANGUAGES)


# The fonts: subsets of exactly the characters each language's pages can show, cut from the fonts' own files by
# src/fonts.py (`just fonts`) into docs/fonts/ and served with the site. Served whole, LXGW WenKai TC came in ~230
# slices of about 75 kB, and a page that showed a few dozen Chinese characters pulled a slice for nearly each one: 2-3.7
# MB of fonts a page on a phone; then Google Fonts' text= subsets, behind three stylesheets from another origin that
# held every first paint, and on the Simplified pages the mainland cut from jsDelivr in ~60 kB slices (0.8-1.8 MB a
# page).
# Now each language has one sheet of its own (docs/fonts/<language>.css: each face with the characters it holds as its
# unicode-range, so a page fetches only the faces it sets), shared by its pages, and the faces a first screen sets are
# preloaded. A page that shows a character no subset was asked for fails the check (`just fonts`, then `just i18n`).
FONTS = os.path.join(DOCS, "fonts")
FONT_START = "<!-- fonts: src/i18n.py writes this from docs/fonts/fonts.json (src/fonts.py) -->"
FONT_END = "<!-- /fonts -->"
FONT_OLD = re.compile(r'<link (?:href="https://fonts\.googleapis\.com/css2\?[^"]*" rel="stylesheet"|'
                      r'href="https://cdn\.jsdelivr\.net/npm/lxgw-wenkai-webfont@[^"]*" rel="stylesheet"|'
                      r'rel="preconnect" href="https://fonts\.(?:googleapis|gstatic)\.com"(?: crossorigin)?|'
                      r'(?:crossorigin="" )?href="https://fonts\.(?:googleapis|gstatic)\.com" rel="preconnect")/?>\n?')
FONT_BLOCK = re.compile(re.escape(FONT_START) + r".*?" + re.escape(FONT_END) + r"\n?", re.S)
FONT_LINK = FONT_BLOCK  # what font_chars() leaves out of a page's own text
CJK_FROM = 0x2E80  # Latin, punctuation and symbols below; CJK (and full-width forms) above
FONT_DIRS = {"en": "en", "zh-Hant": "zh-hant", "zh-Hans": "zh-hans", "yue-Hant": "yue"}
# the faces a first screen sets, fetched with the page rather than once its sheet is read: the body's and the kaishu's
# Latin, and on the English pages the Chinese every page head carries. A Chinese page's Chinese faces (~300 kB a
# weight; the Simplified's mainland cut, its Latin too) would hold up its first paint: it preloads its own
# first-screen faces instead (FIRST, below), and of the Latin faces (latin()) just those its first screen draws from
# or sets its lines with (these, where it hasn't been measured); its whole faces come as its text asks for them
PRELOAD = {"en": ["sans-latin-400", "kai-latin-400", "kai-latin-700", "kai-en-400"],
           "zh-Hant": ["sans-latin-400", "kai-latin-400", "kai-latin-700"],
           "yue-Hant": ["sans-latin-400", "kai-latin-400", "kai-latin-700"],
           "zh-Hans": ["sans-latin-400"]}
# The first screen (2026-12-04): each Chinese page has faces of its own with just the characters it shows before a
# scroll, at phone and desktop sizes, and every one its head carries (FIRST_HEAD: the bar, the page head with its mark,
# title, lede and buttons, Play's title, the chapters' strip; shown or not, but never a closed menu's contents or a
# screen reader's words). src/first_screen.py measures them in a browser into data/first-screen.json (by the font each
# is set in), src/fonts.py cuts them (docs/fonts/first/), and each page preloads them and declares them after its
# language's sheet: the same families, those characters their unicode-range, so they are the ones drawn for them (of
# faces whose ranges overlap, the last declared is asked first), the first frame is the last, and the whole faces draw
# the rest of the page as they come. A head that shows a character they weren't cut for fails the check.
FIRST = os.path.join(ROOT, "data", "first-screen.json")
# A page's first-screen faces are preloaded by a script before the sheet (one after it would wait for it), unless every
# whole face they stand in for came over the line in the last 10 minutes (GitHub Pages' max-age): then the cache has
# them, they draw those characters till these come (swap), and a preload would only take the line from the page as it
# loads (a warm navigation's first paint +90-120 ms, measured). Each whole face that comes over the line is stamped
# (localStorage xq-font:<file>?v=<sha>) as its download ends (a resource observer: WebKit fires no loadingdone).
FIRST_PRELOAD = ("(function(f,w){var d=document,s,n=Date.now(),c;try{s=localStorage;c=w.every(function(u){return "
                 "n-s.getItem('xq-font:'+u)<6e5})}catch(e){}if(!c)f.forEach(function(h){var l=d.createElement('link');"
                 "l.rel='preload';l.as='font';l.type='font/woff2';l.crossOrigin='anonymous';l.href=h;"
                 "d.head.appendChild(l)});try{new PerformanceObserver(function(l){l.getEntries().forEach(function(r){"
                 "var u=r.name.split('/fonts/')[1];if(u&&/^[^/]*\\.woff2/.test(u)&&r.transferSize>0)"
                 "s.setItem('xq-font:'+u,n)})}).observe({type:'resource',buffered:true})}catch(e){}})")
FIRST_HEAD = "header.site-nav, .phead, .play-title, .lede, .strip-pin"
# pages with no first-screen faces of their own, each with why (src/first_screen.py doesn't measure them, and
# `just perf-budget --first` doesn't hold them): they preload their language's Latin faces, as an English page does
UNMEASURED = {"offline.html": "served only by Play's worker (sw.js), from its cache, which keeps its language's whole "
                              "faces too: first-screen faces are for a first paint over the line"}
FIRST_SKIP = ".sr, script, style, template, noscript, details:not([open]) > :not(summary)"
# swap, as the whole faces: a reader coming from another page of the site has the whole faces in the cache, and while
# this page's own first-screen faces come, the cached whole face draws its characters, the same glyphs (with block
# they stayed unseen ~0.8 s on Slow 4G, measured). On a cold load they come before the first paint where the line is
# shared evenly (as DevTools' throttling shares it); a server that sends the stylesheets first (HTTP/2 priorities,
# emulated locally) brings them ~0.2-0.5 s after it on Slow 4G, and that long the head is in a fallback (was 3.5-4.3 s)
FIRST_DISPLAY = "swap"
# data fields a language's pages never show (zh() picks *_zh on Traditional pages, *_zh_hans on Simplified, the English
# otherwise; the color catalog names a color in each language;
# otherwise; *_yue on the Cantonese pages, falling back to *_zh)
NOT_SHOWN = {"en": re.compile(r"(_zh|_zh_hans|_yue|^zh_hans|^zh_hant)$"),
             "zh-Hant": re.compile(r"(_zh_hans|_yue|^zh_hans)$"), "zh-Hans": re.compile(r"(_yue)$"),
             "yue-Hant": re.compile(r"(_zh_hans|^zh_hans)$")}


def strings(o, skip):
    """Every string in a JSON value, leaving out the fields whose key matches skip."""
    if isinstance(o, dict):
        for k, v in o.items():
            if not skip.search(k):
                yield from strings(v, skip)
    elif isinstance(o, list):
        for x in o:
            yield from strings(x, skip)
    elif isinstance(o, str):
        yield o


def font_chars(pages, data, tag):
    """What a language's pages can show: their own text (with the scripts' strings and the translations they carry),
    the shared scripts and stylesheets, the data they render, and all of printable ASCII."""
    text = "".join(FONT_LINK.sub("", p) for p in pages)
    for folder in ("js", "css"):
        for f in sorted(os.listdir(os.path.join(DOCS, folder))):
            text += open(os.path.join(DOCS, folder, f), encoding="utf-8").read()
    for d in data:
        text += "".join(strings(json.loads(d), NOT_SHOWN[tag]))
    chars = set(text) | {chr(i) for i in range(32, 127)}
    # everything but control characters: not isprintable(), which also drops the ideographic space in 楚河　漢界
    return sorted(c for c in chars if unicodedata.category(c) != "Cc")


def font_groups(outputs):
    """Each language's pages and the characters they can show: {tag: (paths, chars)}."""
    data = [outputs[os.path.join(DOCS, "data", f)] for f in ("set.json", "studio.json", "bambu-pla.json")]
    groups = {"en": [os.path.join(DOCS, p) for p in PAGES + ["404.html"]]}
    for d, tag in LANGS.items():
        groups[tag] = [os.path.join(DOCS, d, p) for p in PAGES]
    return {tag: (paths, font_chars([outputs[p] for p in paths], data, tag)) for tag, paths in groups.items()}


def latin(face):
    """A face of Latin, punctuation and symbols only (a few kB, preloaded whole where a first screen uses it), not one
    of a language's Chinese faces (~300 kB a weight, which a first screen has its own cuts of)."""
    return all(ord(c) < CJK_FROM for c in face["chars"])


def first_head(soup):
    """The characters a page's head carries (FIRST_HEAD, without FIRST_SKIP), shown or not."""
    skip = {id(e) for e in soup.select(FIRST_SKIP)}
    chars = set()
    for region in soup.select(FIRST_HEAD):
        for s in region.find_all(string=True):
            if type(s).__name__ == "NavigableString" and not any(id(p) in skip for p in s.parents):
                chars.update(s)
    return "".join(sorted(c for c in chars if not c.isspace() and unicodedata.category(c) != "Cc"))


def first_faces(entries, faces, tag):
    """The faces a first screen draws from, and what from each: {face file: characters}. entries: {"<weight> <style> |
    <font-family>": characters}, as src/first_screen.py measured them. As the browser picks (CSS Fonts' matching): in
    the first family of the stack that has the character, its faces of that style (or, with none, the upright), then
    of the weight nearest as CSS counts it, the one that holds it. And each stack's first font, which sets its lines
    even where it draws nothing: the face that holds the space (a line's height and baseline are its, a ch its 0's).
    Where that face is Latin and draws nothing else here, its space and 0 go to the Chinese face of its family, weight
    and style that does draw here: cut from the same font, a first-screen face holding them is the lines' first font
    itself (asked first for the space), and the Latin face needn't come before the first paint."""
    mine = [f for f in faces if tag in f["langs"]]
    out = {}

    def nearest(weights, d):
        if 400 <= d <= 500:
            order = sorted(w for w in weights if d <= w <= 500) + sorted((w for w in weights if w < d), reverse=True)
            order += sorted(w for w in weights if w > 500)
        elif d < 400:
            order = sorted((w for w in weights if w <= d), reverse=True) + sorted(w for w in weights if w > d)
        else:
            order = sorted(w for w in weights if w >= d) + sorted((w for w in weights if w < d), reverse=True)
        return order[0]

    def face(families, weight, style, c):
        for family in families:
            own = [f for f in mine if f["family"] == family]
            own = [f for f in own if f["style"] == style] or [f for f in own if f["style"] == "normal"] or own
            if own:
                w = nearest({f["weight"] for f in own}, weight)
                held = [f for f in own if f["weight"] == w and c in f["chars"]]
                if held:
                    return held[0]
    firsts = []
    for key, chars in entries.items():
        look, stack = key.split(" | ", 1)
        weight, style = look.split()
        weight = int(weight)
        families = [s.strip().strip("\"'") for s in stack.split(",")]
        for c in chars:
            f = face(families, weight, style, c)
            if f:
                out.setdefault(f["file"], set()).add(c)
        first = face(families, weight, style, " ")
        if first:
            firsts.append(first)
    by = {f["file"]: f for f in mine}
    for first in firsts:
        metric = {c for c in " 0" if c in first["chars"]}
        kin = [by[k] for k in out if not latin(by[k]) and (by[k]["family"], by[k]["weight"], by[k]["style"]) == (
            first["family"], first["weight"], first["style"])]
        if latin(first) and not out.get(first["file"], set()) - metric and kin:
            out[kin[0]["file"]].update(metric)
        else:
            out.setdefault(first["file"], set()).update(metric)
    return {k: "".join(sorted(v)) for k, v in out.items()}


def code_ranges(chars):
    """A face's characters as a unicode-range: runs of code points, each a single one or a span."""
    cps, out = sorted(ord(c) for c in chars), []
    for cp in cps:
        if out and cp == out[-1][1] + 1:
            out[-1][1] = cp
        else:
            out.append([cp, cp])
    return ",".join("U+%X" % a if a == b else "U+%X-%X" % (a, b) for a, b in out)


def first_sha():
    """data/first-screen.json's sha-256, which docs/fonts/fonts.json records for the first-screen faces cut from it."""
    return hashlib.sha256(open(FIRST, "rb").read()).hexdigest() if os.path.exists(FIRST) else None


def set_fonts(outputs, missing, heads=None):
    """Each language's @font-face sheet (docs/fonts/<language>.css) and every page's links to it, with the faces its
    first screen sets preloaded, from docs/fonts/fonts.json; a Chinese page's own first-screen faces preloaded first
    and declared after the sheet (FIRST). A character a page shows that no subset was asked for is named, as a missing
    translation is (`just fonts` cuts the subsets again), and so is one its head shows (heads: {(tag, page): its
    characters}, first_head()) that its first screen wasn't measured with (`just first-screen`)."""
    path = os.path.join(FONTS, "fonts.json")
    manifest = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {"asked": {}, "faces": []}
    faces = {f["file"][:-len(".woff2")]: f for f in manifest["faces"]}
    measured = json.load(open(FIRST, encoding="utf-8"))["pages"] if os.path.exists(FIRST) else {}
    if manifest.get("first_screen") != first_sha():
        missing.append(("first screen", "docs/fonts/first/ wasn't cut from this data/first-screen.json: "
                        "run `just fonts`"))
    url = lambda f: "%s?v=%s" % (f["file"], f["sha"][:10])
    rule = ('@font-face{font-family:"%s";font-style:%s;font-weight:%d;font-display:%s;'
            'src:url(%s) format("woff2");unicode-range:%s}\n')
    preload = lambda href: '<link rel="preload" href="%s" as="font" type="font/woff2" crossorigin>\n' % href
    for tag, (paths, chars) in font_groups(outputs).items():
        new = sorted(set(chars) - set(manifest["asked"].get(tag, "")))
        if new:
            missing.append(("fonts", "%s shows %s, which its fonts weren't cut for: run `just fonts`, then `just i18n`"
                            % (tag, "".join(new))))
        name = FONT_DIRS[tag]
        mine = [f for f in manifest["faces"] if tag in f["langs"]]
        sheet = "/* %s's fonts: src/i18n.py writes this from fonts.json (src/fonts.py); licenses: OFL-*.txt */\n" % tag
        sheet += "".join(rule % (f["family"], f["style"], f["weight"], "swap", url(f), code_ranges(f["chars"]))
                         for f in mine)
        css = os.path.join(FONTS, name + ".css")
        outputs[css] = sheet
        up = "" if tag == "en" else "../"
        for p in paths:
            page = os.path.basename(p)
            own = [f for f in manifest.get("first", []) if f["lang"] == tag and f["page"] == page]
            shared = [k for k in PRELOAD[tag] if k in faces]
            if tag != "en" and page not in UNMEASURED:
                shown = measured.get(tag, {}).get(page)
                if shown is None:
                    missing.append(("first screen", "%s %s: no first screen measured: run `just first-screen`"
                                    % (tag, page)))
                else:  # the Latin faces its first screen draws from or sets its lines with
                    drawn = first_faces(shown, manifest["faces"], tag)
                    shared = sorted((k for k, f in faces.items() if f["file"] in drawn and latin(f)),
                                    key=lambda k: PRELOAD["en"].index(k) if k in PRELOAD["en"] else 99)
                    # its Chinese (its Latin is the Latin faces', preloaded whole: an untranslated word isn't this)
                    new = sorted({c for c in (heads or {}).get((tag, page), "") if ord(c) >= CJK_FROM}
                                 - set("".join(shown.values())))
                    if new:
                        missing.append(("first screen", "%s %s: its head shows %s, which its first-screen faces "
                                        "weren't cut for: run `just first-screen`" % (tag, page, "".join(new))))
            block = FONT_START + "\n"
            if own:  # first, unless the cache has the whole faces they stand in for (FIRST_PRELOAD)
                block += "<script>%s(%s,%s)</script>\n" % (FIRST_PRELOAD, json.dumps(
                    [up + "fonts/" + url(f) for f in own]), json.dumps(sorted({url(faces[f["of"][:-6]]) for f in own})))
            block += "".join(preload(up + "fonts/" + url(faces[k])) for k in shared) + \
                '<link rel="stylesheet" href="%sfonts/%s.css?v=%s">\n' % (up, name, digest(sheet))
            if own:  # after the sheet, so they are asked first for their characters
                block += "<style>/* this page's first screen in faces of its own (src/fonts.py) */\n" + "".join(
                    rule % (f["family"], f["style"], f["weight"], FIRST_DISPLAY, up + "fonts/" + url(f),
                            code_ranges(f["chars"])) for f in own) + "</style>\n"
            block += FONT_END + "\n"
            html = FONT_OLD.sub("", outputs[p])
            at = FONT_BLOCK.search(html)
            if at:
                html = html[:at.start()] + block + html[at.end():]
            else:  # (the first time: before the page's own stylesheets, where the old links were)
                first = re.search(r'<link (?:rel="stylesheet" )?href="(?:\.\./)?css/', html).start()
                html = html[:first] + block + html[first:]
            outputs[p] = html


def with_bibliography(page):
    """sources.html with its bibliography (src/refs.py bibliography_html()) written between its two markers."""
    sys.path.insert(0, os.path.join(ROOT, "src"))
    import refs
    data = json.load(open(os.path.join(ROOT, "data", "set.json"), encoding="utf-8"))
    a, b = page.index(refs.BIB_START), page.index(refs.BIB_END) + len(refs.BIB_END)
    return page[:a] + refs.bibliography_html(data) + page[b:]


def with_card(page):
    """rules-card.html with the table talk card's two sides written between their markers (src/card.py: its words from
    data/set.json, its size from src/board.py, its QR code by segno)."""
    sys.path.insert(0, os.path.join(ROOT, "src"))
    import card
    return card.with_card(page)


FORMS_START = "<!-- forms: src/i18n.py writes the ancient forms this page draws here, from docs/data/forms.svg -->"
FORMS_END = "<!-- /forms -->"


def with_forms(page):
    """A page with the ancient forms it draws written between its forms markers, inline, so they draw with the page's
    first paint: the outlines it <use>s (href="#f-…") and the strokes its script writes them with (data-strokes,
    each a form's id: its group f-<form>-strokes), from docs/data/forms.svg (src/forms.py, by src/face_web.py). A page
    without the markers is returned as it is."""
    if FORMS_START not in page:
        return page
    sheet = open(os.path.join(DOCS, "data", "forms.svg"), encoding="utf-8").read()
    have = {}
    for m in re.finditer(r'<path id="(f-[a-z-]+)"[^>]* d="([^"]*)"/>', sheet):
        have[m.group(1)] = '<path id="%s" d="%s"/>' % (m.group(1), m.group(2))
    for m in re.finditer(r'<g id="(f-[a-z-]+-strokes)">(.*?)</g>', sheet):  # (the strokes' names stay on the sheet:
        # a page never shows them, and every character a page carries goes into its font subset)
        have[m.group(1)] = '<g id="%s">%s</g>' % (m.group(1), re.sub(r' data-n="[^"]*"', "", m.group(2)))
    used = set(re.findall(r'href="#(f-[a-z-]+)"', page))
    for group in re.findall(r'data-strokes="([^"]*)"', page):
        used |= {"f-%s-strokes" % f for f in group.split()}
    unknown = sorted(u for u in used if u not in have)
    if unknown:
        sys.exit("%s: no such form in docs/data/forms.svg (run `just i18n`)" % ", ".join(unknown))
    block = ('%s<svg id="xq-forms" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">'
             "<defs>%s</defs></svg>%s" % (FORMS_START, "".join(have[u] for u in sorted(used)), FORMS_END))
    a, b = page.index(FORMS_START), page.index(FORMS_END) + len(FORMS_END)
    return page[:a] + block + page[b:]


# Play as an app from the Home Screen (Alex, 2026-12-04: "so that I can use the add to home screen button to treat it
# sort of like a little web app"): a manifest for each language, beside its play.html, which links it. It opens that
# language's Play at ?full (the full layout, js/play-state.js), standalone (iOS shows only the status bar either way,
# and Android's fullscreen would hide its clock and bars from a board game); its scope is that language's directory, so
# the rest of the site opens inside the app too: an app from the Home Screen may keep storage of its own (iOS's are said
# to), and the Design page inside it is how its reader makes a design it wears (a Play-only scope would send the Design
# page to the system's browser view, whose storage isn't known to be the app's). Its name is the page's title, its label
# on the Home Screen the page's apple-mobile-web-app-title, both in the language; its icons are the site's
# (src/icons.py), on the site's brown, which is also its color while it opens: a manifest is a file, read once when the
# app is added, so it can't wear the reader's design (the page itself does, from its first frame, and its theme-color
# follows the design's ground: js/play.js).
WEBAPP_ICONS = [("img/icon-192.png", "192x192", "any"), ("img/icon-512.png", "512x512", "any"),
                ("img/icon-maskable-512.png", "512x512", "maskable")]


def webapp(d, tag, soup):
    """The manifest of Play's app in one language (d: its directory, "" for English), from its page as served."""
    up = "../" if d else ""
    color = soup.find("meta", attrs={"name": "theme-color"})["content"]
    return json.dumps({
        "id": "/" + (d + "/" if d else "") + "play.html?full",
        "name": soup.title.get_text(),
        "short_name": soup.find("meta", attrs={"name": "apple-mobile-web-app-title"})["content"],
        "lang": tag,
        "start_url": "play.html?full",
        "scope": "./",
        "display": "standalone",
        "background_color": color,
        "theme_color": color,
        "icons": [{"src": up + src, "sizes": size, "type": "image/png", "purpose": purpose}
                  for src, size, purpose in WEBAPP_ICONS],
    }, ensure_ascii=False, indent=1) + "\n"


def load(path):
    return json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {"units": {}, "js": {}}


def tables(zh, yue):
    """Each generated language's translations, {tag: {"units": …, "js": …}}: the Traditional's for both Chinese scripts
    (the Simplified is converted as it is shown), and the Cantonese with each "=zh-Hant" made the Traditional's text. A
    marked key the Traditional lacks is left out, so it is missing in both."""
    def resolved(section):
        base = zh.get(section, {})
        return {k: base[k] if v == SAME else v for k, v in yue.get(section, {}).items() if v != SAME or k in base}
    hant = {"units": zh.get("units", {}), "js": zh.get("js", {})}
    return {"zh-Hant": hant, "zh-Hans": hant, "yue-Hant": {"units": resolved("units"), "js": resolved("js")}}


def shown(tag, text):
    """A translation as its language's pages show it: the Simplified converted from the Traditional, «…» kept as written
    and its marks dropped."""
    return keep(to_simplified(text) if tag == "zh-Hans" else text)


def build(check=False, zh=None, yue=None):
    """Every generated file, the keys missing a translation and the translations no longer used. zh and yue stand in
    for the two tables (a test drops a key and expects it named); by default they are read from data/i18n/."""
    zh = load(SOURCE) if zh is None else zh
    yue = load(YUE) if yue is None else yue
    tab = tables(zh, yue)
    table_of = {"zh-Hant": "zh-Hant", "zh-Hans": "zh-Hant", "yue-Hant": "yue"}  # the file each language reads
    used, missing, heads = {"zh-Hant": set(), "yue": set()}, [], {}
    modules = stamped_modules()
    outputs = {os.path.join(DOCS, mod): text for mod, text in modules.items()}
    for page in PAGES + ["404.html"]:  # the English pages get fresh asset stamps (and alternates) too
        path = os.path.join(DOCS, page)
        outputs[path] = with_forms(stamp(open(path, encoding="utf-8").read(), page if page in PAGES else None, modules))
    # the Sources page, from the footnotes' own records (src/refs.py), before it is translated
    sources = os.path.join(DOCS, "sources.html")
    outputs[sources] = with_bibliography(outputs[sources])
    # the table talk card's two sides (src/card.py), the same on every language's page
    card = os.path.join(DOCS, "rules-card.html")
    outputs[card] = with_card(outputs[card])
    english_play = BeautifulSoup(outputs[os.path.join(DOCS, "play.html")], "html.parser")
    outputs[os.path.join(DOCS, "play.webmanifest")] = webapp("", "en", english_play)
    for page in PAGES:
        english = outputs[os.path.join(DOCS, page)]
        for d, tag in LANGS.items():
            tr, mine = tab[tag]["units"], table_of[tag]
            soup = BeautifulSoup(english, "html.parser")
            for el in units(soup):
                key = inner(el)
                if key not in tr:
                    missing.append((mine, key))
                    continue
                used[mine].add(key)
                el.clear()
                el.append(BeautifulSoup(shown(tag, tr[key]), "html.parser"))
            for el, a, v in attr_units(soup):
                if v not in tr:
                    missing.append((mine, v))
                    continue
                used[mine].add(v)
                el[a] = shown(tag, tr[v])
            soup.find("html")["lang"] = tag
            if tag == "zh-Hans":
                simplify(soup)
            if tag in READINGS:
                cantonese(soup)
            redirect = soup.find(id="lang-redirect")
            if redirect:
                redirect.decompose()  # only the English pages send a Chinese browser on
            rewrite_urls(soup)
            base = soup.find("base")
            if base is not None:  # (the offline page's, served at any address in its scope: its own directory)
                base["href"] = "/%s/" % d
            here = "" if page == "index.html" else page
            for a in soup.select(".langs a[hreflang]"):  # the switch: the same page in each language
                code = a["hreflang"]
                a["href"] = "../" + (DIRS[code] + "/" if DIRS[code] else "") + here
                if code == tag:
                    a["aria-current"] = "true"
                elif a.has_attr("aria-current"):
                    del a["aria-current"]
            summary = soup.select_one(".langs summary")  # the dropdown's button: 中 / EN, named for readers
            if summary is not None:
                summary["aria-label"] = "语言" if tag == "zh-Hans" else "語言"
            js = {k: shown(tag, v) for k, v in tab[tag]["js"].items()}
            script = soup.new_tag("script")
            script.string = "window.XQ_LANG=%s;window.XQ_T=%s;" % (json.dumps(tag), json.dumps(js, ensure_ascii=False))
            soup.find("head").append(script)
            heads[(tag, page)] = first_head(soup)
            outputs[os.path.join(DOCS, d, page)] = str(soup)
            if page == "play.html":
                outputs[os.path.join(DOCS, d, "play.webmanifest")] = webapp(d, tag, soup)
    # the scripts' strings: every one the Traditional translates, the Cantonese translates too (or marks the same)
    missing += [("yue js", k) for k in zh.get("js", {}) if k not in tab["yue-Hant"]["js"]]
    js_orphans = [("yue js", k) for k in yue.get("js", {}) if k not in zh.get("js", {})]
    outputs[os.path.join(DOCS, "data", "set.json")] = site_data(yue.get("data", {}))
    # the lid's move diagrams, which each piece card in the guide draws (src/guide.py inlays the same file)
    outputs[os.path.join(DOCS, "data", "move-guide.json")] = open(os.path.join(ROOT, "data", "move-guide.json"),
                                                                  encoding="utf-8").read()
    # the Learn page's strategy board: its positions and the openings' moves (js/lessons.js)
    outputs[os.path.join(DOCS, "data", "lessons.json")] = open(os.path.join(ROOT, "data", "lessons.json"),
                                                               encoding="utf-8").read()
    outputs.update(studio_data())
    set_fonts(outputs, missing, heads)
    # Play offline: each language's service worker, from the files its Play loads as they are served (src/offline.py)
    sys.path.insert(0, os.path.join(ROOT, "src"))
    import offline
    outputs.update(offline.workers(DOCS, outputs, list(LANGS)))
    lock, stale, data_missing, data_orphans = data_lock(yue.get("data", {}))
    outputs[DATA_LOCK] = json.dumps(lock, ensure_ascii=False, indent=1, sort_keys=True) + "\n"
    missing = list(dict.fromkeys(missing)) + data_missing
    missing += [("data", "%s (the English changed, its %s didn't)" % (path, lang)) for lang, path in stale]
    orphans = [(t, k) for t, keys in (("zh-Hant", zh.get("units", {})), ("yue", yue.get("units", {})))
               for k in keys if k not in used[t]] + js_orphans + data_orphans
    return outputs, missing, orphans


def data_pairs(data):
    """Every *_zh field in data/set.json beside the English it translates: {"pieces/horse/red/story": (en, zh)}."""
    out = {}
    def walk(o, path):
        if isinstance(o, dict):
            for k, v in o.items():
                if k.endswith("_zh") and isinstance(v, str) and isinstance(o.get(k[:-3]), str):
                    out["/".join(path + [k[:-3]])] = (o[k[:-3]], v)
                elif isinstance(v, (dict, list)):
                    walk(v, path + [k])
        elif isinstance(o, list):
            for i, x in enumerate(o):
                name = x.get("id") or x.get("name") or x.get("en") if isinstance(x, dict) else None
                walk(x, path + [str(name or i)])
    walk(data, [])
    return out


def stale_pairs(lock, pairs, yue=None):
    """The data's counterpart of a missing page translation: a field whose English changed while its Chinese stayed
    the same. pairs: {path: (English, Traditional)}; yue: {path: Cantonese as shown}, when the Cantonese is held too.
    Returns the new lock (fingerprints of the English and each translation) and the stale paths (a Cantonese one as
    "yue:<path>"). A field with any stale translation keeps its whole old entry, so the English change stays visible to
    every language until each is translated again; a language a field's entry doesn't hold yet is taken as it is."""
    import hashlib
    fp = lambda t: hashlib.sha1(t.encode("utf-8")).hexdigest()[:12]
    new, stale = {}, []
    for path, (en, zh) in sorted(pairs.items()):
        cur = {"en": fp(en), "zh": fp(zh)}
        if yue is not None and path in yue:
            cur["yue"] = fp(yue[path])
        old = lock.get(path)
        moved = old and old["en"] != cur["en"]
        late = [k for k in ("zh", "yue") if moved and k in cur and k in old and old[k] == cur[k]]
        stale += [path if k == "zh" else "yue:" + path for k in late]
        new[path] = old if late else cur
    return new, stale


def yue_data(yue, pairs):
    """yue.json's "data" as the pages show it ({path: Cantonese}, each "=zh-Hant" made the Traditional), with the paths
    it lacks and the ones it holds that data/set.json doesn't."""
    shown_ = {p: keep(pairs[p][1] if v == SAME else v) for p, v in yue.items() if p in pairs}
    return shown_, sorted(p for p in pairs if p not in yue), sorted(p for p in yue if p not in pairs)


def data_lock(yue=None):
    """The data lock, stale fields, and the data's Cantonese gaps and orphans (both as (table, key) for the check)."""
    data = json.load(open(os.path.join(ROOT, "data", "set.json"), encoding="utf-8"))
    lock = json.load(open(DATA_LOCK, encoding="utf-8")) if os.path.exists(DATA_LOCK) else {}
    pairs = data_pairs(data)
    shown_, lacking, extra = yue_data(yue or {}, pairs)
    new, stale = stale_pairs(lock, pairs, shown_)
    stale = [("Cantonese" if s.startswith("yue:") else "Chinese", s[4:] if s.startswith("yue:") else s) for s in stale]
    return new, stale, [("yue data", p) for p in lacking], [("yue data", p) for p in extra]


def site_data(yue=None):
    """data/set.json for the website: every *_zh field (Traditional) gains a *_zh_hans twin (Simplified), and every
    translated field a *_yue one (Cantonese, from yue.json's "data" by the field's path, as data_pairs() names it)."""
    data_src = json.load(open(os.path.join(ROOT, "data", "set.json"), encoding="utf-8"))
    cantonese_, _, _ = yue_data(yue or {}, data_pairs(data_src))

    def walk(o, path):
        if isinstance(o, dict):
            out = {}
            for k, v in o.items():
                out[k] = walk(v, path + [k])
                if k.endswith("_zh") and isinstance(v, str):
                    out[k] = keep(v)
                    out[k + "_hans"] = keep(to_simplified(v))
                    where = "/".join(path + [k[:-3]])
                    if isinstance(o.get(k[:-3]), str) and where in cantonese_:
                        out[k[:-3] + "_yue"] = cantonese_[where]
            return out
        if isinstance(o, list):
            out = []
            for i, x in enumerate(o):
                name = x.get("id") or x.get("name") or x.get("en") if isinstance(x, dict) else None
                out.append(walk(x, path + [str(name or i)]))
            return out
        return o
    data = walk(data_src, [])
    # both scripts of every saying and reading mark, so a popover can lead with the page's own script
    for p in data["pieces"]:
        for side in ("red", "black"):
            sy = p[side]["saying"]
            sy["hant"] = sy["trad"]
            sy["hans"] = sy["text"] if side == "red" else to_simplified(sy["trad"])  # red's sayings are simplified
    for m in data["site_marks"]:
        m["hans"] = to_simplified(m["text"])
    # the table talk's Cantonese word in Simplified, for the Simplified pages' lines (js/terms.js XQ_LINES; the Mandarin
    # word's own two forms are the data's, mandarin and mandarin_hant)
    for x in data["talk"]:
        x["cantonese_hans"] = to_simplified(x["cantonese"][0])
    # the guide's footnotes (src/refs.py): each piece side's sources, from the research records
    sys.path.insert(0, os.path.join(ROOT, "src"))
    import refs
    found = refs.refs(data)
    for p in data["pieces"]:
        for side in ("red", "black"):
            p[side]["refs"] = found[p["id"]][side]
    return json.dumps(data, ensure_ascii=False, indent=1) + "\n"


def studio_data():
    """The model studio's data for the website: Bambu's PLA colors as extracted (data/bambu-pla.json, which already
    names each color in both scripts), and data/studio.json with a Simplified twin for each theme's name."""
    out = {}
    src = os.path.join(ROOT, "data", "bambu-pla.json")
    out[os.path.join(DOCS, "data", "bambu-pla.json")] = open(src, encoding="utf-8").read()
    studio = json.load(open(os.path.join(ROOT, "data", "studio.json"), encoding="utf-8"))
    for theme in studio["themes"]:
        theme["name_zh_hans"] = keep(to_simplified(theme["name_zh"]))
        theme["name_zh"] = keep(theme["name_zh"])
    # each top form's file (src/top_sets.py) by the hash of its contents, so a remade form is never served stale
    forms = os.path.join(DOCS, "models", "tops")
    studio["tops"]["forms"] = {f[:-5]: digest(open(os.path.join(forms, f), "rb").read())
                               for f in sorted(os.listdir(forms)) if f.endswith(".json")}
    # and each script's print meshes (src/board_scripts.py) and its 2D face (src/face_web.py) the same way
    studio["scripts"]["sheets"] = {s: digest(open(os.path.join(DOCS, "data", "board-face-%s.svg" % s), "rb").read())
                                   for s in studio["scripts"]["ids"] if s != "mixed"
                                   and os.path.exists(os.path.join(DOCS, "data", "board-face-%s.svg" % s))}
    meshes = os.path.join(DOCS, "models", "script")
    studio["scripts"]["files"] = ({f[:-5]: digest(open(os.path.join(meshes, f), "rb").read())
                                   for f in sorted(os.listdir(meshes)) if f.endswith(".json")}
                                  if os.path.isdir(meshes) else {})
    out[os.path.join(DOCS, "data", "studio.json")] = json.dumps(studio, ensure_ascii=False, indent=1) + "\n"
    return out


if __name__ == "__main__":
    check = "--check" in sys.argv
    outputs, missing, orphans = build(check)
    if "--list" in sys.argv:
        json.dump(["%s: %s" % m for m in missing], sys.stdout, ensure_ascii=False, indent=1)
        sys.exit(0)
    print("%d units missing a translation, %d translations no longer used" % (len(missing), len(orphans)))
    if missing or orphans:
        # every one, by the table it belongs in (zh-Hant.json, yue.json's units and js, yue.json's data, or the lock)
        for table, key in missing:
            print("  missing [%s]:" % table, key)
        for table, key in orphans:
            print("  unused [%s]: " % table, key)
        sys.exit(1)
    for path, html in outputs.items():
        os.makedirs(os.path.dirname(path), exist_ok=True)
        if check:
            if not os.path.exists(path) or open(path, encoding="utf-8").read() != html:
                sys.exit("%s is out of date: run `just i18n`" % os.path.relpath(path, ROOT))
        else:
            open(path, "w", encoding="utf-8").write(html)
    print("ok" if check else "wrote %d pages" % len(outputs))

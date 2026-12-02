# /// script
# requires-python = ">=3.11"
# dependencies = ["beautifulsoup4==4.12.3", "opencc-python-reimplemented==0.1.7"]
# ///
"""The website in three languages: English (written by hand in docs/), and Traditional and Simplified Chinese,
generated from it into docs/zh-hant/ and docs/zh-hans/.

    uv run --script src/i18n.py           # build the Chinese pages and docs/data/ (set.json, the studio's data)
    uv run --script src/i18n.py --check   # fail if anything is missing, stale, or not rebuilt (CI runs this)

Translations live in data/i18n/zh-Hant.json, keyed by the English they translate (as gettext keys by its msgid):
change an English sentence and its translation goes missing, so the check fails until it is translated again.
Only Traditional is written by hand; Simplified is OpenCC's t2s conversion of it. Text inside «…» is kept exactly
(piece characters, deliberate 车/車 pairs) and the guillemets are dropped. The Traditional follows Hong Kong usage.

What gets translated:
- units: the innermost text blocks of each page (headings, paragraphs, list items, captions, buttons, links, …)
  that contain Latin letters, plus the alt/title/aria-label/content attributes that do;
- js: the strings the page scripts build at runtime, passed to them as window.XQ_T;
- data: the *_zh fields in data/set.json (piece stories, rules, glossary definitions…), to which this adds
  *_zh_hans versions in the website's copy, docs/data/set.json. data/move-guide.json (the lid's move diagrams, which
  the guide's piece cards draw) is copied beside it as it is.
"""

import json
import os
import re
import sys
import unicodedata
import urllib.parse
import warnings

from bs4 import BeautifulSoup, MarkupResemblesLocatorWarning
from opencc import OpenCC

ROOT = os.getcwd()
DOCS = os.path.join(ROOT, "docs")
# every hand-written English page except the 404 (which has no language twins)
PAGES = sorted(f for f in os.listdir(DOCS) if f.endswith(".html") and f != "404.html")
SITE = "https://xiangqi.alexnodeland.com/"
DATA_LOCK = os.path.join(ROOT, "data", "i18n", "data-lock.json")
LANGS = {"zh-hant": "zh-Hant", "zh-hans": "zh-Hans"}  # directory -> BCP 47 tag
SOURCE = os.path.join(ROOT, "data", "i18n", "zh-Hant.json")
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
                meta_text = el.get("name") == "description" or el.get("property") in ("og:title", "og:description")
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
            ("网址列", "地址栏"), ("「", "“"), ("」", "”"), ("『", "‘"), ("』", "’")]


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


SC_FONT = "https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/lxgwwenkai-%s.css"


def simplify(soup):
    """The Simplified pages: the mainland-standard cut of LXGW WenKai first (so 即 and 真 don't draw as 卽 and 眞),
    and the reading stacks in Simplified characters; their readings don't change."""
    head = soup.find("head")
    for weight in ("regular", "bold"):
        head.append(soup.new_tag("link", rel="stylesheet", href=SC_FONT % weight))
    style = soup.new_tag("style")
    style.string = (':root{--kai:"LXGW WenKai","LXGW WenKai TC","Noto Sans",serif;'
                    '--sans:"Noto Sans","LXGW WenKai","LXGW WenKai TC",system-ui,sans-serif}')
    head.append(style)
    # reading stacks, and the rules' characters (a stack of its own on Learn, a lone character on the rules card)
    for b in soup.select(".say .c > b, .ic:not(:has(.say))"):
        b.string = to_simplified(b.get_text())
    for sr in soup.select(".sr"):  # a stack's screen-reader label says what the stack now shows
        nxt = sr.find_next_sibling()
        if nxt is not None and "say" in nxt.get("class", []):
            sr.string = to_simplified(sr.get_text())
    for el in soup.select('.say[lang="zh-Hant"], .ic[lang="zh-Hant"]'):
        el["lang"] = "zh-Hans"  # what they now hold


def rewrite_urls(soup):
    """The Chinese pages sit one directory down: shared files are ../, the other page in the same language is not."""
    for el in soup.find_all(True):
        for a in ("src", "href", "poster", "data-poster", "data-src"):
            v = el.get(a)
            if not isinstance(v, str) or re.match(r"^(https?:|mailto:|#|/|data:)", v):
                continue
            if v == "./" or v.startswith("./#") or v.split("#")[0] in PAGES:
                continue  # a page of the site: the same page in this language
            el[a] = "../" + v
    el = soup.find("html")
    el["data-root"] = "../"


ASSETS = ["css/site.css", "css/materials.css", "css/guide.css", "css/studio.css", "css/card.css", "css/play.css",
          "css/sources.css", "css/build.css", "js/terms.js", "js/studio.js", "js/studio-download.js",
          "js/try-moves.js", "js/play.js", "js/lessons-ui.js", "js/piece.js", "js/bar.js", "data/tops.svg",
          "js/story.js", "data/forms.svg", "js/rail.js", "js/pause.js", "js/charcard.js"]


# a module's own imports, stamped the same way: the page names the module by its hash, but the files it imports would
# otherwise be served from a cache, old, beside the new module (try-moves.js needs moves.js's newest exports). In order:
# a module stamped here is stamped into the ones after it as it will be served, so one run settles every hash. play.js
# names its worker, play-worker.js, the same way.
MODULE_IMPORTS = {"js/piece.js": [], "js/charcard.js": ["js/piece.js"],
                  "js/try-moves.js": ["js/moves.js", "js/design.js", "js/piece.js"],
                  "js/play3d.js": ["js/board3d.js", "js/design.js"],
                  "js/advise.js": ["js/moves.js"], "js/advisor.js": ["js/advise.js", "js/moves.js"],
                  "js/play-state.js": ["js/moves.js"],
                  "js/lessons.js": ["js/moves.js", "js/play-state.js"],
                  "js/lessons-ui.js": ["js/try-moves.js", "js/lessons.js"],
                  "js/review.js": ["js/moves.js", "js/advise.js"],
                  "js/play.js": ["js/moves.js", "js/try-moves.js", "js/play-worker.js", "js/play3d.js", "js/advise.js",
                                 "js/advisor.js", "js/play-state.js", "js/review.js", "js/charcard.js"],
                  "js/tops.js": [], "js/threemf.js": ["js/tops.js"], "js/studio-download.js": ["js/threemf.js"],
                  "js/studio.js": ["js/design.js", "js/piece.js", "js/tops.js"],
                  "js/loops.js": ["js/design.js"], "js/renders.js": ["js/design.js", "js/loops.js"],
                  "js/story.js": ["js/design.js", "js/loops.js"],
                  "js/terms.js": ["js/renders.js"], "js/bar.js": ["js/design.js"]}


# data a module names by its address, stamped the same way: the printed board face and the tops' glyphs every 2D
# board and every piece standing alone draw from (src/face_web.py), named for every page's <use> elements
MODULE_DATA = {"js/try-moves.js": ["data/board-face.svg"],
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
        alt = "\n".join('<link rel="alternate" hreflang="%s" href="%s%s%s">' % (tag, SITE, d, here)
                        for tag, d in (("en", ""), ("zh-Hans", "zh-hans/"), ("zh-Hant", "zh-hant/")))
        html = re.sub(r'(<link rel="alternate" hreflang="[^"]+" href="[^"]*">\n?)+', "", html)
        html = html.replace("</title>\n", "</title>\n" + alt + "\n", 1)
    return html


# The fonts, as Google Fonts subsets of exactly the characters each language's pages can show (the css2 API's text=
# parameter). Served whole, LXGW WenKai TC comes in ~230 slices of about 75 kB, and a page that shows a few dozen
# Chinese characters pulled a slice for nearly each one: 2-3.7 MB of fonts per page on a phone. A subset is one file
# per weight and style, and every page of a language shares the same links, so a reader pays for them once.
FONT_LINK = re.compile(r'<link href="https://fonts\.googleapis\.com/css2\?[^"]*" rel="stylesheet"/?>\n?')
FONT_API = "https://fonts.googleapis.com/css2?"
KAI = "family=LXGW+WenKai+TC:wght@400;700"
SANS = "family=Noto+Sans:ital,wght@0,400;0,700;1,400"
URL_MAX = 6000  # the API ignores text= on a URL past about 8 kB and serves every slice; Chinese splits over links
CJK_FROM = 0x2E80  # Latin, punctuation and symbols below; CJK (and full-width forms) above
# data fields a language's pages never show (zh() picks *_zh on Traditional pages, *_zh_hans on Simplified, the English
# otherwise; the colour catalogue names a colour in each language)
NOT_SHOWN = {"en": re.compile(r"(_zh|_zh_hans|^zh_hans|^zh_hant)$"), "zh-Hant": re.compile(r"(_zh_hans|^zh_hans)$"),
             "zh-Hans": re.compile(r"(?!)")}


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


def font_links(chars, soup_style=False):
    """The stylesheet links for a set of characters: Latin and symbols in both families, then the Chinese characters
    in LXGW WenKai TC, split so no URL is too long for the API."""
    q = lambda s: urllib.parse.quote(s, safe="")
    latin = "".join(c for c in chars if ord(c) < CJK_FROM)
    urls, chunk = [FONT_API + KAI + "&" + SANS + "&display=swap&text=" + q(latin)], ""
    url = lambda c: FONT_API + KAI + "&display=swap&text=" + q(c)
    for c in (c for c in chars if ord(c) >= CJK_FROM):
        if chunk and len(url(chunk + c)) > URL_MAX:
            urls.append(url(chunk))
            chunk = ""
        chunk += c
    if chunk:
        urls.append(url(chunk))
    if soup_style:  # as BeautifulSoup writes the generated pages
        return "".join('<link href="%s" rel="stylesheet"/>\n' % u.replace("&", "&amp;") for u in urls)
    return "".join('<link href="%s" rel="stylesheet">\n' % u for u in urls)


def set_fonts(outputs):
    """Point every page's font links at the subsets of what its language can show."""
    data = [outputs[os.path.join(DOCS, "data", f)] for f in ("set.json", "studio.json", "bambu-pla.json")]
    pages = list(PAGES)
    groups = {"en": [os.path.join(DOCS, p) for p in pages + ["404.html"]]}
    for d, tag in LANGS.items():
        groups[tag] = [os.path.join(DOCS, d, p) for p in pages]
    for tag, paths in groups.items():
        links = font_links(font_chars([outputs[p] for p in paths], data, tag), soup_style=tag != "en")
        for p in paths:
            html = outputs[p]
            first = FONT_LINK.search(html)
            html = FONT_LINK.sub("", html)
            outputs[p] = html[:first.start()] + links + html[first.start():]


def with_bibliography(page):
    """sources.html with its bibliography (src/refs.py bibliography_html()) written between its two markers."""
    sys.path.insert(0, os.path.join(ROOT, "src"))
    import refs
    data = json.load(open(os.path.join(ROOT, "data", "set.json"), encoding="utf-8"))
    a, b = page.index(refs.BIB_START), page.index(refs.BIB_END) + len(refs.BIB_END)
    return page[:a] + refs.bibliography_html(data) + page[b:]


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


def build(check=False):
    src = json.load(open(SOURCE, encoding="utf-8")) if os.path.exists(SOURCE) else {"units": {}, "js": {}}
    tr = src.get("units", {})
    used, missing = set(), []
    modules = stamped_modules()
    outputs = {os.path.join(DOCS, mod): text for mod, text in modules.items()}
    for page in PAGES + ["404.html"]:  # the English pages get fresh asset stamps (and alternates) too
        path = os.path.join(DOCS, page)
        outputs[path] = with_forms(stamp(open(path, encoding="utf-8").read(), page if page in PAGES else None, modules))
    # the Sources page, from the footnotes' own records (src/refs.py), before it is translated
    sources = os.path.join(DOCS, "sources.html")
    outputs[sources] = with_bibliography(outputs[sources])
    for page in PAGES:
        english = outputs[os.path.join(DOCS, page)]
        for d, tag in LANGS.items():
            soup = BeautifulSoup(english, "html.parser")
            for el in units(soup):
                key = inner(el)
                if key not in tr:
                    missing.append(key)
                    continue
                used.add(key)
                zh = tr[key] if tag == "zh-Hant" else to_simplified(tr[key])
                el.clear()
                el.append(BeautifulSoup(keep(zh), "html.parser"))
            for el, a, v in attr_units(soup):
                if v not in tr:
                    missing.append(v)
                    continue
                used.add(v)
                el[a] = keep(tr[v] if tag == "zh-Hant" else to_simplified(tr[v]))
            soup.find("html")["lang"] = tag
            if tag == "zh-Hans":
                simplify(soup)
            redirect = soup.find(id="lang-redirect")
            if redirect:
                redirect.decompose()  # only the English pages send a Chinese browser on
            rewrite_urls(soup)
            here = "" if page == "index.html" else page
            for a in soup.select(".langs a[hreflang]"):  # the switch: the same page in each language
                code = a["hreflang"]
                a["href"] = "../" + ("" if code == "en" else code.lower() + "/") + here
                if code == tag:
                    a["aria-current"] = "true"
                elif a.has_attr("aria-current"):
                    del a["aria-current"]
            summary = soup.select_one(".langs summary")  # the dropdown's button: 中 / EN, named for readers
            if summary is not None:
                summary["aria-label"] = "語言" if tag == "zh-Hant" else "语言"
            js = {k: keep(v if tag == "zh-Hant" else to_simplified(v)) for k, v in src.get("js", {}).items()}
            script = soup.new_tag("script")
            script.string = "window.XQ_LANG=%s;window.XQ_T=%s;" % (json.dumps(tag), json.dumps(js, ensure_ascii=False))
            soup.find("head").append(script)
            outputs[os.path.join(DOCS, d, page)] = str(soup)
    outputs[os.path.join(DOCS, "data", "set.json")] = site_data()
    # the lid's move diagrams, which each piece card in the guide draws (src/guide.py inlays the same file)
    outputs[os.path.join(DOCS, "data", "move-guide.json")] = open(os.path.join(ROOT, "data", "move-guide.json"),
                                                                  encoding="utf-8").read()
    # the Learn page's strategy board: its positions and the openings' moves (js/lessons.js)
    outputs[os.path.join(DOCS, "data", "lessons.json")] = open(os.path.join(ROOT, "data", "lessons.json"),
                                                               encoding="utf-8").read()
    outputs.update(studio_data())
    set_fonts(outputs)
    lock, stale = data_lock()
    outputs[DATA_LOCK] = json.dumps(lock, ensure_ascii=False, indent=1, sort_keys=True) + "\n"
    missing = list(dict.fromkeys(missing)) + ["data: %s (the English changed, its Chinese didn't)" % s for s in stale]
    orphans = sorted(set(tr) - used)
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


def stale_pairs(lock, pairs):
    """The data's counterpart of a missing page translation: a field whose English changed while its Chinese stayed
    the same. Returns the new lock (fingerprints of both sides) and the stale paths, which keep their old entries."""
    import hashlib
    fp = lambda t: hashlib.sha1(t.encode("utf-8")).hexdigest()[:12]
    new, stale = {}, []
    for path, (en, zh) in sorted(pairs.items()):
        cur = {"en": fp(en), "zh": fp(zh)}
        old = lock.get(path)
        if old and old["en"] != cur["en"] and old["zh"] == cur["zh"]:
            stale.append(path)
            new[path] = old
        else:
            new[path] = cur
    return new, stale


def data_lock():
    data = json.load(open(os.path.join(ROOT, "data", "set.json"), encoding="utf-8"))
    lock = json.load(open(DATA_LOCK, encoding="utf-8")) if os.path.exists(DATA_LOCK) else {}
    return stale_pairs(lock, data_pairs(data))


def site_data():
    """data/set.json for the website: every *_zh field (Traditional) gains a *_zh_hans twin (Simplified)."""
    def walk(o):
        if isinstance(o, dict):
            out = {}
            for k, v in o.items():
                out[k] = walk(v)
                if k.endswith("_zh") and isinstance(v, str):
                    out[k] = keep(v)
                    out[k + "_hans"] = keep(to_simplified(v))
            return out
        if isinstance(o, list):
            return [walk(x) for x in o]
        return o
    data = walk(json.load(open(os.path.join(ROOT, "data", "set.json"), encoding="utf-8")))
    # both scripts of every saying and reading mark, so a popover can lead with the page's own script
    for p in data["pieces"]:
        for side in ("red", "black"):
            sy = p[side]["saying"]
            sy["hant"] = sy["trad"]
            sy["hans"] = sy["text"] if side == "red" else to_simplified(sy["trad"])  # red's sayings are simplified
    for m in data["site_marks"]:
        m["hans"] = to_simplified(m["text"])
    # the guide's footnotes (src/refs.py): each piece side's sources, from the research records
    sys.path.insert(0, os.path.join(ROOT, "src"))
    import refs
    found = refs.refs(data)
    for p in data["pieces"]:
        for side in ("red", "black"):
            p[side]["refs"] = found[p["id"]][side]
    return json.dumps(data, ensure_ascii=False, indent=1) + "\n"


def studio_data():
    """The model studio's data for the website: Bambu's PLA colours as extracted (data/bambu-pla.json, which already
    names each colour in both scripts), and data/studio.json with a Simplified twin for each theme's name."""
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
    out[os.path.join(DOCS, "data", "studio.json")] = json.dumps(studio, ensure_ascii=False, indent=1) + "\n"
    return out


if __name__ == "__main__":
    check = "--check" in sys.argv
    outputs, missing, orphans = build(check)
    if "--list" in sys.argv:
        json.dump(missing, sys.stdout, ensure_ascii=False, indent=1)
        sys.exit(0)
    print("%d units missing a translation, %d translations no longer used" % (len(missing), len(orphans)))
    if missing or orphans:
        for m in missing[:20]:
            print("  missing:", m[:110])
        for o in orphans[:20]:
            print("  unused: ", o[:110])
        sys.exit(1)
    for path, html in outputs.items():
        os.makedirs(os.path.dirname(path), exist_ok=True)
        if check:
            if not os.path.exists(path) or open(path, encoding="utf-8").read() != html:
                sys.exit("%s is out of date: run `just i18n`" % os.path.relpath(path, ROOT))
        else:
            open(path, "w", encoding="utf-8").write(html)
    print("ok" if check else "wrote %d pages" % len(outputs))

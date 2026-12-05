"""The website: every local file it references exists, and the download buttons name real release assets."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
ASSETS = (ROOT / "src" / "release_assets.txt").read_text(encoding="utf-8").split()


# the folders of the pages src/i18n.py generates (its LANGS): standard written Chinese in both scripts, and Cantonese
GENERATED = ("zh-hans", "zh-hant", "yue")


def generated():
    return [p for d in GENERATED for p in sorted((DOCS / d).glob("*.html"))]


def lang_of(path):
    """A page's folder under docs/ ("" for the English)."""
    return path.parent.name if path.parent.name in GENERATED else ""


def pages():
    """The hand-written English pages and the Chinese and Cantonese ones src/i18n.py generates from them."""
    return sorted(DOCS.glob("*.html")) + generated()


def test_site_exists():
    assert (DOCS / "index.html").exists() and (DOCS / "guide.html").exists()


def test_local_references_exist():
    missing = []
    for page in pages():
        html = page.read_text(encoding="utf-8")
        for ref in re.findall(r'(?:src|href)="([^"#:]+)"', html):
            if ref.startswith(("http", "//", "mailto")) or ref.endswith("/") or "${" in ref:
                continue
            if not (page.parent / ref.split("?")[0]).exists():
                missing.append("%s -> %s" % (page.name, ref))
        root = re.search(r'data-root="([^"]*)"', html)  # the scripts prefix their paths with it
        base = page.parent / (root.group(1) if root else "")
        for ref in re.findall(r'"((?:models|img|data)/[^"$]+)"', html):
            if not (base / re.split(r"[?#]", ref)[0]).exists():  # a stamp, or a <use>'s #id
                missing.append("%s -> %s" % (page.name, ref))
    assert not missing, missing


VERSION = re.search(r'^version = "([^"]+)"', (ROOT / "pyproject.toml").read_text(encoding="utf-8"), re.M).group(1)


def test_downloads_are_release_assets():
    html = (DOCS / "print.html").read_text(encoding="utf-8")
    linked = set(re.findall(r"releases/download/v[\w.]+/([\w.-]+)", html))
    if "releases/download/" in html:  # the buttons are built in JS from a list of file names
        linked |= set(re.findall(r'"(xiangqi-[\w.-]+\.(?:3mf|zip))"', html))
    assert linked, "no download buttons"
    assert linked <= set(ASSETS), "linked but not released: %s" % sorted(linked - set(ASSETS))


def test_release_links_carry_the_version():
    """A pre-release never answers /releases/latest, so every link names the tag: v + pyproject.toml's version."""
    for path in [*sorted(DOCS.glob("*.html")), ROOT / "README.md"]:
        text = path.read_text(encoding="utf-8")
        assert "releases/latest" not in text, "%s links /releases/latest" % path.name
        tags = set(re.findall(r"releases/(?:download|tag)/(v[\w.]+)", text))
        assert tags <= {"v" + VERSION}, "%s links %s, not v%s" % (path.name, sorted(tags), VERSION)


def test_readme_references_exist():
    text = (ROOT / "README.md").read_text(encoding="utf-8")
    refs = set(re.findall(r"\]\(([^)#]+)\)", text)) | set(re.findall(r'src="([^"]+)"', text))
    missing = sorted(r for r in refs if not r.startswith("http") and not (ROOT / r).exists())
    assert not missing, missing


def test_site_data_matches_source():
    """docs/data/set.json is data/set.json plus the Simplified and Cantonese twins src/i18n.py adds to the translated
    fields."""
    import json

    def strip(o):
        if isinstance(o, dict):
            built = ("hans", "hant", "refs", "cantonese_hans")  # what src/i18n.py adds for the website
            return {k: strip(v) for k, v in o.items() if not k.endswith(("_zh_hans", "_yue")) and k not in built}
        return [strip(x) for x in o] if isinstance(o, list) else o
    def unmark(o):
        if isinstance(o, dict):
            return {k: re.sub(r"«([^»]*)»", r"\1", v) if k.endswith("_zh") and isinstance(v, str) else unmark(v)
                    for k, v in o.items()}
        return [unmark(x) for x in o] if isinstance(o, list) else o
    site = json.loads((DOCS / "data" / "set.json").read_text(encoding="utf-8"))
    src = json.loads((ROOT / "data" / "set.json").read_text(encoding="utf-8"))
    assert strip(site) == unmark(src)


ZH = {"zh-hant": "zh-Hant", "zh-hans": "zh-Hans", "yue": "yue-Hant"}
CJK = re.compile(r"[\u3400-\u9fff\uf900-\ufaff\u2e80-\u2fdf]")


# the Pages custom domain (repo settings; DNS: CNAME xiangqi -> alexnodeland.github.io)
SITE = "https://xiangqi.alexnodeland.com/"
# Learn's chapters, each a page, in order (How to play is guide.html, where the bar's Learn opens)
LEARN = ("guide.html", "learn-pieces.html", "learn-reading.html", "learn-strategy.html", "learn-talk.html")


def test_site_lives_at_its_own_domain():
    """Social cards, hreflang alternates and the README name the custom domain, and the 404 page's base is the root
    of it: under alexnodeland.github.io/xiangqi/ a /xiangqi/ base would point nowhere."""
    for path in [ROOT / "README.md", *pages(), DOCS / "404.html"]:
        assert "alexnodeland.github.io" not in path.read_text(encoding="utf-8"), path.name
    assert '<base href="/">' in (DOCS / "404.html").read_text(encoding="utf-8")
    index = (DOCS / "index.html").read_text(encoding="utf-8")
    assert '<meta property="og:url" content="%s">' % SITE in index


def test_chinese_pages_exist_and_are_marked():
    for d, tag in ZH.items():
        for page in ("index.html", *LEARN, "sources.html"):
            html = (DOCS / d / page).read_text(encoding="utf-8")
            assert '<html lang="%s"' % tag in html or "lang=\"%s\"" % tag in html.split(">", 2)[1], (d, page)
            assert "«" not in html and "»" not in html, "%s/%s keeps a protection mark" % (d, page)
            assert "lang-redirect" not in html, "%s/%s would redirect" % (d, page)


def test_simplified_keeps_the_deliberate_pairs():
    """Where the English shows a character both ways (车 jū beside 車 geoi1), the Simplified pages do too; and the
    red chariot and horse never become 伡 or 㐷, forms no xiangqi set uses."""
    shown = [p.name for p in DOCS.glob("*.html") if "车 jū" in p.read_text(encoding="utf-8")]
    assert shown, "no English page shows the pair any more"
    for page in shown:
        html = (DOCS / "zh-hans" / page).read_text(encoding="utf-8")
        assert "车 jū" in html and "車 geoi1" in html, page
    for path in pages():
        text = path.read_text(encoding="utf-8")
        assert "伡" not in text and "㐷" not in text, path.name
    site = (DOCS / "data" / "set.json").read_text(encoding="utf-8")
    assert "伡" not in site and "㐷" not in site


def test_simplified_pages_use_mainland_usage():
    """t2s changes characters, not words: src/i18n.py's MAINLAND table turns Hong Kong vocabulary and 「」 quotes into
    mainland usage on the Simplified pages."""
    hk = ["「", "」", "程式码", "原始码", "储存库", "专案", "字型", "磁石", "载入", "回报", "档案", "吋",
          "连结", "网址列"]
    for page in ("index.html", *LEARN, "studio.html"):
        html = (DOCS / "zh-hans" / page).read_text(encoding="utf-8")
        assert not [w for w in hk if w in html], (page, [w for w in hk if w in html])
    site = (DOCS / "data" / "set.json").read_text(encoding="utf-8")
    import json
    data = json.loads(site)
    for p in data["pieces"]:  # every saying in both scripts, for the popovers
        assert p["red"]["saying"]["hans"] == p["red"]["saying"]["text"], p["id"]
        assert p["black"]["saying"]["hant"] == p["black"]["saying"]["text"], p["id"]


def ranges(name):
    covered = set()
    for line in (ROOT / "ref" / "fonts" / (name + ".ranges")).read_text().splitlines():
        if line and not line.startswith("#"):
            a, _, b = line.partition("-")
            covered.update(range(int(a, 16), int(b or a, 16) + 1))
    return covered


def test_font_covers_every_chinese_character():
    """Every Chinese character on a page is in the font that page sets it in (ref/fonts, both weights): LXGW WenKai
    TC on the English and Traditional pages and for the site's data; the mainland cut, then TC, on the Simplified."""
    tc, sc = ranges("lxgw-wenkai-tc"), ranges("lxgw-wenkai")
    for path in pages():
        covered = tc | sc if path.parent.name == "zh-hans" else tc
        missing = sorted({c for c in CJK.findall(path.read_text(encoding="utf-8")) if ord(c) not in covered})
        assert not missing, "%s: not in the font: %s" % (path.relative_to(DOCS), "".join(missing))
    data = (DOCS / "data" / "set.json").read_text(encoding="utf-8")
    missing = sorted({c for c in CJK.findall(data) if ord(c) not in tc | sc})
    assert not missing, "site data: not in the fonts: %s" % "".join(missing)


def test_old_print_links_reach_the_print_page():
    """The print section moved from the landing page to print.html: nothing links the old anchor, and a link from
    elsewhere to /#downloads or /#dl is forwarded."""
    for path in pages() + [DOCS / "404.html", ROOT / "README.md"]:
        assert "#downloads" not in path.read_text(encoding="utf-8").replace("(downloads|dl)", ""), path.name
    assert 'location.replace("print.html")' in (DOCS / "index.html").read_text(encoding="utf-8")


def test_footnotes_cite_what_was_used():
    """The guide's footnotes (src/refs.py, shipped in docs/data/set.json): every piece side cites its readings, top,
    story and saying, and a top cites exactly the Commons page of the file src/glyphs.py traced for it."""
    import ast
    import json

    tree = ast.parse((ROOT / "src" / "glyphs.py").read_text(encoding="utf-8"))
    tops = next(ast.literal_eval(n.value) for n in tree.body
                if isinstance(n, ast.Assign) and any(getattr(t, "id", None) == "TOPS" for t in n.targets))
    pages = dict(re.findall(r"\| (\S+\.svg) \| (https://commons\.wikimedia\.org/\S+) \|",
                            (ROOT / "ref" / "glyphs" / "SOURCES.md").read_text(encoding="utf-8")))
    data = json.loads((DOCS / "data" / "set.json").read_text(encoding="utf-8"))
    kind = {"cannon": "canon"}
    for p in data["pieces"]:
        for side in ("red", "black"):
            refs = p[side]["refs"]
            assert {"readings", "top", "story", "saying"} <= set(refs), (p["id"], side, sorted(refs))
            char, script, _ = tops["%s-%s" % (side, kind.get(p["id"], p["id"]))]
            cited = {s["url"] for s in refs["top"]}
            if (side, p["id"]) == ("red", "elephant"):  # composed from traced 木 and 目
                assert {pages["木-oracle.svg"], pages["目-oracle.svg"]} <= cited
            else:
                assert cited == {pages["%s-%s.svg" % (char, script)]}, (p["id"], side, cited)
            for s in (s for v in refs.values() for s in v):
                assert s["url"].startswith("https://") and s["name"], s


def test_sources_are_the_footnotes_own():
    """The Sources page is generated from the footnotes' own records (src/refs.py, written into sources.html by
    src/i18n.py): the page holds exactly what the generator writes, every link in it is a source's home from
    refs.SOURCES (or a clip's, or a link an entry's sentence or the set's own licenses carry), the remix's license is
    among them, and every source a footnote cites lands, on each language's page, on its use inside that source's one
    entry, which the footnote's card in the guide links to."""
    import json
    import sys

    from bs4 import BeautifulSoup

    sys.path.insert(0, str(ROOT / "src"))
    import refs

    refs.ROOT = str(ROOT)
    data = json.loads((ROOT / "data" / "set.json").read_text(encoding="utf-8"))
    page = (DOCS / "sources.html").read_text(encoding="utf-8")
    block = page[page.index(refs.BIB_START):page.index(refs.BIB_END) + len(refs.BIB_END)]
    assert block == refs.bibliography_html(data), "sources.html's bibliography was edited by hand: run `just i18n`"
    for name in [d + p for d in ("", "zh-hant/", "zh-hans/", "yue/") for p in LEARN]:
        assert refs.BIB_START not in (DOCS / name).read_text(encoding="utf-8"), name
    # every link is a source's home, a clip's page, or one an entry's sentence or the set's own licenses carry
    carried = "".join([v.get("more", "") for v in refs.SOURCES.values()] + [h for _, h in refs.OWN] + [refs.OWN_NOTE])
    homes = {v["url"] for v in refs.SOURCES.values() if v["url"]}
    clips = {c[1] for v in refs.SOURCES.values() for u in v["uses"] if len(u) > 2 for c in u[2]}
    assert set(re.findall(r'href="([^"]+)"', block)) == homes | clips | set(re.findall(r'href="([^"]+)"', carried))
    assert {e["commons"] for e in refs.RECORDINGS} == clips  # every clip the cards play, credited
    model = refs.SOURCES["josh3d"]  # the remix's, in the thanks
    assert model["url"] == "https://makerworld.com/models/153096" and model["licence"].startswith("CC BY-NC-SA")
    site = json.loads((DOCS / "data" / "set.json").read_text(encoding="utf-8"))
    cited = [s for p in site["pieces"] for side in ("red", "black") for v in p[side]["refs"].values() for s in v]
    assert cited and all(s.get("bib") for s in cited)
    for name in ("sources.html", "zh-hant/sources.html", "zh-hans/sources.html", "yue/sources.html"):
        soup = BeautifulSoup((DOCS / name).read_text(encoding="utf-8"), "html.parser")
        for s in cited:
            # the footnote's address is a use inside the one entry whose name links that source's home
            el = soup.find(id=s["bib"])
            assert el is not None and el.name == "li", (name, s["bib"])
            entry = el.find_parent("li", class_="bib-e")
            home = refs.SOURCES[refs.NAMES[s["name"]]]["url"]
            assert entry is not None and entry.find("a", class_="bib-t")["href"] == home, (name, s["bib"], s["name"])
    # no entry's id is a piece's or a section's, which the guide's address treats as its own (and forwards the rest
    # here) and the Sources page's as its own
    guide = "".join((DOCS / p).read_text(encoding="utf-8") for p in LEARN)
    taken = {p["id"] for p in data["pieces"]} | set(re.findall(r'<section[^>]* id="([^"]+)"', page + guide))
    assert not {s["bib"] for s in cited} & taken
    # the footnote card links to the entries on the Sources page in its own language (terms.js), not on its own page
    terms = (DOCS / "js" / "terms.js").read_text(encoding="utf-8")
    assert 'href="sources.html#${esc(s.bib)}"' in terms and "document.getElementById(s.bib)" not in terms


BAR = {"": ["Learn", "Play", "Design", "Build"], "zh-hant": ["學棋", "下棋", "設計", "製作"],
       "zh-hans": ["学棋", "下棋", "设计", "制作"], "yue": ["學棋", "捉棋", "設計", "製作"]}


def test_every_page_has_the_same_bar():
    """Every page's bar lists the same pages in the same order, in its own language (only which one is current
    differs), and marks the page it is on."""
    for path in pages():
        lang = lang_of(path)
        name = path.relative_to(DOCS).as_posix()
        html = path.read_text(encoding="utf-8")
        nav = re.search(r'<header class="site-nav.*?<nav[^>]*>(.*?)</nav>', html, re.S).group(1)
        assert re.findall(r">([^<]+)</a>", nav) == BAR[lang], name
        marked = re.findall(r'<a [^>]*aria-current="page"[^>]*>', nav)
        current = [re.search(r'href="([^"]+)"', a).group(1) for a in marked]
        if path.name in ("print.html", "guide.html", "play.html", "studio.html"):
            assert current == [path.name], (name, current)
        for first, later in (("guide.html", "learn-"), ("print.html", "build-")):  # a book's later chapters: the
            if path.name.startswith(later):  # section marked, not the page
                own = [a for a in re.findall(r"<a [^>]*>", nav) if 'href="%s"' % first in a]
                assert current == [] and len(own) == 1 and 'aria-current="true"' in own[0], name


def test_no_protection_marks_reach_a_reader():
    """«…» only tells the build what to keep as written; no page, and none of the site data the pages render at runtime
    (stories, rules, definitions, in both scripts), may show one."""
    for path in pages() + [DOCS / "data" / "set.json", DOCS / "data" / "studio.json"]:
        text = path.read_text(encoding="utf-8")
        assert "«" not in text and "»" not in text, "%s shows a protection mark" % path.relative_to(DOCS)


FONT_BLOCK = re.compile(r"<!-- fonts: src/i18n\.py writes this from docs/fonts/fonts\.json \(src/fonts\.py\) -->"
                        r"(.*?)<!-- /fonts -->", re.S)
# data fields a language's pages never show (src/i18n.py NOT_SHOWN)
NOT_SHOWN = {"": re.compile(r"(_zh|_zh_hans|_yue|^zh_hans|^zh_hant)$"),
             "zh-hant": re.compile(r"(_zh_hans|_yue|^zh_hans)$"), "zh-hans": re.compile(r"(_yue)$"),
             "yue": re.compile(r"(_zh_hans|^zh_hans)$")}
LANG_TAG = {"": "en", "zh-hant": "zh-Hant", "zh-hans": "zh-Hans", "yue": "yue-Hant"}


def test_fonts_are_subsets_of_what_the_pages_show():
    """The fonts are subsets of exactly what each language can show, served with the site (src/fonts.py into
    docs/fonts/, src/i18n.py's links): a character left out would draw in a fallback font. Every character of the page,
    of the scripts and stylesheets, and of the data the page renders was asked of its language's subsets; each page
    links its own language's sheet and nothing from another origin; each face in the sheet is its file, with its
    characters as its unicode-range, and each file is the one the manifest cut (its sha-256)."""
    import hashlib
    import json
    import unicodedata

    def walk(o, skip):
        if isinstance(o, dict):
            return "".join(walk(v, skip) for k, v in o.items() if not skip.search(k))
        if isinstance(o, list):
            return "".join(walk(x, skip) for x in o)
        return o if isinstance(o, str) else ""
    manifest = json.loads((DOCS / "fonts" / "fonts.json").read_text(encoding="utf-8"))
    for face in manifest["faces"]:
        data = (DOCS / "fonts" / face["file"]).read_bytes()
        assert hashlib.sha256(data).hexdigest() == face["sha"], face["file"] + " isn't the subset the manifest cut"
    files = [*sorted(DOCS.glob("js/*.js")), *sorted(DOCS.glob("css/*.css"))]
    shared = "".join(p.read_text(encoding="utf-8") for p in files)
    data = [json.loads((DOCS / "data" / f).read_text(encoding="utf-8"))
            for f in ("set.json", "studio.json", "bambu-pla.json")]
    for path in pages() + [DOCS / "404.html"]:
        text = path.read_text(encoding="utf-8")
        lang = lang_of(path)
        tag, name = LANG_TAG[lang], lang or "en"
        block = FONT_BLOCK.search(text)
        assert block, path.name + ": no font links"
        up = "../" if lang else ""
        sheet = r'<link rel="stylesheet" href="%sfonts/%s\.css\?v=[0-9a-f]+">' % (re.escape(up), name)
        assert re.search(sheet, block.group(1)), path.name
        for other in ("fonts.googleapis.com", "fonts.gstatic.com", "lxgw-wenkai-webfont"):
            assert other not in text, (path.name, other)
        asked = set(manifest["asked"][tag])
        shown = FONT_BLOCK.sub("", text) + shared + "".join(walk(d, NOT_SHOWN[lang]) for d in data)
        missing = sorted({c for c in shown if unicodedata.category(c) != "Cc"} - asked)  # spaces too: 楚河　漢界
        assert not missing, "%s: not in its font subsets: %s" % (path.relative_to(DOCS), "".join(missing))
    for lang, tag in LANG_TAG.items():
        sheet = (DOCS / "fonts" / ((lang or "en") + ".css")).read_text(encoding="utf-8")
        mine = [f for f in manifest["faces"] if tag in f["langs"]]
        rules = re.findall(r"@font-face\{([^}]*)\}", sheet)
        assert len(rules) == len(mine), tag
        for f, rule in zip(mine, rules):
            assert 'font-family:"%s"' % f["family"] in rule and "font-weight:%d" % f["weight"] in rule, (tag, f["file"])
            assert "font-display:swap" in rule and "url(%s?v=%s)" % (f["file"], f["sha"][:10]) in rule, (tag, f["file"])
            held = set()
            for part in re.search(r"unicode-range:([^;}]*)", rule).group(1).split(","):
                a, _, b = part.strip()[2:].partition("-")
                held.update(chr(c) for c in range(int(a, 16), int(b or a, 16) + 1))
            assert held == set(f["chars"]), (tag, f["file"])


def test_chinese_pages_paint_their_first_screen_in_faces_of_their_own():
    """A Chinese page's first screen comes in small faces of its own (src/fonts.py, from data/first-screen.json, which
    src/first_screen.py measures), so it is drawn in its fonts from the first frame: each page preloads its own before
    anything else, preloads no whole Chinese face (~300 kB, which held its first paint), and declares its own after its
    language's sheet (so they are asked first for their characters), the same family, weight and style as the face
    each stands in for, its characters as its unicode-range, font-display swap (a whole face the cache already holds
    draws its characters till it comes). Every Chinese character its head carries (the bar, the page head, the strip)
    is in them; each is a cut of the face it stands in for (its characters are that face's, with the space and 0 where
    it sets its lines), and the files are the ones the manifest names, cut from the measurements as they are."""
    import hashlib
    import json
    import sys

    from bs4 import BeautifulSoup
    sys.path.insert(0, str(ROOT / "src"))
    import i18n
    manifest = json.loads((DOCS / "fonts" / "fonts.json").read_text(encoding="utf-8"))
    assert manifest["first_screen"] == hashlib.sha256((ROOT / "data" / "first-screen.json").read_bytes()).hexdigest(), \
        "docs/fonts/first/ wasn't cut from data/first-screen.json as it is: run `just fonts`"
    whole = {f["file"]: f for f in manifest["faces"]}
    first = manifest["first"]
    assert {f.name for f in (DOCS / "fonts" / "first").iterdir()} == {f["file"][len("first/"):] for f in first}
    for f in first:
        data = (DOCS / "fonts" / f["file"]).read_bytes()
        assert hashlib.sha256(data).hexdigest() == f["sha"], f["file"] + " isn't the face the manifest cut"
        of = whole[f["of"]]
        assert not i18n.latin(of) and [f["lang"]] == of["langs"] and (f["family"], f["weight"], f["style"]) == (
            of["family"], of["weight"], of["style"]), f["file"]
        assert set(f["chars"]) - set(" 0") <= set(of["chars"]), f["file"] + ": characters its face doesn't hold"
        assert f["bytes"] < 80 * 1024, "%s: %d kB, too much to wait for before a first paint" % (
            f["file"], f["bytes"] // 1024)
    rule = re.compile(r'@font-face\{font-family:"([^"]+)";font-style:(\w+);font-weight:(\d+);font-display:(\w+);'
                      r'src:url\(\.\./fonts/([^)?]+)\?v=([0-9a-f]+)\) format\("woff2"\);unicode-range:([^}]*)\}')
    for path in generated():
        lang, page = lang_of(path), path.name
        tag = LANG_TAG[lang]
        own = [f for f in first if f["lang"] == tag and f["page"] == page]
        if page in i18n.UNMEASURED:  # (the offline page: only Play's worker serves it, from its cache, whole faces too)
            assert not own and "<script>" + i18n.FIRST_PRELOAD not in path.read_text(encoding="utf-8"), path.name
            continue
        assert own, "%s: no first-screen faces" % path.relative_to(DOCS)
        block = FONT_BLOCK.search(path.read_text(encoding="utf-8")).group(1)
        # its own preloaded first, by a script before the sheet, unless the whole faces they stand in for are cached
        script = re.search(r"<script>" + re.escape(i18n.FIRST_PRELOAD) + r"\((\[[^]]*\]),(\[[^]]*\])\)</script>", block)
        assert script and block.index("<script>") < block.index("<link"), path.name + ": its own faces' preloads first"
        assert json.loads(script.group(1)) == ["../fonts/%s?v=%s" % (f["file"], f["sha"][:10]) for f in own], path.name
        assert json.loads(script.group(2)) == sorted({"%s?v=%s" % (f["of"], whole[f["of"]]["sha"][:10]) for f in own})
        links = re.findall(r'<link rel="preload" href="\.\./fonts/([^"?]+)\?v=([0-9a-f]+)"', block)
        assert not [n for n, _ in links if n in whole and not i18n.latin(whole[n])], \
            path.name + ": a whole Chinese face preloaded"
        sheet, style = block.index('rel="stylesheet"'), block.index("<style>")
        assert sheet < style, path.name + ": its own faces are declared after the language's sheet"
        rules = rule.findall(block[style:])
        assert len(rules) == len(own), path.name
        for f, (family, st, weight, display, file, v, ranges) in zip(own, rules):
            assert (family, st, int(weight), file, v) == (f["family"], f["style"], f["weight"], f["file"],
                                                          f["sha"][:10]), (path.name, f["file"])
            assert display == i18n.FIRST_DISPLAY == "swap", (path.name, display)
            held = set()
            for part in ranges.split(","):
                a, _, b = part.strip()[2:].partition("-")
                held.update(chr(c) for c in range(int(a, 16), int(b or a, 16) + 1))
            assert held == set(f["chars"]), (path.name, f["file"])
        head = i18n.first_head(BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser"))
        lacking = sorted({c for c in head if ord(c) >= i18n.CJK_FROM} - set("".join(f["chars"] for f in own)))
        assert not lacking, "%s: its head shows %s, not in its first-screen faces" % (
            path.relative_to(DOCS), "".join(lacking))


def test_first_faces_are_the_faces_the_browser_draws_from_and_sets_lines_with():
    """i18n.first_faces(): each character to the face the browser draws it from (the first family of its stack that
    has it; in it, the style, then the nearest weight), and each stack's first font too, the face that holds the space,
    even where it draws nothing: a line's height and baseline and a ch are its (a lede's max-width in ch rewrapped
    when Noto Sans' Latin, drawing nothing there, came after the first paint)."""
    import json
    import sys
    sys.path.insert(0, str(ROOT / "src"))
    import i18n
    faces = json.loads((DOCS / "fonts" / "fonts.json").read_text(encoding="utf-8"))["faces"]
    sans = ' normal | "Noto Sans", "LXGW WenKai TC", system-ui, sans-serif'
    assert i18n.first_faces({"400" + sans: "棋子"}, faces, "zh-Hant") == {
        "kai-zh-hant-400.woff2": "子棋", "sans-latin-400.woff2": " 0"}
    assert i18n.first_faces({"500" + sans: "棋"}, faces, "yue-Hant") == {
        "kai-yue-400.woff2": "棋", "sans-latin-400.woff2": " 0"}
    kai = ' normal | "LXGW WenKai", "LXGW WenKai TC", "Noto Sans", serif'
    assert i18n.first_faces({"900" + kai: "将a"}, faces, "zh-Hans") == {
        "sc-zh-hans-700.woff2": "将", "sc-latin-700.woff2": " 0a"}
    # a first font that draws nothing here: its space and 0 to the Chinese face of its family and weight that does
    tc = ' normal | "LXGW WenKai TC", "Noto Sans", serif'
    assert i18n.first_faces({"700" + tc: "棋"}, faces, "zh-Hant") == {"kai-zh-hant-700.woff2": " 0棋"}
    assert i18n.first_faces({"700" + tc: "棋", "400" + tc: "a"}, faces, "zh-Hant") == {
        "kai-zh-hant-700.woff2": " 0棋", "kai-latin-400.woff2": " 0a"}
    # an italic Noto Sans: its italic, the one weight it has, before an upright bold
    assert i18n.first_faces({"700 italic | \"Noto Sans\", serif": "a"}, faces, "zh-Hant") == {
        "sans-latin-400i.woff2": " 0a"}


def test_first_screen_check_names_a_head_its_faces_werent_cut_for(tmp_path):
    """`just i18n` fails on a character a Chinese page's head shows that its first screen wasn't measured with (so
    its first-screen faces lack it, and it would draw in a fallback font till the whole face came), and on faces cut
    from other measurements; it names the page and the character, and what to run."""
    import sys
    sys.path.insert(0, str(ROOT / "src"))
    import i18n
    outputs, _, _ = i18n.build()
    missing = []
    i18n.set_fonts(outputs, missing, {("zh-Hant", "guide.html"): "棋龘"})
    said = [m for t, m in missing if t == "first screen"]
    assert said == ["zh-Hant guide.html: its head shows 龘, which its first-screen faces weren't cut for: run "
                    "`just first-screen`"], said
    other = tmp_path / "first-screen.json"  # the measurements, changed
    other.write_bytes((ROOT / "data" / "first-screen.json").read_bytes() + b"\n")
    real, i18n.FIRST = i18n.FIRST, str(other)
    try:
        missing = []
        i18n.set_fonts(outputs, missing, {})
    finally:
        i18n.FIRST = real
    assert ("first screen", "docs/fonts/first/ wasn't cut from this data/first-screen.json: run `just fonts`") \
        in missing


def test_font_licenses_ship_with_the_subsets():
    """The subsets are Modified Versions under the SIL Open Font License 1.1: each font's license ships beside them."""
    for name in ("OFL-LXGW-WenKai-TC.txt", "OFL-LXGW-WenKai.txt", "OFL-Noto-Sans.txt"):
        assert "SIL Open Font License" in (DOCS / "fonts" / name).read_text(encoding="utf-8"), name


def test_rules_card_prints_on_a6_and_is_linked():
    """The rules card prints as two A6 pages, cut down to fit the lid, and the print page leads to it."""
    css = (DOCS / "css" / "card.css").read_text(encoding="utf-8")
    assert "@page{size:105mm 148mm;margin:0}" in css and "width:98mm;height:140mm" in css
    assert 'href="rules-card.html"' in (DOCS / "print.html").read_text(encoding="utf-8")
    # an A6 page is 105 mm (about 397 px) wide, so a width query for a phone's screen would print too: its padding and
    # the talk's Chinese on lines of their own ran the back's address past its card (1 px in Chromium, 2 in WebKit,
    # 2026-12-04). Every width query on the card is the screen's
    plain = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    for q in re.findall(r"@media([^{]*)\{", plain):
        if "width" in q:
            assert q.strip().startswith("screen and"), "card.css: a width query that would print: @media" + q


def test_old_learn_links_reach_their_chapter():
    """Learn was one long page; its chapters are pages of their own (guide.html is the first, How to play). Every place
    the old page had (#pieces, a piece's #horse or #black-horse, #reading, #strategy, #table-talk, …), and the anchors
    it forwarded before ("Try the moves", #try and #shapes, to the pieces; "The set itself", #set, to Build's
    chapter on the case, its Up close; the Sources, #sources and #src-…, to their own page), goes to the page that
    holds it from a link made before the split: guide.html's first script, before the language redirect so a Chinese
    browser lands there too, and before anything paints (tests/learn-chapters.test.mjs runs it for every old anchor).
    Nothing on the site links an old anchor."""
    forward = '<script>/* Learn was one long page'
    for path in pages() + [DOCS / "404.html", ROOT / "README.md"]:
        text = path.read_text(encoding="utf-8")
        i = text.find(forward)
        if i >= 0:
            text = text[:i] + text[text.index("</script>", i):]
        assert not re.search(r"#(try|shapes|set)(?![\w-])", text), path.name
        if path.name != "sources.html":
            assert not re.search(r'href="#(sources|src-)', text), path.name
        assert not re.search(r"guide\.html#", text), path.name
    for d in ("", "zh-hant/", "zh-hans/", "yue/"):
        html = (DOCS / d / "guide.html").read_text(encoding="utf-8")
        at, redirect = html.find(forward), html.find('id="lang-redirect"')
        assert at > 0 and (redirect < 0 or at < redirect), d
        assert 'id="sources"' not in html and 'href="sources.html"' in html, d
        assert 'id="sources"' in (DOCS / d / "sources.html").read_text(encoding="utf-8"), d
        assert 'id="parts"' in (DOCS / d / "build-case.html").read_text(encoding="utf-8"), d  # Build's case chapter
        assert 'id="set"' not in html, d
    for path in pages():
        foot = re.search(r'<nav aria-label="Source">(.*?)</nav>', path.read_text(encoding="utf-8"), re.S)
        if foot:
            assert 'href="sources.html"' in foot.group(1), path.name



def test_lid_and_site_share_the_move_diagrams():
    """data/move-guide.json is the one source of the move diagrams: src/guide.py builds every lid panel from it (no
    diagram is written in the script), and the website serves the same file to the guide's piece cards."""
    import json

    src = json.loads((ROOT / "data" / "move-guide.json").read_text(encoding="utf-8"))
    ids = [d["id"] for d in src["pieces"]]
    guide = (ROOT / "src" / "guide.py").read_text(encoding="utf-8")
    assert '"move-guide.json"' in guide
    assert re.findall(r'piece_diagram\("(\w+)"\)', guide) == ids, "every lid panel, in order, from the data"
    assert not re.search(r'\(\s*"(?:piece|ring|block|x|target)",\s*\d', guide), "a diagram mark written in guide.py"
    assert (DOCS / "data" / "move-guide.json").read_text(encoding="utf-8") == \
        (ROOT / "data" / "move-guide.json").read_text(encoding="utf-8"), "run `just i18n`"
    assert {p["id"] for p in json.loads((DOCS / "data" / "set.json").read_text(encoding="utf-8"))["pieces"]} == set(ids)


def test_module_imports_are_stamped():
    """Learn's pieces import js/try-moves.js and js/board-ui.js by their hashes, and board-ui.js imports moves.js and
    try-moves.js by theirs: an old moves.js kept in a cache beside a new board-ui.js would leave every card without its
    board to try."""
    import hashlib

    def h(name):
        return hashlib.sha256((DOCS / "js" / name).read_bytes()).hexdigest()[:10]

    ui = (DOCS / "js" / "board-ui.js").read_text(encoding="utf-8")
    for dep in ("moves.js", "try-moves.js", "play-state.js", "advise.js"):
        assert 'from "./%s?v=%s"' % (dep, h(dep)) in ui, dep
    for page in [d + "learn-pieces.html" for d in ("", "zh-hant/", "zh-hans/", "yue/")]:
        for mod in ("try-moves.js", "board-ui.js"):
            assert 'js/%s?v=%s"' % (mod, h(mod)) in (DOCS / page).read_text(encoding="utf-8"), (page, mod)


def test_play_page_modules_are_stamped():
    """play.js imports moves.js and try-moves.js, and starts its worker, by each file's hash as served, so a cached
    old file never runs beside a new one; the play pages name play.js by its own."""
    import hashlib

    play = (DOCS / "js" / "play.js").read_text(encoding="utf-8")
    for name in ("moves.js", "try-moves.js", "play-worker.js", "play3d.js", "advise.js", "advisor.js", "play-state.js"):
        h = hashlib.sha256((DOCS / "js" / name).read_bytes()).hexdigest()[:10]
        assert '"./%s?v=%s"' % (name, h) in play, name
    def stamped(mod, dep):
        h = hashlib.sha256((DOCS / "js" / dep).read_bytes()).hexdigest()[:10]
        assert '"./%s?v=%s"' % (dep, h) in (DOCS / "js" / mod).read_text(encoding="utf-8"), (mod, dep)
    stamped("play3d.js", "board3d.js")
    stamped("advise.js", "moves.js")  # the advisor's modules share play.js's moves.js, not a second copy
    stamped("advisor.js", "advise.js")
    stamped("advisor.js", "moves.js")
    stamped("play-state.js", "moves.js")
    own = hashlib.sha256(play.encode("utf-8")).hexdigest()[:10]
    for page in ("play.html", "zh-hant/play.html", "zh-hans/play.html", "yue/play.html"):
        assert 'js/play.js?v=%s"' % own in (DOCS / page).read_text(encoding="utf-8"), page


def test_play_page_has_the_advisor():
    """The play pages carry the Advisor switch beside the 2D / 3D one, the line player in the tray and the reset for
    the ideas, each translated on the Chinese pages; the advisor's own words are play.js's and advisor.js's t() strings,
    which tests/moves.test.mjs holds to their translations."""
    from bs4 import BeautifulSoup

    pages = (("play.html", "On", "Off", "Back to the game"), ("zh-hant/play.html", "開", "關", "回到對局"),
             ("zh-hans/play.html", "开", "关", "回到对局"), ("yue/play.html", "開", "關", "返去對局"))
    for page, on, off, back in pages:
        soup = BeautifulSoup((DOCS / page).read_text(encoding="utf-8"), "html.parser")
        row = soup.select_one(".style-row")
        assert [b["data-adv"] for b in row.select("[data-adv]")] == ["on", "off"], page
        assert [b.get_text(strip=True) for b in row.select("[data-adv]")] == [on, off], page
        assert row.select_one("[data-style]") and row.select_one("#adv-label"), page
        box = soup.select_one("#tray #linebox")  # the line player is one of the tray's views
        assert box and box.has_attr("hidden") and box.select_one("#linestep[aria-live=polite]"), page
        assert box.select_one("#line-end").get_text(strip=True) == back, page
        assert soup.select_one("#ideas-again"), page
        # the stage's bar: 2D / 3D, and the menu with the advisor, the ideas, the marks and New game
        bar = soup.select_one("#gbar")
        assert bar.select_one("[data-style=\"3d\"]") and bar.select_one("#menu-btn[aria-controls=menu]"), page
        items = ["ideas-again", "show-key", "new", "how-read", "about-engine"]
        assert [b.get("id") for b in bar.select("#menu .mi")] == items, page
        # the two at its foot are plain links away from the game, in the page's own language
        links = ["learn-reading.html", "sources.html#xqwlight"]
        assert [a.get("href") for a in bar.select("#menu a.mi")] == links, page
        assert not soup.select_one(".mnote"), page
        assert bar.select("#menu [data-adv]"), page
        # the engine's credit and its GPL notice are the Sources page's (sources.html#xqwlight, one tap away in the
        # menu, asserted above); the play page holds no small print of its own, as no footer does since 2026-12-02
        assert not soup.select_one(".legal"), page
        assert not soup.select_one(".credit, .below, .play-note"), page
        # the HUD: the turn row, and the tray's home the context row, with one view at a time over it; what's said goes
        # to the one live region, so the rows that change with every tap don't speak themselves
        tray = soup.select_one("#tray")
        assert soup.select_one("#hud-turn") and tray.select_one("#tray-home #hud-ctx"), page
        assert tray.select_one("#tray-live[aria-live=polite]"), page
        assert not soup.select_one("#hud-turn[aria-live], #hud-ctx[aria-live]"), page
        assert tray.select_one("#tray-view").has_attr("hidden"), page


def test_vendored_engine_is_unmodified_and_loads_only_for_a_game():
    """The play page's computer opponent, XQWLight (GPL-2.0-or-later), is served exactly as published: every file
    matches the size and SHA-256 its README lists, and the license is beside it. Only the play page's worker loads it,
    only the play page's script starts that worker, and only the play pages load that script."""
    import hashlib

    folders = sorted(DOCS.glob("vendor/xqwlight-*"))
    assert len(folders) == 1, folders
    readme = (folders[0] / "README.md").read_text(encoding="utf-8")
    rows = re.findall(r"\| `([\w.]+)` \| [^|]+ \| (\d+) \| `([0-9a-f]{64})` \|", readme)
    assert {f for f, _, _ in rows} == {"position.js", "search.js", "book.js", "LICENSE"}, rows
    for f, size, sha in rows:
        data = (folders[0] / f).read_bytes()
        assert len(data) == int(size) and hashlib.sha256(data).hexdigest() == sha, "%s was changed" % f
    assert "GNU GENERAL PUBLIC LICENSE" in (folders[0] / "LICENSE").read_text(encoding="utf-8")
    texts = {p.relative_to(DOCS).as_posix(): p.read_text(encoding="utf-8")
             for p in [*DOCS.glob("*.html"), *generated(), *DOCS.glob("js/*.js"), DOCS / "404.html"]}
    loads = lambda pattern: sorted(k for k, v in texts.items() if re.search(pattern, v))  # noqa: E731
    # (play.js's is its blob: worker importing play-worker.js, so the page's service worker serves the engine offline)
    assert loads(r"importScripts\(") == ["js/play-worker.js", "js/play.js"]
    assert loads(r"play-worker\.js\?v=") == ["js/play.js"]
    assert loads(r'<script[^>]+js/play\.js') == ["play.html", "yue/play.html", "zh-hans/play.html", "zh-hant/play.html"]


def test_play_page_loads_nothing_3d_until_it_is_chosen():
    """The play page's 3D board (js/play3d.js, with three.js, the Draco decoder and the .glb models) loads only when
    the reader chooses 3D: no play page loads three.js or a model by itself (its import map only names three.js),
    play.js reaches play3d.js only through a dynamic import(), and three.js is imported by play3d.js, the studio's own
    script, loops.js (the live loops, js/renders.js, and the landing page's story, js/story.js) and the Build page's
    pauses (js/pauses.js), and the tops' forms and the board's script for those scenes (js/tops3d.js, js/script3d.js),
    nothing else."""
    for page in ("play.html", "zh-hant/play.html", "zh-hans/play.html", "yue/play.html"):
        html = (DOCS / page).read_text(encoding="utf-8")
        assert not re.search(r'<script[^>]+src="[^"]*three', html), page
        assert "modulepreload" not in html and ".glb" not in html and "play3d" not in html, page
        assert '<script type="importmap">' in html and '"three":' in html, page
    play = (DOCS / "js" / "play.js").read_text(encoding="utf-8")
    assert not re.search(r'^\s*import\b[^(]*?from\s*"(three|\./play3d|\./board3d)', play, re.M)
    assert re.search(r'import\("\./play3d\.js\?v=[0-9a-f]+"\)', play)
    importers = sorted(p.name for p in DOCS.glob("js/*.js")
                       if re.search(r'from\s+"three', p.read_text(encoding="utf-8")))
    assert importers == ["loops.js", "pauses.js", "play3d.js", "script3d.js", "studio.js", "tops3d.js"], importers


def test_landing_page_tells_one_story():
    """The landing page (V2, one object): the brown head with 象 growing up on its scale of four stops, then the story
    in two halves around the river (楚河, 漢界, the nine files): Learn and Play, then Design and Build. Each half is a
    stage holding the set (js/story.js) and its chapters, each chapter its words (a mark, a heading, a button to its
    page) and the span of the story it plays (Build's in two parts), the spans running
    on from 0 to 7 without a gap; each stage's stills are the states inside its spans, the story's first loaded with the
    page and the others named for later, every one on disk with its shadow's mask; and Build's hand on the chariot is
    there."""
    from bs4 import BeautifulSoup

    for page in ("index.html", "zh-hant/index.html", "zh-hans/index.html", "yue/index.html"):
        soup = BeautifulSoup((DOCS / page).read_text(encoding="utf-8"), "html.parser")
        main = soup.select_one("main")
        head = main.select_one("section.phead")
        assert head and "brown" in head["class"] and head.select_one("h1"), page
        assert len(head.select(".lin-scale [role=radio]")) == 4, page
        kids = [el for el in main.find_all(["section", "div"], recursive=False)]
        kinds = ["head" if "phead" in el.get("class", []) else "river" if "river" in el.get("class", []) else
                 "story" if "story-half" in el.get("class", []) else el.name for el in kids]
        assert kinds == ["head", "story", "river", "story"], (page, kinds)
        halves = main.select(":scope > .story-half")
        ids = [[s.get("id") for s in h.select(":scope > section.chapter")] for h in halves]
        assert ids == [["learn", "game"], ["design", "build"]], (page, ids)
        river = main.select_one(":scope > .river")
        assert len(river.select("i.f")) == 9 and len(river.select(".say")) == 2, page
        href = {"learn": "learn-pieces.html", "game": "play.html", "design": "studio.html", "build": "print.html"}
        spans = []
        for h in halves:
            blocks = h.select(":scope > [data-t]")
            spans += [tuple(float(x) for x in b["data-t"].split()) for b in blocks]
            lo, hi = float(blocks[0]["data-t"].split()[0]), float(blocks[-1]["data-t"].split()[-1])
            stage = h.select(":scope > .story-stage .story-obj")
            assert len(stage) == 1 and stage[0].get("role") == "img" and stage[0].get("aria-label"), page
            posters = stage[0].select(".poster[data-at]")
            ats = [float(p["data-at"]) for p in posters]
            assert ats == sorted(ats) and lo <= ats[0] and ats[-1] <= hi, (page, ats)
            imgs = [p.select_one("img") for p in posters]
            first = h is halves[0]  # only the story's first still loads with the page
            assert bool(imgs[0].get("src")) == first, page
            assert all(i.get("data-src") and not i.get("src") for i in imgs[first:]), page
            for i in imgs:
                name = (i.get("src") or i["data-src"]).split("img/story/")[1]
                assert (DOCS / "img" / "story" / name).exists(), name
                assert (DOCS / "img" / "story" / name.replace(".webp", "-shadow.webp")).exists(), name
        assert spans[0][0] == 0 and spans[-1][-1] == 7, (page, spans)
        assert all(list(s) == sorted(s) and len(s) >= 2 for s in spans), (page, spans)
        assert all(a[-1] == b[0] for a, b in zip(spans, spans[1:])), (page, spans)
        for ch in main.select("section.chapter"):
            words = ch.select_one(".ch-words")
            assert words.select_one(".head .say.mark") and words.select_one(".head h2"), (page, ch["id"])
            assert not words.select_one(".rub"), (page, ch["id"])  # no rubbing beside the mark (Alex, 2026-12-03)
            assert [a["href"] for a in words.select("a.btn")] == [href[ch["id"]]], (page, ch["id"])
        assert soup.select_one("#build #handTurn") and soup.select_one("#build #handHint"), page


def css_block(css, head):
    """The body of the first at-rule or rule that starts with head, by its braces."""
    i = css.index(head) + len(head)
    depth, j = 1, i
    while depth:
        depth += {"{": 1, "}": -1}.get(css[j], 0)
        j += 1
    return css[i:j - 1]


def test_story_never_ends_over_an_empty_page():
    """Alex (2026-12-02, his iPhone): "Under the Build It section on the home page, there is a big blank section." The
    story's last beats (the chariot taken apart, then the set turned slowly round as the colophon comes) once had a
    block of their own with no words, an empty page under the stage. Now every block of the story is a chapter with its
    words and its button, held on the screen for the whole of its part: Build plays both of the last parts, sharing its
    held scroll between them by its data-pace (js/story.js), so its words stay until the story ends (on a phone the last
    turn plays on through the close, as the set comes down over the colophon), and its room is the largest; the story's
    last part ends by the page's foot at the latest."""
    from bs4 import BeautifulSoup

    for page in ("index.html", "zh-hant/index.html", "zh-hans/index.html", "yue/index.html"):
        soup = BeautifulSoup((DOCS / page).read_text(encoding="utf-8"), "html.parser")
        assert not soup.select(".story-close"), page
        blocks = soup.select(".story-half [data-t]")
        for b in blocks:  # no spacer: every block of the story has its words and its one button
            assert b.name == "section" and "chapter" in b["class"], (page, b.get("class"))
            assert b.select_one(".ch-words .head h2") and b.select_one(".ch-words a.btn"), (page, b.get("id"))
        last = blocks[-1]
        assert last["id"] == "build" and last["data-t"].split()[-1] == "7", page
        stops, pace = last["data-t"].split(), last.get("data-pace", "").split()
        assert len(stops) == 3 and len(pace) == len(stops) - 1 and all(float(w) > 0 for w in pace), (page, stops, pace)
    css = (DOCS / "css" / "site.css").read_text(encoding="utf-8")
    assert "story-close" not in css
    span = re.compile(r"\.story-half \.ch-(\w+)(?:,[^{]*)?\{--span:(\d+)svh")
    spans = lambda text: {m.group(1): int(m.group(2)) for m in span.finditer(text)}
    at = css.index("@media(max-width:1023px){\n  .story-half{")  # the story on a phone
    phone = css_block(css[at:], "@media(max-width:1023px){")
    for where, found in (("wide", spans(css[:at])), ("phone", spans(phone))):
        assert found.get("build", 0) > max(v for k, v in found.items() if k != "build"), (where, found)
    js = (DOCS / "js" / "story.js").read_text(encoding="utf-8")
    assert "el.dataset.pace" in js and "if (i === blocks.length - 1) y1 = Math.min(y1, foot);" in js


def test_story_stage_fades_at_its_foot():
    """Alex (2026-12-02, his iPhone): "when the text scrolls underneath the board animation, maybe it could roll off
    with a fade to nothing, similar to how the edges of that board view do… It just looks abrupt the way it is now." On
    a phone the words pass under the stage, whose ground hides them: it is the page's own paint (the body's, so no band
    shows in any mode or colorway) faded out at its foot by a still mask (nothing drawn as the page scrolls), inside
    the stage, so the words held just under it are whole. It is never a hard backdrop again."""
    css = (DOCS / "css" / "site.css").read_text(encoding="utf-8")
    body = re.search(r"\nbody\{([^}]*)\}", css).group(1)
    assert "background:var(--bg)" in body
    base = re.search(r"\n\.story-stage::before\{([^}]*)\}", css).group(1)
    assert "inset:0" in base and "background" not in base  # the stage's own box, and nothing painted on a wide screen
    at = css.index("@media(max-width:1023px){\n  .story-half{")  # the story on a phone
    phone = css_block(css[at:], "@media(max-width:1023px){")
    rule = css_block(phone, ".story-stage::before{")
    assert "background:var(--bg)" in rule, rule
    for prop in ("-webkit-mask-image", "mask-image"):
        m = re.search(r"(?:^|[;\s])%s:(linear-gradient\((.*?)\))(?:;|$)" % re.escape(prop), rule, re.S)
        assert m, (prop, rule)
        stops = m.group(2)
        assert stops.startswith("currentcolor calc(100% - var(--fade))") and stops.endswith("transparent"), stops
    assert re.search(r"--fade:clamp\(\d+px,calc\(var\(--stage-h\) \* \.\d+\),\d+px\)", phone)
    # every other ground the stage has is none (a phone on its side: the words stand beside it)
    others = [m.group(1) for m in re.finditer(r"\.story-stage::before\{background:([^;}]*)", css)]
    assert others and all(v in ("var(--bg)", "none") for v in others), others



def test_story_closes_on_the_set_in_the_middle():
    """Alex (2026-12-02, desktop): "When I scroll all the way to the bottom of the home screen and see the board full
    screen, I think it's okay for that to be essentially our footer, but it should be centered at least." On a wide
    screen the story's last words have room to leave as the colophon comes, and as they leave, js/story.js moves the
    set from its six files to the middle of the content and of the room between the bar and the colophon at the page's
    foot, made small enough to fit there: measured with the rest of the story (offsets, never a rect of the moved box)
    and played as a transform, nothing read from the layout as the page scrolls; with reduced motion it stays put."""
    css = (DOCS / "css" / "site.css").read_text(encoding="utf-8")
    # (2026-12-03: 80 px more than stage less 160, so the last words pass wholly under the bar: tests/renders.test.mjs;
    # 2026-12-04: 30 px more for the colophon's 30 px less, one quiet line)
    room = "@media(min-width:1024px){.story-b > .chapter:last-child{padding-bottom:calc(var(--stage-h) - 50px)}}"
    assert room in css
    js = (DOCS / "js" / "story.js").read_text(encoding="utf-8")
    body = css_block(js, "function closing(spans, halves, nav, foot, y, end) {")
    assert "reduced" in body and "wide.matches" in body and "el.offsetWidth" in body and "el.offsetLeft" in body
    assert ".site-foot" in body and "Math.min(1, room /" in body
    play = css_block(js, "function closeAt(y) {")
    assert "getBoundingClientRect" not in play and "offset" not in play and "getComputedStyle" not in play
    assert "style.transform" in play and "u * u * (3 - 2 * u)" in play
    assert "closeAt(y);" in css_block(js, "const draw = () => {")
    assert 'const wide = matchMedia("(min-width: 1024px)");' in js


def test_story_closes_on_a_phone_as_on_a_wide_screen():
    """Alex (2026-12-02, his iPhone, the page's foot): Build's mark sat half in the stage's fade, its readings gone, a
    stray piece of its rubbing beside it, and an empty band over the colophon: "It doesn't look right." Then: "You can
    make the bottom of the home screen more similar to what happens on the desktop." On a phone (the stage over the
    words: below 1024 px, but for a phone on its side) Build's words play their parts held under the stage, then leave
    under its fade as every chapter's do, with room to go (the window less the bar, the stage and the colophon's margin,
    so they have gone by the foot under a colophon of any height); as their last lines dissolve, js/story.js closing()
    brings the set down from the stage to rest with its drawing in the middle of the room between the bar and the
    colophon, grown where it can, still turning: the orbit's last part runs on to the page's foot, its parts' shares of
    the held scroll as they were. The same query in CSS and JS; with reduced motion it dissolves out and back in rather
    than travel. The chapters' rubbings are gone from the phone's story: a character high in the band over the heading,
    under the fade, they read as smudges."""
    css = (DOCS / "css" / "site.css").read_text(encoding="utf-8")
    at = css.index("@media(max-width:1023px){\n  .story-half{")  # the story on a phone
    phone = css_block(css[at:], "@media(max-width:1023px){")
    room = (".story-b > .chapter:last-child{padding-bottom:calc(100lvh - var(--nav-h) - var(--stage-h)"
            " - clamp(24px,4vw,56px))}")
    assert room in phone and ".story-b{overflow-x:clip}" in phone
    assert ".rub" not in css  # the chapters' rubbings are gone everywhere now (Alex, 2026-12-03)
    # a phone on its side keeps the words beside the stage, and its own room after them (a later rule, the same weight)
    side = "@media(min-width:1024px),(max-width:1023px) and (max-height:500px) and (orientation:landscape){"
    assert css.index(side) > at
    assert ".story-half > .chapter:last-child{padding-bottom:" in css_block(css[css.index(side):], side)
    js = (DOCS / "js" / "story.js").read_text(encoding="utf-8")
    assert 'matchMedia("(max-width: 1023px)")' in js
    assert 'matchMedia("(max-height: 500px) and (orientation: landscape)")' in js
    assert "const phone = () => narrow.matches && !onSide.matches;" in js
    body = css_block(js, "function closing(spans, halves, nav, foot, y, end) {")
    assert "const gone = end.bottom - (nav + h.h) - 40;" in body
    assert "dissolve: reduced" in body and "phone: true" in body
    assert "REST * side * grow" in body and "Math.min(GROW, w / (SET_W * side), room / side)" in body
    rest = float(re.search(r"REST = ([\d.]+)", js).group(1))
    # measured: the s7 still's object 7.1 % below its square's middle, the live set at T 7 7.4 %
    assert 0.06 <= rest <= 0.08, rest
    meas = css_block(js, "function measure() {")
    assert "if (over) spans[spans.length - 1].y1 = foot;" in meas and "phone()" in meas
    assert "closing(spans, halves, nav, foot, y, over && end)" in meas
    play = css_block(js, "function closeAt(y) {")
    assert "getBoundingClientRect" not in play and "offset" not in play and "getComputedStyle" not in play
    assert "style.opacity" in play and "past / 2" in play
    # grown, it is drawn at its grown size (one resize as the close begins, never one a frame), as sharp as in the stage
    draw = css_block(js, "const draw = () => {")
    assert "if (grow !== live.k) { live.fit(grow); live.f = null; }" in draw
    # at rest Build's words lie under the stage's ground, which lets taps through: wholly under it, they take none
    assert "hide = end.bottom - (nav + h.h - fadeOf(el.offsetParent))" in body
    assert 'c.words.style.pointerEvents = off ? "none" : ""' in play


def test_the_set_is_the_readers_at_the_storys_end():
    """Alex (2026-12-02): "when you're scrolled all the way to the bottom, the model then becomes manipulable, and you
    can turn it, you could flip it, you can have the controls, you could pinch to zoom, you could zoom out, and then
    when you start to scroll back up, it swings back into the correct position and locks into the animations for
    everything above." One hand (js/story.js) holds the chariot in Build's part and the whole set at the story's end
    (G.rest: the close's end, or the page's foot): a sideways drag with a little run-on, the buttons and arrow keys,
    and at the end a pinch, Safari's gesture events or the wheel with ctrl or meta (a plain wheel scrolls); a
    vertical swipe on the set scrolls the page (touch-action: pan-y). Scrolled up from the foot it eases home (350
    ms, the shorter way round) and the scroll has the set again. loops.js turns the camera round (the light keeps to
    the viewer), turns the whole set over and sets it down, and lengthens the lens. The controls are round buttons
    under the set, inside Build's chapter (so the chapter is still its half's last child), hidden from every key and
    tap until the set is the reader's."""
    from bs4 import BeautifulSoup

    for page in ("index.html", "zh-hant/index.html", "zh-hans/index.html", "yue/index.html"):
        soup = BeautifulSoup((DOCS / page).read_text(encoding="utf-8"), "html.parser")
        half = soup.select_one(".story-b")
        # Build stays its half's last child (the rules that give it its room are :last-child)
        assert half.select(":scope > section.chapter")[-1] is half.select(":scope > *")[-1], page
        box = soup.select_one("#build > .hands")
        assert box and box.get("role") == "group" and box.get("aria-labelledby") == "handsCue", page
        acts = [b["data-act"] for b in box.select("button.round-btn[data-act]")]
        assert acts == ["left", "right", "over", "out", "in", "home"], (page, acts)
        assert all(b.get("aria-label") and b.get("type") == "button" for b in box.select("button")), page
        assert box.select_one("#handsCue").get_text(strip=True), page
    css = (DOCS / "css" / "site.css").read_text(encoding="utf-8")
    hands = re.search(r"\n\.hands\{([^}]*)\}", css).group(1)
    assert "opacity:0" in hands and "visibility:hidden" in hands
    assert ".hands.on{opacity:1;visibility:visible" in css
    assert "@media(pointer:coarse){.hands :is([data-act=in],[data-act=out]){display:none}}" in css
    assert ".story-obj > canvas.held{pointer-events:auto;cursor:grab;touch-action:pan-y}" in css
    js = (DOCS / "js" / "story.js").read_text(encoding="utf-8")
    at = js.index("const hand = (() => {")
    hand = js[at:js.index("})();", at)]
    assert 'G && y >= G.rest - 6 ? "set"' in hand and 'if (was === "set") home();' in hand
    assert "glide(all, 350)" in hand and "3 * Math.PI) % (2 * Math.PI) - Math.PI" in hand
    assert 'canvas.addEventListener("touchmove", tmove, active)' in hand and "e.touches.length !== 2" in hand
    assert "!(e.ctrlKey || e.metaKey)" in hand and '"gesturechange"' in hand
    assert "getBoundingClientRect" not in hand and "getComputedStyle" not in hand  # nothing read from the layout
    assert "rest: close ? close.y1 : foot" in js and "hand.update(y);" in css_block(js, "const draw = () => {")
    loops = (DOCS / "js" / "loops.js").read_text(encoding="utf-8")
    assert "hand: (y, o, z = 1, whole = false) =>" in loops and "c.lens *= zoom;" in loops
    assert "all.rotation.x = Math.PI * flipped;" in loops and "all.rotation.x = 0; all.position.z = 0;" in loops


def test_every_rule_character_reads_and_opens_a_card():
    """Alex, 2026-12-02, on Learn's rules in a minute: "These should all be underlined and be clickable so that I could
    learn how to say them. It should also have pinyin and Jyutping." Each rule's character is a button with a name, set
    with its readings as data/set.json has them (the glossary's word, or a piece's character read as its side's), and
    opens its card: a glossary word's dictionary card (js/terms.js), or 將 and 帥 their pieces' character cards
    (js/charcard.js). The rules card's are the same buttons, its readings in the cards they open (at 7.4 pt they would
    print at 4 pt), printed as the rings they were."""
    import json

    import pytest
    bs4 = pytest.importorskip("bs4")
    data = json.loads((ROOT / "data" / "set.json").read_text(encoding="utf-8"))
    glossary = {g["id"]: g for g in data["glossary"]}
    pieces = {p["id"]: p for p in data["pieces"]}

    def word(btn):
        """What the button's card is about: (traditional, simplified, pinyin, Jyutping)."""
        if "term" in btn["class"]:
            g = glossary[btn["data-term"]]
            assert len(g["trad"]) == 1, g["id"]
            return g["trad"], g["simp"], g["pinyin"][0], g["jyutping"][0]
        assert "xc" in btn["class"] and btn["aria-haspopup"] == "dialog", btn
        d = pieces[btn["data-kind"]][btn["data-side"]]
        return d["trad"], d["simp"], d["pinyin"], d["jyutping"]

    for d in ("", "zh-hant/", "zh-hans/", "yue/"):
        lists = (("guide.html", ".lc .rules > li", list("先吃將帥困止")),
                 ("rules-card.html", ".crules > li", list("先吃帥困止")))
        for page, rules, want in lists:
            soup = bs4.BeautifulSoup((DOCS / d / page).read_text(encoding="utf-8"), "html.parser")
            items = soup.select(rules)
            seen = []
            for li in items:
                btns = li.select(":scope > button.ic")
                assert len(btns) == 1, (d, page, str(li)[:120])
                b = btns[0]
                assert b.get("type") == "button" and not b.get("aria-hidden"), (d, page, b)
                trad, simp, py, jp = word(b)
                shown = simp if d == "zh-hans/" else trad
                label = b.get("aria-label", "")
                # the character and its readings, and in the page's language what it opens
                assert label.startswith(shown) and py in label and jp in label, (d, page, label)
                english = bool(re.search("[A-Za-z]{4}", label.replace(py, "").replace(jp, "")))
                assert (d == "") == english, (d, page, label)
                if page == "guide.html":  # pinyin above, the character, Jyutping below
                    cells = b.select(".say .c")
                    assert len(cells) == 1, (d, b)
                    got = [cells[0].select_one(s).get_text() for s in (".py", "b", ".jp")]
                    assert got == [py, shown, jp], (d, b)
                    assert b.select_one(".say")["aria-hidden"] == "true"
                else:
                    assert b.get_text() == shown, (d, b)
                seen.append(trad)
            assert seen == want, (d, page, seen)
    # the dotted underline of a dictionary word, on the character, and the ring kept in print
    guide = (DOCS / "css" / "guide.css").read_text(encoding="utf-8")
    assert re.search(r"\.lc \.rules \.ic b\{[^}]*text-decoration:underline dotted", guide)
    card = (DOCS / "css" / "card.css").read_text(encoding="utf-8")
    assert re.search(r"\.crules button\.ic\{[^}]*text-decoration:underline dotted", card)
    printed = r"@media print\{[^}]*(?:\}[^}]*)*\.crules button\.ic\{text-decoration:none;background:none;padding:0\}"
    assert re.search(printed, card)

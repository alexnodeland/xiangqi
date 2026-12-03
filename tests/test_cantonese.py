"""The Cantonese pages (docs/yue/, yue-Hant): written Cantonese from data/i18n/yue.json, beside the standard written
Chinese pages, every key a decision, every page offering every language, and Jyutping leading."""

import importlib.util
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
ZH = json.loads((ROOT / "data" / "i18n" / "zh-Hant.json").read_text(encoding="utf-8"))
YUE_TEXT = (ROOT / "data" / "i18n" / "yue.json").read_text(encoding="utf-8")
YUE = json.loads(YUE_TEXT)
SAME = "=zh-Hant"
# the menu's order (src/i18n.py LANGUAGES): folder, tag, name
LANGUAGES = [("", "en", "English"), ("zh-hans", "zh-Hans", "简体中文"), ("zh-hant", "zh-Hant", "繁體中文"),
             ("yue", "yue-Hant", "廣東話")]


def i18n():
    spec = importlib.util.spec_from_file_location("i18n_yue", ROOT / "src" / "i18n.py")
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def pages():
    return [p for d, _, _ in LANGUAGES for p in sorted((DOCS / d).glob("*.html")) if p.name != "404.html"]


def test_every_key_is_a_decision():
    """yue.json translates exactly what zh-Hant.json does, page units and the scripts' strings, and every field of
    data/set.json the Traditional translates: each a Cantonese text, or "=zh-Hant" for the Traditional's own text, said
    on purpose. A value that is the Traditional's text written out again is a marker in disguise; use the marker."""
    assert set(YUE) == {"_about", "units", "js", "data"}
    for section in ("units", "js"):
        lacking = [k for k in ZH[section] if k not in YUE[section]]
        extra = [k for k in YUE[section] if k not in ZH[section]]
        assert not lacking and not extra, "%s: no Cantonese for %s; no Traditional for %s" % (section, lacking, extra)
        for k, v in YUE[section].items():
            assert isinstance(v, str) and v.strip(), (section, k)
            assert v != ZH[section][k] or v == SAME, "%s %r: the 繁 text again; mark it %s" % (section, k, SAME)
            assert not v.startswith("=") or v == SAME, (section, k, v)
    mod = i18n()
    pairs = mod.data_pairs(json.loads((ROOT / "data" / "set.json").read_text(encoding="utf-8")))
    assert sorted(YUE["data"]) == sorted(pairs)
    for path, v in YUE["data"].items():
        assert v.strip() and (v != pairs[path][1] or v == SAME), path
    # the layout chore/american-english's converter reads (json.dumps, indent 1, a newline at the end)
    assert YUE_TEXT == json.dumps(YUE, ensure_ascii=False, indent=1) + "\n"


def test_the_cantonese_keeps_what_the_traditional_keeps():
    """Each translation keeps its English's placeholders and markup (a term, a link, a bold), and the repo's rules:
    the particle is 着, never 著; 俥 and 傌 are never written as anything else."""
    tag = re.compile(r"<(/?[a-z]+)([^>]*)>")
    for section in ("units", "js"):
        for k, v in YUE[section].items():
            if v == SAME:
                continue
            assert sorted(re.findall(r"\{\w+\}", v)) == sorted(re.findall(r"\{\w+\}", k)), (section, k, v)
            assert sorted(tag.findall(v)) == sorted(tag.findall(ZH[section][k])), (section, k, v)
            assert "著" not in v, (section, k)
    for path, v in YUE["data"].items():
        assert "著" not in v and "伡" not in v and "㐷" not in v, path


def test_a_missing_cantonese_string_is_named():
    """`just i18n-check` names every key the Cantonese lacks, in a page, the scripts or the data, and every one it
    holds that nothing uses; a marked key follows the Traditional."""
    mod = i18n()
    yue = json.loads(YUE_TEXT)
    unit, js, data = "Learn", "Your move.", "pieces/horse/red/story"
    for section, key in (("units", unit), ("js", js), ("data", data)):
        del yue[section][key]
    yue["units"]["An English sentence no page has"] = "冇呢句"
    yue["units"]["Board"] = SAME
    outputs, missing, orphans = mod.build(zh=ZH, yue=yue)
    assert ("yue", unit) in missing and ("yue js", js) in missing and ("yue data", data) in missing, missing
    assert not [m for m in missing if m[1] not in (unit, js, data)], missing
    assert ("yue", "An English sentence no page has") in orphans, orphans
    guide = outputs[str(DOCS / "yue" / "guide.html")]
    assert ">%s<" % ZH["units"]["Board"] in guide or ZH["units"]["Board"] in guide


def test_a_changed_english_field_marks_its_cantonese_stale():
    """The data lock holds the Cantonese to its English as it holds the Traditional: an English change leaves each
    translation that didn't change with it stale, and the field keeps its old entry until every one has."""
    mod = i18n()
    lock, stale = mod.stale_pairs({}, {"p": ("old", "舊")}, {"p": "舊嘅"})
    assert stale == [] and set(lock["p"]) == {"en", "zh", "yue"}
    new, stale = mod.stale_pairs(lock, {"p": ("new", "新")}, {"p": "舊嘅"})
    assert stale == ["yue:p"] and new["p"] == lock["p"]
    _, stale = mod.stale_pairs(new, {"p": ("new", "新")}, {"p": "新嘅"})
    assert stale == []
    _, stale = mod.stale_pairs(lock, {"p": ("new", "舊")}, {"p": "舊嘅"})
    assert stale == ["p", "yue:p"]


def test_every_page_offers_every_language():
    """Every page's language menu and its hreflang alternates come from src/i18n.py's LANGUAGES: the same page in each
    language, in the menu's order, the one shown marked current, and one tag for each language everywhere."""
    for path in pages():
        html = path.read_text(encoding="utf-8")
        here = "" if path.name == "index.html" else path.name
        mine = path.parent.name if path.parent != DOCS else ""
        menu = re.search(r'<div class="langmenu">(.*?)</div>', html).group(1)
        links = re.findall(r"<a ([^>]*)>([^<]*)</a>", menu)
        assert [name for _, name in links] == [n for _, _, n in LANGUAGES], path
        for (attrs, _), (d, tag, _) in zip(links, LANGUAGES):
            href = re.search(r'href="([^"]*)"', attrs).group(1)
            assert href == (("../" if mine else "") + (d + "/" if d else "") + here or "./"), (path, href)
            assert 'hreflang="%s"' % tag in attrs and 'lang="%s"' % tag in attrs, (path, attrs)
            assert ('aria-current="true"' in attrs) == (d == mine), (path, attrs)
        alts = [(re.search(r'hreflang="([^"]+)"', a).group(1), re.search(r'href="([^"]+)"', a).group(1))
                for a in re.findall(r'<link [^>]*rel="alternate"[^>]*>', html)]
        assert alts == [(tag, "https://xiangqi.alexnodeland.com/" + (d + "/" if d else "") + here)
                        for d, tag, _ in LANGUAGES], (path, alts)


def test_cantonese_pages_lead_with_jyutping():
    """The Cantonese pages say what they are (lang, XQ_LANG) and put Jyutping first: html[data-readings], which the
    scripts and a "Hear it" control read for their order, and the stacks' order in the page's own style."""
    mod = i18n()
    for path in sorted((DOCS / "yue").glob("*.html")):
        html = path.read_text(encoding="utf-8")
        root = re.search(r"<html[^>]*>", html).group(0)
        assert 'lang="yue-Hant"' in root and 'data-readings="jyutping pinyin"' in root, path.name
        assert 'window.XQ_LANG="yue-Hant"' in html and mod.YUE_STYLE in html, path.name
        assert "zh-hant/" not in re.sub(r'<(?:a|link) [^>]*hreflang="zh-Hant"[^>]*>', "", html), path.name
    for d in ("", "zh-hant", "zh-hans"):  # the other pages keep pinyin first
        html = (DOCS / d / "guide.html").read_text(encoding="utf-8")
        assert "data-readings" not in re.search(r"<html[^>]*>", html).group(0), d
    guide = (DOCS / "yue" / "guide.html").read_text(encoding="utf-8")
    assert "將軍, zoeng1 gwan1, jiāngjūn" in guide and "將軍, jiāngjūn, zoeng1 gwan1" not in guide


# a reading stack's cell: pinyin, character, Jyutping (either reading may be absent)
CELL = r'<span class="c">(?:<span class="py">([^<]*)</span>)?<b>(.)</b>(?:<span class="jp">([^<]*)</span>)?</span>'
CELLS = r'(?:<span class="c">(?:<span class="py">[^<]*</span>)?<b>.</b>(?:<span class="jp">[^<]*</span>)?</span>)+'


def test_table_talks_mark_says_play_chess_as_its_page_does():
    """Table talk's mark, wherever it stands alone (Learn's strip, Strategy's way on, and so the phone's running head,
    which takes the strip's), is Mandarin's 下棋 on the English, 繁 and 简 pages, and Cantonese's 捉棋 on the 粵 pages,
    with its Jyutping (zuk1 kei2) and no pinyin: no Mandarin word, so no Mandarin reading (src/i18n.py YUE_MARKS, from
    data/set.json's site_marks)."""
    to_talk = re.compile(r'<a [^>]*href="learn-talk\.html"[^>]*><span [^>]*class="[^"]*\bsay\b[^"]*"[^>]*>(%s)</span>'
                         % CELLS)
    stacks = re.compile(r'class="[^"]*\bsay\b[^"]*"[^>]*>(%s)</span>' % CELLS)
    for d in ("", "zh-hant", "zh-hans", "yue"):
        seen = []
        for page in ("guide.html", "learn-pieces.html", "learn-reading.html", "learn-strategy.html", "learn-talk.html"):
            html = (DOCS / d / page).read_text(encoding="utf-8")
            marks = [re.findall(CELL, m.group(1)) for m in to_talk.finditer(html)]
            assert marks, (d, page, "no mark on the way to Table talk")
            seen += [(page, m) for m in marks]
            if d == "yue":  # and no stack standing alone on a Cantonese page spells 下棋
                spelt = ["".join(c[1] for c in re.findall(CELL, s)) for s in stacks.findall(html)]
                assert "下棋" not in spelt, page
        want = [("", "捉", "zuk1"), ("", "棋", "kei2")] if d == "yue" else [("xià", "下", ""), ("qí", "棋", "")]
        assert all(m == want for _, m in seen), (d, [x for x in seen if x[1] != want])
        # the strip on each of the five chapters, and Strategy's way on
        assert len(seen) == 6, (d, len(seen))


def test_scripts_know_the_cantonese_pages():
    """A script that picks by the page's language treats the Cantonese pages as Traditional (and their *_yue data as
    theirs): every comparison with "zh-Hant" in the site's scripts says what yue-Hant does on the same line."""
    files = [*sorted(DOCS.glob("js/*.js")), *sorted(DOCS.glob("*.html"))]
    for f in files:
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            if re.search(r'[!=]==? ?"zh-Hant"', line):
                assert "yue-Hant" in line, "%s:%d: %s" % (f.name, n, line.strip()[:120])

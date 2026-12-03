"""Sources for the guide's footnotes, generated from the research records rather than typed in.

Each piece side gets up to five footnotes, in the order the guide shows them:
  readings  Unihan and CUHK's Cantonese pronunciation database, for the side's character
  top       the Wikimedia Commons tracing(s) src/glyphs.py drew the top from (TOPS)
  lineage   the Commons tracings in its storage square's lineage (LINEAGE)
  story     Wiktionary's glyph origin and CUHK's character database, for the side's character and its top's
  saying    the dictionaries ref/sayings-and-talk.md names for the saying

The tracings come from ref/glyphs/SOURCES.md, keyed by the file names src/glyphs.py traces, so a top can only
cite the file it was actually drawn from. src/i18n.py puts the result in the website's copy of data/set.json.

The Sources page (docs/sources.html) is the same records gathered (bibliography()): each source the footnotes name,
once in each group of what it supports, with where it lives, who publishes it, its license where the site reuses its
material and what the site used it for (SOURCES, below); src/i18n.py writes it into sources.html, and every footnote
card in the guide links to its sources' entries there (each source record's "bib", the entry's id). Its last group,
the thanks, names once each thing the set and the site are made with (the model it remixes, the fonts, the CAD, the
play page's engine) and closes on the set's own licenses (OWN); a source named there is named nowhere else on the page.
"""
import ast
import html
import json
import os
import re
from urllib.parse import quote

ROOT = os.getcwd()
SIDES = ("red", "black")
# the site's piece ids -> src/glyphs.py's (it spells the cannon "canon")
GLYPH_ID = {"general": "general", "advisor": "advisor", "elephant": "elephant", "chariot": "chariot", "horse": "horse",
            "cannon": "canon", "soldier": "soldier"}
# the abbreviations ref/sayings-and-talk.md uses, and where each one's entry for a word is
DICTS = {
    "WT": ("Wiktionary", lambda w: "https://en.wiktionary.org/wiki/" + quote(w)),
    "MOE": ("Taiwan MOE dictionary", lambda w: "https://dict.revised.moe.edu.tw/search.jsp?md=1&word=" + quote(w)),
    "MDBG": ("MDBG", lambda w: "https://www.mdbg.net/chinese/dictionary?wdqb=" + quote(w)),
    "CD": ("CantoDict", lambda w: "https://www.cantonese.sheik.co.uk/dictionary/search/?searchtype=1&text=" + quote(w)),
    "WHK": ("words.hk", lambda w: "https://words.hk/zidin/" + quote(w)),
    "CUHK": ("CUHK Cantonese readings", lambda w: cuhk_can(w)),
}


def cuhk_can(ch):
    """CUHK 粵語審音配詞字庫 takes its query in Big5; a character outside Big5 has no entry to link."""
    try:
        return "https://humanum.arts.cuhk.edu.hk/Lexis/lexi-can/search.php?q=" + quote(ch.encode("big5"))
    except UnicodeEncodeError:
        return None


def literal(path, name):
    """A dict literal assigned at the top level of a Python file, read without running the file."""
    tree = ast.parse(open(path, encoding="utf-8").read())
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(getattr(t, "id", None) == name for t in node.targets):
            return ast.literal_eval(node.value)
    raise KeyError("%s not found in %s" % (name, path))


def commons():
    """ref/glyphs/SOURCES.md: tracing file name -> its Commons page."""
    out = {}
    for line in open(os.path.join(ROOT, "ref", "glyphs", "SOURCES.md"), encoding="utf-8"):
        m = re.match(r"\| (\S+\.svg) \| (https://commons\.wikimedia\.org/\S+) \|", line)
        if m:
            out[m.group(1)] = m.group(2)
    return out


def saying_sources():
    """ref/sayings-and-talk.md's underside table: 'red general' -> the abbreviations in its notes."""
    text = open(os.path.join(ROOT, "ref", "sayings-and-talk.md"), encoding="utf-8").read()
    table = text.split("## Piece undersides", 1)[1].split("\n## ", 1)[0]
    out = {}
    for line in table.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 7 or not re.match(r"(red|black) \w+", cells[0]):
            continue
        key = " ".join(cells[0].split()[:2])
        out[key] = [a for a in DICTS if re.search(r"\b%s\b" % a, cells[6])]
    return out


def tracing(files, char, script):
    name = "%s-%s.svg" % (char, script)
    if name not in files:
        raise KeyError("%s is traced but not in ref/glyphs/SOURCES.md" % name)
    return {"name": "Wikimedia Commons", "what": char, "script": {"oracle": "oracle bone"}.get(script, script),
            "url": files[name]}


# --- the bibliography ------------------------------------------------------------------------------------------
# the groups, in the page's order: id, label, the method in one line, and the footnote parts each gathers
GROUPS = [
    ("glyphs", "Glyph forms", "Every ancient form on a top or a well floor is traced from one that really survives, "
     "and each tracing's page and checksum are on record.", ("top", "lineage")),
    ("etymology", "Etymologies", "Each piece's story follows what scholars have published about its character, and "
     "where they disagree, the story says so.", ("story",)),
    ("readings", "Readings", "Every Mandarin and Cantonese reading comes from the dictionaries, and the Cantonese is "
     "checked again against Unihan, CUHK, words.hk and CantoDict.", ("readings",)),
    ("sayings", "Sayings", "Each saying is a headword in a dictionary. Where no dictionary gives a whole phrase in "
     "Jyutping, its reading is put together from each character's own.", ("saying",)),
    ("recordings", "Recordings", "Recordings by Luilui6666 (Lingua Libre, CC0) for the Cantonese readings on the "
     "cards, played once checked by ear; everything else the cards say is the device's own voice.", ()),
    ("credits", "With thanks", "The set began as another maker's design, and remixes it under that design's license. "
     "Free fonts letter it; free software builds it and plays against you.", ()),
]
GROUP_OF = {k: g for g, _, _, keys in GROUPS for k in keys}
# every source, by (group, the name the footnotes give it): id (the entry's, within its group), title, its home, who
# publishes it, its license where the site reuses its material, and what the site used it for. Footnotes name the
# first ones of a group; the rest (the readings' cross-checks, the thanks) are cited here alone. A thanks entry may
# also carry "anchor" (its id on the page, kept for a link from elsewhere on the site) and "more" (a sentence of HTML
# after what it was used for, for the links it needs); "by" may be left out where nobody publishes it as a work.
SOURCES = {
    ("glyphs", "Wikimedia Commons"): {
        "id": "commons", "title": "Ancient Chinese Characters project", "by": "Wikimedia Commons",
        "url": "https://commons.wikimedia.org/wiki/Commons:Ancient_Chinese_characters_project",
        "licence": "Public domain", "used": "The tracings every top and well floor is drawn from."},
    ("glyphs", "CUHK character database"): {
        "id": "cuhk-forms", "title": "漢語多功能字庫", "by": "The Chinese University of Hong Kong",
        "url": "https://humanum.arts.cuhk.edu.hk/Lexis/lexi-mf/",
        "used": "How red's elephant top sets its traced 木 and 目, as one inscription does, in oracle bone and in "
                "seal."},
    ("etymology", "Wiktionary"): {
        "id": "wiktionary", "title": "Wiktionary", "by": "Wikimedia Foundation", "url": "https://en.wiktionary.org/",
        "used": "Each character's glyph origin."},
    ("etymology", "CUHK character database"): {
        "id": "cuhk-forms", "title": "漢語多功能字庫", "by": "The Chinese University of Hong Kong",
        "url": "https://humanum.arts.cuhk.edu.hk/Lexis/lexi-mf/",
        "used": "Each character's ancient forms and how its meaning grew."},
    ("readings", "Unihan"): {
        "id": "unihan", "title": "Unihan database", "by": "Unicode Consortium", "url": "https://www.unicode.org/charts/unihan.html",
        "used": "Each piece's Mandarin and Cantonese readings."},
    ("readings", "CUHK Cantonese readings"): {
        "id": "cuhk-cantonese", "title": "粵語審音配詞字庫", "by": "The Chinese University of Hong Kong",
        "url": "https://humanum.arts.cuhk.edu.hk/Lexis/lexi-can/", "used": "Each piece's Cantonese reading."},
    ("readings", "Wiktionary"): {
        "id": "wiktionary", "title": "Wiktionary", "by": "Wikimedia Foundation", "url": "https://en.wiktionary.org/",
        "used": "The readings of the table talk and the site's marks."},
    ("readings", "words.hk"): {
        "id": "words-hk", "title": "words.hk 粵典", "by": "words.hk", "url": "https://words.hk/",
        "used": "Cantonese words, and their changed tones."},
    ("readings", "CantoDict"): {
        "id": "cantodict", "title": "CantoDict", "by": "Adam Sheik", "url": "https://www.cantonese.sheik.co.uk/",
        "used": "A second check on Cantonese readings."},
    ("sayings", "Taiwan MOE dictionary"): {
        "id": "moe", "title": "重編國語辭典修訂本", "by": "Ministry of Education, Taiwan", "url": "https://dict.revised.moe.edu.tw/",
        "used": "The sayings on the undersides and what they mean."},
    ("sayings", "Wiktionary"): {
        "id": "wiktionary", "title": "Wiktionary", "by": "Wikimedia Foundation", "url": "https://en.wiktionary.org/",
        "used": "The sayings as headwords, with their readings."},
    ("sayings", "MDBG"): {
        "id": "mdbg", "title": "MDBG Chinese Dictionary", "by": "MDBG, from CC-CEDICT",
        "url": "https://www.mdbg.net/chinese/dictionary", "used": "A second dictionary for three of the sayings."},
    ("sayings", "CantoDict"): {
        "id": "cantodict", "title": "CantoDict", "by": "Adam Sheik", "url": "https://www.cantonese.sheik.co.uk/",
        "used": "The sayings' Cantonese readings."},
    ("sayings", "CUHK Cantonese readings"): {
        "id": "cuhk-cantonese", "title": "粵語審音配詞字庫", "by": "The Chinese University of Hong Kong",
        "url": "https://humanum.arts.cuhk.edu.hk/Lexis/lexi-can/", "used": "A character's reading within a saying."},
    # the thanks, in the order the group's line names them: the model, the fonts, the CAD, the engine
    ("credits", "Josh-3D"): {
        "id": "josh3d", "title": "Chinese Chess w/magnets!", "by": "Josh-3D, on MakerWorld",
        "url": "https://makerworld.com/models/153096", "licence": "CC BY-NC-SA 4.0",
        "used": "The piece body, magnet pockets, board size, grid and hinge this set remixes."},
    ("credits", "LXGW WenKai TC"): {
        "id": "lxgw-wenkai", "title": "LXGW WenKai TC", "by": "LXGW, served by Google Fonts",
        "url": "https://github.com/lxgw/LxgwWenkaiTC", "licence": "SIL Open Font License 1.1",
        "used": "The regular-script tops the studio offers, and the kaishu across the site.",
        # src/i18n.py simplify(): the Simplified pages load the mainland-standard cut (from jsDelivr, not Google Fonts)
        "more": 'The Simplified pages are set in the mainland cut, '
                '<a href="https://github.com/lxgw/LxgwWenKai">LXGW WenKai</a>.'},
    ("credits", "Noto"): {
        "id": "noto", "title": "Noto", "by": "Google", "url": "https://fonts.google.com/noto",
        "licence": "SIL Open Font License 1.1",
        "used": "The site's text, and the lettering printed on the set."},  # Noto Sans; Noto Sans CJK in fonts/
    ("credits", "FreeCAD"): {
        "id": "freecad", "title": "FreeCAD", "url": "https://www.freecad.org/",
        "used": "Builds every piece and the folding board from source."},
    # the play page's engine: its menu's About the computer links here (sources.html#xqwlight)
    ("credits", "XQWLight"): {
        "id": "xqwlight", "anchor": "xqwlight", "title": "XQWLight", "by": "Morning Yellow (xqbase.com)",
        "url": "https://github.com/xqbase/xqwlight", "licence": "GNU GPL, version 2 or later",
        "used": "The computer on the Play page.",
        "more": 'It runs in your browser, unchanged from <a href="vendor/xqwlight-6221733/README.md">its published '
                'source</a>, and only once you start a game. The short script that runs it here is free software under '
                '<a href="vendor/xqwlight-6221733/LICENSE">the same license</a>.'},
}
# the set's own licenses, closing the thanks: what, and its license (HTML); then who translated the Chinese pages
OWN = [("Models, renders and guide text",
        '<a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>'),
       ("Code", "MIT, except the play page's engine and the script that runs it (GPL)")]
OWN_NOTE = ('The Chinese pages are translated from the English; corrections are welcome on '
            '<a href="https://github.com/alexnodeland/xiangqi/issues">GitHub</a>.')

# the cards' recordings (data/audio.json, src/audio.py): each file its own entry, by its word, at its Commons page
for _e in json.load(open(os.path.join(ROOT, "data", "audio.json"), encoding="utf-8"))["yue"]:
    SOURCES[("recordings", _e["word"])] = {
        "id": "-".join("%x" % ord(c) for c in _e["word"]), "title": _e["word"],
        "by": "%s, for Lingua Libre" % _e["speaker"],
        "url": _e["commons"], "licence": _e["license"],
        "used": "Said in Cantonese on the cards, checked by ear." if _e["verified"] is True
        else "Bundled, waiting to be checked by ear before the cards play it."}


def bib_id(group, name):
    """The id of a source's entry on the Sources page (a thanks entry's own anchor, where it keeps one)."""
    e = SOURCES[(group, name)]
    return e.get("anchor") or "src-%s-%s" % (group, e["id"])


def bibliography(data):
    """[{id, label, how, entries: [{id, name, title, by, url, licence, used, cited}]}], in the page's order. `cited` is
    how many footnote sources point at the entry (0: cited here alone). A source a footnote names without an entry here
    is an error: every footnote's sources have their entry."""
    cited = {}
    for sides in refs(data).values():
        for parts in sides.values():
            for key, sources in parts.items():
                for src in sources:
                    k = (GROUP_OF[key], src["name"])
                    if k not in SOURCES:
                        raise KeyError("no entry in refs.SOURCES for %s, which the %s footnotes cite" % (k[1], key))
                    cited[k] = cited.get(k, 0) + 1
    out = []
    for g, label, how, _ in GROUPS:
        entries = [dict(v, id=bib_id(g, name), name=name, cited=cited.get((g, name), 0))
                   for (gg, name), v in SOURCES.items() if gg == g]
        entries.sort(key=lambda e: -e["cited"])  # the most cited first; the ones cited here alone after them
        out.append({"id": "src-" + g, "label": label, "how": how, "entries": entries})
    return out


BIB_START = "<!-- sources: written by src/refs.py from the footnotes' own records (just i18n); don't edit by hand -->"
BIB_END = "<!-- /sources -->"


def bibliography_html(data):
    """The Sources page's bibliography, as the HTML src/i18n.py writes between BIB_START and BIB_END in sources.html.
    Each English text is its own unit (class "t"), so the Chinese pages translate it without a link in its key."""
    e = lambda s: html.escape(s, quote=False)  # noqa: E731
    t = lambda s: '<span class="t">%s</span>' % e(s) if re.search(r"[A-Za-z]{2}", s) else e(s)  # noqa: E731
    parts = [BIB_START, '<div class="bib">']
    for g in bibliography(data):
        parts.append('<div class="bib-g"><h3 id="%s">%s</h3><p class="bib-how">%s</p><ul class="bib-list">'
                     % (g["id"], e(g["label"]), e(g["how"])))
        for x in g["entries"]:
            lic = '<span class="bib-lic">%s</span>' % t(x["licence"]) if x.get("licence") else ""
            by = '<span class="bib-by">%s</span>' % t(x["by"]) if x.get("by") else ""
            # HTML, its links in its key; the space before it is the stylesheet's, for English only (sources.css)
            more = '<span class="t">%s</span>' % x["more"] if x.get("more") else ""
            zh = "" if re.search(r"[A-Za-z]{2}", x["title"]) else ' lang="zh-Hant"'  # a title in Chinese, as published
            parts.append('<li class="bib-e" id="%s"><a class="bib-t" href="%s"%s>%s</a>%s%s'
                         '<span class="bib-use">%s%s</span></li>'
                         % (x["id"], html.escape(x["url"]), zh, t(x["title"]), by, lic, t(x["used"]), more))
        own = ""
        if g["id"] == "src-credits":  # the set's own licenses, after what it owes
            own = ('\n<div class="bib-own"><h4 id="licenses">%s</h4><dl>%s</dl><p class="bib-note">%s</p></div>\n'
                   % (e("The set's own licenses"),
                      "".join("<dt>%s</dt><dd>%s</dd>" % (e(k), v) for k, v in OWN), OWN_NOTE))
        parts.append("</ul>%s</div>" % own)
    parts.append("</div>")
    parts.append(BIB_END)
    return "\n".join(parts)


def refs(data):
    """{piece id: {side: {key: [source, ...]}}}: a source is {name, what, url}, plus script (a tracing's) or note.
    Names and scripts are English; the page translates them (window.XQ_T)."""
    glyphs = os.path.join(ROOT, "src", "glyphs.py")
    tops, lineage, files, sayings = literal(glyphs, "TOPS"), literal(glyphs, "LINEAGE"), commons(), saying_sources()
    out = {}
    for p in data["pieces"]:
        out[p["id"]] = {}
        for side in SIDES:
            d, gid = p[side], "%s-%s" % (side, GLYPH_ID[p["id"]])
            char, top_char = d["trad"], tops[gid][0]
            r = {}
            r["readings"] = [{"name": "Unihan", "what": char, "url": "https://www.unicode.org/cgi-bin/GetUnihanData.pl"
                              "?codepoint=%04X" % ord(char)}]
            can = cuhk_can(char)
            if can:
                r["readings"].append({"name": "CUHK Cantonese readings", "what": char, "url": can})
            if gid == "red-elephant":  # composed from traced 木 and 目, placed as in CUHK E357
                r["top"] = [tracing(files, "木", "oracle"), tracing(files, "目", "oracle"),
                            {"name": "CUHK character database", "what": "相", "note": "E357 (合集36901)",
                             "url": "https://humanum.arts.cuhk.edu.hk/Lexis/lexi-mf/search.php?word=" + quote("相")}]
            else:
                r["top"] = [tracing(files, top_char, tops[gid][1])]
            r["lineage"] = []
            for form in lineage[gid][:3]:  # oracle, bronze, seal; the fourth is the modern character, set in a font
                if form == ("相", "oracle"):
                    r["lineage"] += r["top"][:2]  # the composed 相: its traced 木 and 目
                elif form:
                    r["lineage"].append(tracing(files, *form))
            r["story"] = []
            for c in dict.fromkeys([char, top_char]):
                r["story"] += [{"name": "Wiktionary", "what": c, "url": "https://en.wiktionary.org/wiki/%s#Glyph_origin"
                                % quote(c)},
                               {"name": "CUHK character database", "what": c,
                                "url": "https://humanum.arts.cuhk.edu.hk/Lexis/lexi-mf/search.php?word=" + quote(c)}]
            word = d["saying"]["trad"]
            r["saying"] = []
            for a in sayings["%s %s" % (side, p["id"])]:
                # CUHK's Cantonese database is per character: the table cites it for the piece's character's reading
                w = char if a == "CUHK" else word
                if DICTS[a][1](w):
                    r["saying"].append({"name": DICTS[a][0], "what": w, "url": DICTS[a][1](w)})
            for key, sources in r.items():
                for src in sources:
                    src["bib"] = bib_id(GROUP_OF[key], src["name"])
            out[p["id"]][side] = {k: v for k, v in r.items() if v}
    return out

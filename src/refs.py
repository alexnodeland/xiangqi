"""Sources for the guide's footnotes, generated from the research records rather than typed in.

Each piece side gets up to five footnotes, in the order the guide shows them:
  readings  Unihan and CUHK's Cantonese pronunciation database, for the side's character
  top       the Wikimedia Commons tracing(s) src/glyphs.py drew the top from (TOPS)
  lineage   the Commons tracings in its storage square's lineage (LINEAGE)
  story     Wiktionary's glyph origin and CUHK's character database, for the side's character and its top's
  saying    the dictionaries ref/sayings-and-talk.md names for the saying

The tracings come from ref/glyphs/SOURCES.md, keyed by the file names src/glyphs.py traces, so a top can only
cite the file it was actually drawn from. src/i18n.py puts the result in the website's copy of data/set.json.

The Sources page (docs/sources.html) is the same records gathered (bibliography()), as one list with each source
named once (SOURCES, below): every source with where it lives, who publishes it, its license where the site reuses
its material or is made with it, and the uses the site made of it, under two light labels (the references, then what
the set is made with), and the set's own licenses (OWN). Each use keeps the id its source's entry had in that
topic's group before the page was one list, so every footnote card in the guide (each source record's "bib") lands
on the use it cites, and a topic's own old id is on the name of the source most tied to it (TOPICS); src/i18n.py
writes the list into sources.html.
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
# The Sources page is one list, each source named once (Alex, 2026-12-03: "Is a lot of it still duplicated… Wiktionary
# must be there five times"; "one continuous section… don't do it in a way where things fall into many buckets"):
# every source once, with the uses the site made of it, and nothing before the list (Alex, 2026-12-03, of the preface
# of how each kind of fact was checked: "You could just get rid of that how it was checked section altogether").

# the topics a source is used for: the footnote parts each covers, and the source whose name keeps the topic's old id
# (its group's, then its preface line's), so an old link to it lands on that source
TOPICS = {
    "glyphs": (("top", "lineage"), "commons"),      # the tracings every ancient form is drawn from
    "etymology": (("story",), "cuhk-forms"),        # each character's ancient forms and how its meaning grew
    "readings": (("readings",), "unihan"),          # each piece's Mandarin and Cantonese readings
    "sayings": (("saying",), "moe"),                # the sayings and what they mean
    "recordings": ((), "luilui6666"),               # the clips
}
GROUP_OF = {k: g for g, (keys, _) in TOPICS.items() for k in keys}
TOPIC_ID = {key: "src-" + g for g, (_, key) in TOPICS.items()}  # a source's key -> the topic id on its name
# the list's two light subsections: id (the second keeps the thanks' old one), label, and a second id kept on its
# label's text for the group the thanks replaced
KINDS = [("references", "src-references", "References", None), ("made", "src-credits", "Made with", "src-model")]
# the names the footnotes give a source -> its key in SOURCES
NAMES = {"Wikimedia Commons": "commons", "CUHK character database": "cuhk-forms", "Wiktionary": "wiktionary",
         "Unihan": "unihan", "CUHK Cantonese readings": "cuhk-cantonese", "words.hk": "words-hk",
         "CantoDict": "cantodict", "Taiwan MOE dictionary": "moe", "MDBG": "mdbg"}
# every source, once, in the page's order: its kind, title, home (none: the title is plain text), who publishes it, its
# license where the site reuses its material or is made with it, and its uses, each (topic, what the site took from it):
# a use's id is src-<topic>-<key>, the id its source's entry had in that topic's group before the page was one list, so
# every footnote (its record's "bib") and every old link lands on the use it means. "id" overrides the entry's own id
# (src-<key>), "use_id" the id of a source's one use, "more" adds a sentence of HTML after it (for its links).
SOURCES = {
    "commons": {
        "kind": "references", "title": "Ancient Chinese Characters project", "by": "Wikimedia Commons",
        "url": "https://commons.wikimedia.org/wiki/Commons:Ancient_Chinese_characters_project",
        "licence": "Public domain", "uses": [("glyphs", "The tracings every top and well floor is drawn from.")]},
    "cuhk-forms": {
        "kind": "references", "title": "漢語多功能字庫", "by": "The Chinese University of Hong Kong",
        "url": "https://humanum.arts.cuhk.edu.hk/Lexis/lexi-mf/",
        "uses": [("glyphs", "How red's elephant top sets its traced 木 and 目, as one inscription does, in oracle bone "
                            "and in seal."),
                 ("etymology", "Each character's ancient forms and how its meaning grew.")]},
    "wiktionary": {
        "kind": "references", "title": "Wiktionary", "by": "Wikimedia Foundation", "url": "https://en.wiktionary.org/",
        "uses": [("etymology", "Each character's glyph origin."),
                 ("readings", "The readings of the table talk and the site's marks."),
                 ("sayings", "The sayings as headwords, with their readings.")]},
    "unihan": {
        "kind": "references", "title": "Unihan database", "by": "Unicode Consortium",
        "url": "https://www.unicode.org/charts/unihan.html",
        "uses": [("readings", "Each piece's Mandarin and Cantonese readings.")]},
    "cuhk-cantonese": {
        "kind": "references", "title": "粵語審音配詞字庫", "by": "The Chinese University of Hong Kong",
        "url": "https://humanum.arts.cuhk.edu.hk/Lexis/lexi-can/",
        "uses": [("readings", "Each piece's Cantonese reading."),
                 ("sayings", "A character's reading within a saying.")]},
    "words-hk": {
        "kind": "references", "title": "words.hk 粵典", "url": "https://words.hk/",  # (its publisher is its name)
        "uses": [("readings", "Cantonese words, and their changed tones.")]},
    "cantodict": {
        "kind": "references", "title": "CantoDict", "by": "Adam Sheik", "url": "https://www.cantonese.sheik.co.uk/",
        "uses": [("readings", "A second check on Cantonese readings."),
                 ("sayings", "The sayings' Cantonese readings.")]},
    "moe": {
        "kind": "references", "title": "重編國語辭典修訂本", "by": "Ministry of Education, Taiwan",
        "url": "https://dict.revised.moe.edu.tw/",
        "uses": [("sayings", "The sayings on the undersides and what they mean.")]},
    "mdbg": {
        "kind": "references", "title": "MDBG Chinese Dictionary", "by": "MDBG, from CC-CEDICT",
        "url": "https://www.mdbg.net/chinese/dictionary",
        "uses": [("sayings", "A second dictionary for three of the sayings.")]},
    # the cards' recordings (data/audio.json): one speaker's, one entry, each clip a word linked to its Commons page
    # (its id the one its own entry had), below
    "luilui6666": {
        "kind": "references", "title": "Luilui6666's recordings", "by": "For Lingua Libre, on Wikimedia Commons",
        "url": None, "licence": "CC0", "uses": []},
    # the thanks, in the order the model, the fonts and the Simplified pages, the CAD, the slicer's colors, the renders,
    # the 3D, the engine
    # (their entries' ids the thanks group's, their one use's the ids they had before it). Each license was read from
    # the project's own repository (2026-12-03): three.js's LICENSE, OpenCC's (and its Python port's, the one the
    # build runs: opencc-python-reimplemented 0.1.7, yichen0831/opencc-python), and Blender's
    # release/license/license.md, which gives the program as released (its source files' own SPDX lines say
    # GPL-2.0-or-later); FreeCAD's (LGPL 2.1 or later) and Bambu Studio's (AGPL 3.0, GitHub's license field and its
    # LICENSE) added at Alex's word
    "josh3d": {
        "kind": "made", "id": "src-credits-josh3d", "use_id": "src-model-josh3d", "title": "Chinese Chess w/magnets!",
        "by": "Josh-3D, on MakerWorld", "url": "https://makerworld.com/models/153096", "licence": "CC BY-NC-SA 4.0",
        "uses": [("credits", "The piece body, magnet pockets, board size, grid and hinge this set remixes.")]},
    "lxgw-wenkai": {
        "kind": "made", "id": "src-credits-lxgw-wenkai", "use_id": "src-glyphs-lxgw-wenkai", "title": "LXGW WenKai TC",
        "by": "LXGW", "url": "https://github.com/lxgw/LxgwWenkaiTC",
        "licence": "SIL Open Font License 1.1",
        "uses": [("credits", "The regular-script tops the studio offers, and the kaishu across the site.")],
        # the Simplified pages set the mainland-standard cut first (src/fonts.py cuts both, served with the site; until
        # 2026-12-03 they came from Google Fonts and jsDelivr)
        "more": 'The Simplified pages are set in the mainland cut, '
                '<a href="https://github.com/lxgw/LxgwWenKai">LXGW WenKai</a>.'},
    "noto": {
        "kind": "made", "id": "src-credits-noto", "title": "Noto", "by": "Google", "url": "https://fonts.google.com/noto",
        "licence": "SIL Open Font License 1.1",
        "uses": [("credits", "The site's text, and the lettering printed on the set.")]},  # Noto Sans; Noto Sans CJK
    # src/i18n.py simplify(): the Simplified pages, from the Traditional
    "opencc": {
        "kind": "made", "id": "src-credits-opencc", "title": "OpenCC", "by": "Carbo Kuo (BYVoid)",
        "url": "https://github.com/BYVoid/OpenCC", "licence": "Apache License 2.0",
        "uses": [("credits", "Writes the Simplified pages from the Traditional.")],
        "more": 'Here it runs as <a href="https://github.com/yichen0831/opencc-python">opencc-python</a>, a Python '
                'port that carries its dictionaries, under the same license.'},
    "freecad": {
        "kind": "made", "id": "src-credits-freecad", "title": "FreeCAD", "url": "https://www.freecad.org/",
        "licence": "GNU LGPL, version 2.1 or later",
        "uses": [("credits", "Builds every piece and the folding board from source.")]},
    # src/bambu_colours.py: data/bambu-pla.json, every filament the studio offers, from Bambu Studio's own table
    # (Resources/profiles/BBL/filament/filaments_color_codes.json)
    "bambu-studio": {
        "kind": "made", "id": "src-credits-bambu-studio", "title": "Bambu Studio", "by": "Bambu Lab",
        "url": "https://github.com/bambulab/BambuStudio", "licence": "GNU AGPL, version 3",
        "uses": [("credits", "Every filament the Design page offers, with Bambu's own names, codes and colors, read "
                             "from its color table.")]},
    # render/: the renders, the loops (render/animate.py) and the site's models (render/export_glb.py)
    "blender": {
        "kind": "made", "id": "src-credits-blender", "title": "Blender", "by": "Blender Foundation",
        "url": "https://www.blender.org/", "licence": "GNU GPL, version 3 or later",
        "uses": [("credits", "Renders the set's pictures and loops, and exports the models the site draws in 3D.")]},
    # js/studio.js, play3d.js, loops.js, pauses.js: from jsDelivr, by each page's import map
    "threejs": {
        "kind": "made", "id": "src-credits-threejs", "title": "three.js", "by": "The three.js authors",
        "url": "https://threejs.org/", "licence": "MIT",
        "uses": [("credits", "Draws the set in 3D, live and in your colors, across the site.")]},
    # the play page's engine: its menu's About the computer links here (sources.html#xqwlight)
    "xqwlight": {
        "kind": "made", "id": "xqwlight", "title": "XQWLight", "by": "Morning Yellow (xqbase.com)",
        "url": "https://github.com/xqbase/xqwlight", "licence": "GNU GPL, version 2 or later",
        "uses": [("credits", "The computer on the Play page.")],
        "more": 'It runs in your browser, unchanged from <a href="vendor/xqwlight-6221733/README.md">its published '
                'source</a>, and only once you start a game. The short script that runs it here is free software under '
                '<a href="vendor/xqwlight-6221733/LICENSE">the same license</a>.'},
}
# the recordings' uses: one per what the cards do with a clip, each with its clips (word, its Commons page, the id its
# own entry had); a clip waiting for an ear is said so
RECORDINGS = json.load(open(os.path.join(ROOT, "data", "audio.json"), encoding="utf-8"))["yue"]
for _e in RECORDINGS:
    assert (_e["speaker"], _e["project"], _e["license"]) == ("Luilui6666", "Lingua Libre", "CC0"), _e["word"]
_heard = ("The cards play these Cantonese words, each only once it was checked by ear; everything else they say is "
          "the device's own voice.",
          "Bundled, waiting to be checked by ear before the cards play it.")
for _what in _heard:
    _clips = [(_e["word"], _e["commons"], "src-recordings-" + "-".join("%x" % ord(c) for c in _e["word"]))
              for _e in RECORDINGS if (_e["verified"] is True) == (_what == _heard[0])]
    if _clips:
        SOURCES["luilui6666"]["uses"].append(("recordings", _what, _clips))
# the set's own licenses, closing the list: what, and its license (HTML); then who translated the Chinese pages
OWN = [("Models, renders and guide text",
        '<a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>'),
       ("Code", "MIT, except the play page's engine and the script that runs it (GPL)")]
OWN_NOTE = ('The Chinese pages are translated from the English; corrections are welcome on '
            '<a href="https://github.com/alexnodeland/xiangqi/issues">GitHub</a>.')


def entry_id(key):
    """The id of a source's one entry on the Sources page."""
    return SOURCES[key].get("id") or "src-" + key


def bib_id(group, name):
    """The id a footnote links on the Sources page: its source's use for that kind of fact, inside the source's one
    entry. A footnote citing a source with no such use is an error."""
    key = NAMES.get(name)
    if key is None or group not in [u[0] for u in SOURCES[key]["uses"]]:
        raise KeyError("no use in refs.SOURCES of %s for %s, which the footnotes cite" % (name, group))
    return "src-%s-%s" % (group, key)


def use_ids(key):
    """Each use's id, in order: src-<topic>-<key> (a second use of one topic, its number after it), or the source's
    own use_id for its one use."""
    s, out = SOURCES[key], []
    for u in s["uses"]:
        i = s.get("use_id") or "src-%s-%s" % (u[0], key)
        out.append(None if i == entry_id(key) else i if i not in out else "%s-%d" % (i, len(out) + 1))
    return out  # (None: the id is the entry's own, as a thanks entry's is)


def bibliography(data):
    """The page's parts: {"kinds": [{id, label, also, entries}]}, an entry its source's
    record (SOURCES, its `licence` field among them) with its key, its id, its uses ({id, what, clips}) and `cited`,
    the footnote sources that land in it. Every footnote's sources must have their use (bib_id)."""
    cited = {}
    for sides in refs(data).values():
        for parts in sides.values():
            for key, sources in parts.items():
                for src in sources:
                    bib_id(GROUP_OF[key], src["name"])
                    cited[NAMES[src["name"]]] = cited.get(NAMES[src["name"]], 0) + 1
    kinds = []
    for kind, kid, label, also in KINDS:
        entries = []
        for key, s in SOURCES.items():
            if s["kind"] != kind:
                continue
            uses = [{"id": i, "what": u[1], "clips": u[2] if len(u) > 2 else []}
                    for i, u in zip(use_ids(key), s["uses"])]
            entries.append(dict(s, key=key, id=entry_id(key), uses=uses, cited=cited.get(key, 0)))
        kinds.append({"id": kid, "label": label, "also": also, "entries": entries})
    return {"kinds": kinds}


BIB_START = "<!-- sources: written by src/refs.py from the footnotes' own records (just i18n); don't edit by hand -->"
BIB_END = "<!-- /sources -->"


def bibliography_html(data):
    """The Sources page's bibliography, as the HTML src/i18n.py writes between BIB_START and BIB_END in sources.html.
    Each English text is its own unit (class "t"), so the Chinese pages translate it without a link in its key."""
    e = lambda s: html.escape(s, quote=False)  # noqa: E731
    t = lambda s: '<span class="t">%s</span>' % e(s) if re.search(r"[A-Za-z]{2}", s) else e(s)  # noqa: E731
    zh = lambda s: "" if re.search(r"[A-Za-z]{2}", s) else ' lang="zh-Hant"'  # noqa: E731  (a title as published)
    b = bibliography(data)
    parts = [BIB_START, '<div class="bib">']
    parts.append('<div class="bib-all">')
    for k in b["kinds"]:
        label = '<span class="t" id="%s">%s</span>' % (k["also"], e(k["label"])) if k["also"] else e(k["label"])
        parts.append('<h3 class="bib-k" id="%s">%s</h3><ul class="bib-list"%s>' % (
            k["id"], label, ' id="credits"' if k["id"] == "src-credits" else ""))
        for x in k["entries"]:
            # (attributes in the order the translated pages write them: class, href, id, lang)
            tid = ' id="%s"' % TOPIC_ID[x["key"]] if x["key"] in TOPIC_ID else ""
            name = (tid, zh(x["title"]), t(x["title"]))
            title = ('<a class="bib-t" href="%s"%s%s>%s</a>' % ((html.escape(x["url"]),) + name)
                     if x["url"] else '<span class="bib-t"%s%s>%s</span>' % name)
            # who publishes it, and its license where the site reuses its material: one quiet line
            meta = [t(x["by"])] if x.get("by") else []
            if x.get("licence"):
                meta.append('<span class="bib-lic">%s</span>' % t(x["licence"]))
            uses = []
            for i, u in enumerate(x["uses"]):
                clips = ""
                if u["clips"]:
                    clips = '<span class="bib-words">%s</span>' % "".join(
                        '<a id="%s" href="%s" lang="zh-Hant">%s</a>' % (cid, html.escape(url), word)
                        for word, url, cid in u["clips"])
                more = '<span class="t">%s</span>' % x["more"] if x.get("more") and i == len(x["uses"]) - 1 else ""
                uid = ' id="%s"' % u["id"] if u["id"] else ""
                uses.append('<li%s><span class="t">%s</span>%s%s</li>' % (uid, e(u["what"]), more, clips))
            parts.append('<li class="bib-e" id="%s">%s%s<ul class="bib-uses">%s</ul></li>' % (
                x["id"], title,
                # (the dot held to the publisher: a line breaks after it, never before)
                '<span class="bib-by">%s</span>' % '<span class="bib-sep" aria-hidden="true">&nbsp;· </span>'.join(meta)
                if meta else "", "".join(uses)))
        parts.append("</ul>")
    parts.append('<div class="bib-own"><h4 id="licenses">%s</h4><dl>%s</dl><p class="bib-note">%s</p></div>' % (
        e("The set's own licenses"), "".join("<dt>%s</dt><dd>%s</dd>" % (e(k), v) for k, v in OWN), OWN_NOTE))
    parts.append("</div>")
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

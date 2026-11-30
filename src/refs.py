"""Sources for the guide's footnotes, generated from the research records rather than typed in.

Each piece side gets up to five footnotes, in the order the guide shows them:
  readings  Unihan and CUHK's Cantonese pronunciation database, for the side's character
  top       the Wikimedia Commons tracing(s) src/glyphs.py drew the top from (TOPS)
  lineage   the Commons tracings in its storage square's lineage (LINEAGE)
  story     Wiktionary's glyph origin and CUHK's character database, for the side's character and its top's
  saying    the dictionaries ref/sayings-and-talk.md names for the saying

The tracings come from ref/glyphs/SOURCES.md, keyed by the file names src/glyphs.py traces, so a top can only
cite the file it was actually drawn from. src/i18n.py puts the result in the website's copy of data/set.json.
"""

import ast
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
            out[p["id"]][side] = {k: v for k, v in r.items() if v}
    return out

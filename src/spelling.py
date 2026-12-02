"""American English wherever a reader or a contributor reads: the converter, and the gate that holds the repo to it.

    python3 -I src/spelling.py            # rewrite every British spelling in the files in scope, in place
    python3 -I src/spelling.py --check    # list each British spelling left and exit 1 (`just check` runs this)
    python3 -I src/spelling.py --report   # what a run would change, counted by word and by file; changes nothing
    python3 -I src/spelling.py --kept     # every British-looking word left as it is, and why

Alex, 2026-12-02: "Standardize everything to use American English rather than British English."

A run depends only on the files it reads, and a second run changes nothing: the check is a run that writes nothing
and fails if anything would change. Only words a person reads are rewritten:
- prose: HTML text and its reader-facing attributes (alt, title, aria-label, content, placeholder), Markdown outside
  code, every comment, and the prose in strings (a string with a space in it, or one that starts with a capital);
- never code: identifiers (camelCase, snake_case and CAPITALS are left alone by construction), a quoted string with no
  space that starts lowercase (a key, a storage name, an API value such as shapely's "mitre"), a string that holds
  code (its comments and its own strings are read as a script's), anything in backticks, braces or <code>, URLs, file
  names, CSS custom properties (--x), attribute and storage names (data-…, aria-…, xq-…), a word reached through a
  dot (d.colours, .colourway), an object's field ({colours: …}), a word followed by ( . [ = (a call, a property, a
  key=value), JSON field names, and HTML attributes that hold code (class, id, data-…);
- English strings are keys: every translation table under data/ (a JSON object with "units" or "js" keyed by the
  English: data/i18n/zh-Hant.json, yue.json, and any language added beside them, found by its shape rather than its
  name) has those keys changed with the English they translate, their translations as they were, and its other
  sections left alone (yue.json's "data" is keyed by data/set.json's paths, not by English); data/i18n/data-lock.json's
  English fingerprints follow data/set.json's English, every language's fingerprint kept, so `just i18n` sees nothing
  stale;
- in the site's copy and the public docs (never code, its comments, CLAUDE.md or legal text), a period or comma after
  a closing double quote moves inside it, the American way; a quote of Chinese, or one that ends in its own
  . , ! ? … : ;, is left as it is.
Files out of scope are in EXCLUDE and phrases kept on purpose in KEEP, each with its reason; `--kept` lists the rest.
"""

import collections
import hashlib
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# --- the words -------------------------------------------------------------------------------------------------------

# -our -> -or (colour, favour, honour, neighbour, behaviour, ...), with the prefixes and endings these words take
OUR_STEMS = ("arm ard behavi cand clam col endeav fav ferv flav harb hon hum lab neighb od parl rig rum sav splend tum "
             "val vap vig").split()
OUR_PREFIXES = ("", "re", "dis", "un", "multi", "water", "off", "tri", "bi")
OUR_ENDINGS = ("", "s", "ed", "ing", "ings", "ful", "fully", "less", "able", "ably", "al", "ally", "ation", "ite",
               "ites", "er", "ers", "hood", "hoods", "y", "ist", "ists", "way", "ways")
# -ise -> -ize, -isation -> -ization: the verbs American spells with z (never advise, revise, exercise, compromise,
# surprise, expertise, enterprise, promise, raise, rise, ..., which aren't in this list)
IZE_STEMS = ("agon anonym antagon apolog atom author binar capital carbon categor central character civil colon "
             "colour computer container critic custom decentral deodor digit discret dramat econom emphas empath energ "
             "epitom eulog evangel factor familiar fantas fertil final fossil galvan general global harmon homogen "
             "human hybrid hypnot hypothes ideal immortal immun industrial initial italic item jeopard legal legitim "
             "liberal linear local magnet marginal maxim mechan memor mesmer metabol militar miniatur minim mobil "
             "modern monopol moral motor natural neutral normal optim organ ostrac oxid parallel parametr pasteur "
             "patron penal personal philosoph plagiar polar polymer popular pressur priorit public quant radical "
             "random raster rational real recogn regular reorgan revolution roman sanit satir scandal scrutin "
             "sensational sensit serial social solemn special stabil standard steril stigmat styl subsid summar "
             "symbol sympath synchron synthes systemat tantal terror textur theor token tranquil traumat trivial "
             "tyrann unit urban util vandal vapor vector verbal victim visual vocal voxel vulcan western").split()
IZE_PREFIXES = ("", "re", "de", "un", "over", "under", "non", "pre", "mis")
IZE_ENDINGS = {"ise": "ize", "ised": "ized", "ises": "izes", "ising": "izing", "iser": "izer", "isers": "izers",
               "isation": "ization", "isations": "izations", "isable": "izable"}
# -yse -> -yze; never -yses, which is also the plural of analysis and paralysis
YSE_STEMS = ("anal", "paral", "catal", "hydrol", "electrol", "dial")
YSE_ENDINGS = {"yse": "yze", "ysed": "yzed", "ysing": "yzing", "yser": "yzer", "ysers": "yzers"}
# -re -> -er (centre, metre, fibre, lustre, ochre, ...); never acre, genre, massacre, mediocre, ogre, timbre
RE_STEMS = ("cent epicent met centimet decimet kilomet millimet micromet nanomet lit millilit theat fib sab somb calib "
            "spect lust laclust mit och scept saltpet meag").split()
RE_ENDINGS = {"re": "er", "res": "ers", "red": "ered", "ring": "ering", "reline": "erline", "relines": "erlines",
              "repiece": "erpiece", "repieces": "erpieces", "reglass": "erglass"}
# a doubled l before -ed, -ing, -er (labelled, modelling, travelled, cancelled, signalling, levelled, fuelled, ...)
LL_STEMS = ("barrel bevel cancel channel chisel counsel dial duel enamel equal fuel funnel gravel grovel initial "
            "jewel kennel label level libel marshal marvel model panel pedal pencil quarrel refuel relabel remodel "
            "rival shovel signal snorkel spiral swivel total travel tunnel unravel yodel").split()
LL_ENDINGS = ("ed", "ing", "er", "ers")
# the rest, one by one
SINGLE = {
    "grey": "gray", "greys": "grays", "greyed": "grayed", "greyer": "grayer", "greyest": "grayest",
    "greying": "graying", "greyish": "grayish", "greyness": "grayness", "greyscale": "grayscale",
    "greyscales": "grayscales",
    "mould": "mold", "moulds": "molds", "moulded": "molded", "moulding": "molding", "mouldings": "moldings",
    "mouldy": "moldy", "mouldable": "moldable",
    "catalogue": "catalog", "catalogues": "catalogs", "catalogued": "cataloged", "cataloguing": "cataloging",
    "licence": "license", "licences": "licenses", "licenced": "licensed", "licencing": "licensing",
    "defence": "defense", "defences": "defenses", "defenceless": "defenseless", "offence": "offense",
    "offences": "offenses", "pretence": "pretense", "pretences": "pretenses",
    "practise": "practice", "practises": "practices", "practised": "practiced", "practising": "practicing",
    "manoeuvre": "maneuver", "manoeuvres": "maneuvers", "manoeuvred": "maneuvered", "manoeuvring": "maneuvering",
    "manoeuvrable": "maneuverable",
    "judgement": "judgment", "judgements": "judgments", "acknowledgement": "acknowledgment",
    "acknowledgements": "acknowledgments", "ageing": "aging",
    "fulfil": "fulfill", "fulfils": "fulfills", "fulfilment": "fulfillment", "skilful": "skillful",
    "skilfully": "skillfully", "wilful": "willful", "wilfully": "willfully", "enrol": "enroll", "enrols": "enrolls",
    "enrolment": "enrollment", "instalment": "installment", "instalments": "installments", "distil": "distill",
    "distils": "distills", "instil": "instill", "instils": "instills", "appal": "appall", "appals": "appalls",
    "marvellous": "marvelous", "marvellously": "marvelously", "jewellery": "jewelry", "woollen": "woolen",
    "counsellor": "counselor", "counsellors": "counselors",
    "tyre": "tire", "tyres": "tires", "plough": "plow", "ploughs": "plows", "ploughed": "plowed",
    "ploughing": "plowing", "draught": "draft", "draughty": "drafty", "draughtsman": "draftsman",
    "programme": "program", "programmes": "programs",
    "learnt": "learned", "spelt": "spelled", "amongst": "among", "whilst": "while", "towards": "toward",
    "aluminium": "aluminum", "sulphur": "sulfur", "cosy": "cozy", "sceptic": "skeptic", "sceptical": "skeptical",
    "scepticism": "skepticism", "artefact": "artifact", "artefacts": "artifacts", "orientated": "oriented",
    "focussed": "focused", "focussing": "focusing",
}
# words a family makes that American spells the same, or that mean something else
NOT_BRITISH = ("glamour", "glamourous", "lustring")


def words():
    """{British: American}, lowercase."""
    out = {}
    for stem in OUR_STEMS:
        for pre in OUR_PREFIXES:
            for end in OUR_ENDINGS:
                out[pre + stem + "our" + end] = pre + stem + "or" + end
    for stem in IZE_STEMS:
        for pre in IZE_PREFIXES:
            for br, us in IZE_ENDINGS.items():
                out[pre + stem + br] = pre + stem.replace("colour", "color") + us
    for stem in YSE_STEMS:
        for pre in ("", "re", "un"):
            for br, us in YSE_ENDINGS.items():
                out[pre + stem + br] = pre + stem + us
    for stem in RE_STEMS:
        for br, us in RE_ENDINGS.items():
            out[stem + br] = stem + us
    for stem in LL_STEMS:
        for end in LL_ENDINGS:
            out[stem + "l" + end] = stem + end
    out.update(SINGLE)
    for w in NOT_BRITISH:
        out.pop(w, None)
    return out


WORDS = words()
# a word: letters with no letter, digit or underscore either side (so snake_case and camelCase never match); after an
# escape such as \n in a string's source a word starts too. A word is British when WORDS has it.
WORD = re.compile(r"(?:(?<![A-Za-z0-9_\\])|(?<=\\[nrt]))[A-Za-z]+(?![A-Za-z0-9_])")


def british(text):
    """The British words in text, as matches."""
    return (m for m in WORD.finditer(text) if m.group(0).lower() in WORDS)

# --- what stays as it is ---------------------------------------------------------------------------------------------

# files out of scope (repo-relative path regex, reason)
EXCLUDE = [
    (r"^docs/(zh-han[st]|yue)/|^docs/[^/]+/[^/]*\.html$",
     "a language's pages (zh-hant, zh-hans, yue, or any page below docs/): generated by `just i18n` from the English "
     "pages and the tables, so their English follows them"),
    (r"^docs/data/", "generated by `just i18n` and `just art` from data/ and out/: follows its sources"),
    (r"^docs/(img|media|models|renders|print)/", "pictures, models and their generated data"),
    (r"^docs/vendor/", "the vendored engine, served exactly as published"),
    (r"^data/bambu-pla\.json$", "Bambu Studio's own color table (`just colours`): Bambu's names, as Bambu spells them"),
    (r"^data/i18n/data-lock\.json$", "fingerprints: this script and `just i18n` keep them in step with data/set.json"),
    (r"^ref/(fonts|parts|unz)/|^ref/josh3d", "font coverage, Josh-3D's parts and measured outlines: data, not words"),
    (r"^fonts/", "the fonts' licenses, as their authors published them"),
    (r"^src/release_assets\.txt$", "a list of file names"),
    (r"^uv\.lock$", "generated by uv"),
    (r"^src/spelling\.py$|^tests/test_spelling\.py$", "names the British spellings it replaces, on purpose"),
]
# phrases kept wherever they appear (regex, reason)
KEEP = [
    (r"\bjust colours\b", "the recipe's name (justfile `colours:`): renaming it would break what calls it"),
    (r"\bmoves\.js analyse\b", "names the function moves.js exports, analyse()"),
]
TEXT_TYPES = (".html", ".js", ".mjs", ".css", ".py", ".json", ".md", ".yml", ".yaml", ".toml")
HASH_FILES = ("justfile", ".gitignore", ".gitattributes")
# the public docs where a period or comma moves inside a closing quote (with the pages, the data and ref/*.md); never
# CLAUDE.md (its quotes are literal labels, symbols and code), comments, or legal text
PUNCT_DOCS = ("README.md", "PRINTING.md", "ROADMAP.md", "RELEASE_NOTES.md", "LICENSE-MODELS.md")

URL = re.compile(r"(?:https?:|mailto:)[^\s\"'<>()\[\]`]+")
CODE_ATTR = re.compile(r"\b(?:class|id|for|href|src|srcset|name|role|style|type|rel|lang|hreflang|data-[\w-]+|"
                       r"aria-(?:labelledby|describedby|controls|owns|activedescendant))\s*=\s*(\"[^\"]*\"?|'[^']*'?)")
BACKTICKS = re.compile(r"(`+)(?:(?!\1).)+?\1", re.S)
BRACES = re.compile(r"(?<!\$)\{[^{}\n\"'()`]*\}")  # {colours, off}, {name}; never a template's ${...}
TOKEN_CHARS = re.compile(r"[A-Za-z0-9_$.#/\-]")
FILE_EXT = re.compile(r"\.(?:py|js|mjs|json|css|html|md|svg|txt|webp|png|jpg|gif|mp4|webm|glb|obj|3mf|stl|step|ttf|"
                      r"woff2?|ya?ml|toml|pdf|zip)$", re.I)
QUOTE_PUNCT = re.compile(r"(?:^|(?<=[\s(\[—–]))(\\?[\"“])([^\"“”\n]*?[A-Za-z][^\"“”\n]*?)(\\?[\"”])([.,])")
MARKUP = re.compile(r"<[A-Za-z/!]")
# a string that holds code (a script, a shader, CSS) rather than words: its comments and its own strings are read as a
# script's are, and its identifiers left alone
CODE_LIKE = re.compile(r"=>|\{\s*$|^\s*\}|\bvoid\s+main\s*\(|\bprecision\s+(?:high|medium|low)p\b|"
                       r"^\s*(?:uniform|varying|in|out)\s+\w+\s+\w+\s*;|^\s*(?:const|let|var)\s+[^\n=]+=|"
                       r"^\s*(?:function\b|import\s*[{*\w].*\bfrom\b|export\s+(?:const|let|function|default|class)\b)|"
                       r"\b(?:document|window)\.\w", re.M)


class Tally:
    """What a run did to one file: the words it changed and the ones it kept, with where (an offset in the file, or
    None inside a translation's key) and a few words around them."""

    def __init__(self):
        self.words = collections.Counter()  # (british, american) -> n, and ('"x', 'x"') for moved punctuation
        self.where = []                      # (british, american, offset, context)
        self.kept = []                       # (word, reason, offset, context)
        self.keys = []                       # (old key, new key): the translations' keys that change

    def note(self, br, us, at, ctx=""):
        self.words[(br.lower(), us.lower())] += 1
        self.where.append((br, us, at, ctx))

    def keep(self, w, why, at, ctx=""):
        self.kept.append((w, why, at, ctx))


def at(base, a):
    return None if base is None else base + a


def around(text, a, b):
    return " ".join(text[max(0, a - 40):b + 40].split())


def cased(src, us):
    return us[:1].upper() + us[1:] if src[:1].isupper() else us


def guarded(text, a, b):
    """Why the word at text[a:b] is code, or None when it is prose."""
    w = text[a:b]
    if len(w) > 1 and w.isupper():
        return "in capitals: a constant"
    prev = text[a - 1] if a else ""
    nxt, nxt2 = text[b:b + 1], text[b + 1:b + 2]
    if prev in (".", "#", "$", "@") and not (prev == "." and a > 1 and text[a - 2] == "."):
        return "reached through . # $ @: a property, selector or variable"
    if text[:a].rstrip(" ").endswith("{"):
        return "an object's field ({colours: ...})"
    if nxt == "(":
        return "a call"
    if nxt in (".", "#", "[") and nxt2 and (nxt2.isalnum() or nxt2 in "_$(["):
        return "a property, selector or index"
    if nxt == "=" or prev == "=":
        return "key=value"
    i, j = a, b
    while i > 0 and TOKEN_CHARS.match(text[i - 1]):
        i -= 1
    while j < len(text) and TOKEN_CHARS.match(text[j]):
        j += 1
    tok = text[i:j].rstrip(".-/")
    if tok.startswith("--"):
        return "a CSS custom property"
    if re.match(r"(?:data|aria|xq)-", tok, re.I):
        return "an attribute or storage name"
    if FILE_EXT.search(tok) or ("/" in tok and "." in tok.rsplit("/", 1)[-1]):
        return "a file name"
    return None


def keep_spans(text):
    """[(start, end, reason)]: the parts of a run of prose that are code or names."""
    out = [(a, b, "a URL") for a, b in (m.span() for m in URL.finditer(text))]
    out += [(m.start(), m.end(), "in backticks: code") for m in BACKTICKS.finditer(text)]
    out += [(m.start(), m.end(), "in braces: an object's shape or a {placeholder}") for m in BRACES.finditer(text)]
    out += [(m.start(), m.end(), "an attribute that holds code (class, id, data-...)")
            for m in CODE_ATTR.finditer(text)]
    for rx, why in KEEP:
        out += [(m.start(), m.end(), why) for m in re.finditer(rx, text)]
    return out


def prose(text, punct=False, tally=None, base=0):
    """Rewrite the British spellings in a run of prose (and, if punct, the periods and commas after closing quotes)."""
    kept = keep_spans(text)

    def sub(m):
        w = m.group(0)
        if w.lower() not in WORDS:
            return w
        a, b = m.span()
        if len(w) > 1 and w.isupper() and text[b:b + 2] == "  " and not any(x <= a < y for x, y, _ in kept):
            # a heading in a comment's table (site.css's VOICE, COLOUR, TYPE, ...): its column kept
            us = WORDS[w.lower()].upper()
            if tally is not None:
                tally.note(w, us, at(base, a), around(text, a, b))
            return us + " " * (len(w) - len(us))
        why = next((r for x, y, r in kept if x <= a and b <= y), None) or guarded(text, a, b)
        if why:
            if tally is not None:
                tally.keep(m.group(0), why, at(base, a), around(text, a, b))
            return m.group(0)
        us = cased(m.group(0), WORDS[m.group(0).lower()])
        if tally is not None:
            tally.note(m.group(0), us, at(base, a), around(text, a, b))
        return us

    out = WORD.sub(sub, text)
    if punct:
        kept = keep_spans(out)

        def move(m):
            a, b = m.span()
            body = m.group(2)
            if any(x < b and a < y for x, y, _ in kept) or body.rstrip()[-1:] in ".,!?…:;":
                return m.group(0)
            if tally is not None:
                tally.note('"%s' % m.group(4), '%s"' % m.group(4), at(base, a), around(out, a, b))
            return m.group(1) + body + m.group(4) + m.group(3)

        out = QUOTE_PUNCT.sub(move, out)
    return out


def untouched(text, why, tally, base):
    """A part of a file left as it is: note each British-looking word in it as kept."""
    if tally is not None:
        for m in british(text):
            tally.keep(m.group(0), why, at(base, m.start()), around(text, m.start(), m.end()))
    return text


def prose_like(s):
    """A string a person reads, not a key: it has a space in it, or starts with a capital."""
    return bool(re.search(r"\s", s)) or s[:1].isupper()


# --- the formats -----------------------------------------------------------------------------------------------------

def splice(text, segs, fn):
    """Apply fn(segment, start) to each (start, end) of segs, in order, and stitch the rest back as it was."""
    out, pos = [], 0
    for a, b in segs:
        out.append(text[pos:a])
        out.append(fn(text[a:b], a))
        pos = b
    out.append(text[pos:])
    return "".join(out)


REGEX_AFTER = set("(,=:[!&|?{};+-*%<>~^")
REGEX_AFTER_WORDS = {"return", "typeof", "case", "do", "else", "in", "of", "new", "delete", "void", "throw", "yield",
                     "await", "instanceof"}


def js_segments(s):
    """JavaScript as [(kind, start, end)]: "comment", "string" (a quoted string's text, without its quotes),
    "template" (a template literal's text between its ${...}) and "regex" (a regex literal's pattern); the rest is
    code."""
    segs, stack = [], []
    n = len(s)
    state = {"last": ""}

    def chunk(i):
        j = i
        while j < n:
            if s[j] == "\\":
                j += 2
                continue
            if s[j] == "`":
                segs.append(("template", i, j))
                state["last"] = "x"
                return j + 1
            if s.startswith("${", j):
                segs.append(("template", i, j))
                stack.append(0)
                state["last"] = "{"
                return j + 2
            j += 1
        segs.append(("template", i, n))
        return n

    i = 0
    while i < n:
        c = s[i]
        if c in " \t\r\n":
            i += 1
        elif s.startswith("//", i):
            j = s.find("\n", i)
            j = n if j < 0 else j
            segs.append(("comment", i + 2, j))
            i = j
        elif s.startswith("/*", i):
            j = s.find("*/", i + 2)
            j = n if j < 0 else j
            segs.append(("comment", i + 2, j))
            i = j + 2
        elif c in "\"'":
            j = i + 1
            while j < n and s[j] != c and s[j] != "\n":
                j += 2 if s[j] == "\\" else 1
            segs.append(("string", i + 1, min(j, n)))
            i = j + 1
            state["last"] = "x"
        elif c == "`":
            i = chunk(i + 1)
        elif c == "/" and (state["last"] == "" or state["last"] in REGEX_AFTER or state["last"] in REGEX_AFTER_WORDS):
            j, cls = i + 1, False
            while j < n and s[j] != "\n":
                if s[j] == "\\":
                    j += 2
                    continue
                if s[j] == "[":
                    cls = True
                elif s[j] == "]":
                    cls = False
                elif s[j] == "/" and not cls:
                    break
                j += 1
            segs.append(("regex", i + 1, j))
            i = j + 1
            while i < n and s[i].isalpha():
                i += 1
            state["last"] = "x"
        elif c == "{":
            if stack:
                stack[-1] += 1
            state["last"] = "{"
            i += 1
        elif c == "}":
            if stack and stack[-1] == 0:
                stack.pop()
                i = chunk(i + 1)
                continue
            if stack:
                stack[-1] -= 1
            state["last"] = "}"
            i += 1
        elif c.isalpha() or c in "_$":
            j = i
            while j < n and (s[j].isalnum() or s[j] in "_$"):
                j += 1
            state["last"] = s[i:j] if s[i:j] in REGEX_AFTER_WORDS else "x"
            i = j
        elif c.isdigit():
            while i < n and (s[i].isalnum() or s[i] == "."):
                i += 1
            state["last"] = "x"
        else:
            state["last"] = "x" if c in ")]" else c
            i += 1
    return segs


def css_segments(s):
    """CSS: comments and quoted strings."""
    segs, i, n = [], 0, len(s)
    while i < n:
        if s.startswith("/*", i):
            j = s.find("*/", i + 2)
            j = n if j < 0 else j
            segs.append(("comment", i + 2, j))
            i = j + 2
        elif s[i] in "\"'":
            q, j = s[i], i + 1
            while j < n and s[j] != q and s[j] != "\n":
                j += 2 if s[j] == "\\" else 1
            segs.append(("string", i + 1, min(j, n)))
            i = j + 1
        else:
            i += 1
    return segs


PY_STRING = re.compile(r"([rRbBuUfF]{0,2})('''|\"\"\"|'|\")")


def py_segments(s):
    """Python: comments and strings (bytes are code)."""
    segs, i, n = [], 0, len(s)
    while i < n:
        c = s[i]
        if c == "#":
            j = s.find("\n", i)
            j = n if j < 0 else j
            segs.append(("comment", i + 1, j))
            i = j
            continue
        m = PY_STRING.match(s, i) if c in "\"'rRbBuUfF" else None
        if m:
            q = m.group(2)
            j = m.end()
            while j < n and not s.startswith(q, j) and (len(q) == 3 or s[j] != "\n"):
                j += 2 if s[j] == "\\" else 1
            if "b" not in m.group(1).lower():
                segs.append(("string", m.end(), min(j, n)))
            i = j + len(q)
            continue
        if c.isalnum() or c == "_":
            while i < n and (s[i].isalnum() or s[i] == "_"):
                i += 1
            continue
        i += 1
    return segs


def code(text, segments, tally, base=0):
    """A code file (or a string that holds code): its comments, and its strings that read as prose, the quotes'
    punctuation as written (a quote in code is usually code). Identifiers are never seen."""
    found = segments(text)
    kinds = {a: kind for kind, a, b in found}

    def one(seg, a):
        if kinds[a] == "comment":
            return prose(seg, False, tally, at(base, a))
        if kinds[a] == "regex":  # a pattern is code, but a string it quotes is a string
            quoted = [(m.start() + 1, m.end() - 1) for m in re.finditer(r'"[^"\n]*"', seg)]
            pos = 0
            for x, y in quoted + [(len(seg), len(seg))]:
                untouched(seg[pos:x], "a regex's pattern: code", tally, at(base, a + pos))
                pos = y
            return splice(seg, quoted, lambda q, b: one_string(q, at(base, a + b)))
        return one_string(seg, at(base, a))

    def one_string(seg, pos):
        """A string's text, pos its offset in the file (or None)."""
        if CODE_LIKE.search(seg):
            return code(seg, js_segments, tally, pos)
        if MARKUP.search(seg):
            return html(seg, tally, pos, inline=True, punct=False)
        if prose_like(seg):
            return prose(seg, False, tally, pos)
        return untouched(seg, "a one-word string that starts lowercase: a key or an API value", tally, pos)

    out = splice(text, [(a, b) for _, a, b in found], one)
    if tally is not None:  # the words outside comments and strings: code
        pos = 0
        for _, a, b in found + [("end", len(text), len(text))]:
            untouched(text[pos:a], "code: an identifier", tally, at(base, pos))
            pos = max(pos, b)
    return out


TEXT_ATTRS = {"alt", "title", "aria-label", "aria-description", "aria-roledescription", "aria-valuetext",
              "placeholder", "content", "label"}
TAG = re.compile(r"<!--.*?-->|<(script|style|code|pre|kbd|samp)\b[^>]*>.*?</\1\s*>|<[A-Za-z/!][^>]*>", re.S | re.I)
ATTR = re.compile(r"([\w:-]+)(\s*=\s*)(\"[^\"]*\"|'[^']*')")


def html(text, tally, base=0, inline=False, punct=True):
    """HTML (a page, a unit's fragment, or markup in a script's string): text, reader-facing attributes, comments, and
    the scripts and styles a page holds; never <code>, <pre>, <kbd> or <samp>."""
    out, pos = [], 0
    for m in TAG.finditer(text):
        a, b = m.span()
        out.append(prose(text[pos:a], punct, tally, at(base, pos)))
        tag = m.group(0)
        if tag.startswith("<!--"):
            out.append("<!--" + prose(tag[4:-3], False, tally, at(base, a + 4)) + "-->")
        elif m.group(1) and m.group(1).lower() in ("script", "style") and not inline:
            open_end, close = tag.index(">") + 1, tag.rindex("<")
            segments = js_segments if m.group(1).lower() == "script" else css_segments
            out.append(attrs(tag[:open_end], tally, at(base, a), punct)
                       + code(tag[open_end:close], segments, tally, at(base, a + open_end)) + tag[close:])
        elif m.group(1):
            out.append(untouched(tag, "in <%s>: code" % m.group(1).lower(), tally, at(base, a)))
        else:
            out.append(attrs(tag, tally, at(base, a), punct))
        pos = b
    out.append(prose(text[pos:], punct, tally, at(base, pos)))
    return "".join(out)


def attrs(tag, tally, base, punct):
    """A tag's reader-facing attributes; the rest hold code."""
    def one(m):
        v = m.group(3)
        if m.group(1).lower() not in TEXT_ATTRS:
            return untouched(m.group(0), "an attribute that holds code (class, id, data-...)", tally,
                             at(base, m.start()))
        return m.group(1) + m.group(2) + v[0] + prose(v[1:-1], punct, tally, at(base, m.start(3) + 1)) + v[0]
    out = ATTR.sub(one, tag)
    return out


FENCE = re.compile(r"^[ \t]*(```|~~~).*?^[ \t]*\1[^\n]*$", re.S | re.M)
LINK_TARGET = re.compile(r"\]\([^)\s]*\)")


def markdown(text, tally, punct):
    """Markdown: everything but code (fenced blocks and `spans`) and link targets."""
    held = sorted(m.span() for rx in (FENCE, BACKTICKS, LINK_TARGET) for m in rx.finditer(text))
    segs, pos = [], 0
    for a, b in held:
        if a >= pos:
            segs.append((pos, a))
            untouched(text[a:b], "in backticks or a link's target: code", tally, a)
            pos = b
    segs.append((pos, len(text)))
    return splice(text, segs, lambda seg, a: html(seg, tally, a, punct=punct) if MARKUP.search(seg)
                  else prose(seg, punct, tally, a))


def hash_comments(text, tally):
    """justfile, YAML, TOML, .gitignore: the comments only."""
    segs = []
    for m in re.finditer(r"(?m)(?:^|(?<=\s))#(.*)$", text):
        before = text[text.rfind("\n", 0, m.start()) + 1:m.start()]
        if before.count('"') % 2 == 0 and before.count("'") % 2 == 0:
            segs.append(m.span(1))
    pos = 0
    for a, b in segs + [(len(text), len(text))]:
        untouched(text[pos:a], "code: a recipe, a setting or a pattern", tally, pos)
        pos = b
    return splice(text, segs, lambda seg, a: prose(seg, False, tally, a))


JSON_STRING = re.compile(r'"(?:[^"\\]|\\.)*"')


def json_text(text, tally):
    """JSON: string values that read as prose; field names never."""
    segs = []
    for m in JSON_STRING.finditer(text):
        if text[m.end():m.end() + 40].lstrip().startswith(":"):
            untouched(m.group(0), "a JSON field name", tally, m.start())
        else:
            segs.append((m.start() + 1, m.end() - 1))

    def one(seg, a):
        if prose_like(seg):
            return prose(seg, True, tally, a)
        return untouched(seg, "a one-word value that starts lowercase: an id", tally, a)
    return splice(text, segs, one)


# --- translations and their lock -------------------------------------------------------------------------------------

def unit_key(key, tally=None):
    """A page unit's English (its inner HTML, or an attribute's text), as the page converter leaves it."""
    return html(key, tally, None, inline=True)


def js_key(key, tally=None):
    """A script string's English, as the script converter leaves it."""
    if CODE_LIKE.search(key):
        return code(key, js_segments, tally, None)
    if MARKUP.search(key):
        return html(key, tally, None, inline=True, punct=False)
    if prose_like(key):
        return prose(key, False, tally, None)
    return untouched(key, "a one-word string that starts lowercase: a key or an API value", tally, None)


TABLE_SECTIONS = ("units", "js")  # src/i18n.py's: a page unit's English, a script string's English
LAYOUTS = [dict(indent=1), dict(indent=2), dict(indent="\t"), dict(indent=4), dict(indent=None)]


def table(text):
    """A translation table's data (a JSON object with a "units" or "js" object keyed by the English), or None."""
    try:
        data = json.loads(text)
    except ValueError:
        return None
    if isinstance(data, dict) and any(isinstance(data.get(s), dict) for s in TABLE_SECTIONS):
        return data
    return None


def translations(path, text, tally):
    """A translation table (data/i18n/zh-Hant.json, or any other keyed by the English): each key as its page or script
    now reads, its translation as it was, written back in the file's own layout."""
    data = table(text)
    layout = next(({**lay, "ensure_ascii": asc} for lay in LAYOUTS for asc in (False, True)
                   if json.dumps(data, **lay, ensure_ascii=asc) + "\n" == text), None)
    if layout is None:
        sys.exit("%s isn't laid out as json.dumps writes it (indent 1, 2, 4 or a tab, newline at the end): lay it out "
                 "so before the keys can be renamed" % path)
    out = {}
    for section, value in data.items():
        if section in TABLE_SECTIONS and isinstance(value, dict):
            fn = unit_key if section == "units" else js_key
            new = {}
            for k, v in value.items():
                nk = fn(k, tally)
                if nk != k and tally is not None:
                    tally.keys.append((k, nk))
                if nk in new and new[nk] != v:
                    sys.exit("%s %s: %r and another key both become %r, with different translations: keep one by "
                             "hand" % (path, section, k, nk))
                new[nk] = v
            out[section] = new
        elif isinstance(value, str):
            out[section] = prose(value, False, tally, None)
        else:
            out[section] = value
    return json.dumps(out, **layout) + "\n"


def data_pairs(data):
    """src/i18n.py's data_pairs: every *_zh field in data/set.json beside the English it translates (its path ->
    (en, zh)); tests/test_spelling.py holds the two equal."""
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


def fingerprint(t):
    return hashlib.sha1(t.encode("utf-8")).hexdigest()[:12]


def relock(before, after, lock_text):
    """data/i18n/data-lock.json after data/set.json's English changed only in spelling: each English fingerprint that
    matched the English before now matches it after, and every translation's fingerprint (zh, yue, ...) stays, so
    `just i18n` takes no translation for stale."""
    if before == after:
        return lock_text
    old, new = data_pairs(json.loads(before)), data_pairs(json.loads(after))
    lock = json.loads(lock_text)
    for path, (en, _) in new.items():
        was = old.get(path)
        if was and was[0] != en and path in lock and lock[path]["en"] == fingerprint(was[0]):
            lock[path] = dict(lock[path], en=fingerprint(en))
    return json.dumps(lock, ensure_ascii=False, indent=1, sort_keys=True) + "\n"


# --- the run ---------------------------------------------------------------------------------------------------------

def scope():
    """The files in scope: tracked or new (not ignored) text files, less EXCLUDE."""
    env = {k: v for k, v in os.environ.items() if k not in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE")}
    files = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], cwd=ROOT, env=env,
                           capture_output=True, check=True).stdout.decode("utf-8").split("\0")
    out = []
    for f in sorted(set(files)):
        if not f or not os.path.isfile(os.path.join(ROOT, f)) or any(re.search(rx, f) for rx, _ in EXCLUDE):
            continue
        name = os.path.basename(f)
        if f.endswith(TEXT_TYPES) or name in HASH_FILES or name == "LICENSE":
            out.append(f)
    return out


def convert(path, text, tally=None):
    """The file's text in American English."""
    name = os.path.basename(path)
    if path.startswith("data/") and name.endswith(".json") and table(text) is not None:
        return translations(path, text, tally)
    if name.endswith(".html"):
        return html(text, tally)
    if name.endswith((".js", ".mjs")):
        return code(text, js_segments, tally)
    if name.endswith(".css"):
        return code(text, css_segments, tally)
    if name.endswith(".py"):
        return code(text, py_segments, tally)
    if name.endswith(".json"):
        return json_text(text, tally)
    if name.endswith(".md"):
        return markdown(text, tally, punct=path in PUNCT_DOCS or path.startswith("ref/"))
    if name == "LICENSE":
        return prose(text, False, tally)
    return hash_comments(text, tally)


def run(write=False):
    """{path: (old text, new text, Tally)} for every file in scope."""
    done = {}
    for f in scope():
        text = open(os.path.join(ROOT, f), encoding="utf-8").read()
        tally = Tally()
        done[f] = (text, convert(f, text, tally), tally)
    if write:
        for f, (old, new, _) in done.items():
            if new != old:
                open(os.path.join(ROOT, f), "w", encoding="utf-8").write(new)
        old, new, _ = done.get("data/set.json", ("", "", None))
        if new != old:
            lock = os.path.join(ROOT, "data", "i18n", "data-lock.json")
            text = relock(old, new, open(lock, encoding="utf-8").read())
            open(lock, "w", encoding="utf-8").write(text)
    return done


def line_of(text, pos):
    return "?" if pos is None else str(text.count("\n", 0, pos) + 1)


def report(done):
    by_word, by_file = collections.Counter(), collections.Counter()
    for f, (_, _, tally) in done.items():
        for pair, n in tally.words.items():
            by_word[pair] += n
            by_file[f] += n
    keys = sum(len(t.keys) for _, _, t in done.values())
    print("%d changes in %d files (%d translation keys renamed)" % (sum(by_file.values()), len(by_file), keys))
    print("\nby word:")
    for (br, us), n in sorted(by_word.items(), key=lambda kv: (-kv[1], kv[0])):
        print("  %5d  %s -> %s" % (n, br, us))
    print("\nby file:")
    for f, n in sorted(by_file.items(), key=lambda kv: (-kv[1], kv[0])):
        print("  %5d  %s" % (n, f))


def kept(done):
    why = collections.Counter()
    for f, (old, _, tally) in done.items():
        for w, reason, pos, ctx in tally.kept:
            why[reason] += 1
            print("%s:%s: %s  [%s]  (%s)" % (f, line_of(old, pos), w, reason, ctx))
    print("\n%d kept:" % sum(why.values()))
    for reason, n in why.most_common():
        print("  %5d  %s" % (n, reason))


def main():
    os.chdir(ROOT)
    if "--check" in sys.argv:
        changed = {f: v for f, v in run().items() if v[0] != v[1]}
        if not changed:
            print("ok: American English throughout")
            return
        for f, (old, _, tally) in changed.items():
            for k, nk in tally.keys:
                print("%s: key %r -> %r" % (f, k[:70], nk[:70]))
            if not tally.keys:
                for br, us, pos, ctx in tally.where:
                    print("%s:%s: %s -> %s   (%s)" % (f, line_of(old, pos), br, us, ctx))
        sys.exit("British spelling left in %d files: run `just spelling`" % len(changed))
    if "--kept" in sys.argv:
        kept(run())
        return
    report(run(write="--report" not in sys.argv))


if __name__ == "__main__":
    main()

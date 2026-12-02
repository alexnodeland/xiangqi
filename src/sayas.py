"""What the device's voice is given to say on each card line (Hear it, js/terms.js), so it says the reading the line
shows. A voice reads a character in its own commonest reading: 車 alone comes out chē / ce1, never the chess's jū /
geoi1. So a character is spoken as it is only where the line's reading is its only one in Unihan, or the one a voice
gives it by default (kMandarin; kCantonese); anywhere else it is spoken as a common homophone whose only reading is the
line's (Mandarin jiàng: 匠; Cantonese zoeng3: 醬), and where Unihan has no such character the line gets no Hear
button rather than a wrong sound.

    just sayas        # or: python3 -I src/sayas.py   (after just i18n: it reads docs/data/set.json)

A character's readings, per language, from the Unicode Character Database's Unihan (downloaded once into out/unihan/):
Mandarin is kMandarin, kXHC1983 and kTGHZ2013 (the modern dictionaries; kHanyuPinyin's historical readings are left
out); Cantonese is kCantonese and the Cantonese of kSMSZD2003Readings (kCantonese alone gives 將 only zoeng1). A
neutral-tone syllable (no mark) is met by a character whose every reading has that syllable in some tone. Writes
docs/data/say.json ({cmn|yue: {"word|reading": spoken or null}}) and data/unihan-readings.json, the readings (and the
default) of every character it speaks, which tests/test_sayas.py holds the spoken text to without the network.
"""

import json
import os
import re
import subprocess
import unicodedata
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "out", "unihan")
URL = "https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip"
SITE_DATA = os.path.join(ROOT, "docs", "data", "set.json")
OUT = os.path.join(ROOT, "docs", "data", "say.json")
EXTRACT = os.path.join(ROOT, "data", "unihan-readings.json")
CMN_FIELDS = ("kMandarin", "kXHC1983", "kTGHZ2013")
TONES = {"ā": "a", "á": "a", "ǎ": "a", "à": "a", "ē": "e", "é": "e", "ě": "e", "è": "e", "ī": "i", "í": "i", "ǐ": "i",
         "ì": "i", "ō": "o", "ó": "o", "ǒ": "o", "ò": "o", "ū": "u", "ú": "u", "ǔ": "u", "ù": "u", "ǖ": "ü", "ǘ": "ü",
         "ǚ": "ü", "ǜ": "ü"}


def toneless(s):
    return "".join(TONES.get(c, c) for c in s)


def unihan():
    """{char: {field: value}} for the reading and commonness fields."""
    os.makedirs(CACHE, exist_ok=True)
    z = os.path.join(CACHE, "Unihan.zip")
    if not os.path.exists(z):
        subprocess.run(["curl", "-s", "--fail", "--max-time", "120", "-A", "xiangqi-site-readings/0.1", "-o", z, URL],
                       check=True)
    data, version = {}, ""
    with zipfile.ZipFile(z) as zf:
        for name in ("Unihan_Readings.txt", "Unihan_DictionaryLikeData.txt", "Unihan_OtherMappings.txt"):
            for line in zf.read(name).decode("utf-8").splitlines():
                if line.startswith("# Unicode Version"):
                    version = line[2:].strip()
                if not line.startswith("U+"):
                    continue
                cp, field, value = line.split("\t")
                data.setdefault(chr(int(cp[2:], 16)), {})[field] = value
    return data, version


def readings(d, lang):
    """A character's readings in one language, as a sorted list."""
    out = set()
    if lang == "cmn":
        for f in CMN_FIELDS:
            for part in d.get(f, "").split():
                out.update(r for r in part.split(":")[-1].split(",") if r)
    else:
        out.update(d.get("kCantonese", "").split())
        for m in re.finditer(r"粵([a-z0-9,]+)", d.get("kSMSZD2003Readings", "")):
            out.update(m.group(1).split(","))
    return sorted(unicodedata.normalize("NFC", r.lower()) for r in out)


def fits(rs, syl):
    """Does a character with readings rs say syl, whatever reading the voice picks? A neutral-tone Mandarin syllable
    (no mark, letters only) is met when every reading is that syllable in some tone."""
    if not rs:
        return False
    if re.fullmatch(r"[a-zü]+", syl) and not re.search(r"[1-6]$", syl):
        return all(toneless(r) == syl for r in rs)
    return rs == [syl]


def default(d, lang):
    """The reading a voice gives the character alone: kMandarin's (its first, the mainland's), kCantonese's first."""
    v = (d.get("kMandarin") if lang == "cmn" else d.get("kCantonese", "")) or ""
    return unicodedata.normalize("NFC", v.split()[0].lower()) if v.split() else None


def common(d, lang):
    """How common a character is (lower first): Hong Kong's school grade, then Fenn's frequency letter. Only a common
    character (a school grade, or Fenn's A to G) in the everyday sets (GB 2312 and the 2013 general list for Mandarin,
    Big5 for Cantonese) qualifies: a voice must know it."""
    if lang == "cmn" and not ("kGB0" in d and "kTGHZ2013" in d):
        return None
    if lang == "yue" and "kBigFive" not in d:
        return None
    fenn = re.search(r"[A-P]", d.get("kFenn", ""))
    if "kGradeLevel" not in d and not (fenn and fenn.group(0) <= "G"):
        return None
    return (int(d.get("kGradeLevel", 9)), ord(fenn.group(0)) if fenn else 99)


def kept(d, lang, syl):
    """Is the character itself safe to speak for syl: its only reading, or the one a voice gives it by default."""
    neutral = lang == "cmn" and re.fullmatch(r"[a-zü]+", syl)
    return fits(readings(d, lang), syl) or (not neutral and default(d, lang) == syl)


def split(word, reading, data, lang):
    """A line's reading, one syllable a character: spaced already, or (the table talk's Mandarin, jiāngjūn) cut by the
    readings each character can have."""
    parts = reading.lower().split()
    if len(parts) == len(word):
        return parts
    s, out = reading.lower().replace(" ", ""), []
    for c in word:
        options = sorted(readings(data.get(c, {}), lang) + [toneless(r) for r in readings(data.get(c, {}), lang)],
                         key=len, reverse=True)
        hit = next((r for r in options if s.startswith(r)), None)
        if hit is None:
            return None
        out.append(hit)
        s = s[len(hit):]
    return out if not s else None


def lines(site):
    """Every reading line a card can show: (language, the word the voice is given, the reading as the line shows it).
    The same words and readings js/terms.js and js/charcard.js put on their lines."""
    join = lambda r: " ".join(r) if isinstance(r, list) else r  # noqa: E731
    out = set()

    def both(trad, simp, py, jp):
        if py:
            out.add(("cmn", simp or trad, join(py)))
        if jp:
            out.add(("yue", trad, join(jp)))
    for p in site["pieces"]:
        for side in ("red", "black"):
            d = p[side]
            both(d["trad"], d["simp"], d["pinyin"], d["jyutping"])
    for g in site["glossary"]:
        if "trad" in g:
            both(g["trad"], g["simp"], g["pinyin"], g["jyutping"])
        elif "mark" in g:
            m = next(x for x in site["site_marks"] if x["text"] == g["mark"])
            both(m["text"], m.get("hans"), m["pinyin"], m["jyutping"])
        elif "saying" in g:
            pid, side = g["saying"].split("/")
            sy = next(x for x in site["pieces"] if x["id"] == pid)[side]["saying"]
            both(sy["hant"], sy["hans"], sy["pinyin"], sy["jyutping"])
        elif g.get("river"):
            a, b = site["river"]["a"], site["river"]["b"]
            both(a[0] + b[0], a[0] + b[1], a[1] + " " + b[2], a[2] + " " + b[3])
        elif "talk" in g:
            t = next(x for x in site["talk"] if x["en"] == g["talk"])
            out.add(("cmn", t["mandarin"][0], t["mandarin"][1]))
            out.add(("yue", t["cantonese"][0], t["cantonese"][1]))
    return sorted(out)


def spoken(lang, word, reading, data):
    """What the voice is given for one line, or None: each character as it is where its readings are the line's
    one, else its homophone. Also the line's syllables, one a character."""
    syls = split(word, reading, data, lang)
    if syls is None:
        return None, {}, None
    said, subs = "", {}
    for c, syl in zip(word, syls):
        if kept(data.get(c, {}), lang, syl):
            said += c
            continue
        best = min(((common(d, lang), x) for x, d in data.items()
                    if common(d, lang) is not None and fits(readings(d, lang), syl)), default=None)
        if best is None:
            return None, {}, syls
        said += best[1]
        subs[c + "|" + syl] = best[1]
    return said, subs, syls


def build():
    data, version = unihan()
    site = json.load(open(SITE_DATA, encoding="utf-8"))
    say, table, used, rows = {"cmn": {}, "yue": {}}, {}, set(), []
    for lang, word, reading in lines(site):
        s, subs, syls = spoken(lang, word, reading, data)
        say[lang][word + "|" + reading] = s
        rows.append({"lang": lang, "word": word, "reading": reading, "syllables": syls, "spoken": s})
        for k, v in subs.items():
            table.setdefault(lang, {})[k] = v
        used.update(word + (s or ""))
    extract = {"_about": "Each character's readings as src/sayas.py reads them from Unihan (%s): cmn from %s; yue from "
               "kCantonese and kSMSZD2003Readings' Cantonese. Written by just sayas; tests/test_sayas.py holds every "
               "spoken character to them." % (version, ", ".join(CMN_FIELDS)),
               "chars": {c: {"cmn": readings(data.get(c, {}), "cmn"), "yue": readings(data.get(c, {}), "yue"),
                             "cmn_default": default(data.get(c, {}), "cmn"),
                             "yue_default": default(data.get(c, {}), "yue")}
                         for c in sorted(used)},
               "lines": rows, "homophones": table}
    return say, table, extract


def main():
    say, table, extract = build()
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(say, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")
    with open(EXTRACT, "w", encoding="utf-8") as f:
        json.dump(extract, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")
    for lang in ("cmn", "yue"):
        for k, v in sorted(table.get(lang, {}).items()):
            print("sayas: %s %s -> %s" % (lang, k, v))
        for k, v in sorted(say[lang].items()):
            if v is None:
                print("sayas: %s %s: no homophone, no Hear button" % (lang, k))


if __name__ == "__main__":
    main()

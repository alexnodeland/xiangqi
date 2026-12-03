"""The words on the set: one source (data/set.json), internally consistent, and matching what the builds print."""

import ast
import json
import re
import unicodedata
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "data" / "set.json").read_text(encoding="utf-8"))
SIDES = ("red", "black")
JYUTPING = re.compile(r"^[a-z]+[1-6]$")
PINYIN = re.compile(r"^[a-zü]+$")  # after stripping tone marks
TONED = set("āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ")


def hanzi(s):
    return [c for c in s if unicodedata.category(c) == "Lo"]


def literal(path, name):
    """A module-level literal assignment, read without importing the (FreeCAD / heavy) script."""
    tree = ast.parse((ROOT / path).read_text(encoding="utf-8"))
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(getattr(t, "id", None) == name for t in node.targets):
            return ast.literal_eval(node.value)
    raise KeyError(name)


def check_pinyin(text, syllables=None):
    """syllables: how many syllables the text spells (word-joined pinyin such as jiāngjūn has a mark per syllable)."""
    tokens = text.split()
    for syl in tokens:
        limit = 1 if syllables in (None, len(tokens)) else syllables
        assert sum(c in TONED for c in syl) <= limit, "too many tone marks: %r" % syl
        base = unicodedata.normalize("NFD", syl)
        base = "".join(c for c in base if unicodedata.category(c) != "Mn").replace("ü", "ü")
        assert PINYIN.match(base), "not pinyin: %r" % syl


PIECES = [(p, side) for p in DATA["pieces"] for side in SIDES]


@pytest.mark.parametrize("p,side", PIECES, ids=lambda x: x if isinstance(x, str) else x["id"])
def test_piece_readings(p, side):
    d = p[side]
    assert len(hanzi(d["simp"])) == len(hanzi(d["trad"])) == 1
    check_pinyin(d["pinyin"])
    assert all(JYUTPING.match(s) for s in d["jyutping"].split()), d["jyutping"]


@pytest.mark.parametrize("p,side", PIECES, ids=lambda x: x if isinstance(x, str) else x["id"])
def test_saying(p, side):
    s = p[side]["saying"]
    chars = hanzi(s["text"])
    assert len(chars) == 4, "the underside is a four-character coin legend"
    assert len(hanzi(s["trad"])) == 4
    assert any(c in p["core"] for c in chars + hanzi(s["trad"])), "the saying must contain the piece's character"
    assert len(s["pinyin"].split()) == 4 and len(s["jyutping"].split()) == 4, "one reading per character"
    check_pinyin(s["pinyin"])
    assert all(JYUTPING.match(x) for x in s["jyutping"].split())
    assert s["meaning"].strip()


def test_talk():
    for t in DATA["talk"]:
        (mc, mp), (cc, cp) = t["mandarin"], t["cantonese"]
        assert len(hanzi(mc)) == len(mp.split()) or len(mp.split()) == 1, t["en"]  # 将军 jiāngjūn is one word
        check_pinyin(mp, syllables=len(hanzi(mc)))
        assert all(JYUTPING.match(x) for x in cp.split()), t["en"]
        assert len(hanzi(cc)) == len(cp.split()), "one Jyutping syllable per character: %s" % t["en"]


def test_board_prints_the_data():
    """Every table-talk word printed in the board margins comes from data/set.json."""
    talk = literal("src/boardface.py", "TALK")
    printed = {text for lines in talk.values() for line in lines for text, kind in line if kind != "en"}
    known = set()
    for t in DATA["talk"]:
        if t["on_board"]:
            known |= {t["mandarin"][0], t["mandarin"][1], t["cantonese"][0], t["cantonese"][1]}
    assert printed <= known, "printed but not in data/set.json: %s" % sorted(printed - known)
    on_board = {t["mandarin"][0] for t in DATA["talk"] if t["on_board"]}
    assert on_board <= printed, "in data/set.json but not printed: %s" % sorted(on_board - printed)


def test_tops_have_sources():
    """Every top glyph comes from a traced file that SOURCES.md lists as public domain."""
    tops = literal("src/glyphs.py", "TOPS")
    sources = (ROOT / "ref" / "glyphs" / "SOURCES.md").read_text(encoding="utf-8")
    for char, script, _ in tops.values():
        parts = [("木", "oracle"), ("目", "oracle")] if char == "相" else [(char, script)]
        for c, sc in parts:
            name = "%s-%s.svg" % (c, sc)
            assert (ROOT / "ref" / "glyphs" / name).exists(), name
            row = [ln for ln in sources.splitlines() if ln.startswith("| %s |" % name)]
            assert row and "Public domain" in row[0], name


def test_top_sets_have_sources_and_follow_the_lineage():
    """The studio's other sets of tops (src/glyphs.py TOP_SETS): every traced form is a public-domain file SOURCES.md
    lists (相 by its traced 木 and 目), the regular script is the committed font SOURCES.md records by its checksum, and
    each scripted set is that script's column of LINEAGE, the seal's where the column has none (相: composed). The
    modern set is the characters the pieces carry today."""
    import hashlib
    sets, lineage, tops = literal("src/glyphs.py", "TOP_SETS"), literal("src/glyphs.py", "LINEAGE"), literal(
        "src/glyphs.py", "TOPS")
    sources = (ROOT / "ref" / "glyphs" / "SOURCES.md").read_text(encoding="utf-8")
    assert set(sets) == {"bronze", "seal", "modern"}
    for name, st in sets.items():
        assert list(st) == list(tops), name
        for tid, (char, script, what) in st.items():
            if script == "modern":
                continue
            parts = [("木", script), ("目", script)] if char == "相" else [(char, script)]
            for c, sc in parts:
                row = [ln for ln in sources.splitlines() if ln.startswith("| %s-%s.svg |" % (c, sc))]
                assert row and "Public domain" in row[0], (name, tid, c, sc)
            if char == "相":
                assert "composed" in what and "相, %s" % {"oracle": "oracle bone"}.get(script, script) in sources
            col = {"bronze": 1, "seal": 2}[name]
            want = lineage[tid][col] or lineage[tid][2] or ("相", "seal")
            assert (char, script) == tuple(want), (name, tid)
    font = ROOT / "fonts" / "LXGWWenKaiTC-Bold-pieces.ttf"
    assert hashlib.sha1(font.read_bytes()).hexdigest() in sources
    kinds = {"canon": "cannon"}
    for tid, (char, script, _) in sets["modern"].items():
        side, kind = tid.split("-")
        piece = next(p for p in DATA["pieces"] if p["id"] == kinds.get(kind, kind))
        assert script == "modern" and char == piece[side]["trad"], tid


def test_lineage_floor_matches_the_wells():
    """glyphs.py fits the lineage inside LIN_FLOOR_R; board.py checks it against WELL_R - 0.4 (PIECE_D / 2 + 0.3)."""
    board = (ROOT / "src" / "board.py").read_text(encoding="utf-8")
    glyphs = (ROOT / "src" / "glyphs.py").read_text(encoding="utf-8")
    piece_d = float(re.search(r"^PIECE_D, PIECE_H = ([\d.]+),", board, re.M).group(1))
    m = re.search(r"^WELL_R, WELL_D = PIECE_D / 2 \+ ([\d.]+),", board, re.M)
    assert m, "WELL_R's definition changed: update this test"
    zone = piece_d / 2 + float(m.group(1)) - 0.4
    assert "cyl_z(x, y, WELL_R - 0.4," in board, "the lineage check's zone changed: update this test"
    floor = float(re.search(r"^LIN_FLOOR_R\s*=\s*([\d.]+)", glyphs, re.M).group(1))
    assert floor <= zone - 0.05, "LIN_FLOOR_R %.2f must sit inside the well floor zone %.2f" % (floor, zone)


MARKS = {m["text"]: m for m in DATA["site_marks"]}


@pytest.mark.parametrize("m", DATA["site_marks"], ids=lambda m: m["text"])
def test_site_mark_readings(m):
    """The site's reading stacks: one syllable per character, each a valid pinyin / Jyutping syllable."""
    assert m["pinyin"] or m["jyutping"]
    if m["pinyin"]:
        assert len(m["pinyin"]) == len(m["text"])
        check_pinyin(" ".join(m["pinyin"]).lower())
    if m["jyutping"]:
        assert len(m["jyutping"]) == len(m["text"])
        assert all(JYUTPING.match(s) for s in m["jyutping"]), m["jyutping"]


def test_site_marks_agree_with_the_set():
    """Marks that repeat a word printed on the set read exactly as the set prints it."""
    joined = lambda xs: "".join(xs).lower()  # noqa: E731
    title = DATA["title"]
    assert joined(MARKS[title["text"]]["pinyin"]) == title["pinyin"].replace(" ", "").lower()
    assert " ".join(MARKS[title["text"]]["jyutping"]) == title["jyutping"]
    river = DATA["river"]["a"]
    assert joined(MARKS[river[0]]["pinyin"]) == river[1].replace(" ", "").lower()
    assert " ".join(MARKS[river[0]]["jyutping"]) == river[2]
    river = DATA["river"]["b"]  # [traditional, simplified, pinyin, Jyutping]: the other bank
    assert joined(MARKS[river[0]]["pinyin"]) == river[2].replace(" ", "").lower()
    assert " ".join(MARKS[river[0]]["jyutping"]) == river[3]
    check = next(t for t in DATA["talk"] if t["en"] == "check")
    assert joined(MARKS[check["cantonese"][0]]["pinyin"]) == check["mandarin"][1].replace(" ", "")
    assert " ".join(MARKS[check["cantonese"][0]]["jyutping"]) == check["cantonese"][1]
    for piece in DATA["pieces"]:  # a character a mark shares with a piece reads as that piece does
        for side in ("red", "black"):
            d = piece[side]
            for m in DATA["site_marks"]:
                for i, ch in enumerate(m["text"]):
                    if ch == d["trad"] and m["jyutping"] and ch in "馬象炮":
                        assert m["jyutping"][i] == d["jyutping"], (m["text"], ch, d["jyutping"])
    play = next(t for t in DATA["talk"] if t["en"] == "play chess")
    assert joined(MARKS[play["mandarin"][0]]["pinyin"]) == play["mandarin"][1].replace(" ", "")
    assert " ".join(MARKS[play["cantonese"][0]]["jyutping"]) == play["cantonese"][1]


def test_site_stacks_come_from_the_data():
    """Every character the site sets with readings above/below matches data/set.json: a mark (site_marks), a word of
    the glossary (the rules' characters on Learn), or a piece's own character, read as its side's entry."""
    html = "".join((ROOT / "docs" / d / p).read_text(encoding="utf-8")
                   for d in ("", "zh-hant", "zh-hans", "yue")
                   for p in ("index.html", "guide.html", "learn-pieces.html", "learn-reading.html",
                             "learn-strategy.html", "learn-talk.html", "sources.html"))
    known = set()
    simp = pytest.importorskip("opencc").OpenCC("t2s").convert  # the Simplified pages show the stacks simplified
    for m in DATA["site_marks"]:
        for i, ch in enumerate(m["text"]):
            reading = (m["pinyin"][i] if m["pinyin"] else "", m["jyutping"][i] if m["jyutping"] else "")
            known.add((ch, *reading))
            known.add((simp(ch), *reading))
    for g in DATA["glossary"]:
        for i, ch in enumerate(g.get("trad", "")):
            known |= {(ch, g["pinyin"][i], g["jyutping"][i]), (g["simp"][i], g["pinyin"][i], g["jyutping"][i])}
    for p in DATA["pieces"]:
        for side in SIDES:
            d = p[side]
            known |= {(d["trad"], d["pinyin"], d["jyutping"]), (d["simp"], d["pinyin"], d["jyutping"])}
    cells = re.findall(r'<span class="c">(?:<span class="py">([^<]*)</span>)?<b>(.)</b>'
                       r'(?:<span class="jp">([^<]*)</span>)?</span>', html)
    assert cells, "no reading stacks found on the landing page"
    stray = sorted({(ch, py, jp) for py, ch, jp in cells} - known)
    assert not stray, "stacks not in data/set.json site_marks: %s" % stray


def test_notation_words_read_once_each():
    """The move record's words and numbers, which the play page reads out (data/set.json notation): one valid pinyin
    and Jyutping each; the figures 1-9 (as many books write black's files; the site writes 一 to 九 for both) read as
    the same numbers. A piece's own character reads as its side's
    entry in pieces, never from here, so 車 and 將 aren't in this list."""
    n = DATA["notation"]
    assert [w["text"] for w in n["words"]] == list("進退平前中後")
    assert [w["simp"] for w in n["words"]] == list("进退平前中后")
    assert [w["role"] for w in n["words"]] == ["forward", "back", "across", "front", "middle", "rear"]
    assert [x["text"] for x in n["numerals"]] == list("一二三四五六七八九")
    assert [x["figure"] for x in n["numerals"]] == list("123456789")
    for w in n["words"] + n["numerals"]:
        check_pinyin(w["pinyin"])
        assert JYUTPING.match(w["jyutping"]), w


GLOSSARY = {g["id"]: g for g in DATA["glossary"]}


def test_glossary_entries_resolve():
    """Every popover entry either points at words already in the data or carries its own, one reading a character."""
    assert len(GLOSSARY) == len(DATA["glossary"]), "duplicate glossary ids"
    pieces = {p["id"] for p in DATA["pieces"]}
    talk = {t["en"] for t in DATA["talk"]}
    for g in DATA["glossary"]:
        assert g.get("def") or "piece" in g or "saying" in g, g["id"]  # pieces and sayings bring their own
        if "piece" in g:
            assert g["piece"] in pieces, g["id"]
        elif "talk" in g:
            assert g["talk"] in talk, g["id"]
        elif "mark" in g:
            assert g["mark"] in MARKS, g["id"]
        elif "saying" in g:
            pid, side = g["saying"].split("/")
            assert pid in pieces and side in SIDES, g["id"]
        elif g.get("river"):
            pass
        else:
            n = len(g["trad"])
            assert len(g["simp"]) == n and len(g["pinyin"]) == n and len(g["jyutping"]) == n, g["id"]
            check_pinyin(" ".join(g["pinyin"]).lower())
            assert all(JYUTPING.match(s) for s in g["jyutping"]), g["id"]


def test_glossary_simplified_is_opencc():
    """The Simplified form of each glossary word is OpenCC's t2s conversion of the Traditional (pinned version)."""
    opencc = pytest.importorskip("opencc")
    cc = opencc.OpenCC("t2s")
    for g in DATA["glossary"]:
        if "trad" in g:
            assert g["simp"] == cc.convert(g["trad"]), (g["id"], g["simp"], cc.convert(g["trad"]))


def test_talk_words_in_both_scripts():
    """The table talk's Mandarin word in Traditional (shown on every page but the Simplified, as the site sets each
    language's word in the page's script: js/terms.js XQ_LINES) is the Traditional of the Simplified the board
    prints."""
    cc = pytest.importorskip("opencc").OpenCC("t2s")
    for t in DATA["talk"]:
        assert cc.convert(t["mandarin_hant"]) == t["mandarin"][0], t["en"]
        assert len(t["mandarin_hant"]) == len(t["mandarin"][0]), t["en"]


def test_pages_mark_only_known_terms():
    """Every word the site marks for a popover has a glossary entry."""
    for path in sorted((ROOT / "docs").glob("*.html")):
        html = path.read_text(encoding="utf-8")
        used = set(re.findall(r'data-term="([^"]+)"', html))
        used = {u for u in used if not u.startswith("fn:${")}  # the guide's footnotes: tests/test_site.py checks them
        assert used <= set(GLOSSARY), "%s marks unknown terms: %s" % (path.name, sorted(used - set(GLOSSARY)))



def test_every_english_text_has_its_chinese():
    """Each piece's rule, top, story and saying meaning, each opening and each glossary definition carries a *_zh
    translation (Traditional; src/i18n.py adds the Simplified)."""
    gaps = []
    for p in DATA["pieces"]:
        gaps += [p["id"] + ".rule"] if "rule_zh" not in p else []
        for side in SIDES:
            d = p[side]
            gaps += ["%s.%s.%s" % (p["id"], side, f) for f in ("top", "story") if f + "_zh" not in d]
            gaps += ["%s.%s.meaning" % (p["id"], side)] if "meaning_zh" not in d["saying"] else []
    gaps += [o["name"] for o in DATA["openings"] if "en_zh" not in o]
    gaps += [g["id"] for g in DATA["glossary"] if "def" in g and "def_zh" not in g]
    assert not gaps, gaps


def test_a_changed_english_field_marks_its_chinese_stale():
    """src/i18n.py's data lock: an English field that changes while its *_zh twin doesn't is stale (the build fails),
    and one whose Chinese changed with it is taken as translated again."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("i18n", ROOT / "src" / "i18n.py")
    assert spec and spec.loader
    i18n = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(i18n)
    pairs = {"p/story": ("old English", "舊中文"), "p/rule": ("rule", "規則")}
    lock, stale = i18n.stale_pairs({}, pairs)
    assert stale == []
    _, stale = i18n.stale_pairs(lock, {"p/story": ("new English", "舊中文"), "p/rule": ("rule", "規則")})
    assert stale == ["p/story"]
    _, stale = i18n.stale_pairs(lock, {"p/story": ("new English", "新中文"), "p/rule": ("rule", "規則")})
    assert stale == []
    paths = i18n.data_pairs(DATA)
    assert "pieces/horse/red/story" in paths and "glossary/palace/def" in paths, sorted(paths)[:5]


def test_move_sayings_resolve():
    """A piece's move_saying names the glossary entry for a saying that says how it moves (shown on its card in the
    guide): a reading mark with both readings and a definition in both languages."""
    sayings = {p["id"]: p["move_saying"] for p in DATA["pieces"] if "move_saying" in p}
    assert sayings == {"elephant": "xiang-zou-tian", "horse": "ma-zou-ri"}
    for pid, gid in sayings.items():
        g = GLOSSARY[gid]
        m = MARKS[g["mark"]]
        assert m["pinyin"] and m["jyutping"], pid
        assert g["def"] and g["def_zh"], pid

"""Hear it says the reading the line shows (src/sayas.py, docs/data/say.json): a device's voice reads a character in its
own commonest reading, so each character the voice is given is either the line's own, where Unihan gives it that one
reading or gives it that reading by default, or a homophone whose only reading in Unihan is the line's. A line with no
such text has no device-voice button. Held to data/unihan-readings.json, the Unihan extract src/sayas.py writes, so the
test needs no network."""

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SAY = json.loads((ROOT / "docs" / "data" / "say.json").read_text(encoding="utf-8"))
UNIHAN = json.loads((ROOT / "data" / "unihan-readings.json").read_text(encoding="utf-8"))
SITE = json.loads((ROOT / "docs" / "data" / "set.json").read_text(encoding="utf-8"))


def sayas():
    spec = importlib.util.spec_from_file_location("sayas", ROOT / "src" / "sayas.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def test_every_card_line_has_its_text():
    """Every reading line a card can show has its entry: what the voice is given, or null for no button."""
    s = sayas()
    want = {(lang, word + "|" + reading) for lang, word, reading in s.lines(SITE)}
    have = {(lang, k) for lang in ("cmn", "yue") for k in SAY[lang]}
    assert want == have, (sorted(want - have)[:5], sorted(have - want)[:5])
    assert {(r["lang"], r["word"] + "|" + r["reading"]) for r in UNIHAN["lines"]} == want
    # the pieces and the rules' characters are all there, in both languages
    for p in SITE["pieces"]:
        for side in ("red", "black"):
            d = p[side]
            assert d["simp"] + "|" + d["pinyin"] in SAY["cmn"], d["simp"]
            assert d["trad"] + "|" + d["jyutping"] in SAY["yue"], d["trad"]


def test_each_spoken_character_says_the_lines_reading():
    s = sayas()
    for r in UNIHAN["lines"]:
        said, word, lang = r["spoken"], r["word"], r["lang"]
        assert SAY[lang][word + "|" + r["reading"]] == said, r
        if said is None:
            continue
        syls = r["syllables"]
        assert len(said) == len(word) == len(syls), r
        # the syllables are the line's reading, one a character
        flat = lambda x: s.toneless(x.lower().replace(" ", ""))  # noqa: E731
        assert flat("".join(syls)) == flat(r["reading"]), r
        for c, original, syl in zip(said, word, syls):
            u = UNIHAN["chars"][c]
            only = s.fits(u[lang], syl)
            if c != original:  # a homophone: its only reading is the line's
                assert only and u[lang] == [syl], (word, original, c, syl, u[lang])
            else:  # the character itself: its only reading, or the one a voice gives it by default
                assert only or u[lang + "_default"] == syl, (word, c, syl, u)


def test_the_chess_readings_a_voice_would_get_wrong_are_spoken_as_homophones():
    """The cases that started it: 車 jū / geoi1, 將 jiàng / zoeng3, 相 xiàng; red's 俥 and 傌; and the button's name
    still names the character, never the homophone (js/terms.js)."""
    assert SAY["cmn"]["车|jū"] == "居" and SAY["yue"]["車|geoi1"] == "居" and SAY["yue"]["俥|geoi1"] == "居"
    assert SAY["cmn"]["将|jiàng"] == "匠" and SAY["yue"]["將|zoeng3"] == "醬"
    assert SAY["cmn"]["相|xiàng"] == "像" and SAY["yue"]["傌|maa5"] == "馬"
    assert SAY["cmn"]["将军|jiāngjūn"] == "将军", "check's jiāng is 將's own default: kept"
    terms = (ROOT / "docs" / "js" / "terms.js").read_text(encoding="utf-8")
    named = 'const label = c ? t(LABEL.rec).replace("{w}", w).replace("{by}", c.by) : t(LABEL[k]).replace("{w}", w);'
    assert named in terms, "the label names the character (w), never the homophone (text)"
    empty = "if (!c && !text) return '<span class=\"hear-cell\"></span>';"
    assert empty in terms, "no safe text and no recording: no button (an empty cell keeps the line's columns)"
